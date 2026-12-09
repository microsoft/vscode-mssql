/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { execFileSync } from "child_process";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import * as vscode from "vscode";
import * as sinon from "sinon";
import sinonChai from "sinon-chai";
import * as chai from "chai";
import { expect } from "chai";
import { snapshotWorkingTree, type SqlAppConfig } from "sql-apps";

import { SqlApps as Loc } from "../../src/constants/locConstants";
import {
    ConnectionNode,
    ICON_DATABASE_DISCONNECTED,
} from "../../src/objectExplorer/nodes/connectionNode";
import { ObjectExplorerUtils } from "../../src/objectExplorer/objectExplorerUtils";
import { localDatabaseProfile, sqlAppProfileId } from "../../src/sqlApps/sqlAppDatabases";
import { appStatus, SqlAppsCatalog, stackLabel } from "../../src/sqlApps/sqlAppsCatalog";
import {
    addedSqlAppsStateKey,
    deletionsKey,
    sqlAppsDefaultLocationSetting,
    SqlAppsCommand,
} from "../../src/sqlApps/sqlAppsConstants";
import {
    deletionParts,
    deletionSteps,
    SqlAppDeletions,
    SqlAppDeletionServices,
} from "../../src/sqlApps/sqlAppDeletion";
import { isInsideFolder } from "../../src/sqlApps/sqlAppsFeature";
import {
    SqlAppCloudAppTreeItem,
    SqlAppCloudTreeItem,
    SqlAppFolderTreeItem,
    SqlAppLocalAppTreeItem,
    SqlAppLocalTreeItem,
    SqlAppsBehindDecorations,
    SqlAppsTreeProvider,
    SqlAppTreeItem,
} from "../../src/sqlApps/sqlAppsTreeProvider";
import { detectSqlAppAgents } from "../../src/sqlApps/sqlAppsAgents";
import { suggestSqlAppName, timelineMeasurements } from "../../src/sqlApps/sqlAppBuildRecord";
import {
    pageTables,
    pendingChanges,
    stepTimesOf,
} from "../../src/sqlApps/sqlAppBuildWebviewController";
import { SqlAppBuildTracker, SqlAppRunLogReader } from "../../src/sqlApps/sqlAppBuildTracker";
import { buildAgentInstructions } from "../../src/sqlApps/sqlAppsAgentLauncher";
import {
    allows,
    deviceCodePrompt,
    useDeviceCodeSignIn,
    withBrokerOff,
} from "../../src/sqlApps/sqlAppCloudSignIn";
import {
    SqlAppDeployPanelModel,
    SqlAppDeployPanelServices,
} from "../../src/sqlApps/sqlAppDeployPanel";
import { initializeIconUtils, stubExtensionContext } from "./utils";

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

