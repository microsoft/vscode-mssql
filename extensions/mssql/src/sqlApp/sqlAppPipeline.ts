/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// The build pipeline (D7): folder and files, the local database (or the chosen connection),
// then open the folder. Starting Copilot happens after the reload (sqlAppProjectService).

import * as fs from "fs/promises";
import * as path from "path";
import type * as vscode from "vscode";
import sqlAppCore, {
    Catalog,
    QuickstartRecord,
    Template,
    TemplateOptions,
} from "../sharedInterfaces/sqlApp/sqlAppCore";
import type { BuildTarget, ProgressStep, StepStatus } from "../sharedInterfaces/sqlApp/sqlApp";
import { ContainerEngine } from "../sharedInterfaces/azureSqlDatabase";
import {
    agentsMd,
    appDatabaseName,
    appUserName,
    BuildStepId,
    buildProgressSteps,
    composeBrief,
    containerNameFor,
    existingEnvFile,
    folderKey,
    generatePassword,
    gitignoreText,
    ideaRecord,
    localEnvFile,
    recordFileName,
    recordFolder,
} from "./sqlAppModel";
import {
    createAppDatabase,
    engineFromProbe,
    freeContainerName,
    probeEngines,
    provisionContainer,
    redact,
    removeContainer,
    SqlAppDatabaseError,
} from "./sqlAppDatabase";
import { SqlApp as Loc } from "../constants/locConstants";
import { getErrorMessage } from "../utils/utils";
import { TelemetryActions } from "../sharedInterfaces/telemetry";
import { sendSqlAppEvent } from "./sqlAppTelemetry";

export interface BuildPlan {
    catalog: Catalog;
    target: BuildTarget;
    item: Template | undefined;
    options: TemplateOptions;
    /** Absolute path of the project folder. */
    folderPath: string;
    port: number;
    connectionId?: string;
}

/** What crosses the window reload: the folder, and the step to finish. */
export interface ResumeRecord {
    phase: "startCopilot";
    createdAt: number;
}

export interface PipelineDeps {
    log: (line: string) => void;
    /** The bundled brief by Hub path ("build/crm-lite.md"), undefined when missing. */
    readBrief(briefPath: string): Promise<string | undefined>;
    /** Starts Docker Desktop when only Docker is installed. Undefined when not supported. */
    startDocker?(): Promise<boolean>;
    isPortFree(port: number): Promise<boolean>;
    findFreePort(start: number): Promise<number>;
    saveContainerProfile(info: {
        profileName: string;
        containerName: string;
        engine: ContainerEngine;
        port: number;
        database: string;
        user: string;
        password: string;
    }): Promise<string>;
    readConnectionForEnv(id: string): Promise<
        | {
              server: string;
              databaseName: string;
              user: string;
              password?: string;
              entra: boolean;
          }
        | undefined
    >;
    saveResume(folderPath: string, record: ResumeRecord): Promise<void>;
    openFolder(folderPath: string): Promise<void>;
    /** Overridable for tests. */
    probeEngines?: typeof probeEngines;
    provisionContainer?: typeof provisionContainer;
    createAppDatabase?: typeof createAppDatabase;
    freeContainerName?: (engine: ContainerEngine, base: string) => Promise<string>;
}

export type PipelineStatus = "running" | "failed" | "done";

interface PipelineSecrets {
    saPassword?: string;
    appPassword?: string;
}

export class BuildPipeline {
    private _steps: ProgressStep[];
    private _status: PipelineStatus = "running";
    private readonly _secrets: PipelineSecrets = {};
    private _engine: ContainerEngine | undefined;
    private _containerName: string;
    private _containerCreated = false;
    private _folderCreated = false;
    private _connectionProfileId: string | undefined;
    private _databaseSeconds: number | undefined;

    constructor(
        private readonly _plan: BuildPlan,
        private readonly _deps: PipelineDeps,
        private readonly _onUpdate: (steps: ProgressStep[], status: PipelineStatus) => void,
    ) {
        this._steps = buildProgressSteps(_plan.options.database);
        this._containerName = containerNameFor(path.basename(_plan.folderPath));
    }

    public get steps(): ProgressStep[] {
        return this._steps;
    }

    public get status(): PipelineStatus {
        return this._status;
    }

    public get containerName(): string {
        return this._containerName;
    }

    public get port(): number {
        return this._plan.port;
    }

