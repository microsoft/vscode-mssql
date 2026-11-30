/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as readline from "node:readline";
import { SqlAppJobManager, type SqlAppJob } from "../core/jobs";
import { SQLAPPS_PACKAGE_VERSION, SqlAppsEngine } from "../core/sqlAppsEngine";
import {
    LONG_RUNNING_SQLAPPS_TOOLS,
    SQLAPPS_JOB_STATUS_TOOL,
    SQLAPPS_TOOL_DEFINITIONS,
    dispatchSqlAppTool,
} from "../tools/toolDefinitions";
import type { ToolResult } from "../types";

export interface JsonRpcRequest {
    jsonrpc: "2.0";
    id?: string | number;
    method: string;
    params?: Record<string, unknown>;
}

export interface JsonRpcResponse {
    jsonrpc: "2.0";
    id: string | number;
    result?: unknown;
    error?: {
        code: number;
        message: string;
    };
}

export interface JsonRpcNotification {
    jsonrpc: "2.0";
    method: string;
    params?: Record<string, unknown>;
}

export interface McpRequestOptions {
    /** Job store for long tools. Default: one store per engine. */
    jobs?: SqlAppJobManager;
    /** Sends a notification to the client (used for notifications/progress). */
    notify?: (notification: JsonRpcNotification) => void;
    /** How long a long tool call waits for its job before returning the jobId. */
    inlineWaitMs?: number;
}

/** Newest first. Tool annotations need 2025-03-26 or later; older clients ignore them. */
export const SUPPORTED_MCP_PROTOCOL_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];

/** Stays well under the shortest client tool timeout we know of (Codex: 60 s). */
const DEFAULT_INLINE_WAIT_MS = 25_000;
const DEFAULT_STATUS_WAIT_SECONDS = 25;
const MAX_STATUS_WAIT_SECONDS = 50;

const SERVER_INSTRUCTIONS =
    "SQL Apps tools build, run, and deploy database-backed web apps; never provision Azure or Fabric resources by hand. " +
    'Long tools (deploy, run, delete online, apply schema) may return state "running" with a jobId: ' +
    "call sqlapps_job_status with that jobId until the state is no longer running. " +
    "Every result has step, message, fix, and runLogPath; follow fix first when ok is false.";

const defaultJobManagers = new WeakMap<SqlAppsEngine, SqlAppJobManager>();

function jobManagerFor(engine: SqlAppsEngine, options: McpRequestOptions): SqlAppJobManager {
    if (options.jobs) {
        return options.jobs;
    }
    let jobs = defaultJobManagers.get(engine);
    if (!jobs) {
        jobs = new SqlAppJobManager();
        defaultJobManagers.set(engine, jobs);
    }
    return jobs;
}

function negotiateProtocolVersion(requested: unknown): string {
    return typeof requested === "string" && SUPPORTED_MCP_PROTOCOL_VERSIONS.includes(requested)
        ? requested
        : SUPPORTED_MCP_PROTOCOL_VERSIONS[0];
}

function toolTitle(name: string): string {
    return SQLAPPS_TOOL_DEFINITIONS.find((t) => t.name === name)?.title ?? name;
}

function toolCallResponse(id: string | number, toolResult: ToolResult<unknown>): JsonRpcResponse {
    return {
        jsonrpc: "2.0",
        id,
        result: {
            isError: !toolResult.ok,
            content: [
                {
                    type: "text",
                    text: JSON.stringify(toolResult, undefined, 2),
                },
            ],
            structuredContent: toolResult,
        },
    };
}

/** Result for a job that is still running: not an error, it tells the agent how to wait. */
function runningResult(
    jobs: SqlAppJobManager,
    job: SqlAppJob,
    alreadyRunning: boolean,
): ToolResult<unknown> {
    const progress = jobs.progress(job);
    const title = toolTitle(job.tool);
    const done = progress.completedSteps.length;
    const lead = alreadyRunning
        ? `"${title}" is already running for this app, so nothing new was started.`
        : `"${title}" is still running.`;
    return {
        ok: true,
        step: "job",
        message: `${lead} ${progress.elapsedSeconds}s elapsed, ${done} step(s) done. Call ${SQLAPPS_JOB_STATUS_TOOL} with jobId "${job.id}" to wait for it.`,
        details: progress,
    };
}

function finishedResult(job: SqlAppJob): ToolResult<unknown> {
    return { ...(job.result as ToolResult<unknown>), jobId: job.id } as ToolResult<unknown>;
}

/** Forwards the job's steps as notifications/progress while this request is open. */
function reportProgress(
    jobs: SqlAppJobManager,
    job: SqlAppJob,
    request: JsonRpcRequest,
    options: McpRequestOptions,
): () => void {
    const meta = request.params?._meta as { progressToken?: string | number } | undefined;
    const token = meta?.progressToken;
    if (token === undefined || !options.notify) {
        return () => undefined;
    }
    const notify = options.notify;
    return jobs.onStep(job.id, (j, step) => {
        notify({
            jsonrpc: "2.0",
            method: "notifications/progress",
            params: {
                progressToken: token,
                progress: j.steps.length,
                message: `${step.ok ? "Done" : "Failed"}: ${step.step}. ${step.message}`,
            },
        });
    });
}

