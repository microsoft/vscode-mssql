/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as chai from "chai";
import { expect } from "chai";
import * as sinon from "sinon";
import sinonChai from "sinon-chai";
import * as fs from "fs/promises";
import * as os from "os";
import * as path from "path";
import { catalogSnapshot } from "../../../src/sharedInterfaces/sqlApp/catalog.generated";
import sqlAppCore from "../../../src/sharedInterfaces/sqlApp/sqlAppCore";
import { ReadyCheckRow } from "../../../src/sharedInterfaces/sqlApp/sqlApp";
import { BuildPipeline, PipelineDeps } from "../../../src/sqlApp/sqlAppPipeline";
import { ReadyCheckProbes, choosePort, runReadyCheck } from "../../../src/sqlApp/sqlAppReadyCheck";
import { redact, sqlcmdCommand } from "../../../src/sqlApp/sqlAppDatabase";
import { ContainerEngine } from "../../../src/sharedInterfaces/azureSqlDatabase";
import { stubTelemetry } from "../utils";

chai.use(sinonChai);

const catalog = catalogSnapshot;
const crm = sqlAppCore.getItem(catalog, "crm-lite")!;

function probes(overrides: Partial<ReadyCheckProbes> = {}): ReadyCheckProbes {
    return {
        engines: async () => [
            { engine: "docker", installed: false, running: false },
            { engine: "podman", installed: true, running: true },
        ],
        canStartDocker: () => true,
        copilot: async () => ({ installed: true, signedIn: true }),
        skills: async () => ({ supported: true, installed: false }),
        runtime: async () => true,
        isPortFree: async (port) => port !== 1433,
        findFreePort: async () => 14330,
        azureSignedIn: async () => true,
        ...overrides,
    };
}

suite("SQL app ready check", () => {
    let sandbox: sinon.SinonSandbox;
    setup(() => {
        sandbox = sinon.createSandbox();
        stubTelemetry(sandbox);
    });
    teardown(() => sandbox.restore());

    test("runs every row for a local build and reports the port", async () => {
        const rows: ReadyCheckRow[] = [];
        const result = await runReadyCheck(
            {
                catalog,
                target: { kind: "template", templateId: crm.id },
                item: crm,
                options: sqlAppCore.normalizeOptions(catalog, crm, null),
                connections: [],
            },
            probes(),
            (row) => rows.push(row),
        );
        expect(result.port).to.equal(14330);
        const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
        expect(Object.keys(byId).sort()).to.deep.equal(
            ["containerRuntime", "copilot", "port", "runtime", "skills"].sort(),
        );
        expect(byId.containerRuntime.status).to.equal("pass");
        expect(byId.port.text).to.equal("Port 1433 is in use. The database will use 14330.");
        expect(byId.skills.status).to.equal("warning");
        expect(byId.runtime.text).to.equal(".NET SDK found");
    });

    test("a failing probe turns into a retryable row, not an exception", async () => {
        const rows: ReadyCheckRow[] = [];
        await runReadyCheck(
            {
                catalog,
                target: { kind: "idea", idea: "A reading log" },
                item: undefined,
                options: {
                    start: "generate",
                    database: "local",
                    businessName: "",
                    addons: [],
                    stack: "",
                },
                connections: [],
                only: ["copilot"],
            },
            probes({ copilot: () => Promise.reject(new Error("boom")) }),
            (row) => rows.push(row),
        );
        expect(rows).to.have.length(1);
        expect(rows[0].fixes[0].id).to.equal("retry");
    });

    test("runtime commands outside the allow list are never run", async () => {
        const runtime = sandbox.stub().resolves(true);
        const evil = {
            ...catalog,
            runtimes: {
                ...catalog.runtimes,
                dotnet: { id: "dotnet", label: ".NET SDK", command: "dotnet --version && calc" },
            },
        };
        const rows: ReadyCheckRow[] = [];
        await runReadyCheck(
            {
                catalog: evil,
                target: { kind: "template", templateId: crm.id },
                item: crm,
                options: sqlAppCore.normalizeOptions(evil, crm, null),
                connections: [],
                only: ["runtime"],
            },
            probes({ runtime }),
            (row) => rows.push(row),
        );
        expect(runtime).to.not.have.been.called;
        expect(rows[0].status).to.equal("warning");
    });

    test("port 1433 when it is free", async () => {
        expect(await choosePort(probes({ isPortFree: async () => true }))).to.equal(1433);
    });
});

