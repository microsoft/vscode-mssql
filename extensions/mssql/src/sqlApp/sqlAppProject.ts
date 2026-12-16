/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// One open SQL app project: its run record, database and app status, checks and tables.

import * as vscode from "vscode";
import * as fs from "fs/promises";
import * as http from "http";
import * as https from "https";
import * as net from "net";
import * as path from "path";
import sqlAppCore, { Catalog, QuickstartRecord } from "../sharedInterfaces/sqlApp/sqlAppCore";
import type { BoardTask, ProjectCheckItem, ProjectState } from "../sharedInterfaces/sqlApp/sqlApp";
import {
    appDatabaseName,
    checkCounts,
    ChecksFile,
    checksFileName,
    isAppRecorded,
    isLocalAppUrl,
    ManualChecks,
    mapChecks,
    parseChecksFile,
    parseRecord,
    recordFileName,
    recordFolder,
    splitServer,
    withBuildDone,
    withoutManualChecks,
} from "./sqlAppModel";
import { containerState, parseEngine, queryTables, startProjectContainer } from "./sqlAppDatabase";
import { boardRecord, readBoard, prepareBoardTask, sameBoardInputs } from "./sqlAppBoard";
import { SqlApp as Loc } from "../constants/locConstants";
import { getErrorMessage } from "../utils/utils";
import { TelemetryActions } from "../sharedInterfaces/telemetry";
import { sendSqlAppEvent } from "./sqlAppTelemetry";

interface DatabaseRecord {
    target?: string;
    engine?: string;
    containerName?: string;
    server?: string;
    port?: number;
    databaseName?: string;
    connectionProfileId?: string;
}

export function recordPath(folder: string): string {
    return path.join(folder, recordFolder, recordFileName);
}

export async function readRecord(folder: string): Promise<QuickstartRecord | undefined> {
    try {
        return parseRecord(await fs.readFile(recordPath(folder), "utf8"));
    } catch {
        return undefined;
    }
}

/** The first workspace folder with a run record. */
export async function findProjectFolder(): Promise<string | undefined> {
    for (const folder of vscode.workspace.workspaceFolders ?? []) {
        if (
            folder.uri.scheme === "file" &&
            ((await readBoard(folder.uri.fsPath)) || (await readRecord(folder.uri.fsPath)))
        ) {
            return folder.uri.fsPath;
        }
    }
    return undefined;
}

/** Any HTTP response at all means the app is up. */
export function probeHttp(url: string, timeoutMs = 2_000): Promise<boolean> {
    return new Promise((resolve) => {
        try {
            const client = url.startsWith("https:") ? https : http;
            const request = client.get(
                url,
                { timeout: timeoutMs, rejectUnauthorized: false },
                (res) => {
                    res.resume();
                    resolve(true);
                },
            );
            request.on("timeout", () => {
                request.destroy();
                resolve(false);
            });
            request.on("error", () => resolve(false));
        } catch {
            resolve(false);
        }
    });
}

export function probeTcp(host: string, port: number, timeoutMs = 3_000): Promise<boolean> {
    return new Promise((resolve) => {
        const socket = net.connect({ host, port });
        const done = (ok: boolean) => {
            socket.destroy();
            resolve(ok);
        };
        socket.setTimeout(timeoutMs, () => done(false));
        socket.once("connect", () => done(true));
        socket.once("error", () => done(false));
    });
}

export class SqlAppProject implements vscode.Disposable {
    private readonly _onDidChange = new vscode.EventEmitter<void>();
    public readonly onDidChange = this._onDidChange.event;
    private readonly _disposables: vscode.Disposable[] = [];
    private _timer: NodeJS.Timeout | undefined;
    private _visible = false;
    private _reloadTimer: NodeJS.Timeout | undefined;
    private _checksFile: ChecksFile | undefined;
    private _refreshing: Promise<void> | undefined;

