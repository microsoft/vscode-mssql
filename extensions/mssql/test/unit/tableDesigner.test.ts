/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as vscode from "vscode";
import * as sinon from "sinon";
import sinonChai from "sinon-chai";
import { expect } from "chai";
import * as chai from "chai";
import * as tdTab from "../../src/tableDesigner/tableDesignerTabDefinition";
import { TableDesignerWebviewController } from "../../src/tableDesigner/tableDesignerWebviewController";
import * as td from "../../src/sharedInterfaces/tableDesigner";
import { TreeNodeInfo } from "../../src/objectExplorer/nodes/treeNodeInfo";
import { TableDesignerService } from "../../src/services/tableDesignerService";
import SqlDocumentService, { ConnectionStrategy } from "../../src/controllers/sqlDocumentService";
import ConnectionManager from "../../src/controllers/connectionManager";
import { stubExtensionContext, stubUserSurvey, stubTelemetry } from "./utils";
import { TelemetryActions, TelemetryViews } from "../../src/sharedInterfaces/telemetry";
import { IServerInfo } from "vscode-mssql";
import * as locConstants from "../../src/constants/locConstants";
import { ObjectExplorerProvider } from "../../src/objectExplorer/objectExplorerProvider";

chai.use(sinonChai);

suite("TableDesignerWebviewController tests", () => {
    let sandbox: sinon.SinonSandbox;
    let mockContext: vscode.ExtensionContext;
    let controller: TableDesignerWebviewController;
    let treeNode: sinon.SinonStubbedInstance<TreeNodeInfo>;
    let mockConnectionManager: sinon.SinonStubbedInstance<ConnectionManager>;
    let mockTableDesignerService: sinon.SinonStubbedInstance<TableDesignerService>;
    let mockSqlDocumentService: sinon.SinonStubbedInstance<SqlDocumentService>;
    let newQueryStub: sinon.SinonStub;
    const tableName = "TestTable";
    let mockResult: any;
    let mockTableChangeInfo: any;
    let mockPayload: any;

    setup(async () => {
        sandbox = sinon.createSandbox();
        mockContext = stubExtensionContext(sandbox);
        stubUserSurvey(sandbox);

        mockTableDesignerService = sandbox.createStubInstance(TableDesignerService);
        mockSqlDocumentService = sandbox.createStubInstance(SqlDocumentService);
        mockConnectionManager = sandbox.createStubInstance(ConnectionManager);

        const mockConnectionDetails = {
            server: "localhost",
            database: "master",
            connectionString: "Server=localhost;Database=master;",
            authenticationType: "SqlLogin",
        };

        mockConnectionManager.createConnectionDetails.returns(mockConnectionDetails as any);
        mockConnectionManager.getConnectionString.resolves(mockConnectionDetails.connectionString);
        mockConnectionManager.getUriForConnection.returns("localhost,1433_undefined_sa_undefined");
        mockConnectionManager.prepareConnectionInfo.callsFake((connInfo) =>
            Promise.resolve(connInfo),
        );

        treeNode = sandbox.createStubInstance(TreeNodeInfo);
        sandbox.stub(treeNode, "nodeType").get(() => "Table");
        sandbox.stub(treeNode, "nodePath").get(() => "localhost,1433/Databases");
        treeNode.label = tableName as any;
        sandbox.stub(treeNode, "context").get(
            () =>
                ({
                    subType: "Table",
                }) as any,
        );

        // Arrange
        const mockConnectionProfile = {
            server: "localhost",
            database: undefined,
            authenticationType: "SqlLogin",
        };

        const mockMetadata = {
            schema: "dbo",
            name: tableName,
        };

        sandbox.stub(treeNode, "connectionProfile").get(() => mockConnectionProfile as any);
        sandbox.stub(treeNode, "metadata").get(() => mockMetadata as any);

        expect(treeNode.connectionProfile, "Connection profile should be defined").to.deep.equal(
            mockConnectionProfile,
        );

        mockResult = {
            tableInfo: {
                title: "TestTable",
                columns: [],
                primaryKey: null,
                foreignKeys: [],
                indexes: [],
            },
            issues: [],
            viewModel: {},
            uiSchema: {},
        };

        mockTableChangeInfo = {
            type: treeNode.nodeType,
            source: treeNode.nodePath,
        };

        mockPayload = {
            table: mockResult.tableInfo,
            tableChangeInfo: mockTableChangeInfo,
        };

        newQueryStub = mockSqlDocumentService.newQuery.resolves();

        mockTableDesignerService.initializeTableDesigner.resolves(mockResult);

        sandbox.stub(tdTab, "getDesignerView").returns({ tabs: [] });

        controller = new TableDesignerWebviewController(
            mockContext,
            mockTableDesignerService,
            mockConnectionManager,
            mockSqlDocumentService,
            treeNode,
        );
        controller.revealToForeground();

        expect(controller.panel.title, "Panel title should be table name").to.equal(
            "Table Designer",
        );
        await (controller as any).initialize();
        await (controller as any).registerRpcHandlers();
    });

    teardown(() => {
        sandbox.restore();
    });

    test("shared and edit telemetry request cached metadata for the table's database", async () => {
        const { sendActionEvent } = stubTelemetry(sandbox);
        const serverInfo = { engineEditionId: 5 } as IServerInfo;
        mockConnectionManager.getServerInfo
            .withArgs(treeNode.connectionProfile, "master")
            .returns(serverInfo);
        mockTableDesignerService.processTableEdit.resolves({
            ...mockResult,
            isValid: true,
        });

        expect(controller["telemetryContext"].serverInfo).to.equal(serverInfo);
        await controller["_reducerHandlers"].get("processTableEdit")(controller.state, mockPayload);

        expect(sendActionEvent).to.have.been.calledWith(
            TelemetryViews.TableDesigner,
            TelemetryActions.Edit,
            sinon.match({ serverInfo }),
        );
    });

    test("should initialize correctly for table edit", async () => {
        expect(
            (controller as any)._state.apiState.initializeState,
            "Initialize state should be loaded",
        ).to.equal(td.LoadState.Loaded);
        expect(
            (controller as any)._state.tableInfo.database,
            "Table Info should be loaded",
        ).to.equal("master");
        expect(
            (controller as any)._state.hasUnpublishedChanges,
            "Table designer should not be dirty immediately after initialization",
        ).to.be.false;
        expect(mockTableDesignerService.initializeTableDesigner).to.have.been.calledWith(
            sinon.match({
                sessionId: sinon.match.string,
                tableInfo: sinon.match({
                    id: sinon.match.string,
                    database: "master",
                    schema: "dbo",
                    name: tableName,
                }),
            }),
        );
    });

    suite("restore prompt on close", () => {
        let restorePromptStub: sinon.SinonStub;

        setup(() => {
            restorePromptStub = sandbox.stub(vscode.window, "showInformationMessage").resolves();
            sandbox.stub(vscode.window, "showErrorMessage");
            mockTableDesignerService.publishChanges.resolves({
                issues: [],
                view: { useAdvancedSaveMode: false },
                viewModel: {},
                newTableInfo: { ...mockResult.tableInfo, title: "NewTable" },
            } as td.PublishChangesResult);
        });

        async function openNewTableDesigner(
            initFails = false,
        ): Promise<TableDesignerWebviewController> {
            const tablesFolderNode = sandbox.createStubInstance(TreeNodeInfo);
            sandbox.stub(tablesFolderNode, "nodeType").get(() => "Folder");
            sandbox.stub(tablesFolderNode, "nodePath").get(() => "localhost,1433/Databases/Tables");
            sandbox.stub(tablesFolderNode, "context").get(() => ({ subType: "Tables" }) as any);
            sandbox
                .stub(tablesFolderNode, "connectionProfile")
                .get(() => treeNode.connectionProfile);

            const newTableController = new TableDesignerWebviewController(
                mockContext,
                mockTableDesignerService,
                mockConnectionManager,
                mockSqlDocumentService,
                tablesFolderNode,
                sandbox.createStubInstance(ObjectExplorerProvider),
                { reveal: sandbox.stub().resolves() } as unknown as vscode.TreeView<TreeNodeInfo>,
            );
            if (initFails) {
                mockTableDesignerService.initializeTableDesigner.rejects(
                    new Error("initialization failed"),
                );
            }
            await newTableController["initialize"]();
            expect(
                mockTableDesignerService.initializeTableDesigner,
                "Designer should be initialized for a new table",
            ).to.have.been.calledWith(
                sinon.match({ tableInfo: sinon.match({ isNewTable: true }) }),
            );
            expect(
                newTableController.state.apiState.initializeState,
                "Initialization state should match whether it was set to fail",
            ).to.equal(initFails ? td.LoadState.Error : td.LoadState.Loaded);
            return newTableController;
        }

        const steps = {
            edit: async (designer: TableDesignerWebviewController) => {
                mockTableDesignerService.processTableEdit.resolves({
                    ...mockResult,
                    isValid: true,
                });
                designer.state = await designer["_reducerHandlers"].get("processTableEdit")(
                    designer.state,
                    mockPayload,
                );
            },
            failedEdit: async (designer: TableDesignerWebviewController) => {
                mockTableDesignerService.processTableEdit.rejects(new Error("edit failed"));
                designer.state = await designer["_reducerHandlers"].get("processTableEdit")(
                    designer.state,
                    mockPayload,
                );
            },
            publish: async (designer: TableDesignerWebviewController) => {
                designer.state = await designer["_reducerHandlers"].get("publishChanges")(
                    designer.state,
                    { table: designer.state.tableInfo },
                );
            },
        };

        /** Closes the designer's panel and waits for the controller to finish handling it. */
        async function closeDesigner(designer: TableDesignerWebviewController): Promise<void> {
            const closed = new Promise<void>((resolve) => {
                mockTableDesignerService.disposeTableDesigner.callsFake(async () => resolve());
            });
            designer.panel.dispose();
            await closed;
        }

        const cases: {
            table: "new" | "existing";
            initFails?: boolean;
            actions: (keyof typeof steps)[];
            expectPrompt: boolean;
        }[] = [
            { table: "new", actions: [], expectPrompt: false },
            { table: "new", initFails: true, actions: [], expectPrompt: false },
            { table: "new", actions: ["failedEdit"], expectPrompt: false },
            { table: "new", actions: ["edit"], expectPrompt: true },
            { table: "new", actions: ["edit", "failedEdit"], expectPrompt: true },
            { table: "new", actions: ["edit", "publish"], expectPrompt: false },
            { table: "new", actions: ["edit", "publish", "edit"], expectPrompt: true },
            { table: "existing", actions: [], expectPrompt: false },
            { table: "existing", actions: ["edit"], expectPrompt: true },
        ];

        for (const { table, initFails, actions, expectPrompt } of cases) {
            const after = initFails
                ? "after initialization fails"
                : actions.length
                  ? `after ${actions.join(", ")}`
                  : "without changes";
            test(`${expectPrompt ? "shows" : "does not show"} the prompt when ${
                table === "new" ? "a new" : "an existing"
            } table is closed ${after}`, async () => {
                const designer =
                    table === "new" ? await openNewTableDesigner(initFails) : controller;
                for (const action of actions) {
                    await steps[action](designer);
                }
                expect(
                    designer.state.hasUnpublishedChanges,
                    "Unpublished changes should match whether the prompt is expected",
                ).to.equal(expectPrompt);

                await closeDesigner(designer);

                if (expectPrompt) {
                    expect(restorePromptStub).to.have.been.calledWith(
                        locConstants.Webview.webviewRestorePrompt("Table Designer"),
                        { modal: true },
                    );
                } else {
                    expect(restorePromptStub).to.not.have.been.called;
                }
            });
        }
    });

    test("should call processTableEdit in processTableEdit reducer", async () => {
        let editResponse = {
            issues: [],
            view: {},
            viewModel: {},
            isValid: true,
        } as td.DesignerEditResult<td.TableDesignerView>;

        // First scenario: no issues, view is defined
        let processTableEditStub = mockTableDesignerService.processTableEdit.resolves(editResponse);

        const callState = (controller as any)._state;

        let result = await controller["_reducerHandlers"].get("processTableEdit")(
            callState,
            mockPayload,
        );

        expect(
            processTableEditStub,
            "processTableEdit should be called once with correct arguments",
        ).to.have.been.calledOnceWithExactly(mockPayload.table, mockPayload.tableChangeInfo);
        expect(result.tabStates.resultPaneTab, "State tab should be set to Script").to.equal(
            td.DesignerResultPaneTabs.Script,
        );
        expect(
            result.hasUnpublishedChanges,
            "State should track unpublished changes after a successful edit",
        ).to.be.true;
        expect(result.apiState.previewState, "Preview state should reset after edit").to.equal(
            td.LoadState.NotStarted,
        );
        expect(result.apiState.publishState, "Publish state should reset after edit").to.equal(
            td.LoadState.NotStarted,
        );

        processTableEditStub.restore();

        editResponse = {
            issues: [
                { description: "issue1", severity: "warning" },
                { description: "issue2", severity: "error" },
            ],
            view: undefined,
            viewModel: {},
            isValid: false,
        };

        const secondStub = sandbox
            .stub(mockTableDesignerService, "processTableEdit")
            .resolves(editResponse as any);

        result = await controller["_reducerHandlers"].get("processTableEdit")(
            callState,
            mockPayload,
        );

        expect(
            secondStub,
            "processTableEdit should be called again with correct arguments",
        ).to.have.been.calledOnceWithExactly(mockPayload.table, mockPayload.tableChangeInfo);
        expect(
            result.tabStates.resultPaneTab,
            "Tab should be set to Issues when there are issues",
        ).to.equal(td.DesignerResultPaneTabs.Issues);
        expect(
            result.view,
            "Should retain previous view when editResponse.view is undefined",
        ).to.deep.equal(callState.view);

        secondStub.restore(); // Cleanup
        const errorMessage = "error message";
        sandbox.stub(mockTableDesignerService, "processTableEdit").rejects(new Error(errorMessage));
        const errorStub = sandbox.stub(vscode.window, "showErrorMessage");

        result = await controller["_reducerHandlers"].get("processTableEdit")(
            callState,
            mockPayload,
        );

        expect(
            errorStub,
            "Error message call should use correct arguments",
        ).to.have.been.calledOnceWithExactly(errorMessage);
    });

    test("should call publishTable in publishTable reducer", async () => {
        let publishResponse = {
            issues: [],
            view: { useAdvancedSaveMode: false },
            viewModel: {},
            newTableInfo: { ...mockResult.tableInfo, title: "NewTable" },
        } as td.PublishChangesResult;

        // First scenario: no issues, view is defined
        let publishChangesStub = mockTableDesignerService.publishChanges.resolves(publishResponse);

        const mockPublishPayload = {
            table: mockResult.tableInfo,
        };

        const callState = (controller as any)._state;

        let result = await controller["_reducerHandlers"].get("publishChanges")(
            callState,
            mockPublishPayload,
        );

        expect(
            publishChangesStub,
            "publishChanges should be called once with correct arguments",
        ).to.have.been.calledOnceWithExactly(mockPublishPayload.table);
        expect(result.apiState.publishState, "Publish State should be loaded").to.equal(
            td.LoadState.Loaded,
        );

        expect(result.apiState.previewState, "Preview State should be not started").to.equal(
            td.LoadState.NotStarted,
        );
        expect(
            result.hasUnpublishedChanges,
            "Publish should clear unpublished changes after success",
        ).to.be.false;

        expect(controller.panel.title, "Panel title should be table name").to.equal(
            publishResponse.newTableInfo.title,
        );

        publishChangesStub.restore();

        const errorMessage = "error message";
        sandbox.stub(mockTableDesignerService, "publishChanges").rejects(new Error(errorMessage));

        result = await controller["_reducerHandlers"].get("publishChanges")(
            callState,
            mockPublishPayload,
        );

        expect(result.publishingError, "State should contain error message").to.equal(
            `Error: ${errorMessage}`,
        );

        expect(result.apiState.publishState, "State should contain correct status").to.equal(
            td.LoadState.Error,
        );
    });

    test("should call generateScript in generateScript reducer", async () => {
        let scriptResponse = "CREATE TABLE Test (Id INT);";

        // First scenario: no issues, view is defined
        let scriptStub = mockTableDesignerService.generateScript.resolves(scriptResponse);

        const mockScriptPayload = {
            table: mockResult.tableInfo,
        };

        const callState = {
            ...(controller as any)._state,
            apiState: {
                ...(controller as any)._state.apiState,
                generateScriptState: td.LoadState.Loading,
            },
        };

        let result = await controller["_reducerHandlers"].get("generateScript")(
            callState,
            mockScriptPayload,
        );

        expect(
            scriptStub,
            "generateScript should be called once with correct arguments",
        ).to.have.been.calledOnceWithExactly(mockScriptPayload.table);
        expect(
            newQueryStub,
            "newQuery should be called once with the generated script",
        ).to.have.been.calledOnceWithExactly({
            content: scriptResponse,
            connectionStrategy: ConnectionStrategy.CopyConnectionFromInfo,
            connectionInfo: undefined,
        });

        expect(result.apiState.generateScriptState, "Script State should be loaded").to.equal(
            td.LoadState.Loaded,
        );

        expect(result.apiState.previewState, "Preview State should be not started").to.equal(
            td.LoadState.NotStarted,
        );
        scriptStub.restore();
        newQueryStub.restore();
    });

    test("should call generatePreviewReport in generatePreviewReport reducer", async () => {
        const previewResponse = {
            schemaValidationError: undefined,
            report: "Mock preview report content",
            mimeType: "text/html",
        };

        const generatePreviewStub =
            mockTableDesignerService.generatePreviewReport.resolves(previewResponse);

        const mockPreviewPayload = {
            table: mockResult.tableInfo,
        };

        const callState = {
            ...(controller as any)._state,
            apiState: {
                ...(controller as any)._state.apiState,
                generateScriptState: td.LoadState.Loading,
            },
        };

        // Success scenario
        let result = await controller["_reducerHandlers"].get("generatePreviewReport")(
            callState,
            mockPreviewPayload,
        );

        expect(
            generatePreviewStub,
            "generatePreviewReport should be called once with correct arguments",
        ).to.have.been.calledOnceWithExactly(mockPreviewPayload.table);

        expect(
            result.apiState.previewState,
            "Preview state should be Loaded when no validation error",
        ).to.equal(td.LoadState.Loaded);
        expect(result.apiState.publishState, "Publish state should remain NotStarted").to.equal(
            td.LoadState.NotStarted,
        );
        expect(
            result.apiState.generateScriptState,
            "Generate script state should reset when preview loads",
        ).to.equal(td.LoadState.NotStarted);
        expect(
            result.generatePreviewReportResult,
            "Should store the preview report result",
        ).to.deep.equal(previewResponse);

        generatePreviewStub.restore();

        // Error scenario
        const errorMessage = "Preview generation failed";
        sandbox
            .stub(mockTableDesignerService, "generatePreviewReport")
            .rejects(new Error(errorMessage));

        result = await controller["_reducerHandlers"].get("generatePreviewReport")(
            callState,
            mockPreviewPayload,
        );

        expect(result.apiState.previewState, "Preview state should be Error on failure").to.equal(
            td.LoadState.Error,
        );
        expect(
            result.apiState.publishState,
            "Publish state should remain NotStarted on failure",
        ).to.equal(td.LoadState.NotStarted);
        expect(
            result.apiState.generateScriptState,
            "Generate script state should reset when preview fails",
        ).to.equal(td.LoadState.NotStarted);
        expect(
            result.generatePreviewReportResult.schemaValidationError,
            "Should include error message in result",
        ).to.equal(errorMessage);
    });

    test("should set mainPaneTab in setTab reducer", async () => {
        const state = { tabStates: { mainPaneTab: "" } };
        const tabId = "properties";

        const result = await controller["_reducerHandlers"].get("setTab")(state as any, { tabId });

        expect(result.tabStates.mainPaneTab, "mainPaneTab should be set correctly").to.equal(tabId);
    });

    test("should set propertiesPaneData in setPropertiesComponents reducer", async () => {
        const mockComponents = [{ type: "input", id: "name" }];
        const state = {};

        const result = await controller["_reducerHandlers"].get("setPropertiesComponents")(state, {
            components: mockComponents,
        });

        expect(
            result.propertiesPaneData,
            "propertiesPaneData should be set correctly",
        ).to.deep.equal(mockComponents);
    });

    test("should set resultPaneTab in setResultTab reducer", async () => {
        const state = { tabStates: { resultPaneTab: "" } };
        const tabId = "preview";

        const result = await controller["_reducerHandlers"].get("setResultTab")(state as any, {
            tabId,
        });

        expect(result.tabStates.resultPaneTab, "resultPaneTab should be set correctly").to.equal(
            tabId,
        );
    });

    test("should set publishState and send telemetry in continueEditing reducer", async () => {
        const state = (controller as any)._state;

        await controller["_reducerHandlers"].get("continueEditing")(state, mockPayload);

        expect(
            controller.state.apiState.publishState,
            "publishState should be set to NotStarted",
        ).to.equal(td.LoadState.NotStarted);
    });
});
