/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as vscode from "vscode";
import {
    canStopOnline,
    getChangesNotOnline,
    getOnlineRunState,
    OnlineRunState,
    LOCAL_SQL_CONTAINER_NAME,
    LocalSqlCredentials,
    readLocalSqlCredentials,
    readSqlAppConfig,
    SqlAppConfig,
} from "sql-apps";
import type { SqlAppSummary } from "sql-apps/catalog";

import { SqlApps as Loc } from "../constants/locConstants";
import { applyDatabaseHubContext } from "../databaseHub/databaseHubEligibility";
import { ConnectionProfile } from "../models/connectionProfile";
import {
    ConnectionNode,
    ICON_DATABASE_CONNECTED,
    ICON_DATABASE_DISCONNECTED,
} from "../objectExplorer/nodes/connectionNode";
import { TreeNodeInfo } from "../objectExplorer/nodes/treeNodeInfo";
import type { ObjectExplorerProvider } from "../objectExplorer/objectExplorerProvider";
import { ObjectExplorerUtils } from "../objectExplorer/objectExplorerUtils";
import { readBuildRecord } from "./sqlAppBuildRecord";
import {
    cloudDatabaseProfile,
    cloudDatabaseRef,
    localDatabaseProfile,
    SqlAppDatabaseKind,
} from "./sqlAppDatabases";
import { appStatus, hostLabel, SqlAppsCatalog, stackLabel } from "./sqlAppsCatalog";
import { SqlAppsCommand } from "./sqlAppsConstants";

/*
 * The Apps tree. Each app shows where it runs:
 *
 *   app
 *   ├─ Local           Start/Stop; its child is the app's database in the local SQL container
 *   ├─ Azure | Fabric  Deploy, Delete; marked when it is behind this machine; child: the online DB
 *   └─ Folder
 *
 * The databases are Object Explorer connection nodes, so everything under them (tables, views,
 * scripting, Select Top 1000, and so on) is Object Explorer's, with its menus.
 */

/** The part of Object Explorer the Apps tree uses to show a database's objects. */
export interface SqlAppsObjectExplorer {
    /** Object Explorer refreshes the nodes it loads with this event; the Apps tree follows it. */
    readonly onDidChangeTreeData: vscode.Event<unknown>;
    getChildren(node: TreeNodeInfo): Promise<vscode.TreeItem[] | undefined>;
    /** Makes a node that Object Explorer does not show known to it, so it can open a session. */
    track(node: ConnectionNode): void;
    disconnect(node: ConnectionNode): Promise<void>;
}

export function sqlAppsObjectExplorer(provider: ObjectExplorerProvider): SqlAppsObjectExplorer {
    return {
        onDidChangeTreeData: provider.onDidChangeTreeData,
        getChildren: (node) => provider.getChildren(node),
        track: (node) => {
            // Object Explorer rebuilds its list of connection nodes from the saved connections,
            // which these are not, so add the node again whenever it is gone.
            const service = provider.objectExplorerService;
            if (service.getConnectionNodeFromProfile(node.connectionProfile) !== node) {
                service.updateNode(node);
            }
        },
        disconnect: (node) => provider.disconnectNode(node),
    };
}

export interface SqlAppsTreeOptions {
    /** Without it the tree shows no databases (for example in tests). */
    objectExplorer?: SqlAppsObjectExplorer;
    /** For the Fabric icon. */
    extensionUri?: vscode.Uri;
    /** The local SQL container's credentials (default: ~/.sqlapps/local-sql.json). */
    localCredentials?: () => LocalSqlCredentials | undefined;
    /** The online database's profile. Resolving it can sign in, so it runs on expand only. */
    cloudProfile?: (appDir: string, config: SqlAppConfig) => Promise<ConnectionProfile | undefined>;
    /** Whether the online app runs (Container Apps). Default: ask Azure. */
    onlineRunState?: (appDir: string) => Promise<OnlineRunState>;
}

