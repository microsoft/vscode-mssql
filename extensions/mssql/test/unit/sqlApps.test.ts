/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import * as vscode from "vscode";
import * as sinon from "sinon";
import sinonChai from "sinon-chai";
import * as chai from "chai";
import { expect } from "chai";

import { SqlApps as Loc } from "../../src/constants/locConstants";
import { SqlAppsCatalog, toAppCard } from "../../src/sqlApps/sqlAppsCatalog";
import {
    addedSqlAppsStateKey,
    sqlAppsDefaultLocationSetting,
    SqlAppsCommand,
} from "../../src/sqlApps/sqlAppsConstants";
import {
    SqlAppDetailTreeItem,
    SqlAppsTreeProvider,
    SqlAppTreeItem,
} from "../../src/sqlApps/sqlAppsTreeProvider";
import { detectSqlAppAgents } from "../../src/sqlApps/sqlAppsAgents";
import { stubExtensionContext } from "./utils";

chai.use(sinonChai);

interface AppSpec {
    name: string;
    stack: string;
    online?: { host: string; url: string };
    /** Writes a local run state whose UI process is this test process, so it counts as running. */
    running?: boolean;
}

function writeApp(parent: string, spec: AppSpec): string {
    const dir = path.join(parent, spec.name);
    fs.mkdirSync(path.join(dir, ".sqlapps"), { recursive: true });
    fs.writeFileSync(
        path.join(dir, "sqlapp.json"),
        JSON.stringify({
            name: spec.name,
            stack: spec.stack,
            ports: { ui: 5173 },
            online: spec.online,
        }),
    );
    if (spec.running) {
        fs.writeFileSync(
            path.join(dir, ".sqlapps", "local-state.json"),
            JSON.stringify({ uiPid: process.pid, uiPort: 5174 }),
        );
    }
    return dir;
}

