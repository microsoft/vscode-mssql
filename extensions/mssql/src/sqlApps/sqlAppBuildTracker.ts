/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as fs from "fs";
import * as path from "path";
import type { RunLogEntry, SchemaSnapshot } from "sql-apps";

import {
    SqlAppActivity,
    SqlAppBuildProblem,
    SqlAppLiveLine,
    SqlAppTable,
} from "../sharedInterfaces/sqlAppBuild";

/*
 * The build page follows what sql-apps records, not the agent's chat. Every sqlapps tool call
 * (over MCP or the CLI, in any process) appends to a run log in <app>/.sqlapps/runs; the tracker
 * reads those entries in order and turns them into the page's live line, problem, activity list,
 * and schema.
 */

/** Localized text the tracker shows; passed in so this file has no VS Code dependency. */
export interface SqlAppBuildTrackerLabels {
    addedTables: (names: string) => string;
    updatedSchema: string;
    schemaChangeFailed: (message: string) => string;
    appStarted: string;
    appDidNotStart: (message: string) => string;
    appStopped: string;
}

/** What the controller must do after an entry. */
export type SqlAppBuildTrackerEvent =
    /** The agent ran the app and it is healthy: time to check it. */
    | "appRunning"
    /** The agent reported that it is done. */
    | "agentDone";

export interface SqlAppAgentReport {
    screens: string[];
    rules: string[];
}

export class SqlAppBuildTracker {
    public live: SqlAppLiveLine | undefined;
    public problem: SqlAppBuildProblem | undefined;
    public readonly activity: SqlAppActivity[] = [];
    public tables: SqlAppTable[] = [];
    /** From the agent's last "done" report. */
    public agentReport: SqlAppAgentReport | undefined;

    constructor(
        private readonly _startedAt: number,
        private readonly _labels: SqlAppBuildTrackerLabels,
        private readonly _readSchema: () => SchemaSnapshot,
    ) {
        this.tables = this.readTables([]);
    }

    public apply(entry: RunLogEntry): SqlAppBuildTrackerEvent | undefined {
        const atMs = Math.max(0, Date.parse(entry.timestamp) - this._startedAt);
        const note = (text: string, ok = entry.ok) => this.activity.push({ atMs, text, ok });

        switch (entry.tool) {
            case "progress": {
                note(entry.message);
                this.clearAgentProblem();
                if (entry.step === "done") {
                    this.agentReport = {
                        screens: stringList(entry.details?.screens),
                        rules: stringList(entry.details?.rules),
                    };
                    return "agentDone";
                }
                this.live = { kind: "message", text: entry.message };
                return undefined;
            }

            case "apply_schema": {
                if (!entry.ok) {
                    const message = this._labels.schemaChangeFailed(entry.message);
                    note(message);
                    this.problem = { message, fix: entry.fix, agentHasIt: true };
                    return undefined;
                }
                const added = stringList(entry.details?.addedEntities);
                note(
                    added.length > 0
                        ? this._labels.addedTables(added.join(", "))
                        : this._labels.updatedSchema,
                );
                this.clearAgentProblem();
                this.tables = this.readTables(added);
                if (added.length > 0) {
                    this.live = { kind: "tables", names: added };
                }
                return undefined;
            }

            case "run": {
                // A dry run starts nothing: it says nothing about whether the app runs.
                if (isDryRun(entry)) {
                    return undefined;
                }
                if (!entry.ok) {
                    const message = this._labels.appDidNotStart(entry.message);
                    note(message);
                    this.problem = { message, fix: entry.fix, agentHasIt: true };
                    return undefined;
                }
                note(this._labels.appStarted);
                this.clearAgentProblem();
                return "appRunning";
            }

            case "stop":
                note(this._labels.appStopped);
                return undefined;

            default:
                // Create is a set up step, not the agent's. Status, logs, plans, and deploys say
                // nothing about the build.
                return undefined;
        }
    }

    /** Re-reads the schema, e.g. when the page comes back. */
    public refreshTables(): void {
        const newNames = this.tables.filter((t) => t.isNew).map((t) => t.name);
        this.tables = this.readTables(newNames);
    }

    private clearAgentProblem(): void {
        if (this.problem?.agentHasIt) {
            this.problem = undefined;
        }
    }

    private readTables(newNames: string[]): SqlAppTable[] {
        const isNew = new Set(newNames.map((n) => n.toLowerCase()));
        return this._readSchema().entities.map((e) => ({
            name: e.name,
            columns: e.columns.map((c) => ({
                name: c.name,
                ...(c.primaryKey ? { primaryKey: true } : {}),
                ...(c.references ? { references: c.references } : {}),
            })),
            ...(isNew.has(e.name.toLowerCase()) ? { isNew: true } : {}),
        }));
    }
}

export function isDryRun(entry: RunLogEntry): boolean {
    return entry.step === "dry-run" || entry.details?.dryRun === true;
}

function stringList(value: unknown): string[] {
    return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}

/**
 * Reads new run log entries since the last call. Each tool call writes its own file
 * (`<time>-<tool>.jsonl`), and long tools append to it, so the reader remembers how many complete
 * lines it has read per file.
 */
export class SqlAppRunLogReader {
    private readonly _linesRead = new Map<string, number>();
    private readonly _sizes = new Map<string, number>();

    constructor(
        private readonly _runsDir: string,
        /** Entries older than this (epoch ms) belong to earlier work and are skipped. */
        private readonly _sinceMs: number,
    ) {}

    public readNew(): RunLogEntry[] {
        let files: string[];
        try {
            files = fs.readdirSync(this._runsDir).filter((f) => f.endsWith(".jsonl"));
        } catch {
            return [];
        }
        const entries: RunLogEntry[] = [];
        for (const file of files.sort()) {
            const filePath = path.join(this._runsDir, file);
            let size: number;
            try {
                size = fs.statSync(filePath).size;
            } catch {
                continue;
            }
            if (this._sizes.get(file) === size) {
                continue;
            }
            let text: string;
            try {
                text = fs.readFileSync(filePath, "utf8");
            } catch {
                continue;
            }
            // Only complete lines: a line being written has no newline yet.
            const lines = text.split("\n");
            lines.pop();
            const done = this._linesRead.get(file) ?? 0;
            for (const line of lines.slice(done)) {
                try {
                    const entry = JSON.parse(line) as RunLogEntry;
                    if (Date.parse(entry.timestamp) >= this._sinceMs) {
                        entries.push(entry);
                    }
                } catch {
                    // A damaged line is skipped, not fatal.
                }
            }
            this._linesRead.set(file, lines.length);
            this._sizes.set(file, size);
        }
        return entries.sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));
    }
}
