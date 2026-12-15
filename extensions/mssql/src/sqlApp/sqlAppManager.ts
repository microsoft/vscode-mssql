/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// Build a SQL app: commands, the gallery and project panels, the open project, the side bar
// section, the status bar item, the deep link, and finishing a build after the window reloads.

import * as vscode from "vscode";
import type MainController from "../controllers/mainController";
import type { AgentPluginsInstaller } from "../agentPlugins/agentPluginsInstaller";
import type { BuildTarget, DeepLinkArrival } from "../sharedInterfaces/sqlApp/sqlApp";
import { SqlAppCatalogService } from "./sqlAppCatalogService";
import { SqlAppConnections } from "./sqlAppConnections";
import { SqlAppHost } from "./sqlAppHost";
import { SqlAppGalleryController } from "./sqlAppGalleryController";
import { SqlAppProjectController } from "./sqlAppProjectController";
import { SqlAppProject, findProjectFolder } from "./sqlAppProject";
import { SqlAppStatusBar, SqlAppTreeProvider, sqlAppViewId } from "./sqlAppTreeView";
import {
    cmdOpenSqlApp,
    cmdOpenSqlAppDeepLink,
    cmdOpenSqlAppFromConnections,
    cmdOpenSqlAppProject,
} from "./sqlAppCommands";
import { deepLinkArrival, folderKey } from "./sqlAppModel";
import { peekResume } from "./sqlAppPipeline";
import { SqlApp as Loc } from "../constants/locConstants";
import { TelemetryActions } from "../sharedInterfaces/telemetry";
import { sendSqlAppEvent } from "./sqlAppTelemetry";
import { logger } from "../models/logger";
import { getErrorMessage } from "../utils/utils";

export const sqlAppEnabledSetting = "mssql.sqlApp.enabled";
export const sqlAppActiveContextKey = "mssql.sqlApp.active";
const removedKeyPrefix = "sqlApp.removed:";

type Route =
    | { page: "gallery" }
    | { page: "detail"; templateId: string }
    | { page: "build"; target: BuildTarget };

export class SqlAppManager implements SqlAppHost, vscode.Disposable {
    public readonly catalogService: SqlAppCatalogService;
    public readonly connections: SqlAppConnections;
    public readonly output: vscode.OutputChannel;
    private readonly _disposables: vscode.Disposable[] = [];
    private readonly _tree: SqlAppTreeProvider;
    private readonly _statusBar: SqlAppStatusBar;
    private _gallery: SqlAppGalleryController | undefined;
    private _projectPanel: SqlAppProjectController | undefined;
    private _project: SqlAppProject | undefined;
    private _projectListener: vscode.Disposable | undefined;

    constructor(
        public readonly context: vscode.ExtensionContext,
        public readonly mainController: MainController,
        private readonly _skillsInstaller: () => AgentPluginsInstaller | undefined,
    ) {
        this.catalogService = new SqlAppCatalogService(context);
        this.connections = new SqlAppConnections(mainController);
        this.output = vscode.window.createOutputChannel(Loc.outputChannelName);
        this._tree = new SqlAppTreeProvider(() => this.catalogService.catalog);
        this._statusBar = new SqlAppStatusBar();
        this._disposables.push(this.catalogService, this.output, this._tree, this._statusBar);
    }

    private get enabled(): boolean {
        return vscode.workspace.getConfiguration().get<boolean>(sqlAppEnabledSetting, true);
    }

    public skillsInstaller(): AgentPluginsInstaller | undefined {
        return this._skillsInstaller();
    }

    public project(): SqlAppProject | undefined {
        return this._project;
    }

    /** Registers commands and views, and looks for a project in the open folder. */
    public activate(): void {
        const guard =
            <T extends unknown[]>(run: (...args: T) => unknown) =>
            (...args: T) => {
                if (!this.enabled) {
                    void vscode.window.showInformationMessage(Loc.featureDisabled);
                    return;
                }
                return run(...args);
            };
        this._disposables.push(
            vscode.commands.registerCommand(
                cmdOpenSqlApp,
                guard((args?: { source?: string }) =>
                    this.openGallery({ source: safeSource(args?.source) ?? "commandPalette" }),
                ),
            ),
            vscode.commands.registerCommand(
                cmdOpenSqlAppFromConnections,
                guard(() => this.openGallery({ source: "connectionsView" })),
            ),
            vscode.commands.registerCommand(
                cmdOpenSqlAppProject,
                guard((args?: { focusPromptId?: string; source?: string }) =>
                    this.openProject({
                        focusPromptId:
                            typeof args?.focusPromptId === "string"
                                ? args.focusPromptId
                                : undefined,
                        source: safeSource(args?.source) ?? "commandPalette",
                    }),
                ),
            ),
            vscode.commands.registerCommand(
                cmdOpenSqlAppDeepLink,
                guard((query: unknown) =>
                    this.openDeepLink(typeof query === "string" ? query : ""),
                ),
            ),
            vscode.window.registerTreeDataProvider(sqlAppViewId, this._tree),
            vscode.workspace.onDidChangeWorkspaceFolders(() => void this.detectProject()),
            vscode.workspace.onDidChangeConfiguration((e) => {
                if (e.affectsConfiguration(sqlAppEnabledSetting)) {
                    void this.detectProject();
                }
            }),
        );
        void this.detectProject();
    }