    private get folder(): string {
        return this._plan.folderPath;
    }

    private get record(): QuickstartRecord {
        const { catalog, target, item, options } = this._plan;
        const database = this.databaseRecord();
        return target.kind === "template" && item
            ? sqlAppCore.quickstartRecord(catalog, item, options, { database })
            : ideaRecord(catalog, target.kind === "idea" ? target.idea : "", options, { database });
    }

    private get title(): string {
        return this.record.template.title;
    }

    private databaseRecord(): Record<string, unknown> {
        if (this._plan.options.database === "local") {
            return {
                target: "local",
                engine: this._engine,
                containerName: this._containerName,
                server: "localhost",
                port: this._plan.port,
                databaseName: appDatabaseName,
                user: appUserName,
                connectionProfileId: this._connectionProfileId,
            };
        }
        return {
            target: this._plan.options.database,
            server: this._existingServer,
            databaseName: this._existingDatabase,
            auth:
                this._existingEntra === undefined
                    ? undefined
                    : this._existingEntra
                      ? "entra"
                      : "sql",
            connectionProfileId: this._plan.connectionId,
        };
    }

    private update(id: string, status: StepStatus, error?: string): void {
        const now = Date.now();
        this._steps = this._steps.map((s) => {
            if (s.id !== id) {
                return s;
            }
            const next: ProgressStep = { ...s, status };
            if (status === "running") {
                next.startedAt = now;
                delete next.endedAt;
                delete next.error;
                delete next.actions;
            } else if (status === "done" || status === "failed") {
                next.endedAt = now;
            }
            if (status === "failed") {
                next.error = error ?? Loc.stepFailed;
                next.actions = [
                    { id: "retry", label: Loc.actionTryAgain },
                    { id: "showOutput", label: Loc.actionShowOutput },
                    ...(id === "database" || id === "appdb"
                        ? [{ id: "useFreeDatabase" as const, label: Loc.fixUseFreeDatabase }]
                        : []),
                ];
            }
            return next;
        });
        this._onUpdate(this._steps, this._status);
    }

    /** Runs the pipeline, from the first step or from a failed step on retry. */
    public async run(fromStepId?: string): Promise<PipelineStatus> {
        const start = fromStepId ? this._steps.findIndex((s) => s.id === fromStepId) : 0;
        this._status = "running";
        // Steps from the start point run again.
        this._steps = this._steps.map((s, i) =>
            i >= Math.max(0, start) && s.status !== "pending"
                ? { id: s.id, label: s.label, status: "pending" }
                : s,
        );
        this._onUpdate(this._steps, this._status);
        for (const step of this._steps.slice(Math.max(0, start))) {
            this.update(step.id, "running");
            const startedAt = Date.now();
            try {
                await this.runStep(step.id as BuildStepId);
                this.update(step.id, "done");
                sendSqlAppEvent(
                    TelemetryActions.SqlAppBuildStep,
                    { step: step.id, status: "done", database: this._plan.options.database },
                    { durationMs: Date.now() - startedAt },
                );
            } catch (error) {
                const line = this.errorLine(step.id as BuildStepId, error);
                const detail =
                    error instanceof SqlAppDatabaseError && error.detail
                        ? error.detail
                        : getErrorMessage(error);
                this._deps.log(
                    `${step.label}: ${redact(detail, [this._secrets.saPassword, this._secrets.appPassword])}`,
                );
                this._status = "failed";
                this.update(step.id, "failed", line);
                sendSqlAppEvent(
                    TelemetryActions.SqlAppBuildStep,
                    { step: step.id, status: "failed", database: this._plan.options.database },
                    { durationMs: Date.now() - startedAt },
                );
                return this._status;
            }
        }
        this._status = "done";
        this._onUpdate(this._steps, this._status);
        return this._status;
    }

    private errorLine(step: BuildStepId, error: unknown): string {
        if (error instanceof SqlAppStepError) {
            return error.message;
        }
        if (error instanceof SqlAppDatabaseError) {
            switch (error.message) {
                case "notReady":
                    return Loc.databaseNotReady;
                case "pull":
                    return Loc.databasePullFailed;
                case "create":
                    return Loc.databaseCreateFailed;
                default:
                    return Loc.appDatabaseFailed;
            }
        }
        switch (step) {
            case "folder":
                return Loc.folderFailed;
            case "brief":
                return Loc.writeFilesFailed;
            case "open":
                return Loc.openFolderFailed;
            default:
                return Loc.stepFailed;
        }
    }