    public board?: ProjectState["board"];
    public boardTask?: ProjectState["boardTask"];
    private boardExecution?: vscode.TaskExecution;
    private boardPending = false;
    private boardStopping = false;
    public database: ProjectState["database"] = { status: "unknown" };
    public app: ProjectState["app"] = { status: "unknown" };
    public tables: ProjectState["tables"] = { names: [], source: "none" };
    public checksRunning = false;
    public checksLastRun: number | undefined;
    public checksExitCode: number | undefined;

    private constructor(
        public readonly folder: string,
        public record: QuickstartRecord,
        private readonly _catalog: () => Catalog,
        private readonly _log: (line: string) => void,
    ) {
        const watcher = vscode.workspace.createFileSystemWatcher(
            new vscode.RelativePattern(
                vscode.Uri.file(folder),
                `{${recordFolder}/*.json,model/app.json}`,
            ),
        );
        const onFile = () => this.scheduleReload();
        this._disposables.push(
            watcher,
            watcher.onDidChange(onFile),
            watcher.onDidCreate(onFile),
            watcher.onDidDelete(onFile),
            this._onDidChange,
        );
    }

    public static async load(
        folder: string,
        catalog: () => Catalog,
        log: (line: string) => void,
    ): Promise<SqlAppProject | undefined> {
        const board = await readBoard(folder);
        const record = board ? boardRecord(board) : await readRecord(folder);
        if (!record) {
            return undefined;
        }
        const project = new SqlAppProject(folder, record, catalog, log);
        if (board) {
            project.setBoard(board);
            sendSqlAppEvent(TelemetryActions.SqlAppBuildStep, {
                step: "boardImport",
                status: board.kind,
            });
            return project;
        }
        await project.readChecksFile();
        project.database = project.initialDatabaseState();
        project.app = project.record.appUrl
            ? { status: "unknown", url: project.record.appUrl }
            : { status: "notBuilt" };
        return project;
    }

    private setBoard(board: NonNullable<ProjectState["board"]>): void {
        this.board = board;
        this.record = boardRecord(board);
        this.database = { status: "unknown" };
        this.app = { status: "unknown" };
        this.tables = { names: [], source: "none" };
        this._checksFile = undefined;
        this.setPolling(false, this._visible);
    }

    /** Read-only and user initiated. Never evaluate the exported snapshot script. */
    public async compareBoard(target: "receipt" | "starter" = "receipt"): Promise<void> {
        const original = this.board;
        if (
            original?.kind !== "ready" ||
            original.receipt.kind !== (target === "starter" ? "missing" : "record") ||
            this.boardPending ||
            this.boardExecution
        )
            return;
        this.boardPending = true;
        try {
            let board = await readBoard(this.folder, target);
            const current = this.board;
            if (current !== original) {
                // Discard the interrupted result. A redundant metadata refresh
                // permits one new scan. Further changes require a new request.
                if (!sameBoardInputs(original, current)) return;
                board = await readBoard(this.folder, target);
                if (this.board !== current || !sameBoardInputs(original, board)) return;
            }
            this.setBoard(board ?? { kind: "unsupported" });
            this._onDidChange.fire();
            sendSqlAppEvent(TelemetryActions.SqlAppBuildStep, {
                step: target === "starter" ? "boardStarterComparison" : "boardComparison",
                status:
                    board?.kind !== "ready"
                        ? "unavailable"
                        : target === "starter"
                          ? (board.starter?.comparison ?? "unavailable")
                          : board.receipt.kind === "record"
                            ? (board.receipt.comparison ?? "unavailable")
                            : "unavailable",
            });
        } finally {
            this.boardPending = false;
        }
    }

