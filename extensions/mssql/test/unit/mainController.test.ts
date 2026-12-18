/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as sinon from "sinon";
import sinonChai from "sinon-chai";
import { expect } from "chai";
import * as chai from "chai";
import * as vscode from "vscode";
import {
    InstantiationServiceBuilder,
    ServiceDescriptor,
    IInstantiationService,
} from "extension-toolkit/base";
import {
    ExtensionContextService,
    IExtensionContextService,
    VscodeHttpClient,
} from "extension-toolkit/vscode";
import MainController from "../../src/controllers/mainController";
import ConnectionManager, { ConnectionInfo } from "../../src/controllers/connectionManager";
import { AccountStore, IAccountStore } from "../../src/azure/accountStore";
import {
    stubTelemetry,
    stubExtensionContext,
    stubMessageBoxes,
    stubInstantiationService,
    createInMemoryMemento,
} from "./utils";
import * as Constants from "../../src/constants/constants";
import * as LocalizedConstants from "../../src/constants/locConstants";
import { SchemaDesignerWebviewManager } from "../../src/schemaDesigner/schemaDesignerWebviewManager";
import { CopilotChat } from "../../src/sharedInterfaces/copilotChat";
import * as Prompts from "../../src/copilot/prompts";
import { DabTool } from "../../src/copilot/tools/dabTool";
import { SchemaDesignerWebviewController } from "../../src/schemaDesigner/schemaDesignerWebviewController";
import { SchemaDesigner } from "../../src/sharedInterfaces/schemaDesigner";
import { TelemetryActions, TelemetryViews } from "../../src/sharedInterfaces/telemetry";
import * as Utils from "../../src/models/utils";
import { ConnectionStore } from "../../src/models/connectionStore";
import { ConnectionConfig } from "../../src/connectionconfig/connectionconfig";
import { Deferred } from "../../src/protocol";
import { ConnectionProfile } from "../../src/models/connectionProfile";
import { ConnectionNode } from "../../src/objectExplorer/nodes/connectionNode";
import { ConnectionGroupNode } from "../../src/objectExplorer/nodes/connectionGroupNode";
import { ConnectionGroupExpansionStateStore } from "../../src/objectExplorer/connectionGroupExpansionStateStore";
import { TreeNodeInfo } from "../../src/objectExplorer/nodes/treeNodeInfo";
import type { IConnectionInfo, IServerInfo } from "vscode-mssql";
import { ObjectExplorerUtils } from "../../src/objectExplorer/objectExplorerUtils";
import SqlToolsServiceClient from "../../src/languageservice/serviceclient";
import * as notebookController from "../../src/notebooks/sqlNotebookController";
import * as notebookCopyOutput from "../../src/notebooks/notebookCopyOutputProvider";
import * as deploymentController from "../../src/deployment/deploymentWebviewController";
import type { ContainerConnectAdapter } from "../../src/deployment/containerConnectAdapter";
import StatusView from "../../src/views/statusView";

chai.use(sinonChai);

type MainControllerTestAccess = {
    validateTextDocumentHasFocus(): boolean;
    _outputContentProvider: {
        runCurrentStatement: sinon.SinonStub;
        runQuery: sinon.SinonStub;
    };
    _statusview: unknown;
    openCopilotChatFromUi(args?: CopilotChat.OpenFromUiArgs): Promise<void>;
    findChatOpenAgentCommand(): Promise<string | undefined>;
    registerLanguageModelTools(): void;
    migrateTransferActiveEditorConnectionsSetting(): Promise<void>;
    migrateCollapseConnectionGroupsOnStartupSetting(): Promise<void>;
    removeConnectionGroup(
        node: ConnectionGroupNode,
        contentAction: "delete" | "move",
    ): Promise<void>;
    _groupExpansionStateStore: ConnectionGroupExpansionStateStore | undefined;
    deleteContainerForNode(node: ConnectionNode): Promise<void>;
    isContainerReadyForCommands(node: ConnectionNode): Promise<boolean>;
    initialize(): Promise<boolean>;
    initializeQueryHistory(): void;
    initializeBackgroundTasks(): void;
    initializeRecentSqlFiles(): void;
    initializeAgentPlugins(): void;
    onToggleSqlCmd(uri?: vscode.Uri): void;
};

function accessMainController(controller: MainController): MainControllerTestAccess {
    return controller as unknown as MainControllerTestAccess;
}