/** An app row; its children show where the app runs. */
export class SqlAppTreeItem extends vscode.TreeItem {
    constructor(
        public readonly app: SqlAppSummary,
        added: boolean,
    ) {
        super(app.name, vscode.TreeItemCollapsibleState.Collapsed);
        const status = appStatus(app);
        this.id = app.dir;
        this.description = status.label;
        this.iconPath =
            status.kind === "error"
                ? new vscode.ThemeIcon(
                      "warning",
                      new vscode.ThemeColor("problemsWarningIcon.foreground"),
                  )
                : new vscode.ThemeIcon("package");
        this.tooltip = appTooltip(app);
        if (!app.error) {
            this.command = {
                title: Loc.showAppPage,
                command: SqlAppsCommand.showAppPage,
                arguments: [app.dir],
            };
        }
        // Flags the menus match on, e.g. "sqlApp running added".
        this.contextValue = flags("sqlApp", {
            running: app.local.running,
            online: Boolean(app.online?.url),
            added,
        });
    }
}

/** The app on this machine. Its children are the running app and its local database. */
export class SqlAppLocalTreeItem extends vscode.TreeItem {
    constructor(public readonly app: SqlAppSummary) {
        super(Loc.localLabel, vscode.TreeItemCollapsibleState.Collapsed);
        const { running } = app.local;
        this.id = `${app.dir}#local`;
        this.description = running ? Loc.statusRunning : Loc.localNotRunning;
        this.iconPath = running
            ? new vscode.ThemeIcon("vm-running", new vscode.ThemeColor("testing.iconPassed"))
            : new vscode.ThemeIcon("vm-outline");
        this.contextValue = flags("sqlAppLocal", { running, stopped: !running });
    }
}

/** The app running on this machine: its address, Open, Start and Stop. */
export class SqlAppLocalAppTreeItem extends vscode.TreeItem {
    constructor(public readonly app: SqlAppSummary) {
        super(Loc.appNodeLabel, vscode.TreeItemCollapsibleState.None);
        const { running, url } = app.local;
        this.id = `${app.dir}#local-app`;
        this.description = running && url ? Loc.localRunning(url) : Loc.localNotRunning;
        this.iconPath = new vscode.ThemeIcon(
            "browser",
            running ? new vscode.ThemeColor("testing.iconPassed") : undefined,
        );
        if (running && url) {
            this.command = openUrlCommand(url);
        }
        this.contextValue = flags("sqlAppLocalApp", {
            running,
            stopped: !running,
            url: running && Boolean(url),
        });
    }
}

/** The app folder: open it in a new window, or show it in the file explorer. */
export class SqlAppFolderTreeItem extends vscode.TreeItem {
    constructor(public readonly app: SqlAppSummary) {
        super(Loc.folderLabel, vscode.TreeItemCollapsibleState.None);
        this.id = `${app.dir}#folder`;
        this.description = app.dir;
        this.tooltip = app.dir;
        this.iconPath = new vscode.ThemeIcon("folder");
        this.contextValue = "sqlAppFolder";
    }
}

/** What the tree knows about the app online, without signing in. */
export interface SqlAppCloudState {
    /** Deploy target: app-service-builder, container-apps, or fabric-rayfin. */
    host: string;
    /** Set once a deploy finished. */
    url?: string;
    /** Azure resource group, when the app has one. */
    resourceGroup?: string;
    /** Something exists online (even from a deploy that did not finish), so it can be deleted. */
    hasResources: boolean;
    /** Changes on this machine that are not online. */
    changesNotOnline: number;
    /**
     * Every changed file is counted (the deploy recorded its tree). Otherwise only schema
     * changes are, so no changes does not mean up to date.
     */
    changesKnown: boolean;
    /** The online database can be shown under the node. */
    hasDatabase: boolean;
    /** The online app can be stopped and started (Container Apps). */
    canStop: boolean;
}

