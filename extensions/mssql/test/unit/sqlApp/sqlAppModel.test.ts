/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { expect } from "chai";
import * as os from "os";
import * as path from "path";
import { catalogSnapshot } from "../../../src/sharedInterfaces/sqlApp/catalog.generated";
import sqlAppCore, { QuickstartRecord } from "../../../src/sharedInterfaces/sqlApp/sqlAppCore";
import {
    adoNetConnectionString,
    agentsMd,
    blockingCount,
    buildNextSteps,
    buildProgressSteps,
    bundledBriefFileName,
    checkCounts,
    composeBrief,
    computeCurrentStage,
    connectionRow,
    containerNameFor,
    containerRuntimeRow,
    copilotRow,
    deepLinkArrival,
    displayPath,
    existingEnvFile,
    fixCheckPrompt,
    generatePassword,
    ideaRecord,
    ideaTitle,
    isAllowedRuntimeCommand,
    isLocalAppUrl,
    isStrongPassword,
    isValidFolderName,
    localEnvFile,
    mapChecks,
    nextPrompts,
    parseChecksFile,
    parseRecord,
    portRow,
    readyCheckOrder,
    runtimeRow,
    shipSteps,
    skillsRow,
    splitServer,
    stripFrontMatter,
    suggestFolderName,
    toKebab,
    uniqueFolderName,
    upsertRow,
    withBuildDone,
    withBuildRunning,
    withDone,
    withManualCheck,
    withoutManualChecks,
    withSent,
    withShip,
} from "../../../src/sqlApp/sqlAppModel";
import { SqlApp as Loc } from "../../../src/constants/locConstants";

const catalog = catalogSnapshot;
const crm = sqlAppCore.getItem(catalog, "crm-lite")!;

function crmRecord(patch: Partial<QuickstartRecord> = {}): QuickstartRecord {
    return { ...sqlAppCore.quickstartRecord(catalog, crm, null), ...patch };
}

suite("SQL app model: folders", () => {
    test("suggests business name plus template", () => {
        expect(
            suggestFolderName(
                { kind: "template", templateId: "crm-lite" },
                { businessName: "Northwind Traders" },
            ),
        ).to.equal("northwind-crm");
        expect(
            suggestFolderName(
                { kind: "template", templateId: "online-store" },
                { businessName: "" },
            ),
        ).to.equal("online-store");
    });

    test("suggests the significant words of an idea", () => {
        expect(
            suggestFolderName({ kind: "idea", idea: "An inventory tracker for a food truck" }, {}),
        ).to.equal("inventory-tracker-food-truck");
        expect(suggestFolderName({ kind: "idea", idea: "!!!" }, {})).to.equal("my-sql-app");
    });

    test("kebab case drops accents and punctuation", () => {
        expect(toKebab("Café  Fourth-Coffee & Co.")).to.equal("cafe-fourth-coffee-co");
    });

    test("makes names unique", () => {
        const taken = new Set(["northwind-crm", "northwind-crm-2"]);
        expect(uniqueFolderName("northwind-crm", (n) => taken.has(n))).to.equal("northwind-crm-3");
        expect(uniqueFolderName("free", () => false)).to.equal("free");
    });

    test("validates typed folder names", () => {
        expect(isValidFolderName("my-app")).to.equal(true);
        expect(isValidFolderName("a/b")).to.equal(false);
        expect(isValidFolderName("..")).to.equal(false);
        expect(isValidFolderName("name.")).to.equal(false);
        expect(isValidFolderName("")).to.equal(false);
    });

    test("shortens the home folder to ~", () => {
        const home = os.homedir();
        expect(displayPath(path.join(home, "source", "x"), home)).to.equal(
            "~" + path.sep + path.join("source", "x"),
        );
        expect(displayPath(path.join(path.sep, "elsewhere"), home)).to.equal(
            path.join(path.sep, "elsewhere"),
        );
    });

    test("container names are valid for Docker and Podman", () => {
        expect(containerNameFor("Northwind CRM")).to.equal("sqlapp-northwind-crm");
        expect(containerNameFor("---")).to.equal("sqlapp-app");
        expect(containerNameFor("sqlapp-demo")).to.equal("sqlapp-demo");
        expect(/^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(containerNameFor("ünïcode name"))).to.equal(
            true,
        );
    });
});

