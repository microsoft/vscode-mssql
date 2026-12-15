/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// The "SQL app" section in the MSSQL side bar (spec V11) and the status bar item.

import * as vscode from "vscode";
import type { Catalog } from "../sharedInterfaces/sqlApp/sqlAppCore";
import type { ServiceStatus } from "../sharedInterfaces/sqlApp/sqlApp";
import type { SqlAppProject } from "./sqlAppProject";
import { nextPrompts } from "./sqlAppModel";
import { cmdOpenSqlAppProject } from "./sqlAppCommands";
import { SqlApp as Loc } from "../constants/locConstants";

export const sqlAppViewId = "mssql.sqlApp";

export function statusText(status: ServiceStatus): string {
    switch (status) {
        case "running":
            return Loc.statusRunning;
        case "starting":
            return Loc.statusStarting;
        case "stopped":
            return Loc.statusStopped;
        case "notBuilt":
            return Loc.statusNotBuilt;
        case "error":
            return Loc.statusError;
        default:
            return Loc.statusChecking;
    }
}

/** A warning icon when the database or app is stopped (or failed). */
export function needsAttention(project: Pick<SqlAppProject, "database" | "app">): boolean {
    return (
        project.database.status === "stopped" ||
        project.database.status === "error" ||
        project.app.status === "stopped"
    );
}

type Node =
    | { kind: "title" }
    | { kind: "database" }
    | { kind: "app" }
    | { kind: "nextHeader" }
    | { kind: "prompt"; id: string; title: string }
    | { kind: "openProject" };

export class SqlAppTreeProvider implements vscode.TreeDataProvider<Node>, vscode.Disposable {
    private readonly _onDidChange = new vscode.EventEmitter<Node | undefined>();
    public readonly onDidChangeTreeData = this._onDidChange.event;
    private _project: SqlAppProject | undefined;

    constructor(private readonly _catalog: () => Catalog) {}

    public setProject(project: SqlAppProject | undefined): void {
        this._project = project;
        this.refresh();
    }

    public refresh(): void {
        this._onDidChange.fire(undefined);
    }

    public getChildren(node?: Node): Node[] {
        const project = this._project;
        if (!project) {
            return [];
        }
        if (!node) {
            return [{ kind: "title" }];
        }
        if (node.kind === "title") {
            if (project.board) return [{ kind: "openProject" }];
            return [
                { kind: "database" },
                { kind: "app" },
                { kind: "nextHeader" },
                { kind: "openProject" },
            ];
        }
        if (node.kind === "nextHeader") {
            return nextPrompts(this._catalog(), project.record, 3).map((p) => ({
                kind: "prompt" as const,
                id: p.id,
                title: p.title,
            }));
        }
        return [];
    }

    public getTreeItem(node: Node): vscode.TreeItem {
        const project = this._project;
        const open: vscode.Command = {
            command: cmdOpenSqlAppProject,
            title: Loc.openProjectPage,
        };
        switch (node.kind) {
            case "title": {
                const item = new vscode.TreeItem(
                    project?.title ?? "",
                    vscode.TreeItemCollapsibleState.Expanded,
                );
                item.iconPath = new vscode.ThemeIcon("database");
                item.tooltip = project?.folder;
                return item;
            }
            case "database": {
                const item = new vscode.TreeItem(Loc.treeDatabase);
                item.description = project ? statusText(project.database.status) : "";
                item.tooltip = [project?.database.address, project?.database.databaseName]
                    .filter(Boolean)
                    .join(" · ");
                item.iconPath = new vscode.ThemeIcon(
                    project?.database.status === "running" ? "pass" : "circle-large-outline",
                );
                item.command = open;
                return item;
            }
            case "app": {
                const item = new vscode.TreeItem(Loc.treeApp);
                item.description = project ? statusText(project.app.status) : "";
                item.tooltip = project?.app.url;
                item.iconPath = new vscode.ThemeIcon(
                    project?.app.status === "running" ? "pass" : "circle-large-outline",
                );
                item.command = open;
                return item;
            }
            case "nextHeader": {
                const item = new vscode.TreeItem(
                    Loc.treeNextPrompts,
                    vscode.TreeItemCollapsibleState.Expanded,
                );
                item.iconPath = new vscode.ThemeIcon("sparkle");
                return item;
            }
            case "prompt": {
                const item = new vscode.TreeItem(node.title);
                item.command = {
                    command: cmdOpenSqlAppProject,
                    title: Loc.openProjectPage,
                    arguments: [{ focusPromptId: node.id, source: "sideBar" }],
                };
                return item;
            }
            case "openProject": {
                const item = new vscode.TreeItem(Loc.openProjectPage);
                item.iconPath = new vscode.ThemeIcon("link-external");
                item.command = { ...open, arguments: [{ source: "sideBar" }] };
                return item;
            }
        }
    }

    public dispose(): void {
        this._onDidChange.dispose();
    }
}

export class SqlAppStatusBar implements vscode.Disposable {
    private readonly _item = vscode.window.createStatusBarItem(
        "mssql.sqlApp.status",
        vscode.StatusBarAlignment.Left,
        50,
    );

    constructor() {
        this._item.name = Loc.sideBarSection;
        this._item.command = {
            command: cmdOpenSqlAppProject,
            title: Loc.openProjectPage,
            arguments: [{ source: "statusBar" }],
        };
    }

    public update(project: SqlAppProject | undefined): void {
        if (!project) {
            this._item.hide();
            return;
        }
        const icon = needsAttention(project) ? "$(warning)" : "$(database)";
        this._item.text = `${icon} ${Loc.statusBarText(project.title)}`;
        this._item.tooltip = project.board
            ? Loc.boardTitle
            : Loc.statusBarTooltip(
                  statusText(project.database.status),
                  statusText(project.app.status),
              );
        this._item.show();
    }

    public dispose(): void {
        this._item.dispose();
    }
}