/** The app online, on Azure or Fabric. Its child is the online database. */
export class SqlAppCloudTreeItem extends vscode.TreeItem {
    constructor(
        public readonly app: SqlAppSummary,
        public readonly cloud: SqlAppCloudState,
        extensionUri?: vscode.Uri,
    ) {
        const fabric = cloud.host === "fabric-rayfin";
        super(
            fabric ? Loc.cloudFabric : Loc.cloudAzure,
            cloud.hasDatabase || cloud.hasResources
                ? vscode.TreeItemCollapsibleState.Collapsed
                : vscode.TreeItemCollapsibleState.None,
        );
        const live = cloud.url !== undefined;
        const behind = live && cloud.changesNotOnline > 0;
        this.id = `${app.dir}#cloud`;
        this.description = !live
            ? cloud.hasResources
                ? Loc.cloudDeployUnfinished
                : Loc.onlineNotDeployed
            : behind
              ? Loc.cloudChangesNotOnline(cloud.changesNotOnline)
              : cloud.changesKnown
                ? Loc.cloudUpToDate
                : Loc.cloudLive;
        this.iconPath =
            fabric && extensionUri
                ? {
                      light: vscode.Uri.joinPath(extensionUri, "media", "fabric_light.svg"),
                      dark: vscode.Uri.joinPath(extensionUri, "media", "fabric_dark.svg"),
                  }
                : new vscode.ThemeIcon(fabric ? "cloud" : "azure");
        if (behind) {
            // Colors the label and adds a count badge (SqlAppsBehindDecorations).
            this.resourceUri = sqlAppBehindUri(app.dir, cloud.changesNotOnline);
        }
        this.tooltip = cloudTooltip(app, cloud);
        this.contextValue = flags("sqlAppCloud", {
            live,
            notDeployed: !live,
            behind,
            deletable: cloud.hasResources,
            url: live,
        });
    }
}

/** The app online: its state, Open, Stop and Start (Container Apps), and Delete. */
export class SqlAppCloudAppTreeItem extends vscode.TreeItem {
    constructor(
        public readonly app: SqlAppSummary,
        public readonly cloud: SqlAppCloudState,
        runState: OnlineRunState = "unknown",
    ) {
        super(Loc.appNodeLabel, vscode.TreeItemCollapsibleState.None);
        const live = cloud.url !== undefined;
        this.id = `${app.dir}#cloud-app`;
        this.description = !live
            ? cloud.hasResources
                ? Loc.cloudDeployUnfinished
                : Loc.onlineNotDeployed
            : runState === "stopped"
              ? Loc.onlineStopped
              : runState === "changing"
                ? Loc.onlineChanging
                : cloud.url;
        this.iconPath = new vscode.ThemeIcon(
            "browser",
            live && runState !== "stopped"
                ? new vscode.ThemeColor("testing.iconPassed")
                : undefined,
        );
        if (live && cloud.url) {
            this.command = openUrlCommand(cloud.url);
        }
        this.contextValue = flags("sqlAppCloudApp", {
            live,
            url: live,
            stoppable: cloud.canStop && runState === "running",
            startable: cloud.canStop && runState === "stopped",
            deletable: cloud.hasResources,
        });
    }
}

function openUrlCommand(url: string): vscode.Command {
    return { title: url, command: SqlAppsCommand.openAppUrl, arguments: [url] };
}

/** A detail row: why a database cannot be shown. */
export class SqlAppDetailTreeItem extends vscode.TreeItem {
    constructor(
        label: string,
        description: string,
        icon: vscode.ThemeIcon,
        command?: vscode.Command,
    ) {
        super(label, vscode.TreeItemCollapsibleState.None);
        this.description = description;
        this.iconPath = icon;
        this.command = command;
        this.contextValue = "sqlAppDetail";
    }
}

/** "sqlAppCloud live behind" from a base and flags. */
function flags(base: string, values: Record<string, boolean>): string {
    return [
        base,
        ...Object.entries(values)
            .filter(([, on]) => on)
            .map(([name]) => name),
    ].join(" ");
}