async function callLongTool(
    engine: SqlAppsEngine,
    request: JsonRpcRequest,
    name: string,
    args: Record<string, unknown>,
    options: McpRequestOptions,
): Promise<ToolResult<unknown>> {
    const appDir = typeof args.appDir === "string" ? args.appDir : "";
    if (!appDir) {
        // Let the engine report the missing argument the usual way.
        return dispatchSqlAppTool(engine, name, args);
    }
    const jobs = jobManagerFor(engine, options);
    const { job, started } = jobs.start(name, appDir, () => dispatchSqlAppTool(engine, name, args));
    if (!started) {
        return runningResult(jobs, job, true);
    }
    const stopReporting = reportProgress(jobs, job, request, options);
    try {
        await jobs.wait(job.id, options.inlineWaitMs ?? inlineWaitFromEnv());
    } finally {
        stopReporting();
    }
    // A job that finishes in time looks exactly like a plain tool call.
    return job.state === "running" ? runningResult(jobs, job, false) : (job.result as ToolResult);
}

async function callJobStatus(
    engine: SqlAppsEngine,
    request: JsonRpcRequest,
    args: Record<string, unknown>,
    options: McpRequestOptions,
): Promise<ToolResult<unknown>> {
    const jobId = typeof args.jobId === "string" ? args.jobId : "";
    const jobs = jobManagerFor(engine, options);
    const job = jobId ? jobs.get(jobId) : undefined;
    if (!job) {
        return {
            ok: false,
            step: "job_status",
            message: jobId
                ? `No job "${jobId}" in this server. Jobs are lost when the MCP server restarts.`
                : "jobId is required.",
            fix: "Call sqlapps_status to see the app's current state, then run the tool again if it did not finish.",
        };
    }
    const requested = typeof args.waitSeconds === "number" ? args.waitSeconds : undefined;
    const waitSeconds = Math.min(
        Math.max(requested ?? DEFAULT_STATUS_WAIT_SECONDS, 0),
        MAX_STATUS_WAIT_SECONDS,
    );
    const stopReporting = reportProgress(jobs, job, request, options);
    try {
        await jobs.wait(job.id, waitSeconds * 1000);
    } finally {
        stopReporting();
    }
    return job.state === "running" ? runningResult(jobs, job, false) : finishedResult(job);
}

function inlineWaitFromEnv(): number {
    const seconds = Number(process.env.SQLAPPS_MCP_INLINE_WAIT_SECONDS);
    return Number.isFinite(seconds) && seconds >= 0 ? seconds * 1000 : DEFAULT_INLINE_WAIT_MS;
}

export async function handleMcpRequest(
    engine: SqlAppsEngine,
    request: JsonRpcRequest,
    options: McpRequestOptions = {},
): Promise<JsonRpcResponse | undefined> {
    if (request.id === undefined) {
        // Notification (e.g., notifications/initialized) — no response required
        return undefined;
    }

    if (request.method === "initialize") {
        return {
            jsonrpc: "2.0",
            id: request.id,
            result: {
                protocolVersion: negotiateProtocolVersion(request.params?.protocolVersion),
                capabilities: {
                    tools: {},
                },
                serverInfo: {
                    name: "sql-apps",
                    title: "SQL Apps",
                    version: SQLAPPS_PACKAGE_VERSION,
                },
                instructions: SERVER_INSTRUCTIONS,
            },
        };
    }

    if (request.method === "ping") {
        return { jsonrpc: "2.0", id: request.id, result: {} };
    }

    if (request.method === "tools/list") {
        return {
            jsonrpc: "2.0",
            id: request.id,
            result: {
                tools: SQLAPPS_TOOL_DEFINITIONS,
            },
        };
    }

    if (request.method === "tools/call") {
        const params = request.params ?? {};
        const name = typeof params.name === "string" ? params.name : "";
        const toolArgs =
            typeof params.arguments === "object" && params.arguments !== null
                ? (params.arguments as Record<string, unknown>)
                : {};

        let toolResult: ToolResult<unknown>;
        if (name === SQLAPPS_JOB_STATUS_TOOL) {
            toolResult = await callJobStatus(engine, request, toolArgs, options);
        } else if (LONG_RUNNING_SQLAPPS_TOOLS.has(name)) {
            toolResult = await callLongTool(engine, request, name, toolArgs, options);
        } else {
            toolResult = await dispatchSqlAppTool(engine, name, toolArgs);
        }
        return toolCallResponse(request.id, toolResult);
    }

    return {
        jsonrpc: "2.0",
        id: request.id,
        error: {
            code: -32601,
            message: `Method not found: ${request.method}`,
        },
    };
}

export function startMcpStdioServer(engine: SqlAppsEngine = new SqlAppsEngine()): void {
    const rl = readline.createInterface({
        input: process.stdin,
        terminal: false,
    });
    const write = (message: JsonRpcResponse | JsonRpcNotification) =>
        process.stdout.write(`${JSON.stringify(message)}\n`);
    const options: McpRequestOptions = { jobs: new SqlAppJobManager(), notify: write };

    rl.on("line", (line) => {
        const trimmed = line.trim();
        if (!trimmed) {
            return;
        }
        // Requests run concurrently, so sqlapps_job_status answers while a deploy is running.
        void (async () => {
            try {
                const req = JSON.parse(trimmed) as JsonRpcRequest;
                const res = await handleMcpRequest(engine, req, options);
                if (res) {
                    write(res);
                }
            } catch (err) {
                write({
                    jsonrpc: "2.0",
                    id: 0,
                    error: {
                        code: -32700,
                        message: err instanceof Error ? err.message : "Parse error",
                    },
                });
            }
        })();
    });
}
