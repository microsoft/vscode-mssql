/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import {
    QueryRunnerState,
    SqlOutputContentProvider,
} from "../../src/models/sqlOutputContentProvider";
import StatusView from "../../src/views/statusView";
import * as stubs from "./stubs";
import * as Constants from "../../src/constants/constants";
import * as LocConstants from "../../src/constants/locConstants";
import * as vscode from "vscode";
import * as sinon from "sinon";
import * as chai from "chai";
import sinonChai from "sinon-chai";
import { IDbColumn, ISelectionData } from "../../src/models/interfaces";
import {
    BatchSummary,
    ExecutionPlanOptions,
    QueryExecuteCompleteNotificationResult,
    QueryExecuteSubsetResult,
} from "../../src/models/contracts/queryExecute";
import { ExecutionPlanGraph } from "../../src/sharedInterfaces/executionPlan";
import { QueryResultPaneTabs } from "../../src/sharedInterfaces/queryResult";
import { Deferred } from "../../src/protocol";
import { ExecutionPlanService } from "../../src/services/executionPlanService";
import { QueryCompletionSoundService } from "../../src/services/queryCompletionSoundService";
import SqlToolsServiceClient from "../../src/languageservice/serviceclient";
import QueryRunner, { QueryExecutionCompleteEvent } from "../../src/controllers/queryRunner";
import ResultsSerializer from "../../src/models/resultsSerializer";
import * as Utils from "../../src/models/utils";
import {
    LiveQueryStatisticsCallbacks,
    LiveQueryStatisticsMonitor,
} from "../../src/queryResult/liveQueryStatistics";
import store from "../../src/queryResult/singletonStore";
import {
    getPreviewConfigKey,
    PreviewFeature,
    previewService,
} from "../../src/previews/previewService";
import { stubMessageBoxes, stubTelemetry, stubVscodeWorkspace } from "./utils";
import { Perf } from "../../src/perf/perfTelemetry";
import { TelemetryActions } from "../../src/sharedInterfaces/telemetry";

const { expect } = chai;

chai.use(sinonChai);

