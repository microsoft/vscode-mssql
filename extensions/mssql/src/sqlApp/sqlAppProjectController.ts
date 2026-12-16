/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// The project panel, "SQL app: <title>": status, journey, prompts, checks and ship.

import * as vscode from "vscode";
import { WebviewPanelController } from "../controllers/webviewPanelController";
import sqlAppCore, { QuickstartRecord } from "../sharedInterfaces/sqlApp/sqlAppCore";
import {
    ProgressStep,
    ProjectState,
    ShipStepId,
    SqlAppReducers,
    SqlAppWebviewState,
} from "../sharedInterfaces/sqlApp/sqlApp";
import { SqlAppHost, registerSqlAppRequests, runSqlAppTool } from "./sqlAppHost";
import { SqlAppProject } from "./sqlAppProject";
import { boardWorkspaceUrl, confirmProjectCode } from "./sqlAppBoard";
import {
    computeCurrentStage,
    fixCheckPrompt,
    isAppRecorded,
    isLocalAppUrl,
    setupStepsAfterReload,
    shipPromptIds,
    shipSteps,
    withBuildRunning,
    withDone,
    withManualCheck,
    withSent,
    withShip,
} from "./sqlAppModel";
import { sendToCopilot, waitForChat } from "./sqlAppCopilot";
import { clearResume } from "./sqlAppPipeline";
import { cmdOpenGithubChat } from "../constants/constants";
import { SqlApp as Loc } from "../constants/locConstants";
import { TelemetryActions } from "../sharedInterfaces/telemetry";
import { sendSqlAppEvent } from "./sqlAppTelemetry";
import { getErrorMessage } from "../utils/utils";

const bannerKeyPrefix = "sqlApp.firstRunBannerDismissed:";

export class SqlAppProjectController extends WebviewPanelController<
    SqlAppWebviewState,
    SqlAppReducers
