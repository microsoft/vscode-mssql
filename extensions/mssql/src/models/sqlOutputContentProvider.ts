/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as vscode from "vscode";
import * as Constants from "../constants/constants";
import * as LocalizedConstants from "../constants/locConstants";
import * as Interfaces from "./interfaces";
import QueryRunner from "../controllers/queryRunner";
import ResultsSerializer from "./resultsSerializer";
import StatusView from "../views/statusView";
import { ISelectionData } from "./interfaces";
import { Deferred } from "../protocol";
import { ExecutionPlanOptions, ResultSetSubset, ResultSetSummary } from "./contracts/queryExecute";
import { sendActionEvent, TelemetryEventOptions } from "extension-toolkit/vscode";
import { QueryResultWebviewController } from "../queryResult/queryResultWebViewController";
import { IMessage, QueryResultPaneTabs } from "../sharedInterfaces/queryResult";
import { TelemetryActions, TelemetryViews } from "../sharedInterfaces/telemetry";
import * as qr from "../sharedInterfaces/queryResult";
import { ExecutionPlanService } from "../services/executionPlanService";
import { countResultSets, isOpenQueryResultsInTabByDefaultEnabled } from "../queryResult/utils";
import { createErrorMessageNavigation } from "../queryResult/messageLinks";
import { ApiStatus } from "../sharedInterfaces/webview";
import { getErrorMessage } from "../utils/utils";
import { getLogger } from "./logger";
import * as Utils from "./utils";
import { Perf } from "../perf/perfTelemetry";
// Use CommonJS import here because lodash/throttle is CJS; default ESM-style import
// can transpile to throttle_1.default and fail at runtime in unit tests.
import throttle = require("lodash/throttle");
import store from "../queryResult/singletonStore";
import { QueryCompletionSoundService } from "../services/queryCompletionSoundService";
import { LiveQueryStatisticsMonitor } from "../queryResult/liveQueryStatistics";
import {
    LiveQueryStatisticsEndReason,
    LiveQueryStatisticsRunTelemetry,
} from "../queryResult/liveQueryStatisticsTelemetry";
import { ExecutionPlanGraph } from "../sharedInterfaces/executionPlan";
import { getPreviewConfigKey, PreviewFeature, previewService } from "../previews/previewService";
// tslint:disable-next-line:no-require-imports
const pd = require("pretty-data").pd;
const logger = getLogger("SqlOutputContentProvider");

// holds information about the state of a query runner
export class QueryRunnerState {
    listeners: vscode.Disposable[];
    constructor(public queryRunner: QueryRunner) {
        this.listeners = [];
    }
}

class ResultsConfig implements Interfaces.IResultsConfig {
    shortcuts: { [key: string]: string };
    messagesDefaultOpen: boolean;
    resultsFontSize: number;
    resultsFontFamily: string;
}

function getSelectionSummaryDisplayText(text?: string): string | undefined {
    return text?.replace(/\$\([^)]+\)\s*/g, "").trim();
}

function isEstimatedPlanRun(queryRunner: QueryRunner): boolean {
    return queryRunner.executionPlanOptions?.includeEstimatedExecutionPlanXml === true;
}

/**
 * Picks the tab to show when a run completes. Failed runs show Messages. Estimated plan runs show
 * the Query Plan tab. Every other run, including one that captures actual plans, shows Results
 * when it returned any result sets, matching SSMS.
 */
function getCompletedRunTab(
    state: qr.QueryResultWebviewState,
    isEstimatedPlan: boolean,
    hasError: boolean,
): QueryResultPaneTabs {
    if (hasError) {
        return QueryResultPaneTabs.Messages;
    }
    if (isEstimatedPlan) {
        // A plan still being parsed opens its tab when it arrives.
        return state.isExecutionPlan
            ? QueryResultPaneTabs.ExecutionPlan
            : QueryResultPaneTabs.Messages;
    }
    return countResultSets(state.resultSetSummaries) > 0
        ? QueryResultPaneTabs.Results
        : QueryResultPaneTabs.Messages;
}

export class SqlOutputContentProvider {
    /** Returns cached metadata for the connection associated with a result's owner URI. */
    public getConnectionTelemetryInfo(uri: string): TelemetryEventOptions {
        return this._getConnectionTelemetryInfo(uri);
    }

    private _queryResultsMap: Map<string, QueryRunnerState> = new Map<string, QueryRunnerState>();
    private _queryResultWebviewController: QueryResultWebviewController;
    private _actualPlanStatuses: string[] = [];
    private _liveQueryStatisticsStatuses: string[] = [];
    // Editors whose current run should show live query statistics once its session is known
    private _liveQueryStatisticsRuns: Set<string> = new Set();
    private _liveQueryStatistics: Map<
        string,
        {
            monitor: LiveQueryStatisticsMonitor;
            sessionId: number;
            hasShownPlan: boolean;
            readCount: number;
            runTelemetry: LiveQueryStatisticsRunTelemetry;
        }
    > = new Map();
    // One execution slot per editor URI. The token identifies the run that owns the slot so a
    // stale release (or a cancel during setup) can never clear a newer run's slot.
    private _queryExecutionInFlightUris: Map<string, symbol> = new Map();
    // Throttled state update functions per result URI (messages, results, etc.)
    private _stateUpdateThrottles: Map<string, ReturnType<typeof throttle>> = new Map();
    private _queryCompletionSoundService: QueryCompletionSoundService;

    constructor(
        private _context: vscode.ExtensionContext,
        private _statusView: StatusView,
        private _executionPlanService: ExecutionPlanService,
        queryCompletionSoundService?: QueryCompletionSoundService,
        private _getConnectionTelemetryInfo: (uri: string) => TelemetryEventOptions = () => ({}),
    ) {
        this._queryCompletionSoundService =
            queryCompletionSoundService ??
            new QueryCompletionSoundService(this._context.extensionPath);
        /**
         * TODO: aaskhan
         * Remove query results management code from queryResultwebviewController so
         * we don't have to initialize it when open in new tab is enabled.
         */
        this._queryResultWebviewController = new QueryResultWebviewController(
            this._context,
            this._executionPlanService,
            this,
        );

        this._context.subscriptions.push(
            vscode.window.registerWebviewViewProvider(
                "queryResult",
                this._queryResultWebviewController,
                { webviewOptions: { retainContextWhenHidden: true } },
            ),
        );

        /**
         * Command to copy all messages to clipboard for the active query result
         */
        this._context.subscriptions.push(
            vscode.commands.registerCommand(Constants.cmdCopyAll, async (context) => {
                const uri = context.uri;
                await this._queryResultWebviewController.copyAllMessagesToClipboard(uri);
            }),
        );

        /**
         * Command to enable the actual execution plan for the active query result
         */
        this._context.subscriptions.push(
            vscode.commands.registerCommand(Constants.cmdEnableActualPlan, async (_context) => {
                this.onToggleActualPlan(true);
            }),
        );

        /**
         * Command to disable the actual execution plan for the active query result
         */
        this._context.subscriptions.push(
            vscode.commands.registerCommand(Constants.cmdDisableActualPlan, async (_context) => {
                this.onToggleActualPlan(false);
            }),
        );

        /**
         * Command to toggle the actual execution plan for the active query result
         */
        this._context.subscriptions.push(
            vscode.commands.registerCommand(Constants.cmdToggleActualPlan, async () => {
                const uri = Utils.getActiveTextEditorUri();

                if (!uri) {
                    return;
                }

                const isCurrentlyEnabled = this._actualPlanStatuses.includes(uri);
                this.onToggleActualPlan(!isCurrentlyEnabled);
            }),
        );

        this._context.subscriptions.push(
            vscode.commands.registerCommand(Constants.cmdEnableLiveQueryStatistics, () => {
                this.onToggleLiveQueryStatistics(true);
            }),
            vscode.commands.registerCommand(Constants.cmdDisableLiveQueryStatistics, () => {
                this.onToggleLiveQueryStatistics(false);
            }),
        );

        this.updateLiveQueryStatisticsPreview();
        this._context.subscriptions.push(
            vscode.workspace.onDidChangeConfiguration((event) => {
                if (
                    event.affectsConfiguration(
                        getPreviewConfigKey(PreviewFeature.LiveQueryStatistics),
                    ) ||
                    event.affectsConfiguration(Constants.configEnableExperimentalFeatures)
                ) {
                    this.updateLiveQueryStatisticsPreview();
                }
            }),
        );

        /**
         * Command to toggle the display of the query results panel
         */
        this._context.subscriptions.push(
            vscode.commands.registerCommand(Constants.cmdToggleQueryResultPanel, () => {
                const activeEditor = vscode.window.activeTextEditor;

                // Don't do anything if the active editor isn't SQL
                if (!activeEditor || activeEditor.document.languageId !== Constants.languageId) {
                    return;
                }

                const uri = Utils.getActiveTextEditorUri();
                if (!uri) {
                    return;
                }

                // If the panel is already visible, hide it. Otherwise, show it.
                if (this._queryResultWebviewController.isVisible()) {
                    void vscode.commands.executeCommand("workbench.action.closePanel");
                } else {
                    this.revealQueryResult(uri, "emptyPanel");
                }
            }),
        );

        /**
         * Command to reveal the query result
         */
        this._context.subscriptions.push(
            vscode.commands.registerCommand(Constants.cmdRevealQueryResult, (uri: vscode.Uri) => {
                this.revealQueryResult(uri.toString(), "throw");
            }),
        );
    }

