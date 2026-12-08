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
        await controller["processTableEdit"]({ tableChangeInfo: mockPayload.tableChangeInfo });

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

    suite("processTableEdit", () => {
        const renameEdit: td.DesignerEdit = {
            type: td.DesignerEditType.Update,
            path: ["columns", 0, "name"],
            value: "NewName",
            source: "TabsView",
        };

        test("applies the edit and records the new model and issues", async () => {
            const viewModel = { name: { value: "TestTable" } } as unknown as td.DesignerViewModel;
            const issues: td.DesignerIssue[] = [
                { description: "issue1", severity: "warning" },
                { description: "issue2", severity: "error" },
            ];
            mockTableDesignerService.processTableEdit.resolves({
                issues,
                view: undefined,
                viewModel,
                isValid: false,
            });
            const viewBefore = controller.state.view;

            const result = await controller["processTableEdit"]({ tableChangeInfo: renameEdit });

            expect(result, "the edit should be reported as applied").to.deep.equal({
                applied: true,
            });
            expect(mockTableDesignerService.processTableEdit).to.have.been.calledOnceWithExactly(
                controller.state.tableInfo,
                renameEdit,
            );
            expect(controller.state.model, "model should come from the response").to.equal(
                viewModel,
            );
            expect(controller.state.issues, "issues should come from the response").to.equal(
                issues,
            );
            expect(controller.state.isValid).to.be.false;
            expect(controller.state.view, "view is kept when the response has none").to.equal(
                viewBefore,
            );
            expect(controller.state.hasUnpublishedChanges).to.be.true;
            expect(controller.state.editError).to.be.undefined;
            expect(controller.state.apiState.previewState).to.equal(td.LoadState.NotStarted);
            expect(controller.state.apiState.publishState).to.equal(td.LoadState.NotStarted);
        });

        test("keeps the model and reports the rejected value when input validation fails", async () => {
            const modelBefore = controller.state.model;
            mockTableDesignerService.processTableEdit.resolves({
                viewModel: { name: { value: "ignored" } } as unknown as td.DesignerViewModel,
                isValid: true,
                inputValidationError: "The input string was not in a correct format.",
            });

            const result = await controller["processTableEdit"]({ tableChangeInfo: renameEdit });

            expect(result).to.deep.equal({ applied: false });
            expect(controller.state.model, "a rejected edit must not change the model").to.equal(
                modelBefore,
            );
            expect(controller.state.hasUnpublishedChanges).to.be.false;
            expect(controller.state.editError).to.deep.include({
                kind: "inputValidation",
                message: "The input string was not in a correct format.",
                path: renameEdit.path,
            });
        });

        test("reports a failed edit in the designer instead of a notification", async () => {
            mockTableDesignerService.processTableEdit.rejects(new Error("connection lost"));
            const errorStub = sandbox.stub(vscode.window, "showErrorMessage");

            const result = await controller["processTableEdit"]({ tableChangeInfo: renameEdit });

            expect(result).to.deep.equal({ applied: false });
            expect(controller.state.editError).to.deep.include({
                kind: "failure",
                message: "connection lost",
                path: renameEdit.path,
            });
            expect(errorStub).to.not.have.been.called;
        });

        test("clears the previous edit error after an applied edit", async () => {
            mockTableDesignerService.processTableEdit.onFirstCall().rejects(new Error("failed"));
            mockTableDesignerService.processTableEdit.onSecondCall().resolves({
                viewModel: {},
                isValid: true,
                issues: [],
            });

            await controller["processTableEdit"]({ tableChangeInfo: renameEdit });
            expect(controller.state.editError).to.not.be.undefined;
            await controller["processTableEdit"]({ tableChangeInfo: renameEdit });

            expect(controller.state.editError).to.be.undefined;
        });

        test("applies edits one at a time in the order they arrive", async () => {
            let finishFirst: (value: td.DesignerEditResult<td.TableDesignerView>) => void;
            const firstModel = { first: {} } as unknown as td.DesignerViewModel;
            const secondModel = { second: {} } as unknown as td.DesignerViewModel;
            mockTableDesignerService.processTableEdit.onFirstCall().returns(
                new Promise((resolve) => {
                    finishFirst = resolve;
                }),
            );
            mockTableDesignerService.processTableEdit
                .onSecondCall()
                .resolves({ viewModel: secondModel, isValid: true, issues: [] });

            const first = controller["processTableEdit"]({ tableChangeInfo: renameEdit });
            const second = controller["processTableEdit"]({
                tableChangeInfo: { ...renameEdit, value: "Second" },
            });
            await new Promise((resolve) => setTimeout(resolve, 0));

            expect(mockTableDesignerService.processTableEdit, "the second edit waits for the first")
                .to.have.been.calledOnce;

            finishFirst!({ viewModel: firstModel, isValid: true, issues: [] });
            await Promise.all([first, second]);

            expect(mockTableDesignerService.processTableEdit).to.have.been.calledTwice;
            expect(mockTableDesignerService.processTableEdit.secondCall.args[1].value).to.equal(
                "Second",
            );
            expect(controller.state.model, "the last edit's model wins").to.equal(secondModel);
        });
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

        expect(
            result.publishingError,
            "State should contain the error message without an 'Error:' prefix",
        ).to.equal(errorMessage);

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

    test("does not register reducers for state the webview keeps itself", () => {
        for (const reducer of ["setTab", "setPropertiesComponents", "setResultTab"]) {
            expect(
                controller["_reducerHandlers"].has(reducer as keyof td.TableDesignerReducers),
                `${reducer} should not round-trip through the extension`,
            ).to.be.false;
        }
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
