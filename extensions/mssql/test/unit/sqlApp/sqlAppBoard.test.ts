/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { expect } from "chai";
import * as sinon from "sinon";
import * as vscode from "vscode";
import * as fs from "fs/promises";
import * as os from "os";
import * as path from "path";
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

    // Optional, read-only check against the Hub's actual Playwright ZIP.
    // Only the Hub test extracts it. Do not run any exported code here.
    const exported = process.env.SQLAPP_BOARD_FIXTURE;
    if (exported)
        test("opens the personalized browser export and simulated release in Restricted Mode", async () => {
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
                    business: "Desktop handoff",
                    fields: 1,
                    localSqlAvailable: true,
                });
                if (project?.board?.kind !== "ready") return;
                expect(project.board.receipt).to.deep.include({
                    kind: "record",
                    environment: "simulation",
                    local: "unknown",
                });
                expect(project.record.options.businessName).to.equal("Desktop handoff");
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
        });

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

    test("a receipt is an unverified local report and cannot supply extra URLs or authority", () => {
        const receipt = {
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
        function status(raw: unknown) {
            const board = importBoard(sample.project, sample.model, raw);
            return board.kind === "ready" ? board.receipt : undefined;
        }
        expect(status(receipt)).to.deep.include({
            kind: "record",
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