    public get queryResultWebviewController(): QueryResultWebviewController {
        return this._queryResultWebviewController;
    }

    //#region  Request Handlers

    public async rowRequestHandler(
        uri: string,
        batchId: number,
        resultId: number,
        rowStart: number,
        numberOfRows: number,
    ): Promise<ResultSetSubset> {
        Perf.marker("mssql.resultsGrid.windowFetch.begin", "begin", {
            batchId,
            resultId,
            rowStart,
            numberOfRows,
        });
        let rowsReturned = 0;
        let failed = true;
        try {
            const result = await this._queryResultsMap
                .get(uri)
                .queryRunner.getRows(rowStart, numberOfRows, batchId, resultId);
            rowsReturned = result.resultSubset?.rows?.length ?? 0;
            failed = false;
            return result.resultSubset;
        } finally {
            Perf.marker("mssql.resultsGrid.windowFetch.end", "end", {
                batchId,
                resultId,
                rowStart,
                rowsReturned,
                failed,
            });
        }
    }

    public configRequestHandler(uri: string): Promise<Interfaces.IResultsConfig> {
        let queryUri = this._queryResultsMap.get(uri).queryRunner.uri;
        let extConfig = vscode.workspace.getConfiguration(
            Constants.extensionConfigSectionName,
            vscode.Uri.parse(queryUri),
        );
        let config = new ResultsConfig();
        for (let key of Object.values(Constants.extConfigResultKeys)) {
            (config as unknown as Record<string, unknown>)[key] = extConfig.get(key);
        }
        return Promise.resolve(config);
    }

    public saveResultsRequestHandler(
        uri: string,
        batchId: number,
        resultId: number,
        format: string,
        selection: Interfaces.ISlickRange[],
    ): void {
        // Check before asking for a file. A result set that is still loading can finish while the
        // save dialog is open, and a selection taken now covers only the rows loaded so far, so
        // the save would silently write a partial file. Other result sets that have finished can
        // still be saved while the query runs.
        const queryRunner = this._queryResultsMap.get(uri)?.queryRunner;
        const resultSet = queryRunner?.batchSets[batchId]?.resultSetSummaries?.[resultId];
        if (queryRunner?.isExecutingQuery && !resultSet?.complete) {
            void vscode.window.showWarningMessage(LocalizedConstants.msgSaveResultsWhileLoading);
            return;
        }
        let saveResults = new ResultsSerializer();
        saveResults.onSaveResults(uri, batchId, resultId, format, selection);
    }

    public openLinkRequestHandler(content: string, columnName: string, linkType: string): void {
        this.openLink(content, columnName, linkType);
    }

    public copyHeadersRequestHandler(
        uri: string,
        batchId: number,
        resultId: number,
        selection: Interfaces.ISlickRange[],
    ): void {
        void this._queryResultsMap.get(uri).queryRunner.copyHeaders(batchId, resultId, selection);
    }

    public copyRequestHandler(
        uri: string,
        batchId: number,
        resultId: number,
        selection: Interfaces.ISlickRange[],
        includeHeaders?: boolean,
        preserveSelectionLayout?: boolean,
    ): void {
        void this._queryResultsMap
            .get(uri)
            .queryRunner.copyResults(
                selection,
                batchId,
                resultId,
                includeHeaders,
                preserveSelectionLayout,
            );
    }

    public copyAsCsvRequestHandler(
        uri: string,
        batchId: number,
        resultId: number,
        selection: Interfaces.ISlickRange[],
    ): void {
        void this._queryResultsMap
            .get(uri)
            .queryRunner.copyResultsAsCsv(selection, batchId, resultId);
    }

    public copyAsJsonRequestHandler(
        uri: string,
        batchId: number,
        resultId: number,
        selection: Interfaces.ISlickRange[],
    ): void {
        void this._queryResultsMap
            .get(uri)
            .queryRunner.copyResultsAsJson(selection, batchId, resultId);
    }

    public copyAsInClauseRequestHandler(
        uri: string,
        batchId: number,
        resultId: number,
        selection: Interfaces.ISlickRange[],
    ): void {
        void this._queryResultsMap
            .get(uri)
            .queryRunner.copyResultsAsInClause(selection, batchId, resultId);
    }

    public copyAsInsertIntoRequestHandler(
        uri: string,
        batchId: number,
        resultId: number,
        selection: Interfaces.ISlickRange[],
    ): void {
        void this._queryResultsMap
            .get(uri)
            .queryRunner.copyResultsAsInsertInto(selection, batchId, resultId);
    }

    public generateSelectionSummaryData(
        uri: string,
        batchId: number,
        resultId: number,
        selection: Interfaces.ISlickRange[],
    ): Promise<void> {
        return this._queryResultsMap
            .get(uri)
            .queryRunner.generateSelectionSummaryData(selection, batchId, resultId);
    }

    public editorSelectionRequestHandler(uri: string, selection: ISelectionData): void {
        void this._queryResultsMap.get(uri).queryRunner.setEditorSelection(selection);
    }

    public showErrorRequestHandler(message: string): void {
        vscode.window.showErrorMessage(message);
    }

    public showWarningRequestHandler(message: string): void {
        vscode.window.showWarningMessage(message);
    }

    //#endregion

    // PUBLIC METHODS //////////////////////////////////////////////////////

    public isRunningQuery(uri: string): boolean {
        return !this._queryResultsMap.has(uri)
            ? false
            : this._queryResultsMap.get(uri).queryRunner.isExecutingQuery;
    }