function appTooltip(app: SqlAppSummary): vscode.MarkdownString {
    const lines = [`**${app.name}**`];
    if (app.error) {
        lines.push(Loc.tooltipError(app.error));
    } else {
        lines.push(Loc.tooltipStack(stackLabel(app.stack)));
        if (app.online?.lastDeployedAt) {
            lines.push(
                Loc.tooltipLastDeployed(new Date(app.online.lastDeployedAt).toLocaleString()),
            );
        }
    }
    lines.push(Loc.tooltipFolder(app.dir));
    const tooltip = new vscode.MarkdownString(lines.join("\n\n"));
    tooltip.supportHtml = false;
    return tooltip;
}

function cloudTooltip(app: SqlAppSummary, cloud: SqlAppCloudState): vscode.MarkdownString {
    const lines = [`**${hostLabel(cloud.host)}**`];
    if (cloud.url) {
        lines.push(cloud.url);
    }
    if (app.online?.lastDeployedAt) {
        lines.push(Loc.tooltipLastDeployed(new Date(app.online.lastDeployedAt).toLocaleString()));
    }
    if (cloud.url && cloud.changesNotOnline > 0) {
        lines.push(Loc.cloudChangesNotOnlineTooltip(cloud.changesNotOnline));
    }
    const tooltip = new vscode.MarkdownString(lines.join("\n\n"));
    tooltip.supportHtml = false;
    return tooltip;
}

/** Where the app goes online; undefined for apps that stay on this machine. */
export function cloudHostOf(config: SqlAppConfig, plannedTarget?: string): string | undefined {
    const host = config.online?.host ?? config.host ?? plannedTarget;
    if (host === "local") {
        return undefined;
    }
    return host ?? (config.stack === "fabric-rayfin" ? "fabric-rayfin" : "app-service-builder");
}

const RUN_STATE_TTL_MS = 30_000;

async function defaultRunState(appDir: string): Promise<OnlineRunState> {
    return getOnlineRunState(readSqlAppConfig(appDir));
}

export const sqlAppBehindScheme = "sqlapps-behind";

function sqlAppBehindUri(appDir: string, changes: number): vscode.Uri {
    return vscode.Uri.from({
        scheme: sqlAppBehindScheme,
        path: `/${encodeURIComponent(appDir)}`,
        query: String(changes),
    });
}

/** Marks the Azure or Fabric node of an app that is behind this machine. */
export class SqlAppsBehindDecorations implements vscode.FileDecorationProvider {
    public provideFileDecoration(uri: vscode.Uri): vscode.FileDecoration | undefined {
        if (uri.scheme !== sqlAppBehindScheme) {
            return undefined;
        }
        const changes = Number(uri.query);
        return {
            badge: changes > 9 ? "9+" : String(changes),
            tooltip: Loc.cloudChangesNotOnline(changes),
            color: new vscode.ThemeColor("list.warningForeground"),
        };
    }
}

interface DatabaseEntry {
    node: ConnectionNode;
    appDir: string;
    kind: SqlAppDatabaseKind;
    /** Server and database: a new node is made when they change. */
    target: string;
    /** Disconnecting clears a password that is not saved; it is set again before connecting. */
    password?: string;
}

export class SqlAppsTreeProvider implements vscode.TreeDataProvider<vscode.TreeItem> {
    private readonly _onDidChangeTreeData = new vscode.EventEmitter<
        vscode.TreeItem | undefined | void
    >();
    public readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

    /** One node per database, kept so its Object Explorer session survives refreshes. */
    private readonly _databases = new Map<string, DatabaseEntry>();
    /** Online database profiles by app folder; resolving one can sign in, so it is kept. */
    private readonly _cloudProfiles = new Map<
        string,
        { key: string; profile: Promise<ConnectionProfile | undefined> }
    >();
    private readonly _subscriptions: vscode.Disposable[] = [];
    private readonly _runStates = new Map<string, { state: OnlineRunState; at: number }>();
    /** Rows by id: a refresh updates them in place, so they keep their identity (for reveal). */
    private readonly _rows = new Map<string, vscode.TreeItem>();
    private readonly _parents = new WeakMap<vscode.TreeItem, vscode.TreeItem>();

