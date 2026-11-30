/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Background jobs for long tools (deploy, run, delete online, apply schema).
 *
 * MCP clients stop waiting for a tool call after a fixed time (Codex: 60 s by default), but a
 * deploy can take several minutes. A long tool therefore runs as a job: the call waits a short
 * time and returns the result if the job is done, else it returns the job ID, and the agent waits
 * for it with `sqlapps_job_status`. Only one job runs per app at a time, so a deploy and a delete
 * can never overlap.
 */

import { randomUUID } from "node:crypto";
import * as path from "node:path";
import { RunLogger } from "./runLog";
import type { RunLogEntry, ToolResult } from "../types";

export type SqlAppJobState = "running" | "succeeded" | "failed";

export interface SqlAppJobStep {
    step: string;
    ok: boolean;
    message: string;
    durationMs: number;
}

export interface SqlAppJob {
    id: string;
    tool: string;
    appDir: string;
    state: SqlAppJobState;
    startedAt: string;
    finishedAt?: string;
    steps: SqlAppJobStep[];
    result?: ToolResult<unknown>;
}

/** What a tool call returns while its job still runs. */
export interface SqlAppJobProgressDetails {
    jobId: string;
    tool: string;
    state: SqlAppJobState;
    elapsedSeconds: number;
    completedSteps: SqlAppJobStep[];
}

export type JobStepListener = (job: SqlAppJob, step: SqlAppJobStep) => void;

/** Jobs are kept this long after they finish, so a late status call still gets the result. */
const FINISHED_JOB_TTL_MS = 60 * 60 * 1000;

export class SqlAppJobManager {
    private readonly _jobs = new Map<string, SqlAppJob>();
    private readonly _done = new Map<string, Promise<void>>();
    private readonly _stepListeners = new Map<string, Set<JobStepListener>>();

    /**
     * Starts `work` as a job for `appDir`. If a job already runs for that app, returns it instead
     * (`started: false`) and does not start `work`.
     */
    public start(
        tool: string,
        appDir: string,
        work: () => Promise<ToolResult<unknown>>,
    ): { job: SqlAppJob; started: boolean } {
        this.prune();
        const resolvedDir = path.resolve(appDir);
        const running = [...this._jobs.values()].find(
            (j) => j.state === "running" && j.appDir === resolvedDir,
        );
        if (running) {
            return { job: running, started: false };
        }

        const job: SqlAppJob = {
            id: randomUUID(),
            tool,
            appDir: resolvedDir,
            state: "running",
            startedAt: new Date().toISOString(),
            steps: [],
        };
        this._jobs.set(job.id, job);

        // Run logs name the tool without the "sqlapps_" prefix ("deploy", "delete_online").
        const logTool = tool.replace(/^sqlapps_/, "");
        const unsubscribe = RunLogger.subscribe((dir: string, entry: RunLogEntry) => {
            // Other tools (status, logs) may run for the same app meanwhile; keep only this job's.
            if (dir !== resolvedDir || entry.tool !== logTool || job.state !== "running") {
                return;
            }
            const step: SqlAppJobStep = {
                step: entry.step,
                ok: entry.ok,
                message: entry.message,
                durationMs: entry.durationMs,
            };
            job.steps.push(step);
            for (const listener of this._stepListeners.get(job.id) ?? []) {
                try {
                    listener(job, step);
                } catch {
                    // Progress reporting must never break the job.
                }
            }
        });

        const done = (async () => {
            let result: ToolResult<unknown>;
            try {
                // Start on the next microtask so the caller can subscribe (onStep) to the first step.
                await Promise.resolve();
                result = await work();
            } catch (err) {
                result = {
                    ok: false,
                    step: tool,
                    message: err instanceof Error ? err.message : String(err),
                };
            }
            unsubscribe();
            this._stepListeners.delete(job.id);
            job.result = result;
            job.state = result.ok ? "succeeded" : "failed";
            job.finishedAt = new Date().toISOString();
        })();
        this._done.set(job.id, done);
        return { job, started: true };
    }

    public get(jobId: string): SqlAppJob | undefined {
        return this._jobs.get(jobId);
    }

    /** Waits until the job finishes or `timeoutMs` passes. Returns the job (or undefined if unknown). */
    public async wait(jobId: string, timeoutMs: number): Promise<SqlAppJob | undefined> {
        const job = this._jobs.get(jobId);
        const done = this._done.get(jobId);
        if (!job || !done || job.state !== "running") {
            return job;
        }
        let timer: NodeJS.Timeout | undefined;
        await Promise.race([
            done,
            new Promise<void>((resolve) => {
                timer = setTimeout(resolve, Math.max(0, timeoutMs));
            }),
        ]);
        if (timer) {
            clearTimeout(timer);
        }
        return job;
    }

    /** Calls `listener` for every step the job records from now on. */
    public onStep(jobId: string, listener: JobStepListener): () => void {
        let set = this._stepListeners.get(jobId);
        if (!set) {
            set = new Set();
            this._stepListeners.set(jobId, set);
        }
        set.add(listener);
        return () => set.delete(listener);
    }

    public progress(job: SqlAppJob): SqlAppJobProgressDetails {
        return {
            jobId: job.id,
            tool: job.tool,
            state: job.state,
            elapsedSeconds: Math.round((Date.now() - Date.parse(job.startedAt)) / 1000),
            completedSteps: [...job.steps],
        };
    }

    private prune(): void {
        const cutoff = Date.now() - FINISHED_JOB_TTL_MS;
        for (const [id, job] of this._jobs) {
            if (job.finishedAt && Date.parse(job.finishedAt) < cutoff) {
                this._jobs.delete(id);
                this._done.delete(id);
            }
        }
    }
}
