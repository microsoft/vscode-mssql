/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { exec } from "child_process";
import * as fs from "fs";
import * as path from "path";
import * as vscode from "vscode";
import { sendActionEvent } from "extension-toolkit/vscode";
import {
    applyPendingLocalMigrations,
    canStopOnline,
    checkPrerequisite,
    ensureLocalSqlContainer,
    getOnlineRunState,
    installPrerequisite,
    MIN_NODE_MAJOR,
    PrerequisiteId,
    PrerequisiteState,
    prerequisitesFor,
    localSqlContainerExists,
    readSchemaSnapshot,
    readSqlAppConfig,
    RunLogEntry,
    RunLogger,
    SchemaTableChange,
    SqlAppConfig,
    SqlAppsEngine,
    type AppStatusDetails,
} from "sql-apps";

import { SqlApps as Loc } from "../constants/locConstants";
import { WebviewPanelController } from "../controllers/webviewPanelController";
import {
    SqlAppBuildProblem,
    SqlAppBuildReducers,
    SqlAppBuildStep,
    SqlAppBuildWebviewState,
    SqlAppAddAccountRequest,
    SqlAppCliSignInRequest,
    SqlAppDeleteAppRequest,
    SqlAppDeletePartId,
    SqlAppDeletionActionRequest,
    SqlAppDeployRequest,
    SqlAppDeploySelectRequest,
    SqlAppDeploySettings,
    SqlAppOpenInNewWindowRequest,
    SqlAppOpenLocalRequest,
    SqlAppOpenDeleteDialogRequest,
    SqlAppOpenOnlineRequest,
    SqlAppPendingChange,
    SqlAppPendingChanges,
    SqlAppRetryRequest,
    SqlAppOnlineCard,
    SqlAppRevealDatabaseRequest,
    SqlAppRevealFolderRequest,
    SqlAppReviewChangesRequest,
    SqlAppRunLocalRequest,
    SqlAppSetOnlineRunningRequest,
    SqlAppShowTerminalRequest,
    SqlAppSignInRequest,
    SqlAppStepState,
    SqlAppStopLocalRequest,
    SqlAppTable,
} from "../sharedInterfaces/sqlAppBuild";
import { SqlAppDeployTarget, SqlAppStackId } from "../sharedInterfaces/sqlAppsNewApp";
import { TelemetryActions, TelemetryViews } from "../sharedInterfaces/telemetry";
import {
    readBuildRecord,
    SqlAppBuildRecord,
    timelineMeasurements,
    writeBuildRecord,
} from "./sqlAppBuildRecord";
import { isDryRun, SqlAppBuildTracker, SqlAppRunLogReader } from "./sqlAppBuildTracker";
import { hasLocalDatabase, rememberFabricSqlDatabase } from "./sqlAppDatabases";
import { deletionParts, deletionSteps, SqlAppDeletions } from "./sqlAppDeletion";
import { SqlAppDeployPanelModel } from "./sqlAppDeployPanel";
import { lastAzureDeployKey, lastFabricDeployKey, SqlAppsCommand } from "./sqlAppsConstants";
import { SqlAppAgentSession, sqlAppAgentLabel, startSqlAppAgent } from "./sqlAppsAgentLauncher";
import { stackLabel } from "./sqlAppsCatalog";
import { sqlAppsRuntimePaths } from "./sqlAppsEngineHost";
import { countChangedFiles, isAppRepository } from "./sqlAppsGit";

/** While the agent builds, run logs are also polled in case a file event is missed. */
const POLL_MS = 4000;
/** How long the checks wait for the app to respond after the agent started it. */
const CHECK_TIMEOUT_MS = 45_000;
const CHECK_RETRY_MS = 2000;
const INSTALL_TIMEOUT_MS = 10 * 60 * 1000;
/** After the checks pass, a build whose agent does not report done finishes after this quiet spell. */
const AGENT_IDLE_MS = 3 * 60 * 1000;
/** While the agent builds, this long with no tool call and no file change shows a notice. */
const AGENT_QUIET_MS = 5 * 60 * 1000;
/** The online app's run state is asked from Azure at most this often. */
const RUN_STATE_TTL_MS = 30_000;

function samePath(a: string, b: string): boolean {
    const norm = (p: string) =>
        process.platform === "win32" ? path.resolve(p).toLowerCase() : path.resolve(p);
    return norm(a) === norm(b);
}

function errorText(err: unknown): string {
    return err instanceof Error ? err.message : String(err);
}

function shell(command: string, cwd: string, timeout: number): Promise<void> {
    return new Promise((resolve, reject) => {
        exec(command, { cwd, timeout, maxBuffer: 20 * 1024 * 1024 }, (err) =>
            err ? reject(err) : resolve(),
        );
    });
}

/** The page's table cards from the schema comparison: deleted columns come last. */
export function pageTables(tables: SchemaTableChange[]): SqlAppTable[] {
    return tables.map((table) => {
        const changes = new Map(table.columnChanges.map((c) => [c.name.toLowerCase(), c.change]));
        const deletedColumns =
            table.change === "deleted"
                ? []
                : table.columnChanges.filter((c) => c.change === "deleted");
        return {
            name: table.name,
            columns: [
                ...table.columns.map((c) => {
                    const change =
                        table.change === "modified" ? changes.get(c.name.toLowerCase()) : undefined;
                    return {
                        name: c.name,
                        ...(c.primaryKey ? { primaryKey: true } : {}),
                        ...(c.references ? { references: c.references } : {}),
                        ...(change ? { change } : {}),
                    };
                }),
                ...deletedColumns.map((c) => ({ name: c.name, change: "deleted" as const })),
            ],
            ...(table.change ? { change: table.change } : {}),
        };
    });
}

function prerequisiteStepId(id: PrerequisiteId): string {
    return `prereq-${id}`;
}

/** What a failed prerequisite step says after its name. */
function prerequisiteDetail(state: PrerequisiteState): string {
    if (state.notRunning) {
        return Loc.prereqNotRunning;
    }
    if (state.tooOld) {
        return Loc.prereqTooOld(state.version ?? "");
    }
    return state.id === "az" ? Loc.prereqNeededToDeploy : Loc.prereqNotInstalled;
}

/** The problem a failed prerequisite shows, with Try again and a link to get it. */
function prerequisiteProblem(state: PrerequisiteState): SqlAppBuildProblem {
    const name = Loc.prereqName(state.id);
    if (state.notRunning) {
        return {
            message: Loc.prereqNotRunningMessage(name),
            fix: Loc.prereqStartFix(name),
            agentHasIt: false,
        };
    }
    return {
        message: state.tooOld
            ? Loc.prereqTooOldMessage(name, state.version ?? "", String(MIN_NODE_MAJOR))
            : Loc.prereqMissingMessage(name),
        fix: Loc.prereqInstallFix(name),
        agentHasIt: false,
        link: state.link,
    };
}

/** "localhost:5173" from "http://localhost:5173". */
function hostOf(url: string | undefined): string | undefined {
    try {
        return url ? new URL(url).host : undefined;
    } catch {
        return url;
    }
}

function epoch(iso: string | undefined): number | undefined {
    const ms = iso ? Date.parse(iso) : NaN;
    return Number.isNaN(ms) ? undefined : ms;
}