    public async runBoard(task: BoardTask): Promise<void> {
        if (this.board?.kind !== "ready" || this.boardPending || this.boardExecution) return;
        this.boardPending = true;
        try {
            const prepared = await prepareBoardTask(this.folder, task);
            if (!prepared || !vscode.workspace.isTrusted || this.board?.kind !== "ready") return;
            const startedAt = Date.now();
            delete this.board.starter;
            if (this.board.receipt.kind === "record") {
                delete this.board.receipt.comparison;
                delete this.board.receipt.brief;
            }
            this.boardStopping = false;
            this.boardExecution = await vscode.tasks.executeTask(prepared);
            this.boardTask = { task, result: "running" };
            this._onDidChange.fire();
            sendSqlAppEvent(TelemetryActions.SqlAppBuildStep, {
                step: "boardTask",
                task,
                status: "running",
            });
            const listener = vscode.tasks.onDidEndTaskProcess((event) => {
                if (event.execution !== this.boardExecution) return;
                listener.dispose();
                this.boardExecution = undefined;
                this.boardTask = {
                    task,
                    result: this.boardStopping
                        ? "stopped"
                        : event.exitCode === 0
                          ? "passed"
                          : "failed",
                };
                sendSqlAppEvent(
                    TelemetryActions.SqlAppBuildStep,
                    { step: "boardTask", task, status: this.boardTask.result },
                    { seconds: Math.round((Date.now() - startedAt) / 1000) },
                );
                this._onDidChange.fire();
            });
            this._disposables.push(listener);
        } catch {
            this.boardTask = { task, result: "failed" };
            this._onDidChange.fire();
            void vscode.window.showErrorMessage(Loc.boardTaskError);
        } finally {
            this.boardPending = false;
        }
    }

    public stopBoard(): void {
        // Terminating the shell can strand its container on Windows. The
        // dev server accepts "stop" in its dedicated task terminal instead.
        if (this.boardExecution && this.boardTask?.task !== "devSql") {
            this.boardStopping = true;
            this.boardExecution.terminate();
        }
    }

    public get title(): string {
        return this.record.template?.title ?? "";
    }

    public get databaseRecord(): DatabaseRecord {
        const db = this.record.database;
        return db && typeof db === "object" ? (db as DatabaseRecord) : {};
    }

    public get isLocal(): boolean {
        const db = this.databaseRecord;
        return (db.target ?? this.record.options?.database) === "local" && !!db.containerName;
    }

    private initialDatabaseState(): ProjectState["database"] {
        const db = this.databaseRecord;
        if (this.isLocal) {
            return {
                status: "unknown",
                address: `localhost,${db.port ?? 1433}`,
                databaseName: db.databaseName ?? appDatabaseName,
                containerName: db.containerName,
                connectionId: db.connectionProfileId ?? undefined,
            };
        }
        return {
            status: "unknown",
            address: db.server ?? undefined,
            databaseName: db.databaseName ?? undefined,
            connectionId: db.connectionProfileId ?? undefined,
        };
    }

    private scheduleReload(): void {
        if (this._reloadTimer) {
            clearTimeout(this._reloadTimer);
        }
        this._reloadTimer = setTimeout(() => void this.reload(), 300);
    }

    /** Re-reads the record and checks.json after a change on disk. */
    public async reload(): Promise<void> {
        const board = await readBoard(this.folder);
        // Losing the manifest while the editor is open never enables legacy commands.
        if (board || this.board) {
            this.setBoard(board ?? { kind: "unsupported" });
            this._onDidChange.fire();
            return;
        }
        const record = await readRecord(this.folder);
        if (record) {
            const wasRecorded = isAppRecorded(this.record);
            this.record = record;
            if (isAppRecorded(record) && record.journey.build !== "done") {
                // The agent recorded the run command and URL: the build is done.
                const startedAt = (record.building as { startedAt?: number } | undefined)
                    ?.startedAt;
                await this.updateRecord(withBuildDone);
                if (!wasRecorded) {
                    sendSqlAppEvent(
                        TelemetryActions.SqlAppBuildStep,
                        { step: "appRecorded", status: "done", template: record.template.id },
                        startedAt ? { seconds: Math.round((Date.now() - startedAt) / 1000) } : {},
                    );
                }
            }
            this.database = { ...this.initialDatabaseState(), status: this.database.status };
            if (!this.record.appUrl) {
                this.app = { status: "notBuilt" };
            } else if (this.app.url !== this.record.appUrl) {
                this.app = { status: "unknown", url: this.record.appUrl };
                void this.refreshStatus();
            }
        }
        await this.readChecksFile();
        this._onDidChange.fire();
    }

