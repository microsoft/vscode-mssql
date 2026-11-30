/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as vscode from "vscode";

import { SqlApps as Loc } from "../constants/locConstants";
import { WebviewPanelController } from "../controllers/webviewPanelController";
import {
    SqlAppsAddExistingAppRequest,
    SqlAppsHomeReducers,
    SqlAppsHomeWebviewState,
    SqlAppsOpenAppRequest,
    SqlAppsShowViewRequest,
    SqlAppsView,
} from "../sharedInterfaces/sqlAppsHome";
import { SqlAppsCreateAppRequest } from "../sharedInterfaces/sqlAppsNewApp";
import { defaultSqlAppAgent, detectSqlAppAgents, SQL_APP_AGENTS } from "./sqlAppsAgents";
import { SqlAppsCatalog, toAppCard } from "./sqlAppsCatalog";
import { SqlAppsCommand } from "./sqlAppsConstants";

/**
 * The Apps webview. It shows the home page (start a new app, add an existing one, or open one of
 * yours) or the New app page (describe the app, pick the stack and agent, and send).
 */
export class SqlAppsHomeWebviewController extends WebviewPanelController<
    SqlAppsHomeWebviewState,
    SqlAppsHomeReducers
> {
    constructor(
        context: vscode.ExtensionContext,
        private readonly _catalog: SqlAppsCatalog,
        view: SqlAppsView = "home",
    ) {
        super(
            context,
            "sqlAppsHome",
            "sqlAppsHome",
            {
                view,
                appsFolder: _catalog.appsFolder,
                apps: _catalog.listApps().map(toAppCard),
                // Until detection finishes, offer the default agent so the page is usable at once.
                agents: SQL_APP_AGENTS.map((a) => ({
                    id: a.id,
                    available: a.id === defaultSqlAppAgent,
                })),
                detectingAgents: true,
            },
            {
                title: Loc.homeTitle,
                viewColumn: vscode.ViewColumn.Active,
                iconPath: vscode.Uri.joinPath(context.extensionUri, "media", "sqlApps.png"),
            },
        );

        void this.refreshAgents();
        this.registerDisposable(this._catalog.onDidChange(() => this.refreshApps()));
        // Agents installed or removed while the page is open show up without reopening it.
        this.registerDisposable(vscode.extensions.onDidChange(() => void this.refreshAgents()));
        // Local runs stop without touching any file, so re-read when the page comes back.
        this.registerDisposable(
            this.panel.onDidChangeViewState((e) => {
                if (e.webviewPanel.visible) {
                    this.refreshApps();
                    void this.refreshAgents();
                }
            }),
        );

        this.onRequest(SqlAppsShowViewRequest.type, async ({ view }) => this.showView(view));
        this.onRequest(SqlAppsAddExistingAppRequest.type, async () => {
            await vscode.commands.executeCommand(SqlAppsCommand.addExistingApp);
        });
        this.onRequest(SqlAppsOpenAppRequest.type, async ({ dir }) => {
            await vscode.commands.executeCommand(SqlAppsCommand.openAppFolder, dir);
        });
        this.onRequest(SqlAppsCreateAppRequest.type, async () => {
            // Creating the app and handing it to the agent is the next step.
            void vscode.window.showInformationMessage(Loc.createAppComingSoon);
        });
    }

    public showView(view: SqlAppsView): void {
        if (!this.isDisposed && this.state.view !== view) {
            this.updateState({ ...this.state, view });
        }
    }

    private refreshApps(): void {
        if (!this.isDisposed) {
            this.updateState({
                ...this.state,
                appsFolder: this._catalog.appsFolder,
                apps: this._catalog.listApps().map(toAppCard),
            });
        }
    }

    private async refreshAgents(): Promise<void> {
        const agents = await detectSqlAppAgents();
        if (!this.isDisposed) {
            this.updateState({ ...this.state, agents, detectingAgents: false });
        }
    }
}