    private async runStep(id: BuildStepId): Promise<void> {
        switch (id) {
            case "folder":
                return this.createFolder();
            case "brief":
                return this.writeFiles();
            case "database":
                return this.startDatabase();
            case "appdb":
                return this.createAppDatabase();
            case "connection":
                return this.writeConnection();
            case "open":
                return this.openFolder();
        }
    }

    private async createFolder(): Promise<void> {
        let entries: string[] | undefined;
        try {
            entries = await fs.readdir(this.folder);
        } catch {
            entries = undefined;
        }
        if (entries && entries.length > 0 && !this._folderCreated) {
            throw new SqlAppStepError(Loc.folderNotEmpty);
        }
        await fs.mkdir(this.folder, { recursive: true });
        this._folderCreated = true;
        this._deps.log(`Created the project folder.`);
    }

    private async writeFile(relative: string, content: string): Promise<void> {
        const target = path.join(this.folder, relative);
        await fs.mkdir(path.dirname(target), { recursive: true });
        await fs.writeFile(target, content, "utf8");
        this._deps.log(`Wrote ${relative}`);
    }

    private agents(): string {
        if (this._plan.options.database === "local") {
            return agentsMd(this.title, {
                kind: "local",
                containerName: this._containerName,
                port: this._plan.port,
                databaseName: appDatabaseName,
            });
        }
        return agentsMd(this.title, {
            kind: "existing",
            server: this._existingServer ?? "",
            databaseName: this._existingDatabase ?? "",
            entra: this._existingEntra ?? false,
        });
    }

    private _existingServer: string | undefined;
    private _existingDatabase: string | undefined;
    private _existingEntra: boolean | undefined;

    private async writeFiles(): Promise<void> {
        const { catalog, target, item } = this._plan;
        const templateBrief = item?.brief ? await this._deps.readBrief(item.brief) : undefined;
        const genericBrief =
            !templateBrief || !item?.brief
                ? await this._deps.readBrief(
                      target.kind === "idea" ? catalog.ideas.brief : catalog.genericBrief,
                  )
                : undefined;
        if (item?.brief && !templateBrief) {
            this._deps.log(`The brief ${item.brief} is not bundled; using the generic brief.`);
        }
        await this.writeFile(
            "BRIEF.md",
            composeBrief(catalog, target, item, templateBrief, genericBrief),
        );
        await this.writeFile("AGENTS.md", this.agents());
        await this.writeFile(".gitignore", gitignoreText);
        await this.writeRecord();
    }

    private async writeRecord(): Promise<void> {
        await this.writeFile(
            path.join(recordFolder, recordFileName),
            JSON.stringify(this.record, undefined, 2) + "\n",
        );
    }

    private async startDatabase(): Promise<void> {
        const probe = this._deps.probeEngines ?? probeEngines;
        let probes = await probe();
        let running = probes.find((p) => p.running);
        if (
            !running &&
            probes.some((p) => p.engine === "docker" && p.installed) &&
            this._deps.startDocker
        ) {
            this._deps.log("Starting Docker.");
            if (await this._deps.startDocker()) {
                probes = await probe();
                running = probes.find((p) => p.running);
            }
        }
        if (!running) {
            throw new SqlAppStepError(Loc.noRunningContainerRuntime);
        }
        this._engine = engineFromProbe(running);
        this._deps.log(`Using ${running.engine}.`);

        if (this._containerCreated) {
            // A retry after a failed start: remove the half-made container first.
            try {
                await removeContainer(this._engine, this._containerName);
            } catch {
                // It may not exist.
            }
            this._containerCreated = false;
        } else {
            const name = await (this._deps.freeContainerName ?? freeContainerName)(
                this._engine,
                this._containerName,
            );
            if (name !== this._containerName) {
                this._containerName = name;
                await this.writeFile("AGENTS.md", this.agents());
            }
        }

        if (!(await this._deps.isPortFree(this._plan.port))) {
            const port = await this._deps.findFreePort(this._plan.port + 1);
            if (port <= 0) {
                throw new SqlAppStepError(Loc.readyNoFreePort);
            }
            this._deps.log(`Port ${this._plan.port} was taken; using ${port}.`);
            this._plan.port = port;
            await this.writeFile("AGENTS.md", this.agents());
        }

        this._secrets.saPassword ??= generatePassword(24);
        const startedAt = Date.now();
        this._containerCreated = true;
        await (this._deps.provisionContainer ?? provisionContainer)(
            this._engine,
            this._containerName,
            this._plan.port,
            this._secrets.saPassword,
            this._deps.log,
        );
        this._databaseSeconds = Math.round((Date.now() - startedAt) / 1000);
        sendSqlAppEvent(
            TelemetryActions.SqlAppDatabaseReady,
            { target: "local", engine: running.engine },
            { seconds: this._databaseSeconds },
        );
    }