suite("SqlOutputProvider Tests using mocks", () => {
    const testUri = "Test_URI";

    type MockRunnerEntry = {
        queryRunner: { isExecutingQuery: boolean };
        flaggedForDeletion?: boolean;
    };

    let sandbox: sinon.SinonSandbox;
    let messageBoxes: ReturnType<typeof stubMessageBoxes>;
    let contentProvider: SqlOutputContentProvider;
    let mockContentProvider: sinon.SinonStubbedInstance<SqlOutputContentProvider>;
    let context: vscode.ExtensionContext;
    let statusView: sinon.SinonStubbedInstance<StatusView>;
    let statusViewInstance: StatusView;
    let executionPlanService: sinon.SinonStubbedInstance<ExecutionPlanService>;
    let mockMap: Map<string, MockRunnerEntry>;
    let setSplitPaneSelectionConfig: (value: string) => void;
    let setCurrentEditorColumn: (column: number) => void;
    let getConfigurationStub: sinon.SinonStub;
    let workspaceEvents: ReturnType<typeof stubVscodeWorkspace>;

    setup(() => {
        sandbox = sinon.createSandbox();
        messageBoxes = stubMessageBoxes(sandbox);
        statusView = sandbox.createStubInstance(StatusView);
        statusViewInstance = statusView as unknown as StatusView;
        executionPlanService = sandbox.createStubInstance(ExecutionPlanService);
        context = {
            extensionPath: "test_uri",
            subscriptions: [],
        } as unknown as vscode.ExtensionContext;
        mockMap = new Map();

        const disposable = { dispose: () => {} } as vscode.Disposable;
        workspaceEvents = stubVscodeWorkspace(sandbox);
        getConfigurationStub = sandbox
            .stub(vscode.workspace, "getConfiguration")
            .returns(stubs.createWorkspaceConfiguration({}));
        sandbox.stub(vscode.window, "registerWebviewViewProvider").returns(disposable);
        sandbox.stub(vscode.commands, "registerCommand").returns(disposable);

        contentProvider = new SqlOutputContentProvider(
            context,
            statusViewInstance,
            executionPlanService as unknown as ExecutionPlanService,
        );
        setSplitPaneSelectionConfig = (value: string): void => {
            const configResult: { [key: string]: unknown } = {};
            configResult[Constants.configSplitPaneSelection] = value;
            const config = stubs.createWorkspaceConfiguration(configResult);
            getConfigurationStub.returns(config);
        };

        let currentEditor: vscode.TextEditor | undefined;
        sandbox.stub(vscode.window, "activeTextEditor").get(() => currentEditor);

        setCurrentEditorColumn = (column: number): void => {
            currentEditor = { viewColumn: column } as vscode.TextEditor;
        };

        mockContentProvider = sandbox.createStubInstance(SqlOutputContentProvider);
        sandbox.stub(mockContentProvider, "getResultsMap").get(() => mockMap);

        const ensureRunnerState = (uri: string): MockRunnerEntry => {
            let entry = mockMap.get(uri);
            if (!entry) {
                entry = { queryRunner: { isExecutingQuery: false } };
                mockMap.set(uri, entry);
            }
            return entry;
        };

        mockContentProvider.runQuery.callsFake(async (_status, uri) => {
            const entry = ensureRunnerState(uri);
            entry.queryRunner.isExecutingQuery = true;
        });

        mockContentProvider.onDidCloseTextDocument.callsFake(async (doc: vscode.TextDocument) => {
            const uri = doc.uri.toString();
            const entry = ensureRunnerState(uri);
            entry.flaggedForDeletion = true;
        });

        mockContentProvider.isRunningQuery.callsFake((uri: string) => {
            const entry = mockMap.get(uri);
            return Boolean(entry?.queryRunner.isExecutingQuery);
        });

        mockContentProvider.cancelQuery.callsFake(async (uri: string) => {
            const entry = ensureRunnerState(uri);
            entry.queryRunner.isExecutingQuery = false;
        });

        mockContentProvider.getQueryRunner.callsFake((uri: string) => {
            return mockMap.get(uri)?.queryRunner as unknown as QueryRunner;
        });
    });

    teardown(() => {
        mockMap.clear();
        sandbox.restore();
    });

    test("Correctly outputs the new result pane view column", () => {
        const cases = [
            { position: 1, config: "next", expectedColumn: 2 },
            { position: 2, config: "next", expectedColumn: 3 },
            { position: 3, config: "next", expectedColumn: 3 },
            { position: 1, config: "current", expectedColumn: 1 },
            { position: 2, config: "current", expectedColumn: 2 },
            { position: 3, config: "current", expectedColumn: 3 },
            { position: 1, config: "end", expectedColumn: 3 },
            { position: 2, config: "end", expectedColumn: 3 },
            { position: 3, config: "end", expectedColumn: 3 },
        ];

        cases.forEach((testCase) => {
            setSplitPaneSelectionConfig(testCase.config);
            setCurrentEditorColumn(testCase.position);

            const resultColumn = contentProvider.newResultPaneViewColumn("test_uri");

            expect(resultColumn).to.equal(testCase.expectedColumn);
        });
    });

    test("row-window markers report actual rows and close failed requests", async () => {
        const marker = sandbox.stub(Perf, "marker");
        const runner = sandbox.createStubInstance(QueryRunner);
        const subset = { rowCount: 2, rows: [[{ displayValue: "42" }], [{ displayValue: "43" }]] };
        runner.getRows.resolves({ resultSubset: subset } as QueryExecuteSubsetResult);
        contentProvider.setResultsMap = new Map([[testUri, new QueryRunnerState(runner)]]);
        expect(await contentProvider.rowRequestHandler(testUri, 0, 1, 41, 2)).to.equal(subset);
        expect(marker).to.have.been.calledWithMatch("mssql.resultsGrid.windowFetch.end", "end", {
            batchId: 0,
            resultId: 1,
            rowStart: 41,
            rowsReturned: 2,
            failed: false,
        });
        const failure = new Error("fixture failure");
        runner.getRows.rejects(failure);
        let caught: unknown;
        try {
            await contentProvider.rowRequestHandler(testUri, 0, 1, 41, 2);
        } catch (error) {
            caught = error;
        }
        expect(caught).to.equal(failure);
        expect(marker).to.have.been.calledWithMatch("mssql.resultsGrid.windowFetch.end", "end", {
            rowsReturned: 0,
            failed: true,
        });
    });

    test("RunQuery properly sets up two queries to be run", async () => {
        // Run function with properties declared below
        let title = "Test_Title";
        let uri = testUri;
        let querySelection: ISelectionData = {
            endColumn: 0,
            endLine: 0,
            startColumn: 0,
            startLine: 0,
        };
        await mockContentProvider.runQuery(statusViewInstance, uri, querySelection, title);

        // Run function with properties declared below
        let title2 = "Test_Title2";
        let uri2 = "Test_URI2";
        await mockContentProvider.runQuery(statusViewInstance, uri2, querySelection, title2);

        // Ensure both uris are executing
        expect(mockMap.get(uri)?.queryRunner.isExecutingQuery).to.be.true;
        expect(mockMap.get(uri2)?.queryRunner.isExecutingQuery).to.be.true;
        expect(mockMap.size).to.equal(2);
        mockMap.clear();
    });

    test("RunQuery only sets up one uri with the same name", async () => {
        let title = "Test_Title";
        let uri = testUri;
        let querySelection: ISelectionData = {
            endColumn: 0,
            endLine: 0,
            startColumn: 0,
            startLine: 0,
        };

        // Setup the function to call base and run it
        await mockContentProvider.runQuery(statusViewInstance, uri, querySelection, title);

        // Ensure all side effects occurred as intended
        expect(mockMap.get(uri)?.queryRunner.isExecutingQuery).to.be.true;
        await mockContentProvider.runQuery(statusViewInstance, uri, querySelection, title);
        expect(mockMap.get(uri)?.queryRunner.isExecutingQuery).to.be.true;
        expect(mockMap.size).to.equal(1);
        mockMap.clear();
    });

    test("updateQueryRunnerUri should rekey query runner map entries", async () => {
        const oldUri = "untitled:Untitled-99";
        const newUri = "file:///renamed.sql";
        const queryRunner = {
            updateQueryRunnerUri: sandbox.stub(),
        } as unknown as QueryRunner;
        const queryRunnerState = new QueryRunnerState(queryRunner);
        const queryResultsMap = new Map<string, QueryRunnerState>([[oldUri, queryRunnerState]]);
        contentProvider.setResultsMap = queryResultsMap;

        await contentProvider.updateQueryRunnerUri(oldUri, newUri);

        expect(queryRunner.updateQueryRunnerUri).to.have.been.calledOnceWith(oldUri, newUri);
        expect(contentProvider.getResultsMap.has(oldUri)).to.be.false;
        expect(contentProvider.getResultsMap.has(newUri)).to.be.true;
        expect(contentProvider.getResultsMap.get(newUri)).to.equal(queryRunnerState);
    });

    test("updateQueryRunnerUri releases a listed result that a query is saved over", async () => {
        const oldUri = "untitled:Untitled-98";
        const newUri = "file:///saved-over.sql";
        const queryRunner = {
            updateQueryRunnerUri: sandbox.stub(),
        } as unknown as QueryRunner;
        const staleRunner = {
            isExecutingQuery: false,
            dispose: sandbox.stub().resolves(),
        } as unknown as QueryRunner;
        contentProvider.setResultsMap = new Map<string, QueryRunnerState>([
            [oldUri, new QueryRunnerState(queryRunner)],
            [newUri, new QueryRunnerState(staleRunner)],
        ]);
        sandbox
            .stub(contentProvider.queryResultWebviewController, "isInMultiResultsList")
            .withArgs(newUri)
            .returns(true);

        await contentProvider.updateQueryRunnerUri(oldUri, newUri);

        expect(staleRunner.dispose).to.have.been.calledOnce;
        expect(contentProvider.getResultsMap.get(newUri)?.queryRunner).to.equal(queryRunner);
    });

    test("updateQueryRunnerUri detaches a cancelling listed result that a query is saved over", async () => {
        const oldUri = "untitled:Untitled-96";
        const newUri = "file:///cancelling.sql";
        const staleRunner = {
            isExecutingQuery: true,
            onComplete: new vscode.EventEmitter<QueryExecutionCompleteEvent>().event,
            dispose: sandbox.stub().resolves(),
        } as unknown as QueryRunner;
        const staleListener = { dispose: sandbox.stub() };
        const staleRunnerState = new QueryRunnerState(staleRunner);
        staleRunnerState.listeners = [staleListener];
        contentProvider.setResultsMap = new Map<string, QueryRunnerState>([
            [
                oldUri,
                new QueryRunnerState({
                    updateQueryRunnerUri: sandbox.stub(),
                } as unknown as QueryRunner),
            ],
            [newUri, staleRunnerState],
        ]);
        sandbox.stub(contentProvider, "cancelQuery").resolves();
        sandbox
            .stub(contentProvider.queryResultWebviewController, "isInMultiResultsList")
            .withArgs(newUri)
            .returns(true);

        await contentProvider.updateQueryRunnerUri(oldUri, newUri);

        // Its late notifications must not update the saved query's results.
        expect(staleListener.dispose).to.have.been.calledOnce;
    });

    test("updateQueryRunnerUri keeps a listed result when an editor without results is saved over it", async () => {
        const oldUri = "untitled:Untitled-97";
        const newUri = "file:///kept.sql";
        const listedRunner = {
            isExecutingQuery: false,
            dispose: sandbox.stub().resolves(),
        } as unknown as QueryRunner;
        contentProvider.setResultsMap = new Map<string, QueryRunnerState>([
            [newUri, new QueryRunnerState(listedRunner)],
        ]);
        sandbox
            .stub(contentProvider.queryResultWebviewController, "isInMultiResultsList")
            .withArgs(newUri)
            .returns(true);

        await contentProvider.updateQueryRunnerUri(oldUri, newUri);

        expect(listedRunner.dispose).to.not.have.been.called;
        expect(contentProvider.getResultsMap.get(newUri)?.queryRunner).to.equal(listedRunner);
    });

    suite("query completion sound", () => {
        let playStub: sinon.SinonStub;
        let queryRunner: QueryRunner;

        setup(async () => {
            const soundService = sandbox.createStubInstance(QueryCompletionSoundService);
            playStub = soundService.play.resolves();
            contentProvider = new SqlOutputContentProvider(
                context,
                statusViewInstance,
                executionPlanService as unknown as ExecutionPlanService,
                soundService as unknown as QueryCompletionSoundService,
            );
            queryRunner = await contentProvider.createQueryRunner(
                statusViewInstance,
                testUri,
                "title",
            );
        });

        function completeQuery(batchErrors: boolean[]): void {
            queryRunner.handleQueryComplete({
                ownerUri: testUri,
                batchSummaries: batchErrors.map(
                    (hasError, id) => ({ id, hasError }) as unknown as BatchSummary,
                ),
            } as QueryExecuteCompleteNotificationResult);
        }

        test("plays the error sound once when any batch has an error", () => {
            completeQuery([false, true, false]);

            expect(playStub).to.have.been.calledOnceWithExactly(true);
        });

        test("plays the completion sound once when all batches succeed", () => {
            completeQuery([false, false, false]);

            expect(playStub).to.have.been.calledOnceWithExactly(false);
        });
    });

    suite("cleanupRunner for a running query", () => {
        const uri = "file:///cancelled.sql";
        let completeEmitter: vscode.EventEmitter<QueryExecutionCompleteEvent>;
        let runner: QueryRunner;
        let listener: { dispose: sinon.SinonStub };

        setup(() => {
            completeEmitter = new vscode.EventEmitter<QueryExecutionCompleteEvent>();
            runner = {
                isExecutingQuery: true,
                onComplete: completeEmitter.event,
                dispose: sandbox.stub().resolves(),
            } as unknown as QueryRunner;
            listener = { dispose: sandbox.stub() };
            const runnerState = new QueryRunnerState(runner);
            runnerState.listeners = [listener];
            contentProvider.setResultsMap = new Map<string, QueryRunnerState>([[uri, runnerState]]);
            sandbox.stub(contentProvider, "cancelQuery").resolves();
        });

        test("releases the query on the service once it completes", async () => {
            await contentProvider.cleanupRunner(uri);

            expect(contentProvider.cancelQuery).to.have.been.calledWith(runner);
            expect(runner.dispose).to.not.have.been.called;

            completeEmitter.fire({} as QueryExecutionCompleteEvent);

            expect(runner.dispose).to.have.been.calledOnce;
            expect(listener.dispose).to.have.been.calledOnce;
        });

        test("leaves the service query to a new run of the same editor", async () => {
            await contentProvider.cleanupRunner(uri);
            contentProvider.getResultsMap.set(
                uri,
                new QueryRunnerState({} as unknown as QueryRunner),
            );

            completeEmitter.fire({} as QueryExecutionCompleteEvent);

            expect(runner.dispose).to.not.have.been.called;
            expect(listener.dispose).to.have.been.calledOnce;
        });
    });

    test("updateQueryRunnerUri should not throw when query result state does not exist", async () => {
        const oldUri = "untitled:Untitled-1";
        const newUri = "file:///test.sql";
        const sendNotificationStub = sandbox
            .stub(contentProvider.queryResultWebviewController, "sendNotification")
            .resolves();

        await contentProvider.updateQueryRunnerUri(oldUri, newUri);

        expect(sendNotificationStub).to.not.have.been.called;
    });

    test("updateQueryRunnerUri should transfer state when query result state exists", async () => {
        const oldUri = "untitled:Untitled-2";
        const newUri = "file:///transferred.sql";
        const mockState = { uri: oldUri, messages: [] };

        // Add state for the old URI
        contentProvider.queryResultWebviewController.addQueryResultState(oldUri, mockState as any);

        await contentProvider.updateQueryRunnerUri(oldUri, newUri);

        // The old URI state should be deleted
        expect(contentProvider.queryResultWebviewController.hasQueryResultState(oldUri)).to.be
            .false;
        // The new URI state should exist with updated uri
        expect(contentProvider.queryResultWebviewController.hasQueryResultState(newUri)).to.be.true;
        expect(
            contentProvider.queryResultWebviewController.getQueryResultState(newUri).uri,
        ).to.equal(newUri);
    });

    test("updateQueryRunnerUri should migrate panel mapping to new URI", async () => {
        const oldUri = "file:///old-panel.sql";
        const newUri = "file:///new-panel.sql";
        const panelController = {
            updateUri: sandbox.stub(),
        };

        contentProvider.queryResultWebviewController["_queryResultWebviewPanelControllerMap"].set(
            oldUri,
            panelController as any,
        );

        await contentProvider.updateQueryRunnerUri(oldUri, newUri);

        expect(contentProvider.queryResultWebviewController.hasPanel(oldUri)).to.be.false;
        expect(contentProvider.queryResultWebviewController.hasPanel(newUri)).to.be.true;
        expect(panelController.updateUri).to.have.been.calledOnceWith(newUri);
    });

    test("updateQueryRunnerUri should migrate throttled timers to new URI", async () => {
        const oldUri = "file:///old-timer.sql";
        const newUri = "file:///new-timer.sql";

        const oldThrottledUpdate = Object.assign(() => {}, {
            cancel: sandbox.stub(),
        });
        contentProvider["_stateUpdateThrottles"].set(oldUri, oldThrottledUpdate as any);

        await contentProvider.updateQueryRunnerUri(oldUri, newUri);

        expect(oldThrottledUpdate.cancel).to.have.been.calledOnce;
        expect(contentProvider["_stateUpdateThrottles"].has(oldUri)).to.be.false;
        expect(contentProvider["_stateUpdateThrottles"].has(newUri)).to.be.true;

        contentProvider["_stateUpdateThrottles"].get(newUri)?.cancel();
        contentProvider["_stateUpdateThrottles"].delete(newUri);
    });

    test("onDidCloseTextDocument properly mark the uri for deletion", async () => {
        let title = "Test_Title";
        let uri = testUri;
        let querySelection: ISelectionData = {
            endColumn: 0,
            endLine: 0,
            startColumn: 0,
            startLine: 0,
        };

        // Setup the function to call base and run it
        await mockContentProvider.runQuery(statusViewInstance, uri, querySelection, title);

        // Ensure all side effects occured as intended
        expect(mockMap.has(uri)).to.be.true;

        let doc = <vscode.TextDocument>{
            uri: {
                toString(_skipEncoding?: boolean): string {
                    return uri;
                },
            },
            languageId: "sql",
        };
        await mockContentProvider.onDidCloseTextDocument(doc);

        // This URI should now be flagged for deletion later on
        expect(mockMap.get(uri)?.flaggedForDeletion).to.be.true;
        mockMap.clear();
    });

    test("isRunningQuery should return the correct state for the query", async () => {
        let title = "Test_Title";
        let uri = testUri;
        let notRunUri = "Test_URI_New";
        let querySelection: ISelectionData = {
            endColumn: 0,
            endLine: 0,
            startColumn: 0,
            startLine: 0,
        };

        // Setup the function to call base and run it
        await mockContentProvider.runQuery(statusViewInstance, uri, querySelection, title);

        // Ensure all side effects occured as intended
        expect(mockMap.has(testUri)).to.be.true;

        await mockContentProvider.runQuery(statusViewInstance, uri, querySelection, title);

        // Check that the first one was replaced by the new one and that there is only one in the map
        expect(mockContentProvider.isRunningQuery(uri)).to.be.true;
        expect(mockContentProvider.isRunningQuery(notRunUri)).to.be.false;
        expect(mockMap.size).to.equal(1);
        mockMap.clear();
    });

    test("cancelQuery should cancel the execution of a query by result pane URI", async () => {
        let title = "Test_Title";
        let uri = testUri;
        let resultUri = testUri;
        let querySelection: ISelectionData = {
            endColumn: 0,
            endLine: 0,
            startColumn: 0,
            startLine: 0,
        };

        // Setup the function to call base and run it
        await mockContentProvider.runQuery(statusViewInstance, uri, querySelection, title);
        await mockContentProvider.cancelQuery(resultUri);

        // Ensure all side effects occured as intended
        expect(mockMap.has(resultUri)).to.be.true;

        await mockContentProvider.runQuery(statusViewInstance, uri, querySelection, title);

        // Check that the first one was ran
        expect(mockContentProvider.isRunningQuery(resultUri)).to.be.true;
        expect(mockMap.size).to.equal(1);
    });

    test("cancelQuery should cancel the execution of a query by SQL pane URI", async () => {
        let title = "Test_Title";
        let uri = testUri;
        let querySelection: ISelectionData = {
            endColumn: 0,
            endLine: 0,
            startColumn: 0,
            startLine: 0,
        };

        // Setup the function to call base and run it
        await mockContentProvider.runQuery(statusViewInstance, uri, querySelection, title);
        await mockContentProvider.cancelQuery(uri);

        // Ensure all side effects occured as intended
        expect(mockMap.has(testUri)).to.be.true;

        await mockContentProvider.runQuery(statusViewInstance, uri, querySelection, title);

        // Check that the first one was ran
        expect(mockContentProvider.isRunningQuery(uri)).to.be.true;
        expect(mockMap.size).to.equal(1);
    });

    test("getQueryRunner should return the appropriate query runner", async () => {
        let title = "Test_Title";
        let uri = testUri;
        let querySelection: ISelectionData = {
            endColumn: 0,
            endLine: 0,
            startColumn: 0,
            startLine: 0,
        };

        // Setup the function to call base and run it
        await mockContentProvider.runQuery(statusViewInstance, uri, querySelection, title);
        let testedRunner = mockContentProvider.getQueryRunner(uri);

        // Ensure that the runner returned is the one inteneded
        expect(mockMap.get(testUri)?.queryRunner).to.equal(testedRunner);
    });

    test("cancelQuery with no query running should show information message about it", async () => {
        messageBoxes.showInformationMessage.resolves("error");
        await contentProvider.cancelQuery("test_input");
        expect(messageBoxes.showInformationMessage).to.have.been.calledOnce;
    });

    test("getQueryRunner should return undefined for new URI", () => {
        let queryRunner = contentProvider.getQueryRunner("test_uri");
        expect(queryRunner).to.be.undefined;
    });

    test("setSqlCmdMode should do nothing if no queryRunner exists", () => {
        expect(() =>
            contentProvider.setSqlCmdMode("test_uri", Constants.SqlCmdMode.On),
        ).to.not.throw();
        expect(contentProvider.getQueryRunner("test_uri")).to.be.undefined;
    });

    const sqlCmdModeRunnerFlags: [Constants.SqlCmdMode, boolean, boolean][] = [
        [Constants.SqlCmdMode.Off, false, false],
        [Constants.SqlCmdMode.On, true, false],
        [Constants.SqlCmdMode.Auto, false, true],
    ];

    for (const [sqlCmdMode, isSqlCmd, autoDetectSqlCmd] of sqlCmdModeRunnerFlags) {
        test(`setSqlCmdMode ${sqlCmdMode} should update the existing queryRunner`, () => {
            const queryRunner = {
                isSqlCmd: !isSqlCmd,
                autoDetectSqlCmd: !autoDetectSqlCmd,
            } as QueryRunner;
            contentProvider.setResultsMap = new Map([
                ["test_uri", { queryRunner } as QueryRunnerState],
            ]);

            contentProvider.setSqlCmdMode("test_uri", sqlCmdMode);

            expect(queryRunner.isSqlCmd).to.equal(isSqlCmd);
            expect(queryRunner.autoDetectSqlCmd).to.equal(autoDetectSqlCmd);
        });

        test(`createQueryRunner should initialize SQLCMD mode ${sqlCmdMode} from the status view`, async () => {
            statusView.getSqlCmdMode.withArgs(testUri).returns(sqlCmdMode);

            const queryRunner = await contentProvider.createQueryRunner(
                statusViewInstance,
                testUri,
                testUri,
            );

            expect(queryRunner?.isSqlCmd).to.equal(isSqlCmd);
            expect(queryRunner?.autoDetectSqlCmd).to.equal(autoDetectSqlCmd);
        });
    }

    test("Test queryResultsMap getters and setters", () => {
        let queryResultsMap = contentProvider.getResultsMap;
        // Query Results Map should be empty
        expect(queryResultsMap.size).to.equal(0);
        let newQueryResultsMap = new Map();
        newQueryResultsMap.set("test_uri", { queryRunner: {} });
        contentProvider.setResultsMap = newQueryResultsMap;
        expect(contentProvider.getQueryRunner("test_uri")).to.not.be.undefined;
    });

    test("showErrorRequestHandler should show error message", () => {
        contentProvider.showErrorRequestHandler("test_error");
        expect(messageBoxes.showErrorMessage).to.have.been.calledOnceWithExactly("test_error");
    });

    test("showWarningRequestHandler should show warning message", () => {
        contentProvider.showWarningRequestHandler("test_warning");
        expect(messageBoxes.showWarningMessage).to.have.been.calledOnceWithExactly("test_warning");
    });

    test("A query runner should only exist if a query is run", async () => {
        const configResult: { [key: string]: unknown } = {};
        configResult[Constants.configPersistQueryResultTabs] = false;
        getConfigurationStub.returns(stubs.createWorkspaceConfiguration(configResult));

        contentProvider.queryResultWebviewController.createPanelController = sandbox
            .stub()
            .resolves();

        sandbox.stub(QueryRunner.prototype, "runQuery").resolves();

        let testQueryRunner = contentProvider.getQueryRunner("test_uri");
        expect(testQueryRunner).to.be.undefined;
        await contentProvider.runQuery(statusViewInstance, "test_uri", undefined, "test_title");
        testQueryRunner = contentProvider.getQueryRunner("test_uri");
        expect(testQueryRunner).to.not.be.undefined;
    });

    test("runQueryString dispatches SQL through the editor's result pipeline", async () => {
        const uri = "test_uri";
        const query = "select * from [dbo].[Orders]";
        const runQueryString = sandbox.stub().resolves();
        const mockQueryRunner = {
            uri,
            runQueryString,
            onComplete: new vscode.EventEmitter<void>().event,
        } as unknown as QueryRunner;
        sandbox
            .stub(contentProvider as any, "initializeRunnerAndWebviewState")
            .resolves(mockQueryRunner);

        await contentProvider.runQueryString(statusViewInstance, uri, query, "Quick Query");

        expect(runQueryString).to.have.been.calledWith(query, undefined);
    });

    test("Quick Query batch messages do not link to unrelated editor text", async () => {
        const uri = "test_uri";
        sandbox.stub(QueryRunner.prototype, "runQueryString").callsFake(async function () {
            this.setupQueryExecution(undefined);
            (this as unknown as { _executionSource: string })._executionSource = "quickQuery";
            (this as unknown as { _startEmitter: vscode.EventEmitter<string> })._startEmitter.fire(
                this.uri,
            );
        });

        await contentProvider.runQueryString(statusViewInstance, uri, "select 1", "Quick Query");
        const runner = contentProvider.getQueryRunner(uri);
        runner.handleBatchStart({
            ownerUri: uri,
            batchSummary: {
                hasError: false,
                id: 0,
                selection: {
                    startLine: 0,
                    startColumn: 0,
                    endLine: 0,
                    endColumn: 8,
                },
                resultSetSummaries: [],
                executionElapsed: undefined,
                executionEnd: undefined,
                executionStart: new Date().toISOString(),
            },
        });

        const state = contentProvider.queryResultWebviewController.getQueryResultState(uri);
        const batchMessage = state.messages.find(
            (message) => message.message === LocConstants.runQueryBatchStartMessage,
        );
        expect(batchMessage).not.to.be.undefined;
        expect(batchMessage.link).to.be.undefined;
    });

    test("Batch start messages are hidden when batch messages are disabled", async () => {
        const uri = "test_uri";
        getConfigurationStub.returns(
            stubs.createWorkspaceConfiguration({
                [Constants.configResultsShowBatchMessages]: false,
            }),
        );
        sandbox.stub(QueryRunner.prototype, "runQuery").resolves();

        await contentProvider.runQuery(statusViewInstance, uri, undefined, "test_title");
        const runner = contentProvider.getQueryRunner(uri);
        runner.handleBatchStart({
            ownerUri: uri,
            batchSummary: {
                hasError: false,
                id: 0,
                selection: {
                    startLine: 0,
                    startColumn: 0,
                    endLine: 0,
                    endColumn: 8,
                },
                resultSetSummaries: [],
                executionElapsed: undefined,
                executionEnd: undefined,
                executionStart: new Date().toISOString(),
            },
        });

        const state = contentProvider.queryResultWebviewController.getQueryResultState(uri);
        expect(state.messages).to.be.empty;
    });

    test("Hidden batch messages still update rows affected", async () => {
        const uri = "test_uri";
        getConfigurationStub.returns(
            stubs.createWorkspaceConfiguration({
                [Constants.configResultsShowBatchMessages]: false,
            }),
        );
        sandbox.stub(QueryRunner.prototype, "runQuery").resolves();

        await contentProvider.runQuery(statusViewInstance, uri, undefined, "test_title");
        const runner = contentProvider.getQueryRunner(uri);
        runner.handleMessage({
            ownerUri: uri,
            message: {
                message: "(7 rows affected)",
                isError: false,
                time: new Date().toISOString(),
                batchId: -1,
            },
        });

        const state = contentProvider.queryResultWebviewController.getQueryResultState(uri);
        expect(state.messages).to.be.empty;
        expect(state.rowsAffected).to.equal(7);
    });

    test("Print messages remain visible when batch messages are disabled", async () => {
        const uri = "test_uri";
        const printMessage = "hello";
        getConfigurationStub.returns(
            stubs.createWorkspaceConfiguration({
                [Constants.configResultsShowBatchMessages]: false,
            }),
        );
        sandbox.stub(QueryRunner.prototype, "runQuery").resolves();

        await contentProvider.runQuery(statusViewInstance, uri, undefined, "test_title");
        const runner = contentProvider.getQueryRunner(uri);
        runner.handleMessage({
            ownerUri: uri,
            message: {
                message: printMessage,
                isError: false,
                time: new Date().toISOString(),
                batchId: 0,
            },
        });

        const state = contentProvider.queryResultWebviewController.getQueryResultState(uri);
        expect(state.messages).to.have.length(1);
        expect(state.messages[0]).to.deep.include({
            message: printMessage,
            isError: false,
            batchId: undefined,
        });
    });

    test("Completion messages are hidden while execution state still updates", async () => {
        const uri = "test_uri";
        getConfigurationStub.returns(
            stubs.createWorkspaceConfiguration({
                [Constants.configResultsShowBatchMessages]: false,
            }),
        );
        sandbox.stub(QueryRunner.prototype, "runQuery").resolves();

        await contentProvider.runQuery(statusViewInstance, uri, undefined, "test_title");
        const runner = contentProvider.getQueryRunner(uri);
        runner.handleBatchComplete({
            ownerUri: uri,
            batchSummary: {
                hasError: false,
                id: 0,
                selection: undefined,
                resultSetSummaries: [],
                executionElapsed: "00:00:03",
                executionEnd: new Date().toISOString(),
                executionStart: new Date().toISOString(),
            },
        });
        runner.handleQueryComplete({
            ownerUri: uri,
            batchSummaries: [],
        });

        const state = contentProvider.queryResultWebviewController.getQueryResultState(uri);
        expect(state.messages).to.be.empty;
        expect(state.isExecuting).to.equal(false);
        expect(state.executionElapsedMilliseconds).to.equal(3000);
    });

    test("Error messages remain visible when batch messages are disabled", async () => {
        const uri = "test_uri";
        const errorMessage = "Incorrect syntax near 'FROM'.";
        const errorTime = new Date().toISOString();
        getConfigurationStub.returns(
            stubs.createWorkspaceConfiguration({
                [Constants.configResultsShowBatchMessages]: false,
            }),
        );
        sandbox.stub(QueryRunner.prototype, "runQuery").resolves();

        await contentProvider.runQuery(statusViewInstance, uri, undefined, "test_title");
        const runner = contentProvider.getQueryRunner(uri);
        runner.handleMessage({
            ownerUri: uri,
            message: {
                message: errorMessage,
                isError: true,
                time: errorTime,
                batchId: -1,
            },
        });

        const state = contentProvider.queryResultWebviewController.getQueryResultState(uri);
        expect(state.messages).to.have.length(1);
        expect(state.messages[0]).to.deep.include({
            message: errorMessage,
            isError: true,
            time: new Date(errorTime).toLocaleTimeString(),
            batchId: undefined,
            rowsAffected: undefined,
        });
    });

    test("Error messages use the absolute selection supplied by SQL Tools Service", async () => {
        const uri = "test_uri";
        const errorMessage = "Msg 102, Level 15, State 1, Line 30\nIncorrect syntax near 'FROM'.";
        const errorSelection: ISelectionData = {
            startLine: 29,
            startColumn: 0,
            endLine: 29,
            endColumn: 0,
        };
        sandbox.stub(QueryRunner.prototype, "runQuery").resolves();

        await contentProvider.runQuery(statusViewInstance, uri, undefined, "test_title");
        const runner = contentProvider.getQueryRunner(uri);
        runner.handleMessage({
            ownerUri: uri,
            message: {
                message: errorMessage,
                isError: true,
                time: new Date().toISOString(),
                batchId: 0,
                errorSelection,
            },
        });

        const state = contentProvider.queryResultWebviewController.getQueryResultState(uri);
        expect(state.messages).to.have.length(1);
        expect(state.messages[0].selection).to.deep.equal(errorSelection);
        expect(state.messages[0].link).to.deep.equal({
            text: "Line 30",
            uri,
        });
        expect(state.messages[0]).not.to.have.property("errorSelection");
    });

    test("runCurrentStatement calls runStatement with correct options when actual plan is enabled", async () => {
        const uri = "test_uri";
        const title = "test_title";
        const selection: ISelectionData = {
            startLine: 1,
            startColumn: 1,
            endLine: 1,
            endColumn: 1,
        };

        const mockQueryRunner = {
            runStatement: sandbox.stub().resolves(),
            onComplete: new vscode.EventEmitter<void>().event,
        };

        sandbox
            .stub(contentProvider as any, "initializeRunnerAndWebviewState")
            .resolves(mockQueryRunner);
        contentProvider["_actualPlanStatuses"] = [uri];

        await contentProvider.runCurrentStatement(statusViewInstance, uri, selection, title);

        expect(mockQueryRunner.runStatement).to.have.been.calledWith(
            selection.startLine,
            selection.startColumn,
            { includeActualExecutionPlanXml: true },
        );
    });

    test("runCurrentStatement calls runStatement with correct options when actual plan is disabled", async () => {
        const uri = "test_uri";
        const title = "test_title";
        const selection: ISelectionData = {
            startLine: 1,
            startColumn: 1,
            endLine: 1,
            endColumn: 1,
        };

        const mockQueryRunner = {
            runStatement: sandbox.stub().resolves(),
            onComplete: new vscode.EventEmitter<void>().event,
        };

        sandbox
            .stub(contentProvider as any, "initializeRunnerAndWebviewState")
            .resolves(mockQueryRunner);
        contentProvider["_actualPlanStatuses"] = [];

        await contentProvider.runCurrentStatement(statusViewInstance, uri, selection, title);

        expect(mockQueryRunner.runStatement).to.have.been.calledWith(
            selection.startLine,
            selection.startColumn,
            { includeActualExecutionPlanXml: false },
        );
    });

    test("initializeRunnerAndWebviewState clears grid state", async () => {
        const uri = "test_uri";
        const title = "test_title";
        const deleteUriStateSpy = sandbox.spy(store, "deleteUriState");

        // Stub createQueryRunner to return a dummy runner
        const mockRunner = {
            uri: uri,
            runStatement: sandbox.stub().resolves(),
            runQuery: sandbox.stub().resolves(),
            isExecutingQuery: false,
            resetHasCompleted: sandbox.stub(),
            onStartFailed: sandbox.stub(),
            onStart: sandbox.stub(),
            onResultSetAvailable: sandbox.stub(),
            onResultSetUpdated: sandbox.stub(),
            onExecutionPlan: sandbox.stub(),
            onSummaryChanged: sandbox.stub(),
            onComplete: new vscode.EventEmitter<void>().event,
        } as unknown as QueryRunner;

        sandbox.stub(contentProvider, "createQueryRunner").resolves(mockRunner);

        // Stub _queryResultWebviewController methods to avoid errors
        const webviewController = contentProvider["_queryResultWebviewController"];
        sandbox.stub(webviewController, "addQueryResultState");
        sandbox.stub(webviewController, "createPanelController").resolves();

        // Call runCurrentStatement which calls initializeRunnerAndWebviewState
        await contentProvider.runCurrentStatement(
            statusViewInstance,
            uri,
            { startLine: 0, startColumn: 0, endLine: 0, endColumn: 0 },
            title,
        );

        expect(deleteUriStateSpy).to.have.been.calledWith(uri);
    });

    test("runQuery updates footer execution state on start, message, and complete", async () => {
        const uri = "test_uri";
        const title = "test_title";
        sandbox.stub(QueryRunner.prototype, "runQuery").callsFake(async function (selection) {
            this.setupQueryExecution(selection);
            (this as unknown as { _startEmitter: vscode.EventEmitter<string> })._startEmitter.fire(
                this.uri,
            );
        });

        await contentProvider.runQuery(statusViewInstance, uri, undefined, title);

        let state = contentProvider.queryResultWebviewController.getQueryResultState(uri);
        expect(state.isExecuting).to.equal(true);
        expect(state.executionStartTime).to.be.a("number");
        expect(state.executionElapsedMilliseconds).to.equal(undefined);
        expect(state.rowsAffected).to.equal(undefined);

        const runner = contentProvider.getQueryRunner(uri);
        runner.handleMessage({
            ownerUri: uri,
            message: {
                message: "(7 rows affected)",
                isError: false,
                time: "10:00:00 AM",
                rowsAffected: 7,
                batchId: -1,
            },
        });

        state = contentProvider.queryResultWebviewController.getQueryResultState(uri);
        expect(state.rowsAffected).to.equal(7);

        runner.handleBatchComplete({
            ownerUri: uri,
            batchSummary: {
                hasError: false,
                id: 0,
                selection: undefined,
                resultSetSummaries: [],
                executionElapsed: "00:00:03",
                executionEnd: new Date().toISOString(),
                executionStart: new Date().toISOString(),
            },
        });
        runner.handleQueryComplete({
            ownerUri: uri,
            batchSummaries: [],
        });

        state = contentProvider.queryResultWebviewController.getQueryResultState(uri);
        expect(state.isExecuting).to.equal(false);
        expect(state.executionStartTime).to.equal(undefined);
        expect(state.executionElapsedMilliseconds).to.equal(3000);
    });

    suite("Save As while a query runs", () => {
        const uri = "test_uri";
        let onSaveResults: sinon.SinonStub;

        function createResultSet(id: number, complete?: boolean) {
            return { batchId: 0, id, rowCount: 10, columnInfo: [], complete };
        }

        async function startQueryWithResultSets(): Promise<QueryRunner> {
            sandbox.stub(QueryRunner.prototype, "runQuery").callsFake(async function (selection) {
                this.setupQueryExecution(selection);
                (
                    this as unknown as { _startEmitter: vscode.EventEmitter<string> }
                )._startEmitter.fire(this.uri);
            });
            onSaveResults = sandbox.stub(ResultsSerializer.prototype, "onSaveResults").resolves();

            await contentProvider.runQuery(statusViewInstance, uri, undefined, "test_title");
            const runner = contentProvider.getQueryRunner(uri);
            runner.handleBatchStart({
                ownerUri: uri,
                batchSummary: {
                    hasError: false,
                    id: 0,
                    selection: { startLine: 0, startColumn: 0, endLine: 0, endColumn: 8 },
                    resultSetSummaries: [],
                    executionElapsed: undefined,
                    executionEnd: undefined,
                    executionStart: new Date().toISOString(),
                },
            });
            runner.handleResultSetAvailable({
                ownerUri: uri,
                resultSetSummary: createResultSet(0, false),
            });
            return runner;
        }

        test("does not ask for a file while the result set is loading", async () => {
            await startQueryWithResultSets();

            contentProvider.saveResultsRequestHandler(uri, 0, 0, "csv", []);

            expect(messageBoxes.showWarningMessage).to.have.been.calledOnceWithExactly(
                LocConstants.msgSaveResultsWhileLoading,
            );
            expect(onSaveResults).to.not.have.been.called;
        });

        test("saves a finished result set while a later one is still loading", async () => {
            const runner = await startQueryWithResultSets();
            // The completion event alone marks the result set finished.
            await runner.handleResultSetComplete({
                ownerUri: uri,
                resultSetSummary: createResultSet(0),
            });
            runner.handleResultSetAvailable({
                ownerUri: uri,
                resultSetSummary: createResultSet(1, false),
            });

            contentProvider.saveResultsRequestHandler(uri, 0, 0, "csv", []);
            contentProvider.saveResultsRequestHandler(uri, 0, 1, "csv", []);

            expect(onSaveResults).to.have.been.calledOnceWithExactly(uri, 0, 0, "csv", []);
            expect(messageBoxes.showWarningMessage).to.have.been.calledOnceWithExactly(
                LocConstants.msgSaveResultsWhileLoading,
            );
        });

        test("keeps a finished result set saveable after its batch completes", async () => {
            const runner = await startQueryWithResultSets();
            await runner.handleResultSetComplete({
                ownerUri: uri,
                resultSetSummary: createResultSet(0),
            });
            // The batch summary replaces the stored result sets, here without the completion flag.
            runner.handleBatchComplete({
                ownerUri: uri,
                batchSummary: {
                    hasError: false,
                    id: 0,
                    selection: { startLine: 0, startColumn: 0, endLine: 0, endColumn: 8 },
                    resultSetSummaries: [createResultSet(0)],
                    executionElapsed: undefined,
                    executionEnd: new Date().toISOString(),
                    executionStart: new Date().toISOString(),
                },
            });

            contentProvider.saveResultsRequestHandler(uri, 0, 0, "csv", []);

            expect(onSaveResults).to.have.been.calledOnceWithExactly(uri, 0, 0, "csv", []);
            expect(messageBoxes.showWarningMessage).to.not.have.been.called;
        });

        test("saves any result set once the query has finished", async () => {
            const runner = await startQueryWithResultSets();
            runner.handleQueryComplete({ ownerUri: uri, batchSummaries: [] });

            contentProvider.saveResultsRequestHandler(uri, 0, 0, "csv", []);

            expect(onSaveResults).to.have.been.calledOnceWithExactly(uri, 0, 0, "csv", []);
            expect(messageBoxes.showWarningMessage).to.not.have.been.called;
        });
    });

    suite("Live query statistics", () => {
        const uri = "test_uri";
        let runQuery: sinon.SinonStub;
        let startMonitor: sinon.SinonStub;
        let previewEnabled: boolean;

        setup(() => {
            previewEnabled = true;
            sandbox.stub(previewService, "isFeatureEnabled").callsFake((feature) => {
                return feature === PreviewFeature.LiveQueryStatistics && previewEnabled;
            });
            sandbox.stub(Utils, "getActiveTextEditorUri").returns(uri);
            startMonitor = sandbox.stub(LiveQueryStatisticsMonitor.prototype, "start");
            runQuery = sandbox
                .stub(QueryRunner.prototype, "runQuery")
                .callsFake(async function (selection) {
                    this.setupQueryExecution(selection);
                    (
                        this as unknown as { _startEmitter: vscode.EventEmitter<string> }
                    )._startEmitter.fire(this.uri);
                });
        });

        async function startLiveRun(): Promise<QueryRunner> {
            contentProvider.onToggleLiveQueryStatistics(true);
            await contentProvider.runQuery(statusViewInstance, uri, undefined, "test_title");
            const runner = contentProvider.getQueryRunner(uri);
            runner.handleBatchStart({
                ownerUri: uri,
                serverConnectionId: "57",
                batchSummary: {
                    hasError: false,
                    id: 0,
                    selection: undefined,
                    resultSetSummaries: [],
                    executionElapsed: undefined,
                    executionEnd: undefined,
                    executionStart: new Date().toISOString(),
                },
            });
            return runner;
        }

        function getMonitor(): {
            _ownerUri: string;
            _sessionId: number;
            _callbacks: LiveQueryStatisticsCallbacks;
            dispose(): void;
            closed: Promise<void>;
        } {
            return startMonitor.lastCall.thisValue;
        }

        function startBatch(runner: QueryRunner, id: number, sessionId: string): void {
            runner.handleBatchStart({
                ownerUri: runner.uri,
                serverConnectionId: sessionId,
                batchSummary: {
                    id,
                    hasError: false,
                    selection: undefined,
                    resultSetSummaries: [],
                    executionElapsed: undefined,
                    executionEnd: undefined,
                    executionStart: new Date().toISOString(),
                },
            });
        }

        test("restarts for a changed batch SPID and ignores stale monitor callbacks", async () => {
            const dispose = sandbox.stub(LiveQueryStatisticsMonitor.prototype, "dispose");
            const runner = await startLiveRun();
            const original = getMonitor();
            const liveGraph = {
                query: "select 1",
                root: { cost: 1, subTreeCost: 1 },
            } as ExecutionPlanGraph;
            original._callbacks.onPlans([liveGraph]);
            startBatch(runner, 1, "57");
            expect(getMonitor()).to.equal(original);
            startBatch(runner, 2, "58");
            const replacement = getMonitor();
            expect(replacement).not.to.equal(original);
            expect(replacement._sessionId).to.equal(58);
            expect(dispose).to.have.been.calledOn(original);
            replacement._callbacks.onPlans([{ ...liveGraph, query: "select 2" }]);
            original._callbacks.onPlans([{ ...liveGraph, query: "stale" }]);
            original._callbacks.onError("stale error");
            const state = contentProvider.queryResultWebviewController.getQueryResultState(uri);
            expect(state.executionPlanState.executionPlanGraphs).to.deep.equal([
                { ...liveGraph, query: "select 2", isLive: true, liveRefreshId: 2 },
            ]);
            expect(state.messages.some((item) => item.message.includes("stale error"))).to.be.false;
            runner.handleQueryComplete({ ownerUri: uri, batchSummaries: [] });
            expect(dispose).to.have.been.calledOn(replacement);
        });

        test("migrates live monitoring and enabled state when an executing editor is saved", async () => {
            const dispose = sandbox.stub(LiveQueryStatisticsMonitor.prototype, "dispose");
            const executeCommand = sandbox.stub(vscode.commands, "executeCommand").resolves();
            const runner = await startLiveRun();
            const original = getMonitor();
            const closing = new Deferred<void>();
            sandbox.stub(original, "closed").get(() => closing.promise);
            const liveGraph = {
                query: "select 1",
                root: { cost: 1, subTreeCost: 1 },
            } as ExecutionPlanGraph;
            original._callbacks.onPlans([liveGraph]);
            const renamed = "saved_query_uri";
            await contentProvider.updateQueryRunnerUri(uri, renamed);
            const replacement = getMonitor();
            expect(replacement._ownerUri).to.equal(renamed);
            expect(startMonitor).to.have.been.calledWith(closing.promise);
            expect(contentProvider.isLiveQueryStatisticsEnabled(uri)).to.be.false;
            expect(contentProvider.isLiveQueryStatisticsEnabled(renamed)).to.be.true;
            expect(executeCommand).to.have.been.calledWith(
                "setContext",
                "mssql.executionPlan.urisWithLiveQueryStatisticsEnabled",
                sinon.match(
                    (value: unknown) =>
                        Array.isArray(value) &&
                        value.length === 1 &&
                        value[0] instanceof vscode.Uri &&
                        value[0].toString() === vscode.Uri.parse(renamed).toString(),
                    `Uri value ${renamed}`,
                ),
            );
            original._callbacks.onError("stale error");
            replacement._callbacks.onPlans([liveGraph]);
            const state = contentProvider.queryResultWebviewController.getQueryResultState(renamed);
            expect(state.executionPlanState.executionPlanGraphs[0]).to.include({
                isLive: true,
                liveRefreshId: 2,
            });
            runner.handleQueryComplete({ ownerUri: renamed, batchSummaries: [] });
            expect(dispose).to.have.been.calledOn(replacement);
            expect(state.executionPlanState.executionPlanGraphs).to.deep.equal([]);
            closing.resolve();
        });

        test("migrates a pending live run before the first batch starts", async () => {
            sandbox.stub(LiveQueryStatisticsMonitor.prototype, "dispose");
            contentProvider.onToggleLiveQueryStatistics(true);
            await contentProvider.runQuery(statusViewInstance, uri, undefined, "test_title");
            const runner = contentProvider.getQueryRunner(uri);
            const renamed = "saved_query_uri";
            await contentProvider.updateQueryRunnerUri(uri, renamed);
            startBatch(runner, 0, "57");
            expect(getMonitor()._ownerUri).to.equal(renamed);
            runner.handleQueryComplete({ ownerUri: renamed, batchSummaries: [] });
        });

        test("keeps the last live plan on cancellation when STS reports no SQL error", async () => {
            sandbox.stub(LiveQueryStatisticsMonitor.prototype, "dispose");
            const client = sandbox.createStubInstance(SqlToolsServiceClient);
            client.sendRequest.resolves({});
            sandbox.stub(SqlToolsServiceClient, "instance").get(() => client);
            const runner = await startLiveRun();
            const liveGraph = {
                query: "select 1",
                root: { cost: 1, subTreeCost: 1 },
                liveQueryStatistics: { estimatedProgress: 75, elapsedTimeInMs: 1000 },
            } as ExecutionPlanGraph;
            getMonitor()._callbacks.onPlans([liveGraph]);
            await contentProvider.cancelQuery(uri);
            runner.handleQueryComplete({ ownerUri: uri, batchSummaries: [] });
            const state = contentProvider.queryResultWebviewController.getQueryResultState(uri);
            expect(runner.isCanceled).to.be.true;
            expect(state.executionPlanState.executionPlanGraphs).to.deep.equal([
                { ...liveGraph, isLive: false, liveRefreshId: 1 },
            ]);
        });

        test("does not enable live statistics or start monitoring when the preview is disabled", async () => {
            previewEnabled = false;
            await startLiveRun();

            expect(contentProvider.isLiveQueryStatisticsEnabled(uri)).to.be.false;
            expect(runQuery.firstCall.args[1]).to.deep.include({
                includeActualExecutionPlanXml: false,
            });
            expect(startMonitor).not.to.have.been.called;
        });

        test("stops monitoring and keeps the last plan when the preview is disabled in settings", async () => {
            const dispose = sandbox.stub(LiveQueryStatisticsMonitor.prototype, "dispose");
            await startLiveRun();
            const liveGraph = {
                query: "select 1",
                root: { cost: 1, subTreeCost: 1 },
            } as ExecutionPlanGraph;
            getMonitor()._callbacks.onPlans([liveGraph]);
            const executeCommand = sandbox.stub(vscode.commands, "executeCommand").resolves();

            previewEnabled = false;
            const event = {
                affectsConfiguration: (key: string) =>
                    key === getPreviewConfigKey(PreviewFeature.LiveQueryStatistics),
            } as vscode.ConfigurationChangeEvent;
            for (const call of workspaceEvents.onDidChangeConfiguration.getCalls()) {
                call.args[0](event);
            }

            expect(executeCommand).to.have.been.calledWith(
                "setContext",
                "mssql.preview.liveQueryStatisticsEnabled",
                false,
            );
            expect(contentProvider.isLiveQueryStatisticsEnabled(uri)).to.be.false;
            expect(dispose).to.have.been.called;
            const state = contentProvider.queryResultWebviewController.getQueryResultState(uri);
            expect(state.executionPlanState.executionPlanGraphs).to.deep.equal([
                { ...liveGraph, isLive: false, liveRefreshId: 1 },
            ]);
        });

        test("captures the actual plan and shows the live plan while the query runs", async () => {
            const runner = await startLiveRun();

            expect(runQuery.firstCall.args[1]).to.deep.include({
                includeActualExecutionPlanXml: true,
            });
            expect(getMonitor()._sessionId).to.equal(57);

            const liveGraph = {
                query: "select 1",
                root: { cost: 1, subTreeCost: 1 },
            } as ExecutionPlanGraph;
            getMonitor()._callbacks.onPlans([liveGraph]);

            let state = contentProvider.queryResultWebviewController.getQueryResultState(uri);
            expect(state.executionPlanState.executionPlanGraphs).to.deep.equal([
                { ...liveGraph, isLive: true, liveRefreshId: 1 },
            ]);
            expect(state.tabStates.resultPaneTab).to.equal(QueryResultPaneTabs.ExecutionPlan);

            runner.handleQueryComplete({ ownerUri: uri, batchSummaries: [] });

            state = contentProvider.queryResultWebviewController.getQueryResultState(uri);
            expect(state.executionPlanState.executionPlanGraphs).to.deep.equal([]);
        });

        for (const planArrivesAfterCompletion of [false, true]) {
            test(`keeps final operator stats when the actual plan arrives ${planArrivesAfterCompletion ? "after" : "before"} completion`, async () => {
                const runner = await startLiveRun();
                const liveGraph = {
                    query: "select 1",
                    root: { cost: 1, subTreeCost: 1 },
                    liveQueryStatistics: { estimatedProgress: 75, elapsedTimeInMs: 1000 },
                } as ExecutionPlanGraph;
                getMonitor()._callbacks.onPlans([liveGraph]);
                const finalGraph = {
                    query: "select 1",
                    root: {
                        cost: 1,
                        subTreeCost: 1,
                        children: [
                            {
                                liveQueryStatistics: {
                                    actualRows: "80",
                                    estimatedRows: 100,
                                    elapsedTimeInMs: 2000,
                                },
                            },
                        ],
                    },
                    liveQueryStatistics: { elapsedTimeInMs: 2100 },
                } as ExecutionPlanGraph;
                executionPlanService.getExecutionPlan.resolves({
                    graphs: [finalGraph],
                    success: true,
                    errorMessage: undefined,
                });
                const rows = new Deferred<QueryExecuteSubsetResult>();
                sandbox.stub(runner, "getRows").returns(rows.promise);
                const planCompletion = runner.handleResultSetComplete({
                    ownerUri: uri,
                    resultSetSummary: {
                        batchId: 0,
                        id: 0,
                        rowCount: 1,
                        columnInfo: [{ columnName: Constants.showPlanXmlColumnName } as IDbColumn],
                    },
                });
                if (planArrivesAfterCompletion) {
                    runner.handleQueryComplete({ ownerUri: uri, batchSummaries: [] });
                    // Final display reflects this run even if preview settings change afterward.
                    previewEnabled = false;
                }
                rows.resolve({
                    resultSubset: {
                        rowCount: 1,
                        rows: [[{ displayValue: "<ShowPlanXML />", isNull: false }]],
                    },
                } as QueryExecuteSubsetResult);
                await planCompletion;
                await executionPlanService.getExecutionPlan.lastCall.returnValue;
                if (!planArrivesAfterCompletion) {
                    runner.handleQueryComplete({ ownerUri: uri, batchSummaries: [] });
                }
                const state = contentProvider.queryResultWebviewController.getQueryResultState(uri);
                expect(state.executionPlanState.executionPlanGraphs).to.deep.equal([
                    {
                        ...finalGraph,
                        liveQueryStatistics: { estimatedProgress: 100, elapsedTimeInMs: 2100 },
                    },
                ]);
                expect(finalGraph.liveQueryStatistics?.estimatedProgress).to.be.undefined;
            });
        }

        test("shows the executed batch script when a lightweight plan omits the statement text", async () => {
            const runner = await startLiveRun();
            sandbox.stub(runner, "currentBatchQuery").get(() => "select 1;");
            const liveGraph = {
                query: "",
                root: { cost: 1, subTreeCost: 1 },
            } as ExecutionPlanGraph;
            getMonitor()._callbacks.onPlans([liveGraph]);
            const state = contentProvider.queryResultWebviewController.getQueryResultState(uri);
            expect(state.executionPlanState.executionPlanGraphs[0].query).to.equal("select 1;");
        });

        test("keeps the live plan tab when results arrive and shows results on completion", async () => {
            const runner = await startLiveRun();
            getMonitor()._callbacks.onPlans([
                {
                    query: "select 1",
                    root: { cost: 1, subTreeCost: 1 },
                } as ExecutionPlanGraph,
            ]);

            runner.handleResultSetAvailable({
                ownerUri: uri,
                resultSetSummary: {
                    batchId: 0,
                    id: 0,
                    rowCount: 1,
                    columnInfo: [{ columnName: "value" } as IDbColumn],
                },
            });

            let state = contentProvider.queryResultWebviewController.getQueryResultState(uri);
            expect(state.tabStates.resultPaneTab).to.equal(QueryResultPaneTabs.ExecutionPlan);

            runner.handleQueryComplete({ ownerUri: uri, batchSummaries: [] });

            state = contentProvider.queryResultWebviewController.getQueryResultState(uri);
            expect(state.tabStates.resultPaneTab).to.equal(QueryResultPaneTabs.Results);
        });

        test("keeps the last live plan when the query fails", async () => {
            const runner = await startLiveRun();
            const liveGraph = {
                query: "select 1",
                root: { cost: 1, subTreeCost: 1 },
                liveQueryStatistics: { estimatedProgress: 75, elapsedTimeInMs: 1000 },
            } as ExecutionPlanGraph;
            getMonitor()._callbacks.onPlans([liveGraph]);

            runner.handleQueryComplete({
                ownerUri: uri,
                batchSummaries: [
                    {
                        hasError: true,
                        id: 0,
                        selection: undefined,
                        resultSetSummaries: [],
                        executionElapsed: undefined,
                        executionEnd: undefined,
                        executionStart: new Date().toISOString(),
                    },
                ],
            });

            const state = contentProvider.queryResultWebviewController.getQueryResultState(uri);
            expect(state.executionPlanState.executionPlanGraphs).to.deep.equal([
                { ...liveGraph, isLive: false, liveRefreshId: 1 },
            ]);
        });

        test("shows polling diagnostics in Messages after removing the live graph", async () => {
            await startLiveRun();
            getMonitor()._callbacks.onPlans([
                { query: "select 1", root: { cost: 1, subTreeCost: 1 } } as ExecutionPlanGraph,
            ]);
            getMonitor()._callbacks.onError("VIEW SERVER STATE permission was denied");

            const state = contentProvider.queryResultWebviewController.getQueryResultState(uri);
            expect(state.tabStates.resultPaneTab).to.equal(QueryResultPaneTabs.Messages);
            expect(state.executionPlanState.executionPlanGraphs).to.deep.equal([]);
            expect(state.messages.map((message) => message.message)).to.include(
                LocConstants.msgLiveQueryStatisticsStopped(
                    "VIEW SERVER STATE permission was denied",
                ),
            );
        });

        suite("Run telemetry", () => {
            const liveGraph = {
                query: "select 1",
                root: { cost: 1, subTreeCost: 1 },
                liveQueryStatistics: { estimatedProgress: 75, elapsedTimeInMs: 1000 },
            } as ExecutionPlanGraph;
            let sendActionEvent: sinon.SinonStub;

            setup(() => {
                sendActionEvent = stubTelemetry(sandbox).sendActionEvent;
                sandbox.stub(LiveQueryStatisticsMonitor.prototype, "dispose");
                const client = sandbox.createStubInstance(SqlToolsServiceClient);
                client.sendRequest.resolves({});
                sandbox.stub(SqlToolsServiceClient, "instance").get(() => client);
            });

            function runSummaries(): {
                additionalProps: { [key: string]: string };
                additionalMeasurements: { [key: string]: number };
            }[] {
                return sendActionEvent
                    .getCalls()
                    .filter((call) => call.args[1] === TelemetryActions.LiveQueryStatisticsRun)
                    .map((call) => call.args[2]);
            }

            function completionProps(): { [key: string]: string }[] {
                return sendActionEvent
                    .getCalls()
                    .filter((call) => call.args[1] === TelemetryActions.QueryExecutionCompleted)
                    .map((call) => call.args[2].additionalProps);
            }

            test("reports a finished run once, before its results replace the plan tab", async () => {
                const runner = await startLiveRun();
                getMonitor()._callbacks.onEmptyRead();
                getMonitor()._callbacks.onPlans([liveGraph]);

                runner.handleQueryComplete({ ownerUri: uri, batchSummaries: [] });

                const summaries = runSummaries();
                expect(summaries).to.have.length(1);
                expect(summaries[0].additionalProps).to.include({
                    endReason: "completed",
                    planTabActiveAtEnd: "true",
                });
                expect(summaries[0].additionalMeasurements).to.include({
                    planReadCount: 1,
                    emptyReadCount: 1,
                    progressAtEnd: 75,
                });
                expect(completionProps()[0]).to.include({ liveStatistics: "true" });
            });

            test("reports a canceled run with the progress the user last saw", async () => {
                const runner = await startLiveRun();
                getMonitor()._callbacks.onPlans([liveGraph]);

                await contentProvider.cancelQuery(uri);
                runner.handleQueryComplete({ ownerUri: uri, batchSummaries: [] });

                const [summary] = runSummaries();
                expect(summary.additionalProps).to.include({ endReason: "canceled" });
                expect(summary.additionalMeasurements).to.include({ progressAtEnd: 75 });
            });

            test("reports a query error and whether the user had left the plan tab", async () => {
                const runner = await startLiveRun();
                getMonitor()._callbacks.onPlans([liveGraph]);
                contentProvider.queryResultWebviewController.getQueryResultState(
                    uri,
                ).tabStates.resultPaneTab = QueryResultPaneTabs.Messages;

                runner.handleQueryComplete({
                    ownerUri: uri,
                    batchSummaries: [{ hasError: true } as BatchSummary],
                });

                expect(runSummaries()[0].additionalProps).to.include({
                    endReason: "queryError",
                    planTabActiveAtEnd: "false",
                });
            });

            test("reports a failed read once, without its error message", async () => {
                const runner = await startLiveRun();
                getMonitor()._callbacks.onError("Login failed for user 'secret'");

                runner.handleQueryComplete({ ownerUri: uri, batchSummaries: [] });

                const summaries = runSummaries();
                expect(summaries).to.have.length(1);
                expect(summaries[0].additionalProps).to.include({ endReason: "monitorError" });
                expect(JSON.stringify(summaries)).not.to.include("secret");
            });

            test("reports a run whose session can't be identified", async () => {
                contentProvider.onToggleLiveQueryStatistics(true);
                await contentProvider.runQuery(statusViewInstance, uri, undefined, "test_title");

                startBatch(contentProvider.getQueryRunner(uri), 0, "0");

                expect(startMonitor).not.to.have.been.called;
                const summaries = runSummaries();
                expect(summaries).to.have.length(1);
                expect(summaries[0].additionalProps).to.include({
                    endReason: "sessionUnavailable",
                });
                expect(summaries[0].additionalMeasurements).to.include({ planReadCount: 0 });
            });

            test("reports a monitored run once when a later batch's session can't be identified", async () => {
                const runner = await startLiveRun();
                getMonitor()._callbacks.onPlans([liveGraph]);

                startBatch(runner, 1, "0");

                const summaries = runSummaries();
                expect(summaries).to.have.length(1);
                expect(summaries[0].additionalProps).to.include({
                    endReason: "sessionUnavailable",
                });
                expect(summaries[0].additionalMeasurements).to.include({ planReadCount: 1 });
            });

            test("reports one run across a changed SPID and a saved editor", async () => {
                const runner = await startLiveRun();
                getMonitor()._callbacks.onPlans([liveGraph]);
                startBatch(runner, 1, "58");
                getMonitor()._callbacks.onPlans([liveGraph]);
                const renamed = "saved_query_uri";
                await contentProvider.updateQueryRunnerUri(uri, renamed);
                getMonitor()._callbacks.onPlans([liveGraph]);
                getMonitor()._callbacks.onEmptyRead();
                expect(runSummaries()).to.deep.equal([]);

                runner.handleQueryComplete({ ownerUri: renamed, batchSummaries: [] });

                const summaries = runSummaries();
                expect(summaries).to.have.length(1);
                expect(summaries[0].additionalMeasurements).to.include({
                    planReadCount: 3,
                    emptyReadCount: 1,
                });
            });

            test("ignores an empty read from a replaced monitor", async () => {
                const runner = await startLiveRun();
                const original = getMonitor();
                startBatch(runner, 1, "58");

                original._callbacks.onEmptyRead();
                runner.handleQueryComplete({ ownerUri: uri, batchSummaries: [] });

                expect(runSummaries()[0].additionalMeasurements).to.include({ emptyReadCount: 0 });
            });

            test("reports a run stopped by closing its results", async () => {
                await startLiveRun();

                await contentProvider.cleanupRunner(uri);

                expect(runSummaries()[0].additionalProps).to.include({ endReason: "closed" });
            });

            test("reports a run stopped by disabling the preview", async () => {
                await startLiveRun();
                sandbox.stub(vscode.commands, "executeCommand").resolves();

                previewEnabled = false;
                const event = {
                    affectsConfiguration: (key: string) =>
                        key === getPreviewConfigKey(PreviewFeature.LiveQueryStatistics),
                } as vscode.ConfigurationChangeEvent;
                for (const call of workspaceEvents.onDidChangeConfiguration.getCalls()) {
                    call.args[0](event);
                }

                expect(runSummaries()[0].additionalProps).to.include({
                    endReason: "previewDisabled",
                });
            });

            test("doesn't report live statistics for a later run in the same editor without them", async () => {
                const runner = await startLiveRun();
                runner.handleQueryComplete({ ownerUri: uri, batchSummaries: [] });
                contentProvider.onToggleLiveQueryStatistics(false);

                await contentProvider.runQuery(statusViewInstance, uri, undefined, "test_title");
                runner.handleQueryComplete({ ownerUri: uri, batchSummaries: [] });

                expect(completionProps().map((props) => props.liveStatistics)).to.deep.equal([
                    "true",
                    "false",
                ]);
                expect(runSummaries()).to.have.length(1);
            });
        });
    });

    suite("Result pane tab for execution plans", () => {
        const uri = "test_uri";
        const planXml = "<ShowPlanXML />";

        function createResultSet(batchId: number, id: number, columnName: string) {
            return {
                batchId,
                id,
                rowCount: 1,
                columnInfo: [{ columnName } as IDbColumn],
            };
        }

        function createBatch(id: number, hasError: boolean) {
            return {
                hasError,
                id,
                selection: undefined,
                resultSetSummaries: [],
                executionElapsed: undefined,
                executionEnd: undefined,
                executionStart: new Date().toISOString(),
            };
        }

        async function startPlanRun(
            executionPlanOptions: ExecutionPlanOptions,
        ): Promise<{ runner: QueryRunner; rows: Deferred<QueryExecuteSubsetResult> }> {
            sandbox.stub(QueryRunner.prototype, "runQuery").callsFake(async function (selection) {
                this.setupQueryExecution(selection);
                (
                    this as unknown as { _startEmitter: vscode.EventEmitter<string> }
                )._startEmitter.fire(this.uri);
            });
            sandbox
                .stub(QueryRunner.prototype, "executionPlanOptions")
                .get(() => executionPlanOptions);
            executionPlanService.getExecutionPlan.resolves({
                graphs: [{ root: { cost: 1, subTreeCost: 1 } } as ExecutionPlanGraph],
                success: true,
                errorMessage: undefined,
            });

            await contentProvider.runQuery(
                statusViewInstance,
                uri,
                undefined,
                "test_title",
                executionPlanOptions,
            );
            const runner = contentProvider.getQueryRunner(uri);
            const rows = new Deferred<QueryExecuteSubsetResult>();
            sandbox.stub(runner, "getRows").returns(rows.promise);
            runner.handleBatchStart({ ownerUri: uri, batchSummary: createBatch(0, false) });
            return { runner, rows };
        }

        async function receivePlan(
            runner: QueryRunner,
            rows: Deferred<QueryExecuteSubsetResult>,
            planCompletion: Promise<void>,
        ): Promise<void> {
            rows.resolve({
                resultSubset: { rowCount: 1, rows: [[{ displayValue: planXml, isNull: false }]] },
            } as QueryExecuteSubsetResult);
            await planCompletion;
            await executionPlanService.getExecutionPlan.lastCall.returnValue;
        }

        function getResultPaneTab(): QueryResultPaneTabs {
            return contentProvider.queryResultWebviewController.getQueryResultState(uri).tabStates
                .resultPaneTab;
        }

        test("an estimated plan opens the Query Plan tab when it is parsed after completion", async () => {
            const { runner, rows } = await startPlanRun({
                includeEstimatedExecutionPlanXml: true,
            });
            const planResultSet = createResultSet(0, 0, Constants.showPlanXmlColumnName);

            runner.handleResultSetAvailable({ ownerUri: uri, resultSetSummary: planResultSet });
            expect(getResultPaneTab()).to.equal(QueryResultPaneTabs.Messages);

            const planCompletion = runner.handleResultSetComplete({
                ownerUri: uri,
                resultSetSummary: planResultSet,
            });
            runner.handleQueryComplete({ ownerUri: uri, batchSummaries: [createBatch(0, false)] });
            expect(getResultPaneTab()).to.equal(QueryResultPaneTabs.Messages);

            await receivePlan(runner, rows, planCompletion);
            expect(getResultPaneTab()).to.equal(QueryResultPaneTabs.ExecutionPlan);
        });

        test("an estimated plan for a failed run stays on the Messages tab", async () => {
            const { runner, rows } = await startPlanRun({
                includeEstimatedExecutionPlanXml: true,
            });
            const planResultSet = createResultSet(0, 0, Constants.showPlanXmlColumnName);

            runner.handleResultSetAvailable({ ownerUri: uri, resultSetSummary: planResultSet });
            const planCompletion = runner.handleResultSetComplete({
                ownerUri: uri,
                resultSetSummary: planResultSet,
            });
            runner.handleQueryComplete({
                ownerUri: uri,
                batchSummaries: [createBatch(0, false), createBatch(1, true)],
            });

            await receivePlan(runner, rows, planCompletion);
            expect(getResultPaneTab()).to.equal(QueryResultPaneTabs.Messages);
        });

        test("an actual plan opens the Results tab even when its plan is parsed first", async () => {
            const { runner, rows } = await startPlanRun({ includeActualExecutionPlanXml: true });
            const planResultSet = createResultSet(0, 1, Constants.showPlanXmlColumnName);

            runner.handleResultSetAvailable({
                ownerUri: uri,
                resultSetSummary: createResultSet(0, 0, "name"),
            });
            runner.handleResultSetAvailable({ ownerUri: uri, resultSetSummary: planResultSet });
            const planCompletion = runner.handleResultSetComplete({
                ownerUri: uri,
                resultSetSummary: planResultSet,
            });
            await receivePlan(runner, rows, planCompletion);
            expect(getResultPaneTab()).to.equal(QueryResultPaneTabs.Results);

            runner.handleQueryComplete({ ownerUri: uri, batchSummaries: [createBatch(0, false)] });
            const state = contentProvider.queryResultWebviewController.getQueryResultState(uri);
            expect(state.isExecutionPlan).to.equal(true);
            expect(state.tabStates.resultPaneTab).to.equal(QueryResultPaneTabs.Results);
        });
    });

    test("runQuery should prevent concurrent execution dispatch for same URI", async () => {
        const uri = "test_uri";
        const title = "test_title";

        let resolveRunner: (value: QueryRunner) => void;
        const runnerPromise = new Promise<QueryRunner>((resolve) => {
            resolveRunner = resolve;
        });

        const onCompleteEmitter = new vscode.EventEmitter<void>();
        const mockRunner = {
            uri: uri,
            runQuery: sandbox.stub().resolves(),
            onComplete: onCompleteEmitter.event,
        } as unknown as QueryRunner;

        const initializeStub = sandbox
            .stub(contentProvider as any, "initializeRunnerAndWebviewState")
            .returns(runnerPromise);

        const firstRunPromise = contentProvider.runQuery(statusViewInstance, uri, undefined, title);
        const secondRunPromise = contentProvider.runQuery(
            statusViewInstance,
            uri,
            undefined,
            title,
        );

        expect(initializeStub).to.have.been.calledOnce;
        expect(messageBoxes.showInformationMessage).to.have.been.calledOnce;

        resolveRunner!(mockRunner);

        await Promise.all([firstRunPromise, secondRunPromise]);

        expect((mockRunner.runQuery as sinon.SinonStub).calledOnce).to.be.true;

        // Slot should still be held until query completes
        const thirdRunPromise = contentProvider.runQuery(statusViewInstance, uri, undefined, title);
        await thirdRunPromise;
        expect(initializeStub).to.have.been.calledOnce; // Still only once
        expect(messageBoxes.showInformationMessage).to.have.been.calledTwice;

        // Simulate query completion - should release the slot
        onCompleteEmitter.fire(undefined as any);

        // Now a new query should be allowed
        const resolvedRunner2 = {
            uri: uri,
            runQuery: sandbox.stub().resolves(),
            onComplete: new vscode.EventEmitter<void>().event,
        } as unknown as QueryRunner;
        initializeStub.resolves(resolvedRunner2);

        await contentProvider.runQuery(statusViewInstance, uri, undefined, title);
        expect(initializeStub).to.have.been.calledTwice;

        onCompleteEmitter.dispose();
    });

    test("runQuery should release execution slot when initialization throws", async () => {
        const uri = "test_uri";
        const title = "test_title";
        const onCompleteEmitter = new vscode.EventEmitter<void>();
        const mockRunner = {
            uri: uri,
            runQuery: sandbox.stub().resolves(),
            onComplete: onCompleteEmitter.event,
        } as unknown as QueryRunner;

        const initializeStub = sandbox
            .stub(contentProvider as any, "initializeRunnerAndWebviewState")
            .onFirstCall()
            .rejects(new Error("init failed"))
            .onSecondCall()
            .resolves(mockRunner);

        await contentProvider.runQuery(statusViewInstance, uri, undefined, title);
        await contentProvider.runQuery(statusViewInstance, uri, undefined, title);

        expect(initializeStub).to.have.been.calledTwice;
        expect(messageBoxes.showInformationMessage).to.not.have.been.called;
        expect((mockRunner.runQuery as sinon.SinonStub).calledOnce).to.be.true;

        onCompleteEmitter.dispose();
    });

    test("runCurrentStatement should release execution slot when initialization throws", async () => {
        const uri = "test_uri";
        const title = "test_title";
        const selection: ISelectionData = {
            startLine: 1,
            startColumn: 1,
            endLine: 1,
            endColumn: 1,
        };
        const mockRunner = {
            uri: uri,
            runStatement: sandbox.stub().resolves(),
            onComplete: new vscode.EventEmitter<void>().event,
        } as unknown as QueryRunner;

        const initializeStub = sandbox
            .stub(contentProvider as any, "initializeRunnerAndWebviewState")
            .onFirstCall()
            .rejects(new Error("init failed"))
            .onSecondCall()
            .resolves(mockRunner);

        let thrown = false;
        try {
            await contentProvider.runCurrentStatement(statusViewInstance, uri, selection, title);
        } catch {
            thrown = true;
        }

        await contentProvider.runCurrentStatement(statusViewInstance, uri, selection, title);

        expect(thrown).to.be.true;
        expect(initializeStub).to.have.been.calledTwice;
        expect(messageBoxes.showInformationMessage).to.not.have.been.called;
        expect((mockRunner.runStatement as sinon.SinonStub).calledOnce).to.be.true;
    });
});
