/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as sinon from "sinon";
import sinonChai from "sinon-chai";
import { expect } from "chai";
import * as chai from "chai";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import * as vscode from "vscode";
import {
    IConnectionInfo,
    IScriptingObject,
    IServerInfo,
    MetadataType,
    ObjectMetadata,
} from "vscode-mssql";
import ConnectionManager from "../../src/controllers/connectionManager";
import SqlDocumentService, { ConnectionStrategy } from "../../src/controllers/sqlDocumentService";
import SqlToolsServiceClient from "../../src/languageservice/serviceclient";
import { SqlOutputContentProvider } from "../../src/models/sqlOutputContentProvider";
import StatusView from "../../src/views/statusView";
import { TreeNodeInfo } from "../../src/objectExplorer/nodes/treeNodeInfo";
import { ObjectExplorerUtils } from "../../src/objectExplorer/objectExplorerUtils";
import { OeV2Node } from "../../src/objectExplorer/v2/tree/oeV2Node";
import { previewService } from "../../src/previews/previewService";
import { DataPlaneScripter } from "../../src/scripting/dataPlaneScripter";
import { ScriptingService } from "../../src/scripting/scriptingService";
import {
    ScriptOperation,
    ScriptingRequest,
    ScriptingProgressNotification,
    ScriptingCompleteNotification,
    ScriptingCancelRequest,
} from "../../src/models/contracts/scripting/scriptingRequest";
import * as telemetry from "extension-toolkit/vscode/telemetry";
import * as Constants from "../../src/constants/constants";
import * as LocalizedConstants from "../../src/constants/locConstants";
import { ILogger } from "../../src/sharedInterfaces/logger";
import { ActivityObject, ActivityStatus } from "../../src/sharedInterfaces/telemetry";
import {
    stubExtensionContext,
    initializeIconUtils,
    stubUserSurvey,
    stubWithProgress,
} from "./utils";

chai.use(sinonChai);

type ProgressHandler = (params: any) => void;

type CommandMap = Record<string, (...args: unknown[]) => unknown>;

export const TEST_DB_NAME = "test_db";
export const NODE_URI = "node_uri";
export const TEST_DOCUMENT = {
    document: { uri: vscode.Uri.parse("file:///test.sql") },
} as vscode.TextEditor;