    constructor(
        private readonly _catalog: SqlAppsCatalog,
        private readonly _options: SqlAppsTreeOptions = {},
    ) {
        const objectExplorer = _options.objectExplorer;
        if (objectExplorer) {
            this._subscriptions.push(
                objectExplorer.onDidChangeTreeData((node) => {
                    // Refreshing the whole Object Explorer says nothing about this tree, and nodes
                    // this tree does not show are ignored by VS Code.
                    if (node instanceof vscode.TreeItem) {
                        this._onDidChangeTreeData.fire(node);
                    }
                }),
            );
        }
    }

    public refresh(): void {
        this._onDidChangeTreeData.fire();
    }

    /** Refresh from the view's button: also looks up the online databases again. */
    public reload(): void {
        this._cloudProfiles.clear();
        this._runStates.clear();
        this.refresh();
    }

    public getTreeItem(element: vscode.TreeItem): vscode.TreeItem {
        if (element instanceof TreeNodeInfo) {
            applyDatabaseHubContext(element);
            // The app's databases show as databases, also the one in the local container.
            if (element instanceof ConnectionNode && this.isAppDatabase(element)) {
                element.iconPath = ObjectExplorerUtils.iconPath(
                    element.sessionId ? ICON_DATABASE_CONNECTED : ICON_DATABASE_DISCONNECTED,
                );
            }
        }
        return element;
    }

    private isAppDatabase(node: ConnectionNode): boolean {
        return [...this._databases.values()].some((e) => e.node === node);
    }

    public async getChildren(element?: vscode.TreeItem): Promise<vscode.TreeItem[]> {
        if (!element) {
            // An empty list shows the view's welcome content.
            return this._catalog
                .listApps()
                .map((app) =>
                    this.reuse(new SqlAppTreeItem(app, this._catalog.isAddedApp(app.dir))),
                );
        }
        if (element instanceof SqlAppTreeItem) {
            return this.withParent(element, this.appChildren(element.app));
        }
        if (element instanceof SqlAppLocalTreeItem) {
            return this.withParent(element, this.localChildren(element.app));
        }
        if (element instanceof SqlAppCloudTreeItem) {
            return this.withParent(element, await this.cloudChildren(element));
        }
        if (element instanceof TreeNodeInfo && this._options.objectExplorer) {
            return this.objectChildren(element, this._options.objectExplorer);
        }
        return [];
    }

    public getParent(element: vscode.TreeItem): vscode.TreeItem | undefined {
        if (element instanceof TreeNodeInfo && !this._parents.has(element)) {
            // Object Explorer's own nodes know their parent.
            return element.parentNode;
        }
        return this._parents.get(element);
    }

    /**
     * The app's local or online database row, loading the rows above it on the way, so the view
     * can reveal it. Undefined when the app has no such database (yet).
     */
    public async findDatabase(
        appDir: string,
        kind: SqlAppDatabaseKind,
    ): Promise<ConnectionNode | undefined> {
        const key = (dir: string) => (process.platform === "win32" ? dir.toLowerCase() : dir);
        const app = (await this.getChildren()).find(
            (a) => a instanceof SqlAppTreeItem && key(a.app.dir) === key(appDir),
        );
        if (!app) {
            return undefined;
        }
        const parent = (await this.getChildren(app)).find((row) =>
            kind === "local"
                ? row instanceof SqlAppLocalTreeItem
                : row instanceof SqlAppCloudTreeItem,
        );
        if (!parent) {
            return undefined;
        }
        return (await this.getChildren(parent)).find(
            (row): row is ConnectionNode => row instanceof ConnectionNode,
        );
    }

