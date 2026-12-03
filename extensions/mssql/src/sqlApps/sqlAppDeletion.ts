/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as fs from "fs";
import * as path from "path";
import * as vscode from "vscode";
import { hasFabricBackend, ONLINE_RECORD_FILES, type SqlAppConfig } from "sql-apps";

import { SqlApps as Loc } from "../constants/locConstants";
import type {
    SqlAppDeletePart,
    SqlAppDeletePartId,
    SqlAppDeleteStep,
    SqlAppDeleteStepId,
    SqlAppDeletion,
} from "../sharedInterfaces/sqlAppBuild";
import { hasLocalDatabase } from "./sqlAppDatabases";
import { hostLabel } from "./sqlAppsCatalog";
import { deletionsKey } from "./sqlAppsConstants";

/*
 * Delete App's popup on the app's page offers the parts to delete: the app online, the app on
 * this machine (its local database), and the project folder. The chosen parts go in this order:
 * online, the local run, the local database, the folder (to the Recycle Bin). A part that fails
 * does not stop the others: the popup shows each part's progress, and the parts left can be tried
 * again or dismissed. When the app online is left, its record (sqlapp.json, rayfin/.env) is
 * copied out of the folder before the folder goes, so Try again can still delete it.
 */

const ALL_PARTS: SqlAppDeletePartId[] = ["online", "local", "folder"];

/**
 * What the popup offers: the app online (or its development backend in Fabric) and the local
 * database, checked, and the folder, not checked. `folderLabel` is the folder, shortened.
 */
export function deletionParts(
    dir: string,
    config: SqlAppConfig,
    folderLabel: string,
    openInThisWindow: boolean,
): SqlAppDeletePart[] {
    const parts: SqlAppDeletePart[] = [];
    if (config.online) {
        const fabric = config.online.host === "fabric-rayfin";
        parts.push({
            id: "online",
            title: Loc.deletePartOnline(hostLabel(config.online.host)),
            detail: fabric ? Loc.deletePartOnlineFabricDetail : Loc.deletePartOnlineAzureDetail,
            checked: true,
        });
    } else if (hasFabricBackend(dir, config)) {
        parts.push({
            id: "online",
            title: Loc.deletePartFabricDev,
            detail: Loc.deletePartFabricDevDetail,
            checked: true,
        });
    }
    if (hasLocalDatabase(config)) {
        parts.push({
            id: "local",
            title: Loc.deletePartLocal,
            detail: Loc.deletePartLocalDetail,
            checked: true,
        });
    }
    parts.push({
        id: "folder",
        title: Loc.deletePartFolder,
        detail:
            process.platform === "win32"
                ? Loc.deletePartFolderToRecycleBin(folderLabel)
                : Loc.deletePartFolderToTrash(folderLabel),
        checked: false,
        disabledReason: openInThisWindow ? Loc.deletePartFolderOpenHere : undefined,
    });
    return parts;
}

/** How long a finished deletion stays on the Apps page, so the user sees it end. */
export const DELETED_SHOWN_MS = 5000;

/** What a deletion does outside this file; tests pass fakes. */
export interface SqlAppDeletionServices {
    /** Signs SQL Apps' Azure CLI in to the app's subscription if needed; false when not signed in. */
    azureReady(configDir: string, name: string): Promise<boolean>;
    deleteOnline(configDir: string): Promise<{ ok: boolean; message: string }>;
    stopLocal(dir: string): Promise<{ ok: boolean; message: string }>;
    /**
     * Forgets the app's database nodes in the tree; when the folder goes, also closes the
     * terminals open in it.
     */
    release(dir: string, folder: boolean): Promise<void>;
    dropDatabase(name: string): Promise<void>;
    /** Moves the folder to the Recycle Bin or Trash. */
    deleteFolder(dir: string): Promise<void>;
    removeFromList(dir: string): Promise<void>;
    /** Opens the app's page, which shows its deletion. */
    showDeletion(dir: string): void;
    /** Where online records are kept after their app folder is gone. */
    leftoversFolder: string;
}

interface DeletionRecord extends SqlAppDeletion {
    /** Holds the online record: the app folder, or a copy once the folder is gone. */
    configDir: string;
    databaseName?: string;
}

function keyOf(dir: string): string {
    const resolved = path.resolve(dir);
    return process.platform === "win32" ? resolved.toLowerCase() : resolved;
}

function messageOf(err: unknown): string {
    return err instanceof Error ? err.message : String(err);
}