/** Git writes read-only object files, which fs.rmSync cannot remove on Windows in VS Code. */
function removeFolder(dir: string): void {
    const makeWritable = (folder: string) => {
        for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
            const child = path.join(folder, entry.name);
            if (entry.isDirectory()) {
                makeWritable(child);
            } else {
                fs.chmodSync(child, 0o666);
            }
        }
    };
    makeWritable(dir);
    // Watchers and Object Explorer may still be writing for a moment after a test.
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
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
        removeFolder(root);
    });

    test("lists the apps in the apps folder with localized status", () => {
        writeApp(appsFolder, {
            name: "support-desk",
            stack: "fabric-rayfin",
            online: { host: "fabric-rayfin", url: "https://support.fabricapps.net" },
        });
        writeApp(appsFolder, { name: "timesheets", stack: "react-vite" });
        writeApp(appsFolder, { name: "expenses", stack: "react-vite", running: true });

        const rows = catalog.listApps().map((app) => {
            const status = appStatus(app);
            return [app.name, stackLabel(app.stack), status.kind, status.label];
        });

        expect(rows).to.deep.equal([
            ["expenses", Loc.stackReactDab, "running", Loc.statusRunning],
            ["support-desk", Loc.stackRayfin, "online", Loc.hostFabric],
            ["timesheets", Loc.stackReactDab, "local", Loc.statusLocal],
        ]);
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

    test("tree shows each app on this machine, online, and its folder", async () => {
        writeApp(appsFolder, {
            name: "support-desk",
            stack: "fabric-rayfin",
            online: { host: "fabric-rayfin", url: "https://support.fabricapps.net" },
        });
        writeApp(appsFolder, { name: "timesheets", stack: "react-vite", running: true });
        const provider = new SqlAppsTreeProvider(catalog);

        const apps = (await provider.getChildren()) as SqlAppTreeItem[];
        expect(apps.map((a) => [a.label, a.description, a.contextValue])).to.deep.equal([
            ["support-desk", Loc.hostFabric, "sqlApp online"],
            ["timesheets", Loc.statusRunning, "sqlApp running"],
        ]);

        // In the spec's order: Folder, Local, then Azure or Fabric.
        const [folder, local, fabric] = await provider.getChildren(apps[0]);
        expect(folder).to.be.instanceOf(SqlAppFolderTreeItem);
        expect([folder.label, folder.contextValue, folder.command]).to.deep.equal([
            Loc.folderLabel,
            "sqlAppFolder",
            undefined,
        ]);
        expect(local).to.be.instanceOf(SqlAppLocalTreeItem);
        expect([local.label, local.description, local.contextValue]).to.deep.equal([
            Loc.localLabel,
            Loc.localNotRunning,
            "sqlAppLocal stopped",
        ]);
        expect(fabric).to.be.instanceOf(SqlAppCloudTreeItem);
        expect([fabric.label, fabric.description, fabric.contextValue]).to.deep.equal([
            Loc.cloudFabric,
            Loc.cloudLive,
            "sqlAppCloud live deletable url",
        ]);
        // Without Object Explorer there is no database row, only the online app.
        const [onlineApp] = await provider.getChildren(fabric);
        expect(onlineApp).to.be.instanceOf(SqlAppCloudAppTreeItem);
        expect([onlineApp.description, onlineApp.contextValue]).to.deep.equal([
            "https://support.fabricapps.net",
            "sqlAppCloudApp live url deletable",
        ]);

        const [, runningLocal, azure] = await provider.getChildren(apps[1]);
        expect([runningLocal.description, runningLocal.contextValue]).to.deep.equal([
            Loc.statusRunning,
            "sqlAppLocal running",
        ]);
        const [localApp] = await provider.getChildren(runningLocal);
        expect(localApp).to.be.instanceOf(SqlAppLocalAppTreeItem);
        expect([localApp.description, localApp.contextValue]).to.deep.equal([
            Loc.localRunning("http://localhost:5174"),
            "sqlAppLocalApp running url",
        ]);
        expect(localApp.command?.arguments).to.deep.equal(["http://localhost:5174"]);
        expect([azure.label, azure.description, azure.contextValue]).to.deep.equal([
            Loc.cloudAzure,
            Loc.onlineNotDeployed,
            "sqlAppCloud notDeployed",
        ]);
        expect(azure.collapsibleState).to.equal(vscode.TreeItemCollapsibleState.None);
        provider.dispose();
    });

    test("tree has no online row for an app planned for this machine only", async () => {
        const dir = writeApp(appsFolder, { name: "notes", stack: "react-vite" });
        fs.writeFileSync(
            path.join(dir, ".sqlapps", "build.json"),
            JSON.stringify({ version: 1, prompt: "Notes", deployTarget: "local" }),
        );
        const provider = new SqlAppsTreeProvider(catalog);
        const [app] = await provider.getChildren();
        const children = await provider.getChildren(app);
        expect(children.map((c) => c.label)).to.deep.equal([Loc.folderLabel, Loc.localLabel]);
        provider.dispose();
    });

    test("tree marks the online app when files changed since the deploy", async () => {
        // Outside the watched apps folder: a Git repository floods the watcher, which can still
        // hold the folder when the test removes it.
        const dir = writeApp(elsewhere, { name: "orders", stack: "react-vite" });
        fs.writeFileSync(path.join(dir, ".gitignore"), ".sqlapps/\n");
        execFileSync("git", ["init", "-q"], { cwd: dir });
        const tree = snapshotWorkingTree(dir)!;
        const config = JSON.parse(fs.readFileSync(path.join(dir, "sqlapp.json"), "utf8"));
        config.online = {
            host: "container-apps",
            region: "westus",
            url: "https://orders.example",
            resourceGroup: "rg-sqlapps-orders",
            lastDeployedTree: tree,
        };
        fs.writeFileSync(path.join(dir, "sqlapp.json"), JSON.stringify(config));
        await catalog.addApp(dir);
        const provider = new SqlAppsTreeProvider(catalog);
        const [app] = await provider.getChildren();

        let [, , azure] = await provider.getChildren(app);
        expect([azure.description, azure.contextValue]).to.deep.equal([
            Loc.cloudUpToDate,
            "sqlAppCloud live deletable url",
        ]);

        fs.writeFileSync(path.join(dir, "Orders.tsx"), "export {};\n");
        fs.writeFileSync(path.join(dir, "Customers.tsx"), "export {};\n");
        [, , azure] = await provider.getChildren(app);
        expect([azure.description, azure.contextValue]).to.deep.equal([
            Loc.cloudChangesNotOnline(2),
            "sqlAppCloud live behind deletable url",
        ]);
        const decoration = new SqlAppsBehindDecorations().provideFileDecoration(azure.resourceUri!);
        expect(decoration?.badge).to.equal("2");
        provider.dispose();
    });

    test("tree shows the databases through Object Explorer", async () => {
        initializeIconUtils();
        const dir = writeApp(appsFolder, { name: "stock", stack: "react-vite" });
        const config = JSON.parse(fs.readFileSync(path.join(dir, "sqlapp.json"), "utf8"));
        config.databaseName = "sqlapp_stock";
        config.online = {
            host: "app-service-builder",
            region: "westus",
            url: "https://stock.example",
            sqlServerFqdn: "sqlsrv-stock.database.windows.net",
        };
        fs.writeFileSync(path.join(dir, "sqlapp.json"), JSON.stringify(config));

        const refreshed = new vscode.EventEmitter<unknown>();
        const tables = new vscode.TreeItem("Tables");
        const objectExplorer = {
            onDidChangeTreeData: refreshed.event,
            getChildren: sandbox.stub().resolves([tables]),
            track: sandbox.spy(),
            disconnect: sandbox.stub().resolves(),
        };
        const cloudProfile = sandbox.stub().callsFake(async () => {
            const profile = localDatabaseProfile(dir, config, {
                saPassword: "x",
                port: 1,
                image: "",
            })!;
            return Object.assign(profile, {
                id: "cloud",
                server: "sqlsrv-stock.database.windows.net",
                containerName: undefined,
            });
        });
        const provider = new SqlAppsTreeProvider(catalog, {
            objectExplorer,
            localCredentials: () => ({ saPassword: "Secret1!", port: 14330, image: "" }),
            cloudProfile,
        });
        const [app] = await provider.getChildren();
        const [, local, azure] = await provider.getChildren(app);
        expect(local.collapsibleState).to.equal(vscode.TreeItemCollapsibleState.Collapsed);
        expect(azure.collapsibleState).to.equal(vscode.TreeItemCollapsibleState.Collapsed);

        const [, localDb] = (await provider.getChildren(local)) as ConnectionNode[];
        // A database icon, not the container icon Object Explorer gives container databases.
        expect(provider.getTreeItem(localDb).iconPath).to.deep.equal(
            ObjectExplorerUtils.iconPath(ICON_DATABASE_DISCONNECTED),
        );
        expect([localDb.label, localDb.description]).to.deep.equal([
            "sqlapp_stock",
            "sqlapps-local-sql",
        ]);
        expect(localDb.connectionProfile.server).to.equal("localhost,14330");
        expect(localDb.connectionProfile.containerName).to.equal("sqlapps-local-sql");
        expect(localDb.connectionProfile.id).to.equal(sqlAppProfileId(dir, "local"));
        // The same node comes back, so its Object Explorer session survives refreshes.
        expect((await provider.getChildren(local))[1]).to.equal(localDb);

        // Disconnecting clears the password; opening the database again sets it.
        localDb.connectionProfile.password = "";
        expect(await provider.getChildren(localDb)).to.deep.equal([tables]);
        expect(objectExplorer.track).to.have.been.calledWith(localDb);
        expect(localDb.connectionProfile.password).to.equal("Secret1!");

        const [cloudDb, onlineApp] = (await provider.getChildren(azure)) as ConnectionNode[];
        expect(onlineApp).to.be.instanceOf(SqlAppCloudAppTreeItem);
        expect([cloudDb.label, cloudDb.description]).to.deep.equal([
            "sqlapp_stock",
            "sqlsrv-stock",
        ]);
        await provider.getChildren(azure);
        expect(cloudProfile, "the profile is looked up once").to.have.been.calledOnce;

        const changed = sandbox.spy();
        provider.onDidChangeTreeData(changed);
        refreshed.fire(cloudDb);
        refreshed.fire(undefined);
        expect(changed).to.have.been.calledOnceWith(cloudDb);

        // The app page reveals a database: the rows keep their objects across refreshes, and
        // each knows its parent.
        expect(await provider.findDatabase(dir, "local")).to.equal(localDb);
        expect(await provider.findDatabase(dir, "cloud")).to.equal(cloudDb);
        expect((await provider.getChildren())[0]).to.equal(app);
        expect((await provider.getChildren(app))[1]).to.equal(local);
        expect(provider.getParent(localDb)).to.equal(local);
        expect(provider.getParent(cloudDb)).to.equal(azure);
        expect(provider.getParent(local)).to.equal(app);
        expect(provider.getParent(app)).to.equal(undefined);
        expect(provider.getParent(tables)).to.equal(undefined);
        expect(await provider.findDatabase(path.join(appsFolder, "missing"), "local")).to.equal(
            undefined,
        );

        provider.dispose();
        refreshed.dispose();
    });

    test("tree explains when the online database can't be shown", async () => {
        const dir = writeApp(appsFolder, { name: "desk", stack: "fabric-rayfin" });
        const config = JSON.parse(fs.readFileSync(path.join(dir, "sqlapp.json"), "utf8"));
        config.online = {
            host: "fabric-rayfin",
            region: "westus",
            url: "https://desk.fabricapps.net",
            fabricWorkspaceId: "ws",
            fabricItemId: "item",
        };
        fs.writeFileSync(path.join(dir, "sqlapp.json"), JSON.stringify(config));
        const provider = new SqlAppsTreeProvider(catalog, {
            objectExplorer: {
                onDidChangeTreeData: new vscode.EventEmitter<unknown>().event,
                getChildren: async () => [],
                track: () => undefined,
                disconnect: async () => undefined,
            },
            cloudProfile: async () => {
                throw new Error(Loc.fabricDatabaseNotFound("desk"));
            },
        });
        const [app] = await provider.getChildren();
        const [, , fabric] = await provider.getChildren(app);
        const [message] = await provider.getChildren(fabric);
        expect([message.label, message.description]).to.deep.equal([
            Loc.cloudDatabaseUnavailable,
            Loc.fabricDatabaseNotFound("desk"),
        ]);
        provider.dispose();
    });

    test("tree stops and starts only Container Apps, from Azure's state", async () => {
        const dir = writeApp(appsFolder, { name: "jobs", stack: "react-vite" });
        const config = JSON.parse(fs.readFileSync(path.join(dir, "sqlapp.json"), "utf8"));
        config.online = {
            host: "container-apps",
            region: "westus",
            url: "https://jobs.example",
            resourceGroup: "rg-sqlapps-jobs",
        };
        fs.writeFileSync(path.join(dir, "sqlapp.json"), JSON.stringify(config));
        let state: "running" | "stopped" = "running";
        const onlineRunState = sandbox.stub().callsFake(async () => state);
        const provider = new SqlAppsTreeProvider(catalog, { onlineRunState });
        const [app] = await provider.getChildren();
        const [, , azure] = await provider.getChildren(app);

        let [onlineApp] = await provider.getChildren(azure);
        expect(onlineApp.contextValue).to.equal("sqlAppCloudApp live url stoppable deletable");

        state = "stopped";
        [onlineApp] = await provider.getChildren(azure);
        expect(onlineApp.contextValue, "a short cache").to.contain("stoppable");
        provider.forgetRunState(dir);
        [onlineApp] = await provider.getChildren(azure);
        expect([onlineApp.description, onlineApp.contextValue]).to.deep.equal([
            Loc.onlineStopped,
            "sqlAppCloudApp live url startable deletable",
        ]);
        provider.dispose();
    });

    test("builds database profiles that are never saved", () => {
        const creds = { saPassword: "pw", port: 1433, image: "" };
        const config = { name: "a", stack: "react-vite", databaseName: "sqlapp_a" } as never;
        const local = localDatabaseProfile("/apps/a", config, creds)!;
        expect([local.authenticationType, local.user, local.savePassword]).to.deep.equal([
            "SqlLogin",
            "sa",
            false,
        ]);
        expect(local.groupId, "no group: Object Explorer does not list it").to.equal(undefined);
        expect(sqlAppProfileId("/apps/a", "local")).to.not.equal(
            sqlAppProfileId("/apps/b", "local"),
        );
        expect(sqlAppProfileId("/apps/a", "local")).to.not.equal(
            sqlAppProfileId("/apps/a", "cloud"),
        );
        expect(
            localDatabaseProfile(
                "/apps/a",
                { ...(config as object), stack: "fabric-rayfin" } as never,
                creds,
            ),
        ).to.equal(undefined);
        expect(localDatabaseProfile("/apps/a", config, undefined), "no container yet").to.equal(
            undefined,
        );
    });

    test("tree menus match the rows' context values", () => {
        // A "\b" typed into package.json is a backspace in JSON, not a regex word boundary, and
        // the menu then never shows.
        const menus = vscode.extensions.getExtension("ms-mssql.mssql")!.packageJSON.contributes
            .menus as Record<string, { command?: string; when?: string }[]>;
        const appsMenus = menus["view/item/context"].filter((m) =>
            m.when?.includes("mssql.sqlApps"),
        );
        expect(appsMenus.filter((m) => /[\u0000-\u001f]/.test(m.when!))).to.deep.equal([]);
        const matches = (command: string, contextValue: string) =>
            appsMenus.some((m) => {
                const regex = /viewItem =~ \/(.+?)\/(?:\s|$)/.exec(m.when!)?.[1];
                return (
                    m.command === command &&
                    regex !== undefined &&
                    new RegExp(regex).test(contextValue)
                );
            });
        expect(matches(SqlAppsCommand.stopLocal, "sqlAppLocal running url")).to.equal(true);
        expect(matches(SqlAppsCommand.startLocal, "sqlAppLocal running url")).to.equal(false);
        expect(matches(SqlAppsCommand.deployChanges, "sqlAppCloud live behind url")).to.equal(true);
        expect(matches(SqlAppsCommand.deleteOnline, "sqlAppCloud notDeployed deletable")).to.equal(
            true,
        );
        expect(matches(SqlAppsCommand.removeApp, "sqlApp added")).to.equal(true);
        expect(matches(SqlAppsCommand.removeApp, "sqlAppLocal stopped")).to.equal(false);
        expect(matches(SqlAppsCommand.showAppPage, "sqlApp running")).to.equal(true);
        expect(matches(SqlAppsCommand.showAppPage, "sqlAppLocal running")).to.equal(false);
        expect(matches(SqlAppsCommand.openAppUrl, "sqlAppLocalApp running url")).to.equal(true);
        expect(matches(SqlAppsCommand.startLocal, "sqlAppLocalApp stopped")).to.equal(true);
        const online = "sqlAppCloudApp live url stoppable deletable";
        expect(matches(SqlAppsCommand.stopOnline, online)).to.equal(true);
        expect(matches(SqlAppsCommand.startOnline, online)).to.equal(false);
        expect(matches(SqlAppsCommand.deleteOnline, online)).to.equal(true);
        expect(
            appsMenus.some(
                (m) =>
                    m.command === SqlAppsCommand.openAppFolder &&
                    m.when!.includes("viewItem == sqlAppFolder"),
            ),
        ).to.equal(true);
    });

    test("marks added apps so they can be removed from the list", async () => {
        await catalog.addApp(writeApp(elsewhere, { name: "inventory", stack: "react-vite" }));
        const provider = new SqlAppsTreeProvider(catalog);
        const [app] = await provider.getChildren();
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

    test("names a new app from its description", () => {
        const taken = new Set(["stock-warehouses"]);
        expect(
            suggestSqlAppName("Track stock across our warehouses, with alerts", (n) =>
                taken.has(n),
            ),
        ).to.equal("stock-warehouses-2");
        expect(suggestSqlAppName("Expense claims for our team", () => false)).to.equal(
            "expense-claims",
        );
        expect(suggestSqlAppName("an app for us", () => false)).to.equal("my-app");
    });

    test("gives the agent the description, the files, the tools, and the limits", () => {
        const input = {
            appDir: "/apps/stock",
            prompt: "Stock across warehouses.\nReject negative stock.",
            stack: "react-vite" as const,
            deployTarget: "app-service-builder" as const,
        };
        const forCopilot = buildAgentInstructions({ ...input, agent: "copilot" });
        expect(forCopilot).to.contain("> Stock across warehouses.\n> Reject negative stock.");
        expect(forCopilot).to.contain("`sqlapps_apply_schema`");
        expect(forCopilot).to.contain("`sqlapps_report_progress`");
        // The generated screens and clients, so the agent builds only what was asked for.
        expect(forCopilot).to.contain("src/generated/");
        expect(forCopilot).to.contain("app/src/screens/index.tsx");
        expect(forCopilot).to.contain("Do not read the template's files");
        expect(forCopilot).to.contain("Do not run npm, tsc, lint, tests, or a build");
        expect(forCopilot).to.contain("VS Code deploys it after your build: do not deploy.");

        const forCodex = buildAgentInstructions({ ...input, agent: "codex" });
        expect(forCodex).to.contain("`node .sqlapps/sqlapps.cjs run`");
        expect(forCodex).not.to.contain("`sqlapps_run`");

        const forRayfin = buildAgentInstructions({
            ...input,
            agent: "copilot",
            stack: "fabric-rayfin",
            deployTarget: "fabric-rayfin",
        });
        expect(forRayfin).to.contain("withWake");
        // Rayfin apps have the same generated table pages and kit, under src/.
        expect(forRayfin).to.contain("src/generated/");
        expect(forRayfin).to.contain("`src/screens/index.tsx`");
        expect(forRayfin).not.to.contain("app/src/");

        // The layout: kept when the user picked one, picked by the agent otherwise.
        expect(forCopilot).to.contain('set it in `app/src/theme.ts` (it is "auto" now)');
        const picked = buildAgentInstructions({ ...input, agent: "copilot", layout: "board" });
        expect(picked).to.contain('The user picked the "board" layout in `app/src/theme.ts`');
    });

    suite("deploy panel", () => {
        const services = (overrides: Partial<SqlAppDeployPanelServices> = {}) => {
            let cliUser: string | undefined;
            const fake: SqlAppDeployPanelServices = {
                listAccounts: async () => [{ id: "a1.t1", label: "me@contoso.com" }],
                addAccount: async () => undefined,
                listTenants: async () => [{ id: "t1", label: "Contoso" }],
                homeTenantOf: () => "t1",
                listSubscriptions: async () => [
                    { id: "s1", label: "Dev" },
                    { id: "s2", label: "Prod", disabledReason: "noResourceGroupWrite" },
                ],
                listWorkspaces: async () => [{ id: "w1", label: "Team" }],
                azureCliUserFor: async () => cliUser,
                signInAzureCli: async () => {
                    cliUser = "me@contoso.com";
                },
                selectAzureCliSubscription: async () => undefined,
                rayfinTenant: async () => "t1",
                signInRayfin: async () => undefined,
                newResourceGroupName: () => "rg-sqlapps-stock-abc123",
                ...overrides,
            };
            return fake;
        };

        test("picks the only usable choices, then signs the Azure CLI in", async () => {
            const saved = sandbox.spy();
            const ready = sandbox.spy();
            const model = new SqlAppDeployPanelModel({
                appDir: "/apps/stock",
                appName: "stock",
                fabric: false,
                pickRegion: false,
                onChange: () => undefined,
                onSettings: saved,
                onReady: ready,
                services: services(),
            });
            await model.start();
            // One account, one tenant, and one subscription that allows resource groups.
            expect(model.settings).to.deep.include({
                accountId: "a1.t1",
                tenantId: "t1",
                subscriptionId: "s1",
                resourceGroup: "rg-sqlapps-stock-abc123",
            });
            expect(saved).to.have.been.calledOnce;
            expect(model.panel.cli.state).to.equal("needsSignIn");
            expect(ready).to.not.have.been.called;

            await model.signInCli();
            expect(model.panel.cli).to.deep.include({ state: "ready", user: "me@contoso.com" });
            expect(model.ready).to.equal(true);
            expect(ready).to.have.been.calledOnce;

            // A subscription that cannot hold a resource group cannot be picked.
            await model.select({ field: "subscription", value: "s2" });
            expect(model.settings.subscriptionId).to.equal("s1");
            model.dispose();
        });

        test("keeps last time's choices and lets the user pick when there are several", async () => {
            const model = new SqlAppDeployPanelModel({
                appDir: "/apps/stock",
                appName: "stock",
                fabric: false,
                pickRegion: true,
                initial: { accountId: "a1.t1", tenantId: "t1", subscriptionId: "s3" },
                onChange: () => undefined,
                onSettings: () => undefined,
                onReady: () => undefined,
                services: services({
                    listSubscriptions: async () => [
                        { id: "s1", label: "Dev" },
                        { id: "s3", label: "Test" },
                    ],
                }),
            });
            await model.start();
            expect(model.settings.subscriptionId).to.equal("s3");
            expect(model.settings.region).to.equal("westus2");
            expect(model.panel.regions).to.include("westeurope");
            model.dispose();
        });

        test("Fabric deploys to the app's own workspace unless one is picked", async () => {
            const model = new SqlAppDeployPanelModel({
                appDir: "/apps/desk",
                appName: "desk",
                fabric: true,
                pickRegion: false,
                onChange: () => undefined,
                onSettings: () => undefined,
                onReady: () => undefined,
                services: services(),
            });
            await model.start();
            expect(model.settings.workspaceId).to.equal(undefined);
            expect(model.ready, "Rayfin is signed in to the tenant").to.equal(true);
            await model.select({ field: "workspace", value: "w1" });
            expect(model.settings).to.deep.include({ workspaceId: "w1", workspaceName: "Team" });
            model.dispose();
        });

        test("one Sign in button signs the account in when there is none, then the CLI", async () => {
            let accounts: { id: string; label: string }[] = [];
            const model = new SqlAppDeployPanelModel({
                appDir: "/apps/stock",
                appName: "stock",
                fabric: false,
                pickRegion: false,
                onChange: () => undefined,
                onSettings: () => undefined,
                onReady: () => undefined,
                services: services({
                    listAccounts: async () => accounts,
                    addAccount: async () => {
                        accounts = [{ id: "a1.t1", label: "me@contoso.com" }];
                        return "a1.t1";
                    },
                }),
            });
            await model.start();
            expect(model.panel.complete).to.equal(false);

            expect(await model.signIn()).to.equal(true);
            expect(model.panel.complete).to.equal(true);
            expect(model.panel.cli.state).to.equal("ready");
            expect(model.ready).to.equal(true);
            model.dispose();
        });

        test("Sign in leaves the choice to the user when there are several accounts", async () => {
            const model = new SqlAppDeployPanelModel({
                appDir: "/apps/stock",
                appName: "stock",
                fabric: false,
                pickRegion: false,
                onChange: () => undefined,
                onSettings: () => undefined,
                onReady: () => undefined,
                services: services({
                    listAccounts: async () => [
                        { id: "a1.t1", label: "me@contoso.com" },
                        { id: "a2.t2", label: "me@fabrikam.com" },
                    ],
                }),
            });
            await model.start();
            expect(await model.signIn(), "the settings open instead").to.equal(false);
            expect(model.panel.cli.state).to.equal("idle");
            model.dispose();
        });

        test("reads role permissions with wildcards and exclusions", () => {
            const write = "Microsoft.Resources/subscriptions/resourceGroups/write";
            expect(allows([{ actions: ["*"] }], write)).to.equal(true);
            expect(allows([{ actions: ["*/read"] }], write)).to.equal(false);
            expect(allows([{ actions: ["Microsoft.Resources/*"] }], write)).to.equal(true);
            expect(
                allows([{ actions: ["*"], notActions: ["Microsoft.Resources/*/write"] }], write),
            ).to.equal(false);
        });

        test("turns off the Windows account broker so az login opens the browser", () => {
            const off = "enable_broker_on_windows = false";
            expect(withBrokerOff("")).to.equal(`[core]\n${off}\n`);
            expect(withBrokerOff("[cloud]\nname = AzureCloud\n")).to.equal(
                `[cloud]\nname = AzureCloud\n\n[core]\n${off}\n`,
            );
            expect(withBrokerOff("[core]\noutput = json\n")).to.equal(
                `[core]\n${off}\noutput = json\n`,
            );
            expect(withBrokerOff("[core]\nenable_broker_on_windows=true\n")).to.equal(
                `[core]\n${off}\n`,
            );
            expect(withBrokerOff(`[core]\n${off}\n`)).to.equal(`[core]\n${off}\n`);
        });

        test("signs in with a device code where the browser is on another machine", () => {
            expect(useDeviceCodeSignIn(undefined)).to.equal(false);
            expect(useDeviceCodeSignIn("wsl")).to.equal(false);
            expect(useDeviceCodeSignIn("codespaces")).to.equal(true);
            expect(useDeviceCodeSignIn("dev-container")).to.equal(true);
            expect(useDeviceCodeSignIn("ssh-remote")).to.equal(true);
        });

        test("reads the page and code from az's device code prompt", () => {
            expect(deviceCodePrompt("")).to.equal(undefined);
            expect(
                deviceCodePrompt(
                    "WARNING: To sign in, use a web browser to open the page " +
                        "https://login.microsoft.com/device and enter the code B3K8W99EE to authenticate.\n",
                ),
            ).to.deep.equal({ url: "https://login.microsoft.com/device", code: "B3K8W99EE" });
        });
    });

    test("shows each table's difference from the app online on the app page", () => {
        const id = { name: "Id", type: "int", primaryKey: true };
        expect(
            pageTables([
                {
                    name: "Items",
                    change: "modified",
                    columns: [id, { name: "Name", type: "nvarchar(200)" }],
                    columnChanges: [
                        { name: "Name", change: "modified" },
                        { name: "Price", change: "deleted" },
                    ],
                },
                {
                    name: "Orders",
                    columns: [id, { name: "ItemId", type: "int", references: "Items" }],
                    columnChanges: [],
                },
                { name: "Notes", change: "deleted", columns: [id], columnChanges: [] },
            ]),
        ).to.deep.equal([
            {
                name: "Items",
                change: "modified",
                columns: [
                    { name: "Id", primaryKey: true },
                    { name: "Name", change: "modified" },
                    { name: "Price", change: "deleted" },
                ],
            },
            {
                name: "Orders",
                columns: [
                    { name: "Id", primaryKey: true },
                    { name: "ItemId", references: "Items" },
                ],
            },
            { name: "Notes", change: "deleted", columns: [{ name: "Id", primaryKey: true }] },
        ]);
    });

    test("lists the database and app changes that Update online sends", () => {
        const id = { name: "Id", type: "int", primaryKey: true };
        const pending = pendingChanges(
            [
                { name: "Locations", change: "added", columns: [id], columnChanges: [] },
                {
                    name: "Items",
                    change: "modified",
                    columns: [id],
                    columnChanges: [
                        { name: "ReorderLevel", change: "added" },
                        { name: "SerialNumber", change: "deleted" },
                    ],
                },
                {
                    name: "Checkouts",
                    change: "modified",
                    columns: [id],
                    columnChanges: [
                        { name: "DueAt", change: "modified", nullable: { from: true, to: false } },
                    ],
                },
                { name: "Notes", change: "deleted", columns: [id], columnChanges: [] },
            ],
            {
                pendingMigrations: [],
                pendingCommits: [],
                changedFiles: [],
                fileChanges: [
                    { path: "app/src/screens/Locations.tsx", status: "added" },
                    { path: "app/src/screens/OutNow.tsx", status: "modified" },
                    { path: "dab/dab-config.json", status: "modified" },
                    // Schema files and the generated table code show as the database changes.
                    { path: "db/migrations/0003_locations.sql", status: "added" },
                    { path: "app/src/generated/api.ts", status: "modified" },
                    { path: "app/src/old.ts", status: "deleted" },
                ],
                totalCount: 5,
            },
        );
        expect(pending.database).to.deep.equal([
            { change: "added", name: "Locations", note: Loc.changeNewTable },
            { change: "added", name: "Items.ReorderLevel", note: Loc.changeNewColumn },
            {
                change: "deleted",
                name: "Items.SerialNumber",
                note: Loc.changeRemoved,
                deletesData: true,
            },
            { change: "modified", name: "Checkouts.DueAt", note: Loc.changeNowRequired },
            { change: "deleted", name: "Notes", note: Loc.changeRemoved, deletesData: true },
        ]);
        expect(pending.app.map((c) => [c.change, c.name, c.note])).to.deep.equal([
            ["added", "Locations.tsx", Loc.changeNewScreen],
            ["modified", "OutNow.tsx", undefined],
            ["modified", "dab-config.json", Loc.changeApiFor("Locations")],
            ["deleted", "old.ts", Loc.changeRemoved],
        ]);
    });

    test("times Set up, Build, and Check from the build record", () => {
        const at = (seconds: number) => new Date(1_000_000 + seconds * 1000).toISOString();
        const startedAt = 1_000_000;
        const record = {
            version: 1 as const,
            prompt: "stock",
            stack: "react-vite" as const,
            agent: "copilot" as const,
            deployTarget: "app-service-builder" as const,
            createdAt: at(0),
            createDurationMs: 500,
        };
        expect(stepTimesOf(record, startedAt)).to.deep.equal({
            setup: { startedAt, endedAt: undefined },
        });
        // The checks passed while the agent still worked: Build runs on.
        const building = {
            ...record,
            agentStartedAt: at(40),
            timeline: { checksStartedAt: at(200), checksPassedAt: at(210) },
        };
        expect(stepTimesOf(building, startedAt)).to.deep.equal({
            setup: { startedAt, endedAt: startedAt + 40_000 },
            build: { startedAt: startedAt + 40_000, endedAt: undefined },
            check: { startedAt: startedAt + 200_000, endedAt: startedAt + 210_000 },
        });
        const done = { ...building, timeline: { ...building.timeline, agentDoneAt: at(300) } };
        expect(stepTimesOf(done, startedAt).build).to.deep.equal({
            startedAt: startedAt + 40_000,
            endedAt: startedAt + 300_000,
        });
    });

    suite("Delete App", () => {
        let state: Map<string, unknown>;
        let memento: vscode.Memento;
        let services: SqlAppDeletionServices & {
            deleteOnline: sinon.SinonStub;
            dropDatabase: sinon.SinonStub;
            deleteFolder: sinon.SinonStub;
            removeFromList: sinon.SinonStub;
        };
        const deletionsOpen: SqlAppDeletions[] = [];
        const open = () => {
            const deletions = new SqlAppDeletions(memento, services);
            deletionsOpen.push(deletions);
            return deletions;
        };

        setup(() => {
            state = new Map();
            memento = {
                keys: () => [...state.keys()],
                get: <T>(key: string, fallback?: T) =>
                    (state.has(key) ? state.get(key) : fallback) as T,
                update: async (key: string, value: unknown) => {
                    state.set(key, JSON.parse(JSON.stringify(value)));
                },
            };
            services = {
                azureReady: async () => true,
                deleteOnline: sandbox.stub().resolves({ ok: true, message: "deleted" }),
                stopLocal: async () => ({ ok: true, message: "stopped" }),
                release: async () => undefined,
                dropDatabase: sandbox.stub().resolves(),
                deleteFolder: sandbox.stub().callsFake(async (dir: string) => {
                    fs.rmSync(dir, { recursive: true, force: true });
                }),
                removeFromList: sandbox.stub().resolves(),
                showDeletion: () => undefined,
                leftoversFolder: path.join(root, "leftovers"),
            };
            sandbox.stub(vscode.window, "showInformationMessage").resolves(undefined);
            sandbox.stub(vscode.window, "showWarningMessage").resolves(undefined);
        });

        teardown(() => {
            deletionsOpen.splice(0).forEach((d) => d.dispose());
        });

        const azureApp = (): { dir: string; config: SqlAppConfig } => {
            const dir = writeApp(appsFolder, {
                name: "doomed",
                stack: "react-vite",
                online: { host: "container-apps", url: "https://doomed.example" },
            });
            return {
                dir,
                config: {
                    name: "doomed",
                    stack: "react-vite",
                    databaseName: "sqlapp_doomed",
                    online: {
                        host: "container-apps",
                        url: "https://doomed.example",
                        resourceGroup: "rg-sqlapps-doomed-1",
                    },
                } as SqlAppConfig,
            };
        };

        test("keeps deleting when a part fails, and tries the part again later", async () => {
            const { dir, config } = azureApp();
            const steps = deletionSteps(dir, config, true);
            expect(steps.map((s) => s.id)).to.deep.equal(["online", "local", "database", "folder"]);
            services.deleteOnline
                .onFirstCall()
                .resolves({ ok: false, message: "Azure said no" })
                .onSecondCall()
                .resolves({ ok: true, message: "deleted" });

            const deletions = open();
            expect(await deletions.start(dir, config, steps)).to.equal(false);
            const failed = deletions.get(dir)!;
            expect(failed.running).to.equal(false);
            expect(failed.steps.map((s) => s.state)).to.deep.equal([
                "failed",
                "done",
                "done",
                "done",
            ]);
            expect(failed.steps[0].error).to.equal("Azure said no");
            expect(services.dropDatabase).to.have.been.calledOnceWith("sqlapp_doomed");
            expect(fs.existsSync(dir), "the folder still went").to.equal(false);
            expect(services.removeFromList).to.have.been.calledWith(dir);

            // The online record was copied out before the folder went.
            const leftovers = fs.readdirSync(services.leftoversFolder);
            expect(leftovers).to.have.length(1);
            const copy = path.join(services.leftoversFolder, leftovers[0]);
            expect(fs.existsSync(path.join(copy, "sqlapp.json"))).to.equal(true);

            // After a reload, the part left is still there; Try again uses the copy.
            const reopened = open();
            expect(reopened.get(dir)!.steps[0].state).to.equal("failed");
            expect(await reopened.retry(dir)).to.equal(true);
            expect(services.deleteOnline.secondCall.args[0]).to.equal(copy);
            expect(reopened.get(dir)!.steps.every((s) => s.state === "done")).to.equal(true);
            expect(fs.existsSync(copy), "the copy is removed").to.equal(false);
            expect(state.get(deletionsKey)).to.deep.equal([]);
        });

        test("shows a deletion that VS Code closed during as not finished", () => {
            state.set(deletionsKey, [
                {
                    dir: path.join(appsFolder, "doomed"),
                    name: "doomed",
                    running: true,
                    configDir: path.join(appsFolder, "doomed"),
                    steps: [
                        { id: "online", label: "online", state: "done" },
                        { id: "database", label: "database", state: "running" },
                        { id: "folder", label: "folder", state: "waiting" },
                    ],
                },
            ]);
            const [deletion] = open().list();
            expect(deletion.running).to.equal(false);
            expect(deletion.steps.map((s) => s.state)).to.deep.equal(["done", "failed", "failed"]);
            expect(deletion.steps[1].error).to.equal(Loc.deleteAppInterrupted);
        });

        test("keeps the folder when it is the only record of the app online", async () => {
            const { dir, config } = azureApp();
            services.deleteOnline.resolves({ ok: false, message: "Azure said no" });
            // A file where the leftovers folder should be: the copy can't be made.
            fs.writeFileSync(services.leftoversFolder, "");
            const deletions = open();
            await deletions.start(dir, config, deletionSteps(dir, config, false));
            const folder = deletions.get(dir)!.steps.find((s) => s.id === "folder")!;
            expect(folder.state).to.equal("failed");
            expect(services.deleteFolder).to.not.have.been.called;
            expect(fs.existsSync(dir)).to.equal(true);
        });

        test("deletes only the chosen parts; the folder takes every part with it", async () => {
            const { dir, config } = azureApp();
            const ids = (parts: Parameters<typeof deletionSteps>[3]) =>
                deletionSteps(dir, config, true, parts).map((s) => s.id);
            expect(ids(["online"])).to.deep.equal(["online"]);
            expect(ids(["local"])).to.deep.equal(["local", "database"]);
            expect(ids(["online", "local"])).to.deep.equal(["online", "local", "database"]);
            expect(ids(["folder"])).to.deep.equal(["online", "local", "database", "folder"]);

            const release = sandbox.spy(services, "release");
            const deletions = open();
            expect(
                await deletions.start(dir, config, deletionSteps(dir, config, false, ["online"])),
            ).to.equal(true);
            expect(release).to.have.been.calledOnceWith(dir, false);
            expect(services.dropDatabase).to.not.have.been.called;
            expect(services.removeFromList).to.not.have.been.called;
            expect(fs.existsSync(dir), "the app stays").to.equal(true);
        });

        test("offers the app online and on this machine, checked, and the folder, not", () => {
            const { dir, config } = azureApp();
            const parts = deletionParts(dir, config, "apps/doomed", false);
            expect(parts.map((p) => [p.id, p.checked, p.disabledReason])).to.deep.equal([
                ["online", true, undefined],
                ["local", true, undefined],
                ["folder", false, undefined],
            ]);
            expect(parts[0].title).to.equal(Loc.deletePartOnline(Loc.hostContainerApps));
            // A folder open in this window can't be deleted from it.
            const here = deletionParts(dir, config, "apps/doomed", true);
            expect(here[2].disabledReason).to.equal(Loc.deletePartFolderOpenHere);

            // A Fabric app with no backend has only its folder.
            const fab = writeApp(appsFolder, { name: "fab", stack: "fabric-rayfin" });
            const fabParts = deletionParts(
                fab,
                { name: "fab", stack: "fabric-rayfin" } as SqlAppConfig,
                "apps/fab",
                false,
            );
            expect(fabParts.map((p) => p.id)).to.deep.equal(["folder"]);
        });

        test("closes terminals opened in the app folder, not in folders next to it", () => {
            const app = path.join(root, "apps", "shop");
            expect(isInsideFolder(app, app)).to.equal(true);
            expect(isInsideFolder(path.join(app, "app", "src"), app)).to.equal(true);
            expect(isInsideFolder(path.join(root, "apps", "shop-2"), app)).to.equal(false);
            expect(isInsideFolder(path.join(root, "apps"), app)).to.equal(false);
        });

        test("deletes a Fabric app's development backend, which only rayfin/.env records", () => {
            const dir = writeApp(appsFolder, { name: "fab", stack: "fabric-rayfin" });
            const config = { name: "fab", stack: "fabric-rayfin" } as SqlAppConfig;
            expect(deletionSteps(dir, config, false).map((s) => s.id)).to.deep.equal(["folder"]);
            fs.mkdirSync(path.join(dir, "rayfin"));
            fs.writeFileSync(
                path.join(dir, "rayfin", ".env"),
                "RAYFIN_PUBLIC_ITEM_ID=item-1\nRAYFIN_PUBLIC_WORKSPACE_ID=ws-1\n",
            );
            const steps = deletionSteps(dir, config, false);
            expect(steps.map((s) => s.id)).to.deep.equal(["online", "folder"]);
            expect(steps[0].label).to.equal(Loc.deleteAppPartFabricDev);
        });
    });

    suite("build tracking", () => {
        const labels = {
            addedTables: (names: string) => `added ${names}`,
            updatedSchema: "updated",
            schemaChangeFailed: (message: string) => `schema failed: ${message}`,
            appStarted: "started",
            appDidNotStart: (message: string) => `not started: ${message}`,
            appStopped: "stopped",
        };
        const startedAt = Date.parse("2026-11-30T10:00:00.000Z");
        const entry = (seconds: number, tool: string, step: string, ok: boolean, extra = {}) => ({
            timestamp: new Date(startedAt + seconds * 1000).toISOString(),
            tool,
            step,
            ok,
            durationMs: 0,
            message: `${tool} ${step}`,
            ...extra,
        });

        test("follows schema changes, problems, progress, and the agent's report", () => {
            let schema = {
                entities: [] as { name: string; columns: object[]; updatedAt: string }[],
            };
            const tracker = new SqlAppBuildTracker(startedAt, labels, () => schema as never);

            tracker.apply(entry(5, "progress", "progress", true, { message: "Adding tables" }));
            expect(tracker.live).to.deep.equal({ kind: "message", text: "Adding tables" });

            tracker.apply(
                entry(20, "apply_schema", "apply_schema", false, {
                    message: "bad type",
                    fix: "use int",
                }),
            );
            expect(tracker.problem).to.deep.equal({
                message: "schema failed: bad type",
                fix: "use int",
                agentHasIt: true,
            });

            schema = {
                entities: [
                    {
                        name: "Items",
                        columns: [{ name: "Id", type: "int", primaryKey: true }],
                        updatedAt: "",
                    },
                ],
            };
            tracker.apply(
                entry(30, "apply_schema", "write-schema-and-dab", true, {
                    details: { addedEntities: ["Items"] },
                }),
            );
            expect(tracker.problem).to.equal(undefined);
            expect(tracker.live).to.deep.equal({ kind: "tables", names: ["Items"] });
            expect(tracker.tables).to.deep.equal([
                { name: "Items", columns: [{ name: "Id", primaryKey: true }], isNew: true },
            ]);

            expect(tracker.apply(entry(40, "status", "status", true))).to.equal(undefined);
            // A dry run starts nothing, so it must not finish the build.
            expect(tracker.apply(entry(45, "run", "dry-run", true))).to.equal(undefined);
            expect(
                tracker.apply(entry(46, "run", "healthy", true, { details: { dryRun: true } })),
            ).to.equal(undefined);
            expect(tracker.apply(entry(50, "run", "healthy", true))).to.equal("appRunning");
            expect(
                tracker.apply(
                    entry(60, "progress", "done", true, {
                        details: { screens: ["Stock list"], rules: ["No negative stock"] },
                    }),
                ),
            ).to.equal("agentDone");
            expect(tracker.agentReport).to.deep.equal({
                screens: ["Stock list"],
                rules: ["No negative stock"],
            });
            expect(tracker.activity.map((a) => [a.atMs, a.ok])).to.deep.equal([
                [5000, true],
                [20000, false],
                [30000, true],
                [50000, true],
                [60000, true],
            ]);
        });

        test("measures each step of the build from the request", () => {
            const at = (seconds: number) => new Date(startedAt + seconds * 1000).toISOString();
            expect(
                timelineMeasurements({
                    version: 1,
                    prompt: "x",
                    stack: "react-vite",
                    agent: "copilot",
                    deployTarget: "app-service-builder",
                    createdAt: at(0),
                    createDurationMs: 300,
                    agentStartedAt: at(2),
                    timeline: { setupDoneAt: at(20), firstSchemaAt: at(90), agentDoneAt: at(280) },
                    finishedAt: at(290),
                }),
            ).to.deep.equal({
                agentStartedMs: 2000,
                setupDoneMs: 20000,
                firstSchemaMs: 90000,
                agentDoneMs: 280000,
                finishedMs: 290000,
            });
        });

        test("reads only new, complete run log lines from the build", () => {
            const runsDir = fs.mkdtempSync(path.join(os.tmpdir(), "sqlapps-runs-"));
            try {
                const write = (file: string, lines: object[], partial = "") =>
                    fs.appendFileSync(
                        path.join(runsDir, file),
                        lines.map((l) => JSON.stringify(l) + "\n").join("") + partial,
                    );
                write("a-create.jsonl", [entry(-60, "create", "copy", true)]);
                write("b-progress.jsonl", [entry(10, "progress", "progress", true)]);
                const reader = new SqlAppRunLogReader(runsDir, startedAt);
                expect(reader.readNew().map((e) => e.tool)).to.deep.equal(["progress"]);
                expect(reader.readNew()).to.deep.equal([]);

                write("c-run.jsonl", [entry(30, "run", "healthy", true)], '{"timestamp":');
                write("b-progress.jsonl", [entry(20, "progress", "progress", true)]);
                expect(reader.readNew().map((e) => e.tool)).to.deep.equal(["progress", "run"]);
            } finally {
                fs.rmSync(runsDir, { recursive: true, force: true });
            }
        });
    });
});
