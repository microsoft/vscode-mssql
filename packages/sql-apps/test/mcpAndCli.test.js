/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { afterEach, suite, test } = require("node:test");
const {
    RunLogger,
    SqlAppJobManager,
    SqlAppsEngine,
    handleMcpRequest,
} = require("../dist/index.js");
const { parseCliArgs, runCli } = require("../dist/cli.js");

const tempDirs = [];

function createTempDir() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sql-apps-mcp-test-"));
    tempDirs.push(dir);
    return dir;
}

afterEach(() => {
    while (tempDirs.length > 0) {
        const dir = tempDirs.pop();
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

suite("MCP server and CLI", () => {
    test("handles initialize, tools/list, and tools/call over JSON-RPC", async () => {
        const engine = new SqlAppsEngine();

        const initRes = await handleMcpRequest(engine, {
            jsonrpc: "2.0",
            id: 1,
            method: "initialize",
        });
        assert.equal(initRes.result.serverInfo.name, "sql-apps");

        const listRes = await handleMcpRequest(engine, {
            jsonrpc: "2.0",
            id: 2,
            method: "tools/list",
        });
        const toolNames = listRes.result.tools.map((t) => t.name);
        assert.ok(toolNames.includes("sqlapps_create"));
        assert.ok(toolNames.includes("sqlapps_apply_schema"));
        assert.ok(toolNames.includes("sqlapps_deploy_plan"));

        const targetDir = path.join(createTempDir(), "mcp-app");
        const callRes = await handleMcpRequest(engine, {
            jsonrpc: "2.0",
            id: 3,
            method: "tools/call",
            params: {
                name: "sqlapps_create",
                arguments: { name: "mcp-app", targetDir },
            },
        });
        assert.equal(callRes.result.isError, false);
        assert.equal(callRes.result.structuredContent.ok, true);
    });

    test("parses CLI flags and runs create + deploy-plan", async () => {
        const parsed = parseCliArgs(["create", "demo", "--dir=/tmp/demo", "--json"]);
        assert.deepEqual(parsed.positional, ["create", "demo"]);
        assert.equal(parsed.flags.dir, "/tmp/demo");
        assert.equal(parsed.flags.json, true);

        const targetDir = path.join(createTempDir(), "cli-app");
        const createCode = await runCli(["create", "cli-app", "--dir", targetDir, "--json"]);
        assert.equal(createCode, 0);

        const planCode = await runCli([
            "deploy-plan",
            "--dir",
            targetDir,
            "--host",
            "container-apps",
            "--json",
        ]);
        assert.equal(planCode, 0);
    });

    test("negotiates the protocol version and annotates every tool", async () => {
        const engine = new SqlAppsEngine();
        const init = await handleMcpRequest(engine, {
            jsonrpc: "2.0",
            id: 1,
            method: "initialize",
            params: { protocolVersion: "2025-03-26" },
        });
        assert.equal(init.result.protocolVersion, "2025-03-26");
        assert.ok(init.result.instructions.includes("sqlapps_job_status"));

        const unknown = await handleMcpRequest(engine, {
            jsonrpc: "2.0",
            id: 2,
            method: "initialize",
            params: { protocolVersion: "1999-01-01" },
        });
        assert.equal(unknown.result.protocolVersion, "2025-06-18");

        const list = await handleMcpRequest(engine, {
            jsonrpc: "2.0",
            id: 3,
            method: "tools/list",
        });
        const tools = Object.fromEntries(list.result.tools.map((t) => [t.name, t]));
        for (const tool of Object.values(tools)) {
            assert.ok(tool.title, `${tool.name} has a title`);
            assert.equal(typeof tool.annotations.readOnlyHint, "boolean", tool.name);
            assert.equal(typeof tool.annotations.openWorldHint, "boolean", tool.name);
        }
        for (const name of ["sqlapps_deploy", "sqlapps_access", "sqlapps_delete_online"]) {
            assert.equal(tools[name].annotations.destructiveHint, true, name);
        }
        for (const name of [
            "sqlapps_status",
            "sqlapps_logs",
            "sqlapps_deploy_plan",
            "sqlapps_job_status",
        ]) {
            assert.equal(tools[name].annotations.readOnlyHint, true, name);
        }
    });

    test("runs long tools as jobs and reports progress", async () => {
        const appDir = createTempDir();
        let deployCalls = 0;
        let release;
        const gate = new Promise((resolve) => (release = resolve));
        // Stand-in engine: deploy records two steps and waits until the test releases it.
        const engine = {
            async deploy(args) {
                deployCalls++;
                const logger = new RunLogger(args.appDir, "deploy");
                logger.record("provision", true, 10, "Provisioned the database.");
                await gate;
                logger.record("publish", true, 10, "Published the app.");
                return {
                    ok: true,
                    step: "deploy",
                    message: "Deployed.",
                    details: { url: "https://x" },
                };
            },
            async status() {
                new RunLogger(appDir, "status").record("status", true, 1, "Unrelated status call.");
                return { ok: true, step: "status", message: "ok" };
            },
        };
        const notifications = [];
        const options = {
            jobs: new SqlAppJobManager(),
            notify: (n) => notifications.push(n),
            inlineWaitMs: 50,
        };
        const call = (id, name, args, meta) =>
            handleMcpRequest(
                engine,
                {
                    jsonrpc: "2.0",
                    id,
                    method: "tools/call",
                    params: { name, arguments: args, ...(meta ? { _meta: meta } : {}) },
                },
                options,
            );

        const first = await call(
            1,
            "sqlapps_deploy",
            { appDir, host: "container-apps" },
            { progressToken: "p1" },
        );
        const running = first.result.structuredContent;
        assert.equal(first.result.isError, false);
        assert.equal(running.step, "job");
        assert.equal(running.details.state, "running");
        assert.deepEqual(
            running.details.completedSteps.map((s) => s.step),
            ["provision"],
        );
        assert.equal(notifications.length, 1);
        assert.equal(notifications[0].method, "notifications/progress");
        assert.equal(notifications[0].params.progressToken, "p1");

        // A second deploy for the same app returns the running job instead of starting another.
        const again = await call(2, "sqlapps_deploy", { appDir, host: "container-apps" });
        assert.equal(again.result.structuredContent.details.jobId, running.details.jobId);
        assert.equal(deployCalls, 1);

        // Other tools for the same app do not leak into the job's steps.
        await call(3, "sqlapps_status", { appDir });
        const stillRunning = await call(4, "sqlapps_job_status", {
            jobId: running.details.jobId,
            waitSeconds: 0,
        });
        assert.deepEqual(
            stillRunning.result.structuredContent.details.completedSteps.map((s) => s.step),
            ["provision"],
        );

        release();
        const done = await call(5, "sqlapps_job_status", {
            jobId: running.details.jobId,
            waitSeconds: 5,
        });
        assert.equal(done.result.isError, false);
        assert.equal(done.result.structuredContent.message, "Deployed.");
        assert.equal(done.result.structuredContent.details.url, "https://x");
        assert.equal(done.result.structuredContent.jobId, running.details.jobId);
        assert.equal(notifications.length, 1, "no progress after the first request returned");

        const missing = await call(6, "sqlapps_job_status", { jobId: "nope" });
        assert.equal(missing.result.isError, true);
    });

    test("returns a fast long tool's result directly", async () => {
        const appDir = createTempDir();
        const engine = {
            async run() {
                return {
                    ok: false,
                    step: "run",
                    message: "Docker is not running.",
                    fix: "Start Docker.",
                };
            },
        };
        const res = await handleMcpRequest(
            engine,
            {
                jsonrpc: "2.0",
                id: 1,
                method: "tools/call",
                params: { name: "sqlapps_run", arguments: { appDir } },
            },
            { jobs: new SqlAppJobManager(), inlineWaitMs: 2000 },
        );
        assert.equal(res.result.isError, true);
        assert.equal(res.result.structuredContent.fix, "Start Docker.");
        assert.equal(res.result.structuredContent.step, "run");
    });
});