> {
    private _setup: ProgressStep[] | undefined;
    private _stageOverride: string | undefined;
    private _focusPromptId: string | undefined;
    private _terminal: vscode.Terminal | undefined;
    private _settingUp = false;

    constructor(
        private readonly _host: SqlAppHost,
        private readonly _project: SqlAppProject,
        options: { focusPromptId?: string } = {},
    ) {
        super(
            _host.context,
            "sqlApp",
            "sqlAppProject",
            {
                mode: "project",
                catalog: _host.catalogService.catalog,
                catalogStatus: _host.catalogService.current.status,
                thumbnailBaseUri: "",
                routeNonce: 1,
            },
            {
                title: Loc.projectTitle(_project.title),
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
        this._focusPromptId = options.focusPromptId;
        registerSqlAppRequests(this, _host);
        this.registerReducers();
        this.registerDisposable(_project.onDidChange(() => this.render()));
        this.registerDisposable(_host.catalogService.onDidChange(() => this.render()));
        this.registerDisposable(this.panel.onDidChangeViewState(() => this.updatePolling()));
        this.registerDisposable(
            vscode.workspace.onDidGrantWorkspaceTrust(() => {
                this.updatePolling();
                this.render();
            }),
        );
        this.registerDisposable(
            vscode.window.onDidCloseTerminal((t) => {
                if (t === this._terminal) {
                    this._terminal = undefined;
                }
            }),
        );
        this.registerDisposable({
            dispose: () => _project.setPolling(vscode.workspace.isTrusted, false),
        });
        this.render();
        this.updatePolling();
        if (vscode.workspace.isTrusted) {
            void _project.refreshTables();
        }
    }

    public get project(): SqlAppProject {
        return this._project;
    }

    /** Opens a prompt card, for example one chosen in the side bar. */
    public focusPrompt(promptId: string | undefined): void {
        this._focusPromptId = promptId;
        this.render();
    }

    private updatePolling(): void {
        this._project.setPolling(vscode.workspace.isTrusted, this.panel.visible);
    }

    private get catalog() {
        return this._host.catalogService.catalog;
    }

    private projectState(): ProjectState {
        const project = this._project;
        const record = project.record;
        const item = sqlAppCore.getItem(this.catalog, record.template?.id ?? "");
        const recorded = isAppRecorded(record);
        const building =
            record.journey?.build === "running" && !recorded
                ? {
                      startedAt:
                          (record.building as { startedAt?: number } | undefined)?.startedAt ??
                          Date.now(),
                      usualMinutes: item ? sqlAppCore.minutesFor(item, "generate") : null,
                  }
                : undefined;
        const stages = this.catalog.taxonomy.stages.map((s) => s.id);
        const stage =
            this._stageOverride && stages.includes(this._stageOverride)
                ? this._stageOverride
                : computeCurrentStage(this.catalog, record);
        const dismissed = this._host.context.workspaceState.get<boolean>(
            bannerKeyPrefix + project.folder,
            false,
        );
        return {
            folder: project.folder,
            record,
            board: project.board,
            boardTask: project.boardTask,
            database: project.database,
            app: project.app,
            ...(this._setup ? { setup: { steps: this._setup } } : {}),
            ...(building ? { building } : {}),
            showFirstRunBanner: recorded && project.app.status === "running" && !dismissed,
            checks: {
                items: project.checkItems,
                running: project.checksRunning,
                ...(project.checksLastRun ? { lastRun: project.checksLastRun } : {}),
                ...(project.checksExitCode !== undefined
                    ? { exitCode: project.checksExitCode }
                    : {}),
            },
            currentStage: stage,
            tables: project.tables,
            ship: shipSteps(record),
            ...(typeof record.liveUrl === "string" && record.liveUrl
                ? { liveUrl: record.liveUrl }
                : {}),
            ...(this._focusPromptId ? { focusPromptId: this._focusPromptId } : {}),
            workspaceTrusted: vscode.workspace.isTrusted,
        };
    }

    private render(): SqlAppWebviewState {
        if (this.isDisposed) {
            return this.state;
        }
        this.panel.title = Loc.projectTitle(this._project.title);
        this.state = {
            ...this.state,
            catalog: this.catalog,
            catalogStatus: this._host.catalogService.current.status,
            project: this.projectState(),
            workspaceAvailable: !!boardWorkspaceUrl("task-board"),
        };
        return this.state;
    }

    private async update(change: (record: QuickstartRecord) => QuickstartRecord): Promise<void> {
        try {
            await this._project.updateRecord(change);
        } catch (error) {
            this._host.output.appendLine(
                `Could not update the run record: ${getErrorMessage(error)}`,
            );
        }
    }

    /**
     * Finishes the build after the reload (spec V6b): waits for workspace trust, then for the
     * chat command, then sends the short VS Code prompt to Copilot (D8).
     */
    public async startCopilotSetup(): Promise<void> {
        if (this._settingUp || this._project.board) {
            return;
        }
        this._settingUp = true;
        try {
            const database = this._project.record.options?.database ?? "local";
            const step = (status: ProgressStep["status"], error?: string): ProgressStep => ({
                id: "copilot",
                label: Loc.progressStartingCopilot,
                status,
                ...(status === "running" ? { startedAt: Date.now() } : {}),
                ...(error
                    ? {
                          error,
                          actions: [
                              { id: "retry" as const, label: Loc.actionTryAgain },
                              { id: "showOutput" as const, label: Loc.actionShowOutput },
                          ],
                      }
                    : {}),
            });
            if (!vscode.workspace.isTrusted) {
                this._setup = setupStepsAfterReload(database, step("pending"));
                this.render();
                await new Promise<void>((resolve) => {
                    const listener = vscode.workspace.onDidGrantWorkspaceTrust(() => {
                        listener.dispose();
                        resolve();
                    });
                    this.registerDisposable(listener);
                });
                if (this.isDisposed) {
                    return;
                }
            }
            this._setup = setupStepsAfterReload(database, step("running"));
            this.render();

            const record = this._project.record;
            const item = sqlAppCore.getItem(this.catalog, record.template?.id ?? "");
            const prompt = item
                ? sqlAppCore.renderAppPrompt(this.catalog, item, record.options, { host: "vscode" })
                      .text
                : sqlAppCore.renderIdeaPrompt(this.catalog, String(record.idea ?? ""), {
                      host: "vscode",
                      database,
                  }).text;
            const available = await waitForChat(10_000);
            const sent = available && (await sendToCopilot(prompt));
            if (!available) {
                await vscode.env.clipboard.writeText(prompt);
            }
            await clearResume(this._host.context.globalState, this._project.folder);
            sendSqlAppEvent(TelemetryActions.SqlAppAgentHandoff, {
                how: sent ? "run" : "copyFallback",
                kind: "build",
                template: item ? item.id : "idea",
            });
            if (sent) {
                await this.update((r) => withBuildRunning(r, Date.now()));
                this._setup = undefined;
            } else {
                this._host.output.appendLine(Loc.chatUnavailable);
                this._setup = setupStepsAfterReload(database, step("failed", Loc.chatUnavailable));
            }
            this.render();
        } finally {
            this._settingUp = false;
        }
    }

    private stageIds(): Set<string> {
        return new Set(this.catalog.taxonomy.stages.map((s) => s.id));
    }

    private async sendPrompt(text: string, promptId: string, stage: string): Promise<boolean> {
        if (this._project.board || !vscode.workspace.isTrusted) return false;
        const sent = await sendToCopilot(text);
        sendSqlAppEvent(TelemetryActions.SqlAppPromptRun, {
            promptId,
            stage,
            how: sent ? "run" : "copyFallback",
        });
        if (!sent) {
            void vscode.window.showInformationMessage(Loc.chatUnavailable);
        }
        return sent;
    }

    private async openApp(): Promise<void> {
        const url = this._project.record.appUrl;
        if (!url) {
            return;
        }
        if (isLocalAppUrl(url)) {
            try {
                await vscode.commands.executeCommand("simpleBrowser.show", url);
                return;
            } catch {
                // Fall back to the external browser.
            }
        }
        if (/^https?:\/\//i.test(url)) {
            await vscode.env.openExternal(vscode.Uri.parse(url));
        }
    }

    private async runAndDebug(): Promise<void> {
        if (!vscode.workspace.isTrusted || this._project.board) return;
        const folderUri = vscode.Uri.file(this._project.folder);
        const workspaceFolder = vscode.workspace.getWorkspaceFolder(folderUri);
        const configurations =
            vscode.workspace
                .getConfiguration("launch", folderUri)
                .get<vscode.DebugConfiguration[]>("configurations") ?? [];
        if (configurations.length > 0 && workspaceFolder) {
            const config = configurations[0];
            if (await confirmProjectCode(Loc.boardDebug, config.name)) {
                await vscode.debug.startDebugging(workspaceFolder, config);
            }
            return;
        }
        const run = this._project.record.tasks?.run;
        if (!run) {
            void vscode.window.showInformationMessage(Loc.noRunCommand);
            return;
        }
        if (typeof run !== "string" || !(await confirmProjectCode(Loc.boardRun, run))) return;
        this._terminal?.dispose();
        this._terminal = vscode.window.createTerminal({
            name: Loc.outputChannelName,
            cwd: this._project.folder,
        });
        this._terminal.show();
        this._terminal.sendText(run);
        setTimeout(() => void this._project.refreshStatus(), 5_000);
    }

    private async stopApp(): Promise<void> {
        const session = vscode.debug.activeDebugSession;
        if (session && session.workspaceFolder?.uri.fsPath === this._project.folder) {
            await vscode.debug.stopDebugging(session);
        }
        this._terminal?.dispose();
        this._terminal = undefined;
        setTimeout(() => void this._project.refreshStatus(), 1_500);
    }

    private registerReducers(): void {
        this.registerReducer("runBoard", async (_state, { task }) => {
            await this._project.runBoard(task);
            return this.render();
        });
        this.registerReducer("compareStarter", async () => {
            await this._project.compareBoard("starter");
            return this.render();
        });
        this.registerReducer("compareBoard", async () => {
            await this._project.compareBoard();
            return this.render();
        });
        this.registerReducer("stopBoard", async () => {
            this._project.stopBoard();
            return this.render();
        });
        this.registerReducer("openApp", async () => {
            await this.openApp();
            return this.state;
        });
        this.registerReducer("runAndDebug", async () => {
            await this.runAndDebug();
            return this.state;
        });
        this.registerReducer("stopApp", async () => {
            await this.stopApp();
            return this.state;
        });
        this.registerReducer("startDatabase", async () => {
            if (vscode.workspace.isTrusted) {
                void this._project.startDatabase();
            }
            return this.render();
        });
        this.registerReducer("refreshStatus", async () => {
            if (this._project.board) {
                await this._project.reload();
            } else if (vscode.workspace.isTrusted) {
                await this._project.reload();
                await this._project.refreshStatus();
                void this._project.refreshTables();
            }
            return this.render();
        });
        this.registerReducer("runChecks", async () => {
            if (!vscode.workspace.isTrusted) {
                return this.state;
            }
            if (!this._project.record.tasks?.check) {
                void vscode.window.showInformationMessage(Loc.noCheckCommand);
                return this.state;
            }
            const check = this._project.record.tasks.check;
            if (
                !this._project.board &&
                typeof check === "string" &&
                (await confirmProjectCode(Loc.boardRun, check)) &&
                check === this._project.record.tasks.check
            )
                void this._project.runChecks();
            return this.render();
        });
        this.registerReducer("setCheckStatus", async (_state, { index, status }) => {
            if (Number.isInteger(index) && index >= 0) {
                await this.update((r) => withManualCheck(r, index, status));
            }
            return this.render();
        });
        this.registerReducer("fixCheckWithCopilot", async (_state, { index }) => {
            const check = this._project.checkItems[index];
            if (check) {
                await this.sendPrompt(
                    fixCheckPrompt(this.catalog, check),
                    "fix-check",
                    this.state.project?.currentStage ?? "",
                );
            }
            return this.state;
        });
        this.registerReducer("runPrompt", async (_state, { promptId, values }) => {
            const prompt = sqlAppCore.getPrompt(this.catalog, promptId);
            if (!prompt) {
                return this.state;
            }
            const rendered = sqlAppCore.renderPrompt(this.catalog, prompt, values ?? {}, {
                host: "vscode",
            });
            if (rendered.missing.length > 0) {
                return this.state;
            }
            if (await this.sendPrompt(rendered.text, prompt.id, prompt.stage)) {
                await this.update((r) => withSent(r, prompt.id));
            }
            return this.render();
        });
        this.registerReducer("runBlock", async (_state, { blockId }) => {
            const block = sqlAppCore.getBlock(this.catalog, blockId);
            if (!block) {
                return this.state;
            }
            const rendered = sqlAppCore.renderBlockPrompt(this.catalog, block, { host: "vscode" });
            if (await this.sendPrompt(rendered.text, block.id, "block")) {
                await this.update((r) => withSent(r, block.id));
            }
            return this.render();
        });
        this.registerReducer("markPrompt", async (_state, { promptId, done }) => {
            if (/^[a-z0-9-]{1,60}$/.test(promptId ?? "")) {
                await this.update((r) => withDone(r, promptId, done));
            }
            return this.render();
        });
        this.registerReducer("setStage", async (_state, { stage }) => {
            this._stageOverride = this.stageIds().has(stage) ? stage : undefined;
            return this.render();
        });
        this.registerReducer("dismissFirstRunBanner", async () => {
            await this._host.context.workspaceState.update(
                bannerKeyPrefix + this._project.folder,
                true,
            );
            return this.render();
        });
        this.registerReducer("showChat", async () => {
            await vscode.commands.executeCommand(cmdOpenGithubChat);
            return this.state;
        });
        this.registerReducer("retrySetupStep", async () => {
            void this.startCopilotSetup();
            return this.state;
        });
        this.registerReducer("startShipStep", async (_state, { step }) => {
            await this.startShipStep(step);
            return this.render();
        });
        this.registerReducer("markShipStep", async (_state, { step, done }) => {
            if (["deployDb", "deployApp", "passwordless"].includes(step)) {
                await this.update((r) => withShip(r, step, { done, running: false }));
            }
            return this.render();
        });
        this.registerReducer("clearFocusPrompt", async () => {
            this._focusPromptId = undefined;
            return this.render();
        });
    }

    private async startShipStep(step: ShipStepId): Promise<void> {
        if (this._project.board || !vscode.workspace.isTrusted) return;
        const state = shipSteps(this._project.record).find((s) => s.id === step);
        if (!state || state.status === "disabled") {
            return;
        }
        if (step === "deployDb") {
            await runSqlAppTool(this._host, "localToCloud");
            await this.update((r) => withShip(r, step, { running: true }));
            return;
        }
        const prompt = sqlAppCore.getPrompt(this.catalog, shipPromptIds[step]);
        if (!prompt) {
            return;
        }
        sendSqlAppEvent(TelemetryActions.SqlAppDeployStarted, { step });
        const values: Record<string, string> = {};
        for (const input of prompt.inputs ?? []) {
            values[input.id] = input.example;
        }
        const rendered = sqlAppCore.renderPrompt(this.catalog, prompt, values, { host: "vscode" });
        if (await this.sendPrompt(rendered.text, prompt.id, "ship")) {
            await this.update((r) => withShip(withSent(r, prompt.id), step, { running: true }));
        }
    }

    public override dispose(): void {
        this._terminal = undefined;
        super.dispose();
    }
}