/**
 * The steps that delete the chosen parts, in order. The local run stops first when the local
 * database or the folder goes. The folder holds the record of the other parts, so choosing it
 * chooses them too.
 */
export function deletionSteps(
    dir: string,
    config: SqlAppConfig,
    running: boolean,
    parts: SqlAppDeletePartId[] = ALL_PARTS,
): SqlAppDeleteStep[] {
    const chosen = new Set<SqlAppDeletePartId>(parts.includes("folder") ? ALL_PARTS : parts);
    const steps: SqlAppDeleteStep[] = [];
    const add = (id: SqlAppDeleteStepId, label: string) =>
        steps.push({ id, label, state: "waiting" });
    if (chosen.has("online") && config.online) {
        add(
            "online",
            config.online.host === "fabric-rayfin"
                ? Loc.deleteAppPartFabric
                : Loc.deleteAppPartAzure(config.online.resourceGroup ?? ""),
        );
    } else if (chosen.has("online") && hasFabricBackend(dir, config)) {
        add("online", Loc.deleteAppPartFabricDev);
    }
    const localDatabase = chosen.has("local") && hasLocalDatabase(config);
    if (running && (localDatabase || chosen.has("folder"))) {
        add("local", Loc.deleteAppPartLocalRun);
    }
    if (localDatabase) {
        add("database", Loc.deleteAppPartDatabase(config.databaseName));
    }
    if (chosen.has("folder")) {
        add("folder", Loc.deleteAppPartFolder(dir));
    }
    return steps;
}

export class SqlAppDeletions implements vscode.Disposable {
    private readonly _onDidChange = new vscode.EventEmitter<void>();
    public readonly onDidChange = this._onDidChange.event;
    private readonly _records = new Map<string, DeletionRecord>();
    private readonly _timers = new Set<NodeJS.Timeout>();

    constructor(
        private readonly _state: vscode.Memento,
        private readonly _services: SqlAppDeletionServices,
    ) {
        // A deletion that was running when VS Code closed: its unfinished parts failed.
        for (const saved of _state.get<DeletionRecord[]>(deletionsKey) ?? []) {
            const steps = saved.steps.map(
                (s): SqlAppDeleteStep =>
                    s.state === "running" || s.state === "waiting"
                        ? { ...s, state: "failed", error: Loc.deleteAppInterrupted }
                        : s,
            );
            if (steps.some((s) => s.state === "failed")) {
                this._records.set(keyOf(saved.dir), { ...saved, steps, running: false });
            }
        }
    }

    public list(): SqlAppDeletion[] {
        return [...this._records.values()].map(({ dir, name, steps, running }) => ({
            dir,
            name,
            running,
            steps: steps.map((s) => ({ ...s })),
        }));
    }

    public get(dir: string): SqlAppDeletion | undefined {
        return this.list().find((d) => keyOf(d.dir) === keyOf(dir));
    }

    /** Deletes the parts in `steps` (from {@link deletionSteps}). Returns true when all went. */
    public async start(
        dir: string,
        config: SqlAppConfig,
        steps: SqlAppDeleteStep[],
    ): Promise<boolean> {
        if (this._records.get(keyOf(dir))?.running) {
            return false;
        }
        const record: DeletionRecord = {
            dir,
            name: config.name,
            steps: steps.map((s) => ({ ...s, state: "waiting", error: undefined })),
            running: true,
            configDir: dir,
            databaseName: hasLocalDatabase(config) ? config.databaseName : undefined,
        };
        this._records.set(keyOf(dir), record);
        return this.run(record);
    }

    /** Tries the parts that failed again. Returns true when all went. */
    public async retry(dir: string): Promise<boolean> {
        const record = this._records.get(keyOf(dir));
        if (!record || record.running) {
            return false;
        }
        record.steps = record.steps.map((s) =>
            s.state === "failed" ? { ...s, state: "waiting", error: undefined } : s,
        );
        record.running = true;
        return this.run(record);
    }

    /** Forgets the parts left: the user deletes them another way. */
    public dismiss(dir: string): void {
        const record = this._records.get(keyOf(dir));
        if (!record || record.running) {
            return;
        }
        this._records.delete(keyOf(dir));
        this.removeCopy(record);
        this.changed();
    }

    /** Reminds the user of deletions with parts left from an earlier session. */
    public remindPartsLeft(): void {
        for (const record of this._records.values()) {
            this.warnPartsLeft(record);
        }
    }

