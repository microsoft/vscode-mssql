/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { expect } from "chai";
import * as sinon from "sinon";
import * as vscode from "vscode";
import { createHash } from "crypto";
import * as fs from "fs/promises";
import * as os from "os";
import * as path from "path";
import { stubTelemetry } from "../utils";
import { TelemetryActions, TelemetryViews } from "../../../src/sharedInterfaces/telemetry";
import { boardFixture as sample } from "./boardFixture.generated";
import { catalogSnapshot } from "../../../src/sharedInterfaces/sqlApp/catalog.generated";
import { browserSnapshot } from "../../../src/sharedInterfaces/sqlApp/browser.generated";
import core from "../../../src/sharedInterfaces/sqlApp/sqlAppCore";
import {
    boardCommand,
    boardRecord,
    importBoard,
    prepareBoardTask,
    readBoard,
} from "../../../src/sqlApp/sqlAppBoard";
import { runSqlAppTool, type SqlAppHost } from "../../../src/sqlApp/sqlAppHost";
import * as boardSnapshot from "../../../src/sqlApp/sqlAppBoardSnapshot";
import { boardStarter } from "../../../src/sqlApp/boardStarter.generated";
import { SqlAppProject } from "../../../src/sqlApp/sqlAppProject";
import { parseRecord } from "../../../src/sqlApp/sqlAppModel";
import { SqlApp } from "../../../src/constants/locConstants";