    private async createAppDatabase(): Promise<void> {
        if (!this._engine || !this._secrets.saPassword) {
            throw new SqlAppStepError(Loc.appDatabaseFailed);
        }
        this._secrets.appPassword ??= generatePassword(20);
        await (this._deps.createAppDatabase ?? createAppDatabase)(
            this._engine,
            this._containerName,
            this._secrets.saPassword,
            this._secrets.appPassword,
            this._deps.log,
        );
        await this.writeFile(
            ".env",
            localEnvFile({
                engine: this._engine,
                containerName: this._containerName,
                port: this._plan.port,
                databaseName: appDatabaseName,
                user: appUserName,
                password: this._secrets.appPassword,
            }),
        );
        try {
            this._connectionProfileId = await this._deps.saveContainerProfile({
                profileName: this.title,
                containerName: this._containerName,
                engine: this._engine,
                port: this._plan.port,
                database: appDatabaseName,
                user: appUserName,
                password: this._secrets.appPassword,
            });
            this._deps.log(`Saved the connection in the "SQL apps" group.`);
        } catch (error) {
            // The database works without the saved connection; say so and go on.
            this._deps.log(`Could not save the connection: ${getErrorMessage(error)}`);
        }
        await this.writeRecord();
    }

    private async writeConnection(): Promise<void> {
        if (!this._plan.connectionId) {
            throw new SqlAppStepError(Loc.readyChooseConnection);
        }
        const info = await this._deps.readConnectionForEnv(this._plan.connectionId);
        if (!info) {
            throw new SqlAppStepError(Loc.connectionNotFound);
        }
        this._existingServer = info.server;
        this._existingDatabase = info.databaseName;
        this._existingEntra = info.entra;
        await this.writeFile(".env", existingEnvFile(info));
        await this.writeFile("AGENTS.md", this.agents());
        await this.writeRecord();
    }

    private async openFolder(): Promise<void> {
        await this._deps.saveResume(this.folder, { phase: "startCopilot", createdAt: Date.now() });
        await this._deps.openFolder(this.folder);
    }
}

/** A step failure whose message is already the one line to show. */
export class SqlAppStepError extends Error {}

// ---------------------------------------------------------------------------------------------
// State that crosses the reload, in global state.

const resumeKey = "sqlApp.resume";
const lastParentKey = "sqlApp.lastParent";
const resumeMaxAgeMs = 24 * 60 * 60 * 1000;

export async function saveResume(
    memento: vscode.Memento,
    folderPath: string,
    record: ResumeRecord,
): Promise<void> {
    const all = memento.get<Record<string, ResumeRecord>>(resumeKey, {});
    await memento.update(resumeKey, { ...all, [folderKey(folderPath)]: record });
}

export function peekResume(memento: vscode.Memento, folderPath: string): ResumeRecord | undefined {
    const record = memento.get<Record<string, ResumeRecord>>(resumeKey, {})[folderKey(folderPath)];
    return record && Date.now() - record.createdAt < resumeMaxAgeMs ? record : undefined;
}

export async function clearResume(memento: vscode.Memento, folderPath: string): Promise<void> {
    const all = { ...memento.get<Record<string, ResumeRecord>>(resumeKey, {}) };
    delete all[folderKey(folderPath)];
    // Drop stale entries while here.
    for (const [key, value] of Object.entries(all)) {
        if (!value || Date.now() - value.createdAt >= resumeMaxAgeMs) {
            delete all[key];
        }
    }
    await memento.update(resumeKey, all);
}

export function getLastParent(memento: vscode.Memento): string | undefined {
    return memento.get<string>(lastParentKey);
}

export async function setLastParent(memento: vscode.Memento, parent: string): Promise<void> {
    await memento.update(lastParentKey, parent);
}