suite("MainController Tests", function () {
    let sandbox: sinon.SinonSandbox;
    let mainController: MainController;
    let connectionManager: sinon.SinonStubbedInstance<ConnectionManager>;
    let messageBoxes: ReturnType<typeof stubMessageBoxes>;
    let context: vscode.ExtensionContext;
    let instantiationService: sinon.SinonStubbedInstance<IInstantiationService>;

    function createMockTextEditor(
        uri: string,
        languageId: string = Constants.languageId,
    ): vscode.TextEditor {
        return {
            document: {
                uri: vscode.Uri.parse(uri),
                languageId,
            },
        } as unknown as vscode.TextEditor;
    }

    function createQueryTextEditor(
        selection: vscode.Selection,
        fullText: string,
        selectedText?: string,
        selections: vscode.Selection[] = [selection],
    ): vscode.TextEditor {
        return {
            document: {
                uri: vscode.Uri.parse("file:///test/query.sql"),
                fileName: "query.sql",
                languageId: Constants.languageId,
                getText: (range?: vscode.Range) => (range ? (selectedText ?? "") : fullText),
            },
            selection,
            selections,
        } as unknown as vscode.TextEditor;
    }

    setup(() => {
        sandbox = sinon.createSandbox();

        // Setting up a stubbed connectionManager
        connectionManager = sandbox.createStubInstance(ConnectionManager);
        messageBoxes = stubMessageBoxes(sandbox);
        context = stubExtensionContext(sandbox);
        instantiationService = stubInstantiationService(sandbox);
        mainController = new MainController(context, instantiationService, connectionManager);
    });

    teardown(() => {
        sandbox.restore();
    });

    suite("Deploy a local database to Azure", () => {
        test("preserves the container adapter and local database source when opening deployment", () => {
            stubTelemetry(sandbox);
            const panel = sandbox.createStubInstance(
                deploymentController.DeploymentWebviewController,
            );
            const create = sandbox
                .stub(deploymentController, "DeploymentWebviewController")
                .returns(panel);
            const adapter: ContainerConnectAdapter = {
                saveAndConnect: sandbox.stub().resolves("display-safe-connection-string"),
            };
            const source = {
                id: "saved-local-profile",
                profileName: "Local SQL",
                server: "localhost,1433",
                database: "Selected DB",
                isConnected: true,
            };

            mainController.onDeployNewDatabase("local-group", undefined, adapter, source);

            expect(create).to.have.been.calledWith(
                context,
                mainController,
                "local-group",
                undefined,
                adapter,
                source,
            );
            expect(panel.revealToForeground).to.have.been.called;
        });

        function databaseNode(server: string, subType?: string) {
            const node = sandbox.createStubInstance(TreeNodeInfo);
            const profile = new ConnectionProfile();
            profile.id = "saved-profile-id";
            profile.groupId = "local-group";
            profile.profileName = "Local SQL";
            profile.server = server;
            profile.database = "master";
            sandbox.stub(node, "connectionProfile").get(() => profile);
            sandbox.stub(node, "nodeType").get(() => (subType ? "Server" : "Database"));
            sandbox.stub(node, "context").get(() => ({
                type: subType ? "Server" : "Database",
                subType,
                filterable: false,
                hasFilters: false,
            }));
            return node;
        }

        for (const subType of [undefined, "Database", "DockerContainerDatabase"]) {
            test(`preselects the database on a local ${subType ?? "database"} node using its profile identity`, () => {
                const node = databaseNode("localhost,1433", subType);
                sandbox
                    .stub(ObjectExplorerUtils, "getDatabaseName")
                    .withArgs(node)
                    .returns("Selected DB");
                const launch = sandbox.stub(mainController, "onDeployNewDatabase");
                mainController.onDeployDatabaseToAzure(node);
                expect(launch).to.have.been.calledWith(
                    "local-group",
                    undefined,
                    undefined,
                    sinon.match({
                        id: "saved-profile-id",
                        server: "localhost,1433",
                        database: "Selected DB",
                        profileName: "Local SQL",
                    }),
                );
            });
        }

        test("rejects remote databases even when the command is invoked directly", () => {
            const node = databaseNode("localhost.example.com");
            sandbox.stub(ObjectExplorerUtils, "getDatabaseName").returns("Selected DB");
            const launch = sandbox.stub(mainController, "onDeployNewDatabase");
            mainController.onDeployDatabaseToAzure(node);
            expect(launch).not.to.have.been.called;
            expect(messageBoxes.showErrorMessage).to.have.been.calledWith(
                LocalizedConstants.LocalToCloud.localDatabaseRequired,
            );
        });

        test("rejects a missing database node", () => {
            const launch = sandbox.stub(mainController, "onDeployNewDatabase");
            mainController.onDeployDatabaseToAzure();
            expect(launch).not.to.have.been.called;
            expect(messageBoxes.showErrorMessage).to.have.been.calledWith(
                LocalizedConstants.LocalToCloud.localDatabaseRequired,
            );
        });
    });

    test("validateTextDocumentHasFocus returns false if there is no active text document", () => {
        sandbox.stub(Utils, "getActiveTextEditorUri").returns(undefined);
        const controller: MainController = new MainController(
            context,
            instantiationService,
            undefined, // ConnectionManager
        );
        const controllerAccess = accessMainController(controller);

        const result = controllerAccess.validateTextDocumentHasFocus();

        expect(
            result,
            "Expected validateTextDocumentHasFocus to return false when the active document URI is undefined",
        ).to.be.false;
    });

    test("validateTextDocumentHasFocus returns true if there is an active text document", () => {
        sandbox.stub(Utils, "getActiveTextEditorUri").returns("test_uri");
        const controller: MainController = new MainController(
            context,
            instantiationService,
            undefined, // ConnectionManager
        );
        const controllerAccess = accessMainController(controller);

        const result = controllerAccess.validateTextDocumentHasFocus();

        expect(
            result,
            "Expected validateTextDocumentHasFocus to return true when the active document URI is not undefined",
        ).to.be.true;
    });

    test("onManageProfiles should call the connection manager to manage profiles", async () => {
        connectionManager.onManageProfiles.resolves();

        const controller: MainController = new MainController(
            context,
            instantiationService,
            connectionManager,
        );

        await controller.onManageProfiles();

        expect(connectionManager.onManageProfiles).to.have.been.called;
    });

    suite("onToggleSqlCmd Tests", () => {
        const testUri = "file:///test/query.sql";
        const document = { uri: vscode.Uri.parse(testUri) } as vscode.TextDocument;
        type ToggleSqlCmdAccess = {
            onToggleSqlCmd(uri?: vscode.Uri): void;
            _outputContentProvider: { setSqlCmdMode: sinon.SinonStub };
            _statusview: { getSqlCmdMode: sinon.SinonStub; sqlCmdModeChanged: sinon.SinonStub };
            _sqlCmdLanguageFlavorTracker: { update: sinon.SinonStub };
        };
        let controllerAccess: ToggleSqlCmdAccess;

        setup(() => {
            controllerAccess = mainController as unknown as ToggleSqlCmdAccess;
            controllerAccess._outputContentProvider = { setSqlCmdMode: sandbox.stub() };
            controllerAccess._statusview = {
                getSqlCmdMode: sandbox.stub().returns(Constants.SqlCmdMode.Off),
                sqlCmdModeChanged: sandbox.stub(),
            };
            controllerAccess._sqlCmdLanguageFlavorTracker = { update: sandbox.stub() };
            sandbox.stub(Utils, "getActiveTextEditorUri").returns(testUri);
            sandbox.stub(Utils, "getActiveTextEditor").returns({
                document,
            } as vscode.TextEditor);
        });

        const sqlCmdModeCycle: [Constants.SqlCmdMode, Constants.SqlCmdMode][] = [
            [Constants.SqlCmdMode.Off, Constants.SqlCmdMode.On],
            [Constants.SqlCmdMode.On, Constants.SqlCmdMode.Auto],
            [Constants.SqlCmdMode.Auto, Constants.SqlCmdMode.Off],
        ];

        for (const [currentMode, nextMode] of sqlCmdModeCycle) {
            test(`toggles SQLCMD mode from ${currentMode} to ${nextMode}`, () => {
                sandbox.stub(Utils, "isEditingSqlFile").returns(true);
                controllerAccess._statusview.getSqlCmdMode.returns(currentMode);

                controllerAccess.onToggleSqlCmd();

                expect(
                    controllerAccess._outputContentProvider.setSqlCmdMode,
                ).to.have.been.calledWith(testUri, nextMode);
                expect(controllerAccess._statusview.sqlCmdModeChanged).to.have.been.calledWith(
                    testUri,
                    nextMode,
                );
                expect(
                    controllerAccess._sqlCmdLanguageFlavorTracker.update,
                ).to.have.been.calledWith(document, nextMode);
            });
        }

        test("warns and does nothing when the active editor is not a SQL file", () => {
            sandbox.stub(Utils, "isEditingSqlFile").returns(false);

            controllerAccess.onToggleSqlCmd();

            expect(messageBoxes.showWarningMessage).to.have.been.calledWith(
                LocalizedConstants.msgOpenSqlFile,
            );
            expect(controllerAccess._outputContentProvider.setSqlCmdMode).to.not.have.been.called;
            expect(controllerAccess._sqlCmdLanguageFlavorTracker.update).to.not.have.been.called;
        });

        for (const [currentMode, nextMode] of sqlCmdModeCycle) {
            test(`toggles a nonactive SQL document from ${currentMode} without changing the active editor`, () => {
                const target = createMockTextEditor("file:///other.sql").document;
                sandbox.stub(vscode.workspace, "textDocuments").value([target]);
                sandbox.stub(Utils, "isEditingSqlFile").returns(false);
                controllerAccess._statusview.getSqlCmdMode
                    .withArgs(target.uri.toString())
                    .returns(currentMode);

                controllerAccess.onToggleSqlCmd(target.uri);

                expect(
                    controllerAccess._outputContentProvider.setSqlCmdMode,
                ).to.have.been.calledWith(target.uri.toString(), nextMode);
                expect(controllerAccess._statusview.sqlCmdModeChanged).to.have.been.calledWith(
                    target.uri.toString(),
                    nextMode,
                );
                expect(
                    controllerAccess._sqlCmdLanguageFlavorTracker.update,
                ).to.have.been.calledWith(target, nextMode);
                expect(
                    controllerAccess._sqlCmdLanguageFlavorTracker.update,
                ).not.to.have.been.calledWith(document, sinon.match.any);
                expect(
                    controllerAccess._outputContentProvider.setSqlCmdMode,
                ).not.to.have.been.calledWith(testUri, sinon.match.any);
            });
        }

        test("does not fall back to the active editor when a lens document has closed", () => {
            sandbox.stub(vscode.workspace, "textDocuments").value([]);
            sandbox.stub(Utils, "isEditingSqlFile").returns(true);

            controllerAccess.onToggleSqlCmd(vscode.Uri.parse("file:///closed.sql"));

            expect(messageBoxes.showWarningMessage).to.have.been.calledWith(
                LocalizedConstants.msgOpenSqlFile,
            );
            expect(controllerAccess._sqlCmdLanguageFlavorTracker.update).not.to.have.been.called;
        });
    });

    test("sanitizeConnectionProfiles waits for connection settings initialization", async () => {
        const connectionStore = sandbox.createStubInstance(ConnectionStore);
        const connectionConfig = sandbox.createStubInstance(ConnectionConfig);
        connectionConfig.initialized = new Deferred<void>();
        sandbox.stub(connectionStore, "connectionConfig").get(() => connectionConfig);
        sandbox.stub(connectionManager, "connectionStore").get(() => connectionStore);
        const inspectStub = sandbox.stub().returns({});
        sandbox
            .stub(vscode.workspace, "getConfiguration")
            .returns({ inspect: inspectStub } as unknown as vscode.WorkspaceConfiguration);

        const sanitizing = mainController.sanitizeConnectionProfiles();
        await new Promise((resolve) => setImmediate(resolve));

        expect(inspectStub, "Settings should not be read before initialization").to.not.have.been
            .called;

        connectionConfig.initialized.resolve();
        await sanitizing;

        expect(inspectStub).to.have.been.calledOnceWith(Constants.connectionsArrayName);
    });

    suite("Delete Container", () => {
        let controllerAccess: MainControllerTestAccess;
        let connectionConfig: sinon.SinonStubbedInstance<ConnectionConfig>;

        function createContainerConnection(
            id: string,
            profileName: string,
            containerName: string,
        ): ConnectionProfile {
            const profile = new ConnectionProfile();
            profile.id = id;
            profile.profileName = profileName;
            profile.containerName = containerName;
            return profile;
        }

        function createContainerNode(profile: ConnectionProfile): ConnectionNode {
            const node = sandbox.createStubInstance(ConnectionNode);
            sandbox.stub(node, "connectionProfile").get(() => profile);
            return node;
        }

        setup(() => {
            controllerAccess = accessMainController(mainController);
            const connectionStore = sandbox.createStubInstance(ConnectionStore);
            connectionConfig = sandbox.createStubInstance(ConnectionConfig);
            sandbox.stub(connectionStore, "connectionConfig").get(() => connectionConfig);
            sandbox.stub(connectionManager, "connectionStore").get(() => connectionStore);
        });

        test("cancels deletion when shared container warning is dismissed", async () => {
            const selectedProfile = createContainerConnection(
                "selected",
                "Selected connection",
                "shared-container",
            );
            const otherProfile = createContainerConnection(
                "other",
                "Other connection",
                "shared-container",
            );
            connectionConfig.getConnections.resolves([selectedProfile, otherProfile]);
            const isContainerReadyStub = sandbox
                .stub(controllerAccess, "isContainerReadyForCommands")
                .resolves(true);

            await controllerAccess.deleteContainerForNode(createContainerNode(selectedProfile));

            expect(messageBoxes.showWarningMessage).to.have.been.calledOnceWithExactly(
                LocalizedConstants.LocalContainers.deleteSharedContainerConfirmation(
                    "shared-container",
                    ["Other connection"],
                ),
                { modal: true },
                LocalizedConstants.Common.delete,
            );
            expect(isContainerReadyStub).to.not.have.been.called;
            expect(messageBoxes.showInformationMessage).to.not.have.been.called;
        });

        test("continues deletion flow when shared container warning is confirmed", async () => {
            const selectedProfile = createContainerConnection(
                "selected",
                "Selected connection",
                "shared-container",
            );
            const otherProfile = createContainerConnection(
                "other",
                "Other connection",
                "shared-container",
            );
            connectionConfig.getConnections.resolves([selectedProfile, otherProfile]);
            messageBoxes.showWarningMessage.resolves(LocalizedConstants.Common.delete);
            const isContainerReadyStub = sandbox
                .stub(controllerAccess, "isContainerReadyForCommands")
                .resolves(false);

            await controllerAccess.deleteContainerForNode(createContainerNode(selectedProfile));

            expect(isContainerReadyStub).to.have.been.calledOnce;
            expect(messageBoxes.showInformationMessage).to.not.have.been.called;
        });

        test("allows deletion flow when only the selected connection uses the container", async () => {
            const selectedProfile = createContainerConnection(
                "selected",
                "Selected connection",
                "selected-container",
            );
            const unrelatedProfile = createContainerConnection(
                "other",
                "Other connection",
                "other-container",
            );
            connectionConfig.getConnections.resolves([selectedProfile, unrelatedProfile]);
            const isContainerReadyStub = sandbox
                .stub(controllerAccess, "isContainerReadyForCommands")
                .resolves(false);

            await controllerAccess.deleteContainerForNode(createContainerNode(selectedProfile));

            expect(messageBoxes.showWarningMessage).to.not.have.been.called;
            expect(isContainerReadyStub).to.have.been.calledOnce;
        });

        test("does not treat same-named containers on different engines as shared", async () => {
            const selectedProfile = createContainerConnection("selected", "Selected", "same-name");
            selectedProfile.containerEngine = "podman";
            const otherProfile = createContainerConnection("other", "Other", "same-name");
            connectionConfig.getConnections.resolves([selectedProfile, otherProfile]);
            sandbox.stub(controllerAccess, "isContainerReadyForCommands").resolves(false);

            await controllerAccess.deleteContainerForNode(createContainerNode(selectedProfile));

            expect(messageBoxes.showWarningMessage).not.to.have.been.called;
        });
    });

    suite("onRunCurrentStatement Tests", () => {
        let controllerAccess: MainControllerTestAccess;
        let runCurrentStatementStub: sinon.SinonStub;
        let runQueryStub: sinon.SinonStub;
        let ensureReadyToExecuteQueryStub: sinon.SinonStub;
        let statusView: unknown;

        setup(() => {
            controllerAccess = accessMainController(mainController);
            ensureReadyToExecuteQueryStub = sandbox
                .stub(mainController, "ensureReadyToExecuteQuery")
                .resolves(true);
            sandbox.stub(Utils, "getActiveTextEditorUri").returns("file:///test/query.sql");

            runCurrentStatementStub = sandbox.stub().resolves();
            runQueryStub = sandbox.stub().resolves();
            controllerAccess._outputContentProvider = {
                runCurrentStatement: runCurrentStatementStub,
                runQuery: runQueryStub,
            };
            statusView = {};
            controllerAccess._statusview = statusView;
        });

        test("runs the current statement when there is no selection", async () => {
            const selection = new vscode.Selection(1, 7, 1, 7);
            sandbox
                .stub(vscode.window, "activeTextEditor")
                .get(() => createQueryTextEditor(selection, "select 'a';\nselect 'b';"));

            await mainController.onRunCurrentStatement();

            expect(runCurrentStatementStub).to.have.been.calledOnceWithExactly(
                statusView,
                "file:///test/query.sql",
                {
                    startLine: 1,
                    startColumn: 7,
                    endLine: 0,
                    endColumn: 0,
                },
                "query.sql",
            );
            expect(runQueryStub).to.not.have.been.called;
        });

        test("runs selected text when there is a non-empty selection", async () => {
            const selection = new vscode.Selection(0, 0, 0, 11);
            sandbox
                .stub(vscode.window, "activeTextEditor")
                .get(() =>
                    createQueryTextEditor(selection, "select 'a'; select 'b';", "select 'a';"),
                );

            await mainController.onRunCurrentStatement();

            expect(runQueryStub).to.have.been.calledOnceWithExactly(
                statusView,
                "file:///test/query.sql",
                {
                    startLine: 0,
                    startColumn: 0,
                    endLine: 0,
                    endColumn: 11,
                },
                "query.sql",
            );
            expect(runCurrentStatementStub).to.not.have.been.called;
        });

        test("runs the originally selected text when selection changes while connecting", async () => {
            const originalSelection = new vscode.Selection(0, 0, 0, 11);
            const changedSelection = new vscode.Selection(1, 0, 1, 11);
            let activeEditor = createQueryTextEditor(
                originalSelection,
                "select 'a';\nselect 'b';",
                "select 'a';",
            );
            sandbox.stub(vscode.window, "activeTextEditor").get(() => activeEditor);
            ensureReadyToExecuteQueryStub.callsFake(async () => {
                activeEditor = createQueryTextEditor(
                    changedSelection,
                    "select 'a';\nselect 'b';",
                    "select 'b';",
                );
                return true;
            });

            await mainController.onRunCurrentStatement();

            expect(runQueryStub).to.have.been.calledOnceWithExactly(
                statusView,
                "file:///test/query.sql",
                {
                    startLine: 0,
                    startColumn: 0,
                    endLine: 0,
                    endColumn: 11,
                },
                "query.sql",
            );
            expect(runCurrentStatementStub).to.not.have.been.called;
        });

        test("runs the original current statement when cursor changes while connecting", async () => {
            const originalSelection = new vscode.Selection(0, 7, 0, 7);
            const changedSelection = new vscode.Selection(1, 7, 1, 7);
            let activeEditor = createQueryTextEditor(originalSelection, "select 'a';\nselect 'b';");
            sandbox.stub(vscode.window, "activeTextEditor").get(() => activeEditor);
            ensureReadyToExecuteQueryStub.callsFake(async () => {
                activeEditor = createQueryTextEditor(changedSelection, "select 'a';\nselect 'b';");
                return true;
            });

            await mainController.onRunCurrentStatement();

            expect(runCurrentStatementStub).to.have.been.calledOnceWithExactly(
                statusView,
                "file:///test/query.sql",
                {
                    startLine: 0,
                    startColumn: 7,
                    endLine: 0,
                    endColumn: 0,
                },
                "query.sql",
            );
            expect(runQueryStub).to.not.have.been.called;
        });

        test("shows information and does not execute when the selection contains only whitespace", async () => {
            const selection = new vscode.Selection(0, 0, 0, 4);
            sandbox
                .stub(vscode.window, "activeTextEditor")
                .get(() => createQueryTextEditor(selection, "    select 'a';", "    "));

            await mainController.onRunCurrentStatement();

            expect(messageBoxes.showInformationMessage).to.have.been.calledWith(
                LocalizedConstants.msgNoQueryTextToExecute,
            );
            expect(runQueryStub).to.not.have.been.called;
            expect(runCurrentStatementStub).to.not.have.been.called;
        });

        test("shows an error and does not execute when there are multiple selections", async () => {
            const selection = new vscode.Selection(0, 0, 0, 11);
            const secondSelection = new vscode.Selection(1, 0, 1, 11);
            sandbox
                .stub(vscode.window, "activeTextEditor")
                .get(() =>
                    createQueryTextEditor(selection, "select 'a';\nselect 'b';", "select 'a';", [
                        selection,
                        secondSelection,
                    ]),
                );

            await mainController.onRunCurrentStatement();

            expect(messageBoxes.showErrorMessage).to.have.been.calledOnceWithExactly(
                LocalizedConstants.msgMultipleSelectionModeNotSupported,
            );
            expect(runQueryStub).to.not.have.been.called;
            expect(runCurrentStatementStub).to.not.have.been.called;
        });

        test("shows information and does not execute when the document is empty", async () => {
            const selection = new vscode.Selection(0, 0, 0, 0);
            sandbox
                .stub(vscode.window, "activeTextEditor")
                .get(() => createQueryTextEditor(selection, ""));

            await mainController.onRunCurrentStatement();

            expect(messageBoxes.showInformationMessage).to.have.been.calledWith(
                LocalizedConstants.msgNoQueryTextToExecute,
            );
            expect(runQueryStub).to.not.have.been.called;
            expect(runCurrentStatementStub).to.not.have.been.called;
        });
    });

    suite("onRunQuery Tests", () => {
        let controllerAccess: MainControllerTestAccess;
        let runQueryStub: sinon.SinonStub;
        let ensureReadyToExecuteQueryStub: sinon.SinonStub;
        let statusView: unknown;

        setup(() => {
            controllerAccess = accessMainController(mainController);
            ensureReadyToExecuteQueryStub = sandbox
                .stub(mainController, "ensureReadyToExecuteQuery")
                .resolves(true);
            sandbox.stub(Utils, "getActiveTextEditorUri").returns("file:///test/query.sql");

            runQueryStub = sandbox.stub().resolves();
            controllerAccess._outputContentProvider = {
                runCurrentStatement: sandbox.stub().resolves(),
                runQuery: runQueryStub,
            };
            statusView = {};
            controllerAccess._statusview = statusView;
            connectionManager.refreshAzureAccountToken.resolves();
        });

        test("runs the originally selected query when selection changes while connecting", async () => {
            const originalSelection = new vscode.Selection(0, 0, 0, 11);
            const changedSelection = new vscode.Selection(1, 0, 1, 11);
            let activeEditor = createQueryTextEditor(
                originalSelection,
                "select 'a';\nselect 'b';",
                "select 'a';",
            );
            sandbox.stub(vscode.window, "activeTextEditor").get(() => activeEditor);
            ensureReadyToExecuteQueryStub.callsFake(async () => {
                activeEditor = createQueryTextEditor(
                    changedSelection,
                    "select 'a';\nselect 'b';",
                    "select 'b';",
                );
                return true;
            });

            await mainController.onRunQuery();

            expect(connectionManager.refreshAzureAccountToken).to.have.been.calledOnceWithExactly(
                "file:///test/query.sql",
            );
            expect(runQueryStub).to.have.been.calledOnceWithExactly(
                statusView,
                "file:///test/query.sql",
                {
                    startLine: 0,
                    startColumn: 0,
                    endLine: 0,
                    endColumn: 11,
                },
                "query.sql",
                undefined,
            );
        });

        test("shows information and does not execute when the document is empty", async () => {
            const selection = new vscode.Selection(0, 0, 0, 0);
            sandbox
                .stub(vscode.window, "activeTextEditor")
                .get(() => createQueryTextEditor(selection, ""));

            await mainController.onRunQuery();

            expect(messageBoxes.showInformationMessage).to.have.been.calledWith(
                LocalizedConstants.msgNoQueryTextToExecute,
            );
            expect(runQueryStub).to.not.have.been.called;
        });

        test("shows information and does not execute when the selection contains only whitespace", async () => {
            const selection = new vscode.Selection(0, 0, 0, 4);
            sandbox
                .stub(vscode.window, "activeTextEditor")
                .get(() => createQueryTextEditor(selection, "    select 'a';", "    "));

            await mainController.onRunQuery();

            expect(messageBoxes.showInformationMessage).to.have.been.calledWith(
                LocalizedConstants.msgNoQueryTextToExecute,
            );
            expect(runQueryStub).to.not.have.been.called;
        });
    });

    test("Proxy settings are checked on initialization", async () => {
        const httpHelperWarnSpy = sandbox.spy(
            VscodeHttpClient.prototype,
            "warnOnInvalidProxySettings",
        );

        new MainController(context, instantiationService, connectionManager);

        expect(
            httpHelperWarnSpy.calledOnce,
            "Expected warnOnInvalidProxySettings to be called once during initialization",
        ).to.be.true;
    });

    suite("Chat with Database telemetry", () => {
        setup(async () => {
            const controllerAccess = accessMainController(mainController);
            sandbox.stub(controllerAccess, "initialize").resolves(true);
            const statusView = new StatusView();
            controllerAccess._statusview = statusView;
            context.subscriptions.push(statusView);
            sandbox.stub(controllerAccess, "initializeQueryHistory");
            sandbox.stub(controllerAccess, "initializeBackgroundTasks");
            sandbox.stub(controllerAccess, "initializeRecentSqlFiles");
            sandbox.stub(controllerAccess, "initializeAgentPlugins");
            sandbox.stub(controllerAccess, "registerLanguageModelTools");
            const client = sandbox.createStubInstance(SqlToolsServiceClient);
            sandbox.stub(SqlToolsServiceClient, "instance").get(() => client);
            connectionManager.client = client;
            const notebook = sandbox.createStubInstance(notebookController.SqlNotebookController);
            sandbox.stub(notebookController, "SqlNotebookController").returns(notebook);
            sandbox.stub(notebookCopyOutput, "registerNotebookCopyOutput");
            const disposable = { dispose: sandbox.stub() };
            const connectionsChanged = new vscode.EventEmitter<void>();
            context.subscriptions.push(connectionsChanged);
            Object.defineProperty(connectionManager, "onConnectionsChanged", {
                value: connectionsChanged.event,
            });
            sandbox.stub(vscode.commands, "registerCommand").returns(disposable);
            sandbox.stub(vscode.languages, "registerCodeLensProvider").returns(disposable);
            sandbox.stub(vscode.window, "registerCustomEditorProvider").returns(disposable);
            sandbox.stub(vscode.window, "registerUriHandler").returns(disposable);
            sandbox
                .stub(vscode.workspace, "registerTextDocumentContentProvider")
                .returns(disposable);
            sandbox.stub(vscode.workspace, "onDidChangeConfiguration").returns(disposable);
            await mainController.activate();
        });

        test("the SQLCMD command forwards a CodeLens document URI to the shared toggle handler", () => {
            const toggle = sandbox.stub(accessMainController(mainController), "onToggleSqlCmd");
            const registration = (vscode.commands.registerCommand as sinon.SinonStub).args.find(
                ([command]) => command === Constants.cmdToggleSqlCmd,
            );
            const uri = vscode.Uri.parse("file:///nonactive.sql");

            registration[1](uri);

            expect(toggle).to.have.been.calledWith(uri);
        });

        const findCommandHandler = (command: string) =>
            (vscode.commands.registerCommand as sinon.SinonStub).args.find(
                ([registered]) => registered === command,
            )[1] as (node?: TreeNodeInfo) => Promise<void>;

        const paletteCommands: [string, string][] = [
            [Constants.cmdFlatFileImport, LocalizedConstants.msgSelectNodeToImportData],
            [Constants.cmdBackupDatabase, LocalizedConstants.msgSelectDatabaseNodeToBackUp],
            [Constants.cmdRestoreDatabase, LocalizedConstants.msgSelectNodeToRestore],
        ];
        for (const [paletteCommand, message] of paletteCommands) {
            test(`${paletteCommand} without a node or selection asks for an Object Explorer node`, async () => {
                mainController.objectExplorerTree = {
                    selection: [],
                } as unknown as vscode.TreeView<TreeNodeInfo>;
                messageBoxes.showErrorMessage.resetHistory();

                await findCommandHandler(paletteCommand)(undefined);

                expect(messageBoxes.showErrorMessage).to.have.been.calledOnceWith(message);
            });
        }

        test("Import data from the Command Palette uses the Object Explorer selection", async () => {
            const profile = new ConnectionProfile();
            profile.server = "localhost";
            const node = sandbox.createStubInstance(ConnectionNode);
            sandbox.stub(node, "connectionProfile").get(() => profile);
            sandbox.stub(node, "context").get(() => ({ type: Constants.serverLabel, subType: "" }));
            mainController.objectExplorerTree = {
                selection: [node],
            } as unknown as vscode.TreeView<TreeNodeInfo>;
            connectionManager.getUriForConnection.withArgs(profile).returns("connection-uri");
            connectionManager.listDatabases.withArgs("connection-uri").resolves([]);
            messageBoxes.showErrorMessage.resetHistory();

            await findCommandHandler(Constants.cmdFlatFileImport)(undefined);

            expect(connectionManager.listDatabases).to.have.been.calledOnceWith("connection-uri");
            expect(messageBoxes.showErrorMessage).to.have.been.calledOnceWith(
                LocalizedConstants.FlatFileImport.noDatabasesFoundToImportInto,
            );
        });

        const selectedNode = (type: string, subType: string) => {
            const profile = new ConnectionProfile();
            profile.server = "localhost";
            const node = sandbox.createStubInstance(TreeNodeInfo);
            sandbox.stub(node, "connectionProfile").get(() => profile);
            sandbox.stub(node, "context").get(() => ({ type, subType }));
            mainController.objectExplorerTree = {
                selection: [node],
            } as unknown as vscode.TreeView<TreeNodeInfo>;
            messageBoxes.showErrorMessage.resetHistory();
        };

        test("Backup Database from the Command Palette with a server node selected asks for a database node", async () => {
            selectedNode(Constants.serverLabel, "");

            await findCommandHandler(Constants.cmdBackupDatabase)(undefined);

            expect(messageBoxes.showErrorMessage).to.have.been.calledWith(
                LocalizedConstants.msgSelectDatabaseNodeToBackUp,
            );
        });

        test("Import data from the Command Palette with a folder node selected asks for a server or database node", async () => {
            selectedNode(Constants.folderLabel, "Security");

            await findCommandHandler(Constants.cmdFlatFileImport)(undefined);

            expect(messageBoxes.showErrorMessage).to.have.been.calledWith(
                LocalizedConstants.msgSelectNodeToImportData,
            );
            expect(connectionManager.listDatabases).not.to.have.been.called;
        });

        test("Restore Database from the Command Palette with a folder node selected asks for a server or database node", async () => {
            selectedNode(Constants.folderLabel, "Security");

            await findCommandHandler(Constants.cmdRestoreDatabase)(undefined);

            expect(messageBoxes.showErrorMessage).to.have.been.calledWith(
                LocalizedConstants.msgSelectNodeToRestore,
            );
        });

        teardown(() => {
            for (const disposable of context.subscriptions) {
                disposable.dispose();
            }
        });

        const command = Constants.cmdChatWithDatabaseInAgentMode;
        for (const database of ["database-b", LocalizedConstants.defaultDatabaseLabel]) {
            test(`${command} scopes metadata to ${database}`, async () => {
                const { sendActionEvent } = stubTelemetry(sandbox);
                const node = sandbox.createStubInstance(TreeNodeInfo);
                const profile = new ConnectionProfile();
                profile.server = "localhost";
                profile.database = "database-a";
                profile.user = "user";
                sandbox.stub(node, "connectionProfile").get(() => profile);
                sandbox.stub(ObjectExplorerUtils, "getDatabaseName").returns(database);
                const targetDatabase =
                    database === LocalizedConstants.defaultDatabaseLabel ? "" : database;
                const serverInfo = { engineEditionId: 5 } as IServerInfo;
                connectionManager.getServerInfo
                    .withArgs(profile, targetDatabase)
                    .returns(serverInfo);
                const editor = createMockTextEditor("file:///chat.sql");
                sandbox.stub(vscode.window, "activeTextEditor").get(() => editor);
                const activeConnection = new ConnectionInfo();
                activeConnection.credentials = { ...profile, database: targetDatabase };
                connectionManager.getConnectionInfo.returns(activeConnection);
                sandbox.stub(vscode.commands, "executeCommand").resolves();
                sandbox
                    .stub(accessMainController(mainController), "findChatOpenAgentCommand")
                    .resolves("workbench.action.chat.open");

                const [handler] = mainController["_event"].listeners(command);
                await handler(node);

                expect(sendActionEvent).to.have.been.calledWith(
                    TelemetryViews.MssqlCopilot,
                    TelemetryActions.ChatWithDatabaseInAgentMode,
                    { connectionInfo: profile, serverInfo },
                );
                expect(connectionManager.getServerInfo).to.have.been.calledWith(
                    profile,
                    targetDatabase,
                );
                expect(profile.database).to.equal("database-a");
            });
        }
    });

    suite("ensureReadyToExecuteQuery Tests", () => {
        test("returns true when the active SQL editor is already connected", async () => {
            const testUri = "file:///test/connected.sql";
            sandbox.stub(Utils, "getActiveTextEditorUri").returns(testUri);
            sandbox.stub(Utils, "isEditingSqlFile").returns(true);
            connectionManager.isConnected.withArgs(testUri).returns(true);

            const result = await mainController.ensureReadyToExecuteQuery();

            expect(result).to.equal(true);
            expect(connectionManager.isConnecting).to.not.have.been.called;
        });

        test("returns true after prompting and connecting", async () => {
            const testUri = "file:///test/notConnected.sql";
            sandbox.stub(Utils, "getActiveTextEditorUri").returns(testUri);
            sandbox.stub(Utils, "isEditingSqlFile").returns(true);
            connectionManager.isConnected.withArgs(testUri).returns(false);
            connectionManager.isConnecting.withArgs(testUri).returns(false);
            const promptToConnectStub = sandbox
                .stub(mainController, "promptToConnect")
                .resolves(true);

            const result = await mainController.ensureReadyToExecuteQuery();

            expect(result).to.equal(true);
            expect(promptToConnectStub).to.have.been.calledOnce;
        });

        test("returns false and shows info message when connection is in progress", async () => {
            const testUri = "file:///test/connecting.sql";

            // Make the active editor a SQL file so ensureActiveSqlFile passes
            // and the isConnecting path is exercised.
            sandbox.stub(Utils, "getActiveTextEditorUri").returns(testUri);
            sandbox.stub(Utils, "isEditingSqlFile").returns(true);

            // connectionManager is already a stub from the outer setup
            connectionManager.isConnected.withArgs(testUri).returns(false);
            connectionManager.isConnecting.withArgs(testUri).returns(true);

            // Mock promptToConnect to detect if it's accidentally called
            let promptToConnectCalled = false;
            const originalPromptToConnect = mainController.promptToConnect.bind(mainController);
            mainController.promptToConnect = async () => {
                promptToConnectCalled = true;
                return true;
            };

            try {
                const result = await mainController.ensureReadyToExecuteQuery();

                expect(result).to.equal(
                    false,
                    "Should return false when connection is in progress",
                );
                expect(messageBoxes.showInformationMessage).to.have.been.calledOnceWith(
                    LocalizedConstants.msgConnectionInProgress,
                );
                expect(promptToConnectCalled).to.equal(
                    false,
                    "promptToConnect should not be called when connection is already in progress",
                );
            } finally {
                mainController.promptToConnect = originalPromptToConnect;
            }
        });
    });

    suite("Schema Designer Copilot Agent Command", () => {
        const createIsolatedController = () => {
            const isolatedConnectionManager = sandbox.createStubInstance(ConnectionManager);
            const isolatedContext = stubExtensionContext(sandbox);
            const isolatedController = new MainController(
                isolatedContext,
                stubInstantiationService(sandbox),
                isolatedConnectionManager,
            );
            return { isolatedController };
        };

        test("shows error when no active schema designer exists", async () => {
            const { isolatedController } = createIsolatedController();
            const controllerAccess = accessMainController(isolatedController);
            const { sendActionEvent } = stubTelemetry(sandbox);
            const showErrorMessageStub = messageBoxes.showErrorMessage;
            const findChatOpenAgentCommandStub = sandbox.stub(
                controllerAccess,
                "findChatOpenAgentCommand",
            );
            sandbox.stub(SchemaDesignerWebviewManager, "getInstance").returns({
                getActiveDesigner: sandbox.stub().returns(undefined),
            } as unknown as SchemaDesignerWebviewManager);

            await controllerAccess.openCopilotChatFromUi({
                scenario: "schemaDesigner",
                entryPoint: "schemaDesignerToolbar",
            });

            expect(findChatOpenAgentCommandStub).to.not.have.been.called;
            expect(showErrorMessageStub).to.have.been.calledOnceWith(
                LocalizedConstants.MssqlChatAgent.schemaDesignerNoActiveDesigner,
            );
            expect(sendActionEvent).to.have.been.calledWith(
                TelemetryViews.SchemaDesigner,
                TelemetryActions.Open,
                {
                    additionalProps: {
                        entryPoint: "schemaDesignerToolbar",
                        scenario: "schemaDesigner",
                        mode: "agent",
                        success: "false",
                        reason: "noActiveDesigner",
                    },
                },
            );
        });

        test("shows error when chat command is unavailable", async () => {
            const { isolatedController } = createIsolatedController();
            const controllerAccess = accessMainController(isolatedController);
            const showErrorMessageStub = messageBoxes.showErrorMessage;
            sandbox.stub(SchemaDesignerWebviewManager, "getInstance").returns({
                getActiveDesigner: sandbox.stub().returns({}),
            } as unknown as SchemaDesignerWebviewManager);
            sandbox.stub(controllerAccess, "findChatOpenAgentCommand").resolves(undefined);

            await controllerAccess.openCopilotChatFromUi({
                scenario: "schemaDesigner",
                entryPoint: "schemaDesignerToolbar",
            });

            expect(showErrorMessageStub).to.have.been.calledOnceWith(
                LocalizedConstants.MssqlChatAgent.chatCommandNotAvailable,
            );
        });

        test("opens chat with schema designer starter prompt when chat command is available", async () => {
            const { isolatedController } = createIsolatedController();
            const controllerAccess = accessMainController(isolatedController);
            const showErrorMessageStub = messageBoxes.showErrorMessage;
            const executeCommandStub = sandbox
                .stub(vscode.commands, "executeCommand")
                .resolves(undefined);
            sandbox.stub(SchemaDesignerWebviewManager, "getInstance").returns({
                getActiveDesigner: sandbox.stub().returns({}),
            } as unknown as SchemaDesignerWebviewManager);
            sandbox
                .stub(controllerAccess, "findChatOpenAgentCommand")
                .resolves(Constants.vscodeWorkbenchChatOpenAgent);

            await controllerAccess.openCopilotChatFromUi({
                scenario: "schemaDesigner",
                entryPoint: "schemaDesignerToolbar",
            });

            expect(showErrorMessageStub).to.not.have.been.called;
            expect(executeCommandStub).to.have.been.calledWith(
                Constants.vscodeWorkbenchChatOpenAgent,
                Prompts.schemaDesignerAgentPrompt,
            );
        });

        test("opens chat with dab starter prompt and sends telemetry", async () => {
            const { isolatedController } = createIsolatedController();
            const controllerAccess = accessMainController(isolatedController);
            const { sendActionEvent } = stubTelemetry(sandbox);
            const showErrorMessageStub = messageBoxes.showErrorMessage;
            const executeCommandStub = sandbox
                .stub(vscode.commands, "executeCommand")
                .resolves(undefined);
            sandbox.stub(SchemaDesignerWebviewManager, "getInstance").returns({
                getActiveDesigner: sandbox.stub().returns({}),
            } as unknown as SchemaDesignerWebviewManager);
            sandbox
                .stub(controllerAccess, "findChatOpenAgentCommand")
                .resolves(Constants.vscodeWorkbenchChatOpenAgent);

            await controllerAccess.openCopilotChatFromUi({
                scenario: "dab",
                entryPoint: "dabToolbar",
            });

            expect(showErrorMessageStub).to.not.have.been.called;
            expect(executeCommandStub).to.have.been.calledWith(
                Constants.vscodeWorkbenchChatOpenAgent,
                Prompts.dabAgentPrompt,
            );
            expect(sendActionEvent).to.have.been.calledWith(
                TelemetryViews.SchemaDesigner,
                TelemetryActions.Open,
                {
                    additionalProps: {
                        entryPoint: "dabToolbar",
                        scenario: "dab",
                        mode: "agent",
                        success: "true",
                    },
                },
            );
        });

        test("opens chat with prompt override when provided", async () => {
            const { isolatedController } = createIsolatedController();
            const controllerAccess = accessMainController(isolatedController);
            const showErrorMessageStub = messageBoxes.showErrorMessage;
            const executeCommandStub = sandbox
                .stub(vscode.commands, "executeCommand")
                .resolves(undefined);
            sandbox.stub(SchemaDesignerWebviewManager, "getInstance").returns({
                getActiveDesigner: sandbox.stub().returns({}),
            } as unknown as SchemaDesignerWebviewManager);
            sandbox
                .stub(controllerAccess, "findChatOpenAgentCommand")
                .resolves(Constants.vscodeWorkbenchChatOpenAgent);

            await controllerAccess.openCopilotChatFromUi({
                scenario: "schemaDesigner",
                entryPoint: "schemaDesignerPublishDialogError",
                prompt: "custom GHCP fix prompt",
            });

            expect(showErrorMessageStub).to.not.have.been.called;
            expect(executeCommandStub).to.have.been.calledWith(
                Constants.vscodeWorkbenchChatOpenAgent,
                "custom GHCP fix prompt",
            );
        });
    });

    suite("DAB tool registration", () => {
        test("registers mssql_dab with a show callback that opens the DAB view", async () => {
            const registerToolStub = sandbox
                .stub(vscode.lm, "registerTool")
                .returns({ dispose: sandbox.stub() } as vscode.Disposable);
            const isolatedConnectionManager = sandbox.createStubInstance(ConnectionManager);
            const isolatedContext = stubExtensionContext(sandbox);
            const mockDesigner = sandbox.createStubInstance(SchemaDesignerWebviewController);
            const getSchemaDesignerStub = sandbox.stub().resolves(mockDesigner);
            sandbox.stub(SchemaDesignerWebviewManager, "getInstance").returns({
                getSchemaDesigner: getSchemaDesignerStub,
            } as unknown as SchemaDesignerWebviewManager);

            isolatedConnectionManager.getConnectionInfo.withArgs("dab-connection").returns({
                credentials: { database: "AdventureWorks" },
            } as unknown as ReturnType<ConnectionManager["getConnectionInfo"]>);

            const isolatedController = new MainController(
                isolatedContext,
                stubInstantiationService(sandbox),
                isolatedConnectionManager,
            );
            const controllerAccess = accessMainController(isolatedController);
            controllerAccess.registerLanguageModelTools();

            const dabToolRegistration = registerToolStub
                .getCalls()
                .find((call) => call.args[0] === Constants.copilotDabToolName);

            expect(dabToolRegistration, "Expected mssql_dab tool registration").to.not.be.undefined;

            const dabTool = dabToolRegistration?.args[1] as DabTool;
            const result = JSON.parse(
                await dabTool.call(
                    {
                        input: {
                            operation: "show",
                            connectionId: "dab-connection",
                        },
                    } as unknown as Parameters<DabTool["call"]>[0],
                    {} as vscode.CancellationToken,
                ),
            );

            expect(result.success).to.equal(true);
            expect(getSchemaDesignerStub).to.have.been.calledOnceWith(
                isolatedContext,
                isolatedController,
                isolatedController.schemaDesignerService,
                "AdventureWorks",
                undefined,
                "dab-connection",
            );
            expect(mockDesigner.showView).to.have.been.calledOnceWith(
                SchemaDesigner.SchemaDesignerActiveView.Dab,
            );
            expect(mockDesigner.revealToForeground).to.have.been.calledOnce;
        });
    });

    suite("migrateTransferActiveEditorConnectionsSetting", () => {
        let controller: MainController;
        let controllerAccess: MainControllerTestAccess;
        let configStub: sinon.SinonStub;
        let inspectStub: sinon.SinonStub;
        let updateStub: sinon.SinonStub;
        let sendActionEvent: sinon.SinonStub;
        let sendErrorEvent: sinon.SinonStub;

        setup(() => {
            controller = new MainController(context, instantiationService, connectionManager);
            controllerAccess = accessMainController(controller);

            ({ sendActionEvent, sendErrorEvent } = stubTelemetry(sandbox));

            inspectStub = sandbox.stub();
            updateStub = sandbox.stub().resolves();

            // WorkspaceConfiguration is an interface — plain stub object is required
            const mockConfig = {
                inspect: inspectStub,
                update: updateStub,
            } as unknown as vscode.WorkspaceConfiguration;

            configStub = sandbox.stub(vscode.workspace, "getConfiguration").returns(mockConfig);
        });
        /* eslint-disable @typescript-eslint/no-deprecated */
        test("migrates true → transferActive at Global scope and clears old setting", async () => {
            inspectStub
                .withArgs(Constants.configTransferActiveEditorConnections)
                .returns({ globalValue: true, workspaceValue: undefined });

            await controllerAccess.migrateTransferActiveEditorConnectionsSetting();

            expect(updateStub).to.have.been.calledWith(
                Constants.configNewEditorConnectionBehavior,
                Constants.NewEditorConnectionBehavior.TransferActive,
                vscode.ConfigurationTarget.Global,
            );
            expect(updateStub).to.have.been.calledWith(
                Constants.configTransferActiveEditorConnections,
                undefined,
                vscode.ConfigurationTarget.Global,
            );
            // workspace scope was undefined — no workspace writes
            expect(
                updateStub.args.filter(
                    ([, , scope]) => scope === vscode.ConfigurationTarget.Workspace,
                ),
            ).to.have.lengthOf(0);
            expect(sendActionEvent).to.have.been.calledOnceWith(
                TelemetryViews.General,
                TelemetryActions.MigrateEditorConnectionBehavior,
                {
                    additionalProps: {
                        migratedValue: Constants.NewEditorConnectionBehavior.TransferActive,
                        scope: "global",
                    },
                },
            );
            expect(sendErrorEvent).to.not.have.been.called;
        });

        test("migrates false → none at Global scope and clears old setting", async () => {
            inspectStub
                .withArgs(Constants.configTransferActiveEditorConnections)
                .returns({ globalValue: false, workspaceValue: undefined });

            await controllerAccess.migrateTransferActiveEditorConnectionsSetting();

            expect(updateStub).to.have.been.calledWith(
                Constants.configNewEditorConnectionBehavior,
                Constants.NewEditorConnectionBehavior.None,
                vscode.ConfigurationTarget.Global,
            );
            expect(updateStub).to.have.been.calledWith(
                Constants.configTransferActiveEditorConnections,
                undefined,
                vscode.ConfigurationTarget.Global,
            );
            expect(sendActionEvent).to.have.been.calledOnceWith(
                TelemetryViews.General,
                TelemetryActions.MigrateEditorConnectionBehavior,
                {
                    additionalProps: {
                        migratedValue: Constants.NewEditorConnectionBehavior.None,
                        scope: "global",
                    },
                },
            );
        });

        test("migrates true → transferActive at Workspace scope and clears old setting", async () => {
            inspectStub
                .withArgs(Constants.configTransferActiveEditorConnections)
                .returns({ globalValue: undefined, workspaceValue: true });

            await controllerAccess.migrateTransferActiveEditorConnectionsSetting();

            expect(updateStub).to.have.been.calledWith(
                Constants.configNewEditorConnectionBehavior,
                Constants.NewEditorConnectionBehavior.TransferActive,
                vscode.ConfigurationTarget.Workspace,
            );
            expect(updateStub).to.have.been.calledWith(
                Constants.configTransferActiveEditorConnections,
                undefined,
                vscode.ConfigurationTarget.Workspace,
            );
            // global scope was undefined — no global writes
            expect(
                updateStub.args.filter(
                    ([, , scope]) => scope === vscode.ConfigurationTarget.Global,
                ),
            ).to.have.lengthOf(0);
            expect(sendActionEvent).to.have.been.calledOnceWith(
                TelemetryViews.General,
                TelemetryActions.MigrateEditorConnectionBehavior,
                {
                    additionalProps: {
                        migratedValue: Constants.NewEditorConnectionBehavior.TransferActive,
                        scope: "workspace",
                    },
                },
            );
        });

        test("migrates both Global and Workspace scopes when both are explicitly set", async () => {
            inspectStub
                .withArgs(Constants.configTransferActiveEditorConnections)
                .returns({ globalValue: true, workspaceValue: false });

            await controllerAccess.migrateTransferActiveEditorConnectionsSetting();

            expect(updateStub).to.have.been.calledWith(
                Constants.configNewEditorConnectionBehavior,
                Constants.NewEditorConnectionBehavior.TransferActive,
                vscode.ConfigurationTarget.Global,
            );
            expect(updateStub).to.have.been.calledWith(
                Constants.configTransferActiveEditorConnections,
                undefined,
                vscode.ConfigurationTarget.Global,
            );
            expect(updateStub).to.have.been.calledWith(
                Constants.configNewEditorConnectionBehavior,
                Constants.NewEditorConnectionBehavior.None,
                vscode.ConfigurationTarget.Workspace,
            );
            expect(updateStub).to.have.been.calledWith(
                Constants.configTransferActiveEditorConnections,
                undefined,
                vscode.ConfigurationTarget.Workspace,
            );
            expect(sendActionEvent).to.have.been.calledTwice;
            expect(sendActionEvent.firstCall).to.have.been.calledWith(
                TelemetryViews.General,
                TelemetryActions.MigrateEditorConnectionBehavior,
                {
                    additionalProps: {
                        migratedValue: Constants.NewEditorConnectionBehavior.TransferActive,
                        scope: "global",
                    },
                },
            );
            expect(sendActionEvent.secondCall).to.have.been.calledWith(
                TelemetryViews.General,
                TelemetryActions.MigrateEditorConnectionBehavior,
                {
                    additionalProps: {
                        migratedValue: Constants.NewEditorConnectionBehavior.None,
                        scope: "workspace",
                    },
                },
            );
        });

        test("is a no-op when the old setting was never explicitly set", async () => {
            inspectStub
                .withArgs(Constants.configTransferActiveEditorConnections)
                .returns({ globalValue: undefined, workspaceValue: undefined });

            await controllerAccess.migrateTransferActiveEditorConnectionsSetting();

            expect(updateStub).to.not.have.been.called;
            expect(sendActionEvent).to.not.have.been.called;
            expect(sendErrorEvent).to.not.have.been.called;
        });

        test("sends error telemetry and does not throw when config.update fails", async () => {
            const writeError = new Error("write failed");
            inspectStub
                .withArgs(Constants.configTransferActiveEditorConnections)
                .returns({ globalValue: true, workspaceValue: undefined });

            updateStub.rejects(writeError);

            // Should not throw
            await controllerAccess.migrateTransferActiveEditorConnectionsSetting();

            expect(sendActionEvent).to.not.have.been.called;
            expect(sendErrorEvent).to.have.been.calledOnceWith(
                TelemetryViews.General,
                TelemetryActions.MigrateEditorConnectionBehavior,
                {
                    error: writeError,
                    includeErrorMessage: false,
                    additionalProps: { scope: "global" },
                },
            );
        });

        test("uses getConfiguration() without a section argument", async () => {
            inspectStub
                .withArgs(Constants.configTransferActiveEditorConnections)
                .returns({ globalValue: undefined, workspaceValue: undefined });

            await controllerAccess.migrateTransferActiveEditorConnectionsSetting();

            expect(configStub).to.have.been.calledWithExactly();
        });
        /* eslint-enable @typescript-eslint/no-deprecated */
    });

    suite("migrateCollapseConnectionGroupsOnStartupSetting", () => {
        let controllerAccess: MainControllerTestAccess;
        let inspectStub: sinon.SinonStub;
        let updateStub: sinon.SinonStub;
        let sendActionEvent: sinon.SinonStub;

        setup(() => {
            controllerAccess = accessMainController(
                new MainController(context, instantiationService, connectionManager),
            );
            ({ sendActionEvent } = stubTelemetry(sandbox));

            inspectStub = sandbox.stub();
            updateStub = sandbox.stub().resolves();
            sandbox.stub(vscode.workspace, "getConfiguration").returns({
                inspect: inspectStub,
                update: updateStub,
            } as unknown as vscode.WorkspaceConfiguration);
        });
        /* eslint-disable @typescript-eslint/no-deprecated */
        test("migrates true → collapsed and clears the old setting", async () => {
            inspectStub
                .withArgs(Constants.configObjectExplorerCollapseConnectionGroupsOnStartup)
                .returns({ globalValue: true, workspaceValue: undefined });

            await controllerAccess.migrateCollapseConnectionGroupsOnStartupSetting();

            expect(updateStub).to.have.been.calledWith(
                Constants.configObjectExplorerDefaultGroupExpansion,
                Constants.DefaultGroupExpansion.Collapsed,
                vscode.ConfigurationTarget.Global,
            );
            expect(updateStub).to.have.been.calledWith(
                Constants.configObjectExplorerCollapseConnectionGroupsOnStartup,
                undefined,
                vscode.ConfigurationTarget.Global,
            );
            expect(sendActionEvent).to.have.been.calledWith(
                TelemetryViews.General,
                TelemetryActions.MigrateObjectExplorerDefaultGroupExpansion,
                {
                    additionalProps: {
                        migratedValue: Constants.DefaultGroupExpansion.Collapsed,
                        scope: "global",
                    },
                },
            );
        });

        test("migrates false → expanded and clears the old setting", async () => {
            inspectStub
                .withArgs(Constants.configObjectExplorerCollapseConnectionGroupsOnStartup)
                .returns({ globalValue: undefined, workspaceValue: false });

            await controllerAccess.migrateCollapseConnectionGroupsOnStartupSetting();

            expect(updateStub).to.have.been.calledWith(
                Constants.configObjectExplorerDefaultGroupExpansion,
                Constants.DefaultGroupExpansion.Expanded,
                vscode.ConfigurationTarget.Workspace,
            );
            expect(updateStub).to.have.been.calledWith(
                Constants.configObjectExplorerCollapseConnectionGroupsOnStartup,
                undefined,
                vscode.ConfigurationTarget.Workspace,
            );
        });

        test("leaves the preserved default in effect when the old setting was never set", async () => {
            inspectStub
                .withArgs(Constants.configObjectExplorerCollapseConnectionGroupsOnStartup)
                .returns({ globalValue: undefined, workspaceValue: undefined });

            await controllerAccess.migrateCollapseConnectionGroupsOnStartupSetting();

            expect(updateStub).to.not.have.been.called;
            expect(sendActionEvent).to.not.have.been.called;
        });
        /* eslint-enable @typescript-eslint/no-deprecated */
    });

    suite("removeConnectionGroup", () => {
        let controllerAccess: MainControllerTestAccess;
        let connectionConfig: sinon.SinonStubbedInstance<ConnectionConfig>;
        let groupExpansionStateStore: ConnectionGroupExpansionStateStore;
        let parentGroup: ConnectionGroupNode;

        setup(async () => {
            controllerAccess = accessMainController(mainController);
            const connectionStore = sandbox.createStubInstance(ConnectionStore);
            connectionConfig = sandbox.createStubInstance(ConnectionConfig);
            connectionConfig.removeGroup.resolves(true);
            sandbox.stub(connectionStore, "connectionConfig").get(() => connectionConfig);
            sandbox.stub(connectionManager, "connectionStore").get(() => connectionStore);

            groupExpansionStateStore = new ConnectionGroupExpansionStateStore(
                createInMemoryMemento(),
            );
            controllerAccess._groupExpansionStateStore = groupExpansionStateStore;

            parentGroup = new ConnectionGroupNode({
                id: "parent",
                name: "Parent",
                configSource: vscode.ConfigurationTarget.Global,
            });
            parentGroup.addChild(
                new ConnectionGroupNode({
                    id: "child",
                    name: "Child",
                    configSource: vscode.ConfigurationTarget.Global,
                }),
            );

            for (const groupId of ["parent", "child", "unrelated"]) {
                await groupExpansionStateStore.setExpanded(groupId, false);
            }
        });

        test("clears saved expansion state for the deleted group and its subgroups", async () => {
            await controllerAccess.removeConnectionGroup(parentGroup, "delete");

            expect(connectionConfig.removeGroup).to.have.been.calledWith("parent", "delete");
            expect(groupExpansionStateStore.isExpanded("parent")).to.be.undefined;
            expect(groupExpansionStateStore.isExpanded("child")).to.be.undefined;
            expect(groupExpansionStateStore.isExpanded("unrelated")).to.equal(false);
        });

        test("keeps saved expansion state for subgroups that are moved", async () => {
            await controllerAccess.removeConnectionGroup(parentGroup, "move");

            expect(connectionConfig.removeGroup).to.have.been.calledWith("parent", "move");
            expect(groupExpansionStateStore.isExpanded("parent")).to.be.undefined;
            expect(groupExpansionStateStore.isExpanded("child")).to.equal(false);
        });
    });

    suite("Search Database connection resolution", () => {
        const controllerAccess = () =>
            mainController as unknown as {
                getSearchDatabaseConnection(node?: TreeNodeInfo): IConnectionInfo | undefined;
            };

        test("uses the database of the Object Explorer node when invoked from the tree", () => {
            const node = {
                nodeType: "Table",
                metadata: { metadataTypeName: "Table", name: "Users" },
                connectionProfile: { server: "tree-server", database: "master" },
                parentNode: {
                    metadata: { metadataTypeName: Constants.databaseString, name: "NodeDB" },
                },
            } as unknown as TreeNodeInfo;

            const connection = controllerAccess().getSearchDatabaseConnection(node);

            expect(connection).to.deep.equal({ server: "tree-server", database: "NodeDB" });
        });

        test("falls back to the node's connection database when the tree has no database context", () => {
            const node = {
                nodeType: Constants.serverLabel,
                connectionProfile: { server: "tree-server", database: "ServerDB" },
            } as unknown as TreeNodeInfo;

            const connection = controllerAccess().getSearchDatabaseConnection(node);

            expect(connection).to.deep.equal({ server: "tree-server", database: "ServerDB" });
        });

        test("uses the active editor connection when no node is provided", () => {
            const activeEditorUri = "file:///test/query.sql";
            const credentials = { server: "active-server", database: "ActiveDB" };
            sandbox.stub(Utils, "getActiveTextEditorUri").returns(activeEditorUri);
            connectionManager.getConnectionInfo
                .withArgs(activeEditorUri)
                .returns({ credentials } as ConnectionInfo);

            const connection = controllerAccess().getSearchDatabaseConnection();

            expect(connection).to.equal(credentials);
        });

        test("returns undefined when there is no node and no active editor connection", () => {
            sandbox.stub(Utils, "getActiveTextEditorUri").returns(undefined);

            expect(controllerAccess().getSearchDatabaseConnection()).to.be.undefined;
        });
    });

    suite("Dependency injection", () => {
        test("createInstance resolves the container-owned IInstantiationService for MainController", () => {
            const builder = new InstantiationServiceBuilder();
            builder.define(IExtensionContextService, new ExtensionContextService(context));
            const sealedInstantiationService = builder.seal();

            const createdController = sealedInstantiationService.createInstance(
                MainController,
                context,
            );

            expect(createdController["_instantiationService"]).to.equal(sealedInstantiationService);

            sealedInstantiationService.dispose();
        });

        test("Resolves a cached AccountStore instance backed by the registered extension context", () => {
            const builder = new InstantiationServiceBuilder();
            builder.define(IExtensionContextService, new ExtensionContextService(context));
            builder.define(IAccountStore, new ServiceDescriptor(AccountStore));
            const instantiationService = builder.seal();

            const first = instantiationService.invokeFunction((accessor) =>
                accessor.get(IAccountStore),
            );
            const second = instantiationService.invokeFunction((accessor) =>
                accessor.get(IAccountStore),
            );

            expect(first).to.equal(second);

            instantiationService.dispose();
        });
    });
});