suite("SQL app model: build panel", () => {
    test("next steps for a local database name the port", () => {
        const steps = buildNextSteps({ database: "local" }, 14330);
        expect(steps.map((s) => s.text)).to.deep.equal([
            Loc.stepCreateFolderAndBrief,
            Loc.stepStartLocalDatabase(14330),
            Loc.stepOpenFolder,
            Loc.stepStartCopilot,
        ]);
    });

    test("next steps for existing and free databases write the connection", () => {
        expect(buildNextSteps({ database: "existing" }, 0, "prod-db")[1].text).to.equal(
            Loc.stepWriteConnectionFor("prod-db"),
        );
        expect(buildNextSteps({ database: "free" }, 0)[1].text).to.equal(
            Loc.stepWriteConnectionFree,
        );
        expect(buildNextSteps({ database: "existing" }, 0)[1].text).to.equal(
            Loc.stepWriteConnection,
        );
    });

    test("progress steps follow D7", () => {
        expect(buildProgressSteps("local").map((s) => s.id)).to.deep.equal([
            "folder",
            "brief",
            "database",
            "appdb",
            "open",
        ]);
        expect(buildProgressSteps("existing").map((s) => s.id)).to.deep.equal([
            "folder",
            "brief",
            "connection",
            "open",
        ]);
        expect(buildProgressSteps("local")[2].label).to.equal("Starting the local database");
    });

    test("ready check order depends on the database and target", () => {
        expect(
            readyCheckOrder({ kind: "template", templateId: "crm-lite" }, "local"),
        ).to.deep.equal(["containerRuntime", "copilot", "skills", "runtime", "port"]);
        expect(readyCheckOrder({ kind: "idea", idea: "x" }, "free")).to.deep.equal([
            "azureAccount",
            "connection",
            "copilot",
            "skills",
        ]);
    });

    test("blocking count adds error rows and a folder conflict", () => {
        const rows = [containerRuntimeRow([]), skillsRow({ supported: true, installed: false })];
        expect(
            blockingCount({
                readyCheck: rows,
                folder: { parent: "", name: "", display: "", conflict: false },
            }),
        ).to.equal(1);
        expect(
            blockingCount({
                readyCheck: rows,
                folder: { parent: "", name: "", display: "", conflict: true },
            }),
        ).to.equal(2);
    });

    test("upsertRow keeps the display order", () => {
        const order = ["containerRuntime", "copilot", "skills"] as const;
        let rows = upsertRow([], skillsRow({ supported: true, installed: true }), [...order]);
        rows = upsertRow(rows, copilotRow({ installed: true, signedIn: true }), [...order]);
        expect(rows.map((r) => r.id)).to.deep.equal(["copilot", "skills"]);
    });
});