    /**
     * Runs a query against the database.
     * @param statusView The status view to use for showing query progress
     * @param uri The URI of the editor to run the query for
     * @param selection The selection in the editor to run the query for
     * @param title The title of the editor to run the query for
     * @param executionPlanOptions Options for including execution plans
     * @param promise A promise that will be resolved/rejected when the query completes or fails
     */
    public async runQuery(
        statusView: StatusView,
        uri: string,
        selection: ISelectionData,
        title: string,
        executionPlanOptions?: ExecutionPlanOptions,
        promise?: Deferred<boolean>,
    ): Promise<void> {
        const slot = this.tryAcquireExecutionSlot(uri);
        if (!slot) {
            if (promise) {
                promise.reject(false);
            }
            return;
        }
        try {
            const runner = await this.initializeRunnerAndWebviewState(
                statusView ? statusView : this._statusView,
                uri,
                title,
                executionPlanOptions,
            );

            if (!runner) {
                this.releaseExecutionSlot(slot);
                if (promise) {
                    promise.reject(false);
                }
                return;
            }

            if (!this.ownsExecutionSlot(slot)) {
                // The user cancelled while this run was still being set up.
                if (promise) {
                    promise.reject(false);
                }
                return;
            }

            this.releaseExecutionSlotOnComplete(runner, slot);

            const includeEstimatedExecutionPlanXml =
                executionPlanOptions?.includeEstimatedExecutionPlanXml ?? false;
            const showLiveStatistics =
                !includeEstimatedExecutionPlanXml && this.isLiveQueryStatisticsEnabled(uri);
            this.setLiveQueryStatisticsForRun(uri, showLiveStatistics);
            // Live statistics end with the actual plan, which also turns on the per-operator
            // profiling that older servers need to report live row counts.
            const includeExecutionPlanXml =
                executionPlanOptions?.includeActualExecutionPlanXml ??
                (this._actualPlanStatuses.includes(uri) || showLiveStatistics);

            await runner.runQuery(
                selection,
                {
                    includeActualExecutionPlanXml: includeExecutionPlanXml,
                    includeEstimatedExecutionPlanXml: includeEstimatedExecutionPlanXml,
                },
                promise,
            );
        } catch (error) {
            this.releaseExecutionSlot(slot);
            if (promise) {
                promise.reject(false);
            }
            logger.error(`Error running query for ${uri}: ${getErrorMessage(error)}`);
        }
    }

    /**
     * Runs SQL text against the connection owned by an editor URI without reading or changing the
     * editor document. Results remain associated with that editor's normal results view.
     * @param statusView Status view updated while the query executes.
     * @param uri URI identifying the editor connection and results view.
     * @param query SQL text to execute.
     * @param title Title used when initializing the query results view.
     * @param promise Optional deferred operation completed with the query result.
     * @returns A promise that resolves after the execution request is submitted.
     */
    public async runQueryString(
        statusView: StatusView,
        uri: string,
        query: string,
        title: string,
        promise?: Deferred<boolean>,
    ): Promise<void> {
        const slot = this.tryAcquireExecutionSlot(uri);
        if (!slot) {
            promise?.reject(false);
            return;
        }

        try {
            const runner = await this.initializeRunnerAndWebviewState(
                statusView ? statusView : this._statusView,
                uri,
                title,
            );
            if (!runner) {
                this.releaseExecutionSlot(slot);
                promise?.reject(false);
                return;
            }

            if (!this.ownsExecutionSlot(slot)) {
                // The user cancelled while this run was still being set up.
                promise?.reject(false);
                return;
            }

            this.releaseExecutionSlotOnComplete(runner, slot);
            this.setLiveQueryStatisticsForRun(uri, false);
            await runner.runQueryString(query, promise);
        } catch (error) {
            this.releaseExecutionSlot(slot);
            promise?.reject(false);
            logger.error(`Error running query string for ${uri}: ${getErrorMessage(error)}`);
        }
    }

    /**
     * Runs a query against the database for the current statement based on the cursor position.
     * If there is a selection, it will run the selection else it will run the current statement.
     * @param statusView The status view to use for showing query progress
     * @param uri The URI of the editor to run the query for
     * @param selection The selection in the editor to run the query for
     * @param title The title of the editor to run the query for
     */
    public async runCurrentStatement(
        statusView: StatusView,
        uri: string,
        selection: ISelectionData,
        title: string,
    ): Promise<void> {
        const slot = this.tryAcquireExecutionSlot(uri);
        if (!slot) {
            return;
        }

        try {
            const runner = await this.initializeRunnerAndWebviewState(
                statusView ? statusView : this._statusView,
                uri,
                title,
            );

            if (!runner) {
                this.releaseExecutionSlot(slot);
                return;
            }

            if (!this.ownsExecutionSlot(slot)) {
                // The user cancelled while this run was still being set up.
                return;
            }

            this.releaseExecutionSlotOnComplete(runner, slot);

            const showLiveStatistics = this.isLiveQueryStatisticsEnabled(uri);
            this.setLiveQueryStatisticsForRun(uri, showLiveStatistics);
            const includeExecutionPlanXml =
                this._actualPlanStatuses.includes(uri) || showLiveStatistics;

            await runner.runStatement(selection.startLine, selection.startColumn, {
                includeActualExecutionPlanXml: includeExecutionPlanXml,
            });
        } catch (_error) {
            this.releaseExecutionSlot(slot);
            throw _error;
        }
    }

    /**
     * Claims the execution slot for an editor. Returns the slot token, or undefined (after
     * telling the user) when a run for the editor is already in flight.
     */
    private tryAcquireExecutionSlot(uri: string): symbol | undefined {
        if (this._queryExecutionInFlightUris.has(uri)) {
            this.showQueryInProgressMessage(uri);
            return undefined;
        }

        const slot = Symbol(uri);
        this._queryExecutionInFlightUris.set(uri, slot);
        return slot;
    }

    /**
     * Returns the editor URI that currently holds the slot. Slots are matched by token rather than
     * by the URI a run started with, because Save As moves a slot to the editor's new URI.
     */
    private findExecutionSlotUri(slot: symbol): string | undefined {
        for (const [uri, owner] of this._queryExecutionInFlightUris) {
            if (owner === slot) {
                return uri;
            }
        }
        return undefined;
    }

    private ownsExecutionSlot(slot: symbol): boolean {
        return this.findExecutionSlotUri(slot) !== undefined;
    }

    /** Releases a run's execution slot, wherever Save As has moved it. */
    private releaseExecutionSlot(slot: symbol): void {
        const uri = this.findExecutionSlotUri(slot);
        if (uri !== undefined) {
            this._queryExecutionInFlightUris.delete(uri);
        }
    }

    /**
     * Subscribes to the runner's onComplete event to release the execution slot
     * when the query finishes (whether successfully or with an error).
     */
    private releaseExecutionSlotOnComplete(runner: QueryRunner, slot: symbol): void {
        const listener = runner.onComplete(() => {
            listener.dispose();
            this.releaseExecutionSlot(slot);
        });
    }

    /**
     * Tells the user a query is already running for the editor and offers to cancel it.
     * Cancelling also recovers an editor whose query is gone on the service side, so this is
     * the way out of a stuck "already running" state without reloading the window.
     */
    private showQueryInProgressMessage(uri: string): void {
        void (async () => {
            const choice = await vscode.window.showInformationMessage(
                LocalizedConstants.msgRunQueryInProgress,
                LocalizedConstants.msgRunQueryInProgressCancelAction,
            );
            if (choice === LocalizedConstants.msgRunQueryInProgressCancelAction) {
                await this.cancelQuery(uri);
            }
        })();
    }