    /** Keeps one object per row id, updated with the new values. */
    private reuse<T extends vscode.TreeItem>(fresh: T): T {
        const cached = fresh.id ? this._rows.get(fresh.id) : undefined;
        if (!cached || cached.constructor !== fresh.constructor) {
            if (fresh.id) {
                this._rows.set(fresh.id, fresh);
            }
            return fresh;
        }
        for (const key of Object.keys(cached)) {
            if (!Object.prototype.hasOwnProperty.call(fresh, key)) {
                delete (cached as unknown as Record<string, unknown>)[key];
            }
        }
        Object.assign(cached, fresh);
        return cached as T;
    }

    private withParent(parent: vscode.TreeItem, rows: vscode.TreeItem[]): vscode.TreeItem[] {
        const kept = rows.map((row) => (row instanceof TreeNodeInfo ? row : this.reuse(row)));
        for (const row of kept) {
            this._parents.set(row, parent);
        }
        return kept;
    }

    /** Closes the online database's session, e.g. before the app is deleted online. */
    public async forgetCloudDatabase(appDir: string): Promise<void> {
        return this.forgetDatabases(appDir, "cloud");
    }

    /** Closes the sessions of an app's databases (both by default) and forgets them. */
    public async forgetDatabases(appDir: string, kind?: SqlAppDatabaseKind): Promise<void> {
        if (kind !== "local") {
            this._cloudProfiles.delete(appDir);
        }
        for (const [id, entry] of this._databases) {
            if ((!kind || entry.kind === kind) && entry.appDir === appDir) {
                this._databases.delete(id);
                if (entry.node.sessionId) {
                    await this._options.objectExplorer?.disconnect(entry.node);
                }
            }
        }
    }

    private appChildren(app: SqlAppSummary): vscode.TreeItem[] {
        const folder = new SqlAppFolderTreeItem(app);
        const config = readConfig(app);
        if (!config) {
            return [folder];
        }
        const showDatabases = this._options.objectExplorer !== undefined;
        const items: vscode.TreeItem[] = [folder, new SqlAppLocalTreeItem(app)];
        const host = cloudHostOf(config, readBuildRecord(app.dir)?.deployTarget);
        if (host) {
            const online = config.online;
            const live = Boolean(online?.url);
            items.push(
                new SqlAppCloudTreeItem(
                    app,
                    {
                        host,
                        url: online?.url,
                        resourceGroup: online?.resourceGroup,
                        hasResources: Boolean(
                            online?.url || online?.resourceGroup || online?.fabricItemId,
                        ),
                        changesNotOnline: live
                            ? getChangesNotOnline(app.dir, config).totalCount
                            : 0,
                        changesKnown: Boolean(online?.lastDeployedTree),
                        hasDatabase:
                            showDatabases &&
                            live &&
                            cloudDatabaseRef(app.dir, config) !== undefined,
                        canStop: canStopOnline(config),
                    },
                    this._options.extensionUri,
                ),
            );
        }
        return items;
    }

    private localChildren(app: SqlAppSummary): vscode.TreeItem[] {
        const items: vscode.TreeItem[] = [new SqlAppLocalAppTreeItem(app)];
        const config = readConfig(app);
        const profile =
            config &&
            this._options.objectExplorer &&
            localDatabaseProfile(app.dir, config, this.localCredentials());
        if (config && profile) {
            items.push(
                this.databaseNode(
                    app.dir,
                    "local",
                    profile,
                    config.databaseName,
                    LOCAL_SQL_CONTAINER_NAME,
                ),
            );
        }
        return items;
    }

    private async cloudChildren(element: SqlAppCloudTreeItem): Promise<vscode.TreeItem[]> {
        const { app, cloud } = element;
        const items: vscode.TreeItem[] = [];
        if (cloud.hasDatabase) {
            items.push(...(await this.cloudDatabase(app)));
        }
        if (cloud.hasResources) {
            items.push(new SqlAppCloudAppTreeItem(app, cloud, await this.runState(app.dir, cloud)));
        }
        return items;
    }