/** Set up, Build, and Check times from the build record, for the step timers. */
export function stepTimesOf(
    record: SqlAppBuildRecord | undefined,
    startedAt: number,
): SqlAppBuildWebviewState["stepTimes"] {
    if (!record) {
        return {};
    }
    const agentStarted = epoch(record.agentStartedAt);
    const finished = epoch(record.finishedAt);
    const timeline = record.timeline ?? {};
    const checksStarted = epoch(timeline.checksStartedAt);
    const checksPassed = epoch(timeline.checksPassedAt);
    // The checks can pass while the agent still works; Build ends when it reports done.
    const buildEnded = epoch(timeline.agentDoneAt) ?? finished;
    return {
        setup: { startedAt, endedAt: agentStarted },
        ...(agentStarted ? { build: { startedAt: agentStarted, endedAt: buildEnded } } : {}),
        ...(checksStarted
            ? {
                  check: {
                      startedAt: checksStarted,
                      endedAt:
                          checksPassed !== undefined && checksPassed >= checksStarted
                              ? checksPassed
                              : undefined,
                  },
              }
            : {}),
    };
}

/** "SqlApps\\my-app": the app folder's parent and its own name. */
export function folderLabelOf(appDir: string): string {
    const resolved = path.resolve(appDir);
    return path.join(path.basename(path.dirname(resolved)), path.basename(resolved));
}

// Files the schema change writes: migrations, Rayfin entities, and the generated table code.
const SCHEMA_FILE = /^(db|rayfin[\\/]data)[\\/]|(^|[\\/])src[\\/]generated[\\/]/i;
const SCREEN_FILE = /(^|[\\/])(screens|pages)[\\/][^\\/]+\.tsx?$/i;

/**
 * The changes "Update online" sends: the schema changes (from the comparison with the app online)
 * and the app's files. Schema files are left out of the app's list: their changes are the schema
 * changes.
 */
export function pendingChanges(
    tables: SchemaTableChange[],
    notOnline: AppStatusDetails["changesNotOnline"],
): SqlAppPendingChanges {
    const database: SqlAppPendingChange[] = [];
    const newTables: string[] = [];
    for (const table of tables) {
        if (table.change === "added") {
            newTables.push(table.name);
            database.push({ change: "added", name: table.name, note: Loc.changeNewTable });
        } else if (table.change === "deleted") {
            database.push({
                change: "deleted",
                name: table.name,
                note: Loc.changeRemoved,
                deletesData: true,
            });
        } else if (table.change === "modified") {
            for (const column of table.columnChanges) {
                const name = `${table.name}.${column.name}`;
                if (column.change === "added") {
                    database.push({ change: "added", name, note: Loc.changeNewColumn });
                } else if (column.change === "deleted") {
                    database.push({
                        change: "deleted",
                        name,
                        note: Loc.changeRemoved,
                        deletesData: true,
                    });
                } else {
                    database.push({
                        change: "modified",
                        name,
                        note:
                            column.nullable?.to === false
                                ? Loc.changeNowRequired
                                : column.nullable?.to === true
                                  ? Loc.changeNowOptional
                                  : column.type
                                    ? Loc.changeNowType(column.type.to)
                                    : undefined,
                    });
                }
            }
        }
    }
    const app: SqlAppPendingChange[] = (notOnline.fileChanges ?? [])
        .filter((file) => !SCHEMA_FILE.test(file.path))
        .map((file) => {
            const name = path.basename(file.path);
            const note =
                file.status === "deleted"
                    ? Loc.changeRemoved
                    : file.status === "added" && SCREEN_FILE.test(file.path)
                      ? Loc.changeNewScreen
                      : name === "dab-config.json" && newTables.length > 0
                        ? Loc.changeApiFor(newTables.join(", "))
                        : undefined;
            return { change: file.status, name, path: file.path, ...(note ? { note } : {}) };
        });
    // Deployed before file changes were recorded: only commits are known.
    if (
        app.length === 0 &&
        notOnline.changedFiles.length === 0 &&
        notOnline.pendingCommits.length
    ) {
        app.push({ change: "modified", name: Loc.changeCommits(notOnline.pendingCommits.length) });
    }
    return { database, app };
}

function initialState(
    appDir: string,
    config: SqlAppConfig,
    record: SqlAppBuildRecord | undefined,
): SqlAppBuildWebviewState {
    const stack = config.stack as SqlAppStackId;
    const agent = record?.agent ?? "copilot";
    const deployTarget = (record?.deployTarget ??
        config.host ??
        (stack === "fabric-rayfin"
            ? "fabric-rayfin"
            : "app-service-builder")) as SqlAppDeployTarget;
    const setupDone = record?.agentStartedAt !== undefined || record === undefined;
    const setupState: SqlAppStepState = setupDone ? "done" : "pending";
    const startedAt = record ? Date.parse(record.createdAt) : Date.now();
    return {
        appName: config.name,
        appDir,
        stack,
        deployTarget,
        agent,
        // A command-line agent's terminal does not survive a reload; Copilot's chat does.
        agentSurface: agent === "copilot" ? "chat" : undefined,
        phase: record?.finishedAt || !record ? "done" : setupDone ? "build" : "setup",
        stepTimes: stepTimesOf(record, startedAt),
        agentDone: record?.timeline?.agentDoneAt !== undefined,
        setupSteps: [
            {
                id: "template",
                label: Loc.setupTemplate(stackLabel(stack)),
                state: "done",
                durationMs: record?.createDurationMs,
            },
            ...prerequisitesFor(stack, deployTarget).map((id) => ({
                id: prerequisiteStepId(id),
                label: Loc.prereqName(id),
                state: setupState,
            })),
            { id: "packages", label: Loc.setupPackages, state: setupState },
            ...(stack === "react-vite"
                ? [{ id: "database", label: Loc.setupDatabase, state: setupState } as const]
                : []),
            { id: "agent", label: Loc.setupAgent(sqlAppAgentLabel(agent)), state: setupState },
        ],
        checks: [],
        activity: [],
        tables: [],
        startedAt,
        summary: record?.summary,
        canReviewChanges: false,
        openInThisWindow: (vscode.workspace.workspaceFolders ?? []).some((f) =>
            samePath(f.uri.fsPath, appDir),
        ),
        folderLabel: folderLabelOf(appDir),
        local: { running: false, starting: false },
        online: {
            deployed: config.online !== undefined,
            url: config.online?.url,
            changesNotOnline: 0,
            deploying: false,
        },
    };
}

/**
 * The app's page, in the window the app was created from: the app folder does not have to be
 * open. One page for the app's whole life: while the agent builds the app, the This machine card
 * shows Set up (done here: packages, local database, handing over to the agent), Build (followed
 * from the sql-apps run logs), and Check (the app responds), and the online card gets the deploy
 * ready. Then the cards show the app on this machine and online, the changes not online yet, and
 * the schema. Delete App runs in a popup on this page.
 */
export class SqlAppBuildWebviewController extends WebviewPanelController<
    SqlAppBuildWebviewState,
    SqlAppBuildReducers