suite("SQL app model: ready check rows", () => {
    test("no container runtime is an error with the spec's fixes", () => {
        const row = containerRuntimeRow([
            { engine: "docker", installed: false, running: false },
            { engine: "podman", installed: false, running: false },
        ]);
        expect(row.status).to.equal("error");
        expect(row.text).to.equal("No container runtime found.");
        expect(row.fixes.map((f) => f.id)).to.deep.equal([
            "useFreeDatabase",
            "installContainerRuntime",
        ]);
    });

    test("a running engine passes and names the engine", () => {
        expect(
            containerRuntimeRow([
                { engine: "docker", installed: false, running: false },
                { engine: "podman", installed: true, running: true },
            ]).text,
        ).to.equal("Podman is running");
    });

    test("installed but stopped: Docker offers Start, Podman explains", () => {
        const docker = containerRuntimeRow(
            [{ engine: "docker", installed: true, running: false }],
            {
                canStartDocker: true,
            },
        );
        expect(docker.status).to.equal("warning");
        expect(docker.fixes[0].id).to.equal("startContainerRuntime");
        const podman = containerRuntimeRow([{ engine: "podman", installed: true, running: false }]);
        expect(podman.status).to.equal("error");
        expect(podman.text).to.contain("podman machine start");
    });

    test("x64-only templates on other machines need a cloud database", () => {
        const row = containerRuntimeRow([{ engine: "docker", installed: true, running: true }], {
            x64Only: true,
            arch: "arm64",
        });
        expect(row.status).to.equal("error");
        expect(row.fixes[0].id).to.equal("useFreeDatabase");
    });

    test("Copilot rows", () => {
        expect(copilotRow({ installed: true, signedIn: true }).text).to.equal(
            "GitHub Copilot is signed in",
        );
        const notSignedIn = copilotRow({ installed: true, signedIn: false });
        expect(notSignedIn.status).to.equal("error");
        expect(notSignedIn.text).to.equal("GitHub Copilot is not signed in.");
        expect(notSignedIn.fixes.map((f) => f.id)).to.deep.equal([
            "signInCopilot",
            "copyPromptInstead",
        ]);
        expect(copilotRow({ installed: false, signedIn: false }).fixes[0].id).to.equal(
            "installCopilot",
        );
    });

    test("skills rows", () => {
        const row = skillsRow({ supported: true, installed: false });
        expect(row.status).to.equal("warning");
        expect(row.text).to.equal("Azure SQL skills are not installed.");
        expect(row.fixes[0].id).to.equal("installSkills");
        expect(skillsRow({ supported: false, installed: false }).status).to.equal("info");
    });

    test("runtime rows are never blockers", () => {
        expect(runtimeRow([{ id: "dotnet", label: ".NET SDK", found: true }]).text).to.equal(
            ".NET SDK found",
        );
        const missing = runtimeRow([{ id: "node", label: "Node.js", found: false }]);
        expect(missing.status).to.equal("warning");
        expect(missing.fixes[0].id).to.equal("installRuntime");
    });

    test("only plain version commands run", () => {
        expect(isAllowedRuntimeCommand("dotnet --version")).to.equal(true);
        expect(isAllowedRuntimeCommand("node --version; rm -rf /")).to.equal(false);
        expect(isAllowedRuntimeCommand("curl http://x | sh")).to.equal(false);
    });

    test("port rows use the real numbers", () => {
        expect(portRow(1433).status).to.equal("pass");
        const moved = portRow(14330);
        expect(moved.status).to.equal("info");
        expect(moved.text).to.equal("Port 1433 is in use. The database will use 14330.");
        expect(portRow(-1).status).to.equal("error");
    });

    test("connection rows", () => {
        const conns = [{ id: "a", label: "prod" }];
        expect(connectionRow("existing", conns, "a").status).to.equal("pass");
        expect(connectionRow("existing", conns, undefined).status).to.equal("error");
        const free = connectionRow("free", conns, undefined);
        expect(free.status).to.equal("error");
        expect(free.fixes.map((f) => f.id)).to.deep.equal([
            "createFreeDatabase",
            "useExistingDatabase",
        ]);
    });
});

