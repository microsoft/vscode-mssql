/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as vscode from "vscode";

import { SqlApps as Loc } from "../constants/locConstants";
import { SqlAppsView } from "../sharedInterfaces/sqlAppsHome";
import { SqlAppsCatalog } from "./sqlAppsCatalog";
import { SqlAppsCommand, sqlAppsViewId } from "./sqlAppsConstants";
import { SqlAppsHomeWebviewController } from "./sqlAppsHomeWebviewController";
import { SqlAppsTreeProvider, SqlAppTreeItem } from "./sqlAppsTreeProvider";

/** Commands get an app folder from the home page and a tree item from the tree's menus. */
function appDirOf(arg: unknown): string | undefined {
    if (typeof arg === "string") {
        return arg;
    }
    return arg instanceof SqlAppTreeItem ? arg.app.dir : undefined;
}

/**
 * Registers the SQL Apps preview: the Apps tree in the SQL Server side bar and the Apps home page.
 * The view is shown only while `mssql.sqlApps.enabled` is on; registering is cheap because the
 * tree reads apps only when it is visible.
 */
export function registerSqlApps(context: vscode.ExtensionContext): void {
    const catalog = new SqlAppsCatalog(context);
    const treeProvider = new SqlAppsTreeProvider(catalog);
    const treeView = vscode.window.createTreeView(sqlAppsViewId, {
        treeDataProvider: treeProvider,
        showCollapseAll: false,
    });
    // One Apps webview shows both the home page and the New app page.
    let home: SqlAppsHomeWebviewController | undefined;
    const showHome = (view: SqlAppsView) => {
        if (!home || home.isDisposed) {
            home = new SqlAppsHomeWebviewController(context, catalog, view);
        } else {
            home.showView(view);
        }
        home.revealToForeground();
    };

    context.subscriptions.push(
        catalog,
        treeProvider,
        treeView,
        catalog.onDidChange(() => treeProvider.refresh()),
        // Local runs stop without touching any file, so re-read when the view comes back.
        treeView.onDidChangeVisibility((e) => e.visible && treeProvider.refresh()),

        vscode.commands.registerCommand(SqlAppsCommand.refresh, () => catalog.refresh()),

        vscode.commands.registerCommand(SqlAppsCommand.openHome, () => showHome("home")),
        vscode.commands.registerCommand(SqlAppsCommand.newApp, () => showHome("newApp")),

        vscode.commands.registerCommand(SqlAppsCommand.addExistingApp, async () => {
            const picked = await vscode.window.showOpenDialog({
                title: Loc.addExistingAppTitle,
                openLabel: Loc.addExistingAppButton,
                canSelectFiles: false,
                canSelectFolders: true,
                canSelectMany: false,
            });
            const dir = picked?.[0]?.fsPath;
            if (!dir) {
                return;
            }
            const { app, alreadyListed } = await catalog.addApp(dir);
            if (!app) {
                void vscode.window.showWarningMessage(Loc.notAnApp(dir));
            } else if (alreadyListed) {
                void vscode.window.showInformationMessage(Loc.appAlreadyListed(app.name));
            }
        }),

        vscode.commands.registerCommand(SqlAppsCommand.openAppFolder, async (arg: unknown) => {
            const dir = appDirOf(arg);
            if (dir) {
                await vscode.commands.executeCommand("vscode.openFolder", vscode.Uri.file(dir), {
                    forceNewWindow: true,
                });
            }
        }),

        vscode.commands.registerCommand(SqlAppsCommand.revealApp, async (arg: unknown) => {
            const dir = appDirOf(arg);
            if (dir) {
                await vscode.commands.executeCommand("revealFileInOS", vscode.Uri.file(dir));
            }
        }),

        vscode.commands.registerCommand(SqlAppsCommand.removeApp, async (arg: unknown) => {
            const dir = appDirOf(arg);
            if (dir) {
                await catalog.removeApp(dir);
            }
        }),

        vscode.commands.registerCommand(SqlAppsCommand.openAppUrl, async (url: unknown) => {
            if (typeof url === "string" && /^https?:\/\//i.test(url)) {
                await vscode.env.openExternal(vscode.Uri.parse(url));
            }
        }),
    );
}
