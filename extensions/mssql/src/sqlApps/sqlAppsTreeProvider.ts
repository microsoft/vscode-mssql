/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as vscode from "vscode";
import type { SqlAppSummary } from "sql-apps/catalog";

import { SqlApps as Loc } from "../constants/locConstants";
import { appStatus, hostLabel, SqlAppsCatalog, stackLabel } from "./sqlAppsCatalog";
import { SqlAppsCommand } from "./sqlAppsConstants";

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
        // Flags the menus match on, e.g. "sqlApp running added".
        this.contextValue = [
            "sqlApp",
            app.local.running ? "running" : "",
            app.online?.url ? "online" : "",
            added ? "added" : "",
        ]
            .filter(Boolean)
            .join(" ");
    }
}

/** A detail row under an app (local run, online deployment, or folder). */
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

type SqlAppsTreeNode = SqlAppTreeItem | SqlAppDetailTreeItem;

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

function openUrlCommand(url: string): vscode.Command {
    return { title: url, command: SqlAppsCommand.openAppUrl, arguments: [url] };
}

export function appDetailItems(app: SqlAppSummary): SqlAppDetailTreeItem[] {
    const local =
        app.local.running && app.local.url
            ? new SqlAppDetailTreeItem(
                  Loc.localLabel,
                  Loc.localRunning(app.local.url),
                  new vscode.ThemeIcon("vm-running", new vscode.ThemeColor("testing.iconPassed")),
                  openUrlCommand(app.local.url),
              )
            : new SqlAppDetailTreeItem(
                  Loc.localLabel,
                  Loc.localNotRunning,
                  new vscode.ThemeIcon("vm-outline"),
              );

    const online = app.online
        ? new SqlAppDetailTreeItem(
              Loc.onlineLabel,
              Loc.onlineDeployed(hostLabel(app.online.host), app.online.url ?? ""),
              new vscode.ThemeIcon("globe"),
              app.online.url ? openUrlCommand(app.online.url) : undefined,
          )
        : new SqlAppDetailTreeItem(
              Loc.onlineLabel,
              Loc.onlineNotDeployed,
              new vscode.ThemeIcon("cloud"),
          );

    const folder = new SqlAppDetailTreeItem(
        Loc.folderLabel,
        app.dir,
        new vscode.ThemeIcon("folder"),
        {
            title: Loc.folderLabel,
            command: SqlAppsCommand.revealApp,
            arguments: [app.dir],
        },
    );

    return [local, online, folder];
}

export class SqlAppsTreeProvider implements vscode.TreeDataProvider<SqlAppsTreeNode> {
    private readonly _onDidChangeTreeData = new vscode.EventEmitter<void>();
    public readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

    constructor(private readonly _catalog: SqlAppsCatalog) {}

    public refresh(): void {
        this._onDidChangeTreeData.fire();
    }

    public getTreeItem(element: SqlAppsTreeNode): vscode.TreeItem {
        return element;
    }

    public getChildren(element?: SqlAppsTreeNode): SqlAppsTreeNode[] {
        if (!element) {
            // An empty list shows the view's welcome content.
            return this._catalog
                .listApps()
                .map((app) => new SqlAppTreeItem(app, this._catalog.isAddedApp(app.dir)));
        }
        return element instanceof SqlAppTreeItem ? appDetailItems(element.app) : [];
    }

    public dispose(): void {
        this._onDidChangeTreeData.dispose();
    }
}