    /** Container Apps only; a short cache keeps tree refreshes from calling Azure each time. */
    private async runState(appDir: string, cloud: SqlAppCloudState): Promise<OnlineRunState> {
        if (!cloud.canStop || !cloud.url) {
            return "unknown";
        }
        const cached = this._runStates.get(appDir);
        if (cached && Date.now() - cached.at < RUN_STATE_TTL_MS) {
            return cached.state;
        }
        const lookup = this._options.onlineRunState ?? defaultRunState;
        const state = await lookup(appDir).catch((): OnlineRunState => "unknown");
        this._runStates.set(appDir, { state, at: Date.now() });
        return state;
    }

    /** Forgets the online app's state, e.g. after Stop or Start. */
    public forgetRunState(appDir: string): void {
        this._runStates.delete(appDir);
    }

    private async cloudDatabase(app: SqlAppSummary): Promise<vscode.TreeItem[]> {
        const config = readConfig(app);
        const ref = config && cloudDatabaseRef(app.dir, config);
        if (!config || !ref || !this._options.objectExplorer) {
            return [];
        }
        let cached = this._cloudProfiles.get(app.dir);
        if (!cached || cached.key !== ref.key) {
            // A failed lookup is kept too, so a refresh does not ask to sign in again; the
            // view's Refresh button looks it up again.
            const resolve = this._options.cloudProfile ?? cloudDatabaseProfile;
            cached = { key: ref.key, profile: resolve(app.dir, config) };
            this._cloudProfiles.set(app.dir, cached);
        }
        try {
            const profile = await cached.profile;
            if (!profile) {
                return [];
            }
            const fabric = ref.kind === "fabric";
            return [
                this.databaseNode(
                    app.dir,
                    "cloud",
                    profile,
                    fabric ? config.name : profile.database,
                    fabric ? Loc.fabricSqlDatabase : profile.server.split(".")[0],
                ),
            ];
        } catch (err) {
            return [
                new SqlAppDetailTreeItem(
                    Loc.cloudDatabaseUnavailable,
                    err instanceof Error ? err.message : String(err),
                    new vscode.ThemeIcon(
                        "warning",
                        new vscode.ThemeColor("problemsWarningIcon.foreground"),
                    ),
                ),
            ];
        }
    }

    private databaseNode(
        appDir: string,
        kind: SqlAppDatabaseKind,
        profile: ConnectionProfile,
        label: string,
        description: string,
    ): ConnectionNode {
        const target = `${profile.server}|${profile.database}`;
        let entry = this._databases.get(profile.id);
        if (!entry || entry.target !== target) {
            if (entry?.node.sessionId) {
                void this._options.objectExplorer?.disconnect(entry.node);
            }
            entry = { node: new ConnectionNode(profile), appDir, kind, target };
            this._databases.set(profile.id, entry);
        }
        entry.password = profile.password || undefined;
        entry.node.label = label;
        entry.node.description = description;
        return entry.node;
    }

    private async objectChildren(
        node: TreeNodeInfo,
        objectExplorer: SqlAppsObjectExplorer,
    ): Promise<vscode.TreeItem[]> {
        const entry = [...this._databases.values()].find((e) => e.node === node);
        if (entry) {
            if (!entry.node.sessionId && entry.kind === "local") {
                entry.node.connectionProfile.password =
                    this.localCredentials()?.saPassword ?? entry.password ?? "";
            }
            objectExplorer.track(entry.node);
        }
        return (await objectExplorer.getChildren(node)) ?? [];
    }

    private localCredentials(): LocalSqlCredentials | undefined {
        return (this._options.localCredentials ?? readLocalSqlCredentials)();
    }

    public dispose(): void {
        this._subscriptions.forEach((s) => s.dispose());
        this._onDidChangeTreeData.dispose();
    }
}

function readConfig(app: SqlAppSummary): SqlAppConfig | undefined {
    if (app.error) {
        return undefined;
    }
    try {
        return readSqlAppConfig(app.dir);
    } catch {
        return undefined;
    }
}
