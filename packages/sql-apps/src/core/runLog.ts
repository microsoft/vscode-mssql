/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as fs from "node:fs";
import * as path from "node:path";
import type { RunLogEntry } from "../types";

export type RunLogListener = (appDir: string, entry: RunLogEntry) => void;

export class RunLogger {
    private static readonly _listeners = new Set<RunLogListener>();
    private readonly _filePath: string;
    private readonly _tool: string;
    private readonly _appDir: string;

    /** Observe every step recorded in this process, for example to report job progress. */
    public static subscribe(listener: RunLogListener): () => void {
        RunLogger._listeners.add(listener);
        return () => RunLogger._listeners.delete(listener);
    }

    constructor(appDir: string, tool: string) {
        this._tool = tool;
        this._appDir = path.resolve(appDir);
        const runsDir = path.join(appDir, ".sqlapps", "runs");
        fs.mkdirSync(runsDir, { recursive: true });
        const stamp = new Date().toISOString().replace(/[:.]/g, "-");
        this._filePath = path.join(runsDir, `${stamp}-${tool}.jsonl`);
    }

    public get filePath(): string {
        return this._filePath;
    }

    public record(
        step: string,
        ok: boolean,
        durationMs: number,
        message: string,
        fix?: string,
        details?: Record<string, unknown>,
    ): RunLogEntry {
        const entry: RunLogEntry = {
            timestamp: new Date().toISOString(),
            tool: this._tool,
            step,
            ok,
            durationMs,
            message,
            ...(fix ? { fix } : {}),
            ...(details ? { details } : {}),
        };
        fs.appendFileSync(this._filePath, `${JSON.stringify(entry)}\n`, "utf8");
        for (const listener of RunLogger._listeners) {
            try {
                listener(this._appDir, entry);
            } catch {
                // A failing observer must never break the tool.
            }
        }
        return entry;
    }
}
