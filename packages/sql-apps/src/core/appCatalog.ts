/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Lists the SQL Apps in a folder (one app per subfolder with a sqlapp.json) and their local and
 * online state. Read-only and cheap: it reads files and checks process IDs, with no network calls,
 * so UIs can call it on every refresh. Exported as `sql-apps/catalog` so hosts such as the VS Code
 * extension can use it without loading the deploy engine.
 */

import * as fs from "node:fs";
import * as path from "node:path";
import type { SqlAppConfig } from "../types";

export interface SqlAppSummary {
    /** App name from sqlapp.json (falls back to the folder name). */
    name: string;
    /** Absolute app folder. */
    dir: string;
    /** Stack id, e.g. "react-vite" or "fabric-rayfin". */
    stack?: string;
    local: {
        /** True when this app's local UI or API process is alive. */
        running: boolean;
        url?: string;
    };
    online?: {
        /** Host id, e.g. "app-service-builder", "container-apps", "fabric-rayfin". */
        host: string;
        url?: string;
        lastDeployedAt?: string;
    };
    /** Set when sqlapp.json cannot be read; the other fields are then best effort. */
    error?: string;
}

interface LocalStateFile {
    uiPid?: number;
    dabPid?: number;
    uiPort?: number;
}

function isProcessAlive(pid?: number): boolean {
    if (!pid) {
        return false;
    }
    try {
        process.kill(pid, 0);
        return true;
    } catch (err) {
        // EPERM: the process exists but belongs to someone else.
        return (err as NodeJS.ErrnoException).code === "EPERM";
    }
}

function readJson<T>(file: string): T | undefined {
    if (!fs.existsSync(file)) {
        return undefined;
    }
    return JSON.parse(fs.readFileSync(file, "utf8")) as T;
}

/** Reads one app folder. Returns undefined when the folder has no sqlapp.json. */
export function readSqlAppSummary(appDir: string): SqlAppSummary | undefined {
    const dir = path.resolve(appDir);
    const configFile = path.join(dir, "sqlapp.json");
    if (!fs.existsSync(configFile)) {
        return undefined;
    }
    let config: SqlAppConfig;
    try {
        config = readJson<SqlAppConfig>(configFile) as SqlAppConfig;
    } catch (err) {
        return {
            name: path.basename(dir),
            dir,
            local: { running: false },
            error: err instanceof Error ? err.message : String(err),
        };
    }

    let localState: LocalStateFile = {};
    try {
        localState = readJson<LocalStateFile>(path.join(dir, ".sqlapps", "local-state.json")) ?? {};
    } catch {
        // A half-written state file means "not running" for listing purposes.
    }
    const running = isProcessAlive(localState.uiPid) || isProcessAlive(localState.dabPid);
    const uiPort = localState.uiPort ?? config.ports?.ui;

    return {
        name: config.name || path.basename(dir),
        dir,
        stack: config.stack,
        local: {
            running,
            ...(running && uiPort ? { url: `http://localhost:${uiPort}` } : {}),
        },
        ...(config.online?.host
            ? {
                  online: {
                      host: config.online.host,
                      url: config.online.url,
                      lastDeployedAt: config.online.lastDeployedAt,
                  },
              }
            : {}),
    };
}

/** Lists the apps directly under `rootDir`, sorted by name. A missing folder has no apps. */
export function listSqlApps(rootDir: string): SqlAppSummary[] {
    const root = path.resolve(rootDir);
    let entries: fs.Dirent[];
    try {
        entries = fs.readdirSync(root, { withFileTypes: true });
    } catch {
        return [];
    }
    return entries
        .filter((e) => e.isDirectory() && !e.name.startsWith("."))
        .map((e) => readSqlAppSummary(path.join(root, e.name)))
        .filter((s): s is SqlAppSummary => s !== undefined)
        .sort((a, b) => a.name.localeCompare(b.name));
}