    private async initializeRunnerAndWebviewState(
        statusView: StatusView,
        uri: string,
        title: string,
        executionPlanOptions?: ExecutionPlanOptions,
    ): Promise<QueryRunner | undefined> {
        let queryRunner = await this.createQueryRunner(
            statusView ? statusView : this._statusView,
            uri,
            title,
        );
        if (!queryRunner) {
            return;
        }

        // Clear previous grid state (filters, sorts, column widths) for this URI
        store.deleteUriState(uri);

        this._queryResultWebviewController.addQueryResultState(
            uri,
            title,
            executionPlanOptions?.includeEstimatedExecutionPlanXml ||
                this._actualPlanStatuses.includes(uri) ||
                this.isLiveQueryStatisticsEnabled(uri) ||
                executionPlanOptions?.includeActualExecutionPlanXml,
        );
        if (isOpenQueryResultsInTabByDefaultEnabled()) {
            await this._queryResultWebviewController.createPanelController(queryRunner.uri);
        }
        return queryRunner;
    }

    /**
     * Creates a new query runner for the given URI if one does not already exist.
     * If one already exists and is not currently executing a query, it will be reused.
     * If one already exists and is currently executing a query, undefined will be returned.
     * @param statusView The status view to use for showing query progress
     * @param uri  The URI of the editor to run the query for
     * @param title The title of the editor to run the query for
     * @returns A promise that resolves to the query runner or undefined if a query is already in progress
     */
    public async createQueryRunner(
        statusView: StatusView,
        uri: string,
        title: string,
    ): Promise<QueryRunner | undefined> {
        // Reuse existing query runner if it exists
        let queryRunner: QueryRunner;

        if (this._queryResultsMap.has(uri)) {
            let existingRunner: QueryRunner = this._queryResultsMap.get(uri).queryRunner;

            // If the query is already in progress, don't attempt to send it
            if (existingRunner.isExecutingQuery) {
                this.showQueryInProgressMessage(uri);
                return;
            } else {
                // Cancel any lingering queries that haven't been disposed yet
                await existingRunner.resetQueryRunner();
            }

            // If the query is not in progress, we can reuse the query runner
            queryRunner = existingRunner;
            queryRunner.resetHasCompleted();
        } else {
            // We do not have a query runner for this editor, so create a new one
            // and map it to the results uri
            queryRunner = new QueryRunner(
                uri,
                title,
                statusView,
                undefined,
                undefined,
                this._getConnectionTelemetryInfo,
            );
            SqlOutputContentProvider.applySqlCmdMode(queryRunner, statusView.getSqlCmdMode(uri));
            let isLiveRun = false;

            const startFailedListener = queryRunner.onStartFailed(async (error) => {
                this.updateWebviewState(queryRunner.uri, {
                    initializationError: getErrorMessage(error),
                    resultSetSummaries: {},
                    executionPlanState: {},
                    messages: [],
                    fontSettings: { fontSize: 0, fontFamily: "" },
                    isExecuting: false,
                    executionStartTime: undefined,
                    executionElapsedMilliseconds: undefined,
                    rowsAffected: undefined,
                });
            });

            const startListener = queryRunner.onStart(async (_panelUri) => {
                isLiveRun = this._liveQueryStatisticsRuns.has(queryRunner.uri);
                const resultWebviewState = this._queryResultWebviewController.getQueryResultState(
                    queryRunner.uri,
                );
                resultWebviewState.tabStates.resultPaneTab = QueryResultPaneTabs.Messages;
                resultWebviewState.isExecutionPlan = false;
                resultWebviewState.initializationError = undefined;
                resultWebviewState.isExecuting = true;
                resultWebviewState.executionStartTime = Date.now();
                resultWebviewState.executionElapsedMilliseconds = undefined;
                resultWebviewState.rowsAffected = undefined;
                this.updateWebviewState(queryRunner.uri, resultWebviewState);
                this.revealQueryResult(queryRunner.uri, "throw");
                sendActionEvent(TelemetryViews.QueryResult, TelemetryActions.OpenQueryResult, {
                    ...this.getConnectionTelemetryInfo(queryRunner.uri),
                    additionalProps: {
                        defaultLocation: isOpenQueryResultsInTabByDefaultEnabled() ? "tab" : "pane",
                    },
                });
            });

            const resultSetAvailableListener = queryRunner.onResultSetAvailable(
                async (resultSet: ResultSetSummary) => {
                    const resultWebviewState =
                        this._queryResultWebviewController.getQueryResultState(queryRunner.uri);
                    const batchId = resultSet.batchId;
                    const resultId = resultSet.id;
                    if (!resultWebviewState.resultSetSummaries[batchId]) {
                        resultWebviewState.resultSetSummaries[batchId] = {};
                    }
                    resultWebviewState.resultSetSummaries[batchId][resultId] = resultSet;
                    // Switch to results for the first result set unless this run shows an
                    // estimated or live plan instead.
                    if (
                        countResultSets(resultWebviewState.resultSetSummaries) === 1 &&
                        !isEstimatedPlanRun(queryRunner) &&
                        !this._liveQueryStatistics.has(queryRunner.uri)
                    ) {
                        resultWebviewState.tabStates.resultPaneTab = QueryResultPaneTabs.Results;
                    }
                    this.updateWebviewState(queryRunner.uri, resultWebviewState);
                },
            );

            const resultSetUpdatedListener = queryRunner.onResultSetUpdated(
                async (resultSet: ResultSetSummary) => {
                    const resultWebviewState =
                        this._queryResultWebviewController.getQueryResultState(queryRunner.uri);
                    const batchId = resultSet.batchId;
                    const resultId = resultSet.id;
                    if (!resultWebviewState.resultSetSummaries[batchId]) {
                        resultWebviewState.resultSetSummaries[batchId] = {};
                    }
                    resultWebviewState.resultSetSummaries[batchId][resultId] = resultSet;
                    this.scheduleThrottledUpdate(queryRunner.uri);
                },
            );

            const resultSetCompleteListener = queryRunner.onResultSetComplete(
                async (resultSet: ResultSetSummary) => {
                    const resultWebviewState =
                        this._queryResultWebviewController.getQueryResultState(queryRunner.uri);
                    const batchId = resultSet.batchId;
                    const resultId = resultSet.id;
                    if (!resultWebviewState.resultSetSummaries[batchId]) {
                        resultWebviewState.resultSetSummaries[batchId] = {};
                    }
                    resultWebviewState.resultSetSummaries[batchId][resultId] = resultSet;

                    this.updateWebviewState(queryRunner.uri, resultWebviewState);
                },
            );

            const batchStartListener = queryRunner.onBatchStart(async (batch) => {
                this.startLiveQueryStatistics(queryRunner);
                if (!Utils.shouldShowBatchMessages()) {
                    return;
                }

                let time = new Date().toLocaleTimeString();
                if (batch.executionElapsed && batch.executionEnd) {
                    time = new Date(batch.executionStart).toLocaleTimeString();
                }

                // Build a message for the selection and send the message
                // from the webview
                let message: IMessage = {
                    message: LocalizedConstants.runQueryBatchStartMessage,
                    selection: batch.selection,
                    isError: false,
                    time: time,
                    link:
                        queryRunner.executionSource === "quickQuery"
                            ? undefined
                            : {
                                  text: LocalizedConstants.runQueryBatchStartLine(
                                      batch.selection.startLine + 1,
                                  ),
                                  uri: queryRunner.uri,
                              },
                };

                const resultWebviewState = this._queryResultWebviewController.getQueryResultState(
                    queryRunner.uri,
                );
                resultWebviewState.messages.push(message);
                this.scheduleThrottledUpdate(queryRunner.uri);
            });

            const onMessageListener = queryRunner.onMessage(async (message) => {
                const resultWebviewState = this._queryResultWebviewController.getQueryResultState(
                    queryRunner.uri,
                );

                const showBatchMessages = Utils.shouldShowBatchMessages();
                if (message.isError || message.batchId >= 0 || showBatchMessages) {
                    const { errorSelection, ...displayMessage } = message;
                    const errorNavigation = message.isError
                        ? createErrorMessageNavigation(
                              message.message,
                              errorSelection,
                              queryRunner.uri,
                          )
                        : undefined;

                    resultWebviewState.messages.push({
                        ...displayMessage,
                        batchId: showBatchMessages ? message.batchId : undefined,
                        link: errorNavigation?.link,
                        selection: errorNavigation?.selection,
                    });
                }
                if (typeof message.rowsAffected === "number") {
                    resultWebviewState.rowsAffected = message.rowsAffected;
                }

                this.scheduleThrottledUpdate(queryRunner.uri);
            });

            const onCompleteListener = queryRunner.onComplete(async (e) => {
                const {
                    totalMilliseconds,
                    totalElapsedMilliseconds,
                    hasError,
                    isCanceled,
                    isFullExecutionComplete,
                    isRefresh,
                } = e;
                if (!isRefresh) {
                    // only update query history with new queries
                    vscode.commands.executeCommand(
                        Constants.cmdRefreshQueryHistory,
                        queryRunner.uri,
                        hasError,
                    );
                    if (isFullExecutionComplete) {
                        void this._queryCompletionSoundService.play(hasError);
                    }
                }

                // A stopped or failed statement never gets an actual plan, so keep its last read
                this.stopLiveQueryStatistics(
                    queryRunner.uri,
                    isCanceled
                        ? LiveQueryStatisticsEndReason.Canceled
                        : hasError
                          ? LiveQueryStatisticsEndReason.QueryError
                          : LiveQueryStatisticsEndReason.Completed,
                    { keepLastPlan: hasError || isCanceled },
                );
                const resultWebviewState = this._queryResultWebviewController.getQueryResultState(
                    queryRunner.uri,
                );
                resultWebviewState.isExecuting = false;
                resultWebviewState.executionStartTime = undefined;
                resultWebviewState.executionElapsedMilliseconds = totalElapsedMilliseconds;
                if (Utils.shouldShowBatchMessages()) {
                    resultWebviewState.messages.push({
                        message: LocalizedConstants.elapsedTimeLabel(totalMilliseconds),
                        isError: false, // Elapsed time messages are never displayed as errors
                        time: new Date().toLocaleTimeString(),
                    });
                }
                resultWebviewState.tabStates.resultPaneTab = getCompletedRunTab(
                    resultWebviewState,
                    isEstimatedPlanRun(queryRunner),
                    hasError,
                );
                this.updateWebviewState(queryRunner.uri, resultWebviewState);
            });

            const onExecutionPlanListener = queryRunner.onExecutionPlan(async (e) => {
                const wasLive = isLiveRun;
                const planGraphs = await this._executionPlanService.getExecutionPlan({
                    graphFileContent: e.xml,
                    graphFileType: "xml",
                });

                const resultWebviewState = this._queryResultWebviewController.getQueryResultState(
                    e.uri,
                );

                // Finished plans go before the live plan of the statement still running
                const currentGraphs = resultWebviewState.executionPlanState.executionPlanGraphs;
                const existingGraphs = [
                    ...currentGraphs.filter((graph) => !graph.isLive),
                    ...planGraphs.graphs.map((graph) =>
                        wasLive && !queryRunner.isCanceled && graph.liveQueryStatistics
                            ? {
                                  ...graph,
                                  liveQueryStatistics: {
                                      ...graph.liveQueryStatistics,
                                      estimatedProgress: 100,
                                  },
                              }
                            : graph,
                    ),
                    ...currentGraphs.filter((graph) => graph.isLive),
                ];

                const xmlPlans = resultWebviewState.executionPlanState.xmlPlans;
                xmlPlans[`${e.batchId},${e.resultId}`] = e.xml;

                resultWebviewState.isExecutionPlan = true;
                resultWebviewState.executionPlanState = {
                    ...resultWebviewState.executionPlanState,
                    errorMessage: planGraphs.errorMessage,
                    executionPlanGraphs: existingGraphs,
                    loadState: ApiStatus.Loaded,
                    totalCost: existingGraphs.reduce(
                        (acc, graph) => acc + graph.root.cost + graph.root.subTreeCost,
                        0,
                    ),
                    xmlPlans: xmlPlans,
                };

                // Plans are parsed asynchronously and can arrive after the run has completed,
                // so an estimated plan run also opens the Query Plan tab here.
                if (
                    isEstimatedPlanRun(queryRunner) &&
                    !queryRunner.batchSets.some((batch) => batch?.hasError)
                ) {
                    resultWebviewState.tabStates.resultPaneTab = QueryResultPaneTabs.ExecutionPlan;
                }

                this.updateWebviewState(queryRunner.uri, resultWebviewState);
            });

            const onSelectionSummaryListener = queryRunner.onSummaryChanged(async (e) => {
                const state = this._queryResultWebviewController.getQueryResultState(e.uri);
                if (!state) {
                    return;
                }
                state.selectionSummary = {
                    stats: e.stats,
                    text: e.text,
                    displayText: getSelectionSummaryDisplayText(e.text),
                    command: e.command,
                    tooltip: e.tooltip,
                    batchId: e.batchId,
                    resultId: e.resultId,
                };
                this._queryResultWebviewController.setSelectionSummaryContinuation(
                    e.uri,
                    e.continue as Deferred<void> | undefined,
                );
                this.updateWebviewState(e.uri, state);
            });

            const queryRunnerState = new QueryRunnerState(queryRunner);
            queryRunnerState.listeners.push(
                startFailedListener,
                startListener,
                resultSetAvailableListener,
                resultSetUpdatedListener,
                resultSetCompleteListener,
                batchStartListener,
                onMessageListener,
                onCompleteListener,
                onExecutionPlanListener,
                onSelectionSummaryListener,
            );

            this._queryResultsMap.set(uri, queryRunnerState);
        }

        return queryRunner;
    }