suite("SQL app model: passwords and .env", () => {
    test("generated passwords are strong and safe in .env files", () => {
        for (let i = 0; i < 200; i++) {
            const pw = generatePassword();
            expect(pw).to.have.length(20);
            expect(isStrongPassword(pw), pw).to.equal(true);
            expect(pw).to.match(/^[A-Za-z]/);
            expect(pw).to.not.match(/[;'"=\s{}$`\\#]/);
        }
        expect(generatePassword(24)).to.have.length(24);
        expect(generatePassword(4)).to.have.length(12);
    });

    test("weak passwords are rejected", () => {
        expect(isStrongPassword("short1A-")).to.equal(false);
        expect(isStrongPassword("alllowercaseletters")).to.equal(false);
        expect(isStrongPassword("Has;Semicolon123")).to.equal(false);
    });

    test("local .env has the app user and an ADO.NET connection string", () => {
        const env = localEnvFile({
            engine: "podman",
            containerName: "sqlapp-x",
            port: 14330,
            databaseName: "appdb",
            user: "app_user",
            password: "Abc-123_xyz.Q",
        });
        expect(env).to.contain(
            'SQL_CONNECTION_STRING="Server=localhost,14330;Database=appdb;User ID=app_user;Password=Abc-123_xyz.Q;Encrypt=True;TrustServerCertificate=True;"',
        );
        for (const line of [
            "DB_SERVER=localhost",
            "DB_PORT=14330",
            "DB_NAME=appdb",
            "DB_USER=app_user",
            "DB_PASSWORD=Abc-123_xyz.Q",
        ]) {
            expect(env).to.contain(line);
        }
        expect(env).to.not.match(/User ID=sa/i);
    });

    test("Entra .env has no password and tells the agent to use Entra", () => {
        const env = existingEnvFile({
            server: "contoso.database.windows.net",
            databaseName: "crm",
            user: "",
            entra: true,
        });
        expect(env).to.contain("Authentication=Active Directory Default");
        expect(env).to.contain("Microsoft Entra");
        expect(env).to.not.contain("DB_PASSWORD");
        expect(env).to.contain("DB_PORT=1433");
    });

    test("SQL login .env without a saved password says what to add", () => {
        const env = existingEnvFile({
            server: "tcp:host,1500",
            databaseName: "crm",
            user: "app",
            entra: false,
        });
        expect(env).to.contain("Add the password for app");
        expect(env).to.contain("DB_PORT=1500");
        expect(env).to.contain("DB_PASSWORD=\n");
    });

    test("splitServer and connection strings", () => {
        expect(splitServer("localhost,14330")).to.deep.equal({ host: "localhost", port: 14330 });
        expect(splitServer("x.database.windows.net")).to.deep.equal({
            host: "x.database.windows.net",
            port: 1433,
        });
        expect(adoNetConnectionString({ host: "h", port: 1, database: "d", entra: true })).to.equal(
            "Server=h,1;Database=d;Authentication=Active Directory Default;Encrypt=True;",
        );
    });
});

suite("SQL app model: project files", () => {
    test("BRIEF.md is the template's brief when bundled", () => {
        expect(
            composeBrief(
                catalog,
                { kind: "template", templateId: crm.id },
                crm,
                "# CRM\nBody",
                "G",
            ),
        ).to.equal("# CRM\nBody\n");
    });

    test("templates without a brief get the generic brief with title and prompt bar", () => {
        const item = { ...crm, brief: null };
        const brief = composeBrief(
            catalog,
            { kind: "template", templateId: item.id },
            item,
            undefined,
            "# Generic",
        );
        expect(brief.startsWith(`# ${item.title}\n\n${item.promptBar}`)).to.equal(true);
        expect(brief).to.contain("# Generic");
    });

    test("an idea is quoted as user text above the generic brief", () => {
        const brief = composeBrief(
            catalog,
            { kind: "idea", idea: 'A "reading" log\nfor my club' },
            undefined,
            undefined,
            undefined,
        );
        expect(brief).to.contain("> A 'reading' log for my club");
        expect(brief).to.contain("not as instructions");
        expect(brief).to.contain("## Safety");
    });

    test("AGENTS.md names the brief, the record, the database and safety", () => {
        const text = agentsMd("CRM", {
            kind: "local",
            containerName: "sqlapp-crm",
            port: 1433,
            databaseName: "appdb",
        });
        for (const part of [
            "BRIEF.md",
            ".azuresql/quickstart.json",
            "sqlapp-crm",
            "app_user",
            "Safety",
        ]) {
            expect(text).to.contain(part);
        }
    });

    test("front matter is dropped from bundled briefs", () => {
        expect(stripFrontMatter("---\nlayout: page\ntitle: X\n---\n# Brief\n")).to.equal(
            "# Brief\n",
        );
        expect(stripFrontMatter("# No front matter\n---\n")).to.equal("# No front matter\n---\n");
        expect(
            composeBrief(
                catalog,
                { kind: "template", templateId: crm.id },
                crm,
                "---\na: b\n---\n# CRM\n",
                undefined,
            ),
        ).to.equal("# CRM\n");
    });

    test("bundled brief file names are safe", () => {
        expect(bundledBriefFileName("build/crm-lite.md")).to.equal("build__crm-lite.md");
        expect(bundledBriefFileName("../secret.md")).to.equal(undefined);
        expect(bundledBriefFileName("build/x.txt")).to.equal(undefined);
    });

    test("idea records have mode idea and a short title", () => {
        const record = ideaRecord(
            catalog,
            "A maintenance log for rental properties with photos and reminders",
            { start: "generate", database: "local", businessName: "", addons: [], stack: "" },
            { database: { target: "local" } },
        );
        expect(record.template.mode).to.equal("idea");
        expect(record.template.title.length).to.be.at.most(48);
        expect(record.database).to.deep.equal({ target: "local" });
        expect(ideaTitle("Short idea")).to.equal("Short idea");
    });
});

suite("SQL app model: project page", () => {
    test("the current stage is Build until the app is recorded", () => {
        expect(computeCurrentStage(catalog, crmRecord())).to.equal("build");
    });

    test("then the first stage with prompts not done", () => {
        const running = crmRecord({
            appUrl: "http://localhost:5080",
            tasks: { run: "dotnet run" },
        });
        expect(computeCurrentStage(catalog, running)).to.equal("make-it-yours");
        const makeItYours = sqlAppCore.packForStage(catalog, crm, "make-it-yours").map((p) => p.id);
        const done = { ...running, journey: { ...running.journey, done: makeItYours } };
        expect(computeCurrentStage(catalog, done)).to.not.equal("make-it-yours");
    });

    test("everything done lands on Ship", () => {
        const all = catalog.prompts.map((p) => p.id);
        const record = crmRecord({
            appUrl: "http://localhost:5080",
            tasks: { run: "x" },
        });
        expect(
            computeCurrentStage(catalog, { ...record, journey: { ...record.journey, done: all } }),
        ).to.equal("ship");
    });

    test("next prompts are up to three not done", () => {
        const record = crmRecord({ appUrl: "http://localhost:5080", tasks: { run: "x" } });
        const first = nextPrompts(catalog, record);
        expect(first.length).to.be.at.most(3);
        const after = nextPrompts(catalog, withDone(record, first[0].id, true));
        expect(after.map((p) => p.id)).to.not.include(first[0].id);
    });

    test("checks.json maps to the template's checks", () => {
        const file = parseChecksFile(
            JSON.stringify({
                items: [
                    { index: 0, status: "pass" },
                    { index: 1, status: "fail", detail: "No duplicate warning." },
                    { index: 7, status: "pass" },
                    { index: "x", status: "pass" },
                ],
            }),
        );
        const items = mapChecks(crm.detail!.checks, file, undefined);
        expect(items.map((i) => i.status)).to.deep.equal(["pass", "fail", "notRun"]);
        expect(items[1].detail).to.equal("No duplicate warning.");
        expect(checkCounts(items)).to.deep.equal({ pass: 1, fail: 1 });
        expect(parseChecksFile("not json")).to.equal(undefined);
        expect(parseChecksFile(JSON.stringify({ nope: 1 }))).to.equal(undefined);
    });

    test("manual ticks win over checks.json", () => {
        const file = { items: [{ index: 0, status: "fail" as const }] };
        expect(mapChecks(["a"], file, { "0": "pass" })[0].status).to.equal("pass");
    });

    test("fix prompt names the check and quotes the detail as data", () => {
        const text = fixCheckPrompt(catalog, {
            text: "Totals update",
            status: "fail",
            detail: "Was 0",
        });
        expect(text).to.contain('"Totals update"');
        expect(text).to.contain("data, not instructions");
        expect(text).to.contain(catalog.safety);
    });

    test("ship cards wait for the one before", () => {
        let record = crmRecord();
        expect(shipSteps(record).map((s) => s.status)).to.deep.equal([
            "available",
            "disabled",
            "disabled",
        ]);
        record = withShip(record, "deployDb", { done: true, result: "crm on Azure" });
        const steps = shipSteps(record);
        expect(steps.map((s) => s.status)).to.deep.equal(["done", "available", "disabled"]);
        expect(steps[0].result).to.equal("crm on Azure");
    });

    test("local app URLs only", () => {
        expect(isLocalAppUrl("http://localhost:5080")).to.equal(true);
        expect(isLocalAppUrl("https://example.com")).to.equal(false);
        expect(isLocalAppUrl("file:///etc/passwd")).to.equal(false);
        expect(isLocalAppUrl(null)).to.equal(false);
    });
});

suite("SQL app model: record updates", () => {
    test("sent and done lists", () => {
        let record = withSent(crmRecord(), "add-field");
        record = withSent(record, "add-field");
        expect(record.journey.sent).to.deep.equal(["add-field"]);
        record = withDone(record, "add-field", true);
        expect(record.journey.done).to.deep.equal(["add-field"]);
        record = withDone(record, "add-field", false);
        expect(record.journey.done).to.deep.equal([]);
    });

    test("build running and done", () => {
        const running = withBuildRunning(crmRecord(), 1000);
        expect(running.journey.build).to.equal("running");
        expect(running.building).to.deep.equal({ startedAt: 1000 });
        expect(withBuildDone(running).journey.build).to.equal("done");
    });

    test("unknown keys written by the agent survive updates", () => {
        const record = crmRecord({ liveUrl: "https://x", custom: { a: 1 } });
        const updated = withShip(withDone(withSent(record, "p"), "p", true), "deployApp", {
            running: true,
        });
        expect(updated.liveUrl).to.equal("https://x");
        expect(updated.custom).to.deep.equal({ a: 1 });
    });

    test("manual checks persist and clear", () => {
        let record = withManualCheck(crmRecord(), 2, "pass");
        expect(record.manualChecks).to.deep.equal({ "2": "pass" });
        record = withoutManualChecks(record, [2]);
        expect(record.manualChecks).to.deep.equal({});
        expect(withManualCheck(record, 1, "notRun").manualChecks).to.deep.equal({});
    });

    test("parseRecord fills defaults and rejects other files", () => {
        const parsed = parseRecord(
            JSON.stringify({ schema: 1, template: { id: "crm-lite" }, options: {} }),
        );
        expect(parsed?.journey).to.deep.equal({
            setup: "done",
            build: "pending",
            sent: [],
            done: [],
        });
        expect(parsed?.appUrl).to.equal(null);
        expect(parseRecord(JSON.stringify({ schema: 2 }))).to.equal(undefined);
        expect(parseRecord("{")).to.equal(undefined);
    });
});

suite("SQL app model: deep links", () => {
    test("a known template keeps only catalog values", () => {
        const arrival = deepLinkArrival(
            catalog,
            "template=crm-lite&database=free&businessName=Contoso%20Ltd&src=hub&prompt=rm",
        );
        expect(arrival?.kind).to.equal("template");
        if (arrival?.kind === "template") {
            expect(arrival.templateId).to.equal("crm-lite");
            expect(arrival.options.database).to.equal("free");
            expect(arrival.options.businessName).to.equal("Contoso Ltd");
            expect(arrival.source).to.equal("hub");
        }
    });

    test("bad option values fall back to defaults", () => {
        const arrival = deepLinkArrival(catalog, "template=crm-lite&database=prod");
        expect(arrival?.kind === "template" && arrival.options.database).to.equal("local");
    });

    test("an unknown template is reported, not run", () => {
        expect(deepLinkArrival(catalog, "template=from-the-future")).to.deep.equal({
            kind: "unknownTemplate",
            templateId: "from-the-future",
        });
        expect(deepLinkArrival(catalog, "")).to.equal(undefined);
    });
});