suite("Scripting Service", () => {
    let sandbox: sinon.SinonSandbox;
    let connectionManager: sinon.SinonStubbedInstance<ConnectionManager>;
    let client: sinon.SinonStubbedInstance<SqlToolsServiceClient>;
    let sqlDocumentService: sinon.SinonStubbedInstance<SqlDocumentService>;
    let sqlOutputContentProvider: sinon.SinonStubbedInstance<SqlOutputContentProvider>;
    let statusView: StatusView;
    let scriptingService: ScriptingService;
    let withProgressStub: sinon.SinonStub;
    let showErrorMessageStub: sinon.SinonStub;
    let showInformationMessageStub: sinon.SinonStub;
    let configurationGetStub: sinon.SinonStub;
    let registerCommandStub: sinon.SinonStub;
    let sendRequestStub: sinon.SinonStub;
    let objectExplorerTree: { selection: TreeNodeInfo[] };
    let scriptingProgressHandler: ProgressHandler | undefined;
    let scriptingCompleteHandler: ProgressHandler | undefined;
    let registeredCommands: CommandMap;
    let telemetryActivities: ActivityObject[];
    let cancellationCallback: ((e: unknown) => void) | undefined;
    let removeRecentlyUsedStub: sinon.SinonStub;
    let oeV2Scripts: { script: sinon.SinonStub; open: sinon.SinonStub };

    function configureRunQueryStub(): void {
        sqlOutputContentProvider.runQuery.callsFake(
            async (_statusView, _uri, _options, _title, _something, queryPromise) => {
                if (queryPromise && typeof (queryPromise as any).resolve === "function") {
                    (queryPromise as any).resolve(true);
                }
                return undefined;
            },
        );
    }

    const serverInfo: IServerInfo = {
        engineEditionId: 2,
        serverMajorVersion: 16,
        serverMinorVersion: 0,
        serverReleaseVersion: 0,
        serverLevel: "",
        serverEdition: "",
        azureVersion: 0,
        isCloud: true,
        osVersion: "",
        serverVersion: "16.0.0",
    };

    function createTableNode(): TreeNodeInfo {
        const metadata: ObjectMetadata = {
            metadataType: MetadataType.Table,
            metadataTypeName: "Table",
            urn: undefined,
            schema: "dbo",
            name: "test_table",
        };
        return new TreeNodeInfo(
            "dbo.test_table",
            undefined,
            undefined,
            "node-path",
            undefined,
            "Table",
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            metadata,
        );
    }

    function createSprocNode(): TreeNodeInfo {
        const metadata: ObjectMetadata = {
            metadataType: MetadataType.SProc,
            metadataTypeName: "StoredProcedure",
            urn: undefined,
            schema: "dbo",
            name: "test_sproc",
        };
        return new TreeNodeInfo(
            "dbo.test_sproc",
            undefined,
            undefined,
            "sproc-node-path",
            undefined,
            "StoredProcedure",
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            metadata,
        );
    }

    function applyConnectionProfile(node: TreeNodeInfo, database: string = "master"): void {
        node.updateConnectionProfile({
            id: "connection-id",
            server: "test-server",
            database,
        } as any);
    }

    suiteSetup(() => {
        sandbox = sinon.createSandbox();
        oeV2Scripts = { script: sandbox.stub(), open: sandbox.stub() };
        initializeIconUtils();
        telemetryActivities = [];
        registeredCommands = {};

        stubUserSurvey(sandbox);

        withProgressStub = stubWithProgress(sandbox, async (_options, task) => {
            const progress = {
                report: sandbox.stub(),
            } as vscode.Progress<{ message?: string; increment?: number }>;

            const token: vscode.CancellationToken = {
                isCancellationRequested: false,
                onCancellationRequested: (callback: (e: unknown) => void) => {
                    cancellationCallback = callback;
                    return { dispose: () => undefined } as vscode.Disposable;
                },
            } as vscode.CancellationToken;

            return await task(progress, token);
        });

        showErrorMessageStub = sandbox.stub(vscode.window, "showErrorMessage").resolves(undefined);
        showInformationMessageStub = sandbox
            .stub(vscode.window, "showInformationMessage")
            .resolves(undefined);

        configurationGetStub = sandbox.stub().returns(false);
        sandbox
            .stub(vscode.workspace, "getConfiguration")
            .returns({ get: configurationGetStub } as unknown as vscode.WorkspaceConfiguration);

        registerCommandStub = sandbox
            .stub(vscode.commands, "registerCommand")
            .callsFake(
                (
                    commandId: string,
                    callback: (...args: unknown[]) => unknown,
                    thisArg?: unknown,
                ) => {
                    registeredCommands[commandId] = thisArg ? callback.bind(thisArg) : callback;
                    return { dispose: () => undefined } as vscode.Disposable;
                },
            );

        sandbox.stub(ObjectExplorerUtils, "getNodeUri").returns(NODE_URI);
        sandbox.stub(ObjectExplorerUtils, "getDatabaseName").returns(TEST_DB_NAME);

        sandbox.stub(telemetry, "startActivity").callsFake(() => {
            const activity: ActivityObject = {
                correlationId: "test-correlation",
                startTime: Date.now(),
                update: sandbox.stub(),
                end: sandbox.stub(),
                endFailed: sandbox.stub(),
            };
            telemetryActivities.push(activity);
            return activity;
        });
        connectionManager = sandbox.createStubInstance(ConnectionManager);
        client = sandbox.createStubInstance(SqlToolsServiceClient);
        connectionManager.client = client;

        sqlDocumentService = sandbox.createStubInstance(SqlDocumentService);
        sqlDocumentService.newQuery.resolves(TEST_DOCUMENT);

        sqlOutputContentProvider = sandbox.createStubInstance(SqlOutputContentProvider);

        configureRunQueryStub();

        statusView = {} as StatusView;
        objectExplorerTree = { selection: [] };

        sendRequestStub = client.sendRequest;
        sendRequestStub.resolves({ operationId: "operation-id" });

        client.onNotification.callsFake((type, handler) => {
            if (type === ScriptingProgressNotification.type) {
                scriptingProgressHandler = handler;
            } else if (type === ScriptingCompleteNotification.type) {
                scriptingCompleteHandler = handler;
            }
            return new vscode.Disposable(() => undefined);
        });

        removeRecentlyUsedStub = sandbox.stub().resolves();
        sandbox.stub(connectionManager, "connectionStore").get(
            () =>
                ({
                    removeRecentlyUsed: removeRecentlyUsedStub,
                }) as any,
        );

        connectionManager.getServerInfo.callsFake(() => serverInfo);
        connectionManager.isConnected.returns(true);
        connectionManager.isConnecting.returns(false);
        connectionManager.connect.resolves(true);
        connectionManager.getConnectionInfoFromUri.returns(undefined);

        scriptingService = new ScriptingService(
            stubExtensionContext(sandbox),
            connectionManager,
            sqlDocumentService as unknown as SqlDocumentService,
            sqlOutputContentProvider as unknown as SqlOutputContentProvider,
            statusView,
            objectExplorerTree as unknown as vscode.TreeView<TreeNodeInfo>,
            { oeV2Scripts },
        );
    });

    teardown(() => {
        sandbox.resetHistory();
        telemetryActivities.length = 0;
        cancellationCallback = undefined;
        configurationGetStub.returns(false);
        connectionManager.isConnected.returns(true);
        connectionManager.isConnecting.returns(false);
        connectionManager.connect.resolves(true);
        connectionManager.getConnectionInfoFromUri.returns(undefined);
        sendRequestStub.resetBehavior();
        sendRequestStub.resolves({ operationId: "operation-id" });
        sqlDocumentService.newQuery.resolves(TEST_DOCUMENT);
        sqlOutputContentProvider.runQuery.resetBehavior();
        configureRunQueryStub();
        objectExplorerTree.selection = [];
    });

    suiteTeardown(() => {
        sandbox.restore();
    });

    test("registers scripting commands", () => {
        const commandArrays = [
            Constants.cmdScriptSelect,
            Constants.cmdScriptCreate,
            Constants.cmdScriptDelete,
            Constants.cmdScriptExecute,
            Constants.cmdScriptAlter,
            Constants.cmdScriptInsert,
            Constants.cmdScriptUpdate,
            Constants.cmdScriptDeleteRows,
            Constants.cmdScriptDropAndCreate,
            Constants.cmdScriptCreateOrAlter,
            Constants.cmdScriptData,
            Constants.cmdScriptAsSelect,
            Constants.cmdScriptMerge,
            Constants.cmdScriptCrudProcedures,
            Constants.cmdScriptRefresh,
            Constants.cmdScriptToClipboard,
            Constants.cmdScriptToFile,
        ];
        expect(registerCommandStub).to.have.callCount(commandArrays.length);
        expect(registeredCommands).to.have.keys(commandArrays);
    });

    test("scriptNode connects and auto executes select scripts when allowed", async () => {
        const node = createTableNode();
        applyConnectionProfile(node);
        const updateTokenStub = sandbox.stub(node, "updateEntraTokenInfo");

        connectionManager.isConnected.returns(false);
        connectionManager.connect.resolves(true);

        const scriptTreeStub = sandbox
            .stub(scriptingService as any, "scriptTreeNode")
            .resolves("SELECT 1");

        try {
            await scriptingService.scriptNode(node, ScriptOperation.Select);

            expect(connectionManager.connect).to.have.been.calledOnce;
            const [connectUri, connectCreds, connectOptions] =
                connectionManager.connect.getCall(0).args;
            expect(connectUri).to.equal(NODE_URI);
            expect(connectCreds).to.include({ database: TEST_DB_NAME });
            expect(connectOptions).to.deep.equal({ connectionSource: "scriptNode" });
            expect(sqlDocumentService.newQuery).to.have.been.calledOnce;
            const newQueryArgs = sqlDocumentService.newQuery.getCall(0).args[0];
            expect(newQueryArgs.content).to.equal("SELECT 1");
            expect(newQueryArgs.connectionStrategy).to.equal(
                ConnectionStrategy.CopyConnectionFromInfo,
            );
            expect(sqlOutputContentProvider.runQuery).to.have.been.calledOnce;
            expect(removeRecentlyUsedStub).to.have.been.calledOnce;
            expect(updateTokenStub).to.have.been.called;
            expect(telemetryActivities[0].end).to.have.been.calledWithExactly(
                ActivityStatus.Succeeded,
            );
        } finally {
            scriptTreeStub.restore();
        }
    });

    test("scriptNode skips auto execution when configuration prevents it", async () => {
        const node = createTableNode();
        applyConnectionProfile(node, TEST_DB_NAME);
        sandbox.stub(node, "updateEntraTokenInfo");
        connectionManager.getConnectionInfoFromUri.returns(node.connectionProfile);
        configurationGetStub.returns(true);

        const scriptTreeStub = sandbox
            .stub(scriptingService as any, "scriptTreeNode")
            .resolves("SELECT 1");

        try {
            await scriptingService.scriptNode(node, ScriptOperation.Select);

            expect(connectionManager.connect).to.not.have.been.called;
            expect(sqlDocumentService.newQuery).to.have.been.calledOnce;
            expect(sqlOutputContentProvider.runQuery).to.not.have.been.called;
            expect(removeRecentlyUsedStub).to.not.have.been.called;
            expect(telemetryActivities[0].end).to.have.been.called;
        } finally {
            scriptTreeStub.restore();
        }
    });

    test("scriptNode handles connection failures gracefully", async () => {
        const node = createTableNode();
        applyConnectionProfile(node);
        sandbox.stub(node, "updateEntraTokenInfo");

        connectionManager.isConnected.returns(false);
        connectionManager.isConnecting.returns(false);
        connectionManager.connect.resolves(false);

        const scriptTreeStub = sandbox
            .stub(scriptingService as any, "scriptTreeNode")
            .resolves("SELECT 1");

        try {
            await scriptingService.scriptNode(node, ScriptOperation.Select);

            expect(connectionManager.connect).to.have.been.calledOnce;
            expect(sqlDocumentService.newQuery).to.not.have.been.called;
            expect(sqlOutputContentProvider.runQuery).to.not.have.been.called;
            expect(telemetryActivities[0].endFailed).to.have.been.called;
        } finally {
            scriptTreeStub.restore();
        }
    });

    test("scriptNode fails when scripting object is missing", async () => {
        const node = new TreeNodeInfo(
            "invalid",
            undefined,
            undefined,
            "node-path",
            undefined,
            "Table",
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
        );
        applyConnectionProfile(node);
        sandbox.stub(node, "updateEntraTokenInfo");

        await scriptingService.scriptNode(node, ScriptOperation.Select);

        expect(sqlDocumentService.newQuery).to.not.have.been.called;
        expect(telemetryActivities[0].endFailed).to.have.been.called;
    });

    test("scriptNode fails when no script is returned", async () => {
        const node = createTableNode();
        applyConnectionProfile(node);
        sandbox.stub(node, "updateEntraTokenInfo");

        const scriptTreeStub = sandbox
            .stub(scriptingService as any, "scriptTreeNode")
            .resolves(undefined);

        await scriptingService.scriptNode(node, ScriptOperation.Select);

        expect(sqlDocumentService.newQuery).to.not.have.been.called;
        expect(sqlOutputContentProvider.runQuery).to.not.have.been.called;
        expect(telemetryActivities[0].endFailed).to.have.been.called;
        scriptTreeStub.restore();
    });

    test("scriptTreeNode forwards scripting params to script", async () => {
        const node = createTableNode();
        applyConnectionProfile(node);

        const scriptStub = sandbox
            .stub(scriptingService as any, "scriptWithService")
            .resolves("SELECT 1");
        const result = await (scriptingService as any).scriptTreeNode(
            node,
            "owner-uri",
            ScriptOperation.Select,
        );

        expect(connectionManager.getServerInfo).to.have.been.calledOnce;
        expect(scriptStub).to.have.been.calledOnce;
        expect(result).to.equal("SELECT 1");
        scriptStub.restore();
    });

    suite("with the data plane", () => {
        const object: IScriptingObject = { type: "Table", schema: "dbo", name: "t" };
        let stubs: sinon.SinonSandbox;
        let dataPlane: sinon.SinonStubbedInstance<DataPlaneScripter>;
        let withService: sinon.SinonStub;

        // The suite shares one service, so these tests put back what they replace.
        setup(() => {
            stubs = sinon.createSandbox();
            dataPlane = stubs.createStubInstance(DataPlaneScripter);
            dataPlane.refusal.returns(undefined);
            dataPlane.script.resolves({ text: "CREATE TABLE dbo.t(a int)" });
            stubs.stub(scriptingService as any, "_dataPlane").value(dataPlane);
            withService = stubs
                .stub(scriptingService as any, "scriptWithService")
                .resolves("from the service");
            connectionManager.getConnectionInfoFromUri.returns({ server: "s" } as IConnectionInfo);
        });
        teardown(() => stubs.restore());

        const request = (operation = ScriptOperation.Create) =>
            scriptingService.createScriptingRequestParams(
                serverInfo,
                object,
                "owner-uri",
                operation,
            );

        async function messageOf(work: Promise<unknown>): Promise<string | undefined> {
            return work.then(
                () => undefined,
                (error: Error) => error.message,
            );
        }

        test("the service writes what the data plane refuses", async () => {
            expect(await scriptingService.script(request())).to.equal("CREATE TABLE dbo.t(a int)");
            expect(withService).to.not.have.been.called;

            const refusal = { reason: "connectionFailed", message: "No connection." } as const;
            dataPlane.script.resolves({ refusal });
            expect(await scriptingService.script(request())).to.equal("from the service");

            dataPlane.script.resetHistory();
            dataPlane.refusal.returns(refusal);
            expect(await scriptingService.script(request())).to.equal("from the service");
            expect(dataPlane.script).to.not.have.been.called;
        });

        test("a request with more than one object or with options goes to the service", async () => {
            const [plain, two, statistics, file] = [request(), request(), request(), request()];
            two.scriptingObjects = [object, object];
            statistics.scriptOptions.scriptStatistics = "ScriptStatsAll";
            file.filePath = "C:/script.sql";
            for (const params of [two, statistics, file]) {
                await scriptingService.script(params);
                expect(withService.lastCall.args).to.deep.equal([params]);
            }
            expect(dataPlane.script).to.not.have.been.called;
            await scriptingService.script(plain);
            expect(dataPlane.script).to.have.been.calledOnce;
        });

        test("an operation that the service does not have shows why the data plane refused", async () => {
            dataPlane.refusal.returns({ reason: "disabled", message: "Turn it on." });
            expect(
                await messageOf(scriptingService.script(request(ScriptOperation.Data))),
            ).to.equal("Turn it on.");
            expect(showErrorMessageStub).to.have.been.calledOnceWithExactly("Turn it on.");
            expect(withService).to.not.have.been.called;
        });

        test("with the setting off, the service gets the same requests as before", async () => {
            const lookupPassword = async () => "";
            const off = { lookupPassword, logger: {} as ILogger, isEnabled: () => false };
            stubs.stub(scriptingService as any, "_dataPlane").value(new DataPlaneScripter(off));
            withService.resolves("");
            for (let operation = ScriptOperation.Select; operation <= 6; operation++) {
                const params = request(operation);
                expect(await scriptingService.script(params), ScriptOperation[operation]).to.equal(
                    "",
                );
                expect(withService.lastCall.args).to.deep.equal([params]);
            }
            expect(withService).to.have.callCount(7);
            expect(showErrorMessageStub).to.not.have.been.called;
        });

        test("with the setting on, Insert and Update tell why there is no script", async () => {
            dataPlane.refusal.returns({ reason: "notSupported", message: "Not here." });
            for (const operation of [ScriptOperation.Insert, ScriptOperation.Update]) {
                expect(await messageOf(scriptingService.script(request(operation)))).to.equal(
                    "Not here.",
                );
            }
            expect(withService).to.not.have.been.called;
        });

        test("the service never gets an operation that it does not have", async () => {
            withService.restore();
            connectionManager.getConnectionInfoFromUri.returns(undefined);
            const work = scriptingService.script(request(ScriptOperation.DropAndCreate));
            expect(await messageOf(work)).to.equal(LocalizedConstants.Scripting.notSupported);
            expect(sendRequestStub).to.not.have.been.called;
        });

        test("cancel does not start the service", async () => {
            const refusal = { reason: "connectionFailed", message: "No connection." } as const;
            for (const finish of ["reject", "refuse", "write"]) {
                dataPlane.script.callsFake(async () => {
                    cancellationCallback?.(undefined);
                    if (finish === "reject") {
                        throw new Error("Canceled.");
                    }
                    return finish === "refuse" ? { refusal } : { text: "SELECT 1" };
                });
                expect(await scriptingService.script(request())).to.equal(undefined);
            }
            expect(withService).to.not.have.been.called;
            expect(showErrorMessageStub).to.not.have.been.called;
            for (const { end, endFailed } of telemetryActivities) {
                expect(end).to.have.been.calledOnceWithExactly(ActivityStatus.Canceled);
                expect(endFailed).to.not.have.been.called;
            }
        });

        test("a canceled script of a node opens no editor", async () => {
            const node = createTableNode();
            applyConnectionProfile(node);
            dataPlane.script.callsFake(async () => {
                cancellationCallback?.(undefined);
                throw new Error("Canceled.");
            });
            await scriptingService.scriptNode(node, ScriptOperation.Create);
            expect(connectionManager.connect).to.not.have.been.called;
            expect(sqlDocumentService.newQuery).to.not.have.been.called;
            expect(telemetryActivities[0].end).to.have.been.calledOnceWithExactly(
                ActivityStatus.Canceled,
            );
        });
    });

    suite("targets and Object Explorer v2", () => {
        const v2Node = {
            kind: "object",
            readiness: { kind: "notApplicable" },
            path: {
                kind: "object",
                connectionId: "p1",
                database: "Shop",
                schema: "dbo",
                name: "Item",
                objectKind: "table",
            },
            label: "dbo.Item",
            connectionId: "p1",
            database: "Shop",
            schema: "dbo",
            objectName: "Item",
        } as unknown as OeV2Node;
        let stubs: sinon.SinonSandbox;
        let isEnabled: sinon.SinonStub;
        let showQuickPick: sinon.SinonStub;
        let writeText: sinon.SinonStub;
        let folder: string;

        setup(() => {
            stubs = sinon.createSandbox();
            const dataPlane = stubs.createStubInstance(DataPlaneScripter);
            dataPlane.refusal.returns(undefined);
            dataPlane.script.resolves({ text: "SELECT N'é'" });
            stubs.stub(scriptingService as any, "_dataPlane").value(dataPlane);
            isEnabled = stubs.stub(previewService, "isPrivatePreviewEnabled").returns(true);
            showQuickPick = stubs.stub(vscode.window, "showQuickPick");
            showQuickPick.callsFake(async (items) => items[0]);
            writeText = stubs.stub().resolves();
            stubs.stub(vscode.env, "clipboard").value({ writeText });
            oeV2Scripts.script.resolves("SELECT 2");
            oeV2Scripts.open.resolves();
            folder = fs.mkdtempSync(path.join(os.tmpdir(), "mssql-script-"));
        });
        teardown(() => {
            stubs.restore();
            fs.rmSync(folder, { recursive: true });
        });

        const run = (command: string, node: unknown) => registeredCommands[command](node);
        const classicNode = () => {
            const node = createTableNode();
            applyConnectionProfile(node);
            return node;
        };

        test("Script as Select opens the query and does not run it", async () => {
            await run(Constants.cmdScriptAsSelect, classicNode());
            expect(sqlDocumentService.newQuery).to.have.been.calledOnce;
            expect(sqlOutputContentProvider.runQuery).to.not.have.been.called;
            await run(Constants.cmdScriptSelect, classicNode());
            expect(sqlOutputContentProvider.runQuery).to.have.been.calledOnce;
        });

        test("copies the script that the user picks, and opens no editor", async () => {
            await run(Constants.cmdScriptToClipboard, classicNode());
            expect(
                showQuickPick.lastCall.args[0].map((item: vscode.QuickPickItem) => item.label),
            ).to.include.members(["Create", "Merge", "CRUD Procedures"]);
            expect(writeText).to.have.been.calledOnceWithExactly("SELECT N'é'");
            showQuickPick.resolves(undefined);
            await run(Constants.cmdScriptToClipboard, classicNode());
            expect(writeText).to.have.been.calledOnce;
            expect(sqlDocumentService.newQuery).to.not.have.been.called;
        });

        test("saves the script in a file that sqlcmd reads as UTF-8", async () => {
            const file = path.join(folder, "Item.sql");
            const showSaveDialog = stubs.stub(vscode.window, "showSaveDialog").resolves(undefined);
            await run(Constants.cmdScriptToFile, classicNode());
            expect(showErrorMessageStub).to.not.have.been.called;
            expect(telemetryActivities[0].end).to.have.been.calledOnceWithExactly(
                ActivityStatus.Canceled,
            );
            showSaveDialog.resolves(vscode.Uri.file(file));
            await run(Constants.cmdScriptToFile, classicNode());
            expect(showSaveDialog.lastCall.args[0].defaultUri.path).to.match(
                /dbo\.test_table\.sql$/,
            );
            expect(fs.readFileSync(file, "utf8")).to.equal("\uFEFFSELECT N'é'");
            expect(sqlDocumentService.newQuery).to.not.have.been.called;
        });

        test("shows why a script was not saved, in both Object Explorers", async () => {
            // A folder cannot be written as a file.
            stubs.stub(vscode.window, "showSaveDialog").resolves(vscode.Uri.file(folder));
            for (const node of [classicNode(), v2Node]) {
                showErrorMessageStub.resetHistory();
                await run(Constants.cmdScriptToFile, node);
                expect(showErrorMessageStub).to.have.been.calledOnce;
            }
        });

        test("a node without scripts opens no empty list", async () => {
            const node = classicNode();
            node.nodeType = "Folder";
            await run(Constants.cmdScriptToFile, node);
            expect(showQuickPick).to.not.have.been.called;
            expect(showInformationMessageStub).to.have.been.calledWith(
                LocalizedConstants.Scripting.notSupported,
            );
        });

        test("a login is scripted from master, and SQL Tools Service does not get it", async () => {
            const dataPlane = (scriptingService as any)._dataPlane;
            const node = classicNode();
            node.nodeType = "ServerLevelLogin";
            const metadata = { metadataTypeName: "Login", name: "reader" } as ObjectMetadata;
            stubs.stub(node, "metadata").get(() => metadata);
            await run(Constants.cmdScriptCreate, node);
            const [connection, object] = dataPlane.script.lastCall.args;
            expect(connection.database).to.equal("master");
            expect(object).to.include({ type: "ServerLevelLogin", name: "reader" });
            expect(sqlDocumentService.newQuery.lastCall.args[0].connectionInfo?.database).to.equal(
                "master",
            );

            const refusal = { reason: "connectionFailed", message: "No connection." };
            dataPlane.script.resolves({ refusal });
            await run(Constants.cmdScriptCreate, node);
            expect(showErrorMessageStub).to.have.been.calledOnceWithExactly("No connection.");
            expect(connectionManager.connect).to.not.have.been.called;
        });

        test("things of the server in Object Explorer v2 have scripts too", async () => {
            const node = {
                ...v2Node,
                kind: "serverObject",
                path: {
                    kind: "serverObjectItem",
                    connectionId: "p1",
                    folder: "security/logins",
                    name: "reader",
                },
                label: "reader",
                database: undefined,
                schema: undefined,
                objectName: undefined,
            } as unknown as OeV2Node;
            await run(Constants.cmdScriptCreate, node);
            expect(oeV2Scripts.script).to.have.been.calledOnceWith(node, "create");
            const showSaveDialog = stubs.stub(vscode.window, "showSaveDialog").resolves(undefined);
            await run(Constants.cmdScriptToFile, node);
            expect(showQuickPick.lastCall.args[0]).to.have.length(3);
            expect(showSaveDialog.lastCall.args[0].defaultUri.path).to.match(/\/reader\.sql$/);
            // A folder of the server has no script.
            const folderPath = { kind: "serverFolder", connectionId: "p1", folder: "security" };
            await run(Constants.cmdScriptCreate, { ...node, path: folderPath });
            expect(oeV2Scripts.script).to.have.callCount(2);
        });

        test("nodes of Object Explorer v2 use its connection", async () => {
            await run(Constants.cmdScriptSelect, v2Node);
            expect(oeV2Scripts.script).to.have.been.calledOnceWith(v2Node, "select");
            expect(oeV2Scripts.open).to.have.been.calledOnceWithExactly(v2Node, "SELECT 2", true);
            await run(Constants.cmdScriptMerge, v2Node);
            expect(oeV2Scripts.script.lastCall.args[1]).to.equal("merge");
            expect(oeV2Scripts.open.lastCall.args[2]).to.equal(false);
            await run(Constants.cmdScriptToClipboard, v2Node);
            expect(writeText).to.have.been.calledOnceWithExactly("SELECT 2");
            expect(connectionManager.connect).to.not.have.been.called;
        });

        test("Object Explorer v2 shows an error, and nothing after a cancel", async () => {
            oeV2Scripts.script.rejects(new Error("No connection."));
            await run(Constants.cmdScriptCreate, v2Node);
            expect(showErrorMessageStub.lastCall.args[0]).to.contain("No connection.");
            showErrorMessageStub.resetHistory();
            oeV2Scripts.script.callsFake(async () => {
                cancellationCallback?.(undefined);
                throw new Error("Canceled.");
            });
            await run(Constants.cmdScriptCreate, v2Node);
            expect(showErrorMessageStub).to.not.have.been.called;
            isEnabled.returns(false);
            await run(Constants.cmdScriptCreate, v2Node);
            expect(showErrorMessageStub.lastCall.args[0]).to.equal(
                LocalizedConstants.Scripting.needsPreview,
            );
            expect(oeV2Scripts.open).to.not.have.been.called;
        });
    });

    test("two scripts of one server do not share a connection at the same time", async () => {
        const databases = ["A", "B"];
        const getDatabaseName = ObjectExplorerUtils.getDatabaseName as sinon.SinonStub;
        const nodes = databases.map((database) => {
            const node = createTableNode();
            applyConnectionProfile(node);
            sandbox.stub(node, "updateEntraTokenInfo");
            getDatabaseName.withArgs(node).returns(database);
            return node;
        });
        const events: string[] = [];
        connectionManager.connect.callsFake(async (_uri, { database }) => {
            await new Promise((resolve) => setImmediate(resolve));
            events.push(`connect ${database}`);
            return true;
        });
        const scriptTreeStub = sandbox
            .stub(scriptingService as any, "scriptTreeNode")
            .callsFake(async (node) => {
                const database = getDatabaseName(node);
                events.push(`start ${database}`);
                await new Promise((resolve) => setImmediate(resolve));
                events.push(`end ${database}`);
                return database === "A" ? undefined : "SELECT 1";
            });
        try {
            await Promise.all(
                nodes.map((node) => scriptingService.scriptNode(node, ScriptOperation.Create)),
            );
            expect(events).to.deep.equal(
                databases.flatMap((name) => [`connect ${name}`, `start ${name}`, `end ${name}`]),
            );
        } finally {
            scriptTreeStub.restore();
        }
    });

    test("a connection to another database, port, profile or account is not used", async () => {
        const node = createTableNode();
        applyConnectionProfile(node, TEST_DB_NAME);
        sandbox.stub(node, "updateEntraTokenInfo");
        node.updateConnectionProfile({ ...node.connectionProfile, accountId: "account" });
        const own = node.connectionProfile;
        const others = [
            { ...own, database: "B" },
            { ...own, port: 14330 },
            { ...own, id: "another-profile" },
            { ...own, accountId: "another-account" },
        ];
        const scriptTreeStub = sandbox
            .stub(scriptingService as any, "scriptTreeNode")
            .resolves("SELECT 1");
        try {
            for (const [index, other] of others.entries()) {
                connectionManager.getConnectionInfoFromUri.returns(other as IConnectionInfo);
                await scriptingService.scriptNode(node, ScriptOperation.Create);
                expect(connectionManager.connect).to.have.callCount(index + 1);
            }
        } finally {
            scriptTreeStub.restore();
        }
    });

    test("createScriptingRequestParams honors engine settings", () => {
        const scriptingObject: IScriptingObject = {
            type: "Table",
            schema: "dbo",
            name: "test_table",
            parentName: undefined,
            parentTypeName: undefined,
        };

        const params = scriptingService.createScriptingRequestParams(
            serverInfo,
            scriptingObject,
            "owner-uri",
            ScriptOperation.Select,
        );

        expect(params.scriptDestination).to.equal("ToEditor");
        expect(params.scriptOptions.targetDatabaseEngineType).to.equal("SqlAzure");
        expect(params.scriptOptions.scriptCreateDrop).to.equal("ScriptSelect");
        expect(params.scriptOptions.scriptCompatibilityOption).to.equal("Script160Compat");
        expect(params.scriptingObjects[0]).to.include(scriptingObject);
    });

    test("createScriptingRequestParams maps delete operation", () => {
        const scriptingObject: IScriptingObject = {
            type: "Table",
            schema: "dbo",
            name: "test_table",
            parentName: undefined,
            parentTypeName: undefined,
        };

        const params = scriptingService.createScriptingRequestParams(
            { ...serverInfo, isCloud: false },
            scriptingObject,
            "owner-uri",
            ScriptOperation.Delete,
        );

        expect(params.scriptOptions.scriptCreateDrop).to.equal("ScriptDrop");
        expect(params.scriptOptions.targetDatabaseEngineType).to.equal("SingleInstance");
    });

    test("target database engine edition falls back when mapping missing", () => {
        const scriptingObject: IScriptingObject = {
            type: "Table",
            schema: "dbo",
            name: "test_table",
            parentName: undefined,
            parentTypeName: undefined,
        };

        const params = scriptingService.createScriptingRequestParams(
            { ...serverInfo, engineEditionId: undefined },
            scriptingObject,
            "owner-uri",
            ScriptOperation.Create,
        );

        expect(params.scriptOptions.targetDatabaseEngineEdition).to.equal(
            "SqlServerEnterpriseEdition",
        );
        expect(params.scriptOptions.scriptCreateDrop).to.equal("ScriptCreate");
    });

    test("getScriptCompatibility handles known versions", () => {
        expect(ScriptingService.getScriptCompatibility(15, 0)).to.equal("Script150Compat");
        expect(ScriptingService.getScriptCompatibility(10, 50)).to.equal("Script105Compat");
        expect(ScriptingService.getScriptCompatibility(999, 0)).to.equal("Script140Compat");
    });

    test("script resolves when completion notification received", async () => {
        const scriptingObject: IScriptingObject = {
            type: "Table",
            schema: "dbo",
            name: "test_table",
            parentName: undefined,
            parentTypeName: undefined,
        };
        const params = scriptingService.createScriptingRequestParams(
            serverInfo,
            scriptingObject,
            "owner-uri",
            ScriptOperation.Select,
        );

        sendRequestStub.resetBehavior();
        sendRequestStub.callsFake(async (type) => {
            if (type === ScriptingRequest.type) {
                return { operationId: "op-success" };
            }
            return undefined;
        });

        const scriptPromise = scriptingService.script(params);
        expect(scriptingCompleteHandler).to.be.a("function");

        await Promise.resolve();

        scriptingCompleteHandler!({
            operationId: "op-success",
            script: "SELECT 1",
            errorMessage: undefined,
            errorDetails: undefined,
        });

        const script = await scriptPromise;

        expect(script).to.equal("SELECT 1");
        expect(withProgressStub).to.have.been.calledOnce;
        expect(telemetryActivities[0].end).to.have.been.calledWithExactly(ActivityStatus.Succeeded);
    });

    test("script surfaces errors from progress notifications", async () => {
        const scriptingObject: IScriptingObject = {
            type: "Table",
            schema: "dbo",
            name: "test_table",
            parentName: undefined,
            parentTypeName: undefined,
        };
        const params = scriptingService.createScriptingRequestParams(
            serverInfo,
            scriptingObject,
            "owner-uri",
            ScriptOperation.Select,
        );

        sendRequestStub.resetBehavior();
        sendRequestStub.callsFake(async (type) => {
            if (type === ScriptingRequest.type) {
                return { operationId: "op-error" };
            }
            return undefined;
        });

        const scriptPromise = scriptingService.script(params);
        expect(scriptingProgressHandler).to.be.a("function");

        await Promise.resolve();

        scriptingProgressHandler!({
            operationId: "op-error",
            errorMessage: "script failed",
            errorDetails: "detail",
        });

        let error: unknown;
        try {
            await scriptPromise;
        } catch (e) {
            error = e;
        }

        expect((error as Error).message).to.equal("script failed");
        expect(showErrorMessageStub).to.have.been.calledWithExactly(
            LocalizedConstants.msgScriptingOperationFailed("script failed"),
        );
        expect(telemetryActivities[0].endFailed).to.have.been.called;
    });

    test("script sends cancellation request when token is cancelled", async () => {
        const scriptingObject: IScriptingObject = {
            type: "Table",
            schema: "dbo",
            name: "test_table",
            parentName: undefined,
            parentTypeName: undefined,
        };
        const params = scriptingService.createScriptingRequestParams(
            serverInfo,
            scriptingObject,
            "owner-uri",
            ScriptOperation.Select,
        );

        sendRequestStub.resetBehavior();
        const cancellationCalls: unknown[] = [];
        sendRequestStub.callsFake(async (type, payload) => {
            if (type === ScriptingRequest.type) {
                return { operationId: "op-cancel" };
            }
            if (type === ScriptingCancelRequest.type) {
                cancellationCalls.push(payload);
            }
            return undefined;
        });

        const scriptPromise = scriptingService.script(params);

        await Promise.resolve();
        cancellationCallback?.(undefined);

        const result = await scriptPromise;

        expect(result).to.be.undefined;
        expect(cancellationCalls).to.have.lengthOf(1);
        expect((cancellationCalls[0] as { operationId: string }).operationId).to.equal("op-cancel");
        expect(showErrorMessageStub).to.not.have.been.called;
    });

    /** Sends a request, and answers it with what the service would send. */
    async function answerWith(answer: object): Promise<string | undefined> {
        const params = scriptingService.createScriptingRequestParams(
            serverInfo,
            { type: "Table", schema: "dbo", name: "test_table" } as IScriptingObject,
            "owner-uri",
            ScriptOperation.Create,
        );
        const script = scriptingService.script(params);
        await new Promise((resolve) => setImmediate(resolve));
        scriptingCompleteHandler!({ operationId: "operation-id", ...answer });
        return script;
    }

    test("script fails when the service reports an error without a message", async () => {
        const error = await answerWith({ hasError: true, script: "" }).then(
            () => undefined,
            (reason: Error) => reason.message,
        );
        expect(error).to.equal(LocalizedConstants.msgScriptingFailed);
        expect(showErrorMessageStub).to.have.been.calledOnceWithExactly(
            LocalizedConstants.msgScriptingFailed,
        );
        expect(telemetryActivities[0].endFailed).to.have.been.calledOnce;
        expect(telemetryActivities[0].end).to.not.have.been.called;
    });

    test("script has no result when the service says that it was canceled", async () => {
        expect(await answerWith({ canceled: true, script: "CREATE" })).to.equal(undefined);
        expect(showErrorMessageStub).to.not.have.been.called;
        expect(telemetryActivities[0].end).to.have.been.calledOnceWithExactly(
            ActivityStatus.Canceled,
        );
    });

    test("cancel works before the service gives the ID of the operation", async () => {
        const params = scriptingService.createScriptingRequestParams(
            serverInfo,
            { type: "Table", schema: "dbo", name: "test_table" } as IScriptingObject,
            "owner-uri",
            ScriptOperation.Create,
        );
        let start: (response: unknown) => void = () => undefined;
        const canceledIds: string[] = [];
        sendRequestStub.resetBehavior();
        sendRequestStub.callsFake(async (type, payload) => {
            if (type === ScriptingRequest.type) {
                return new Promise((resolve) => (start = resolve));
            }
            canceledIds.push(payload.operationId);
            return undefined;
        });

        const script = scriptingService.script(params);
        await new Promise((resolve) => setImmediate(resolve));
        cancellationCallback?.(undefined);
        expect(canceledIds).to.deep.equal([]);
        start({ operationId: "late" });

        expect(await script).to.equal(undefined);
        expect(canceledIds).to.deep.equal(["late"]);
        expect(telemetryActivities[0].end).to.have.been.calledOnceWithExactly(
            ActivityStatus.Canceled,
        );
        expect(telemetryActivities[0].endFailed).to.not.have.been.called;
    });

    test("a request that fails after a cancel is no error", async () => {
        const params = scriptingService.createScriptingRequestParams(
            serverInfo,
            { type: "Table", schema: "dbo", name: "test_table" } as IScriptingObject,
            "owner-uri",
            ScriptOperation.Create,
        );
        let fail: (reason: Error) => void = () => undefined;
        sendRequestStub.resetBehavior();
        sendRequestStub.returns(new Promise((_, reject) => (fail = reject)));

        const script = scriptingService.script(params);
        await new Promise((resolve) => setImmediate(resolve));
        cancellationCallback?.(undefined);
        fail(new Error("too late"));

        expect(await script).to.equal(undefined);
        expect(telemetryActivities[0].end).to.have.been.calledOnceWithExactly(
            ActivityStatus.Canceled,
        );
    });

    test("a query that fails after its script is open is no scripting error", async () => {
        const node = createTableNode();
        applyConnectionProfile(node);
        sandbox.stub(node, "updateEntraTokenInfo");
        configurationGetStub.returns(false);
        const scriptTreeStub = sandbox
            .stub(scriptingService as any, "scriptTreeNode")
            .resolves("SELECT 1");
        try {
            sqlOutputContentProvider.runQuery.rejects(new Error("no such column"));
            await scriptingService.scriptNode(node, ScriptOperation.Select);
            expect(sqlOutputContentProvider.runQuery).to.have.been.calledOnce;
            expect(showErrorMessageStub).to.not.have.been.called;
        } finally {
            configureRunQueryStub();
            scriptTreeStub.restore();
        }
    });

    test("scriptNode commands use tree selection when node not provided", async () => {
        const createCommand = registeredCommands[Constants.cmdScriptCreate];
        const node = createTableNode();
        applyConnectionProfile(node);
        objectExplorerTree.selection = [node];
        const scriptNodeStub = sandbox.stub(scriptingService, "scriptNode").resolves();

        try {
            await createCommand(undefined);
            expect(scriptNodeStub).to.have.been.calledOnceWith(node, ScriptOperation.Create);
        } finally {
            scriptNodeStub.restore();
        }
    });

    test("command shows information message when no node selection", async () => {
        const createCommand = registeredCommands[Constants.cmdScriptCreate];
        const scriptNodeStub = sandbox.stub(scriptingService, "scriptNode").resolves();

        try {
            await createCommand(undefined);
            expect(scriptNodeStub).to.not.have.been.called;
            expect(showInformationMessageStub).to.have.been.calledWithExactly(
                LocalizedConstants.msgSelectNodeToScript,
            );
        } finally {
            scriptNodeStub.restore();
        }
    });

    test("command shows information message when multiple nodes selected", async () => {
        const createCommand = registeredCommands[Constants.cmdScriptCreate];
        const nodeA = createTableNode();
        const nodeB = createSprocNode();
        objectExplorerTree.selection = [nodeA, nodeB];
        const scriptNodeStub = sandbox.stub(scriptingService, "scriptNode").resolves();

        try {
            await createCommand(undefined);
            expect(scriptNodeStub).to.not.have.been.called;
            expect(showInformationMessageStub).to.have.been.calledWithExactly(
                LocalizedConstants.msgSelectSingleNodeToScript,
            );
        } finally {
            scriptNodeStub.restore();
        }
    });

    test("scriptNode maps operations for other commands", async () => {
        const deleteCommand = registeredCommands[Constants.cmdScriptDelete];
        const alterCommand = registeredCommands[Constants.cmdScriptAlter];
        const executeCommand = registeredCommands[Constants.cmdScriptExecute];

        const node = createTableNode();
        applyConnectionProfile(node);
        objectExplorerTree.selection = [node];

        const scriptNodeStub = sandbox.stub(scriptingService, "scriptNode").resolves();

        try {
            await deleteCommand(node);
            await alterCommand(createSprocNode());
            await executeCommand(createSprocNode());

            expect(scriptNodeStub).to.have.been.calledThrice;
            expect(scriptNodeStub.getCall(0).args[1]).to.equal(ScriptOperation.Delete);
            expect(scriptNodeStub.getCall(1).args[1]).to.equal(ScriptOperation.Alter);
            expect(scriptNodeStub.getCall(2).args[1]).to.equal(ScriptOperation.Execute);
        } finally {
            scriptNodeStub.restore();
        }
    });
});