    public async cancelQuery(input: QueryRunner | string): Promise<void> {
        let queryRunner: QueryRunner;

        if (typeof input === "string") {
            if (this._queryResultsMap.has(input)) {
                // Option 1: The string is a results URI (the results tab has focus)
                queryRunner = this._queryResultsMap.get(input).queryRunner;
            }
        } else {
            queryRunner = input;
        }

        if (queryRunner === undefined || !queryRunner.isExecutingQuery) {
            const uri = typeof input === "string" ? input : input?.uri;
            if (uri !== undefined && this._queryExecutionInFlightUris.has(uri)) {
                // A run for this editor is still being set up, or its setup is stuck. Treat the
                // cancel as abandoning that run so the editor does not stay blocked.
                this._queryExecutionInFlightUris.delete(uri);
                return;
            }
            vscode.window.showInformationMessage(LocalizedConstants.msgCancelQueryNotRunning);
            return;
        }

        // Switch the spinner to canceling, which will be reset when the query execute sends back its completed event
        this._statusView.cancelingQuery(queryRunner.uri);

        // Cancel the query
        try {
            await queryRunner.cancel();
        } catch (error) {
            // On error, show error message
            vscode.window.showErrorMessage(
                LocalizedConstants.msgCancelQueryFailed(getErrorMessage(error)),
            );
        }
    }