    public dispose(): void {
        for (const timer of this._timers) {
            clearTimeout(timer);
        }
        this._timers.clear();
        this._onDidChange.dispose();
    }

    private async run(record: DeletionRecord): Promise<boolean> {
        this.changed();
        const folder = record.steps.some((s) => s.id === "folder" && s.state === "waiting");
        await this._services.release(record.dir, folder).catch(() => undefined);
        for (const step of record.steps) {
            if (step.state !== "waiting") {
                continue;
            }
            step.state = "running";
            this.changed();
            try {
                await this.runStep(record, step.id);
                step.state = "done";
            } catch (err) {
                step.state = "failed";
                step.error = messageOf(err);
            }
            this.changed();
        }
        record.running = false;
        const left = record.steps.filter((s) => s.state === "failed").length;
        if (left === 0) {
            this.removeCopy(record);
            // Shown as deleted for a moment, then the card goes.
            const timer = setTimeout(() => {
                this._timers.delete(timer);
                if (this._records.get(keyOf(record.dir)) === record) {
                    this._records.delete(keyOf(record.dir));
                    this.changed();
                }
            }, DELETED_SHOWN_MS);
            this._timers.add(timer);
            // The page shows it; once the folder is gone the page may be closed.
            if (record.steps.some((s) => s.id === "folder")) {
                void vscode.window.showInformationMessage(Loc.deletedApp(record.name));
            }
        } else {
            this.warnPartsLeft(record);
        }
        this.changed();
        return left === 0;
    }

    private warnPartsLeft(record: DeletionRecord): void {
        const left = record.steps.filter((s) => s.state === "failed").length;
        void vscode.window
            .showWarningMessage(Loc.deleteAppPartly(record.name, left), Loc.deleteAppShow)
            .then((choice) => choice && this._services.showDeletion(record.dir));
    }

    private async runStep(record: DeletionRecord, id: SqlAppDeleteStepId): Promise<void> {
        const services = this._services;
        switch (id) {
            case "online": {
                if (!(await services.azureReady(record.configDir, record.name))) {
                    throw new Error(Loc.deleteAppNotSignedIn);
                }
                const result = await services.deleteOnline(record.configDir);
                if (!result.ok) {
                    throw new Error(result.message);
                }
                this.removeCopy(record);
                return;
            }
            case "local": {
                // The run's record went with the folder; nothing is left to stop.
                if (!fs.existsSync(record.dir)) {
                    return;
                }
                const result = await services.stopLocal(record.dir);
                if (!result.ok) {
                    throw new Error(result.message);
                }
                return;
            }
            case "database":
                if (record.databaseName) {
                    await services.dropDatabase(record.databaseName);
                }
                return;
            case "folder": {
                const online = record.steps.find((s) => s.id === "online");
                if (online && online.state !== "done" && record.configDir === record.dir) {
                    record.configDir = this.keepOnlineRecord(record);
                }
                if (fs.existsSync(record.dir)) {
                    await services.deleteFolder(record.dir);
                }
                await services.removeFromList(record.dir);
                return;
            }
        }
    }

    /** Copies the files the online delete reads out of the app folder. Returns the copy. */
    private keepOnlineRecord(record: DeletionRecord): string {
        const safeName = record.name.replace(/[^\w.-]/g, "_");
        const copy = path.join(this._services.leftoversFolder, `${safeName}-${Date.now()}`);
        try {
            for (const file of ONLINE_RECORD_FILES) {
                const from = path.join(record.dir, file);
                if (fs.existsSync(from)) {
                    fs.mkdirSync(path.dirname(path.join(copy, file)), { recursive: true });
                    fs.copyFileSync(from, path.join(copy, file));
                }
            }
        } catch (err) {
            fs.rmSync(copy, { recursive: true, force: true });
            throw new Error(Loc.deleteAppFolderKept(messageOf(err)));
        }
        return copy;
    }

    private removeCopy(record: DeletionRecord): void {
        if (keyOf(record.configDir) !== keyOf(record.dir)) {
            fs.rmSync(record.configDir, { recursive: true, force: true });
            record.configDir = record.dir;
        }
    }

    /** Saves the deletions that are running or have parts left, and tells the pages. */
    private changed(): void {
        const kept = [...this._records.values()].filter(
            (r) => r.running || r.steps.some((s) => s.state !== "done"),
        );
        void this._state.update(deletionsKey, kept);
        this._onDidChange.fire();
    }
}