suite("SQL app database commands", () => {
    test("passwords travel in the environment, not the arguments", () => {
        const command = sqlcmdCommand(
            ContainerEngine.Podman,
            "sqlapp-x",
            { user: "sa", password: "Secret-Pass-1" },
            "SELECT 1;",
            { database: "appdb", env: { SQLAPP_APP_PASSWORD: "App-Pass-2" } },
        );
        expect(command.args.join(" ")).to.not.contain("Secret-Pass-1");
        expect(command.args.join(" ")).to.not.contain("App-Pass-2");
        expect(command.env).to.deep.equal({
            SQLCMDPASSWORD: "Secret-Pass-1",
            SQLAPP_APP_PASSWORD: "App-Pass-2",
        });
        expect(command.args).to.include.members(["--env", "SQLAPP_APP_PASSWORD", "-d", "appdb"]);
    });

    test("redact hides every secret", () => {
        expect(redact("login sa with Abc and Abcdef", ["Abc", "Abcdef"])).to.equal(
            "login sa with ****** and ******",
        );
    });
});

suite("SQL app build pipeline", () => {
    let sandbox: sinon.SinonSandbox;
    let root: string;

    setup(async () => {
        sandbox = sinon.createSandbox();
        stubTelemetry(sandbox);
        root = await fs.mkdtemp(path.join(os.tmpdir(), "sqlapp-test-"));
    });

    teardown(async () => {
        sandbox.restore();
        await fs.rm(root, { recursive: true, force: true });
    });

    function deps(overrides: Partial<PipelineDeps> = {}): PipelineDeps & { logLines: string[] } {
        const logLines: string[] = [];
        return {
            logLines,
            log: (line) => logLines.push(line),
            readBrief: async (p) => (p === crm.brief ? "# CRM brief\n" : undefined),
            isPortFree: async () => true,
            findFreePort: async () => 14331,
            saveContainerProfile: sandbox.stub().resolves("profile-1"),
            readConnectionForEnv: sandbox.stub().resolves({
                server: "contoso.database.windows.net",
                databaseName: "crm",
                user: "",
                entra: true,
            }),
            saveResume: sandbox.stub().resolves(),
            openFolder: sandbox.stub().resolves(),
            probeEngines: async () => [
                { engine: "docker", installed: false, running: false },
                { engine: "podman", installed: true, running: true },
            ],
            provisionContainer: sandbox.stub().resolves(),
            createAppDatabase: sandbox.stub().resolves(),
            freeContainerName: async (_engine, base) => base,
            ...overrides,
        };
    }

    test("a local build writes the files, the record and .env, then opens the folder", async () => {
        const folder = path.join(root, "northwind-crm");
        const d = deps();
        const updates: string[] = [];
        const pipeline = new BuildPipeline(
            {
                catalog,
                target: { kind: "template", templateId: crm.id },
                item: crm,
                options: sqlAppCore.normalizeOptions(catalog, crm, { businessName: "Northwind" }),
                folderPath: folder,
                port: 14330,
            },
            d,
            (_steps, status) => updates.push(status),
        );
        expect(await pipeline.run()).to.equal("done");
        expect(updates[updates.length - 1]).to.equal("done");
        expect(await fs.readFile(path.join(folder, "BRIEF.md"), "utf8")).to.equal("# CRM brief\n");
        expect(await fs.readFile(path.join(folder, ".gitignore"), "utf8")).to.contain(".env");
        const agents = await fs.readFile(path.join(folder, "AGENTS.md"), "utf8");
        expect(agents).to.contain("sqlapp-northwind-crm");

        const record = JSON.parse(
            await fs.readFile(path.join(folder, ".azuresql", "quickstart.json"), "utf8"),
        );
        expect(record.template.id).to.equal("crm-lite");
        expect(record.database).to.deep.include({
            target: "local",
            engine: "podman",
            containerName: "sqlapp-northwind-crm",
            port: 14330,
            databaseName: "appdb",
            connectionProfileId: "profile-1",
        });

        const env = await fs.readFile(path.join(folder, ".env"), "utf8");
        const password = /DB_PASSWORD=(.*)/.exec(env)![1];
        expect(password).to.have.length(20);
        // The password is in .env only: not in the record, not in the log.
        expect(JSON.stringify(record)).to.not.contain(password);
        expect(d.logLines.join("\n")).to.not.contain(password);

        const provision = d.provisionContainer as sinon.SinonStub;
        expect(provision).to.have.been.calledOnce;
        const saPassword = provision.firstCall.args[3] as string;
        expect(saPassword).to.have.length(24);
        expect(env).to.not.contain(saPassword);
        expect(d.saveResume as sinon.SinonStub).to.have.been.calledWith(folder);
        expect(d.openFolder as sinon.SinonStub).to.have.been.calledWith(folder);
    });

    test("a failed database step offers Try again, Show output and a free database", async () => {
        const folder = path.join(root, "crm");
        const provision = sandbox.stub();
        provision.onFirstCall().rejects(new Error("timeout"));
        provision.onSecondCall().resolves();
        const d = deps({ provisionContainer: provision });
        let last: { id: string; status: string; actions?: { id: string }[] }[] = [];
        const pipeline = new BuildPipeline(
            {
                catalog,
                target: { kind: "template", templateId: crm.id },
                item: crm,
                options: sqlAppCore.normalizeOptions(catalog, crm, null),
                folderPath: folder,
                port: 1433,
            },
            d,
            (steps) => (last = steps),
        );
        expect(await pipeline.run()).to.equal("failed");
        const failed = last.find((s) => s.status === "failed")!;
        expect(failed.id).to.equal("database");
        expect(failed.actions!.map((a) => a.id)).to.deep.equal([
            "retry",
            "showOutput",
            "useFreeDatabase",
        ]);
        expect(await pipeline.run("database")).to.equal("done");
        // The retry reuses the folder it created.
        expect(provision).to.have.been.calledTwice;
    });

    test("a non-empty folder is refused", async () => {
        const folder = path.join(root, "taken");
        await fs.mkdir(folder);
        await fs.writeFile(path.join(folder, "x.txt"), "x");
        const pipeline = new BuildPipeline(
            {
                catalog,
                target: { kind: "idea", idea: "A reading log" },
                item: undefined,
                options: {
                    start: "generate",
                    database: "local",
                    businessName: "",
                    addons: [],
                    stack: "",
                },
                folderPath: folder,
                port: 1433,
            },
            deps(),
            () => undefined,
        );
        expect(await pipeline.run()).to.equal("failed");
        expect(pipeline.steps[0].status).to.equal("failed");
    });

    test("an existing Entra database skips the container and writes .env without a password", async () => {
        const folder = path.join(root, "idea-app");
        const d = deps();
        const pipeline = new BuildPipeline(
            {
                catalog,
                target: { kind: "idea", idea: "A volunteer scheduler for a food bank" },
                item: undefined,
                options: {
                    start: "generate",
                    database: "existing",
                    businessName: "",
                    addons: [],
                    stack: "",
                },
                folderPath: folder,
                port: 0,
                connectionId: "conn-9",
            },
            d,
            () => undefined,
        );
        expect(await pipeline.run()).to.equal("done");
        expect(d.provisionContainer as sinon.SinonStub).to.not.have.been.called;
        const env = await fs.readFile(path.join(folder, ".env"), "utf8");
        expect(env).to.contain("Authentication=Active Directory Default");
        expect(env).to.not.contain("DB_PASSWORD");
        const record = JSON.parse(
            await fs.readFile(path.join(folder, ".azuresql", "quickstart.json"), "utf8"),
        );
        expect(record.template.mode).to.equal("idea");
        expect(record.database).to.deep.include({
            target: "existing",
            connectionProfileId: "conn-9",
            auth: "entra",
        });
        const brief = await fs.readFile(path.join(folder, "BRIEF.md"), "utf8");
        expect(brief).to.contain("> A volunteer scheduler for a food bank");
    });
});