    /**
     * Schedule a throttled state update for a given URI.
     * Coalesces rapid updates (messages/results) into a single update.
     */
    private scheduleThrottledUpdate(uri: string, delayMs: number = 100): void {
        let throttledUpdate = this._stateUpdateThrottles.get(uri);
        if (!throttledUpdate) {
            throttledUpdate = throttle(
                () => {
                    if (!this._queryResultWebviewController.hasQueryResultState(uri)) {
                        return;
                    }
                    const state = this._queryResultWebviewController.getQueryResultState(uri);
                    this.updateWebviewState(uri, state);
                },
                delayMs,
                { leading: false, trailing: true },
            );

            this._stateUpdateThrottles.set(uri, throttledUpdate);
        }

        throttledUpdate();
    }

    /**
     * We throttle updates to the webview state to avoid overwhelming the RPC channel and leading to stuck webview. https://github.com/microsoft/vscode-mssql/issues/18246
     * We need to migrate any pending throttled updates to the new URI when a query runner URI is updated (ex: after a save as) to ensure the webview state stays in sync and updates are not lost.
     */
    private migrateThrottledUpdateUri(oldUri: string, newUri: string): void {
        const throttledUpdate = this._stateUpdateThrottles.get(oldUri);
        if (!throttledUpdate || oldUri === newUri) {
            return;
        }

        throttledUpdate.cancel();
        this._stateUpdateThrottles.delete(oldUri);
        this.scheduleThrottledUpdate(newUri);
    }

    public async updateQueryRunnerUri(oldUri: string, newUri: string): Promise<void> {
        if (oldUri === newUri) {
            return;
        }
        // A query can be saved over a file whose results the multi-results list kept after the
        // file closed. When the saved query has results, they replace those, so release them
        // first.
        if (
            this._queryResultsMap.has(oldUri) &&
            this.isInMultiResultsList(newUri) &&
            this._queryResultsMap.has(newUri)
        ) {
            // Its listeners update the state of the result at the URI, which becomes the saved
            // query's, so detach them now rather than when a cancelled query completes.
            this._queryResultsMap.get(newUri).listeners?.forEach((listener) => listener.dispose());
            await this.cleanupRunner(newUri);
            store.deleteUriState(newUri);
        }
        this.migrateThrottledUpdateUri(oldUri, newUri);

        // Keep the execution slot with the editor: the runner releases it under its new URI.
        const slot = this._queryExecutionInFlightUris.get(oldUri);
        if (slot !== undefined && oldUri !== newUri) {
            this._queryExecutionInFlightUris.delete(oldUri);
            this._queryExecutionInFlightUris.set(newUri, slot);
        }

        const queryRunnerState = this._queryResultsMap.get(oldUri);
        if (queryRunnerState) {
            queryRunnerState.queryRunner.updateQueryRunnerUri(oldUri, newUri);
            this._queryResultsMap.set(newUri, queryRunnerState);
            this._queryResultsMap.delete(oldUri);
        }

        this._queryResultWebviewController.updateUri(oldUri, newUri);

        this._liveQueryStatisticsStatuses = [
            ...new Set(
                this._liveQueryStatisticsStatuses.map((uri) => (uri === oldUri ? newUri : uri)),
            ),
        ];
        this.updateLiveQueryStatisticsContext();
        if (this._liveQueryStatisticsRuns.delete(oldUri)) {
            this._liveQueryStatisticsRuns.add(newUri);
        }
        const live = this._liveQueryStatistics.get(oldUri);
        if (live) {
            this._liveQueryStatistics.delete(oldUri);
            live.monitor.dispose();
            if (queryRunnerState) {
                this.createLiveQueryStatisticsMonitor(
                    newUri,
                    live.sessionId,
                    live,
                    live.monitor.closed,
                );
            }
        }
    }

    /**
     * Executed from the MainController when a text document (that already exists on disk) was
     * closed. If the query is in progress, it will be canceled. If there is a query at all,
     * the query will be disposed.
     * @param doc   The document that was closed
     */
    public async onDidCloseTextDocument(doc: vscode.TextDocument): Promise<void> {
        const closedDocumentUri = doc.uri.toString();

        for (let [key, _value] of this._queryResultsMap.entries()) {
            if (closedDocumentUri === key) {
                /**
                 * If the result is in a webview view, immediately dispose the runner
                 * For panel based results, and results listed in the multi-results view, we
                 * just cancel the query but keep the results available until the user closes
                 * them
                 */
                if (this.keepsResultsAfterDocumentClose(key)) {
                    await _value.queryRunner.cancel();
                    continue;
                }
                await this.cleanupRunner(key);
            }
        }

        this.stopLiveQueryStatistics(closedDocumentUri, LiveQueryStatisticsEndReason.Closed);
        this._liveQueryStatisticsRuns.delete(closedDocumentUri);
        if (this._liveQueryStatisticsStatuses.includes(closedDocumentUri)) {
            this._liveQueryStatisticsStatuses = this._liveQueryStatisticsStatuses.filter(
                (uri) => uri !== closedDocumentUri,
            );
            this.updateLiveQueryStatisticsContext();
        }

        if (this._actualPlanStatuses.includes(closedDocumentUri)) {
            this._actualPlanStatuses = this._actualPlanStatuses.filter(
                (uri) => uri !== closedDocumentUri,
            );
            this.updateActualPlanContext();
        }
    }

    /**
     * Updates the vscode context for the actual plan status.
     * this is used in the package.json to
     * know when to change the enabling/disabling icon
     */
    private updateActualPlanContext(): void {
        vscode.commands.executeCommand(
            "setContext",
            "mssql.executionPlan.urisWithActualPlanEnabled",
            Utils.toResourceContextValue(this._actualPlanStatuses),
        );
    }

    /**
     * Whether a result stays available after its editor closes, until the user closes it.
     */
    public keepsResultsAfterDocumentClose(uri: string): boolean {
        return this._queryResultWebviewController.hasPanel(uri) || this.isInMultiResultsList(uri);
    }

    public isInMultiResultsList(uri: string): boolean {
        return this._queryResultWebviewController.isInMultiResultsList(uri);
    }

    public async cleanupRunner(uri: string): Promise<void> {
        this.stopLiveQueryStatistics(uri, LiveQueryStatisticsEndReason.Closed);
        this._liveQueryStatisticsRuns.delete(uri);
        let queryRunnerState = this._queryResultsMap.get(uri);
        if (queryRunnerState) {
            // Clear any pending throttled state update for this URI
            const throttledUpdate = this._stateUpdateThrottles.get(uri);
            if (throttledUpdate) {
                throttledUpdate.cancel();
                this._stateUpdateThrottles.delete(uri);
            }
            if (queryRunnerState.queryRunner.isExecutingQuery) {
                // Cancelling does not release the query on the service, so release it once the
                // query reports completion. The service identifies queries by editor, so leave it
                // to a new run of the editor that started by then.
                const runner = queryRunnerState.queryRunner;
                const completionListener = runner.onComplete(() => {
                    completionListener.dispose();
                    queryRunnerState.listeners?.forEach((listener) => listener.dispose());
                    const currentRunner = this._queryResultsMap.get(uri)?.queryRunner;
                    if (!currentRunner || currentRunner === runner) {
                        void runner.dispose();
                    }
                });
                await this.cancelQuery(runner);
            } else {
                // We need to explicitly dispose the query
                void queryRunnerState.queryRunner.dispose();
                queryRunnerState.listeners?.forEach((listener) => listener.dispose());
            }
            this._queryResultsMap.delete(uri);
        }
    }

