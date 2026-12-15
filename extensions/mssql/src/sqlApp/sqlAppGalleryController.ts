/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// The "Build a SQL app" panel: gallery, template detail, the Build panel and build progress.

import * as vscode from "vscode";
import { boardWorkspaceUrl } from "./sqlAppBoard";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { WebviewPanelController } from "../controllers/webviewPanelController";
import sqlAppCore, { Template, TemplateOptions } from "../sharedInterfaces/sqlApp/sqlAppCore";
import {
    BuildPanelState,
    BuildTarget,
    DeepLinkArrival,
    ReadyCheckId,
    ReadyCheckRow,
    ReadyFixId,
    SqlAppReducers,
    SqlAppWebviewState,
} from "../sharedInterfaces/sqlApp/sqlApp";
import { SqlAppHost, readBundledBrief, registerSqlAppRequests } from "./sqlAppHost";
import {
    blockingCount,
    buildNextSteps,
    checkingRow,
    displayPath,
    ideaOptions,
    isValidFolderName,
    readyCheckOrder,
    readyCheckSummary,
    runtimeIdsFor,
    runtimeInstallLinks,
    suggestFolderName,
    uniqueFolderName,
    upsertRow,
} from "./sqlAppModel";
import { ReadyCheckProbes, choosePort, runQuietly, runReadyCheck } from "./sqlAppReadyCheck";
import { probeEngines } from "./sqlAppDatabase";
import { probeCopilot, signInToCopilot, copilotChatExtensionId } from "./sqlAppCopilot";
import { BuildPipeline, getLastParent, saveResume, setLastParent } from "./sqlAppPipeline";
import * as dockerUtils from "../docker/dockerUtils";
import { VsCodeAzureHelper } from "../connectionconfig/azureHelpers";
import { cmdDeployNewDatabase } from "../constants/constants";
import { DeploymentType } from "../sharedInterfaces/deployment";
import { SqlApp as Loc } from "../constants/locConstants";
import { TelemetryActions } from "../sharedInterfaces/telemetry";
import { sendSqlAppEvent } from "./sqlAppTelemetry";
import { getErrorMessage } from "../utils/utils";

type Route = SqlAppWebviewState["initialRoute"];

function folderHasEntries(fullPath: string): boolean {
    try {
        return fs.readdirSync(fullPath).length > 0;
    } catch {
        return false;
    }
}

export class SqlAppGalleryController extends WebviewPanelController<
    SqlAppWebviewState,
    SqlAppReducers