    /** Read, change and write the record, keeping what the agent wrote in between. */
    public async updateRecord(
        change: (record: QuickstartRecord) => QuickstartRecord,
    ): Promise<void> {
        if (this.board || !vscode.workspace.isTrusted) return;
        const current = (await readRecord(this.folder)) ?? this.record;
        const next = change(current);
        await fs.mkdir(path.dirname(recordPath(this.folder)), { recursive: true });
        await fs.writeFile(
            recordPath(this.folder),
            JSON.stringify(next, undefined, 2) + "\n",
            "utf8",
        );
        this.record = next;
        this._onDidChange.fire();
    }

    private async readChecksFile(): Promise<void> {
        try {
            this._checksFile = parseChecksFile(
                await fs.readFile(path.join(this.folder, recordFolder, checksFileName), "utf8"),
            );
        } catch {
            this._checksFile = undefined;
        }
    }

    public get checkTexts(): string[] {
        const item = sqlAppCore.getItem(this._catalog(), this.record.template?.id ?? "");
        return item?.detail?.checks ?? [];
    }

    public get checkItems(): ProjectCheckItem[] {
        return mapChecks(
            this.checkTexts,
            this._checksFile,
            this.record.manualChecks as ManualChecks | undefined,
        );
    }

    /** Polls status every few seconds while the panel is visible, less often otherwise. */
    public setPolling(enabled: boolean, visible: boolean): void {
        this._visible = visible;
        if (this._timer) {
            clearInterval(this._timer);
            this._timer = undefined;
        }
        if (!enabled || this.board) {
            return;
        }
        this._timer = setInterval(() => void this.refreshStatus(), this._visible ? 5_000 : 30_000);
        void this.refreshStatus();
    }

    public refreshStatus(): Promise<void> {
        if (!this._refreshing) {
            this._refreshing = this.doRefreshStatus().finally(() => (this._refreshing = undefined));
        }
        return this._refreshing;
    }

    private async doRefreshStatus(): Promise<void> {
        if (this.board || !vscode.workspace.isTrusted) return;
        const before = JSON.stringify([this.database, this.app]);
        const db = this.databaseRecord;
        const engine = parseEngine(db.engine);
        if (this.isLocal && engine && db.containerName) {
            const state = await containerState(engine, db.containerName);
            this.database = {
                ...this.database,
                status:
                    state === "running"
                        ? "running"
                        : state === "stopped"
                          ? "stopped"
                          : this.database.status === "starting"
                            ? "starting"
                            : "error",
                detail:
                    state === "missing"
                        ? Loc.containerMissing(db.containerName)
                        : state === "error"
                          ? Loc.containerEngineUnavailable
                          : undefined,
            };
        } else if (db.server) {
            const { host, port } = splitServer(db.server);
            this.database = {
                ...this.database,
                status: (await probeTcp(host, port)) ? "running" : "unknown",
            };
        }
        const url = this.record.appUrl;
        if (!url) {
            this.app = { status: "notBuilt" };
        } else if (isLocalAppUrl(url)) {
            this.app = { status: (await probeHttp(url)) ? "running" : "stopped", url };
        } else {
            this.app = { status: "unknown", url };
        }
        if (JSON.stringify([this.database, this.app]) !== before) {
            this._onDidChange.fire();
        }
    }

    public async refreshTables(): Promise<void> {
        if (this.board) return;
        const db = this.databaseRecord;
        const engine = parseEngine(db.engine);
        const databaseName = db.databaseName ?? appDatabaseName;
        if (this.isLocal && engine && db.containerName && this.database.status === "running") {
            try {
                const names = await queryTables(engine, db.containerName, databaseName);
                if (names.length) {
                    this.tables = { names, source: "database", databaseName };
                    this._onDidChange.fire();
                    return;
                }
            } catch (error) {
                this._log(`Could not list the tables: ${getErrorMessage(error)}`);
            }
        }
        const item = sqlAppCore.getItem(this._catalog(), this.record.template?.id ?? "");
        const names = item?.detail?.tables ?? [];
        this.tables = names.length ? { names, source: "template" } : { names: [], source: "none" };
        this._onDidChange.fire();
    }

