/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as path from "path";
import * as vscode from "vscode";

import { SqlApps as Loc } from "../constants/locConstants";
import { WebviewPanelController } from "../controllers/webviewPanelController";
import { SqlAppsNewAppReducers, SqlAppsNewAppWebviewState } from "../sharedInterfaces/sqlAppsHome";
import {
    SqlAppsCreateAppRequest,
    SqlAppsPickFolderRequest,
    SqlAppsSuggestFolderRequest,
} from "../sharedInterfaces/sqlAppsNewApp";
import { defaultSqlAppAgent, detectSqlAppAgents, SQL_APP_AGENTS } from "./sqlAppsAgents";
import { SqlAppsCatalog } from "./sqlAppsCatalog";
import { createSqlAppFromPrompt, suggestAppFolder } from "./sqlAppsCreate";
import { getSqlAppsEngine } from "./sqlAppsEngineHost";

/**
 * The New app page: describe the app, pick the stack, host, and agent, and build. When the app
 * is created, this controller lets go of its editor tab and `onCreated` shows the app's page in
 * it, so the same tab follows the build.
 */
export class SqlAppsNewAppWebviewController extends WebviewPanelController<
    SqlAppsNewAppWebviewState,
    SqlAppsNewAppReducers
> {
    constructor(
        context: vscode.ExtensionContext,
        private readonly _catalog: SqlAppsCatalog,
        onCreated: (appDir: string, panel: vscode.WebviewPanel) => void,
    ) {
        super(
            context,
            "sqlAppsHome",
            "sqlAppsHome",
            {
                appsFolder: _catalog.appsFolder,
                // Until detection finishes, offer the default agent so the page is usable at once.
                agents: SQL_APP_AGENTS.map((a) => ({
                    id: a.id,
                    available: a.id === defaultSqlAppAgent,
                })),
                detectingAgents: true,
            },
            {
                title: Loc.newAppTitle,
                viewColumn: vscode.ViewColumn.Active,
                iconPath: vscode.Uri.joinPath(context.extensionUri, "media", "sqlApps.png"),
            },
        );

        void this.refreshAgents();
        // Agents installed or removed while the page is open show up without reopening it.
        this.registerDisposable(vscode.extensions.onDidChange(() => void this.refreshAgents()));
        this.registerDisposable(
            this.panel.onDidChangeViewState((e) => {
                if (e.webviewPanel.visible) {
                    void this.refreshAgents();
                    this.refreshFolder();
                }
            }),
        );

        this.onRequest(SqlAppsSuggestFolderRequest.type, async ({ prompt, parentFolder }) => {
            const folder = suggestAppFolder(prompt, parentFolder ?? this._catalog.appsFolder);
            return {
                folder,
                label: path.join(path.basename(path.dirname(folder)), path.basename(folder)),
            };
        });
        this.onRequest(SqlAppsPickFolderRequest.type, async () => {
            const picked = await vscode.window.showOpenDialog({
                title: Loc.newAppFolderTitle,
                openLabel: Loc.newAppFolderButton,
                canSelectFiles: false,
                canSelectFolders: true,
                canSelectMany: false,
                defaultUri: vscode.Uri.file(this._catalog.appsFolder),
            });
            const dir = picked?.[0]?.fsPath;
            return dir ? { parentFolder: dir } : undefined;
        });
        this.onRequest(SqlAppsCreateAppRequest.type, async (params) => {
            const { error, appDir } = await createSqlAppFromPrompt(
                getSqlAppsEngine(context),
                this._catalog,
                params,
            );
            if (appDir) {
                // After this request is answered: the hand-over disposes this controller.
                setImmediate(() => {
                    if (!this.isDisposed) {
                        onCreated(appDir, this.releasePanel());
                    }
                });
            }
            return { error };
        });
    }

    private refreshFolder(): void {
        if (!this.isDisposed && this.state.appsFolder !== this._catalog.appsFolder) {
            this.updateState({ ...this.state, appsFolder: this._catalog.appsFolder });
        }
    }

    private async refreshAgents(): Promise<void> {
        const agents = await detectSqlAppAgents();
        if (!this.isDisposed) {
            this.updateState({ ...this.state, agents, detectingAgents: false });
        }
    }
}