suite("SQL app browser project", () => {
    const sandbox = sinon.createSandbox();
    let folder: string;
    setup(async () => {
        folder = await fs.mkdtemp(path.join(os.tmpdir(), "sqlapp-board-"));
        await fs.mkdir(path.join(folder, ".azuresql"));
        await fs.mkdir(path.join(folder, "model"));
        await fs.writeFile(
            path.join(folder, ".azuresql", "project.json"),
            JSON.stringify(sample.project),
        );
        await fs.writeFile(path.join(folder, "model", "app.json"), JSON.stringify(sample.model));
        await fs.writeFile(path.join(folder, "package.json"), "{}");
    });
    teardown(async () => {
        sandbox.restore();
        await fs.rm(folder, { recursive: true, force: true });
    });

    const sampleReceipt = {
        schema: 1,
        release: sample.project.release,
        environment: "simulation",
        observedAt: "2026-12-15T02:00:00.000Z",
        runId: "21",
        repoId: "42",
        operationId: "op_222",
        activeAppVersionId: "v1",
        activeDeploymentId: "d1",
        sha: "f".repeat(40),
        digest: "sha256:" + "1".repeat(64),
    };

    // The extension host registers native watchers asynchronously. For a short-lived
    // temporary folder, emit the exact metadata event and await its processing.
    function watchFixture() {
        const events = new vscode.EventEmitter<vscode.Uri>();
        sandbox.stub(vscode.workspace, "createFileSystemWatcher").returns({
            ignoreCreateEvents: false,
            ignoreChangeEvents: false,
            ignoreDeleteEvents: false,
            onDidCreate: events.event,
            onDidChange: events.event,
            onDidDelete: events.event,
            dispose: () => events.dispose(),
        });
        return events;
    }

    async function writeReceipt(extra: string[] = []) {
        const hash = (bytes: Buffer | string) =>
            "sha256:" + createHash("sha256").update(bytes).digest("hex");
        const files = [];
        for (const name of [
            ".azuresql/project.json",
            "README.md",
            "model/app.json",
            "package.json",
            ...extra,
        ].sort()) {
            const data = await fs.readFile(path.join(folder, name));
            files.push({ digest: hash(data), mode: "100644", path: name, size: data.byteLength });
        }
        const digest = hash(JSON.stringify({ files, release: sample.project.release }));
        await fs.writeFile(
            path.join(folder, ".azuresql", "receipt.json"),
            JSON.stringify({ ...sampleReceipt, digest }),
        );
    }

    async function compare() {
        const project = await readBoard(folder, "receipt");
        return project?.kind === "ready" && project.receipt.kind === "record"
            ? project.receipt.comparison
            : undefined;
    }

    test("compares an extracted starter only on request and keeps metadata and command text out of telemetry", async () => {
        sandbox.stub(vscode.workspace, "isTrusted").get(() => false);
        const { sendActionEvent } = stubTelemetry(sandbox);
        const execute = sandbox.stub(vscode.tasks, "executeTask");
        const prompt = sandbox.stub(vscode.window, "showWarningMessage");
        watchFixture();
        const marker = "only-in-my-files";
        await fs.writeFile(
            path.join(folder, "package.json"),
            JSON.stringify({ scripts: { postinstall: marker } }),
        );
        await fs.mkdir(path.join(folder, "tests"));
        await fs.writeFile(path.join(folder, "tests", "agent-" + marker + ".test.ts"), marker);
        const project = await SqlAppProject.load(
            folder,
            () => catalogSnapshot,
            () => undefined,
        );
        try {
            if (project?.board?.kind !== "ready") throw new Error("Expected a local package");
            expect(project.board.receipt.kind).to.equal("missing");
            expect(project.board).not.to.have.property("starter");
            await project.compareBoard();
            expect(project.board).not.to.have.property("starter");
            await project.compareBoard("starter");
            expect(project.board).to.have.nested.property("starter.comparison", "different");
            expect(project.board).to.have.nested.property("starter.extra", 1);
            expect(project.board).to.have.nested.property("starter.changed", 3);
            expect(JSON.stringify(project.board)).not.to.include(marker);
            expect(JSON.stringify(project.board)).not.to.include("sha256:");
            const actions = sendActionEvent.getCalls().map((c) => c.args);
            expect(actions).to.deep.include([
                TelemetryViews.SqlApp,
                TelemetryActions.SqlAppBuildStep,
                {
                    additionalProps: { step: "boardStarterComparison", status: "different" },
                    additionalMeasurements: {},
                },
            ]);
            expect(JSON.stringify(actions)).not.to.include(marker);
            expect(JSON.stringify(actions)).not.to.include(folder);
            await project.reload();
            expect(project.board).not.to.have.property("starter");
            await fs.writeFile(path.join(folder, ".azuresql", "receipt.json"), "{}");
            await project.reload();
            await project.compareBoard("starter");
            expect(project.board.receipt).to.deep.equal({ kind: "invalid" });
            expect(project.board).not.to.have.property("starter");
            expect(execute).not.to.have.been.called;
            expect(prompt).not.to.have.been.called;
        } finally {
            project?.dispose();
        }
    });

    test("starter comparison rejects an installed tree, metadata links and any receipt", async () => {
        const unavailable = async () => {
            expect(await boardSnapshot.compareBoardStarter(folder)).to.deep.equal({
                comparison: "unavailable",
            });
        };
        const scripts = path.join(folder, "scripts");
        await fs.symlink(
            path.join(folder, "model"),
            scripts,
            process.platform === "win32" ? "junction" : "dir",
        );
        await unavailable();
        await fs.unlink(scripts);
        const tests = path.join(folder, "tests");
        await fs.mkdir(tests);
        const additions = path.join(tests, "agent-local.test.ts");
        const other = path.join(tests, "agent-extra.test.ts");
        await fs.writeFile(additions, Buffer.alloc(512 * 1024 + 1));
        await unavailable();
        await fs.writeFile(additions, "private");
        await fs.link(additions, other);
        await unavailable();
        await fs.unlink(other);
        expect(await boardSnapshot.compareBoardStarter(folder)).to.deep.include({
            comparison: "different",
            extra: 1,
        });
        for (const name of ["node_modules", ".git", ".vscode"]) {
            await fs.mkdir(path.join(folder, name));
            await unavailable();
            await fs.rmdir(path.join(folder, name));
        }
        await fs.writeFile(path.join(folder, "README.md"), "Sample");
        await writeReceipt(["tests/agent-local.test.ts"]);
        await unavailable();
        const info = await readBoard(folder, "starter");
        expect(info).not.to.have.property("starter");
        expect(info).to.have.nested.property("receipt.kind", "record");
        expect(info).not.to.have.nested.property("receipt.comparison");
        expect(await compare()).to.equal("match");
    });

    for (const interrupt of ["redundant", "model", "receipt", "new receipt", "repeat"] as const) {
        test("an interrupted starter comparison handles " + interrupt + " metadata", async () => {
            sandbox.stub(vscode.workspace, "isTrusted").get(() => false);
            watchFixture();
            const project = await SqlAppProject.load(
                folder,
                () => catalogSnapshot,
                () => undefined,
            );
            if (project?.board?.kind !== "ready") throw new Error("Expected a local board");
            try {
                const scan = boardSnapshot.compareBoardStarter;
                let scans = 0;
                sandbox.stub(boardSnapshot, "compareBoardStarter").callsFake(async (name) => {
                    const result = await scan(name);
                    if (++scans === 1 || interrupt === "repeat") {
                        if (interrupt === "model")
                            await fs.writeFile(
                                path.join(folder, "model", "app.json"),
                                JSON.stringify({ ...sample.model, showDue: !sample.model.showDue }),
                            );
                        if (interrupt === "receipt" || interrupt === "new receipt")
                            await fs.writeFile(
                                path.join(folder, ".azuresql", "receipt.json"),
                                JSON.stringify(sampleReceipt),
                            );
                        if (interrupt !== "new receipt") await project.reload();
                    }
                    return result;
                });
                await project.compareBoard("starter");
                if (interrupt === "redundant") {
                    expect(project.board.starter?.comparison).to.equal("different");
                } else {
                    expect(project.board).not.to.have.property("starter");
                }
                expect(scans).to.equal(["redundant", "repeat"].includes(interrupt) ? 2 : 1);
                if (interrupt === "receipt" || interrupt === "new receipt")
                    expect(project.board.receipt.kind).to.equal("record");
            } finally {
                project.dispose();
            }
        });
    }

    if (process.env.SQLAPP_STARTER_FIXTURE) {
        test("matches the unmodified hosted starter ZIP in Restricted Mode", async () => {
            sandbox.stub(vscode.workspace, "isTrusted").get(() => false);
            const execute = sandbox.stub(vscode.tasks, "executeTask");
            const project = await SqlAppProject.load(
                process.env.SQLAPP_STARTER_FIXTURE!,
                () => catalogSnapshot,
                () => undefined,
            );
            try {
                if (project?.board?.kind !== "ready")
                    throw new Error("Expected the exported board");
                expect(project.board.receipt).to.deep.equal({ kind: "missing" });
                expect(project.board).not.to.have.property("starter");
                await project.compareBoard("starter");
                expect(project.board.starter).to.deep.equal({
                    comparison: "match",
                    same: Object.keys(boardStarter).length,
                    missing: 0,
                    changed: 0,
                    extra: 0,
                });
                // Use a separate empty test folder, never write to the original export.
                for (const file of Object.keys(boardStarter)) {
                    const target = path.join(folder, file);
                    await fs.mkdir(path.dirname(target), { recursive: true });
                    await fs.copyFile(path.join(process.env.SQLAPP_STARTER_FIXTURE!, file), target);
                }
                await fs.appendFile(path.join(folder, "README.md"), "A local edit");
                await fs.unlink(path.join(folder, ".github", "workflows", "deploy.yml"));
                await fs.writeFile(
                    path.join(folder, "tests", "agent-my-test.ts"),
                    "test placeholder",
                );
                expect(await boardSnapshot.compareBoardStarter(folder)).to.deep.equal({
                    comparison: "different",
                    same: Object.keys(boardStarter).length - 2,
                    changed: 1,
                    missing: 1,
                    extra: 1,
                });
                expect(execute).not.to.have.been.called;
            } finally {
                project?.dispose();
            }
        });
    }

    test("compares bytes only on request, recognizes edits and clears a prior result on reload", async () => {
        sandbox.stub(vscode.workspace, "isTrusted").get(() => false);
        const execute = sandbox.stub(vscode.tasks, "executeTask");
        const { sendActionEvent } = stubTelemetry(sandbox);
        const watcher = watchFixture();
        const readme = path.join(folder, "README.md");
        await fs.writeFile(readme, "Équipe α\r\n");
        expect(await compare()).to.equal(undefined);
        await writeReceipt();
        const project = await SqlAppProject.load(
            folder,
            () => catalogSnapshot,
            () => undefined,
        );
        try {
            if (project?.board?.kind !== "ready") throw new Error("Expected the test board");
            expect(project.board.receipt).not.to.have.property("comparison");
            await project.compareBoard();
            expect(project.board.receipt).to.deep.include({
                comparison: "match",
                local: "unknown",
            });
            await fs.writeFile(readme, "Équipe β\r\n");
            await project.compareBoard();
            expect(project.board.receipt).to.deep.include({
                comparison: "different",
                local: "unknown",
            });
            const changed = new Promise<void>((resolve) => {
                const subscription = project.onDidChange(() => {
                    subscription.dispose();
                    resolve();
                });
            });
            watcher.fire(vscode.Uri.file(path.join(folder, ".azuresql", "receipt.json")));
            await changed;
            expect(project.board.receipt).not.to.have.property("comparison");
            expect(
                sendActionEvent
                    .getCalls()
                    .slice(1)
                    .map((call) => call.args),
            ).to.deep.equal(
                ["match", "different"].map((status) => [
                    TelemetryViews.SqlApp,
                    TelemetryActions.SqlAppBuildStep,
                    {
                        additionalProps: { step: "boardComparison", status },
                        additionalMeasurements: {},
                    },
                ]),
            );
            await fs.unlink(readme);
            expect(await compare()).to.equal("different");
            expect(execute).not.to.have.been.called;
        } finally {
            project?.dispose();
        }
    });

    for (const change of [
        "unchanged",
        "source",
        "receipt",
        "digest",
        "model",
        "repeated",
    ] as const) {
        test("a metadata reload during file comparison handles " + change + " inputs", async () => {
            sandbox.stub(vscode.workspace, "isTrusted").get(() => false);
            watchFixture();
            const readme = path.join(folder, "README.md");
            await fs.writeFile(readme, "Initial");
            await writeReceipt();
            const project = await SqlAppProject.load(
                folder,
                () => catalogSnapshot,
                () => undefined,
            );
            if (project?.board?.kind !== "ready") throw new Error("Expected a board");
            try {
                const scan = boardSnapshot.compareBoardSnapshot;
                let scans = 0;
                sandbox.stub(boardSnapshot, "compareBoardSnapshot").callsFake(async (...args) => {
                    const result = await scan(...args);
                    if (++scans === 1 || change === "repeated") {
                        if (change === "source") await fs.writeFile(readme, "Another version");
                        if (change === "model") {
                            await fs.writeFile(
                                path.join(folder, "model", "app.json"),
                                JSON.stringify({ ...sample.model, showDue: !sample.model.showDue }),
                            );
                        }
                        if (change === "digest") {
                            // Same display metadata, different private comparison input.
                            await fs.writeFile(
                                path.join(folder, ".azuresql", "receipt.json"),
                                JSON.stringify(sampleReceipt),
                            );
                        }
                        if (change === "receipt") {
                            await fs.writeFile(
                                path.join(folder, ".azuresql", "receipt.json"),
                                JSON.stringify({ ...sampleReceipt, runId: "22" }),
                            );
                        }
                        await project.reload();
                    }
                    return result;
                });
                await project.compareBoard();
                const receipt = project.board.receipt;
                if (receipt.kind !== "record") throw new Error("Expected a recorded receipt");
                expect(receipt.runId).to.equal(change === "receipt" ? "22" : "21");
                expect(receipt.comparison).to.equal(
                    change === "unchanged"
                        ? "match"
                        : change === "source"
                          ? "different"
                          : undefined,
                );
                expect(scans).to.equal(["receipt", "model", "digest"].includes(change) ? 1 : 2);
            } finally {
                project.dispose();
            }
        });
    }

    test("declines an expanded, over-limit, or linked tree", async () => {
        const readme = path.join(folder, "README.md");
        await fs.writeFile(readme, "Board");
        await writeReceipt();
        for (const name of ["node_modules", ".git", "unknown"]) {
            await fs.mkdir(path.join(folder, name));
            expect(await compare()).to.equal("unavailable");
            await fs.rmdir(path.join(folder, name));
        }
        const env = path.join(folder, ".env");
        await fs.writeFile(env, "local");
        expect(await compare()).to.equal("unavailable");
        await fs.unlink(env);
        const link = path.join(folder, "BRIEF.md");
        await fs.link(readme, link);
        expect(await compare()).to.equal("unavailable");
        await fs.unlink(link);
        const scripts = path.join(folder, "scripts");
        await fs.symlink(
            path.join(folder, "model"),
            scripts,
            process.platform === "win32" ? "junction" : "dir",
        );
        expect(await compare()).to.equal("unavailable");
        await fs.unlink(scripts);
        expect(await compare()).to.equal("match");
        await fs.writeFile(readme, Buffer.alloc(512 * 1024 + 1));
        expect(await compare()).to.equal("unavailable");
    });

    test("caps the aggregate bytes and number of source files", async function () {
        this.timeout(15000);
        await fs.writeFile(path.join(folder, "README.md"), "Board");
        await writeReceipt();
        const tests = path.join(folder, "tests");
        await fs.mkdir(tests);
        for (let n = 0; n < 10; n++)
            await fs.writeFile(path.join(tests, `agent-${n}.ts`), Buffer.alloc(512 * 1024));
        expect(await compare()).to.equal("unavailable");
        for (let n = 0; n < 197; n++) await fs.writeFile(path.join(tests, `agent-${n}.ts`), "");
        expect(await compare()).to.equal("unavailable");
        await fs.unlink(path.join(tests, "agent-196.ts"));
        expect(await compare()).to.equal("different");
    });

    test("links one request to the current brief without carrying identifiers, text or authority", async () => {
        sandbox.stub(vscode.workspace, "isTrusted").get(() => false);
        const execute = sandbox.stub(vscode.tasks, "executeTask");
        const show = sandbox.stub(vscode.window, "showTextDocument");
        const { sendActionEvent } = stubTelemetry(sandbox);
        watchFixture();
        const dir = path.join(folder, ".azuresql", "requests");
        await fs.mkdir(dir);
        const id = "rq_" + "a".repeat(32);
        const old = "rq_" + "b".repeat(32);
        const brief = "# Task board change · " + id + "\n\nLocal private goal\n";
        const file = path.join(folder, "BRIEF.md");
        await fs.writeFile(file, brief);
        await fs.writeFile(path.join(folder, "README.md"), "guide");
        const request = {
            schema: 1,
            requestId: id,
            repoId: sampleReceipt.repoId,
            release: sample.project.release,
            baseBranch: "main",
            baseSha: "1".repeat(40),
            briefDigest: "sha256:" + createHash("sha256").update(brief).digest("hex"),
            actor: "45801",
            provider: "codex",
            scope: "ui",
            confirmedAt: sampleReceipt.observedAt,
            costDisclosure: "1",
        };
        const record = path.join(dir, id + ".json");
        const prior = path.join(dir, old + ".json");
        await fs.writeFile(record, JSON.stringify(request));
        await fs.writeFile(
            prior,
            JSON.stringify({ ...request, requestId: old, briefDigest: "sha256:" + "5".repeat(64) }),
        );
        const extras = [
            "BRIEF.md",
            ...[id, old].map((key) => ".azuresql/requests/" + key + ".json"),
        ];
        await writeReceipt(extras);
        const project = await SqlAppProject.load(
            folder,
            () => catalogSnapshot,
            () => undefined,
        );
        try {
            if (project?.board?.kind !== "ready") throw new Error("Expected a supported board");
            const host = { project: () => project } as SqlAppHost;
            expect(project.board.receipt).not.to.have.property("brief");
            await runSqlAppTool(host, "boardBrief");
            expect(show).not.to.have.been.called;
            await project.compareBoard();
            expect(project.board.receipt).to.deep.include({ comparison: "match", brief: "ui" });
            expect(
                JSON.stringify([project.board, sendActionEvent.getCalls().map((c) => c.args)]),
            ).not.to.match(/rq_|codex|private goal|45801|BRIEF\.md/i);
            await runSqlAppTool(host, "boardBrief", "other.txt");
            expect(show).to.have.been.calledWith(vscode.Uri.file(file));
            show.resetHistory();
            await fs.appendFile(file, "edited");
            await project.compareBoard();
            expect(project.board.receipt).to.deep.include({
                comparison: "different",
                brief: "unmatched",
            });
            await runSqlAppTool(host, "boardBrief");
            expect(show).not.to.have.been.called;
            await fs.writeFile(file, brief);
            await fs.writeFile(prior, JSON.stringify({ ...request, requestId: old }));
            await writeReceipt(extras);
            await project.compareBoard();
            expect(project.board.receipt).to.deep.include({
                comparison: "match",
                brief: "unmatched",
            });
            await fs.unlink(prior);
            for (const value of [
                "{",
                JSON.stringify({ ...request, scope: "deployment" }),
                JSON.stringify({ ...request, requestId: old }),
                JSON.stringify({ ...request, repoId: "43" }),
                JSON.stringify({ ...request, release: "other" }),
                JSON.stringify({ ...request, schema: 2 }),
                JSON.stringify({ ...request, provider: "unexpected" }),
                JSON.stringify({ ...request, command: "dev" }),
                JSON.stringify(request) + " ".repeat(32768),
                Buffer.of(0xff),
            ]) {
                await fs.writeFile(record, value);
                await project.compareBoard();
                expect(project.board.receipt).to.deep.include({
                    comparison: "different",
                    brief: "unmatched",
                });
            }
            await fs.unlink(record);
            await project.compareBoard();
            expect(project.board.receipt).to.deep.include({ brief: "unmatched" });
            await fs.writeFile(record, JSON.stringify({ ...request, scope: "add-field" }));
            await project.compareBoard();
            expect(project.board.receipt).to.deep.include({ brief: "add-field" });
            await fs.link(file, path.join(folder, "copy.txt"));
            const warn = sandbox.stub(vscode.window, "showErrorMessage");
            await runSqlAppTool(host, "boardBrief");
            expect(warn).to.have.been.calledWith(SqlApp.toolFailed);
            expect(show).not.to.have.been.called;
            await project.compareBoard();
            expect(project.board.receipt).not.to.have.property("brief");
            expect(execute).not.to.have.been.called;
        } finally {
            project?.dispose();
        }
    });

    // Optional, read-only check against the Hub's actual Playwright ZIP.
    // Only the Hub test extracts it. Do not run any exported code here.
    for (const [exported, label, business, fields, brief, prior] of [
        [
            process.env.SQLAPP_BOARD_FIXTURE,
            "Desktop handoff",
            "Desktop handoff",
            1,
            undefined,
            false,
        ],
        [
            process.env.SQLAPP_AGENT_FIXTURE,
            "Hilltop equipment",
            "Hilltop equipment",
            1,
            "add-field",
            false,
        ],
        [
            process.env.SQLAPP_MIGRATION_FIXTURE,
            "decimal migration",
            "Northwind Launch",
            3,
            undefined,
            true,
        ],
        [process.env.SQLAPP_UPDATE_FIXTURE, "Due soon update", "Cedar workshop", 0, "ui", true],
        [process.env.SQLAPP_RESTORED_FIXTURE, "restored app", "Cedar workshop", 0, undefined, true],
    ] as const) {
        if (!exported) continue;
        test(
            "opens the " + label + " export and simulated release in Restricted Mode",
            async () => {
                sandbox.stub(vscode.workspace, "isTrusted").get(() => false);
                const execute = sandbox.stub(vscode.tasks, "executeTask");
                const prompt = sandbox.stub(vscode.window, "showWarningMessage");
                const project = await SqlAppProject.load(
                    exported,
                    () => catalogSnapshot,
                    () => undefined,
                );
                try {
                    expect(project?.board).to.deep.include({
                        kind: "ready",
                        business,
                        fields,
                        localSqlAvailable: true,
                    });
                    if (project?.board?.kind !== "ready") return;
                    expect(project.board.receipt).to.deep.include({
                        kind: "record",
                        environment: "simulation",
                        local: "unknown",
                    });
                    expect(project.board.receipt).not.to.have.property("comparison");
                    await project.compareBoard();
                    if (project.board.receipt.kind !== "record")
                        throw new Error("The recorded release changed during comparison");
                    expect(
                        project.board.receipt.comparison,
                        "Export comparison for " + label,
                    ).to.equal("match");
                    expect(project.board.receipt).to.deep.include({
                        kind: "record",
                        environment: "simulation",
                        local: "unknown",
                        comparison: "match",
                    });
                    expect(project.board.receipt).to.deep.include({ hasPreviousRelease: prior });
                    if (brief) expect(project.board.receipt).to.deep.include({ brief });
                    else expect(project.board.receipt).not.to.have.property("brief");
                    expect(project.record.options.businessName).to.equal(business);
                    expect(project.record.tasks).to.deep.equal({});
                    expect(project.record.appUrl).to.equal(null);
                    expect(project.databaseRecord).to.deep.equal({});
                    await project.runBoard("devSql");
                    await project.runBoard("check");
                    expect(prompt).not.to.have.been.called;
                    expect(execute).not.to.have.been.called;
                } finally {
                    project?.dispose();
                }
            },
        );
    }

    test("the exported project roundtrips to the existing quickstart record", async () => {
        const board = await readBoard(folder);
        expect(board?.kind).to.equal("ready");
        expect(boardRecord(board!)).to.deep.equal(parseRecord(JSON.stringify(sample.record)));
        expect(
            core.workspaceLink("https://workspace.example", browserSnapshot, "task-board"),
        ).to.equal("https://workspace.example/?template=task-board&variant=react-dab");
        expect(
            core.workspaceLink("https://workspace.example", browserSnapshot, "crm-lite"),
        ).to.equal(null);
        expect(core.withBrowser(catalogSnapshot, { schema: 7 })).to.deep.equal(catalogSnapshot);
    });

    test("browser imports do not copy commands, server, ship results or URL from a quickstart record", async () => {
        const recordPath = path.join(folder, ".azuresql", "quickstart.json");
        const text = JSON.stringify({
            ...sample.record,
            appUrl: "https://example.org",
            liveUrl: "https://example.org",
            database: { server: "sample", connectionProfileId: "id" },
            tasks: { run: "test", check: "test" },
        });
        await fs.writeFile(recordPath, text);
        watchFixture();
        const project = await SqlAppProject.load(
            folder,
            () => catalogSnapshot,
            () => undefined,
        );
        try {
            expect(project?.board?.kind).to.equal("ready");
            expect(project?.record.appUrl).to.equal(null);
            expect(project?.record.tasks).to.deep.equal({});
            expect(project?.record.liveUrl).to.equal(undefined);
            expect(project?.databaseRecord).to.deep.equal({});
            expect(await project?.runChecks()).to.equal(false);
            await fs.unlink(path.join(folder, ".azuresql", "project.json"));
            await project?.reload();
            expect(project?.board?.kind).to.equal("unsupported");
            expect(project?.record.tasks).to.deep.equal({});
            expect(await fs.readFile(recordPath, "utf8")).to.equal(text);
        } finally {
            project?.dispose();
        }
    });

    test("refuses linked metadata and malformed UTF-8 even when replacement characters would parse", async () => {
        const file = path.join(folder, "model", "app.json");
        await fs.link(file, path.join(folder, "linked.json"));
        expect((await readBoard(folder))?.kind).to.equal("unsupported");
        await fs.unlink(path.join(folder, "linked.json"));
        const bytes = Buffer.from(JSON.stringify({ ...sample.model, businessName: "Marker" }));
        bytes[bytes.indexOf("Marker")] = 255;
        await fs.writeFile(file, bytes);
        expect((await readBoard(folder))?.kind).to.equal("unsupported");
    });

    test("accept the bounded decimal kind and decline ad hoc SQL or field options", () => {
        const amount = { id: "estimate", label: "Estimate", kind: "decimal", card: true };
        const inspect = (field: unknown) =>
            importBoard(sample.project, { ...sample.model, fields: [field] });
        expect(inspect(amount)).to.deep.include({ kind: "ready", fields: 1 });
        for (const field of [
            { ...amount, kind: "decimal(18,2)" },
            { ...amount, precision: 18 },
            { ...amount, scale: 2 },
            { ...amount, value: "999.99" },
        ]) {
            expect(inspect(field).kind).to.equal("unsupported");
        }
    });

    test("accept a generated additive model, reject malformed fields and release drift", async () => {
        const field = { id: "clientNote", label: "Client note", kind: "shortText", card: true };
        const model = { ...sample.model, fields: [field] };
        expect(importBoard(sample.project, model)).to.deep.include({ kind: "ready", fields: 1 });
        for (const patch of [
            { schema: 2 },
            { businessName: " " },
            { theme: "new" },
            { cardLabel: "x\u0000" },
            { fields: [null] },
            { fields: [field, field] },
            { fields: [{ ...field, id: "Title" }] },
            { fields: [{ ...field, kind: "binary" }] },
        ]) {
            expect(importBoard(sample.project, { ...model, ...patch }).kind).to.equal(
                "unsupported",
            );
        }
        for (const diff of [
            { model: "../app.json" },
            { compiler: "2" },
            { release: "unknown" },
            { token: "ignored" },
        ]) {
            expect(importBoard({ ...sample.project, ...diff }, model).kind).to.equal("unsupported");
        }
        await fs.writeFile(path.join(folder, "model", "app.json"), " ".repeat(40000));
        expect((await readBoard(folder))?.kind).to.equal("unsupported");
    });

    test("shows earlier release guidance without passing provider IDs or claiming a restore", () => {
        const recorded = importBoard(sample.project, sample.model, {
            ...sampleReceipt,
            previousAppVersionId: "earlier-app",
            previousDeploymentId: "earlier-deployment",
        });
        expect(recorded.kind).to.equal("ready");
        if (recorded.kind !== "ready") return;
        expect(recorded.receipt).to.deep.equal({
            kind: "record",
            environment: "simulation",
            sha: sampleReceipt.sha,
            runId: sampleReceipt.runId,
            observedAt: sampleReceipt.observedAt,
            local: "unknown",
            hasPreviousRelease: true,
        });
    });

    test("a receipt is an unverified local report and cannot supply extra URLs or authority", () => {
        const receipt = sampleReceipt;
        function status(raw: unknown) {
            const board = importBoard(sample.project, sample.model, raw);
            return board.kind === "ready" ? board.receipt : undefined;
        }
        expect(status(receipt)).to.deep.include({
            kind: "record",
            hasPreviousRelease: false,
            environment: "simulation",
            local: "unknown",
        });
        expect(status({ ...receipt, environment: "azure" })).to.deep.include({
            kind: "record",
            environment: "azure",
        });
        expect(status(undefined)?.kind).to.equal("missing");
        for (const change of [
            { observedAt: "bad" },
            { sha: "main" },
            { environment: "verified" },
            { url: "https://example.org" },
            { runId: "secret" },
            { previousAppVersionId: "invalid/identity" },
            { previousDeploymentId: "https://example.org" },
        ]) {
            expect(status({ ...receipt, ...change })?.kind).to.equal("invalid");
        }
    });

    test("only offers interactive SQL on capable boards, with terminal approval and a fixed command", async () => {
        const prompt = sandbox.stub(vscode.window, "showWarningMessage");
        const uri = vscode.Uri.file(folder);
        sandbox
            .stub(vscode.workspace, "getWorkspaceFolder")
            .returns({ uri, name: "board", index: 0 });
        let trusted = true;
        sandbox.stub(vscode.workspace, "isTrusted").get(() => trusted);
        const pkg = (script: string) =>
            fs.writeFile(
                path.join(folder, "package.json"),
                JSON.stringify({ scripts: { "dev:sql": script } }),
            );
        const available = async () => {
            const info = await readBoard(folder);
            return info?.kind === "ready" && !!info.localSqlAvailable;
        };
        expect(await available()).to.equal(false);
        expect(await prepareBoardTask(folder, "devSql")).to.equal(undefined);
        await fs.mkdir(path.join(folder, "scripts"));
        await fs.writeFile(path.join(folder, "scripts", "dev.ts"), "throw Error()");
        await pkg("node scripts/dev.ts --accept-sql-license");
        expect(await available()).to.equal(false);
        expect(await prepareBoardTask(folder, "devSql")).to.equal(undefined);
        await pkg("node scripts/dev.ts");
        expect(await available()).to.equal(true);
        trusted = false;
        expect(await prepareBoardTask(folder, "devSql")).to.equal(undefined);
        expect(prompt).not.to.have.been.called;
        trusted = true;
        prompt.resolves(undefined);
        expect(await prepareBoardTask(folder, "devSql")).to.equal(undefined);
        prompt.resolves(SqlApp.boardTaskAccept as unknown as vscode.MessageItem);
        const dev = await prepareBoardTask(folder, "devSql");
        expect((dev?.execution as vscode.ShellExecution).commandLine).to.equal("npm run dev:sql");
        expect(dev?.presentationOptions.focus).to.equal(true);
        expect(prompt).to.have.been.calledWith(
            SqlApp.boardTaskTitle,
            sinon.match({
                modal: true,
                detail: sinon.match((v: string) => v.includes(SqlApp.boardDevelopmentAccess)),
            }),
            SqlApp.boardTaskAccept,
        );
    });

    test("trust and explicit consent are required even for a fixed task", async () => {
        const prompt = sandbox.stub(vscode.window, "showWarningMessage");
        const uri = vscode.Uri.file(folder);
        sandbox
            .stub(vscode.workspace, "getWorkspaceFolder")
            .returns({ uri, name: "board", index: 0 });
        let trusted = false;
        sandbox.stub(vscode.workspace, "isTrusted").get(() => trusted);
        expect(await prepareBoardTask(folder, "dev")).to.equal(undefined);
        expect(prompt).not.to.have.been.called;
        trusted = true;
        prompt.resolves(undefined);
        expect(await prepareBoardTask(folder, "dev")).to.equal(undefined);
        expect(prompt).to.have.been.calledWith(
            SqlApp.boardTaskTitle,
            sinon.match({ modal: true, detail: sinon.match(/npm run dev/) }),
            SqlApp.boardTaskAccept,
        );
        prompt.resolves(SqlApp.boardTaskAccept as unknown as vscode.MessageItem);
        const sql = await prepareBoardTask(folder, "sql");
        expect((sql?.execution as vscode.ShellExecution).commandLine).to.equal("npm run test:sql");
        expect(prompt).to.have.been.calledWith(
            SqlApp.boardTaskTitle,
            sinon.match({ detail: sinon.match((v: string) => v.includes(SqlApp.boardSqlAccess)) }),
        );
        expect(boardCommand("invalid" as "dev")).to.equal(undefined);
    });
});
