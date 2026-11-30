/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as os from "os";
import * as path from "path";
import * as vscode from "vscode";
import { listSqlApps, readSqlAppSummary, SqlAppSummary } from "sql-apps/catalog";

import { SqlApps as Loc } from "../constants/locConstants";
import { SqlAppCard, SqlAppStatusKind } from "../sharedInterfaces/sqlAppsHome";
import {
    addedSqlAppsStateKey,
    defaultSqlAppsFolderName,
    sqlAppsDefaultLocationSetting,
} from "./sqlAppsConstants";

/** File changes arrive in bursts (an app writes several files), so refreshes are batched. */
const REFRESH_DEBOUNCE_MS = 300;

export function stackLabel(stack: string | undefined): string {
    switch (stack) {
        case "react-vite":
            return Loc.stackReactDab;
        case "fabric-rayfin":
            return Loc.stackRayfin;
        default:
            return stack ?? "";
    }
}

export function hostLabel(host: string): string {
    switch (host) {
        case "app-service-builder":
            return Loc.hostAppServiceBuilder;
        case "container-apps":
            return Loc.hostContainerApps;
        case "fabric-rayfin":
            return Loc.hostFabric;
        default:
            return host;
    }
}

/** Online wins over running: a deployed app is shown by where it is deployed. */
export function appStatus(app: SqlAppSummary): { kind: SqlAppStatusKind; label: string } {
    if (app.error) {
        return { kind: "error", label: Loc.statusError };
    }
    if (app.online) {
        return { kind: "online", label: hostLabel(app.online.host) };
    }
    if (app.local.running) {
        return { kind: "running", label: Loc.statusRunning };
    }
    return { kind: "local", label: Loc.statusLocal };
}

export function toAppCard(app: SqlAppSummary): SqlAppCard {
    const status = appStatus(app);
    return {
        dir: app.dir,
        name: app.name,
        stackLabel: stackLabel(app.stack),
        statusKind: status.kind,
        statusLabel: status.label,
    };
}

function samePath(a: string, b: string): boolean {
    const norm = (p: string) => {
        const resolved = path.resolve(p);
        return process.platform === "win32" ? resolved.toLowerCase() : resolved;
    };
    return norm(a) === norm(b);
}

/**
 * The apps the extension shows: every app in the apps folder, plus app folders the user added
 * from elsewhere. Fires {@link onDidChange} when apps are created, changed, started, or stopped.
 */
export class SqlAppsCatalog implements vscode.Disposable {
    private readonly _onDidChange = new vscode.EventEmitter<void>();
    public readonly onDidChange = this._onDidChange.event;
    private readonly _disposables: vscode.Disposable[] = [this._onDidChange];
    private _watcher: vscode.FileSystemWatcher | undefined;
    private _refreshTimer: NodeJS.Timeout | undefined;

    constructor(private readonly _context: vscode.ExtensionContext) {
        this.watchAppsFolder();
        this._disposables.push(
            vscode.workspace.onDidChangeConfiguration((e) => {
                if (e.affectsConfiguration(sqlAppsDefaultLocationSetting)) {
                    this.watchAppsFolder();
                    this._onDidChange.fire();
                }
            }),
        );
    }

    /** The folder new apps go to: the setting, else ~/SqlApps. */
    public get appsFolder(): string {
        const configured = vscode.workspace
            .getConfiguration()
            .get<string>(sqlAppsDefaultLocationSetting, "")
            .trim();
        if (!configured) {
            return path.join(os.homedir(), defaultSqlAppsFolderName);
        }
        const expanded = configured.startsWith("~")
            ? path.join(os.homedir(), configured.slice(1))
            : configured;
        return path.resolve(expanded);
    }

    public listApps(): SqlAppSummary[] {
        const inFolder = listSqlApps(this.appsFolder);
        const added = this.addedAppDirs()
            .filter((dir) => !inFolder.some((a) => samePath(a.dir, dir)))
            .map((dir) => readSqlAppSummary(dir))
            .filter((a): a is SqlAppSummary => a !== undefined);
        return [...inFolder, ...added].sort((a, b) => a.name.localeCompare(b.name));
    }

    /** True for apps added from outside the apps folder (they can be removed from the list). */
    public isAddedApp(dir: string): boolean {
        return this.addedAppDirs().some((d) => samePath(d, dir));
    }

    /** Adds an app folder from outside the apps folder. Returns the app, or undefined if not an app. */
    public async addApp(dir: string): Promise<{ app?: SqlAppSummary; alreadyListed: boolean }> {
        const app = readSqlAppSummary(dir);
        if (!app) {
            return { alreadyListed: false };
        }
        if (this.listApps().some((a) => samePath(a.dir, app.dir))) {
            return { app, alreadyListed: true };
        }
        await this._context.globalState.update(addedSqlAppsStateKey, [
            ...this.addedAppDirs(),
            app.dir,
        ]);
        this._onDidChange.fire();
        return { app, alreadyListed: false };
    }

    /** Removes an added app from the list. Its folder is left untouched. */
    public async removeApp(dir: string): Promise<void> {
        await this._context.globalState.update(
            addedSqlAppsStateKey,
            this.addedAppDirs().filter((d) => !samePath(d, dir)),
        );
        this._onDidChange.fire();
    }

    public refresh(): void {
        this._onDidChange.fire();
    }

    public dispose(): void {
        if (this._refreshTimer) {
            clearTimeout(this._refreshTimer);
        }
        this._watcher?.dispose();
        vscode.Disposable.from(...this._disposables).dispose();
    }

    private addedAppDirs(): string[] {
        return this._context.globalState.get<string[]>(addedSqlAppsStateKey, []);
    }

    /** Watches app folders appearing or disappearing, sqlapp.json, and local run state. */
    private watchAppsFolder(): void {
        this._watcher?.dispose();
        this._watcher = vscode.workspace.createFileSystemWatcher(
            new vscode.RelativePattern(
                vscode.Uri.file(this.appsFolder),
                "{*,*/sqlapp.json,*/.sqlapps/local-state.json}",
            ),
        );
        const schedule = () => this.scheduleRefresh();
        this._watcher.onDidCreate(schedule);
        this._watcher.onDidChange(schedule);
        this._watcher.onDidDelete(schedule);
    }

    private scheduleRefresh(): void {
        if (this._refreshTimer) {
            clearTimeout(this._refreshTimer);
        }
        this._refreshTimer = setTimeout(() => {
            this._refreshTimer = undefined;
            this._onDidChange.fire();
        }, REFRESH_DEBOUNCE_MS);
    }
}