    /** "Build a SQL app": one panel, revealed when it is already open. */
    public openGallery(options: {
        source: string;
        route?: Route;
        deepLink?: DeepLinkArrival;
    }): void {
        sendSqlAppEvent(TelemetryActions.SqlAppOpened, { source: options.source, page: "gallery" });
        if (this._gallery && !this._gallery.isDisposed) {
            if (options.route || options.deepLink) {
                this._gallery.navigate(options.route, options.deepLink);
            }
            this._gallery.revealToForeground();
            return;
        }
        this._gallery = new SqlAppGalleryController(this, {
            route: options.route,
            deepLink: options.deepLink,
        });
        this._gallery.revealToForeground();
    }

    /** V12: the detail page with the info bar, or the gallery for an unknown template. */
    public openDeepLink(query: string): void {
        const arrival = deepLinkArrival(this.catalogService.catalog, query);
        const source = arrival?.kind === "template" ? (arrival.source ?? "link") : "link";
        if (arrival?.kind === "template") {
            this.openGallery({
                source: `deepLink:${safeSource(source) ?? "link"}`,
                route: { page: "detail", templateId: arrival.templateId },
                deepLink: arrival,
            });
        } else {
            this.openGallery({
                source: "deepLink",
                route: { page: "gallery" },
                ...(arrival ? { deepLink: arrival } : {}),
            });
        }
    }

    public async openProject(
        options: { focusPromptId?: string; source?: string } = {},
    ): Promise<void> {
        if (!this._project) {
            await this.detectProject();
        }
        const project = this._project;
        if (!project) {
            const choice = await vscode.window.showInformationMessage(
                Loc.noProjectOpen,
                Loc.openGalleryAction,
            );
            if (choice === Loc.openGalleryAction) {
                this.openGallery({ source: "noProject" });
            }
            return;
        }
        sendSqlAppEvent(TelemetryActions.SqlAppOpened, {
            source: options.source ?? "unknown",
            page: "project",
        });
        if (
            this._projectPanel &&
            !this._projectPanel.isDisposed &&
            this._projectPanel.project === project
        ) {
            if (options.focusPromptId) {
                this._projectPanel.focusPrompt(options.focusPromptId);
            }
            this._projectPanel.revealToForeground();
            return;
        }
        this._projectPanel?.dispose();
        this._projectPanel = new SqlAppProjectController(this, project, {
            focusPromptId: options.focusPromptId,
        });
        this._projectPanel.revealToForeground();
    }

    public async removeProject(): Promise<void> {
        const project = this._project;
        if (!project) {
            return;
        }
        const confirm = await vscode.window.showWarningMessage(
            Loc.removeProjectConfirm(project.title),
            { modal: true, detail: Loc.removeProjectDetail },
            Loc.removeProjectAction,
        );
        if (confirm !== Loc.removeProjectAction) {
            return;
        }
        const connectionId = project.database.connectionId;
        if (connectionId) {
            try {
                await this.connections.remove(connectionId);
            } catch (error) {
                this.output.appendLine(
                    `Could not remove the connection: ${getErrorMessage(error)}`,
                );
            }
        }
        await this.context.workspaceState.update(
            removedKeyPrefix + folderKey(project.folder),
            true,
        );
        this._projectPanel?.dispose();
        await this.detectProject();
    }

    /** Finds the open folder's run record and shows (or hides) the project surfaces. */
    private async detectProject(): Promise<void> {
        try {
            const folder = this.enabled ? await findProjectFolder() : undefined;
            const removed =
                folder &&
                this.context.workspaceState.get<boolean>(
                    removedKeyPrefix + folderKey(folder),
                    false,
                );
            if (!folder || removed) {
                this.setProject(undefined);
                return;
            }
            if (this._project?.folder === folder) {
                return;
            }
            const project = await SqlAppProject.load(
                folder,
                () => this.catalogService.catalog,
                (line) => this.output.appendLine(line),
            );
            this.setProject(project);
            if (project && !project.board && peekResume(this.context.globalState, folder)) {
                // The build continues here after the reload: open the page, start Copilot.
                await this.openProject({ source: "build" });
                void this._projectPanel?.startCopilotSetup();
            }
        } catch (error) {
            logger.error(`SQL app: project detection failed: ${getErrorMessage(error)}`);
        }
    }

    private setProject(project: SqlAppProject | undefined): void {
        if (this._project && this._project !== project) {
            this._projectListener?.dispose();
            this._project.dispose();
        }
        this._project = project;
        void vscode.commands.executeCommand("setContext", sqlAppActiveContextKey, !!project);
        this._tree.setProject(project);
        this._statusBar.update(project);
        if (project) {
            this._projectListener = project.onDidChange(() => {
                this._tree.refresh();
                this._statusBar.update(project);
            });
            project.setPolling(vscode.workspace.isTrusted, false);
            this._disposables.push(
                vscode.workspace.onDidGrantWorkspaceTrust(() => {
                    if (this._project === project && !this._projectPanel) {
                        project.setPolling(true, false);
                    }
                }),
            );
        }
    }

    public dispose(): void {
        this._projectListener?.dispose();
        this._project?.dispose();
        this._gallery?.dispose();
        this._projectPanel?.dispose();
        this._disposables.forEach((d) => d.dispose());
    }
}

/** Telemetry source values are short ids, never free text. */
function safeSource(value: unknown): string | undefined {
    return typeof value === "string" && /^[A-Za-z0-9:_-]{1,40}$/.test(value) ? value : undefined;
}