> {
    private _checkRun = 0;
    private _folderNameCustomized = false;
    private _pipeline: BuildPipeline | undefined;

    constructor(
        private readonly _host: SqlAppHost,
        options: { route?: Route; deepLink?: DeepLinkArrival },
    ) {
        super(
            _host.context,
            "sqlApp",
            "sqlAppGallery",
            {
                mode: "gallery",
                catalog: _host.catalogService.catalog,
                catalogStatus: _host.catalogService.current.status,
                thumbnailBaseUri: "",
                routeNonce: 1,
                hostArch: process.arch,
                workspaceAvailable: !!boardWorkspaceUrl("task-board"),
                ...(options.route ? { initialRoute: options.route } : {}),
                ...(options.deepLink ? { deepLink: options.deepLink } : {}),
            },
            {
                title: Loc.galleryTitle,
                viewColumn: vscode.ViewColumn.Active,
                iconPath: {
                    dark: vscode.Uri.joinPath(
                        _host.context.extensionUri,
                        "media",
                        "database_dark.svg",
                    ),
                    light: vscode.Uri.joinPath(
                        _host.context.extensionUri,
                        "media",
                        "database_light.svg",
                    ),
                },
            },
        );
        this.state = {
            ...this.state,
            thumbnailBaseUri: this.panel.webview
                .asWebviewUri(
                    vscode.Uri.joinPath(
                        _host.context.extensionUri,
                        "media",
                        "sqlApp",
                        "thumbnails",
                    ),
                )
                .toString()
                .replace(/\/$/, ""),
        };
        registerSqlAppRequests(this, _host);
        this.registerReducers();
        this.registerDisposable(
            _host.catalogService.onDidChange((result) => {
                this.state = {
                    ...this.state,
                    catalog: result.catalog,
                    catalogStatus: result.status,
                };
            }),
        );
        this.registerDisposable(
            this.panel.onDidChangeViewState(() => {
                // Back from the deployment wizard: offer the new connection.
                if (this.panel.visible && this.state.build && !this.state.build.progress) {
                    void this.refreshConnections();
                }
            }),
        );
        void _host.catalogService.load();
    }

    /** Navigates an open panel (a second command or deep link). */
    public navigate(route: Route | undefined, deepLink?: DeepLinkArrival): void {
        this.state = {
            ...this.state,
            initialRoute: route,
            routeNonce: this.state.routeNonce + 1,
            deepLink,
        };
    }

    private get catalog() {
        return this.state.catalog;
    }

    private patchBuild(patch: Partial<BuildPanelState>): SqlAppWebviewState {
        if (!this.state.build) {
            return this.state;
        }
        this.state = { ...this.state, build: { ...this.state.build, ...patch } };
        return this.state;
    }

    private item(target: BuildTarget): Template | undefined {
        return target.kind === "template"
            ? sqlAppCore.getItem(this.catalog, target.templateId)
            : undefined;
    }

    private normalize(target: BuildTarget, raw?: Partial<TemplateOptions>): TemplateOptions {
        const item = this.item(target);
        return item ? sqlAppCore.normalizeOptions(this.catalog, item, raw) : ideaOptions(raw);
    }

    private defaultParent(): string {
        const last = getLastParent(this._host.context.globalState);
        if (last && fs.existsSync(last)) {
            return last;
        }
        return path.join(os.homedir(), "source");
    }

    private folderChoice(parent: string, name: string): BuildPanelState["folder"] {
        const full = path.join(parent, name);
        return {
            parent,
            name,
            display: displayPath(full, os.homedir()),
            conflict: folderHasEntries(full),
        };
    }

    private suggestFolder(target: BuildTarget, options: TemplateOptions, parent: string) {
        const base = suggestFolderName(target, options);
        const name = uniqueFolderName(base, (n) => folderHasEntries(path.join(parent, n)));
        return this.folderChoice(parent, name);
    }

    private probes(): ReadyCheckProbes {
        const installer = this._host.skillsInstaller();
        return {
            engines: () => probeEngines(),
            canStartDocker: () => true,
            copilot: () => probeCopilot(),
            skills: async () => ({
                supported: !!installer?.isSupported,
                installed: installer ? await installer.isInstalled() : false,
            }),
            runtime: (command) => runQuietly(command),
            isPortFree: (port) => dockerUtils.isHostPortAvailable(port),
            findFreePort: (start) => dockerUtils.findAvailablePortWithoutDocker(start),
            azureSignedIn: async () => {
                try {
                    return await VsCodeAzureHelper.isSignedIn();
                } catch {
                    return false;
                }
            },
        };
    }

    private nextSteps(build: BuildPanelState) {
        const label = build.connections.find((c) => c.id === build.connectionId)?.label;
        return buildNextSteps(build.options, build.port, label);
    }

    /** Runs all Ready check rows (or some), updating the state as each finishes. */
    private startReadyCheck(only?: ReadyCheckId[]): void {
        const build = this.state.build;
        if (!build) {
            return;
        }
        const run = ++this._checkRun;
        const order = readyCheckOrder(build.target, build.options.database);
        const ids = only ? order.filter((id) => only.includes(id)) : order;
        let rows = only
            ? build.readyCheck.filter((r) => order.includes(r.id))
            : ([] as ReadyCheckRow[]);
        for (const id of ids) {
            rows = upsertRow(rows, checkingRow(id), order);
        }
        this.patchBuild({ readyCheck: rows, checking: true });
        void runReadyCheck(
            {
                catalog: this.catalog,
                target: build.target,
                item: this.item(build.target),
                options: build.options,
                connections: build.connections,
                connectionId: build.connectionId,
                only: ids,
            },
            this.probes(),
            (row) => {
                if (run !== this._checkRun || !this.state.build) {
                    return;
                }
                this.patchBuild({ readyCheck: upsertRow(this.state.build.readyCheck, row, order) });
            },
        ).then(({ port }) => {
            if (run !== this._checkRun || !this.state.build) {
                return;
            }
            const current = this.state.build;
            const next = { ...current, checking: false, ...(port > 0 ? { port } : {}) };
            this.patchBuild({ checking: false, port: next.port, nextSteps: this.nextSteps(next) });
            if (!only) {
                sendSqlAppEvent(TelemetryActions.SqlAppReadyCheck, {
                    template:
                        current.target.kind === "template" ? current.target.templateId : "idea",
                    database: current.options.database,
                    ...readyCheckSummary(current.readyCheck),
                });
            }
        });
    }

    private async refreshConnections(): Promise<void> {
        const connections = await this._host.connections.listChoices();
        const build = this.state.build;
        if (!build) {
            return;
        }
        const connectionId = connections.some((c) => c.id === build.connectionId)
            ? build.connectionId
            : undefined;
        this.patchBuild({ connections, connectionId });
        if (build.options.database !== "local") {
            this.startReadyCheck(["connection"]);
        }
    }

    private registerReducers(): void {
        this.registerReducer("openBuild", async (_state, { target, options }) => {
            const safeTarget: BuildTarget =
                target.kind === "idea"
                    ? {
                          kind: "idea",
                          idea: sqlAppCore.sanitizeUserText(
                              target.idea,
                              this.catalog.ideas.maxLength,
                          ),
                      }
                    : target;
            const normalized = this.normalize(safeTarget, options);
            this._folderNameCustomized = false;
            const connections = await this._host.connections.listChoices().catch(() => []);
            const port = normalized.database === "local" ? await choosePort(this.probes()) : 0;
            const build: BuildPanelState = {
                target: safeTarget,
                options: normalized,
                folder: this.suggestFolder(safeTarget, normalized, this.defaultParent()),
                readyCheck: [],
                checking: true,
                connections,
                port: port > 0 ? port : 1433,
                nextSteps: [],
            };
            build.nextSteps = this.nextSteps(build);
            this.state = { ...this.state, build };
            this.startReadyCheck();
            return this.state;
        });

        this.registerReducer("updateBuildOptions", async (_state, { options, connectionId }) => {
            const build = this.state.build;
            if (!build) {
                return this.state;
            }
            const merged = this.normalize(build.target, { ...build.options, ...options });
            const databaseChanged = merged.database !== build.options.database;
            const stackChanged =
                merged.stack !== build.options.stack || merged.start !== build.options.start;
            let folder = build.folder;
            if (!this._folderNameCustomized && merged.businessName !== build.options.businessName) {
                folder = this.suggestFolder(build.target, merged, build.folder.parent);
            }
            const next: BuildPanelState = {
                ...build,
                options: merged,
                folder,
                connectionId: connectionId ?? build.connectionId,
                // Back to the form after a failed build when the database changes.
                progress:
                    build.progress?.status === "failed" && databaseChanged
                        ? undefined
                        : build.progress,
            };
            if (databaseChanged && merged.database !== "local") {
                next.connections = await this._host.connections.listChoices().catch(() => []);
            }
            if (databaseChanged && merged.database === "local" && next.port <= 0) {
                next.port = 1433;
            }
            next.nextSteps = this.nextSteps(next);
            this.state = { ...this.state, build: next };
            if (databaseChanged) {
                this.startReadyCheck();
            } else if (stackChanged) {
                this.startReadyCheck(["runtime"]);
            } else if (connectionId !== undefined) {
                this.startReadyCheck(["connection"]);
            }
            return this.state;
        });

        this.registerReducer("chooseFolder", async () => {
            const build = this.state.build;
            if (!build) {
                return this.state;
            }
            const picked = await vscode.window.showOpenDialog({
                canSelectFiles: false,
                canSelectFolders: true,
                canSelectMany: false,
                defaultUri: vscode.Uri.file(
                    fs.existsSync(build.folder.parent) ? build.folder.parent : os.homedir(),
                ),
                openLabel: Loc.chooseFolderLabel,
                title: Loc.chooseFolderTitle,
            });
            if (!picked?.[0] || !this.state.build) {
                return this.state;
            }
            const chosen = picked[0].fsPath;
            // An empty folder becomes the project folder; any other folder is the parent.
            if (!folderHasEntries(chosen)) {
                this._folderNameCustomized = true;
                return this.patchBuild({
                    folder: this.folderChoice(path.dirname(chosen), path.basename(chosen)),
                });
            }
            const name = uniqueFolderName(this.state.build.folder.name, (n) =>
                folderHasEntries(path.join(chosen, n)),
            );
            return this.patchBuild({ folder: this.folderChoice(chosen, name) });
        });

        this.registerReducer("setFolderName", async (_state, { name }) => {
            const build = this.state.build;
            if (!build) {
                return this.state;
            }
            const trimmed = (name ?? "").trim();
            if (!isValidFolderName(trimmed)) {
                // Keep the name the user sees, flagged as a conflict until it is valid.
                return this.patchBuild({
                    folder: { ...build.folder, name: trimmed, conflict: true },
                });
            }
            this._folderNameCustomized = true;
            return this.patchBuild({ folder: this.folderChoice(build.folder.parent, trimmed) });
        });

        this.registerReducer("runReadyFix", async (_state, { rowId, fixId }) => {
            await this.runFix(rowId, fixId);
            return this.state;
        });

        this.registerReducer("recheck", async () => {
            this.startReadyCheck();
            return this.state;
        });

        this.registerReducer("startBuild", async () => {
            const build = this.state.build;
            if (
                !build ||
                build.checking ||
                blockingCount(build) > 0 ||
                build.progress?.status === "running"
            ) {
                return this.state;
            }
            await this.startBuild(build);
            return this.state;
        });

        this.registerReducer("retryBuildStep", async (_state, { stepId }) => {
            if (this._pipeline && this.state.build?.progress?.status === "failed") {
                void this._pipeline.run(stepId);
            }
            return this.state;
        });

        this.registerReducer("closeBuild", async () => {
            if (this.state.build?.progress?.status === "running") {
                return this.state;
            }
            this._checkRun++;
            this._pipeline = undefined;
            this.state = { ...this.state, build: undefined };
            return this.state;
        });

        this.registerReducer("dismissDeepLink", async () => {
            this.state = { ...this.state, deepLink: undefined };
            return this.state;
        });

        this.registerReducer("retryCatalog", async () => {
            const result = await this._host.catalogService.load(true);
            this.state = { ...this.state, catalog: result.catalog, catalogStatus: result.status };
            return this.state;
        });
    }

    private shortPromptForCopy(build: BuildPanelState): string {
        const item = this.item(build.target);
        if (item) {
            return sqlAppCore.renderAppPrompt(this.catalog, item, build.options, {
                form: "short",
                host: "web",
            }).text;
        }
        return sqlAppCore.renderIdeaPrompt(
            this.catalog,
            build.target.kind === "idea" ? build.target.idea : "",
            { host: "web", database: build.options.database },
        ).text;
    }

    private async setDatabase(database: TemplateOptions["database"]): Promise<void> {
        const build = this.state.build;
        if (!build) {
            return;
        }
        const options = { ...build.options, database };
        const connections =
            database === "local"
                ? build.connections
                : await this._host.connections.listChoices().catch(() => []);
        const next: BuildPanelState = {
            ...build,
            options,
            connections,
            progress: build.progress?.status === "running" ? build.progress : undefined,
        };
        next.nextSteps = this.nextSteps(next);
        this.state = { ...this.state, build: next };
        this.startReadyCheck();
    }

    private async runFix(rowId: ReadyCheckId, fixId: ReadyFixId): Promise<void> {
        const build = this.state.build;
        if (!build) {
            return;
        }
        try {
            switch (fixId) {
                case "useFreeDatabase":
                    await this.setDatabase("free");
                    return;
                case "useExistingDatabase":
                    await this.setDatabase("existing");
                    return;
                case "installContainerRuntime":
                    await vscode.env.openExternal(
                        vscode.Uri.parse(dockerUtils.dockerInstallErrorLink),
                    );
                    return;
                case "startContainerRuntime": {
                    this.startReadyCheckRowChecking(rowId);
                    const result = await dockerUtils.startDocker();
                    if (!result.success && result.error) {
                        this._host.output.appendLine(result.error);
                    }
                    this.startReadyCheck(["containerRuntime"]);
                    return;
                }
                case "signInCopilot":
                    await signInToCopilot();
                    this.startReadyCheck(["copilot"]);
                    return;
                case "installCopilot":
                    await vscode.commands.executeCommand(
                        "workbench.extensions.installExtension",
                        copilotChatExtensionId,
                    );
                    this.startReadyCheck(["copilot"]);
                    return;
                case "copyPromptInstead": {
                    await vscode.env.clipboard.writeText(this.shortPromptForCopy(build));
                    sendSqlAppEvent(TelemetryActions.SqlAppAgentHandoff, {
                        how: "copy",
                        kind: build.target.kind === "idea" ? "idea" : "short",
                        template:
                            build.target.kind === "template" ? build.target.templateId : "idea",
                    });
                    void vscode.window.showInformationMessage(Loc.promptCopied);
                    this._checkRun++;
                    this.state = { ...this.state, build: undefined };
                    return;
                }
                case "installSkills": {
                    const installer = this._host.skillsInstaller();
                    if (installer) {
                        this.startReadyCheckRowChecking(rowId);
                        await installer.install();
                    }
                    this.startReadyCheck(["skills"]);
                    return;
                }
                case "installRuntime": {
                    const item = this.item(build.target);
                    const ids = item ? runtimeIdsFor(item, build.options) : [];
                    const link = ids.map((id) => runtimeInstallLinks[id]).find(Boolean);
                    if (link) {
                        await vscode.env.openExternal(vscode.Uri.parse(link));
                    }
                    return;
                }
                case "signInAzure":
                    await VsCodeAzureHelper.signIn();
                    this.startReadyCheck(["azureAccount"]);
                    return;
                case "createFreeDatabase":
                    await vscode.commands.executeCommand(cmdDeployNewDatabase, {
                        deploymentType: DeploymentType.AzureSqlDatabase,
                    });
                    return;
                case "retry":
                    this.startReadyCheck([rowId]);
                    return;
            }
        } catch (error) {
            this._host.output.appendLine(`${fixId}: ${getErrorMessage(error)}`);
            this.startReadyCheck([rowId]);
        }
    }

    private startReadyCheckRowChecking(rowId: ReadyCheckId): void {
        const build = this.state.build;
        if (!build) {
            return;
        }
        const order = readyCheckOrder(build.target, build.options.database);
        this.patchBuild({ readyCheck: upsertRow(build.readyCheck, checkingRow(rowId), order) });
    }

    private async startBuild(build: BuildPanelState): Promise<void> {
        const folderPath = path.join(build.folder.parent, build.folder.name);
        sendSqlAppEvent(TelemetryActions.SqlAppBuildClicked, {
            template: build.target.kind === "template" ? build.target.templateId : "idea",
            mode: build.target.kind === "template" ? build.options.start : "idea",
            database: build.options.database,
        });
        await setLastParent(this._host.context.globalState, build.folder.parent);
        const host = this._host;
        const output = host.output;
        output.appendLine(Loc.outputBuildStarted(new Date().toLocaleString()));
        this._pipeline = new BuildPipeline(
            {
                catalog: this.catalog,
                target: build.target,
                item: this.item(build.target),
                options: build.options,
                folderPath,
                port: build.port,
                connectionId: build.connectionId,
            },
            {
                log: (line) => output.appendLine(line),
                readBrief: (briefPath) => readBundledBrief(host.context, briefPath),
                startDocker: async () => (await dockerUtils.startDocker()).success,
                isPortFree: (port) => dockerUtils.isHostPortAvailable(port),
                findFreePort: (start) => dockerUtils.findAvailablePortWithoutDocker(start),
                saveContainerProfile: (info) => host.connections.saveContainerProfile(info),
                readConnectionForEnv: (id) => host.connections.readForEnv(id),
                saveResume: (folder, record) =>
                    saveResume(host.context.globalState, folder, record),
                openFolder: async (folder) => {
                    await vscode.commands.executeCommand(
                        "vscode.openFolder",
                        vscode.Uri.file(folder),
                        {
                            forceReuseWindow: true,
                        },
                    );
                },
            },
            (steps, status) => {
                const pipelinePort = this._pipeline?.port;
                this.patchBuild({
                    progress: { steps, status },
                    ...(pipelinePort && pipelinePort !== this.state.build?.port
                        ? { port: pipelinePort }
                        : {}),
                });
            },
        );
        void this._pipeline.run();
    }
}