    public isLiveQueryStatisticsEnabled(uri: string): boolean {
        return (
            previewService.isFeatureEnabled(PreviewFeature.LiveQueryStatistics) &&
            this._liveQueryStatisticsStatuses.includes(uri)
        );
    }

    public onToggleLiveQueryStatistics(isEnable: boolean): void {
        if (isEnable && !previewService.isFeatureEnabled(PreviewFeature.LiveQueryStatistics)) {
            return;
        }
        const uri = Utils.getActiveTextEditorUri();
        if (!uri) {
            return;
        }
        this._liveQueryStatisticsStatuses = this._liveQueryStatisticsStatuses.filter(
            (statusUri) => statusUri !== uri,
        );
        if (isEnable) {
            this._liveQueryStatisticsStatuses.push(uri);
        }
        this.updateLiveQueryStatisticsContext();
    }

    private updateLiveQueryStatisticsPreview(): void {
        const isEnabled = previewService.isFeatureEnabled(PreviewFeature.LiveQueryStatistics);
        void vscode.commands.executeCommand(
            "setContext",
            "mssql.preview.liveQueryStatisticsEnabled",
            isEnabled,
        );
        if (!isEnabled) {
            this._liveQueryStatisticsRuns.clear();
            for (const uri of this._liveQueryStatistics.keys()) {
                this.stopLiveQueryStatistics(uri, LiveQueryStatisticsEndReason.PreviewDisabled, {
                    keepLastPlan: true,
                });
            }
        }
    }

    /**
     * Updates the context key that switches the editor toolbar between the enable and disable
     * live query statistics buttons.
     */
    private updateLiveQueryStatisticsContext(): void {
        void vscode.commands.executeCommand(
            "setContext",
            "mssql.executionPlan.urisWithLiveQueryStatisticsEnabled",
            Utils.toResourceContextValue(this._liveQueryStatisticsStatuses),
        );
    }

    private setLiveQueryStatisticsForRun(uri: string, isEnabled: boolean): void {
        this.stopLiveQueryStatistics(uri, LiveQueryStatisticsEndReason.Superseded);
        const runner = this._queryResultsMap.get(uri)?.queryRunner;
        if (runner) {
            runner.isLiveStatisticsRun = isEnabled;
        }
        if (isEnabled) {
            this._liveQueryStatisticsRuns.add(uri);
        } else {
            this._liveQueryStatisticsRuns.delete(uri);
        }
    }

    /** Starts monitoring the current batch, restarting if a reconnect changes its SPID. */
    private startLiveQueryStatistics(queryRunner: QueryRunner): void {
        const uri = queryRunner.uri;
        if (!this.isLiveQueryStatisticsEnabled(uri) || !this._liveQueryStatisticsRuns.has(uri)) {
            return;
        }
        const sessionId = Number(queryRunner.serverConnectionId);
        if (!Number.isInteger(sessionId) || sessionId <= 0) {
            // Without a monitor yet, stopping below has no run summary to send.
            if (!this._liveQueryStatistics.has(uri)) {
                new LiveQueryStatisticsRunTelemetry().send(
                    LiveQueryStatisticsEndReason.SessionUnavailable,
                    false,
                );
            }
            this.stopLiveQueryStatistics(uri, LiveQueryStatisticsEndReason.SessionUnavailable);
            this.addLiveQueryStatisticsMessage(
                uri,
                LocalizedConstants.msgLiveQueryStatisticsUnavailable,
            );
            return;
        }
        const previous = this._liveQueryStatistics.get(uri);
        if (previous?.sessionId === sessionId) {
            return;
        }
        previous?.monitor.dispose();
        this.createLiveQueryStatisticsMonitor(uri, sessionId, previous);
    }

    private createLiveQueryStatisticsMonitor(
        uri: string,
        sessionId: number,
        previous?: {
            hasShownPlan: boolean;
            readCount: number;
            runTelemetry: LiveQueryStatisticsRunTelemetry;
        },
        after?: Promise<void>,
    ): void {
        const monitor = new LiveQueryStatisticsMonitor(uri, sessionId, {
            onPlans: (graphs) => {
                if (this._liveQueryStatistics.get(uri)?.monitor === monitor) {
                    this.showLivePlans(uri, graphs);
                }
            },
            onEmptyRead: () => {
                const live = this._liveQueryStatistics.get(uri);
                if (live?.monitor === monitor) {
                    live.runTelemetry.recordEmptyRead();
                }
            },
            onError: (message) => {
                if (this._liveQueryStatistics.get(uri)?.monitor !== monitor) {
                    return;
                }
                this.stopLiveQueryStatistics(uri, LiveQueryStatisticsEndReason.MonitorError);
                this.addLiveQueryStatisticsMessage(
                    uri,
                    LocalizedConstants.msgLiveQueryStatisticsStopped(message),
                );
            },
        });
        this._liveQueryStatistics.set(uri, {
            monitor,
            sessionId,
            hasShownPlan: previous?.hasShownPlan ?? false,
            readCount: previous?.readCount ?? 0,
            runTelemetry: previous?.runTelemetry ?? new LiveQueryStatisticsRunTelemetry(),
        });
        monitor.start(after);
    }

    /**
     * Shows the in-flight plans after the finished plans of the run, replacing the previous read.
     */
    private showLivePlans(uri: string, graphs: ExecutionPlanGraph[]): void {
        const live = this._liveQueryStatistics.get(uri);
        const state = this._queryResultWebviewController.getQueryResultState(uri);
        if (!live || !state) {
            return;
        }
        live.readCount++;
        live.runTelemetry.recordPlans(graphs);
        const batchQuery = this._queryResultsMap.get(uri)?.queryRunner.currentBatchQuery;

        const executionPlanGraphs = [
            ...(state.executionPlanState.executionPlanGraphs ?? []).filter(
                (graph) => !graph.isLive,
            ),
            ...graphs.map((graph) => ({
                ...graph,
                query: graph.query || batchQuery || "",
                isLive: true,
                liveRefreshId: live.readCount,
            })),
        ];
        state.isExecutionPlan = true;
        state.executionPlanState = {
            ...state.executionPlanState,
            executionPlanGraphs,
            loadState: ApiStatus.Loaded,
            totalCost: executionPlanGraphs.reduce(
                (acc, graph) => acc + graph.root.cost + graph.root.subTreeCost,
                0,
            ),
            xmlPlans: state.executionPlanState.xmlPlans ?? {},
        };
        // Open the plan once per run, so a user who switches tabs isn't pulled back every second
        if (!live.hasShownPlan) {
            live.hasShownPlan = true;
            state.tabStates.resultPaneTab = QueryResultPaneTabs.ExecutionPlan;
        }
        this.updateWebviewState(uri, state);
    }

    /**
     * Stops polling. The in-flight plans are removed, since the run's actual plans replace them,
     * unless keepLastPlan keeps them as the last state read.
     */
    private stopLiveQueryStatistics(
        uri: string,
        endReason: LiveQueryStatisticsEndReason,
        options?: { keepLastPlan?: boolean },
    ): void {
        this._liveQueryStatisticsRuns.delete(uri);
        const live = this._liveQueryStatistics.get(uri);
        if (!live) {
            return;
        }
        live.monitor.dispose();
        this._liveQueryStatistics.delete(uri);

        const state = this._queryResultWebviewController.getQueryResultState(uri);
        live.runTelemetry.send(
            endReason,
            state?.tabStates?.resultPaneTab === QueryResultPaneTabs.ExecutionPlan,
        );
        const graphs = state?.executionPlanState?.executionPlanGraphs;
        if (graphs?.some((graph) => graph.isLive)) {
            state.executionPlanState = {
                ...state.executionPlanState,
                executionPlanGraphs: options?.keepLastPlan
                    ? graphs.map((graph) => (graph.isLive ? { ...graph, isLive: false } : graph))
                    : graphs.filter((graph) => !graph.isLive),
            };
            this.updateWebviewState(uri, state);
        }
    }

