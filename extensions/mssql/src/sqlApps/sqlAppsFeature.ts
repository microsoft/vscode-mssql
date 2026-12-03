/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import * as vscode from "vscode";

import { dropLocalAppDatabase, readSqlAppConfig, SqlAppConfig } from "sql-apps";

import { SqlApps as Loc } from "../constants/locConstants";
import type { ObjectExplorerProvider } from "../objectExplorer/objectExplorerProvider";
import { SqlAppBuildWebviewController } from "./sqlAppBuildWebviewController";
import { SqlAppsCatalog } from "./sqlAppsCatalog";
import {
    openBuildsKey,
    SqlAppsCommand,
    sqlAppsEnabledSetting,
    sqlAppsViewId,
    sqlAppsWorkspaceIsAppContextKey,
} from "./sqlAppsConstants";
import { readBuildRecord } from "./sqlAppBuildRecord";
import { ensureAzureCliFor } from "./sqlAppCloudSignIn";
import { type SqlAppDatabaseKind } from "./sqlAppDatabases";
import { SqlAppDeletions } from "./sqlAppDeletion";
import { getSqlAppsEngine } from "./sqlAppsEngineHost";
import { SqlAppsNewAppWebviewController } from "./sqlAppsNewAppWebviewController";
import { registerSqlAppsMcpProvider } from "./sqlAppsMcpProvider";
import {
    SqlAppCloudAppTreeItem,
    SqlAppCloudTreeItem,
    SqlAppFolderTreeItem,
    SqlAppLocalAppTreeItem,
    SqlAppLocalTreeItem,
    SqlAppsBehindDecorations,
    sqlAppsObjectExplorer,
    SqlAppsTreeProvider,
    SqlAppTreeItem,
} from "./sqlAppsTreeProvider";

/** Tree rows that belong to an app. */
type AppRow =
    | SqlAppTreeItem
    | SqlAppFolderTreeItem
    | SqlAppLocalTreeItem
    | SqlAppLocalAppTreeItem
    | SqlAppCloudTreeItem
    | SqlAppCloudAppTreeItem;

function isAppRow(arg: unknown): arg is AppRow {
    return (
        arg instanceof SqlAppTreeItem ||
        arg instanceof SqlAppFolderTreeItem ||
        arg instanceof SqlAppLocalTreeItem ||
        arg instanceof SqlAppLocalAppTreeItem ||
        arg instanceof SqlAppCloudTreeItem ||
        arg instanceof SqlAppCloudAppTreeItem
    );
}

/** Commands get an app folder from the home page and a tree row from the tree's menus. */
function appDirOf(arg: unknown): string | undefined {
    if (typeof arg === "string") {
        return arg;
    }
    return isAppRow(arg) ? arg.app.dir : undefined;
}

/** The app row behind a Local command: the Local row or its App row. */
function localRow(arg: unknown): SqlAppLocalTreeItem | SqlAppLocalAppTreeItem | undefined {
    return arg instanceof SqlAppLocalTreeItem || arg instanceof SqlAppLocalAppTreeItem
        ? arg
        : undefined;
}

/** The row behind a cloud command: the Azure or Fabric row or its App row. */
function cloudRow(arg: unknown): SqlAppCloudTreeItem | SqlAppCloudAppTreeItem | undefined {
    return arg instanceof SqlAppCloudTreeItem || arg instanceof SqlAppCloudAppTreeItem
        ? arg
        : undefined;
}