    public async startDatabase(): Promise<void> {
        if (this.board || !vscode.workspace.isTrusted) return;
        const db = this.databaseRecord;
        const engine = parseEngine(db.engine);
        if (!this.isLocal || !engine || !db.containerName) {
            return;
        }
        this.database = { ...this.database, status: "starting", detail: undefined };
        this._onDidChange.fire();
        try {
            await startProjectContainer(engine, db.containerName);
            this.database = { ...this.database, status: "running" };
        } catch (error) {
            this._log(`Could not start ${db.containerName}: ${getErrorMessage(error)}`);
            this.database = { ...this.database, status: "error", detail: Loc.databaseNotReady };
        }
        this._onDidChange.fire();
        void this.refreshTables();
    }

    /**
     * Runs tasks.check as a visible VS Code task, waits for its exit code, then reads
     * .azuresql/checks.json. Returns false when there is no check command.
     */
    public async runChecks(): Promise<boolean> {
        if (this.board || !vscode.workspace.isTrusted) return false;
        const command = this.record.tasks?.check;
        if (!command || this.checksRunning) {
            return false;
        }
        this.checksRunning = true;
        this._onDidChange.fire();
        const startedAt = Date.now();
        let exitCode: number | undefined;
        try {
            const scope =
                vscode.workspace.getWorkspaceFolder(vscode.Uri.file(this.folder)) ??
                vscode.TaskScope.Workspace;
            const task = new vscode.Task(
                { type: "shell", sqlApp: "check" },
                scope,
                Loc.checkTaskName,
                Loc.outputChannelName,
                new vscode.ShellExecution(command, { cwd: this.folder }),
            );
            task.presentationOptions = {
                reveal: vscode.TaskRevealKind.Always,
                panel: vscode.TaskPanelKind.Dedicated,
            };
            const execution = await vscode.tasks.executeTask(task);
            exitCode = await new Promise<number | undefined>((resolve) => {
                const timer = setTimeout(() => {
                    listener.dispose();
                    resolve(undefined);
                }, 15 * 60_000);
                const listener = vscode.tasks.onDidEndTaskProcess((e) => {
                    if (e.execution === execution) {
                        clearTimeout(timer);
                        listener.dispose();
                        resolve(e.exitCode);
                    }
                });
            });
        } catch (error) {
            this._log(`The check command did not run: ${getErrorMessage(error)}`);
        }
        let fresh: ChecksFile | undefined;
        try {
            const file = path.join(this.folder, recordFolder, checksFileName);
            const stat = await fs.stat(file);
            if (stat.mtimeMs >= startedAt - 1000) {
                fresh = parseChecksFile(await fs.readFile(file, "utf8"));
            }
        } catch {
            fresh = undefined;
        }
        if (fresh) {
            this._checksFile = fresh;
            await this.updateRecord((r) =>
                withoutManualChecks(
                    r,
                    fresh.items.map((i) => i.index),
                ),
            );
        }
        this.checksExitCode = fresh ? undefined : exitCode;
        this.checksLastRun = Date.now();
        this.checksRunning = false;
        const counts = checkCounts(this.checkItems);
        sendSqlAppEvent(
            TelemetryActions.SqlAppChecksRun,
            { template: this.record.template.id, perItem: String(!!fresh) },
            { pass: counts.pass, fail: counts.fail, exitCode: exitCode ?? -1 },
        );
        this._onDidChange.fire();
        return true;
    }

    public dispose(): void {
        if (this._timer) {
            clearInterval(this._timer);
        }
        if (this._reloadTimer) {
            clearTimeout(this._reloadTimer);
        }
        this._disposables.forEach((d) => d.dispose());
    }
}