suite("SQL Apps", () => {
    let sandbox: sinon.SinonSandbox;
    let root: string;
    let appsFolder: string;
    let elsewhere: string;
    let globalState: Map<string, unknown>;
    let catalog: SqlAppsCatalog;

    setup(() => {
        sandbox = sinon.createSandbox();
        root = fs.mkdtempSync(path.join(os.tmpdir(), "mssql-sqlapps-"));
        appsFolder = path.join(root, "apps");
        elsewhere = path.join(root, "elsewhere");
        fs.mkdirSync(appsFolder);
        fs.mkdirSync(elsewhere);

        const realGetConfiguration = vscode.workspace.getConfiguration;
        sandbox.stub(vscode.workspace, "getConfiguration").callsFake((section?: string) => {
            const config = realGetConfiguration(section);
            return {
                ...config,
                get: <T>(key: string, defaultValue?: T) =>
                    (key === sqlAppsDefaultLocationSetting
                        ? appsFolder
                        : config.get(key, defaultValue)) as T,
            } as vscode.WorkspaceConfiguration;
        });

        globalState = new Map();
        const context = stubExtensionContext(sandbox);
        (context.globalState.get as sinon.SinonStub).callsFake((key: string, fallback: unknown) =>
            globalState.has(key) ? globalState.get(key) : fallback,
        );
        (context.globalState.update as sinon.SinonStub).callsFake(
            async (key: string, value: unknown) => {
                globalState.set(key, value);
            },
        );
        catalog = new SqlAppsCatalog(context);
    });

    teardown(() => {
        catalog.dispose();
        sandbox.restore();
        fs.rmSync(root, { recursive: true, force: true });
    });

    test("lists the apps in the apps folder with localized status", () => {
        writeApp(appsFolder, {
            name: "support-desk",
            stack: "fabric-rayfin",
            online: { host: "fabric-rayfin", url: "https://support.fabricapps.net" },
        });
        writeApp(appsFolder, { name: "timesheets", stack: "react-vite" });
        writeApp(appsFolder, { name: "expenses", stack: "react-vite", running: true });

        const cards = catalog.listApps().map(toAppCard);

        expect(cards.map((c) => [c.name, c.stackLabel, c.statusKind, c.statusLabel])).to.deep.equal(
            [
                ["expenses", Loc.stackReactDab, "running", Loc.statusRunning],
                ["support-desk", Loc.stackRayfin, "online", Loc.hostFabric],
                ["timesheets", Loc.stackReactDab, "local", Loc.statusLocal],
            ],
        );
    });

    test("uses ~/SqlApps when the location setting is empty", () => {
        appsFolder = "";
        expect(catalog.appsFolder).to.equal(path.join(os.homedir(), "SqlApps"));
    });

    test("adds and removes apps from outside the apps folder", async () => {
        const outside = writeApp(elsewhere, { name: "inventory", stack: "react-vite" });
        const changed = sandbox.spy();
        catalog.onDidChange(changed);

        const added = await catalog.addApp(outside);
        expect(added.app?.name).to.equal("inventory");
        expect(added.alreadyListed).to.equal(false);
        expect(catalog.listApps().map((a) => a.name)).to.deep.equal(["inventory"]);
        expect(catalog.isAddedApp(outside)).to.equal(true);
        expect(changed).to.have.been.called;

        expect((await catalog.addApp(outside)).alreadyListed).to.equal(true);
        expect(globalState.get(addedSqlAppsStateKey)).to.have.length(1);

        await catalog.removeApp(outside);
        expect(catalog.listApps()).to.deep.equal([]);
        expect(fs.existsSync(outside), "removing only forgets the app").to.equal(true);
    });

    test("does not add folders that are not apps", async () => {
        const result = await catalog.addApp(elsewhere);
        expect(result.app).to.equal(undefined);
        expect(globalState.has(addedSqlAppsStateKey)).to.equal(false);
    });

    test("tree shows apps with their local, online, and folder details", () => {
        writeApp(appsFolder, {
            name: "support-desk",
            stack: "fabric-rayfin",
            online: { host: "fabric-rayfin", url: "https://support.fabricapps.net" },
        });
        writeApp(appsFolder, { name: "timesheets", stack: "react-vite", running: true });
        const provider = new SqlAppsTreeProvider(catalog);

        const apps = provider.getChildren() as SqlAppTreeItem[];
        expect(apps.map((a) => [a.label, a.description, a.contextValue])).to.deep.equal([
            ["support-desk", Loc.hostFabric, "sqlApp online"],
            ["timesheets", Loc.statusRunning, "sqlApp running"],
        ]);

        const [local, online, folder] = provider.getChildren(apps[0]) as SqlAppDetailTreeItem[];
        expect(local.description).to.equal(Loc.localNotRunning);
        expect(local.command).to.equal(undefined);
        expect(online.description).to.equal(
            Loc.onlineDeployed(Loc.hostFabric, "https://support.fabricapps.net"),
        );
        expect(online.command?.command).to.equal(SqlAppsCommand.openAppUrl);
        expect(online.command?.arguments).to.deep.equal(["https://support.fabricapps.net"]);
        expect(folder.command?.command).to.equal(SqlAppsCommand.revealApp);

        const [runningLocal] = provider.getChildren(apps[1]) as SqlAppDetailTreeItem[];
        expect(runningLocal.description).to.equal(Loc.localRunning("http://localhost:5174"));
        expect(runningLocal.command?.arguments).to.deep.equal(["http://localhost:5174"]);
        provider.dispose();
    });

    test("marks added apps so they can be removed from the list", async () => {
        await catalog.addApp(writeApp(elsewhere, { name: "inventory", stack: "react-vite" }));
        const provider = new SqlAppsTreeProvider(catalog);
        const [app] = provider.getChildren() as SqlAppTreeItem[];
        expect(app.contextValue).to.equal("sqlApp added");
        provider.dispose();
    });

    test("detects agents from their extension or their command-line tool", async () => {
        const agents = await detectSqlAppAgents({
            hasExtension: (id) => id === "GitHub.copilot-chat",
            isOnPath: async (command) => command === "claude",
        });

        expect(agents).to.deep.equal([
            { id: "copilot", available: true },
            { id: "copilotCli", available: false },
            { id: "claudeCode", available: true },
            { id: "codex", available: false },
        ]);
    });

    test("reports agents as not installed when nothing is found", async () => {
        const agents = await detectSqlAppAgents({
            hasExtension: () => false,
            isOnPath: async () => false,
        });
        expect(agents.every((a) => !a.available)).to.equal(true);
    });
});