/** True when `child` is `folder` or inside it. */
export function isInsideFolder(child: string, folder: string): boolean {
    const norm = (p: string) => {
        const resolved = path.resolve(p);
        return process.platform === "win32" ? resolved.toLowerCase() : resolved;
    };
    const relative = path.relative(norm(folder), norm(child));
    return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

/** A build older than this is not opened again after a reload: it most likely stopped. */
const RESUME_BUILD_MAX_AGE_MS = 6 * 60 * 60 * 1000;

function buildInProgress(appDir: string): boolean {
    const record = readBuildRecord(appDir);
    return (
        record !== undefined &&
        record.finishedAt === undefined &&
        Date.now() - Date.parse(record.createdAt) < RESUME_BUILD_MAX_AGE_MS
    );
}

/** What an online command needs, from the Azure or Fabric row or from an app folder. */
interface CloudTarget {
    dir: string;
    name: string;
    host?: string;
    resourceGroup?: string;
}

function cloudTarget(arg: unknown): CloudTarget | undefined {
    const row = cloudRow(arg);
    if (row) {
        return {
            dir: row.app.dir,
            name: row.app.name,
            host: row.cloud.host,
            resourceGroup: row.cloud.resourceGroup,
        };
    }
    if (typeof arg !== "string") {
        return undefined;
    }
    try {
        const config = readSqlAppConfig(arg);
        return {
            dir: arg,
            name: config.name,
            host: config.online?.host,
            resourceGroup: config.online?.resourceGroup,
        };
    } catch {
        return undefined;
    }
}

/**
 * Registers the SQL Apps preview: the Apps tree in the SQL Server side bar, the New app page, and
 * each app's page.
 * The view is shown only while `mssql.sqlApps.enabled` is on; registering is cheap because the
 * tree reads apps only when it is visible. With Object Explorer, the tree shows each app's
 * databases with their objects.
 */
export function registerSqlApps(
    context: vscode.ExtensionContext,
    objectExplorer?: ObjectExplorerProvider,
): void {
    const catalog = new SqlAppsCatalog(context);
    // Made on first use: activation stays light, and the engine needs the extension paths.
    const engine = () => getSqlAppsEngine(context);
    const treeProvider = new SqlAppsTreeProvider(catalog, {
        objectExplorer: objectExplorer ? sqlAppsObjectExplorer(objectExplorer) : undefined,
        extensionUri: context.extensionUri,
    });
    const treeView = vscode.window.createTreeView(sqlAppsViewId, {
        treeDataProvider: treeProvider,
        showCollapseAll: true,
    });
    // One app page per app folder, in this window: it shows the build, then the app. The app
    // folder does not have to be open; the page offers to open it in VS Code. `panel` is the New
    // app page's tab, which becomes the app's page.
    const appPages = new Map<string, SqlAppBuildWebviewController>();
    const showAppPage = (
        appDir: string,
        panel?: vscode.WebviewPanel,
    ): SqlAppBuildWebviewController => {
        const key = path.resolve(appDir).toLowerCase();
        let page = appPages.get(key);
        if (!page || page.isDisposed) {
            page = new SqlAppBuildWebviewController(context, engine(), deletions, appDir, panel);
            appPages.set(key, page);
        } else {
            panel?.dispose();
        }
        page.revealToForeground();
        // Followed builds open again after a reload of this window.
        const open = context.workspaceState.get<string[]>(openBuildsKey, []);
        const following = open.filter(buildInProgress);
        if (
            buildInProgress(appDir) &&
            !following.some((d) => path.resolve(d).toLowerCase() === key)
        ) {
            following.push(appDir);
        }
        if (following.length !== open.length || following.some((d, i) => d !== open[i])) {
            void context.workspaceState.update(openBuildsKey, following);
        }
        return page;
    };
    // One New app page; building turns its tab into the app's page, so the next one is new.
    let newApp: SqlAppsNewAppWebviewController | undefined;
    const showNewApp = () => {
        if (!newApp || newApp.isDisposed) {
            newApp = new SqlAppsNewAppWebviewController(context, catalog, (appDir, panel) =>
                showAppPage(appDir, panel),
            );
        }
        newApp.revealToForeground();
    };
    const workspaceApps = () =>
        (vscode.workspace.workspaceFolders ?? [])
            .map((f) => f.uri.fsPath)
            .filter((dir) => fs.existsSync(path.join(dir, "sqlapp.json")));

    // In a window opened on an app folder, Show App Page needs no app picked.
    void vscode.commands.executeCommand(
        "setContext",
        sqlAppsWorkspaceIsAppContextKey,
        workspaceApps().length > 0,
    );

    const mcpProvider = registerSqlAppsMcpProvider(context);
    if (mcpProvider) {
        context.subscriptions.push(mcpProvider);
    }

    // Deploys run on the app page, which shows their progress.
    const deploy = (arg: unknown) => {
        const row = cloudRow(arg);
        if (row) {
            void showAppPage(row.app.dir).startDeploy();
        }
    };
    // Stop or start the online app (Container Apps).
    /** Azure actions run with SQL Apps' Azure CLI sign-in; it must reach the app first. */
    const azureCliReady = async (appDir: string, appName: string): Promise<boolean> => {
        let online: SqlAppConfig["online"];
        try {
            online = readSqlAppConfig(appDir).online;
        } catch {
            return false;
        }
        if (!online || online.host === "fabric-rayfin") {
            return true;
        }
        return ensureAzureCliFor(
            online,
            Loc.azureCliSignInNeeded(appName),
            Loc.azureCliSignIn,
            Loc.azureCliSigningIn,
        );
    };

    // Delete App: the app's page shows each part's progress; a failed part doesn't stop the rest.
    const deletions = new SqlAppDeletions(context.globalState, {
        azureReady: azureCliReady,
        deleteOnline: (configDir) => engine().deleteOnline({ appDir: configDir, confirm: true }),
        stopLocal: (dir) => engine().stop({ appDir: dir }),
        // The app's page stays open to show the progress; it lets go of the folder itself.
        // Terminals opened in the folder (the agent's) would keep it in use.
        release: async (dir, folder) => {
            for (const terminal of folder ? vscode.window.terminals : []) {
                const cwd = (terminal.creationOptions as vscode.TerminalOptions).cwd;
                const cwdPath = typeof cwd === "string" ? cwd : cwd?.fsPath;
                if (cwdPath && isInsideFolder(cwdPath, dir)) {
                    terminal.dispose();
                }
            }
            await treeProvider.forgetDatabases(dir);
        },
        dropDatabase: async (name) => {
            await dropLocalAppDatabase(name);
        },
        deleteFolder: async (dir) => {
            // On Windows, moving a folder in use to the Recycle Bin opens a system dialog that
            // waits, often behind VS Code. A rename fails at once instead, so check with one.
            const probe = `${dir}.sqlapps-delete-check`;
            try {
                await fs.promises.rename(dir, probe);
            } catch (err) {
                throw new Error(
                    Loc.deleteAppFolderInUse(err instanceof Error ? err.message : String(err)),
                );
            }
            await fs.promises.rename(probe, dir);
            await vscode.workspace.fs.delete(vscode.Uri.file(dir), {
                recursive: true,
                useTrash: true,
            });
        },
        removeFromList: (dir) => catalog.removeApp(dir),
        showDeletion: (dir) => showAppPage(dir).openDeleteDialog(),
        leftoversFolder: path.join(os.homedir(), ".sqlapps", "leftovers"),
    });
    // At start-up, only while the preview is on: parts left from a deletion, and the build pages
    // a reload closed (each continues from the app's run logs and build record).
    if (vscode.workspace.getConfiguration().get<boolean>(sqlAppsEnabledSetting)) {
        deletions.remindPartsLeft();
        for (const dir of context.workspaceState.get<string[]>(openBuildsKey, [])) {
            if (buildInProgress(dir)) {
                showAppPage(dir);
            }
        }
    }

    /** Returns whether the app now runs as asked. */
    const setOnlineRunning = async (arg: unknown, running: boolean): Promise<boolean> => {
        const target = cloudTarget(arg);
        if (!target || !(await azureCliReady(target.dir, target.name))) {
            return false;
        }
        const ok = await vscode.window.withProgress(
            {
                location: vscode.ProgressLocation.Notification,
                title: running ? Loc.startingOnline(target.name) : Loc.stoppingOnline(target.name),
            },
            async () => {
                const result = running
                    ? await engine().startOnline({ appDir: target.dir })
                    : await engine().stopOnline({ appDir: target.dir });
                if (!result.ok) {
                    void vscode.window.showErrorMessage(Loc.onlineRunFailed(result.message));
                }
                return result.ok;
            },
        );
        treeProvider.forgetRunState(target.dir);
        treeProvider.refresh();
        return ok;
    };

    context.subscriptions.push(
        catalog,
        deletions,
        treeProvider,
        treeView,
        vscode.window.registerFileDecorationProvider(new SqlAppsBehindDecorations()),
        // From the tree; from the palette, the app open in this window.
        vscode.commands.registerCommand(SqlAppsCommand.showAppPage, (arg?: unknown) => {
            const dir = appDirOf(arg) ?? workspaceApps()[0];
            if (dir) {
                showAppPage(dir);
            }
        }),
        catalog.onDidChange(() => treeProvider.refresh()),
        // Local runs stop without touching any file, so re-read when the view comes back.
        treeView.onDidChangeVisibility((e) => e.visible && treeProvider.refresh()),

        vscode.commands.registerCommand(SqlAppsCommand.refresh, () => {
            treeProvider.reload();
            catalog.refresh();
        }),

        vscode.commands.registerCommand(SqlAppsCommand.newApp, showNewApp),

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

        // A URL from a tree row's link, or the Local or Azure/Fabric row from its menu.
        vscode.commands.registerCommand(SqlAppsCommand.openAppUrl, async (arg: unknown) => {
            const url =
                typeof arg === "string"
                    ? arg
                    : localRow(arg)
                      ? localRow(arg)!.app.local.url
                      : cloudRow(arg)?.cloud.url;
            if (url && /^https?:\/\//i.test(url)) {
                await vscode.env.openExternal(vscode.Uri.parse(url));
            }
        }),

        vscode.commands.registerCommand(SqlAppsCommand.startLocal, async (arg: unknown) => {
            const row = localRow(arg);
            if (!row) {
                return;
            }
            await vscode.window.withProgress(
                {
                    location: vscode.ProgressLocation.Notification,
                    title: Loc.startingApp(row.app.name),
                },
                async () => {
                    const result = await engine().run({ appDir: row.app.dir });
                    if (!result.ok) {
                        void vscode.window.showErrorMessage(
                            Loc.runLocalFailed(result.message, result.fix ?? ""),
                        );
                    }
                },
            );
            catalog.refresh();
        }),

        vscode.commands.registerCommand(SqlAppsCommand.stopLocal, async (arg: unknown) => {
            const row = localRow(arg);
            if (!row) {
                return;
            }
            await vscode.window.withProgress(
                {
                    location: vscode.ProgressLocation.Notification,
                    title: Loc.stoppingApp(row.app.name),
                },
                async () => {
                    const result = await engine().stop({ appDir: row.app.dir });
                    if (!result.ok) {
                        void vscode.window.showErrorMessage(Loc.stopLocalFailed(result.message));
                    }
                },
            );
            catalog.refresh();
        }),

        vscode.commands.registerCommand(SqlAppsCommand.deploy, deploy),
        vscode.commands.registerCommand(SqlAppsCommand.stopOnline, (arg: unknown) =>
            setOnlineRunning(arg, false),
        ),
        vscode.commands.registerCommand(SqlAppsCommand.startOnline, (arg: unknown) =>
            setOnlineRunning(arg, true),
        ),
        vscode.commands.registerCommand(SqlAppsCommand.deployChanges, deploy),

        // Shows the app's local or online database in the tree, expanded. From the app page.
        vscode.commands.registerCommand(
            SqlAppsCommand.revealDatabase,
            async (appDir: string, kind: SqlAppDatabaseKind): Promise<boolean> => {
                const node = await treeProvider.findDatabase(appDir, kind);
                if (!node) {
                    return false;
                }
                await treeView.reveal(node, { select: true, focus: true, expand: true });
                return true;
            },
        ),

        // Delete App's popup on the app's page: the parts to delete, then their progress.
        vscode.commands.registerCommand(SqlAppsCommand.deleteApp, (arg: unknown) => {
            const dir = appDirOf(arg);
            if (dir) {
                showAppPage(dir).openDeleteDialog();
            }
        }),

        // The same popup, with only the app online checked.
        vscode.commands.registerCommand(SqlAppsCommand.deleteOnline, (arg: unknown) => {
            const target = cloudTarget(arg);
            if (target) {
                showAppPage(target.dir).openDeleteDialog(["online"]);
            }
        }),
    );
}