    private addLiveQueryStatisticsMessage(uri: string, message: string): void {
        const state = this._queryResultWebviewController.getQueryResultState(uri);
        if (!state) {
            return;
        }
        state.messages.push({
            message,
            isError: false,
            time: new Date().toLocaleTimeString(),
        });
        state.tabStates.resultPaneTab = QueryResultPaneTabs.Messages;
        this.scheduleThrottledUpdate(uri);
    }

    public onToggleActualPlan(isEnable: boolean): void {
        const uri = Utils.getActiveTextEditorUri();
        let actualPlanStatuses = this._actualPlanStatuses;

        // adds the current uri to the list of uris with actual plan enabled
        // or removes the uri if the user is disabling it
        if (isEnable && !actualPlanStatuses.includes(uri)) {
            actualPlanStatuses.push(uri);
        } else {
            this._actualPlanStatuses = actualPlanStatuses.filter((statusUri) => statusUri != uri);
        }

        this.updateActualPlanContext();
    }

    /**
     * Open a xml/json link - Opens the content in a new editor pane
     */
    public openLink(content: string, columnName: string, linkType: string): void {
        if (linkType === "xml") {
            try {
                content = pd.xml(content);
            } catch {
                // If Xml fails to parse, fall back on original Xml content
            }
        } else if (linkType === "json") {
            let jsonContent: string = undefined;
            try {
                jsonContent = JSON.parse(content);
            } catch {
                // If Json fails to parse, fall back on original Json content
            }
            if (jsonContent) {
                // If Json content was valid and parsed, pretty print content to a string
                content = JSON.stringify(jsonContent, undefined, 4);
            }
        }

        vscode.workspace.openTextDocument({ language: linkType }).then(
            (doc: vscode.TextDocument) => {
                vscode.window.showTextDocument(doc, 2, false).then(
                    (editor) => {
                        editor
                            .edit((edit) => {
                                edit.insert(new vscode.Position(0, 0), content);
                            })
                            .then((result) => {
                                if (!result) {
                                    vscode.window.showErrorMessage(
                                        LocalizedConstants.msgCannotOpenContent,
                                    );
                                }
                            });
                    },
                    (error) => {
                        vscode.window.showErrorMessage(getErrorMessage(error));
                    },
                );
            },
            (error) => {
                vscode.window.showErrorMessage(getErrorMessage(error));
            },
        );
    }

    /**
     * Return the query for a file uri
     */
    public getQueryRunner(uri: string): QueryRunner {
        if (this._queryResultsMap.has(uri)) {
            return this._queryResultsMap.get(uri).queryRunner;
        } else {
            return undefined;
        }
    }

    /**
     * Reveals the results grid in either webview panel or webview view.
     * @param uri
     */
    public revealQueryResult(uri: string, notFoundBehavior: "throw" | "emptyPanel"): void {
        const openInNewTabConfig = isOpenQueryResultsInTabByDefaultEnabled();

        if (openInNewTabConfig) {
            this._queryResultWebviewController.revealPanel(uri);
            return;
        }

        const hasState = this._queryResultWebviewController.hasQueryResultState(uri);
        if (notFoundBehavior === "throw" && !hasState) {
            // Throw error and emit telemetry when the state is missing.
            this._queryResultWebviewController.getQueryResultState(uri);
        }

        const shouldFocus =
            (notFoundBehavior === "emptyPanel" && !hasState) ||
            (hasState && !this._queryResultWebviewController.hasPanel(uri));

        if (shouldFocus) {
            if (hasState) {
                this._queryResultWebviewController.focusMultiResult(uri);
            }
            vscode.commands.executeCommand("queryResult.focus", {
                preserveFocus: true,
            });
        } else {
            this._queryResultWebviewController.revealPanel(uri);
        }
    }

    /**
     * Sets SQLCMD mode on the editor's query runner, if one exists. Editors without a query runner
     * pick up their SQLCMD mode from the status view when their runner is created.
     * @param uri URI of the editor
     * @param sqlCmdMode the editor's new SQLCMD mode
     */
    public setSqlCmdMode(uri: string, sqlCmdMode: Constants.SqlCmdMode): void {
        const queryRunner = this.getQueryRunner(uri);
        if (queryRunner) {
            SqlOutputContentProvider.applySqlCmdMode(queryRunner, sqlCmdMode);
        }
    }

    // PRIVATE HELPERS /////////////////////////////////////////////////////

    /**
     * Sets the query runner's SQLCMD execution flags to match the editor's SQLCMD mode.
     */
    private static applySqlCmdMode(
        queryRunner: QueryRunner,
        sqlCmdMode: Constants.SqlCmdMode,
    ): void {
        queryRunner.isSqlCmd = sqlCmdMode === Constants.SqlCmdMode.On;
        queryRunner.autoDetectSqlCmd = sqlCmdMode === Constants.SqlCmdMode.Auto;
    }

    /**
     * Returns which column should be used for a new result pane
     * @return ViewColumn to be used
     * public for testing purposes
     */
    public newResultPaneViewColumn(queryUri: string): vscode.ViewColumn {
        // Find configuration options
        let config = vscode.workspace.getConfiguration(
            Constants.extensionConfigSectionName,
            vscode.Uri.parse(queryUri),
        );
        let splitPaneSelection = config.get<string>(Constants.configSplitPaneSelection);
        let viewColumn: vscode.ViewColumn;

        switch (splitPaneSelection) {
            case "current":
                viewColumn = vscode.window.activeTextEditor?.viewColumn ?? vscode.ViewColumn.One;
                break;
            case "end":
                viewColumn = vscode.ViewColumn.Three;
                break;
            // default case where splitPaneSelection is next or anything else
            default:
                if (vscode.window.activeTextEditor.viewColumn === vscode.ViewColumn.One) {
                    viewColumn = vscode.ViewColumn.Two;
                } else {
                    viewColumn = vscode.ViewColumn.Three;
                }
        }

        return viewColumn;
    }

    get getResultsMap(): Map<string, QueryRunnerState> {
        return this._queryResultsMap;
    }

    set setResultsMap(setMap: Map<string, QueryRunnerState>) {
        this._queryResultsMap = setMap;
    }

    private updateWebviewState(uri: string, state: qr.QueryResultWebviewState): void {
        const activeEditorUri: string = vscode.window.activeTextEditor?.document.uri.toString();
        // Update the state in cache first.
        this._queryResultWebviewController.setQueryResultState(uri, state);
        // Set the state to the right webview.
        if (this._queryResultWebviewController.hasPanel(uri)) {
            this._queryResultWebviewController.updatePanelState(uri);
        } else if (this._queryResultWebviewController.isMultiResultsActive) {
            this._queryResultWebviewController.updateMultiResult(uri);
        } else {
            /**
             * If the user is working on some other editor, do not display the results
             * in the webview view.
             */
            if (activeEditorUri === uri) {
                this._queryResultWebviewController.state = state;
            }
        }
    }
}
