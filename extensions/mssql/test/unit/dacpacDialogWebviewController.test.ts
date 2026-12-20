/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/
import * as vscode from "vscode";
import * as sinon from "sinon";
import sinonChai from "sinon-chai";
import * as chai from "chai";
import { expect } from "chai";
import * as jsonRpc from "vscode-jsonrpc/node";
import {
    DacpacDialogWebviewController,
    DACPAC_EXTENSION,
    BACPAC_EXTENSION,
} from "../../src/controllers/dacpacDialogWebviewController";
import ConnectionManager, { ConnectionInfo } from "../../src/controllers/connectionManager";
import * as telemetry from "extension-toolkit/vscode/telemetry";
import { TelemetryActions } from "../../src/sharedInterfaces/telemetry";
import { DacFxService } from "../../src/services/dacFxService";
import {
    CancelDacpacDialogWebviewNotification,
    ConfirmDeployToExistingWebviewRequest,
    ConnectToServerWebviewRequest,
    DacpacDialogTelemetryEventName,
    DacpacDialogTelemetryNotification,
    DacpacDialogResult,
    DacPacDialogOperationType,
    DeployDacpacWebviewRequest,
    ExportBacpacWebviewRequest,
    ExtractDacpacWebviewRequest,
    GetSuggestedDatabaseNameWebviewRequest,
    GetSuggestedOutputPathWebviewRequest,
    ImportBacpacWebviewRequest,
    InitializeConnectionWebviewRequest,
    ListConnectionsWebviewRequest,
    ListDatabasesWebviewRequest,
    ValidateDatabaseNameWebviewRequest,
    ValidateFilePathWebviewRequest,
    BrowseInputFileWebviewRequest,
    BrowseOutputFileWebviewRequest,
    type DacpacDialogWebviewState,
} from "../../src/sharedInterfaces/dacpacDialog";
import * as LocConstants from "../../src/constants/locConstants";
import {
    stubTelemetry,
    stubLogger,
    stubUserSurvey,
    stubMessageBoxes,
    stubWebviewConnectionRpc,
    stubWebviewPanel,
} from "./utils";
import * as utils from "../../src/utils/utils";
import { DacFxResult } from "vscode-mssql";
import { ListDatabasesRequest } from "../../src/models/contracts/connection";
import SqlToolsServiceClient from "../../src/languageservice/serviceclient";
import { ConnectionStore } from "../../src/models/connectionStore";
import fs = require("fs");
import * as path from "path";
chai.use(sinonChai);
suite("DacpacDialogWebviewController", () => {
    let sandbox: sinon.SinonSandbox;
    let mockContext: vscode.ExtensionContext;
    let messageBoxes: ReturnType<typeof stubMessageBoxes>;
    let connectionManagerStub: sinon.SinonStubbedInstance<ConnectionManager>;
    let dacFxServiceStub: sinon.SinonStubbedInstance<DacFxService>;
    let sqlToolsClientStub: sinon.SinonStubbedInstance<SqlToolsServiceClient>;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let requestHandlers: Map<string, (params: any) => Promise<any>>;
    let notificationHandlers: Map<string, () => void>;
    let connectionStub: jsonRpc.MessageConnection;
    let createWebviewPanelStub: sinon.SinonStub;
    let panelStub: vscode.WebviewPanel;
    let controller: DacpacDialogWebviewController;
    let fsExistsSyncStub: sinon.SinonStub;
    let telemetryStubs: ReturnType<typeof stubTelemetry>;
    const ownerUri = "test-connection-uri";
    const initialState = {
        operationType: DacPacDialogOperationType.Deploy,
        serverName: "test-server",
    };
    setup(() => {
        sandbox = sinon.createSandbox();
        telemetryStubs = stubTelemetry(sandbox);
        stubUserSurvey(sandbox);

        stubLogger(sandbox);
        sandbox.stub(utils, "getNonce").returns("test-nonce");
        const connection = stubWebviewConnectionRpc(sandbox);
        requestHandlers = connection.requestHandlers;
        notificationHandlers = connection.notificationHandlers;
        connectionStub = connection.connection;
        sandbox
            .stub(jsonRpc, "createMessageConnection")
            .returns(connectionStub as unknown as jsonRpc.MessageConnection);
        panelStub = stubWebviewPanel(sandbox);
        createWebviewPanelStub = sandbox
            .stub(vscode.window, "createWebviewPanel")
            .callsFake(() => panelStub);
        mockContext = {
            extensionUri: vscode.Uri.file("/tmp/ext"),
            extensionPath: "/tmp/ext",
            subscriptions: [],
        } as unknown as vscode.ExtensionContext;
        messageBoxes = stubMessageBoxes(sandbox);
        // Stub showInformationMessage to return a resolved Promise
        messageBoxes.showInformationMessage.resolves(undefined);
        connectionManagerStub = sandbox.createStubInstance(ConnectionManager);
        dacFxServiceStub = sandbox.createStubInstance(DacFxService);
        sqlToolsClientStub = sandbox.createStubInstance(SqlToolsServiceClient);
        // Set up connection manager client
        sandbox.stub(connectionManagerStub, "client").get(() => sqlToolsClientStub);
        // Stub fs.existsSync
        fsExistsSyncStub = sandbox.stub(fs, "existsSync");
    });
    teardown(() => {
        sandbox.restore();
    });
    function createController(): DacpacDialogWebviewController {
        controller = new DacpacDialogWebviewController(
            mockContext,
            connectionManagerStub,
            dacFxServiceStub,
            initialState,
            ownerUri,
        );
        return controller;
    }
    function createControllerWithState(
        state: DacpacDialogWebviewState,
    ): DacpacDialogWebviewController {
        controller = new DacpacDialogWebviewController(
            mockContext,
            connectionManagerStub,
            dacFxServiceStub,
            state,
            ownerUri,
        );
        return controller;
    }
    function workflowEvents(): Record<string, string>[] {
        return telemetryStubs.sendActionEvent
            .getCalls()
            .filter((call) => call.args[1] === TelemetryActions.DacpacDialogWorkflow)
            .map((call) => call.args[2].additionalProps as Record<string, string>);
    }

    for (const [request, action] of [
        [DeployDacpacWebviewRequest.type, TelemetryActions.DacpacDialogDeployDacpac],
        [ExtractDacpacWebviewRequest.type, TelemetryActions.DacpacDialogExtractDacpac],
        [ImportBacpacWebviewRequest.type, TelemetryActions.DacpacDialogImportBacpac],
        [ExportBacpacWebviewRequest.type, TelemetryActions.DacpacDialogExportBacpac],
    ] as const) {
        test(`${action} omits metadata from a different target database`, async () => {
            const startActivity = sandbox.spy(telemetry, "startActivity");
            connectionManagerStub.getConnectionInfo.withArgs(ownerUri).returns(
                Object.assign(new ConnectionInfo(), {
                    credentials: { server: "test-server", database: "database-a" },
                    serverInfo: {
                        engineEditionId: 5,
                        databaseServiceTier: "GeneralPurpose",
                        databaseServiceObjective: "GP_Gen5_2",
                    },
                }),
            );
            const result = { success: true, operationId: "test-operation", errorMessage: "" };
            dacFxServiceStub.deployDacpac.resolves(result);
            dacFxServiceStub.extractDacpac.resolves(result);
            dacFxServiceStub.importBacpac.resolves(result);
            dacFxServiceStub.exportBacpac.resolves(result);
            createController();

            await requestHandlers.get(request.method)!({
                ownerUri,
                databaseName: "database-b",
                packageFilePath: "/tmp/database.dacpac",
                isNewDatabase: true,
                applicationName: "test",
                applicationVersion: "1.0",
            });

            const activity = startActivity.args.find((args) => args[1] === action);
            expect(activity, "operation activity should be emitted").to.exist;
            expect(activity?.[2]?.serverInfo).to.include({
                engineEditionId: 5,
                databaseServiceTier: undefined,
                databaseServiceObjective: undefined,
            });
            const operationWorkflowEvents = telemetryStubs.sendActionEvent.args.filter(
                (args) =>
                    args[1] === TelemetryActions.DacpacDialogWorkflow &&
                    [
                        DacpacDialogTelemetryEventName.OperationStarted,
                        DacpacDialogTelemetryEventName.OperationCompleted,
                    ].includes(args[2]?.additionalProps?.eventName),
            );
            expect(operationWorkflowEvents).to.have.lengthOf(2);
            for (const [, , options] of operationWorkflowEvents) {
                expect(options?.connectionInfo).to.include({ database: "database-a" });
                expect(options?.serverInfo).to.deep.equal(activity?.[2]?.serverInfo);
            }
        });
    }

    suite("Deployment Operations", () => {
        test("Publish DACPAC succeeds for new database", async () => {
            const mockResult: DacFxResult = {
                success: true,
                errorMessage: undefined,
                operationId: "operation-123",
            };
            dacFxServiceStub.deployDacpac.resolves(mockResult);
            createController();
            const requestHandler = requestHandlers.get(DeployDacpacWebviewRequest.type.method);
            expect(requestHandler, "Request handler was not registered").to.be.a("function");
            const params = {
                packageFilePath: "C:\\test\\database.dacpac",
                databaseName: "NewDatabase",
                isNewDatabase: true,
                ownerUri: ownerUri,
            };
            const resolveSpy = sandbox.spy(controller.dialogResult, "resolve");
            const response = (await requestHandler!(params)) as DacpacDialogResult;
            expect(dacFxServiceStub.deployDacpac).to.have.been.calledOnce;
            expect(dacFxServiceStub.deployDacpac).to.have.been.calledWith(
                params.packageFilePath,
                params.databaseName,
                false, // upgradeExisting = !isNewDatabase
                params.ownerUri,
                0, // TaskExecutionMode.execute
            );
            expect(response).to.deep.equal({
                success: true,
                errorMessage: undefined,
                operationId: "operation-123",
            });
            expect(resolveSpy).to.have.been.calledOnce;
            const events = workflowEvents();
            const started = events.find(
                (event) => event.eventName === DacpacDialogTelemetryEventName.OperationStarted,
            );
            const completed = events.find(
                (event) => event.eventName === DacpacDialogTelemetryEventName.OperationCompleted,
            );
            expect(started).to.include({
                stepName: DacpacDialogTelemetryEventName.OperationStarted,
                stepOrdinal: "4",
                branch: DacPacDialogOperationType.Deploy,
            });
            expect(completed).to.include({
                outcome: "Succeeded",
                stepName: DacpacDialogTelemetryEventName.OperationCompleted,
                stepOrdinal: "5",
                branch: DacPacDialogOperationType.Deploy,
                operationId: "operation-123",
            });
            expect(completed?.workflowCorrelationId).to.equal(started?.workflowCorrelationId);
        });
        test("Publish DACPAC succeeds for existing database", async () => {
            const mockResult: DacFxResult = {
                success: true,
                errorMessage: undefined,
                operationId: "operation-456",
            };
            dacFxServiceStub.deployDacpac.resolves(mockResult);
            createController();
            const requestHandler = requestHandlers.get(DeployDacpacWebviewRequest.type.method);
            const params = {
                packageFilePath: "C:\\test\\database.dacpac",
                databaseName: "ExistingDatabase",
                isNewDatabase: false,
                ownerUri: ownerUri,
            };
            const response = await requestHandler!(params);
            expect(dacFxServiceStub.deployDacpac).to.have.been.calledWith(
                params.packageFilePath,
                params.databaseName,
                true, // upgradeExisting = !isNewDatabase
                params.ownerUri,
                0,
            );
            expect(response.success).to.be.true;
        });
        test("Publish DACPAC returns error on failure", async () => {
            const mockResult: DacFxResult = {
                success: false,
                errorMessage: "Deployment failed: Permission denied",
                operationId: "operation-789",
            };
            dacFxServiceStub.deployDacpac.resolves(mockResult);
            createController();
            const requestHandler = requestHandlers.get(DeployDacpacWebviewRequest.type.method);
            const params = {
                packageFilePath: "C:\\test\\database.dacpac",
                databaseName: "TestDatabase",
                isNewDatabase: true,
                ownerUri: ownerUri,
            };
            const resolveSpy = sandbox.spy(controller.dialogResult, "resolve");
            const response = await requestHandler!(params);
            expect(response.success).to.be.false;
            expect(response.errorMessage).to.equal("Deployment failed: Permission denied");
            expect(resolveSpy).to.have.been.called;
        });
        test("Publish DACPAC handles exception", async () => {
            dacFxServiceStub.deployDacpac.rejects(new Error("Network timeout"));
            createController();
            const requestHandler = requestHandlers.get(DeployDacpacWebviewRequest.type.method);
            const params = {
                packageFilePath: "C:\\test\\database.dacpac",
                databaseName: "TestDatabase",
                isNewDatabase: true,
                ownerUri: ownerUri,
            };
            const response = await requestHandler!(params);
            expect(response.success).to.be.false;
            expect(response.errorMessage).to.equal("Network timeout");
            expect(response).to.not.have.property("operationId");
        });
    });
    suite("Extract Operations", () => {
        test("extract DACPAC succeeds", async () => {
            const mockResult: DacFxResult = {
                success: true,
                errorMessage: undefined,
                operationId: "extract-123",
            };
            dacFxServiceStub.extractDacpac.resolves(mockResult);
            createController();
            const requestHandler = requestHandlers.get(ExtractDacpacWebviewRequest.type.method);
            expect(requestHandler, "Request handler was not registered").to.be.a("function");
            const params = {
                databaseName: "SourceDatabase",
                packageFilePath: "C:\\output\\database.dacpac",
                applicationName: "MyApp",
                applicationVersion: "1.0.0",
                ownerUri: ownerUri,
            };
            const response = await requestHandler!(params);
            expect(dacFxServiceStub.extractDacpac).to.have.been.calledOnce;
            expect(dacFxServiceStub.extractDacpac).to.have.been.calledWith(
                params.databaseName,
                params.packageFilePath,
                params.applicationName,
                params.applicationVersion,
                params.ownerUri,
                0,
            );
            expect(response.success).to.be.true;
        });
        test("extract DACPAC returns error on failure", async () => {
            const mockResult: DacFxResult = {
                success: false,
                errorMessage: "Extraction failed: Database not found",
                operationId: "extract-456",
            };
            dacFxServiceStub.extractDacpac.resolves(mockResult);
            createController();
            const requestHandler = requestHandlers.get(ExtractDacpacWebviewRequest.type.method);
            const params = {
                databaseName: "NonExistentDatabase",
                packageFilePath: "C:\\output\\database.dacpac",
                applicationName: "MyApp",
                applicationVersion: "1.0.0",
                ownerUri: ownerUri,
            };
            const response = await requestHandler!(params);
            expect(response.success).to.be.false;
            expect(response.errorMessage).to.equal("Extraction failed: Database not found");
        });
    });
    suite("Import Operations", () => {
        test("import BACPAC succeeds", async () => {
            const mockResult: DacFxResult = {
                success: true,
                errorMessage: undefined,
                operationId: "import-123",
            };
            dacFxServiceStub.importBacpac.resolves(mockResult);
            createController();
            const requestHandler = requestHandlers.get(ImportBacpacWebviewRequest.type.method);
            expect(requestHandler, "Request handler was not registered").to.be.a("function");
            const params = {
                packageFilePath: "C:\\backup\\database.bacpac",
                databaseName: "RestoredDatabase",
                ownerUri: ownerUri,
            };
            const response = await requestHandler!(params);
            expect(dacFxServiceStub.importBacpac).to.have.been.calledOnce;
            expect(dacFxServiceStub.importBacpac).to.have.been.calledWith(
                params.packageFilePath,
                params.databaseName,
                params.ownerUri,
                0,
            );
            expect(response.success).to.be.true;
        });
        test("import BACPAC returns error on failure", async () => {
            const mockResult: DacFxResult = {
                success: false,
                errorMessage: "Import failed: Corrupted BACPAC file",
                operationId: "import-456",
            };
            dacFxServiceStub.importBacpac.resolves(mockResult);
            createController();
            const requestHandler = requestHandlers.get(ImportBacpacWebviewRequest.type.method);
            const params = {
                packageFilePath: "C:\\backup\\corrupted.bacpac",
                databaseName: "TestDatabase",
                ownerUri: ownerUri,
            };
            const response = await requestHandler!(params);
            expect(response.success).to.be.false;
            expect(response.errorMessage).to.equal("Import failed: Corrupted BACPAC file");
        });
    });
    suite("Export Operations", () => {
        test("export BACPAC succeeds", async () => {
            const mockResult: DacFxResult = {
                success: true,
                errorMessage: undefined,
                operationId: "export-123",
            };
            dacFxServiceStub.exportBacpac.resolves(mockResult);
            createController();
            const requestHandler = requestHandlers.get(ExportBacpacWebviewRequest.type.method);
            expect(requestHandler, "Request handler was not registered").to.be.a("function");
            const params = {
                databaseName: "SourceDatabase",
                packageFilePath: "C:\\backup\\database.bacpac",
                ownerUri: ownerUri,
            };
            const response = await requestHandler!(params);
            expect(dacFxServiceStub.exportBacpac).to.have.been.calledOnce;
            expect(dacFxServiceStub.exportBacpac).to.have.been.calledWith(
                params.databaseName,
                params.packageFilePath,
                params.ownerUri,
                0,
            );
            expect(response.success).to.be.true;
        });
        test("export BACPAC returns error on failure", async () => {
            const mockResult: DacFxResult = {
                success: false,
                errorMessage: "Export failed: Insufficient permissions",
                operationId: "export-456",
            };
            dacFxServiceStub.exportBacpac.resolves(mockResult);
            createController();
            const requestHandler = requestHandlers.get(ExportBacpacWebviewRequest.type.method);
            const params = {
                databaseName: "ProtectedDatabase",
                packageFilePath: "C:\\backup\\database.bacpac",
                ownerUri: ownerUri,
            };
            const response = await requestHandler!(params);
            expect(response.success).to.be.false;
            expect(response.errorMessage).to.equal("Export failed: Insufficient permissions");
        });
    });
    suite("Browse File Operations", () => {
        let showOpenDialogStub: sinon.SinonStub;
        let showSaveDialogStub: sinon.SinonStub;

        setup(() => {
            showOpenDialogStub = sandbox.stub(vscode.window, "showOpenDialog");
            showSaveDialogStub = sandbox.stub(vscode.window, "showSaveDialog");
        });

        test("browse input file returns file path when file is selected", async () => {
            const mockUri = vscode.Uri.file("C:\\test\\database.dacpac");
            showOpenDialogStub.resolves([mockUri]);
            createController();
            const requestHandler = requestHandlers.get(BrowseInputFileWebviewRequest.type.method);
            expect(requestHandler, "Request handler was not registered").to.be.a("function");
            const response = await requestHandler!({ fileExtension: "dacpac" });
            expect(showOpenDialogStub).to.have.been.calledOnce;
            expect(response.filePath).to.equal(mockUri.fsPath);
        });
        test("browse input file returns undefined when no file is selected", async () => {
            showOpenDialogStub.resolves(undefined);
            createController();
            const requestHandler = requestHandlers.get(BrowseInputFileWebviewRequest.type.method);
            const response = await requestHandler!({ fileExtension: "dacpac" });
            expect(showOpenDialogStub).to.have.been.calledOnce;
            expect(response.filePath).to.be.undefined;
        });
        test("browse input file returns undefined when empty array is returned", async () => {
            showOpenDialogStub.resolves([]);
            createController();
            const requestHandler = requestHandlers.get(BrowseInputFileWebviewRequest.type.method);
            const response = await requestHandler!({ fileExtension: "bacpac" });
            expect(showOpenDialogStub).to.have.been.calledOnce;
            expect(response.filePath).to.be.undefined;
        });
        test("browse output file returns file path when file is selected", async () => {
            const mockUri = vscode.Uri.file("C:\\output\\database.dacpac");
            showSaveDialogStub.resolves(mockUri);
            createController();
            const requestHandler = requestHandlers.get(BrowseOutputFileWebviewRequest.type.method);
            expect(requestHandler, "Request handler was not registered").to.be.a("function");
            const response = await requestHandler!({
                fileExtension: "dacpac",
                defaultFileName: "database.dacpac",
            });
            expect(showSaveDialogStub).to.have.been.calledOnce;
            expect(response.filePath).to.equal(mockUri.fsPath);
        });
        test("browse output file returns undefined when dialog is cancelled", async () => {
            showSaveDialogStub.resolves(undefined);
            createController();
            const requestHandler = requestHandlers.get(BrowseOutputFileWebviewRequest.type.method);
            const response = await requestHandler!({
                fileExtension: "bacpac",
            });
            expect(showSaveDialogStub).to.have.been.calledOnce;
            expect(response.filePath).to.be.undefined;
        });
        test("browse output file uses workspace folder as default location when available", async () => {
            const workspaceFolder = vscode.Uri.file("/workspace/myproject");
            sandbox
                .stub(vscode.workspace, "workspaceFolders")
                .get(() => [{ uri: workspaceFolder, name: "myproject", index: 0 }]);
            const mockUri = vscode.Uri.file("/workspace/myproject/database.dacpac");
            showSaveDialogStub.resolves(mockUri);
            createController();
            const requestHandler = requestHandlers.get(BrowseOutputFileWebviewRequest.type.method);
            await requestHandler!({
                fileExtension: "dacpac",
                defaultFileName: "database.dacpac",
            });
            expect(showSaveDialogStub).to.have.been.calledOnce;
            const options = showSaveDialogStub.firstCall.args[0];
            expect(options.defaultUri.fsPath).to.include("myproject");
            expect(options.defaultUri.fsPath).to.include("database.dacpac");
        });
        test("browse output file falls back to home directory when no workspace folder available", async () => {
            sandbox.stub(vscode.workspace, "workspaceFolders").get(() => undefined);
            const mockUri = vscode.Uri.file("/home/user/database.bacpac");
            showSaveDialogStub.resolves(mockUri);
            createController();
            const requestHandler = requestHandlers.get(BrowseOutputFileWebviewRequest.type.method);
            await requestHandler!({
                fileExtension: "bacpac",
                defaultFileName: "database.bacpac",
            });
            expect(showSaveDialogStub).to.have.been.calledOnce;
            const options = showSaveDialogStub.firstCall.args[0];
            // Should use home directory - verify it doesn't contain workspace path
            expect(options.defaultUri.fsPath).to.not.include("workspace");
            expect(options.defaultUri.fsPath).to.include("database.bacpac");
        });
        test("get suggested output path generates full path with workspace folder", async () => {
            const workspaceFolder = vscode.Uri.file("/workspace/myproject");
            sandbox
                .stub(vscode.workspace, "workspaceFolders")
                .get(() => [{ uri: workspaceFolder, name: "myproject", index: 0 }]);
            createController();
            const requestHandler = requestHandlers.get(
                GetSuggestedOutputPathWebviewRequest.type.method,
            );
            const result = await requestHandler!({
                databaseName: "AdventureWorks",
                operationType: DacPacDialogOperationType.Extract,
            });
            expect(result.fullPath).to.include("myproject");
            expect(result.fullPath).to.include("AdventureWorks");
            expect(result.fullPath).to.include(DACPAC_EXTENSION);
            // Should include timestamp in format yyyy-MM-dd-HH-mm
            expect(result.fullPath).to.match(/\d{4}-\d{2}-\d{2}-\d{2}-\d{2}/);
        });
        test("get suggested output path falls back to home directory when no workspace", async () => {
            sandbox.stub(vscode.workspace, "workspaceFolders").get(() => undefined);
            createController();
            const requestHandler = requestHandlers.get(
                GetSuggestedOutputPathWebviewRequest.type.method,
            );
            const result = await requestHandler!({
                databaseName: "TestDB",
                operationType: DacPacDialogOperationType.Export,
            });
            expect(result.fullPath).to.not.include("workspace");
            expect(result.fullPath).to.include("TestDB");
            expect(result.fullPath).to.include(BACPAC_EXTENSION);
            // Should include timestamp in format yyyy-MM-dd-HH-mm
            expect(result.fullPath).to.match(/\d{4}-\d{2}-\d{2}-\d{2}-\d{2}/);
        });
        test("get suggested output path uses correct extension for Extract", async () => {
            const workspaceFolder = vscode.Uri.file("/workspace/test");
            sandbox
                .stub(vscode.workspace, "workspaceFolders")
                .get(() => [{ uri: workspaceFolder, name: "test", index: 0 }]);
            createController();
            const requestHandler = requestHandlers.get(
                GetSuggestedOutputPathWebviewRequest.type.method,
            );
            const result = await requestHandler!({
                databaseName: "MyDB",
                operationType: DacPacDialogOperationType.Extract,
            });
            expect(result.fullPath).to.include(DACPAC_EXTENSION);
            expect(result.fullPath).to.not.include(BACPAC_EXTENSION);
        });
        test("get suggested output path uses correct extension for Export", async () => {
            const workspaceFolder = vscode.Uri.file("/workspace/test");
            sandbox
                .stub(vscode.workspace, "workspaceFolders")
                .get(() => [{ uri: workspaceFolder, name: "test", index: 0 }]);
            createController();
            const requestHandler = requestHandlers.get(
                GetSuggestedOutputPathWebviewRequest.type.method,
            );
            const result = await requestHandler!({
                databaseName: "MyDB",
                operationType: DacPacDialogOperationType.Export,
            });
            expect(result.fullPath).to.include(BACPAC_EXTENSION);
            expect(result.fullPath).to.not.include(DACPAC_EXTENSION);
        });
        test("get suggested database name removes extension from simple filename", async () => {
            createController();
            const requestHandler = requestHandlers.get(
                GetSuggestedDatabaseNameWebviewRequest.type.method,
            );
            const testPath = path.join(
                path.sep === "\\" ? "C:\\files" : "/files",
                "AdventureWorks.dacpac",
            );
            const result = await requestHandler!({
                filePath: testPath,
            });
            expect(result.databaseName).to.equal("AdventureWorks");
        });
        test("get suggested database name keeps timestamp in filename", async () => {
            createController();
            const requestHandler = requestHandlers.get(
                GetSuggestedDatabaseNameWebviewRequest.type.method,
            );
            const testPath = path.join(
                path.sep === "\\" ? "C:\\files" : "/files",
                "AdventureWorks-2025-10-31-14-30.dacpac",
            );
            const result = await requestHandler!({
                filePath: testPath,
            });
            expect(result.databaseName).to.equal("AdventureWorks-2025-10-31-14-30");
        });
        test("get suggested database name works with .bacpac extension", async () => {
            createController();
            const requestHandler = requestHandlers.get(
                GetSuggestedDatabaseNameWebviewRequest.type.method,
            );
            const testPath = path.join(
                path.sep === "\\" ? "C:\\user" : "/home/user",
                "MyDatabase.bacpac",
            );
            const result = await requestHandler!({
                filePath: testPath,
            });
            expect(result.databaseName).to.equal("MyDatabase");
        });
        test("get suggested database name handles complex filename with multiple hyphens", async () => {
            createController();
            const requestHandler = requestHandlers.get(
                GetSuggestedDatabaseNameWebviewRequest.type.method,
            );
            const testPath = path.join(
                path.sep === "\\" ? "C:\\exports" : "/exports",
                "My-Complex-Database-Name-2025-01-15-10-30.bacpac",
            );
            const result = await requestHandler!({
                filePath: testPath,
            });
            expect(result.databaseName).to.equal("My-Complex-Database-Name-2025-01-15-10-30");
        });
        test("get suggested database name extracts only filename from full path", async () => {
            createController();
            const requestHandler = requestHandlers.get(
                GetSuggestedDatabaseNameWebviewRequest.type.method,
            );
            const testPath = path.join(
                path.sep === "\\" ? "C:\\very\\long\\path\\to\\files" : "/very/long/path/to/files",
                "TestDB.dacpac",
            );
            const result = await requestHandler!({
                filePath: testPath,
            });
            expect(result.databaseName).to.equal("TestDB");
            expect(result.databaseName).to.not.include("path");
            expect(result.databaseName).to.not.include("files");
        });
    });
    suite("Operation Response Properties", () => {
        test("extract DACPAC response includes all required properties", async () => {
            const mockResult: DacFxResult = {
                success: true,
                errorMessage: undefined,
                operationId: "extract-op-123",
            };
            dacFxServiceStub.extractDacpac.resolves(mockResult);
            createController();
            const requestHandler = requestHandlers.get(ExtractDacpacWebviewRequest.type.method);
            const params = {
                databaseName: "TestDB",
                packageFilePath: "C:\\output\\test.dacpac",
                applicationName: "TestApp",
                applicationVersion: "1.0.0",
                ownerUri: ownerUri,
            };
            const response = await requestHandler!(params);
            expect(response).to.have.property("success");
            expect(response).to.have.property("errorMessage");
            expect(response).to.have.property("operationId");
            expect(response.success).to.be.true;
            expect(response.errorMessage).to.be.undefined;
            expect(response.operationId).to.equal("extract-op-123");
        });
        test("extract DACPAC response includes error details on failure", async () => {
            const mockResult: DacFxResult = {
                success: false,
                errorMessage: "Database extraction failed",
                operationId: "extract-op-456",
            };
            dacFxServiceStub.extractDacpac.resolves(mockResult);
            createController();
            const requestHandler = requestHandlers.get(ExtractDacpacWebviewRequest.type.method);
            const params = {
                databaseName: "TestDB",
                packageFilePath: "C:\\output\\test.dacpac",
                applicationName: "TestApp",
                applicationVersion: "1.0.0",
                ownerUri: ownerUri,
            };
            const response = await requestHandler!(params);
            expect(response).to.have.property("success");
            expect(response).to.have.property("errorMessage");
            expect(response).to.have.property("operationId");
            expect(response.success).to.be.false;
            expect(response.errorMessage).to.equal("Database extraction failed");
            expect(response.operationId).to.equal("extract-op-456");
        });
        test("import BACPAC response includes all required properties", async () => {
            const mockResult: DacFxResult = {
                success: true,
                errorMessage: undefined,
                operationId: "import-op-789",
            };
            dacFxServiceStub.importBacpac.resolves(mockResult);
            createController();
            const requestHandler = requestHandlers.get(ImportBacpacWebviewRequest.type.method);
            const params = {
                packageFilePath: "C:\\backup\\test.bacpac",
                databaseName: "RestoredDB",
                ownerUri: ownerUri,
            };
            const response = await requestHandler!(params);
            expect(response).to.have.property("success");
            expect(response).to.have.property("errorMessage");
            expect(response).to.have.property("operationId");
            expect(response.success).to.be.true;
            expect(response.errorMessage).to.be.undefined;
            expect(response.operationId).to.equal("import-op-789");
        });
        test("import BACPAC response includes error details on failure", async () => {
            const mockResult: DacFxResult = {
                success: false,
                errorMessage: "BACPAC file is corrupted",
                operationId: "import-op-101",
            };
            dacFxServiceStub.importBacpac.resolves(mockResult);
            createController();
            const requestHandler = requestHandlers.get(ImportBacpacWebviewRequest.type.method);
            const params = {
                packageFilePath: "C:\\backup\\corrupted.bacpac",
                databaseName: "TestDB",
                ownerUri: ownerUri,
            };
            const response = await requestHandler!(params);
            expect(response).to.have.property("success");
            expect(response).to.have.property("errorMessage");
            expect(response).to.have.property("operationId");
            expect(response.success).to.be.false;
            expect(response.errorMessage).to.equal("BACPAC file is corrupted");
            expect(response.operationId).to.equal("import-op-101");
        });
    });
    suite("File Path Validation", () => {
        test("validates existing DACPAC file", async () => {
            fsExistsSyncStub.returns(true);
            createController();
            const requestHandler = requestHandlers.get(ValidateFilePathWebviewRequest.type.method);
            expect(requestHandler, "Request handler was not registered").to.be.a("function");
            const response = await requestHandler!({
                filePath: "C:\\test\\database.dacpac",
                shouldExist: true,
            });
            expect(response.isValid).to.be.true;
            expect(response.errorMessage).to.be.undefined;
        });
        test("rejects non-existent file when it should exist", async () => {
            fsExistsSyncStub.returns(false);
            createController();
            const requestHandler = requestHandlers.get(ValidateFilePathWebviewRequest.type.method);
            const response = await requestHandler!({
                filePath: "C:\\test\\missing.dacpac",
                shouldExist: true,
            });
            expect(response.isValid).to.be.false;
            expect(response.errorMessage).to.equal(LocConstants.DacpacDialog.FileNotFound);
        });
        test("rejects empty file path", async () => {
            createController();
            const requestHandler = requestHandlers.get(ValidateFilePathWebviewRequest.type.method);
            const response = await requestHandler!({
                filePath: "",
                shouldExist: true,
            });
            expect(response.isValid).to.be.false;
            expect(response.errorMessage).to.equal(LocConstants.DacpacDialog.FilePathRequired);
        });
        test("rejects invalid file extension", async () => {
            fsExistsSyncStub.returns(true);
            createController();
            const requestHandler = requestHandlers.get(ValidateFilePathWebviewRequest.type.method);
            const response = await requestHandler!({
                filePath: "C:\\test\\database.txt",
                shouldExist: true,
            });
            expect(response.isValid).to.be.false;
            expect(response.errorMessage).to.equal(LocConstants.DacpacDialog.InvalidFileExtension);
        });
        test("validates output file path when directory exists", async () => {
            // File doesn't exist, but directory does
            const testDir = path.join(
                path.sep === "\\" ? "C:\\database-test-folder" : "/database-test-folder",
            );
            const testFile = path.join(testDir, "database.dacpac");
            fsExistsSyncStub.withArgs(testFile).returns(false);
            fsExistsSyncStub.withArgs(testDir).returns(true);
            createController();
            const requestHandler = requestHandlers.get(ValidateFilePathWebviewRequest.type.method);
            const response = await requestHandler!({
                filePath: testFile,
                shouldExist: false,
            });
            expect(response.isValid).to.be.true;
            expect(response.errorMessage).to.be.undefined;
        });
        test("warns when output file already exists", async () => {
            // Both file and directory exist
            fsExistsSyncStub.returns(true);
            createController();
            const requestHandler = requestHandlers.get(ValidateFilePathWebviewRequest.type.method);
            const response = await requestHandler!({
                filePath: "C:\\output\\existing.dacpac",
                shouldExist: false,
            });
            expect(response.isValid).to.be.true;
            expect(response.errorMessage).to.equal(LocConstants.DacpacDialog.FileAlreadyExists);
        });
        test("rejects output file path when directory doesn't exist", async () => {
            fsExistsSyncStub.returns(false);
            createController();
            const requestHandler = requestHandlers.get(ValidateFilePathWebviewRequest.type.method);
            const response = await requestHandler!({
                filePath: "C:\\nonexistent\\database.dacpac",
                shouldExist: false,
            });
            expect(response.isValid).to.be.false;
            expect(response.errorMessage).to.equal(LocConstants.DacpacDialog.DirectoryNotFound);
        });
    });
    suite("Database Operations", () => {
        test("lists databases successfully", async () => {
            connectionManagerStub.listDatabases.resolves([
                "master",
                "tempdb",
                "model",
                "msdb",
                "TestDB",
            ]);
            createController();
            const requestHandler = requestHandlers.get(ListDatabasesWebviewRequest.type.method);
            expect(requestHandler, "Request handler was not registered").to.be.a("function");
            const response = await requestHandler!({ ownerUri: ownerUri });
            // System databases are filtered out, only user databases are returned
            expect(response.databases).to.deep.equal(["TestDB"]);
            expect(connectionManagerStub.listDatabases).to.have.been.calledWith(ownerUri);
        });
        test("returns empty array with error message when list databases fails", async () => {
            connectionManagerStub.listDatabases.rejects(new Error("Connection failed"));
            createController();
            const requestHandler = requestHandlers.get(ListDatabasesWebviewRequest.type.method);
            const response = await requestHandler!({ ownerUri: ownerUri });
            expect(response.databases).to.be.an("array").that.is.empty;
            expect(response.errorMessage).to.equal("Connection failed");
        });
        test("returns connection database when list returns only system databases", async () => {
            connectionManagerStub.listDatabases.resolves(["master", "tempdb", "model", "msdb"]);
            createControllerWithState({
                ...initialState,
                databaseName: "OldDatabase",
            });
            const requestHandler = requestHandlers.get(ListDatabasesWebviewRequest.type.method);
            const response = await requestHandler!({
                ownerUri: ownerUri,
                connectionDatabaseName: "MyDatabase",
            });
            expect(response.databases).to.deep.equal(["MyDatabase"]);
            expect(response.errorMessage).to.be.a("string").that.is.not.empty;
        });
        test("returns error message with empty list when no fallback database available", async () => {
            connectionManagerStub.listDatabases.resolves(["master", "tempdb"]);
            createController();
            const requestHandler = requestHandlers.get(ListDatabasesWebviewRequest.type.method);
            const response = await requestHandler!({ ownerUri: ownerUri });
            expect(response.databases).to.be.an("array").that.is.empty;
            expect(response.errorMessage).to.be.a("string").that.is.not.empty;
        });
        test("returns connection database when list databases throws", async () => {
            connectionManagerStub.listDatabases.rejects(new Error("Permission denied"));
            createControllerWithState({
                ...initialState,
                databaseName: "OldDatabase",
            });
            const requestHandler = requestHandlers.get(ListDatabasesWebviewRequest.type.method);
            const response = await requestHandler!({
                ownerUri: ownerUri,
                connectionDatabaseName: "MyDatabase",
            });
            expect(response.databases).to.deep.equal(["MyDatabase"]);
            expect(response.errorMessage).to.equal("Permission denied");
        });
        test("does not include the initial database after switching connections", async () => {
            connectionManagerStub.listDatabases.resolves(["NewDatabase"]);
            createControllerWithState({
                ...initialState,
                databaseName: "OldDatabase",
            });
            const requestHandler = requestHandlers.get(ListDatabasesWebviewRequest.type.method);
            const response = await requestHandler!({
                ownerUri: ownerUri,
                connectionDatabaseName: "NewDatabase",
            });
            expect(response.databases).to.deep.equal(["NewDatabase"]);
        });
    });
    suite("Database Name Validation", () => {
        test("validates non-existent database name for new database", async () => {
            const mockDatabases = {
                databaseNames: ["master", "tempdb", "model", "msdb"],
            };
            sqlToolsClientStub.sendRequest
                .withArgs(ListDatabasesRequest.type, sinon.match.any)
                .resolves(mockDatabases);
            createController();
            const requestHandler = requestHandlers.get(
                ValidateDatabaseNameWebviewRequest.type.method,
            );
            const response = await requestHandler!({
                databaseName: "NewDatabase",
                ownerUri: ownerUri,
                shouldNotExist: true,
            });
            expect(response.isValid).to.be.true;
        });
        test("allows existing database name for new database with warning", async () => {
            const mockDatabases = {
                databaseNames: ["master", "tempdb", "ExistingDB"],
            };
            sqlToolsClientStub.sendRequest
                .withArgs(ListDatabasesRequest.type, sinon.match.any)
                .resolves(mockDatabases);
            createController();
            const requestHandler = requestHandlers.get(
                ValidateDatabaseNameWebviewRequest.type.method,
            );
            const response = await requestHandler!({
                databaseName: "ExistingDB",
                ownerUri: ownerUri,
                shouldNotExist: true,
            });
            expect(response.isValid).to.be.true;
            expect(response.errorMessage).to.equal(LocConstants.DacpacDialog.DatabaseAlreadyExists);
        });
        test("validates existing database name for extract/export", async () => {
            const mockDatabases = {
                databaseNames: ["master", "tempdb", "SourceDB"],
            };
            sqlToolsClientStub.sendRequest
                .withArgs(ListDatabasesRequest.type, sinon.match.any)
                .resolves(mockDatabases);
            createController();
            const requestHandler = requestHandlers.get(
                ValidateDatabaseNameWebviewRequest.type.method,
            );
            const response = await requestHandler!({
                databaseName: "SourceDB",
                ownerUri: ownerUri,
                shouldNotExist: false,
            });
            expect(response.isValid).to.be.true;
        });
        test("rejects non-existent database name for extract/export", async () => {
            const mockDatabases = {
                databaseNames: ["master", "tempdb"],
            };
            sqlToolsClientStub.sendRequest
                .withArgs(ListDatabasesRequest.type, sinon.match.any)
                .resolves(mockDatabases);
            createController();
            const requestHandler = requestHandlers.get(
                ValidateDatabaseNameWebviewRequest.type.method,
            );
            const response = await requestHandler!({
                databaseName: "MissingDB",
                ownerUri: ownerUri,
                shouldNotExist: false,
            });
            expect(response.isValid).to.be.false;
            expect(response.errorMessage).to.equal(LocConstants.DacpacDialog.DatabaseNotFound);
        });
        test("rejects empty database name", async () => {
            createController();
            const requestHandler = requestHandlers.get(
                ValidateDatabaseNameWebviewRequest.type.method,
            );
            const response = await requestHandler!({
                databaseName: "",
                ownerUri: ownerUri,
                shouldNotExist: true,
            });
            expect(response.isValid).to.be.false;
            expect(response.errorMessage).to.equal(LocConstants.DacpacDialog.DatabaseNameRequired);
        });
        test("rejects database name with invalid characters", async () => {
            createController();
            const requestHandler = requestHandlers.get(
                ValidateDatabaseNameWebviewRequest.type.method,
            );
            const response = await requestHandler!({
                databaseName: "Invalid<>Database",
                ownerUri: ownerUri,
                shouldNotExist: true,
            });
            expect(response.isValid).to.be.false;
            expect(response.errorMessage).to.equal(LocConstants.DacpacDialog.InvalidDatabaseName);
        });
        test("rejects database name that is too long", async () => {
            createController();
            const requestHandler = requestHandlers.get(
                ValidateDatabaseNameWebviewRequest.type.method,
            );
            const longName = "A".repeat(129); // Exceeds 128 character limit
            const response = await requestHandler!({
                databaseName: longName,
                ownerUri: ownerUri,
                shouldNotExist: true,
            });
            expect(response.isValid).to.be.false;
            expect(response.errorMessage).to.equal(LocConstants.DacpacDialog.DatabaseNameTooLong);
        });
        test("validates database name case-insensitively with warning", async () => {
            const mockDatabases = {
                databaseNames: ["ExistingDB"],
            };
            sqlToolsClientStub.sendRequest
                .withArgs(ListDatabasesRequest.type, sinon.match.any)
                .resolves(mockDatabases);
            createController();
            const requestHandler = requestHandlers.get(
                ValidateDatabaseNameWebviewRequest.type.method,
            );
            const response = await requestHandler!({
                databaseName: "existingdb", // Different case
                ownerUri: ownerUri,
                shouldNotExist: true,
            });
            expect(response.isValid).to.be.true;
            expect(response.errorMessage).to.equal(LocConstants.DacpacDialog.DatabaseAlreadyExists);
        });
        test("returns validation failed on error", async () => {
            sqlToolsClientStub.sendRequest
                .withArgs(ListDatabasesRequest.type, sinon.match.any)
                .rejects(new Error("Network error"));
            createController();
            const requestHandler = requestHandlers.get(
                ValidateDatabaseNameWebviewRequest.type.method,
            );
            const response = await requestHandler!({
                databaseName: "TestDB",
                ownerUri: ownerUri,
                shouldNotExist: true,
            });
            expect(response.isValid).to.be.false;
            // Now returns actual error message instead of generic one
            expect(response.errorMessage).to.include("Failed to validate database name");
            expect(response.errorMessage).to.include("Network error");
        });
    });
    suite("Cancel Operation", () => {
        test("cancel notification resolves dialog with undefined and disposes panel", async () => {
            createController();
            const cancelHandler = notificationHandlers.get(
                CancelDacpacDialogWebviewNotification.type.method,
            );
            expect(cancelHandler, "Cancel handler was not registered").to.be.a("function");
            const resultPromise = controller.dialogResult.promise;
            const resolveSpy = sandbox.spy(controller.dialogResult, "resolve");
            (cancelHandler as () => void)();
            const resolvedValue = await resultPromise;
            expect(resolveSpy).to.have.been.calledOnceWithExactly(undefined);
            expect(panelStub.dispose).to.have.been.calledOnce;
            expect(resolvedValue).to.be.undefined;
            const events = workflowEvents();
            expect(events.at(-1)).to.include({
                eventName: DacpacDialogTelemetryEventName.Cancelled,
                outcome: "Cancelled",
            });
        });
    });
    suite("Closing during an operation", () => {
        test("an operation outliving the dialog ends the workflow with its outcome", async () => {
            let finishDeploy!: (result: DacFxResult) => void;
            dacFxServiceStub.deployDacpac.returns(
                new Promise<DacFxResult>((resolve) => (finishDeploy = resolve)),
            );
            createController();

            const deploy = requestHandlers.get(DeployDacpacWebviewRequest.type.method)!({
                ownerUri,
                databaseName: "Database",
                packageFilePath: "/tmp/database.dacpac",
                isNewDatabase: true,
            });
            controller.dispose();
            controller.dispose();
            finishDeploy({ success: true, errorMessage: "", operationId: "operation-123" });
            await deploy;

            expect(workflowEvents().map((event) => event.eventName)).to.deep.equal([
                DacpacDialogTelemetryEventName.Opened,
                DacpacDialogTelemetryEventName.OperationStarted,
                DacpacDialogTelemetryEventName.PanelClosed,
                DacpacDialogTelemetryEventName.OperationCompleted,
            ]);
            expect(workflowEvents().at(-1)).to.include({
                outcome: "Succeeded",
                operationId: "operation-123",
            });
            expect(controller["_workflow"].isEnded).to.be.true;
        });
    });
    suite("Deploy to Existing Database Confirmation", () => {
        test("confirmation dialog shows and returns confirmed=true when user clicks Deploy", async () => {
            createController();
            const confirmHandler = requestHandlers.get(
                ConfirmDeployToExistingWebviewRequest.type.method,
            );
            expect(confirmHandler, "Confirm handler was not registered").to.be.a("function");
            // Mock user clicking "Deploy" button
            messageBoxes.showWarningMessage.resolves(
                LocConstants.DacpacDialog.DeployToExistingConfirm,
            );
            const response = await confirmHandler!(undefined);
            expect(messageBoxes.showWarningMessage).to.have.been.calledOnceWith(
                LocConstants.DacpacDialog.DeployToExistingMessage,
                { modal: true },
                LocConstants.DacpacDialog.DeployToExistingConfirm,
            );
            expect(response.confirmed).to.be.true;
        });
        test("confirmation dialog returns confirmed=false when user clicks Cancel", async () => {
            createController();
            const confirmHandler = requestHandlers.get(
                ConfirmDeployToExistingWebviewRequest.type.method,
            );
            expect(confirmHandler, "Confirm handler was not registered").to.be.a("function");
            // Mock user clicking Cancel button (VS Code automatically adds this)
            messageBoxes.showWarningMessage.resolves(undefined);
            const response = await confirmHandler!(undefined);
            expect(messageBoxes.showWarningMessage).to.have.been.calledOnceWith(
                LocConstants.DacpacDialog.DeployToExistingMessage,
                { modal: true },
                LocConstants.DacpacDialog.DeployToExistingConfirm,
            );
            expect(response.confirmed).to.be.false;
        });
        test("confirmation dialog returns confirmed=false when user dismisses dialog (ESC)", async () => {
            createController();
            const confirmHandler = requestHandlers.get(
                ConfirmDeployToExistingWebviewRequest.type.method,
            );
            expect(confirmHandler, "Confirm handler was not registered").to.be.a("function");
            // Mock user dismissing dialog with ESC (returns undefined)
            messageBoxes.showWarningMessage.resolves(undefined);
            const response = await confirmHandler!(undefined);
            expect(messageBoxes.showWarningMessage).to.have.been.calledOnceWith(
                LocConstants.DacpacDialog.DeployToExistingMessage,
                { modal: true },
                LocConstants.DacpacDialog.DeployToExistingConfirm,
            );
            expect(response.confirmed).to.be.false;
        });
    });
    suite("Controller Initialization", () => {
        test("creates webview panel with correct configuration", () => {
            createController();
            expect(createWebviewPanelStub).to.have.been.calledOnce;
            expect(createWebviewPanelStub).to.have.been.calledWith(
                "mssql-react-webview",
                LocConstants.DacpacDialog.Title,
                sinon.match.any,
                sinon.match.any,
            );
        });
        test("emits an opened workflow event with a dialog correlation ID", () => {
            createController();
            expect(workflowEvents()[0]).to.include({
                eventName: DacpacDialogTelemetryEventName.Opened,
                stepName: DacpacDialogTelemetryEventName.Opened,
                stepOrdinal: "1",
                branch: DacPacDialogOperationType.Deploy,
            });
            expect(workflowEvents()[0].workflowCorrelationId).to.match(
                /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
            );
        });
        test("registers all request handlers", () => {
            createController();
            expect(requestHandlers.has(DeployDacpacWebviewRequest.type.method)).to.be.true;
            expect(requestHandlers.has(ExtractDacpacWebviewRequest.type.method)).to.be.true;
            expect(requestHandlers.has(ImportBacpacWebviewRequest.type.method)).to.be.true;
            expect(requestHandlers.has(ExportBacpacWebviewRequest.type.method)).to.be.true;
            expect(requestHandlers.has(ValidateFilePathWebviewRequest.type.method)).to.be.true;
            expect(requestHandlers.has(ListDatabasesWebviewRequest.type.method)).to.be.true;
            expect(requestHandlers.has(ValidateDatabaseNameWebviewRequest.type.method)).to.be.true;
            expect(requestHandlers.has(ListConnectionsWebviewRequest.type.method)).to.be.true;
            expect(requestHandlers.has(ConnectToServerWebviewRequest.type.method)).to.be.true;
            expect(requestHandlers.has(ConfirmDeployToExistingWebviewRequest.type.method)).to.be
                .true;
        });
        test("registers cancel notification handler", () => {
            createController();
            expect(notificationHandlers.has(CancelDacpacDialogWebviewNotification.type.method)).to
                .be.true;
        });
        test("records submit and validation workflow notifications", () => {
            createController();
            const telemetryHandler = notificationHandlers.get(
                DacpacDialogTelemetryNotification.type.method,
            );
            expect(telemetryHandler, "Telemetry handler was not registered").to.be.a("function");
            (
                telemetryHandler as unknown as (params: {
                    eventName: DacpacDialogTelemetryEventName;
                    operationType: DacPacDialogOperationType;
                }) => void
            )({
                eventName: DacpacDialogTelemetryEventName.ValidationFailed,
                operationType: DacPacDialogOperationType.Import,
            });
            expect(workflowEvents().at(-1)).to.include({
                eventName: DacpacDialogTelemetryEventName.ValidationFailed,
                outcome: "Failed",
                stepName: DacpacDialogTelemetryEventName.SubmitAttempted,
                stepOrdinal: "3",
                branch: DacPacDialogOperationType.Import,
            });
        });
        test("returns correct owner URI", () => {
            createController();
            expect(controller.ownerUri).to.equal(ownerUri);
        });
    });
    suite("Connection Operations", () => {
        let connectionStoreStub: sinon.SinonStubbedInstance<ConnectionStore>;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        let mockConnections: any[];
        setup(() => {
            connectionStoreStub = sandbox.createStubInstance(ConnectionStore);
            sandbox.stub(connectionManagerStub, "connectionStore").get(() => connectionStoreStub);
            // Create mock connection profiles
            mockConnections = [
                {
                    server: "server1.database.windows.net",
                    database: "db1",
                    user: "admin",
                    profileName: "Server 1 - db1",
                    id: "conn1",
                    authenticationType: "SqlLogin", // SQL Login
                },
                {
                    server: "localhost",
                    database: "master",
                    user: undefined,
                    profileName: "Local Server",
                    id: "conn2",
                    authenticationType: "Integrated", // Integrated
                },
                {
                    server: "server2.database.windows.net",
                    database: undefined,
                    user: "user@domain.com",
                    profileName: "Azure Server",
                    id: "conn3",
                    authenticationType: "AzureMFA", // Azure MFA
                },
            ];
        });
        test("lists connections successfully", async () => {
            connectionStoreStub.readAllConnections.resolves(mockConnections);
            // Mock active connections - conn1 is connected
            const mockActiveConnections = {
                uri1: {
                    credentials: {
                        server: "server1.database.windows.net",
                        database: "db1",
                    },
                },
            };
            sandbox
                .stub(connectionManagerStub, "activeConnections")
                .get(() => mockActiveConnections);
            // Stub getUriForConnection and isConnected for the test
            connectionManagerStub.getUriForConnection.callsFake((profile) => {
                if (
                    profile.server === "server1.database.windows.net" &&
                    profile.database === "db1"
                ) {
                    return "uri1";
                }
                return undefined;
            });
            connectionManagerStub.isConnected.callsFake((uri) => uri === "uri1");
            createController();
            const handler = requestHandlers.get(ListConnectionsWebviewRequest.type.method);
            expect(handler).to.exist;
            const result = await handler!({});
            expect(result).to.exist;
            expect(result.connections).to.have.lengthOf(3);
            // Verify first connection
            const conn1 = result.connections[0];
            expect(conn1.server).to.equal("server1.database.windows.net");
            expect(conn1.database).to.equal("db1");
            expect(conn1.user).to.equal("admin");
            expect(conn1.authenticationType).to.equal("SqlLogin");
            expect(conn1.id).to.equal("conn1");
            expect(conn1.profileName).to.include("Server 1 - db1");
            // Verify second connection
            const conn2 = result.connections[1];
            expect(conn2.server).to.equal("localhost");
            expect(conn2.authenticationType).to.equal("Integrated");
            // Verify third connection
            const conn3 = result.connections[2];
            expect(conn3.server).to.equal("server2.database.windows.net");
            expect(conn3.authenticationType).to.equal("AzureMFA");
        });
        test("returns empty array when readAllConnections fails", async () => {
            connectionStoreStub.readAllConnections.rejects(new Error("Connection store error"));
            createController();
            const handler = requestHandlers.get(ListConnectionsWebviewRequest.type.method);
            expect(handler).to.exist;
            const result = await handler!({});
            expect(result).to.exist;
            expect(result.connections).to.be.an("array").that.is.empty;
        });
        test("connects to server successfully when not already connected", async () => {
            connectionStoreStub.readAllConnections.resolves([mockConnections[0]]);
            connectionManagerStub.getUriForConnection.returns("new-owner-uri");
            connectionManagerStub.connect.resolves(true);
            // No active connections initially
            sandbox.stub(connectionManagerStub, "activeConnections").get(() => ({}));
            createController();
            const handler = requestHandlers.get(ConnectToServerWebviewRequest.type.method);
            expect(handler).to.exist;
            const result = await handler!({ profileId: "conn1" });
            expect(result).to.exist;
            expect(result.ownerUri).to.equal("new-owner-uri");
            expect(result.errorMessage).to.be.undefined;
            // Called twice: once to check if connected, once after connecting to get the URI
            expect(connectionManagerStub.getUriForConnection).to.have.been.calledTwice;
            expect(connectionManagerStub.connect).to.have.been.calledOnce;
        });
        test("retrieves ownerUri after successful connection when initially undefined", async () => {
            // This test validates the bug fix where getUriForConnection returns undefined
            // before connection (since connection doesn't exist yet), but after connect()
            // succeeds, we call getUriForConnection again to get the actual URI
            connectionStoreStub.readAllConnections.resolves([mockConnections[0]]);
            // First call returns undefined (connection doesn't exist yet)
            // Second call returns the actual URI (after connection is established)
            connectionManagerStub.getUriForConnection
                .onFirstCall()
                .returns(undefined)
                .onSecondCall()
                .returns("generated-owner-uri-123");
            connectionManagerStub.connect.resolves(true);
            // No active connections initially
            sandbox.stub(connectionManagerStub, "activeConnections").get(() => ({}));
            createController();
            const handler = requestHandlers.get(ConnectToServerWebviewRequest.type.method);
            expect(handler).to.exist;
            const result = await handler!({ profileId: "conn1" });
            expect(result).to.exist;
            expect(result.ownerUri).to.equal("generated-owner-uri-123");
            expect(result.errorMessage).to.be.undefined;
            // Verify the sequence of calls
            expect(connectionManagerStub.getUriForConnection).to.have.been.calledTwice;
            expect(connectionManagerStub.connect).to.have.been.calledOnce;
            // connect() should be called with empty string to let it generate the URI
            expect(connectionManagerStub.connect).to.have.been.calledWith("", mockConnections[0]);
        });
        test("returns existing ownerUri when already connected", async () => {
            connectionStoreStub.readAllConnections.resolves([mockConnections[0]]);
            connectionManagerStub.getUriForConnection.returns("existing-owner-uri");
            connectionManagerStub.isConnected.withArgs("existing-owner-uri").returns(true);
            // Mock that connection already exists
            const mockActiveConnections = {
                "existing-owner-uri": {
                    credentials: {
                        server: "server1.database.windows.net",
                        database: "db1",
                    },
                },
            };
            sandbox
                .stub(connectionManagerStub, "activeConnections")
                .get(() => mockActiveConnections);
            createController();
            const handler = requestHandlers.get(ConnectToServerWebviewRequest.type.method);
            const result = await handler!({ profileId: "conn1" });
            expect(result.ownerUri).to.equal("existing-owner-uri");
            expect(result.errorMessage).to.be.undefined;
            // Should not call connect since already connected
            expect(connectionManagerStub.connect).to.not.have.been.called;
        });
        test("returns error when profile not found", async () => {
            connectionStoreStub.readAllConnections.resolves(mockConnections);
            sandbox.stub(connectionManagerStub, "activeConnections").get(() => ({}));
            createController();
            const handler = requestHandlers.get(ConnectToServerWebviewRequest.type.method);
            const result = await handler!({ profileId: "non-existent-id" });
            expect(result.ownerUri).to.equal("");
            expect(result.errorMessage).to.equal("Connection profile not found");
        });
        test("returns error when connection fails", async () => {
            connectionStoreStub.readAllConnections.resolves([mockConnections[0]]);
            connectionManagerStub.getUriForConnection.returns("new-owner-uri");
            connectionManagerStub.connect.resolves(false); // Connection failed
            sandbox.stub(connectionManagerStub, "activeConnections").get(() => ({}));
            createController();
            const handler = requestHandlers.get(ConnectToServerWebviewRequest.type.method);
            const result = await handler!({ profileId: "conn1" });
            expect(result.ownerUri).to.equal("");
            expect(result.errorMessage).to.equal("Failed to connect to server");
        });
        test("handles connection exception gracefully", async () => {
            connectionStoreStub.readAllConnections.resolves([mockConnections[0]]);
            connectionManagerStub.getUriForConnection.returns("new-owner-uri");
            connectionManagerStub.connect.rejects(new Error("Network timeout"));
            sandbox.stub(connectionManagerStub, "activeConnections").get(() => ({}));
            createController();
            const handler = requestHandlers.get(ConnectToServerWebviewRequest.type.method);
            const result = await handler!({ profileId: "conn1" });
            expect(result.ownerUri).to.equal("");
            expect(result.errorMessage).to.include("Connection failed");
            expect(result.errorMessage).to.include("Network timeout");
        });
    });
    suite("Database Operations with Empty OwnerUri", () => {
        test("returns empty array when ownerUri is empty for list databases", async () => {
            createController();
            const handler = requestHandlers.get(ListDatabasesWebviewRequest.type.method);
            expect(handler).to.exist;
            const result = await handler!({ ownerUri: "" });
            expect(result).to.exist;
            expect(result.databases).to.be.an("array").that.is.empty;
        });
        test("returns empty array when ownerUri is whitespace for list databases", async () => {
            createController();
            const handler = requestHandlers.get(ListDatabasesWebviewRequest.type.method);
            const result = await handler!({ ownerUri: "   " });
            expect(result.databases).to.be.an("array").that.is.empty;
        });
        test("returns validation error when ownerUri is empty for database name validation", async () => {
            createController();
            const handler = requestHandlers.get(ValidateDatabaseNameWebviewRequest.type.method);
            expect(handler).to.exist;
            const result = await handler!({
                databaseName: "TestDB",
                ownerUri: "",
                shouldNotExist: true,
            });
            expect(result).to.exist;
            expect(result.isValid).to.be.false;
            expect(result.errorMessage).to.include("No active connection");
        });
        test("returns validation error when ownerUri is whitespace for database name validation", async () => {
            createController();
            const handler = requestHandlers.get(ValidateDatabaseNameWebviewRequest.type.method);
            const result = await handler!({
                databaseName: "TestDB",
                ownerUri: "   ",
                shouldNotExist: true,
            });
            expect(result.isValid).to.be.false;
            expect(result.errorMessage).to.include("No active connection");
        });
    });
    suite("Initialize Connection", () => {
        let connStoreStub: sinon.SinonStubbedInstance<ConnectionStore>;
        setup(() => {
            connStoreStub = sandbox.createStubInstance(ConnectionStore);
            sandbox.stub(connectionManagerStub, "connectionStore").get(() => connStoreStub);
        });
        test("returns all connections when no initial state provided", async () => {
            // Setup
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const recentConns: any[] = [
                {
                    id: "profile1",
                    server: "server1",
                    database: "db1",
                    authenticationType: 2, // SqlLogin
                    user: "sa",
                },
            ];
            connStoreStub.readAllConnections.resolves(recentConns);
            sandbox.stub(connectionManagerStub, "activeConnections").get(() => ({}));
            createController();
            // Execute
            const handler = requestHandlers.get(InitializeConnectionWebviewRequest.type.method);
            expect(handler).to.exist;
            const result = await handler!({});
            // Verify
            expect(result).to.exist;
            expect(result.connections).to.have.lengthOf(1);
            expect(result.autoConnected).to.be.false;
            expect(result.selectedConnection).to.be.undefined;
        });
        test("matches and returns connection by profile ID", async () => {
            // Setup
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const recentConns: any[] = [
                {
                    id: "profile1",
                    server: "server1",
                    database: "db1",
                    authenticationType: 2, // SqlLogin
                },
                {
                    id: "profile2",
                    server: "server2",
                    authenticationType: 1, // Integrated
                },
            ];
            connStoreStub.readAllConnections.resolves(recentConns);
            sandbox.stub(connectionManagerStub, "activeConnections").get(() => ({}));
            createController();
            // Execute
            const handler = requestHandlers.get(InitializeConnectionWebviewRequest.type.method);
            const result = await handler!({
                initialProfileId: "profile2",
            });
            // Verify
            expect(result.selectedConnection).to.exist;
            expect(result.selectedConnection?.server).to.equal("server2");
            expect(result.autoConnected).to.be.false;
        });
        test("matches connection by server and database names", async () => {
            // Setup
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const recentConns: any[] = [
                {
                    id: "profile1",
                    server: "server1",
                    database: "db1",
                    authenticationType: 2, // SqlLogin
                },
                {
                    id: "profile2",
                    server: "testserver",
                    database: "testdb",
                    authenticationType: 1, // Integrated
                },
            ];
            connStoreStub.readAllConnections.resolves(recentConns);
            // Stub findMatchingProfile to return the matching connection
            connStoreStub.findMatchingProfile.resolves({
                profile: recentConns[1],
                score: 2, // ServerAndDatabase match
            });
            sandbox.stub(connectionManagerStub, "activeConnections").get(() => ({}));
            createController();
            // Execute
            const handler = requestHandlers.get(InitializeConnectionWebviewRequest.type.method);
            const result = await handler!({
                initialServerName: "testserver",
                initialDatabaseName: "testdb",
            });
            // Verify
            expect(result.selectedConnection).to.exist;
            expect(result.selectedConnection?.server).to.equal("testserver");
            expect(result.selectedConnection?.database).to.equal("testdb");
        });
        test("uses existing ownerUri when provided from Object Explorer", async () => {
            // Setup
            const testOwnerUri = "test-owner-uri";
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const recentConns: any[] = [
                {
                    id: "profile1",
                    server: "server1",
                    database: "db1",
                    authenticationType: 2, // SqlLogin
                },
            ];
            connStoreStub.readAllConnections.resolves(recentConns);
            // Stub findMatchingProfile to return the matching connection
            connStoreStub.findMatchingProfile.resolves({
                profile: recentConns[0],
                score: 2, // ServerAndDatabase match
            });
            sandbox.stub(connectionManagerStub, "activeConnections").get(() => ({}));
            createController();
            // Execute
            const handler = requestHandlers.get(InitializeConnectionWebviewRequest.type.method);
            const result = await handler!({
                initialServerName: "server1",
                initialOwnerUri: testOwnerUri,
            });
            // Verify
            expect(result.selectedConnection).to.exist;
            expect(result.ownerUri).to.equal(testOwnerUri);
            expect(result.autoConnected).to.be.false; // Was already connected
        });
        test("auto-connects when matching connection is not active", async () => {
            // Setup
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const recentConns: any[] = [
                {
                    id: "profile1",
                    server: "server1",
                    database: "db1",
                    authenticationType: 2, // SqlLogin
                    user: "sa",
                },
            ];
            connStoreStub.readAllConnections.resolves(recentConns);
            sandbox.stub(connectionManagerStub, "activeConnections").get(() => ({}));
            connectionManagerStub.getUriForConnection.returns("new-owner-uri");
            connectionManagerStub.connect.resolves(true);
            createController();
            // Execute
            const handler = requestHandlers.get(InitializeConnectionWebviewRequest.type.method);
            const result = await handler!({
                initialProfileId: "profile1",
            });
            // Verify
            expect(result.selectedConnection).to.exist;
            expect(result.autoConnected).to.be.true;
            expect(result.ownerUri).to.equal("new-owner-uri");
            expect(connectionManagerStub.connect).to.have.been.calledOnce;
        });
        test("returns error when auto-connect fails", async () => {
            // Setup
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const recentConns: any[] = [
                {
                    id: "profile1",
                    server: "server1",
                    authenticationType: 2, // SqlLogin
                },
            ];
            connStoreStub.readAllConnections.resolves(recentConns);
            sandbox.stub(connectionManagerStub, "activeConnections").get(() => ({}));
            connectionManagerStub.connect.resolves(false);
            createController();
            // Execute
            const handler = requestHandlers.get(InitializeConnectionWebviewRequest.type.method);
            const result = await handler!({
                initialProfileId: "profile1",
            });
            // Verify
            expect(result.autoConnected).to.be.false;
            expect(result.errorMessage).to.exist;
        });
        test("fetches ownerUri for already active connection", async () => {
            // Setup
            const activeOwnerUri = "active-owner-uri";
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const recentConns: any[] = [
                {
                    id: "profile1",
                    server: "server1",
                    database: "db1",
                    authenticationType: 1, // Integrated
                },
            ];
            connStoreStub.readAllConnections.resolves(recentConns);
            // Stub findMatchingProfile to return the matching connection
            connStoreStub.findMatchingProfile.resolves({
                profile: recentConns[0],
                score: 2, // ServerAndDatabase match
            });
            sandbox.stub(connectionManagerStub, "activeConnections").get(() => ({
                [activeOwnerUri]: {
                    credentials: recentConns[0],
                    serverInfo: {},
                },
            }));
            connectionManagerStub.getUriForConnection.returns(activeOwnerUri);
            connectionManagerStub.isConnected.withArgs(activeOwnerUri).returns(true);
            createController();
            // Execute
            const handler = requestHandlers.get(InitializeConnectionWebviewRequest.type.method);
            const result = await handler!({
                initialServerName: "server1",
            });
            // Verify
            expect(result.selectedConnection).to.exist;
            expect(result.ownerUri).to.equal(activeOwnerUri);
            expect(result.autoConnected).to.be.true; // connectToServer was called and returned success
        });
        test("handles exception during initialization gracefully", async () => {
            // Setup
            connStoreStub.readAllConnections.throws(new Error("Store error"));
            createController();
            // Execute
            const handler = requestHandlers.get(InitializeConnectionWebviewRequest.type.method);
            expect(handler, "InitializeConnection handler should be registered").to.exist;
            const result = await handler!({
                initialProfileId: "profile1",
            });
            // Verify - when store fails, listConnections catches it and returns empty array
            // initializeConnection then returns empty array with no match found
            expect(result.connections).to.exist;
            expect(result.connections).to.be.an("array").that.is.empty;
            expect(result.autoConnected).to.be.false;
            expect(result.selectedConnection).to.be.undefined;
            // No error message is set because listConnections handles the error internally
        });
        test("prioritizes profile ID match over server name match", async () => {
            // Setup
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const recentConns: any[] = [
                {
                    id: "profile1",
                    server: "server1",
                    database: "db1",
                    authenticationType: 2, // SqlLogin
                },
                {
                    id: "profile2",
                    server: "server1",
                    database: "db2",
                    authenticationType: 1, // Integrated
                },
            ];
            connStoreStub.readAllConnections.resolves(recentConns);
            sandbox.stub(connectionManagerStub, "activeConnections").get(() => ({}));
            createController();
            // Execute - both profile ID and server name match, profile ID should win
            const handler = requestHandlers.get(InitializeConnectionWebviewRequest.type.method);
            const result = await handler!({
                initialProfileId: "profile2",
                initialServerName: "server1",
            });
            // Verify - should match profile2 by ID, not profile1 by server
            expect(result.selectedConnection).to.exist;
            expect(result.selectedConnection?.id).to.equal("profile2");
            expect(result.selectedConnection?.database).to.equal("db2");
        });
    });
});