> {
    private _config: SqlAppConfig;
    private _record: SqlAppBuildRecord | undefined;
    private readonly _tracker: SqlAppBuildTracker;
    private readonly _reader: SqlAppRunLogReader;
    private _agent: SqlAppAgentSession | undefined;
    /** Problems from the extension's own steps (set up, checks); they offer Try again. */
    private _ownProblem: SqlAppBuildProblem | undefined;
    /** After the build: the tables compared with the app online. */
    private _schemaTables: SqlAppTable[] | undefined;
    private _scanQueue: Promise<void> = Promise.resolve();
    private _pollTimer: NodeJS.Timeout | undefined;
    private _setupRunning = false;
    private _checking = false;
    /** The agent reported that it is done. */
    private _agentDone: boolean;
    /** The app passed the checks; the build finishes when the agent is done too. */
    private _checksPassed = false;
    private _lastAgentActivity = Date.now();
    /** Where the app deploys; undefined for apps that stay on this machine. */
    private _deployPanel: SqlAppDeployPanelModel | undefined;
    private _deploying = false;
    /** The user agreed that this deploy drops tables or columns online. */
    private _allowDataLoss = false;
    private _runState: { state: SqlAppOnlineCard["runState"]; at: number } | undefined;
    /** Watch the app folder; let go of it while Delete App deletes the folder. */
    private _folderWatchers: vscode.Disposable[] = [];
    private _folderReleased = false;

    /** `panel`: the New app page's tab, which becomes this page. */
    constructor(
        context: vscode.ExtensionContext,
        private readonly _engine: SqlAppsEngine,
        private readonly _deletions: SqlAppDeletions,
        private readonly _appDir: string,
        panel?: vscode.WebviewPanel,
    ) {
        // An app whose folder is gone can still have parts left to delete: the popup shows them.
        const deletion = _deletions.get(_appDir);
        const folderGone = !fs.existsSync(path.join(_appDir, "sqlapp.json"));
        const config =
            deletion && folderGone
                ? ({ name: deletion.name, stack: "react-vite" } as SqlAppConfig)
                : readSqlAppConfig(_appDir);
        const record = readBuildRecord(_appDir);
        const state: SqlAppBuildWebviewState = {
            ...initialState(_appDir, config, record),
            deletion,
            deleteDialog: deletion ? { parts: [] } : undefined,
            folderGone: deletion !== undefined && folderGone,
        };
        super(context, "sqlAppBuild", "sqlAppBuild", state, {
            title: config.name,
            viewColumn: vscode.ViewColumn.Active,
            iconPath: vscode.Uri.joinPath(context.extensionUri, "media", "sqlApps.png"),
            panel,
        });
        this._config = config;
        this._record = record;
        this._agentDone = record?.timeline?.agentDoneAt !== undefined;
        this._deployPanel = this.createDeployPanel(config, record);
        this._tracker = new SqlAppBuildTracker(
            state.startedAt,
            {
                addedTables: Loc.activityAddedTables,
                updatedSchema: Loc.activityUpdatedSchema,
                schemaChangeFailed: Loc.activitySchemaChangeFailed,
                appStarted: Loc.activityAppStarted,
                appDidNotStart: Loc.activityAppDidNotStart,
                appStopped: Loc.activityAppStopped,
            },
            () => readSchemaSnapshot(_appDir),
        );
        // A second of slack: the template is copied right after the request is sent.
        this._reader = new SqlAppRunLogReader(
            path.join(_appDir, ".sqlapps", "runs"),
            state.startedAt - 1000,
        );

        if (deletion && deletion.steps.some((s) => s.id === "folder" && s.state !== "failed")) {
            this._folderReleased = true;
        } else {
            this.watchFolder();
        }
        this.registerDisposable({
            dispose: () => {
                this.stopPolling();
                this.releaseFolder();
            },
        });
        this.registerDisposable(_deletions.onDidChange(() => this.deletionChanged()));
        this.registerDisposable(
            this.panel.onDidChangeViewState((e) => {
                if (e.webviewPanel.visible) {
                    this.scan();
                    void this.refreshAppCards();
                }
            }),
        );

        this.registerRequests();
        void this.start();
    }

    public get appDir(): string {
        return this._appDir;
    }

    /** Follows the run logs and the agent's file changes; polls while the build runs. */
    private watchFolder(): void {
        this._folderReleased = false;
        const watcher = vscode.workspace.createFileSystemWatcher(
            new vscode.RelativePattern(vscode.Uri.file(this._appDir), ".sqlapps/runs/*.jsonl"),
        );
        // The agent writes screens for minutes between tool calls: file changes count as work.
        const sources = vscode.workspace.createFileSystemWatcher(
            new vscode.RelativePattern(
                vscode.Uri.file(this._appDir),
                "{app/src,src,rayfin/data}/**",
            ),
        );
        const worked = () => this.agentWorked();
        this._folderWatchers = [
            watcher,
            watcher.onDidCreate(() => this.scan()),
            watcher.onDidChange(() => this.scan()),
            sources,
            sources.onDidCreate(worked),
            sources.onDidChange(worked),
            sources.onDidDelete(worked),
        ];
        if (this.state.phase !== "done" && !this._pollTimer) {
            this._pollTimer = setInterval(() => this.scan(), POLL_MS);
        }
    }

    /** Stops watching and polling the app folder, so it can be deleted. */
    private releaseFolder(): void {
        this._folderReleased = true;
        this.stopPolling();
        for (const d of this._folderWatchers) {
            d.dispose();
        }
        this._folderWatchers = [];
    }

    /**
     * Opens Delete App's popup. A deletion with parts left shows them; otherwise the popup offers
     * the parts, with `only` checked when given (the tree's Delete for the app online).
     */
    public openDeleteDialog(only?: SqlAppDeletePartId[]): void {
        if (this.isDisposed) {
            return;
        }
        const deletion = this._deletions.get(this._appDir);
        if (deletion) {
            this.update({ deletion, deleteDialog: { parts: [] } });
            return;
        }
        const parts = deletionParts(
            this._appDir,
            this._config,
            this.state.folderLabel,
            this.state.openInThisWindow,
        ).map((p) => (only ? { ...p, checked: only.includes(p.id) } : p));
        this.update({ deletion: undefined, deleteDialog: { parts } });
    }

    /** Deletes the parts chosen in the popup; the popup shows each part's progress. */
    private async deleteParts(parts: SqlAppDeletePartId[]): Promise<void> {
        const offered = this.state.deleteDialog?.parts ?? [];
        const chosen = parts.filter((id) => offered.some((p) => p.id === id && !p.disabledReason));
        if (chosen.length === 0 || this._deletions.get(this._appDir)?.running) {
            return;
        }
        if (chosen.includes("folder")) {
            this.releaseFolder();
        }
        const steps = deletionSteps(this._appDir, this._config, this.state.local.running, chosen);
        await this._deletions.start(this._appDir, this._config, steps);
    }

    /** Delete App started, went on, or ended for this app. */
    private deletionChanged(): void {
        const deletion = this._deletions.get(this._appDir);
        if (!deletion) {
            // Once the record goes, a finished deletion stays in the popup until it is closed.
            return;
        }
        const ended = this.state.deletion?.running === true && !deletion.running;
        const folderGone = deletion.steps.some((s) => s.id === "folder" && s.state === "done");
        this.update({
            deletion,
            deleteDialog: this.state.deleteDialog ?? { parts: [] },
            folderGone,
        });
        if (ended && !folderGone) {
            void this.afterDeletion(deletion);
        }
    }

    /** The folder stays: the page shows what is left of the app. */
    private async afterDeletion(deletion: NonNullable<SqlAppBuildWebviewState["deletion"]>) {
        if (deletion.steps.some((s) => s.id === "online" && s.state === "done")) {
            // The next deploy starts fresh: new resource group, region to pick.
            this._runState = undefined;
            const host = this.validHost(this.state.deployTarget);
            if (host) {
                this.resetDeployPanel(host);
            }
        }
        await this.refreshAppCards();
    }

    /** Closes the popup, and the page once the folder is gone. */
    private closeDeleteDialog(): void {
        if (this.state.deletion?.running) {
            return;
        }
        if (this.state.folderGone) {
            // Closing the panel disposes this controller.
            this.panel.dispose();
            return;
        }
        this.update({ deleteDialog: undefined, deletion: undefined });
        if (this._folderReleased) {
            this.watchFolder();
        }
        this.scan();
        void this.refreshAppCards();
    }

    /** The agent's terminal (or chat) while it builds; then a terminal in the app folder. */
    private async showTerminal(): Promise<void> {
        const building = this.state.phase !== "done" && this.state.phase !== "deploy";
        if (building && this.state.agent === "copilot") {
            await vscode.commands.executeCommand("workbench.action.chat.open");
            return;
        }
        const inFolder = vscode.window.terminals.filter((terminal) => {
            const cwd = (terminal.creationOptions as vscode.TerminalOptions).cwd;
            const cwdPath = typeof cwd === "string" ? cwd : cwd?.fsPath;
            return cwdPath !== undefined && samePath(cwdPath, this._appDir);
        });
        if (inFolder.length > 0) {
            // The latest one: the agent's, or one this page opened.
            inFolder[inFolder.length - 1].show();
            return;
        }
        vscode.window.createTerminal({ name: this.state.appName, cwd: this._appDir }).show();
    }

    private registerRequests(): void {
        this.onRequest(SqlAppOpenDeleteDialogRequest.type, async () => this.openDeleteDialog());
        this.onRequest(SqlAppDeleteAppRequest.type, async ({ parts }) => {
            void this.deleteParts(parts);
        });
        this.onRequest(SqlAppDeletionActionRequest.type, async ({ action }) => {
            switch (action) {
                case "retry":
                    if (this.state.deletion?.steps.some((s) => s.id === "folder")) {
                        this.releaseFolder();
                    }
                    void this._deletions.retry(this._appDir);
                    break;
                case "dismiss":
                    this._deletions.dismiss(this._appDir);
                    this.closeDeleteDialog();
                    break;
                case "close":
                    this.closeDeleteDialog();
                    break;
            }
        });
        this.onRequest(SqlAppShowTerminalRequest.type, async () => this.showTerminal());
        this.onRequest(SqlAppSignInRequest.type, async () => {
            const model = this._deployPanel;
            if (!model) {
                return false;
            }
            await model.start();
            return model.signIn();
        });
        this.onRequest(SqlAppRetryRequest.type, async () => {
            if (this.state.phase === "setup") {
                await this.runSetup();
            } else if (this.state.phase === "check") {
                await this.runChecks();
            } else if (this.state.phase === "deploy") {
                // Checks the CLI again, then deploys when the panel is ready.
                await this.enterDeploy();
            } else if (this.hasFailedPrerequisite()) {
                this.setOwnProblem(undefined);
                await this.checkPrerequisites((id) =>
                    this.state.setupSteps.some((s) => s.id === id && s.state === "failed"),
                );
            }
        });
        this.onRequest(SqlAppDeploySelectRequest.type, async (params) =>
            this._deployPanel?.select(params),
        );
        this.onRequest(SqlAppAddAccountRequest.type, async () => this._deployPanel?.addAccount());
        this.onRequest(SqlAppCliSignInRequest.type, async ({ cancel }) => {
            if (cancel) {
                this._deployPanel?.cancelSignIn();
            } else {
                await this._deployPanel?.signInCli();
            }
        });
        this.onRequest(SqlAppOpenLocalRequest.type, async () => {
            if (this.state.local.url) {
                await vscode.env.openExternal(vscode.Uri.parse(this.state.local.url));
            }
        });
        this.onRequest(SqlAppRunLocalRequest.type, async () => this.runLocal());
        this.onRequest(SqlAppOpenOnlineRequest.type, async () => {
            if (this.state.online.url) {
                await vscode.env.openExternal(vscode.Uri.parse(this.state.online.url));
            }
        });
        this.onRequest(SqlAppDeployRequest.type, async (params) =>
            this.startDeploy(params ? params.host : undefined),
        );
        this.onRequest(SqlAppStopLocalRequest.type, async () => this.stopLocal());
        this.onRequest(SqlAppSetOnlineRunningRequest.type, async ({ running }) => {
            if (this.state.online.busy) {
                return;
            }
            this.setOnline({ busy: running ? "starting" : "stopping" });
            try {
                await vscode.commands.executeCommand(
                    running ? SqlAppsCommand.startOnline : SqlAppsCommand.stopOnline,
                    this._appDir,
                );
            } finally {
                this._runState = undefined;
                this.setOnline({ busy: undefined });
                await this.refreshAppCards();
            }
        });
        this.onRequest(SqlAppRevealDatabaseRequest.type, async ({ kind }) => {
            const shown = await vscode.commands.executeCommand<boolean>(
                SqlAppsCommand.revealDatabase,
                this._appDir,
                kind,
            );
            if (!shown) {
                void vscode.window.showInformationMessage(
                    kind === "local" ? Loc.localDatabaseNotInTree : Loc.cloudDatabaseNotInTree,
                );
            }
        });
        this.onRequest(SqlAppRevealFolderRequest.type, async () => {
            await vscode.commands.executeCommand("revealFileInOS", vscode.Uri.file(this._appDir));
        });
        this.onRequest(SqlAppReviewChangesRequest.type, async () => {
            // The app folder is usually not this window's workspace, so Git does not know the
            // repository yet.
            try {
                await vscode.commands.executeCommand("git.openRepository", this._appDir);
            } catch (err) {
                this.logger.error(`SQL Apps: opening the app repository failed: ${errorText(err)}`);
            }
            await vscode.commands.executeCommand("workbench.view.scm");
        });
        this.onRequest(SqlAppOpenInNewWindowRequest.type, async () => {
            await vscode.commands.executeCommand(
                "vscode.openFolder",
                vscode.Uri.file(this._appDir),
                {
                    forceNewWindow: true,
                },
            );
        });
    }

    private async start(): Promise<void> {
        if (this._folderReleased) {
            return;
        }
        const canReviewChanges = await isAppRepository(this._appDir);
        this.update({ canReviewChanges });
        this.scan();
        await this._scanQueue;
        if (this.state.phase !== "done") {
            void this._deployPanel?.start();
        }
        if (this.state.phase === "setup") {
            await this.runSetup();
        } else if (this.state.phase === "build" && this._agentDone) {
            // The window closed after the agent finished: check the app and go on.
            void this.runChecks();
        } else if (this.state.phase === "build" && !this._tracker.live) {
            this._tracker.live = { kind: "waitingForAgent" };
            this.pushTracker();
        }
        await this.refreshAppCards();
    }

    private update(patch: Partial<SqlAppBuildWebviewState>): void {
        if (!this.isDisposed) {
            this.updateState({ ...this.state, ...patch });
        }
    }

    private stopPolling(): void {
        if (this._pollTimer) {
            clearInterval(this._pollTimer);
            this._pollTimer = undefined;
        }
    }

    // ---- Following the agent ------------------------------------------------------------------

    private scan(): void {
        if (this._folderReleased) {
            return;
        }
        this._scanQueue = this._scanQueue
            .then(() => this.scanNow())
            .catch((err) => this.logger.error(`SQL Apps: reading run logs failed: ${err}`));
    }

    private async scanNow(): Promise<void> {
        if (this.isDisposed) {
            return;
        }
        const entries = this._reader.readNew();
        if (entries.length === 0) {
            this.noticeQuietAgent();
            await this.finishIfAgentIdle();
            return;
        }
        this.agentWorked();
        let appRunning = false;
        let agentDone = false;
        for (const entry of entries) {
            const event = this._tracker.apply(entry);
            appRunning ||= event === "appRunning";
            agentDone ||= event === "agentDone";
            this.recordTimeline(entry);
        }
        this._agentDone ||= agentDone;
        if (this._agentDone !== this.state.agentDone) {
            this.update({ agentDone: this._agentDone });
        }
        this.pushTracker();

        if (this.state.phase === "done") {
            await this.refreshSummary();
        } else if (
            (appRunning || agentDone) &&
            (this.state.phase === "build" || this.state.phase === "check")
        ) {
            void this.runChecks();
        }
    }

    private agentWorked(): void {
        this._lastAgentActivity = Date.now();
        if (this.state.agentQuiet) {
            this.update({ agentQuiet: false });
        }
    }

    /** The agent may have stopped, or wait for an answer in its chat. */
    private noticeQuietAgent(): void {
        const quiet =
            this.state.phase === "build" &&
            !this._agentDone &&
            Date.now() - this._lastAgentActivity > AGENT_QUIET_MS;
        if (quiet !== Boolean(this.state.agentQuiet)) {
            this.update({ agentQuiet: quiet });
        }
    }

    /** Notes the first time the agent reached each step, to measure the build. */
    private recordTimeline(entry: RunLogEntry): void {
        if (!this._record || this._record.finishedAt || entry.tool === "create") {
            return;
        }
        const timeline = { ...this._record.timeline };
        const at = entry.timestamp;
        timeline.firstAgentActivityAt ??= at;
        if (entry.tool === "apply_schema" && entry.ok) {
            timeline.firstSchemaAt ??= at;
        } else if (entry.tool === "run" && entry.ok && !isDryRun(entry)) {
            timeline.firstHealthyRunAt ??= at;
        } else if (entry.tool === "progress" && entry.step === "done") {
            timeline.agentDoneAt ??= at;
        }
        if (JSON.stringify(timeline) !== JSON.stringify(this._record.timeline ?? {})) {
            this.saveRecord({ timeline });
        }
    }

    /**
     * The checks passed but the agent has not said it is done. It can still be writing screens,
     * so the build waits; an agent that forgets to report is done after a quiet spell.
     */
    private async finishIfAgentIdle(): Promise<void> {
        if (
            this._checksPassed &&
            !this._agentDone &&
            this.state.phase === "check" &&
            Date.now() - this._lastAgentActivity > AGENT_IDLE_MS
        ) {
            await this.afterChecks();
        }
    }

    private pushTracker(): void {
        const done = this.state.phase === "done";
        // A deploy after the build (an update) keeps the comparison with the app online.
        const built = done || this._record?.finishedAt !== undefined;
        this.update({
            live: done ? undefined : this._tracker.live,
            problem: done ? undefined : (this._ownProblem ?? this._tracker.problem),
            activity: [...this._tracker.activity],
            // After the build the page compares the tables with the app online; during a
            // build, the tracker shows them as the agent makes them.
            tables:
                built && this._schemaTables
                    ? this._schemaTables
                    : this._tracker.tables.map((t) => ({
                          ...t,
                          ...(this._record?.finishedAt ? { isNew: undefined } : {}),
                      })),
        });
    }

    private setOwnProblem(problem: SqlAppBuildProblem | undefined): void {
        this._ownProblem = problem;
        this.pushTracker();
    }

    private saveRecord(patch: Partial<SqlAppBuildRecord>): void {
        if (!this._record) {
            return;
        }
        this._record = { ...this._record, ...patch };
        this.update({ stepTimes: stepTimesOf(this._record, this.state.startedAt) });
        try {
            writeBuildRecord(this._appDir, this._record);
        } catch (err) {
            this.logger.error(`SQL Apps: saving the build record failed: ${errorText(err)}`);
        }
    }

    // ---- Set up -------------------------------------------------------------------------------

    private setStep(id: string, patch: Partial<SqlAppBuildStep>): void {
        this.update({
            setupSteps: this.state.setupSteps.map((s) => (s.id === id ? { ...s, ...patch } : s)),
        });
    }

    /** Runs a set up step and returns its error, if any. */
    private async runStep(id: string, work: () => Promise<void>): Promise<string | undefined> {
        const started = Date.now();
        this.setStep(id, { state: "running", durationMs: undefined });
        try {
            await work();
            this.setStep(id, { state: "done", durationMs: Date.now() - started });
            return undefined;
        } catch (err) {
            this.setStep(id, { state: "failed", durationMs: Date.now() - started });
            return errorText(err);
        }
    }

    private async runSetup(): Promise<void> {
        const record = this._record;
        if (this._setupRunning || !record) {
            return;
        }
        this._setupRunning = true;
        this.setOwnProblem(undefined);
        try {
            // A step that is running (from an earlier attempt) is not started again.
            const notStarted = (id: string) =>
                this.state.setupSteps.some(
                    (s) => s.id === id && s.state !== "done" && s.state !== "running",
                );
            if (!(await this.checkPrerequisites(notStarted))) {
                return;
            }
            const needPackages = notStarted("packages");
            const needDatabase = notStarted("database");
            // Packages and the database get ready while the agent designs the schema: its first
            // schema call comes after a minute or two, and the schema tool waits for the database
            // itself. A failed package install does not block: the run installs them again.
            const background = Promise.all([
                needPackages ? this.runStep("packages", () => this.installPackages()) : undefined,
                needDatabase ? this.runStep("database", () => this.startDatabase()) : undefined,
            ]).then(([, databaseError]) => {
                if (databaseError) {
                    this.setOwnProblem({
                        message: Loc.setupDatabaseFailed(databaseError),
                        fix: Loc.setupDatabaseFix,
                        agentHasIt: false,
                    });
                    return databaseError;
                }
                if (needDatabase) {
                    this.update({ local: { ...this.state.local, sqlState: "running" } });
                }
                if (this._record && !this._record.timeline?.setupDoneAt) {
                    this.saveRecord({
                        timeline: {
                            ...this._record.timeline,
                            setupDoneAt: new Date().toISOString(),
                        },
                    });
                }
                return databaseError;
            });
            // Creating the container the first time must finish first: two creates would race.
            if (needDatabase && !(await localSqlContainerExists())) {
                if (await background) {
                    return;
                }
            }

            const paths = sqlAppsRuntimePaths(this._context);
            const agentError = await this.runStep("agent", async () => {
                this._agent = await startSqlAppAgent(
                    {
                        appDir: this._appDir,
                        prompt: record.prompt,
                        stack: this.state.stack,
                        deployTarget: this.state.deployTarget,
                        agent: this.state.agent,
                        layout: record.layout,
                    },
                    paths,
                );
            });
            if (agentError) {
                this.setOwnProblem({
                    message: Loc.setupAgentFailed(sqlAppAgentLabel(this.state.agent), agentError),
                    agentHasIt: false,
                });
                return;
            }
            this.saveRecord({ agentStartedAt: new Date().toISOString() });
            this._tracker.live ??= { kind: "waitingForAgent" };
            this.update({ phase: "build", agentSurface: this._agent?.surface });
            this.pushTracker();
        } finally {
            this._setupRunning = false;
        }
    }

    /**
     * A step for each tool the app needs. Node.js, Docker, and the .NET SDK must be there for set
     * up to go on. The Data API builder and Rayfin CLIs install themselves while the agent starts
     * (the agent runs the app minutes later). The Azure CLI is needed only to deploy, so it never
     * blocks. Returns false when set up can't go on.
     */
    private async checkPrerequisites(notStarted: (id: string) => boolean): Promise<boolean> {
        const ids = prerequisitesFor(this.state.stack, this.state.deployTarget).filter((id) =>
            notStarted(prerequisiteStepId(id)),
        );
        if (ids.length === 0) {
            return true;
        }
        const started = Date.now();
        for (const id of ids) {
            this.setStep(prerequisiteStepId(id), {
                state: "running",
                detail: undefined,
                link: undefined,
            });
        }
        const checks = new Map(ids.map((id) => [id, checkPrerequisite(id)]));
        const show = (state: PrerequisiteState) =>
            this.setStep(prerequisiteStepId(state.id), {
                state: state.ok ? "done" : "failed",
                durationMs: Date.now() - started,
                detail: state.ok ? state.version : prerequisiteDetail(state),
                // Docker that is installed needs starting, not a download.
                link: state.ok || state.notRunning ? undefined : state.link,
            });

        for (const id of ["dab", "rayfin"] as const) {
            const check = checks.get(id);
            if (check) {
                void this.installIfMissing(id, check, checks.get("dotnet"), started);
            }
        }
        void checks.get("az")?.then(show);

        const blocking = (["node", "docker", "dotnet"] as const).filter((id) => checks.has(id));
        const results = await Promise.all(
            blocking.map(async (id) => {
                const state = await checks.get(id)!;
                show(state);
                return state;
            }),
        );
        // One problem for all of them, so one Try again checks them all.
        const problems = results.filter((r) => !r.ok).map(prerequisiteProblem);
        if (problems.length > 0) {
            this.setOwnProblem({
                message: problems.map((p) => p.message).join(" "),
                fix: [...new Set(problems.map((p) => p.fix))].join(" "),
                agentHasIt: false,
                link: problems.find((p) => p.link)?.link,
            });
            return false;
        }
        return true;
    }

    /** Installs the Data API builder or Rayfin CLI when it is missing. */
    private async installIfMissing(
        id: "dab" | "rayfin",
        check: Promise<PrerequisiteState>,
        dotnet: Promise<PrerequisiteState> | undefined,
        started: number,
    ): Promise<void> {
        const stepId = prerequisiteStepId(id);
        let state = await check;
        if (!state.ok) {
            // The .NET SDK's own step reports it missing.
            if (id === "dab" && dotnet && !(await dotnet).ok) {
                this.setStep(stepId, {
                    state: "failed",
                    durationMs: Date.now() - started,
                    detail: Loc.prereqNeedsDotnet,
                });
                return;
            }
            this.setStep(stepId, { state: "running", detail: Loc.prereqInstalling });
            let error: string | undefined;
            try {
                state = await installPrerequisite(id);
            } catch (err) {
                error = errorText(err);
            }
            if (error || !state.ok) {
                this.logger.error(
                    `SQL Apps: installing ${id} failed: ${error ?? "not found after the install"}`,
                );
                this.setStep(stepId, {
                    state: "failed",
                    durationMs: Date.now() - started,
                    detail: Loc.prereqInstallFailed,
                    link: state.link,
                });
                const name = Loc.prereqName(id);
                this.setOwnProblem({
                    message: Loc.prereqInstallFailedMessage(
                        name,
                        error ?? Loc.prereqNotFoundAfterInstall,
                    ),
                    fix: Loc.prereqInstallFix(name),
                    agentHasIt: false,
                    link: state.link,
                });
                return;
            }
        }
        this.setStep(stepId, {
            state: "done",
            durationMs: Date.now() - started,
            detail: state.version,
            link: undefined,
        });
    }

    /** True when a prerequisite step failed after set up went on (an install, the Azure CLI). */
    private hasFailedPrerequisite(): boolean {
        return this.state.setupSteps.some(
            (s) => s.id.startsWith("prereq-") && s.state === "failed",
        );
    }

    private async installPackages(): Promise<void> {
        const install = this._engine.registry.getStack(this._config.stack)?.getInstallCommand();
        if (!install) {
            return;
        }
        const cwd = path.join(this._appDir, install.cwdSubdir);
        if (fs.existsSync(path.join(cwd, "node_modules"))) {
            return;
        }
        await shell([install.command, ...install.args].join(" "), cwd, INSTALL_TIMEOUT_MS);
    }

    private async startDatabase(): Promise<void> {
        const creds = await ensureLocalSqlContainer(this._config.ports.sql);
        await applyPendingLocalMigrations(this._appDir, this._config.databaseName, creds);
    }

    // ---- Check --------------------------------------------------------------------------------

    private async runChecks(): Promise<void> {
        if (this._checking) {
            return;
        }
        this._checking = true;
        this._ownProblem = undefined;
        const react = this.state.stack === "react-vite";
        let checks: SqlAppBuildStep[] = [
            ...(react
                ? [
                      { id: "db", label: Loc.checkDatabase, state: "running" as const },
                      { id: "api", label: Loc.checkApi, state: "running" as const },
                  ]
                : []),
            { id: "ui", label: Loc.checkAppResponds, state: "running" },
        ];
        this.update({ phase: "check", checks });
        this.pushTracker();
        if (this._record && !this._record.finishedAt) {
            this.saveRecord({
                timeline: {
                    ...this._record.timeline,
                    checksStartedAt: new Date().toISOString(),
                    checksPassedAt: undefined,
                },
            });
        }

        const deadline = Date.now() + CHECK_TIMEOUT_MS;
        let uiUrl: string | undefined;
        try {
            for (;;) {
                const status = await this._engine.status({ appDir: this._appDir });
                const local = status.ok ? status.details?.local : undefined;
                uiUrl = local?.ui.url ?? uiUrl;
                const passed: Record<string, boolean | undefined> = {
                    db: local?.db.running,
                    api: local?.api.healthy,
                    ui: local?.ui.healthy,
                };
                checks = checks.map((c) => ({
                    ...c,
                    label:
                        c.id === "ui" && uiUrl ? Loc.checkAppRespondsAt(hostOf(uiUrl)!) : c.label,
                    state: passed[c.id] ? "done" : c.state,
                }));
                const allPassed = checks.every((c) => c.state === "done");
                if (allPassed || Date.now() > deadline || this.isDisposed) {
                    break;
                }
                this.update({ checks });
                await new Promise((resolve) => setTimeout(resolve, CHECK_RETRY_MS));
            }
        } catch (err) {
            this.logger.error(`SQL Apps: checking the app failed: ${errorText(err)}`);
        }
        checks = checks.map((c) => (c.state === "done" ? c : { ...c, state: "failed" }));
        this.update({ checks });
        this._checking = false;

        const failed = checks.find((c) => c.state === "failed");
        if (failed) {
            this._checksPassed = false;
            this.setOwnProblem({
                message: Loc.checkFailed(failed.label),
                fix: Loc.checkFix(sqlAppAgentLabel(this.state.agent)),
                agentHasIt: false,
            });
            return;
        }
        this._checksPassed = true;
        if (this._record && !this._record.finishedAt) {
            this.saveRecord({
                timeline: { ...this._record.timeline, checksPassedAt: new Date().toISOString() },
            });
        }
        // The app runs on this machine now: the card shows its address.
        void this.refreshAppCards();
        if (!this._agentDone) {
            // The app runs, but the agent may still be writing screens.
            this._tracker.live = {
                kind: "message",
                text: Loc.checksPassedWaitingForAgent(sqlAppAgentLabel(this.state.agent)),
            };
            this.pushTracker();
            return;
        }
        await this.afterChecks();
    }

    /** Apps that go online deploy before the build is done. */
    private async afterChecks(): Promise<void> {
        if (!this._deployPanel) {
            await this.finish();
            return;
        }
        await this.enterDeploy();
    }

    private async enterDeploy(): Promise<void> {
        this.update({ phase: "deploy", problem: undefined, deployStartedAt: Date.now() });
        this._ownProblem = undefined;
        // The panel signs this CLI in, and the deploy runs it.
        const cli = await checkPrerequisite(
            this.state.deployTarget === "fabric-rayfin" ? "rayfin" : "az",
        );
        if (!cli.ok) {
            this.setStep(prerequisiteStepId(cli.id), {
                state: "failed",
                detail: prerequisiteDetail(cli),
                link: cli.notRunning ? undefined : cli.link,
            });
            this.setOwnProblem(prerequisiteProblem(cli));
            return;
        }
        void this._deployPanel?.start();
        if (this._deployPanel?.ready) {
            await this.runDeploy();
        } else {
            this._tracker.live = { kind: "message", text: Loc.deployWaitingForSettings };
            this.pushTracker();
        }
    }

    /**
     * Deploy from the app page or the Apps tree: the build page shows the panel and the deploy's
     * progress, then the app page again.
     */
    public async startDeploy(host?: SqlAppDeployTarget): Promise<void> {
        if (this._deploying || this.isDisposed) {
            return;
        }
        if (this.state.phase !== "done") {
            // A build still running deploys when it is done.
            return;
        }
        // Before the first deploy, a React app can go to either Azure host; an app made to stay
        // on this machine goes to the default one.
        const next =
            host ??
            (this.state.deployTarget === "local"
                ? this.state.stack === "fabric-rayfin"
                    ? "fabric-rayfin"
                    : "app-service-builder"
                : this.state.deployTarget);
        if (next !== this.state.deployTarget || !this._deployPanel) {
            if (this.state.online.deployed || this.validHost(next) === undefined) {
                return;
            }
            this.resetDeployPanel(next);
        }
        if (!this._deployPanel) {
            return;
        }
        if (this.state.online.deployed) {
            const dataLoss = await this.confirmDataLoss();
            if (dataLoss === "cancelled") {
                return;
            }
            // The deploy refuses to drop data online unless told the user agreed.
            this._allowDataLoss = dataLoss === "confirmed";
        }
        await this.enterDeploy();
    }

    private async finish(): Promise<void> {
        if (this.state.phase === "done") {
            return;
        }
        const firstFinish = !this._record?.finishedAt;
        this.stopPolling();
        this.update({ phase: "done", live: undefined, problem: undefined });
        await this.refreshSummary();
        if (firstFinish) {
            this.sendBuildTelemetry();
        }
        await this.refreshAppCards();
    }

    /** How long each part of the build took, to measure the five-minute target. */
    private sendBuildTelemetry(): void {
        const record = this._record;
        if (!record) {
            return;
        }
        sendActionEvent(TelemetryViews.SqlApps, TelemetryActions.SqlAppBuildFinished, {
            additionalProps: {
                stack: record.stack,
                agent: record.agent,
                deployTarget: record.deployTarget,
                agentReportedDone: String(this._agentDone),
            },
            additionalMeasurements: {
                ...timelineMeasurements(record),
                tables: this._tracker.tables.length,
            },
        });
    }

    /** The summary follows the schema and the agent's report, which can arrive after the checks. */
    private async refreshSummary(): Promise<void> {
        const report = this._tracker.agentReport;
        const durationMs =
            this.state.summary?.durationMs ?? Math.max(0, Date.now() - this.state.startedAt);
        const summary = {
            tables: this._tracker.tables.map((t) => t.name),
            screens: report?.screens ?? this.state.summary?.screens ?? [],
            rules: report?.rules ?? this.state.summary?.rules ?? [],
            checks:
                this.state.checks.length > 0
                    ? this.state.checks.map((c) => c.label)
                    : (this.state.summary?.checks ?? []),
            filesChanged: this.state.canReviewChanges
                ? await countChangedFiles(this._appDir)
                : undefined,
            durationMs,
        };
        this.update({ summary });
        this.saveRecord({
            finishedAt: this._record?.finishedAt ?? new Date().toISOString(),
            summary,
        });
    }

    // ---- App page -----------------------------------------------------------------------------

    private async refreshAppCards(): Promise<void> {
        if (this.isDisposed || this._folderReleased || this.state.folderGone) {
            return;
        }
        const status = await this._engine.status({ appDir: this._appDir });
        if (!status.ok || !status.details) {
            return;
        }
        const { local, online, changesNotOnline, config } = status.details;
        this._config = config;
        const schema = await this._engine.schemaState({ appDir: this._appDir });
        if (schema.ok && schema.details) {
            this._schemaTables = pageTables(schema.details.tables);
        }
        const deployed = online !== undefined;
        const pending =
            deployed && changesNotOnline.totalCount > 0
                ? pendingChanges(schema.details?.tables ?? [], changesNotOnline)
                : undefined;
        const canStop = deployed && Boolean(online?.url) && canStopOnline(config);
        const fabric = online?.host === "fabric-rayfin";
        this.update({
            local: {
                ...this.state.local,
                running: local.ui.healthy === true,
                url: local.ui.url,
                databaseName: hasLocalDatabase(config) ? config.databaseName : undefined,
                sqlState: !hasLocalDatabase(config)
                    ? undefined
                    : local.db.running
                      ? "running"
                      : "stopped",
            },
            online: {
                ...this.state.online,
                deployed,
                url: online?.url,
                changesNotOnline: changesNotOnline.totalCount,
                host: (online?.host ?? this.validHost(this.state.deployTarget)) as
                    | SqlAppDeployTarget
                    | undefined,
                databaseName: !online
                    ? undefined
                    : fabric
                      ? (online.fabricSqlDatabaseName ?? config.name)
                      : config.databaseName,
                serverName: fabric ? undefined : online?.sqlServerFqdn,
                pending:
                    pending && pending.database.length + pending.app.length > 0
                        ? pending
                        : undefined,
                canStop,
                runState: canStop ? (this._runState?.state ?? "unknown") : undefined,
            },
        });
        this.pushTracker();
        if (canStop) {
            void this.refreshRunState();
        }
    }

    /** Container Apps: whether the online app runs. Asks Azure at most every 30 seconds. */
    private async refreshRunState(): Promise<void> {
        if (this._runState && Date.now() - this._runState.at < RUN_STATE_TTL_MS) {
            return;
        }
        this._runState = { state: this._runState?.state ?? "unknown", at: Date.now() };
        let state: SqlAppOnlineCard["runState"];
        try {
            state = await getOnlineRunState(this._config);
        } catch {
            state = "unknown";
        }
        this._runState = { state, at: Date.now() };
        if (!this.isDisposed && this.state.online.canStop) {
            this.setOnline({ runState: state });
        }
    }

    private setOnline(patch: Partial<SqlAppOnlineCard>): void {
        this.update({ online: { ...this.state.online, ...patch } });
    }

    /** An online host, or undefined for apps that stay on this machine. */
    private validHost(target: SqlAppDeployTarget): SqlAppDeployTarget | undefined {
        if (target === "local") {
            return undefined;
        }
        // Fabric apps deploy to Fabric only; React apps to either Azure host.
        return (this.state.stack === "fabric-rayfin") === (target === "fabric-rayfin")
            ? target
            : undefined;
    }

    private async stopLocal(): Promise<void> {
        if (this.state.local.stopping) {
            return;
        }
        this.update({ local: { ...this.state.local, stopping: true } });
        try {
            const result = await this._engine.stop({ appDir: this._appDir });
            if (!result.ok) {
                void vscode.window.showErrorMessage(Loc.stopLocalFailed(result.message));
            }
        } finally {
            this.update({ local: { ...this.state.local, stopping: false } });
            await this.refreshAppCards();
        }
    }

    /**
     * A deploy that drops tables or columns online loses their data: the user confirms first.
     * Azure stacks: what the pending migrations drop. Fabric: the tables and columns deleted here.
     */
    private async confirmDataLoss(): Promise<"none" | "confirmed" | "cancelled"> {
        const [status, schema] = await Promise.all([
            this._engine.status({ appDir: this._appDir }),
            this._engine.schemaState({ appDir: this._appDir }),
        ]);
        const lost = (schema.details?.tables ?? []).flatMap((t) =>
            t.change === "deleted"
                ? [t.name]
                : t.columnChanges
                      .filter((c) => c.change === "deleted")
                      .map((c) => `${t.name}.${c.name}`),
        );
        const drops =
            this.state.stack === "fabric-rayfin"
                ? lost.length > 0
                : (status.details?.changesNotOnline.pendingMigrations ?? []).some((m) =>
                      m.riskyOperations.some((r) => r.startsWith("DROP")),
                  );
        if (!drops) {
            return "none";
        }
        const choice = await vscode.window.showWarningMessage(
            Loc.deployDropsData(this.state.appName),
            {
                modal: true,
                detail: lost.length > 0 ? Loc.deployDropsDataDetail(lost.join(", ")) : undefined,
            },
            Loc.deployAnyway,
        );
        return choice === Loc.deployAnyway ? "confirmed" : "cancelled";
    }

    private async runLocal(): Promise<void> {
        if (this.state.local.starting) {
            return;
        }
        this.update({ local: { ...this.state.local, starting: true } });
        try {
            const result = await this._engine.run({ appDir: this._appDir });
            if (!result.ok) {
                void vscode.window.showErrorMessage(
                    Loc.runLocalFailed(result.message, result.fix ?? ""),
                );
            }
        } finally {
            this.update({ local: { ...this.state.local, starting: false } });
            await this.refreshAppCards();
        }
    }

    /** Deploys go to `host` from now on, starting from the app's current settings. */
    private resetDeployPanel(host: SqlAppDeployTarget): void {
        this._deployPanel?.dispose();
        this._config = readSqlAppConfig(this._appDir);
        if (host !== this.state.deployTarget) {
            this.update({ deployTarget: host });
            this.saveRecord({ deployTarget: host });
        }
        this._deployPanel = this.createDeployPanel(this._config, this._record);
    }

    private createDeployPanel(
        config: SqlAppConfig,
        record: SqlAppBuildRecord | undefined,
    ): SqlAppDeployPanelModel | undefined {
        const context = this._context;
        const target = this.state.deployTarget;
        if (target === "local") {
            this.update({ deployPanel: undefined });
            return undefined;
        }
        const fabric = target === "fabric-rayfin";
        const lastKey = fabric ? lastFabricDeployKey : lastAzureDeployKey;
        // The app's own settings win. A redeploy keeps its resource group. A new app starts
        // from the settings used last time, in a new resource group.
        const lastUsed = context.globalState.get<Partial<SqlAppDeploySettings>>(lastKey);
        const initial: Partial<SqlAppDeploySettings> = {
            ...(record?.deploy ?? { ...lastUsed, resourceGroup: undefined }),
            ...(config.online?.resourceGroup ? { resourceGroup: config.online.resourceGroup } : {}),
        };
        const model = new SqlAppDeployPanelModel({
            appDir: this._appDir,
            appName: config.name,
            fabric,
            pickRegion: target === "container-apps" && !config.online?.url,
            initial,
            onChange: (deployPanel) => this.update({ deployPanel }),
            onSettings: (settings) => {
                this.saveRecord({ deploy: settings });
                void context.globalState.update(lastKey, settings);
            },
            onReady: () => {
                if (this.state.phase === "deploy" && !this._deploying) {
                    void this.runDeploy();
                }
            },
        });
        this.update({ deployPanel: model.panel });
        this.registerDisposable(model);
        return model;
    }

    /**
     * Deploys, or updates the app online where it is, with the panel's settings. The build page
     * shows each step; the build is done when the deploy is.
     */
    private async runDeploy(): Promise<void> {
        const panel = this._deployPanel;
        const host = this.state.deployTarget;
        if (this.isDisposed || this._deploying || !panel?.ready || host === "local") {
            return;
        }
        const settings = panel.settings;
        this._deploying = true;
        this.setOwnProblem(undefined);
        this._tracker.live = { kind: "message", text: Loc.deployStarting };
        this.pushTracker();
        this.update({
            online: {
                ...this.state.online,
                deploying: true,
                deployStep: Loc.deployStarting,
                deployError: undefined,
            },
        });
        const unsubscribe = RunLogger.subscribe((dir, entry) => {
            if (entry.tool === "deploy" && samePath(dir, this._appDir)) {
                this._tracker.live = { kind: "message", text: entry.message };
                this.pushTracker();
                this.update({ online: { ...this.state.online, deployStep: entry.message } });
            }
        });
        let error: { message: string; fix?: string } | undefined;
        try {
            const result = await this._engine.deploy({
                appDir: this._appDir,
                host,
                region: settings.region,
                resourceGroup: settings.resourceGroup,
                fabricWorkspaceId: settings.workspaceId,
                fabricTenant: host === "fabric-rayfin" ? settings.tenantId : undefined,
                allowDataLoss: this._allowDataLoss,
            });
            if (!result.ok) {
                error = { message: result.message, fix: result.fix };
            }
        } catch (err) {
            error = { message: errorText(err) };
        } finally {
            unsubscribe();
            this._deploying = false;
        }
        this.update({
            online: {
                ...this.state.online,
                deploying: false,
                deployStep: undefined,
                deployError: error,
            },
        });
        if (error) {
            this.setOwnProblem({
                message: Loc.deployFailed(error.message),
                fix: error.fix,
                agentHasIt: false,
            });
            return;
        }
        this._allowDataLoss = false;
        if (host === "fabric-rayfin") {
            await rememberFabricSqlDatabase(this._appDir).catch((err) =>
                this.logger.error(
                    `SQL Apps: looking up the Fabric SQL database failed: ${errorText(err)}`,
                ),
            );
        }
        await this.refreshAppCards();
        if (this.state.phase === "deploy") {
            await this.finish();
        }
    }
}
