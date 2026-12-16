/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as l10n from "@vscode/l10n";
import type { ConfigurableKeyCommandId } from "../../sharedInterfaces/shortcutsConfiguration";
import { WebviewAction } from "../../sharedInterfaces/webview";

export class LocConstants {
    public get queryStudioCore() {
        return {
            mSSQLInlineSQLCompletionAccepted: l10n.t("MSSQL inline SQL completion accepted"),
            pinThisResultSetToAReadOnly: l10n.t("Pin this result set to a read-only tab"),
            pinResultSet: l10n.t("Pin result set"),
            pRODUCTIONConnectionModificationsWillAskForConfirmation: l10n.t(
                "PRODUCTION connection — modifications will ask for confirmation",
            ),
            synchronizeBeforeActionFailed: l10n.t(
                "Could not synchronize editor changes. Try again before saving or running the query.",
            ),
            results: l10n.t("Results"),
            messages: l10n.t("Messages"),
            queryPlan: l10n.t("Query Plan"),
            queryStudioToolbar: l10n.t("Query Studio toolbar"),
            changeConnection: l10n.t("Change connection"),
            connectToASQLServer: l10n.t("Connect to a SQL Server"),
            change: l10n.t("Change"),
            connect: l10n.t("Connect"),
            moreConnectionCommands: l10n.t("More connection commands"),
            disconnect: l10n.t("Disconnect"),
            changeDatabase: l10n.t("Change database"),
            connectFirst: l10n.t("Connect first"),
            loading: l10n.t("Loading…"),
            executeF5CtrlE: l10n.t("Execute (F5 / Ctrl+E)"),
            execute: l10n.t("Execute"),
            cancelExecutingQueryAltB: l10n.t("Cancel executing query (Alt+B)"),
            parseSyntaxCheckOnly: l10n.t("Parse (syntax check only)"),
            displayEstimatedExecutionPlan: l10n.t("Display estimated execution plan"),
            includeActualExecutionPlanAppliesToNextExecute: l10n.t(
                "Include actual execution plan (applies to next execute)",
            ),
            toggleSQLCMDModeSetvarConnectROnError: l10n.t(
                "Toggle SQLCMD mode (:setvar, :connect, :r, :on error, $(variables))",
            ),
            sQLCMD: l10n.t("SQLCMD"),
            toggleResultsPaneCtrlR: l10n.t("Toggle results pane (Ctrl+R)"),
            traceRecordingDigests: l10n.t("Trace: recording digests"),
            pinAllResultsToAReadOnlyTab: l10n.t(
                "Pin all results to a read-only tab that survives reruns",
            ),
            pinAllResults: l10n.t("Pin all results"),
            switchToGridView: l10n.t("Switch to Grid View"),
            switchToTextView: l10n.t("Switch to Text View"),
            openInNewTab: l10n.t("Open in New Tab"),
            openQueryPlanInNewTab: l10n.t("Open query plan in new tab"),
            restoreEditorAndResultsSplit: l10n.t("Restore editor and results split"),
            maximizeResultsPane: l10n.t("Maximize results pane"),
            streaming: l10n.t("streaming…"),
            wARNINGPRODUCTION: l10n.t("WARNING: PRODUCTION"),
            sQLCMDModeIsOn: l10n.t("SQLCMD mode is on"),
            valueOpenTransactionSOnThisSessionCOMMIT: (value0: string) =>
                l10n.t(
                    "{0} open transaction(s) on this session — COMMIT or ROLLBACK, or they roll back on disconnect",
                    value0,
                ),
            tRAN: l10n.t("TRAN ("),
            serverProcessId: l10n.t("Server process id"),
            sPID: l10n.t("SPID"),
            ln: l10n.t("Ln"),
            col: l10n.t(", Col"),
            loadingResultsView: l10n.t("Loading results view…"),
            couldNotBeRendered: (label: string) => l10n.t("{0} could not be rendered.", label),
            pinnedResults: l10n.t("Pinned Results"),
            textViewWaitingForResults: l10n.t(
                "Text output updates when each result set finishes loading.",
            ),
            retryValue: (value0: string) => l10n.t("Retry {0}", value0),
            result: l10n.t("Result"),
            truncatedValue: (value0: string) => l10n.t(" · truncated ({0})", value0),
            streaming2: l10n.t(" · streaming…"),
            openInTheExecutionPlanViewer: l10n.t("Open in the execution plan viewer"),
            openExecutionPlan: l10n.t("Open execution plan"),
            restoreTheStackedResultsView: l10n.t("Restore the stacked results view"),
            maximizeThisGridToFillTheResultsPane: l10n.t(
                "Maximize this grid to fill the results pane",
            ),
            restoreStackedView: l10n.t("Restore stacked view"),
            maximizeGrid: l10n.t("Maximize grid"),
            scrollToLoad: l10n.t("— scroll to load"),
            goToLineValue: (value0: string) => l10n.t("Go to line {0}", value0),
            copyAllMessages: l10n.t("Copy all messages"),
            copyAll: l10n.t("Copy All"),
            noMessages: l10n.t("No messages."),
            loadingPinnedResults: l10n.t("Loading pinned results…"),
            thesePinnedResultsAreNoLongerAvailable: l10n.t(
                "These pinned results are no longer available",
            ),
            pinnedResultsLiveInMemoryForThisWindow: l10n.t(
                "Pinned results live in memory for this window session. They are released when the tab closes, when the window reloads, or when the retention limit or time-to-live is reached. Re-run the query and pin the results again.",
            ),
            resultSet: l10n.t("result set"),
            pinnedValue: (value0: string) => l10n.t(" · pinned {0}", value0),
            readOnly: l10n.t("· read-only"),
            resultsValue: (value0: string) => l10n.t("Results{0}", value0),
            messagesValue: (value0: string) => l10n.t("Messages{0}", value0),
            loadingMessages: l10n.t("Loading messages…"),
            loadingPlanView: l10n.t("Loading plan view…"),
            couldNotStartTheRun: l10n.t("Could not start the run."),
            couldNotSwitchDatabase: l10n.t("Could not switch database."),
            executionPlanCouldNotBeLoaded: l10n.t("Execution plan could not be loaded."),
            database: l10n.t("Database"),
            readyNotConnected: l10n.t("Ready — not connected"),
            value0Ms: (value0: string) => l10n.t("{0}ms", value0),
            queryResults: l10n.t("Query results"),
        };
    }

    private static _instance = new LocConstants();
    private constructor() {}

    public static getInstance(): LocConstants {
        return LocConstants._instance;
    }

    public static createInstance(): void {
        LocConstants._instance = new LocConstants();
    }

    public get inlineCompletionDebug() {
        return {
            detailText1: l10n.t("Queued for replay..."),
            detailText2: (value0: string) => l10n.t("Skipped{0}", value0),
            detailText3: l10n.t("selecting model"),
            detailText4: l10n.t("checking model access"),
            detailText5: l10n.t("building schema context"),
            detailText6: l10n.t("counting input tokens"),
            detailText7: l10n.t("counting trimmed input tokens"),
            detailText8: l10n.t("waiting for model response"),
            detailText9: l10n.t("reading model response"),
            detailText10: l10n.t("counting output tokens"),
            detailText11: l10n.t("not saved yet"),
            detailText12: l10n.t(
                "Event detail is no longer available (dropped from the live ring).",
            ),
            detailText13: l10n.t("Couldn't load event detail — select the event again to retry."),
            detailText14: l10n.t("Event"),
            detailText15: l10n.t("Time"),
            detailText16: l10n.t("Document"),
            detailText17: (value0: string, value1: string, value2: string) =>
                l10n.t("{0} | Ln {1}, Col {2}", value0, value1, value2),
            detailText18: l10n.t("Trigger"),
            detailText19: l10n.t("Mode"),
            detailText20: (value0: string, value1: string) =>
                l10n.t("{0} | intentMode={1}", value0, value1),
            detailText21: l10n.t("Model"),
            detailText22: l10n.t("Result"),
            detailText23: l10n.t("Latency"),
            detailText24: l10n.t("Tokens"),
            detailText25: (value0: string, value1: string) =>
                l10n.t("in={0} | out={1}", value0, value1),
            detailText26: l10n.t("LM Request"),
            detailText27: l10n.t("Schema"),
            detailText28: (value0: string, value1: string, value2: string) =>
                l10n.t("{0} objs | system={1} | fks={2}", value0, value1, value2),
            detailText29: l10n.t("stripped fences"),
            detailText30: l10n.t("removed echoed line prefix"),
            detailText31: l10n.t("trimmed host-only text"),
            detailText32: l10n.t("truncated at completion limit"),
            detailText33: (value0: string) => l10n.t("{0} ms", value0),
            detailText34: (value0: string) => l10n.t("{0} ms (pending)", value0),
            detailText35: l10n.t("in flight"),
            detailText36: (value0: string) => l10n.t("cell {0}", value0),
            detailText37: (value0: string) => l10n.t("src {0}", value0),
            detailText38: l10n.t("Captured schema"),
            detailText39: (value0: string) => l10n.t("{0}ms", value0),
            detailText40: (value0: string) => l10n.t("{0}s", value0),
            detailText41: (value0: string, value1: string) => l10n.t("{0}m {1}s", value0, value1),
            detailText42: (value0: string) => l10n.t("{0}s ago", value0),
            detailText43: (value0: string) => l10n.t("{0}m ago", value0),
            detailText44: l10n.t("Maximum schemas listed in the prompt-ready context."),
            detailText45: l10n.t("Maximum detailed table entries after relevance ranking."),
            detailText46: l10n.t("Maximum detailed view entries after relevance ranking."),
            detailText47: l10n.t("Maximum detailed procedure and function entries."),
            detailText48: l10n.t("Maximum columns emitted for each detailed table or view."),
            detailText49: l10n.t("Maximum foreign keys kept for each detailed table."),
            detailText50: l10n.t("Additional table names shown without column details."),
            detailText51: l10n.t("Additional view names shown without column details."),
            detailText52: l10n.t("Additional routine names shown without parameter details."),
            detailText53: l10n.t("Maximum system catalog and DMV objects shown."),
            detailText54: l10n.t("Maximum extracted SQL/name terms used for relevance scoring."),
            detailText55: l10n.t("Maximum parameters emitted for each detailed routine."),
            detailText56: l10n.t(
                "Object count at or below which small-schema expansion can include more detail.",
            ),
            detailText57: l10n.t("Object count where large-schema compaction starts."),
            detailText58: l10n.t("Object count where inventory-first outlier safeguards kick in."),
            detailText59: l10n.t(
                "Hard character budget for formatted schema context before degradation.",
            ),
            detailText60: l10n.t(
                "Optional token budget for formatted schema context before degradation.",
            ),
            detailText61: l10n.t(
                "How long fetched schema metadata remains cached for this connection.",
            ),
            detailText62: l10n.t("Custom"),
            detailText63: l10n.t("Balanced (default)"),
            detailText64: l10n.t("Session-only debug settings"),
            detailText65: l10n.t("Schema context budget"),
            detailText66: l10n.t("Shape"),
            detailText67: l10n.t("Column representation"),
            detailText68: l10n.t(
                "Controls whether columns are names only, types without nullability, or verbose definitions.",
            ),
            detailText69: l10n.t(
                "Promotes directly or indirectly related foreign-key tables into detailed context.",
            ),
            detailText70: l10n.t("Include routines"),
            detailText71: l10n.t(
                "Includes procedures and scalar/table-valued functions in the schema context.",
            ),
            detailText72: l10n.t("Recency bias"),
            detailText73: l10n.t(
                "Weights terms near the cursor more strongly during schema ranking.",
            ),
            detailText74: l10n.t("Size adaptivity"),
            detailText75: l10n.t("Adaptive"),
            detailText76: l10n.t("Changes strategy for small, medium, large, and outlier schemas."),
            detailText77: l10n.t("Caps"),
            detailText78: l10n.t("Prompt budgets"),
            detailText79: l10n.t("Weights"),
            detailText80: l10n.t("Default schema weight"),
            detailText81: l10n.t("Adds relevance to objects in the connection default schema."),
            detailText82: (value0: string) => l10n.t("Column-name relevance {0}", value0),
            detailText83: l10n.t("Multiplier for matches between query terms and column names."),
            detailText84: l10n.t("Cache"),
            detailText85: l10n.t("Prompt assembly"),
            detailText86: l10n.t("Message order"),
            detailText87: l10n.t("Orders the rules and data messages sent to the language model."),
            detailText88: l10n.t("Schema channel"),
            detailText89: l10n.t(
                "Places schema context inside the data message or in its own message.",
            ),
            detailText90: l10n.t("Continuation"),
            detailText91: l10n.t("Intent"),
            detailText92: l10n.t("Sessions"),
            detailText93: l10n.t("Filename"),
            detailText94: l10n.t("Source"),
            detailText95: l10n.t("Saved"),
            detailText96: l10n.t("Events"),
            detailText97: l10n.t("Size"),
            detailText98: l10n.t("Profile"),
            detailText99: l10n.t("Schema"),
            detailText100: l10n.t("Replay"),
            detailText101: (value0: string) =>
                l10n.t("{0} (right-click to add to replay trace)", value0),
            detailText102: l10n.t("model x profile x schema"),
            detailText103: (
                value0: string,
                value1: string,
                value2: string,
                value3: string,
                value4: string,
                value5: string,
            ) =>
                l10n.t(
                    "{0}: {1} / {2} = {3}/{4} · cohort: {5}",
                    value0,
                    value1,
                    value2,
                    value3,
                    value4,
                    value5,
                ),
            detailText104: l10n.t("Group"),
            detailText105: (value0: string) => l10n.t("{0} ms", value0),
            detailText106: l10n.t("No events"),
            detailText107: (value0: string) => l10n.t("{0} ms", value0),
            detailText108: l10n.t(
                "Journal-backed capture session from the local observability store (read-only; retention owns deletion)",
            ),
            detailText109: l10n.t("Trace file added explicitly"),
            detailText110: l10n.t("Trace file from the configured trace folder"),
            detailText111: (value0: string) => l10n.t("{0} MB", value0),
            detailText112: (value0: string) => l10n.t("{0} KB", value0),
            detailText113: (value0: string) => l10n.t("{0}s", value0),
            detailText114: (value0: string) => l10n.t("{0}ms", value0),
            detailText115: (value0: string) => l10n.t("{0}M", value0),
            detailText116: (value0: string) => l10n.t("{0}k", value0),
            cancellingWaitingForTheActiveItem: l10n.t("Cancelling — waiting for the active item…"),
            schemasCapturedAxisDisabled: l10n.t("Schemas · captured (axis disabled)"),
            selectAtLeastOneProfileAndSchema: l10n.t("Select at least one profile and schema."),
            configModelProfileSchema: l10n.t("Config (model · profile · schema)"),
            promptPreview: l10n.t("Prompt preview"),
            snapshot: l10n.t("snapshot"),
            override: l10n.t("override"),
            defaultLiveModel: l10n.t("Default live model"),
            clearOverride: l10n.t("Clear override"),
            useLiveSettings: l10n.t("Use live settings"),
            capturedSnapshotReadOnly: l10n.t("Captured snapshot (read-only)"),
            rulesThenData: l10n.t("Rules then data"),
            inlineWithData: l10n.t("Inline with data"),
            dataThenRules: l10n.t("Data then rules"),
            separateMessage: l10n.t("Separate message"),
            exportCSV: l10n.t("Export CSV"),
            aICompletionsEnabledOpenAConnectedSql: l10n.t(
                "AI completions enabled — open a connected .sql editor and start typing.",
            ),
            settingsSavedReloadTheVSCodeWindow: l10n.t(
                "Settings saved. Reload the VS Code window to activate AI completions.",
            ),
            aICompletionsDisabled: l10n.t("AI completions disabled."),
            completions: l10n.t("Completions"),
            enablement: l10n.t("Enablement"),
            profile: l10n.t("profile"),
            model: l10n.t("· model"),
            vendors: l10n.t("· vendors"),
            diagnostics: l10n.t("· diagnostics"),
            traceCapture: l10n.t("· trace capture"),
            disableAICompletions: l10n.t("Disable AI completions"),
            enableAICompletions: l10n.t("✦ Enable AI completions"),
            fullFidelityPromptsResponsesSchemaContextReplay: l10n.t(
                "Full fidelity: prompts, responses, schema context, replay",
            ),
            enableWrites: l10n.t("Enable writes"),
            andQuietsGitHubCopilotForSQL: l10n.t("and quiets GitHub Copilot for SQL ("),
            githubCopilotEnableSqlFalse: l10n.t("github.copilot.enable.sql = false"),
            reloadIsRequiredAfterFirstEnablementCompletions: l10n.t(
                '). Reload is required after first enablement. Completions also need a language model (GitHub Copilot Chat, or an SDK provider + API key via the "Set … API Key" commands) and a connected .sql editor for schema context.',
            ),
            loading: l10n.t("loading…"),
            loadingDebugTools: l10n.t("loading debug tools…"),
            liveActivitySubstrateRedacted: l10n.t("Live activity (substrate, redacted)"),
            noCompletionActivityInThisSource: l10n.t("No completion activity in this source"),
            time: l10n.t("time"),
            type: l10n.t("type"),
            status: l10n.t("status"),
            triggerStage: l10n.t("trigger/stage"),
            result: l10n.t("result"),
            latency: l10n.t("latency"),
            value0Ms: (value0: string) => l10n.t("{0}ms", value0),
            value0Traces1Events: (value0: string, value1: string) =>
                l10n.t("{0} traces · {1} events", value0, value1),
            value0IncludedTraceFiles1IncludedEvents: (value0: string, value1: string) =>
                l10n.t("{0} included trace files, {1} included events", value0, value1),
            traceFolderIsScannedWhenTheSessions: l10n.t(
                "Trace folder is scanned when the Sessions tab is opened.",
            ),
            live: l10n.t("Live"),
            sessions: l10n.t("Sessions"),
            vscodeMssqlCopilotCompletionDebug: l10n.t("vscode-mssql · copilot-completion-debug"),
            close: l10n.t("Close"),
            customSystemPrompt: l10n.t("Custom system prompt"),
            storedInWorkspaceStateMementoInternalTestingOnly: l10n.t(
                "Stored in workspaceState memento | internal testing only | takes effect on next completion",
            ),
            placeholders: l10n.t("Placeholders:"),
            inferredSystemQuery: l10n.t("{{inferredSystemQuery}}"),
            intentMode: l10n.t("{{intentMode}}"),
            schemaContext: l10n.t("{{schemaContext}}"),
            linePrefix: l10n.t("{{linePrefix}}"),
            statementPrefix: l10n.t("{{statementPrefix}}"),
            charsLastSaved: l10n.t("chars | last saved"),
            resetToDefault: l10n.t("Reset to default"),
            cancel: l10n.t("Cancel"),
            saveAmpUseCustom: l10n.t("Save & use custom"),
            selectAnEventToInspectItsPrompt: l10n.t(
                "Select an event to inspect its prompt and response.",
            ),
            loading2: l10n.t("Loading …"),
            summary: l10n.t("Summary"),
            systemPrompt: l10n.t("System Prompt"),
            userPrompt: l10n.t("User Prompt"),
            rawResponse: l10n.t("Raw Response"),
            sanitized: l10n.t("Sanitized"),
            schemaContext2: l10n.t("Schema Context"),
            localsDump: l10n.t("Locals Dump"),
            telemetry: l10n.t("Telemetry"),
            copy: l10n.t("Copy"),
            userText: l10n.t("User text"),
            sanitizedResponse: l10n.t("Sanitized response"),
            noNotableSanitizationChanges: l10n.t("No notable sanitization changes."),
            notSentUnsentInput0: (value0: string) => l10n.t("not sent | unsent input={0}", value0),
            notSent: l10n.t("not sent"),
            family0: (value0: string) => l10n.t(", family={0}", value0),
            time2: l10n.t("Time"),
            document: l10n.t("Document"),
            lnCol: l10n.t("Ln:Col"),
            trigger: l10n.t("Trigger"),
            mode: l10n.t("Mode"),
            queued0: (value0: string) => l10n.t("queued {0}", value0),
            model2: l10n.t("Model"),
            latency2: l10n.t("Latency"),
            value0Ms2: (value0: string) => l10n.t("{0} ms", value0),
            inOut: l10n.t("In/Out"),
            result2: l10n.t("Result"),
            infoSanitizedCompletion: l10n.t("Info (sanitized completion)"),
            copyID: l10n.t("Copy ID"),
            copyAsJSON: l10n.t("Copy as JSON"),
            copyPrompt: l10n.t("Copy prompt"),
            copyRawResponse: l10n.t("Copy raw response"),
            copySanitizedResponse: l10n.t("Copy sanitized response"),
            replayThisEvent: l10n.t("Replay this event"),
            addToReplayTrace: l10n.t("Add to Replay Trace"),
            replayCancelling01: (value0: string, value1: string) =>
                l10n.t("Replay cancelling {0}/{1}", value0, value1),
            replayRunning01: (value0: string, value1: string) =>
                l10n.t("Replay running {0}/{1}", value0, value1),
            replay: l10n.t("Replay"),
            openTheReplayTraceBuilderWhileThe: l10n.t(
                "Open the replay trace builder while the current run continues",
            ),
            openTheReplayTraceBuilder: l10n.t("Open the replay trace builder"),
            addEventsToTheReplayTraceFirst: l10n.t("Add events to the replay trace first"),
            back: l10n.t("Back"),
            runConfigMatrix: l10n.t("Run config matrix"),
            replayTraceBuilder: l10n.t("Replay Trace Builder"),
            value0EventsXSelectedConfigs: (value0: string) =>
                l10n.t("{0} events x selected configs", value0),
            value0EventsEst1SequentialAtAvg: (value0: string, value1: string, value2: string) =>
                l10n.t("{0} events · est. {1} sequential at avg {2}/event", value0, value1, value2),
            profiles0Selected: (value0: string) => l10n.t("Profiles · {0} selected", value0),
            schemas0Selected: (value0: string) => l10n.t("Schemas · {0} selected", value0),
            totalCompletions: l10n.t("Total completions"),
            estSequential: l10n.t("Est. sequential"),
            matrixCells: l10n.t("Matrix cells"),
            profilesX: l10n.t("profiles x"),
            value0Schemas: (value0: string) => l10n.t("{0} schemas", value0),
            capturedSchema: l10n.t("captured schema"),
            x: l10n.t("x"),
            events: l10n.t("events ="),
            mode2: l10n.t("· mode"),
            over100Completions: l10n.t(" · over 100 completions"),
            executionOrder: l10n.t("Execution order"),
            cell: l10n.t("cell"),
            events1: l10n.t("events 1.."),
            matrixRunsIgnorePerRowCartOverrides: l10n.t(
                "Matrix runs ignore per-row cart overrides; the matrix cell profile and schema win. Resulting events are tagged with replayTraceId, replayRunId, replayMatrixCellId, and replaySourceEventId.",
            ),
            runQueuesImmediatelyIntoLiveAndExecutes: l10n.t(
                "Run queues immediately into Live and executes sequentially.",
            ),
            startAnyway0: (value0: string) => l10n.t("Start anyway · {0}", value0),
            startMatrixRun0: (value0: string) => l10n.t("Start matrix run · {0}", value0),
            whenRequiredCurrentSchemaIsUnavailableFall: l10n.t(
                "When required current schema is unavailable, fall back to the captured schema context (recorded as explicitFallback). Unchecked: those items are blocked.",
            ),
            capturedFallback: l10n.t("Captured fallback"),
            anotherRunIsActiveQueueControlsAre: l10n.t(
                "Another run is active; queue controls are paused.",
            ),
            queueEveryRowWithCurrentToolbarSettings: l10n.t(
                "Queue every row with current toolbar settings. Row settings stay unchanged.",
            ),
            useLive: l10n.t("Use live"),
            reverseOrder: l10n.t("Reverse order"),
            clearAll: l10n.t("Clear all"),
            source: l10n.t("Source"),
            state: l10n.t("State"),
            actions: l10n.t("Actions"),
            editConfigRow: l10n.t("Edit config · row"),
            useLive2: l10n.t("use live"),
            captured0: (value0: string) => l10n.t("Captured ({0})", value0),
            profile2: l10n.t("Profile"),
            schema: l10n.t("Schema"),
            remove: l10n.t("Remove"),
            apply: l10n.t("Apply"),
            rightClickCompletedEventsInLiveOr: l10n.t(
                "Right-click completed events in Live or Sessions and add them to the replay trace.",
            ),
            snapshotAddTimeConfigOverrideRowConfig: l10n.t(
                "Snapshot = add-time config · Override = row config · Live = current toolbar.",
            ),
            runTheCartAcrossAProfileX: l10n.t(
                "Run the cart across a profile x schema config matrix.",
            ),
            matrix: l10n.t("Matrix..."),
            queue: l10n.t("Queue"),
            oK: l10n.t("OK"),
            moveUp: l10n.t("Move up"),
            up: l10n.t("Up"),
            moveDown: l10n.t("Move down"),
            down: l10n.t("Down"),
            tight: l10n.t("Tight"),
            smallestPromptFootprintFavorsTheMostRelevant: l10n.t(
                "Smallest prompt footprint; favors the most relevant objects.",
            ),
            balancedDefault: l10n.t("Balanced (default)"),
            defaultSchemaBudgetCloseToProductionBehavior: l10n.t(
                "Default schema budget close to production behavior.",
            ),
            generous: l10n.t("Generous"),
            moreObjectsColumnsRoutinesAndTwoHop: l10n.t(
                "More objects, columns, routines, and two-hop FK expansion.",
            ),
            unlimited: l10n.t("Unlimited"),
            veryBroadContextForStressTestingLarge: l10n.t(
                "Very broad context for stress testing large prompt windows.",
            ),
            custom: l10n.t("Custom"),
            sessionOnlySchemaContextOverridesFromThe: l10n.t(
                "Session-only schema context overrides from the controls below.",
            ),
            schemas: l10n.t("Schemas"),
            tables: l10n.t("Tables"),
            views: l10n.t("Views"),
            routines: l10n.t("Routines"),
            colsObject: l10n.t("Cols/object"),
            fKsObject: l10n.t("FKs/object"),
            tableInventory: l10n.t("Table inventory"),
            viewInventory: l10n.t("View inventory"),
            routineInventory: l10n.t("Routine inventory"),
            systemObjects: l10n.t("System objects"),
            relevanceTerms: l10n.t("Relevance terms"),
            paramsRoutine: l10n.t("Params/routine"),
            smallThreshold: l10n.t("Small threshold"),
            largeThreshold: l10n.t("Large threshold"),
            outlierThreshold: l10n.t("Outlier threshold"),
            maxPromptChars: l10n.t("Max prompt chars"),
            maxPromptTokens: l10n.t("Max prompt tokens"),
            tTLMs: l10n.t("TTL (ms)"),
            auto: l10n.t("auto"),
            customActive: l10n.t("Custom (active)"),
            continuation: l10n.t("Continuation"),
            intent: l10n.t("Intent"),
            defaultAuto: l10n.t("Default (auto)"),
            noCategories: l10n.t("No categories"),
            recording: l10n.t("Recording"),
            fullCapturePromptsAndModelResponsesAre: l10n.t(
                "Full capture: prompts and model responses are being persisted to the local capture journal.",
            ),
            fullCapture: l10n.t("Full capture"),
            continuation2: l10n.t("| continuation"),
            diagnostics2: l10n.t("| diagnostics"),
            eagerness: l10n.t("| eagerness"),
            ms: l10n.t("ms"),
            eventsAvg: l10n.t("events | avg"),
            keepRecordingWhileTheDebugPanelIs: l10n.t(
                "Keep recording while the debug panel is closed",
            ),
            recordClosed: l10n.t("Record closed"),
            clearTheInMemoryRingBuffer: l10n.t("Clear the in-memory ring buffer"),
            clear: l10n.t("Clear"),
            keepTheNewestEventVisibleAsRows: l10n.t("Keep the newest event visible as rows arrive"),
            autoScroll: l10n.t("Auto Scroll"),
            continuationModel: l10n.t("Continuation Model"),
            customize: l10n.t("Customize"),
            includeNearbySQLErrorDiagnosticsInThe: l10n.t(
                "Include nearby SQL error diagnostics in the completion prompt",
            ),
            diagnostics3: l10n.t("Diagnostics"),
            enabledCompletionCategories: l10n.t("Enabled completion categories"),
            eagerness2: l10n.t("Eagerness"),
            automaticTriggerDebounce: l10n.t("Automatic trigger debounce"),
            maxTok: l10n.t("Max tok"),
            maximumTokens: l10n.t("Maximum tokens"),
            texture: l10n.t("Texture"),
            editTheSavedCustomPrompt: l10n.t("Edit the saved custom prompt"),
            editSavedCustomPrompt: l10n.t("Edit saved custom prompt"),
            clearTheSavedCustomPrompt: l10n.t("Clear the saved custom prompt"),
            clearSavedCustomPrompt: l10n.t("Clear saved custom prompt"),
            inlineCompletionDebugImports: l10n.t("Inline completion debug imports"),
            importJSONSession: l10n.t("Import JSON session"),
            exportJSONSession: l10n.t("Export JSON session"),
            saveTraceNow2: l10n.t("Save trace now"),
            customizeSchema: l10n.t("Customize schema"),
            refreshNow: l10n.t("Refresh now"),
            resetOverrides: l10n.t("Reset overrides"),
            compact: l10n.t("Compact"),
            types: l10n.t("Types"),
            verbose: l10n.t("Verbose"),
            off0: l10n.t("Off (0)"),
            direct1: l10n.t("Direct (1)"),
            twoHop2: l10n.t("Two-hop (2)"),
            resultErrorAndDocOrders: l10n.t('result != "error" and doc ~= "orders"'),
            events2: l10n.t("events |"),
            docsAvg: l10n.t("docs | avg"),
            value0Default: (value0: string) => l10n.t("{0} default", value0),
            value0ProfileContinuation: (value0: string) =>
                l10n.t("{0} (profile continuation)", value0),
            useDefaultModel: l10n.t("Use default model"),
            value0ConfiguredContinuation: (value0: string) =>
                l10n.t("{0} (configured continuation)", value0),
            replayMatrixRun: l10n.t("Replay matrix run"),
            replayRun: l10n.t("Replay run"),
            cell012X3: (value0: string, value1: string, value2: string, value3: string) =>
                l10n.t("cell {0}/{1} · {2} x {3} · ", value0, value1, value2, value3),
            event: l10n.t("event"),
            cancelQueue: l10n.t("Cancel queue"),
            olderEvent: l10n.t("older event"),
            droppedFromTheLiveRingBoundedBuffer: l10n.t(
                "dropped from the live ring (bounded buffer) — save or export sooner to keep them.",
            ),
            invalidFilterExpression: l10n.t("Invalid filter expression."),
            useAndOrOrBetweenClauses: l10n.t("Use `and` or `or` between clauses."),
            couldnTParse0TryResultSuccess: (value0: string) =>
                l10n.t(
                    'Couldn\'t parse `{0}`. Try `result = "success"` or `latency > 1000`.',
                    value0,
                ),
            unknownFilterField0: (value0: string) => l10n.t("Unknown filter field `{0}`.", value0),
            value0ExpectsANumericValue: (value0: string) =>
                l10n.t("`{0}` expects a numeric value.", value0),
            inFlight0: (value0: string) => l10n.t("In flight: {0}...", value0),
            inFlight: l10n.t("In flight..."),
            schemaBudget: l10n.t("Schema budget"),
            schemaSize: l10n.t("Schema size"),
            language: l10n.t("Language"),
            systemQuery: l10n.t("System query"),
            completionKind: l10n.t("Completion kind"),
            matrixCell: l10n.t("Matrix cell"),
            replaySource: l10n.t("Replay source"),
            replayMode: l10n.t("Replay mode"),
            replayTrace: l10n.t("Replay trace"),
            cohort: l10n.t("Cohort"),
            showFilters: l10n.t("Show filters"),
            groupBy: l10n.t("Group by"),
            thenBy: l10n.t("then by"),
            events3: l10n.t("events"),
            noLoadedEventsMatchTheCurrentDataset: l10n.t(
                "No loaded events match the current dataset and filters.",
            ),
            traceCollectionIsOff: l10n.t("Trace collection is off"),
            enableCollectionToSaveInlineCompletionSessions: l10n.t(
                "Enable collection to save inline completion sessions to",
            ),
            orAddExistingTraceJSONFiles: l10n.t(", or add existing trace JSON files."),
            enableTraceCollection: l10n.t("Enable Trace Collection"),
            addTraceFile: l10n.t("Add Trace File"),
            hideTraceFiles: l10n.t("Hide trace files"),
            showTraceFiles: l10n.t("Show trace files"),
            folder: l10n.t("Folder"),
            traces: l10n.t("traces ·"),
            enableTraceCollection2: l10n.t("Enable trace collection"),
            selectAllTraces: l10n.t("Select all traces"),
            all: l10n.t("All"),
            deselectAllTraces: l10n.t("Deselect all traces"),
            none: l10n.t("None"),
            refresh: l10n.t("Refresh"),
            changeFolder: l10n.t("Change folder"),
            addFile: l10n.t("Add file"),
            add: l10n.t("Add"),
            run: l10n.t("Run"),
            events4: l10n.t("Events"),
            value0Traces: (value0: string) => l10n.t("{0} traces", value0),
            cohort01Terminal2PendingQueued: (value0: string, value1: string, value2: string) =>
                l10n.t(
                    "Cohort: {0} · {1} terminal · {2} pending/queued/blocked (excluded from every rate)",
                    value0,
                    value1,
                    value2,
                ),
            latencyMean: l10n.t("Latency mean"),
            p950: (value0: string) => l10n.t("p95 {0}", value0),
            latencyP99: l10n.t("Latency p99"),
            max0: (value0: string) => l10n.t("max {0}", value0),
            acceptRate: l10n.t("Accept rate"),
            value01Shown: (value0: string, value1: string) =>
                l10n.t("{0}/{1} shown", value0, value1),
            inputTokens: l10n.t("Input tokens"),
            avg0: (value0: string) => l10n.t("avg {0}", value0),
            outputTokens: l10n.t("Output tokens"),
            configs: l10n.t("Configs"),
            value81ProvenanceCohortAppliedToEvery: l10n.t(
                "§8.1 provenance cohort applied to every metric, facet, and pivot on this tab (selector in the filter rail)",
            ),
            filters: l10n.t("Filters"),
            collapseFilters: l10n.t("Collapse filters"),
            minMs: l10n.t("Min ms"),
            maxMs: l10n.t("Max ms"),
            eventsHiddenByTheCurrentCohortSelection: l10n.t(
                "Events hidden by the current cohort selection",
            ),
            excluded: l10n.t("excluded"),
            none2: l10n.t("(none)"),
            n: l10n.t("N"),
            sample: l10n.t("Sample"),
            latMean: l10n.t("Lat mean"),
            latP95: l10n.t("Lat p95"),
            latP99: l10n.t("Lat p99"),
            acceptedAcceptedShownNotAccepted82: l10n.t(
                "accepted / (accepted + shown-not-accepted) — §8.2 corrected denominator; pending/queued/blocked never counted",
            ),
            accept: l10n.t("Accept"),
            errorTerminalsAllTerminalRequests: l10n.t("error terminals / all terminal requests"),
            errors: l10n.t("Errors"),
            inTok: l10n.t("In tok"),
            outTok: l10n.t("Out tok"),
            schemaChars: l10n.t("Schema chars"),
            byGroupLatencyP95: l10n.t("By group · latency p95"),
            noData: l10n.t("No data"),
            acceptanceFunnel: l10n.t("Acceptance funnel"),
            tokenCostInOut: l10n.t("Token cost in / out"),
            timeSeriesLatencyP95: l10n.t("Time series · latency p95"),
        };
    }

    // Warning: Only update these strings if you are sure you want to affect _all_ locations they're shared between.
    public get common() {
        return {
            delete: l10n.t("Delete"),
            cancel: l10n.t("Cancel"),
            areYouSure: l10n.t("Are you sure?"),
            areYouSureYouWantTo: (action: string) =>
                l10n.t({
                    message: "Are you sure you want to {0}?",
                    args: [action],
                    comment: ["{0} is the action being confirmed"],
                }),
            close: l10n.t("Close"),
            copy: l10n.t("Copy"),
            apply: l10n.t("Apply"),
            next: l10n.t("Next"),
            clearSelection: l10n.t("Clear Selection"),
            clear: l10n.t("Clear"),
            find: l10n.t("Find"),
            findNext: l10n.t("Find Next"),
            findPrevious: l10n.t("Find Previous"),
            property: l10n.t("Property"),
            value: l10n.t("Value"),
            noResults: l10n.t("No results"),
            searchResultSummary: (activeElement: number, totalElements: number) =>
                l10n.t({
                    message: "{0} of {1}",
                    args: [activeElement, totalElements],
                    comment: [
                        "{0} is the number of active elements",
                        "{1} is the total number of elements",
                    ],
                }),
            closeFind: l10n.t("Close Find"),
            load: l10n.t("Load"),
            select: l10n.t("Select"),
            finish: l10n.t("Finish"),
            retry: l10n.t("Retry"),
            refresh: l10n.t("Refresh"),
            showPassword: l10n.t("Show password"),
            hidePassword: l10n.t("Hide password"),
            save: l10n.t("Save"),
            tryIt: l10n.t("Try it"),
            dismiss: l10n.t("Dismiss"),
            expand: l10n.t("Expand"),
            collapse: l10n.t("Collapse"),
            showMore: l10n.t("Show more"),
            showLess: l10n.t("Show less"),
            copyErrorDetails: l10n.t("Copy error details"),
            error: l10n.t("Error"),
            getStarted: l10n.t("Get Started"),
            back: l10n.t("Back"),
            warning: l10n.t("Warning"),
            signIn: l10n.t("Sign In"),
            loading: l10n.t("Loading"),
            loadingWithEllipsis: l10n.t("Loading..."),
            general: l10n.t("General"),
            databaseNameRequired: l10n.t("Database name is required"),
            databaseNameTooLong: l10n.t("Database name must be 128 characters or fewer"),
            previous: l10n.t("Previous"),
            ok: l10n.t("OK"),
            groupBy: l10n.t("Group by"),
            none: l10n.t("None"),
            stepOf: (currentStep: number, totalSteps: number) =>
                l10n.t({
                    message: "Step {0} of {1}",
                    args: [currentStep, totalSteps],
                    comment: ["{0} is the current step number", "{1} is the total number of steps"],
                }),
            learnMore: l10n.t("Learn more"),
            moveUp: l10n.t("Move Up"),
            moveDown: l10n.t("Move Down"),
            copied: l10n.t("Copied"),
        };
    }

    public get objectExplorerFiltering() {
        return {
            filterSettings: l10n.t("Filter Settings"),
            clearAll: l10n.t("Clear All"),
            ok: l10n.t("OK"),
            apply: l10n.t("Apply"),
            saveAndApply: l10n.t("Save and Apply"),
            enter: l10n.t("Enter"),
            escape: l10n.t("Escape"),
            applyTooltip: (shortcut: string) =>
                l10n.t({
                    message: "Apply ({0})",
                    args: [shortcut],
                    comment: ["{0} is the keyboard shortcut for applying the filter"],
                }),
            saveAndApplyTooltip: (shortcut: string) =>
                l10n.t({
                    message: "Save and Apply ({0})",
                    args: [shortcut],
                    comment: ["{0} is the keyboard shortcut for saving and applying the filter"],
                }),
            closeTooltip: (shortcut: string) =>
                l10n.t({
                    message: "Close ({0})",
                    args: [shortcut],
                    comment: ["{0} is the keyboard shortcut for closing the filter dialog"],
                }),
            reusableFilters: l10n.t("Reusable Filters"),
            savedFilters: l10n.t("Saved"),
            recentFilters: l10n.t("Recent"),
            reusableFiltersDescription: l10n.t("Applies across compatible folders"),
            noReusableFilters: l10n.t("Applied filters appear here so you can quickly reuse them."),
            saveThisFilter: l10n.t("Save this filter for reuse"),
            filterName: l10n.t("Filter name"),
            filterNamePlaceholder: l10n.t("e.g. My tables"),
            filterNameRequired: l10n.t("Enter a name to save this filter."),
            filterValueRequiredToSave: l10n.t(
                "Add at least one filter value before saving this filter.",
            ),
            saveFilter: l10n.t("Save filter"),
            removeFromSavedFilters: l10n.t("Remove from saved filters"),
            deleteFilter: l10n.t("Delete filter"),
            renameFilter: l10n.t("Rename filter"),
            confirmDeleteFilterTitle: l10n.t("Delete reusable filter?"),
            confirmDeleteFilterMessage: (filterName: string) =>
                l10n.t({
                    message: 'Are you sure you want to delete "{0}"? This action cannot be undone.',
                    args: [filterName],
                    comment: ["{0} is the name or summary of a reusable filter"],
                }),
            filterNameAlreadyExists: l10n.t("A saved filter with this name already exists."),
            true: l10n.t("True"),
            false: l10n.t("False"),
            useFilter: (filterName: string) =>
                l10n.t({
                    message: "Use filter {0}",
                    args: [filterName],
                    comment: ["{0} is the name or summary of a reusable filter"],
                }),
            filterValueLabel: (property: string) =>
                l10n.t({
                    message: "{0} filter value",
                    args: [property],
                    comment: ["{0} is a filter property name"],
                }),
            filterByProperty: (property: string) =>
                l10n.t({
                    message: "Filter by {0}…",
                    args: [property],
                    comment: ["{0} is a filter property name"],
                }),
            secondFilterValueLabel: (property: string) =>
                l10n.t({
                    message: "Second {0} filter value",
                    args: [property],
                    comment: ["{0} is a filter property name"],
                }),
            filterOperatorLabel: (property: string) =>
                l10n.t({
                    message: "{0} filter operator",
                    args: [property],
                    comment: ["{0} is a filter property name"],
                }),
            clearPropertyFilter: (property: string) =>
                l10n.t({
                    message: "Clear {0} filter",
                    args: [property],
                    comment: ["{0} is a filter property name"],
                }),
            moreFilterActions: (filterName: string) =>
                l10n.t({
                    message: "More actions for {0}",
                    args: [filterName],
                    comment: ["{0} is the name or summary of a reusable filter"],
                }),
            filterClauseSummary: (property: string, operator: string, value: string) =>
                l10n.t({
                    message: "{0} {1} {2}",
                    args: [property, operator, value],
                    comment: [
                        "{0} is a filter property name",
                        "{1} is a filter operator",
                        "{2} is the filter value",
                    ],
                }),
            and: l10n.t("And"),
            contains: l10n.t("Contains"),
            notContains: l10n.t("Not Contains"),
            startsWith: l10n.t("Starts With"),
            notStartsWith: l10n.t("Not Starts With"),
            endsWith: l10n.t("Ends With"),
            notEndsWith: l10n.t("Not Ends With"),
            equals: l10n.t("Equals"),
            notEquals: l10n.t("Not Equals"),
            lessThan: l10n.t("Less Than"),
            lessThanOrEquals: l10n.t("Less Than or Equals"),
            greaterThan: l10n.t("Greater Than"),
            greaterThanOrEquals: l10n.t("Greater Than or Equals"),
            between: l10n.t("Between"),
            notBetween: l10n.t("Not Between"),
            path: (path: string) =>
                l10n.t({
                    message: "Path: {0}",
                    args: [path],
                    comment: ["{0} is the path of the node in the object explorer"],
                }),
            firstValueEmptyError: (operator: string, filterName: string) =>
                l10n.t({
                    message: "The first value must be set for the {0} operator in the {1} filter",
                    args: [operator, filterName],
                    comment: [
                        "{0} is the operator for the filter",
                        "{1} is the name of the filter",
                    ],
                }),
            secondValueEmptyError: (operator: string, filterName: string) =>
                l10n.t({
                    message: "The second value must be set for the {0} operator in the {1} filter",
                    args: [operator, filterName],
                    comment: [
                        "{0} is the operator for the filter",
                        "{1} is the name of the filter",
                    ],
                }),
            firstValueLessThanSecondError: (operator: string, filterName: string) =>
                l10n.t({
                    message:
                        "The first value must be less than the second value for the {0} operator in the {1} filter",
                    args: [operator, filterName],
                    comment: [
                        "{0} is the operator for the filter",
                        "{1} is the name of the filter",
                    ],
                }),
            property: this.common.property,
            operator: l10n.t("Operator"),
            value: this.common.value,
            clear: l10n.t("Clear"),
        };
    }

    public get tableDesigner() {
        return {
            publishingChanges: l10n.t("Publishing Changes"),
            changesPublishedSuccessfully: l10n.t("Changes published successfully"),
            closeDesigner: l10n.t("Close Designer"),
            continueEditing: l10n.t("Continue Editing"),
            loadingTableDesigner: l10n.t("Loading Table Designer"),
            loadingPreviewReport: l10n.t("Loading Report"),
            errorLoadingPreview: l10n.t("Error loading preview"),
            retry: l10n.t("Retry"),
            updateDatabase: l10n.t("Update Database"),
            generateScript: l10n.t("Generate Script"),
            publish: l10n.t("Publish"),
            previewDatabaseUpdates: l10n.t("Preview Database Updates"),
            errorLoadingDesigner: l10n.t("Error loading Table Designer"),
            severity: l10n.t("Severity"),
            description: l10n.t("Description"),
            scriptAsCreate: l10n.t("Script as Create"),
            designerPreviewConfirmation: l10n.t(
                "I have read the summary and understand the potential risks.",
            ),
            copyScript: l10n.t("Copy script"),
            openInEditor: l10n.t("Open in editor"),
            maximizePanelSize: l10n.t("Maximize panel size"),
            restorePanelSize: l10n.t("Restore panel size"),
            issuesTabHeader: (issueCount: number) =>
                l10n.t({
                    message: "Issues ({0})",
                    args: [issueCount],
                    comment: ["{0} is the number of issues"],
                }),
            propertiesPaneTitle: (objectType: string) =>
                l10n.t({
                    message: "{0} properties",
                    args: [objectType],
                    comment: ["{0} is the object type"],
                }),
            expandPropertiesPane: l10n.t("Expand properties pane"),
            restorePropertiesPane: l10n.t("Restore properties pane"),
            closePropertiesPane: l10n.t("Close properties pane"),
            tableName: l10n.t("Table name"),
            remove: (objectType: string) =>
                l10n.t({
                    message: "Remove {0}",
                    args: [objectType],
                    comment: ["{0} is the object type"],
                }),
            schema: l10n.t("Schema"),
            backToPreview: l10n.t("Back to preview"),
            copy: l10n.t("Copy"),
            youMustReviewAndAccept: l10n.t("You must review and accept the terms to proceed"),
            issue: (issueCount: number) =>
                l10n.t({
                    message: "{0} issue",
                    args: [issueCount],
                    comment: ["{0} is the number of issues"],
                }),
            issues: (issueCount: number) =>
                l10n.t({
                    message: "{0} issues",
                    args: [issueCount],
                    comment: ["{0} is the number of issues"],
                }),
            tabIssue: (tabName: string, issueCount: number) =>
                l10n.t({
                    message: "{0} {1} issue",
                    args: [tabName, issueCount],
                    comment: ["{0} is the tab name", "{1} is the number of issues"],
                }),
            tabIssues: (tabName: string, issueCount: number) =>
                l10n.t({
                    message: "{0} {1} issues",
                    args: [tabName, issueCount],
                    comment: ["{0} is the tab name", "{1} is the number of issues"],
                }),
        };
    }

    public get publishDialog() {
        return {
            publishChanges: l10n.t("Apply Changes"),
            publish: l10n.t("Publish"),
            openPublishScript: l10n.t("Open Publish Script"),
            confirmationText: l10n.t("I have read the summary and understand the potential risks."),
        };
    }

    public get codeAnalysis() {
        return {
            codeAnalysisTitle: (projectName: string) =>
                l10n.t({
                    message: "Code Analysis - {0}",
                    args: [projectName],
                    comment: ["{0} is the name of the database project"],
                }),
            loadingCodeAnalysisRules: l10n.t("Loading code analysis rules..."),
            noCodeAnalysisRulesAvailable: l10n.t("No code analysis rules available."),
            rulesCount: (ruleCount: number) =>
                l10n.t({
                    message: "{0} rules",
                    args: [ruleCount],
                    comment: ["{0} is the number of code analysis rules"],
                }),
            rules: l10n.t("Rules"),
            severity: l10n.t("Severity"),
            enableRule: (ruleId: string) =>
                l10n.t({
                    message: "Enable {0}",
                    args: [ruleId],
                    comment: ["{0} is the rule identifier, e.g. SR0001"],
                }),
            enableCategory: (category: string) =>
                l10n.t({
                    message: "Enable all rules in {0}",
                    args: [category],
                    comment: ["{0} is the category name, e.g. Design"],
                }),
            expandCategory: (category: string) =>
                l10n.t({
                    message: "Expand {0}",
                    args: [category],
                    comment: ["{0} is the category name, e.g. Design"],
                }),
            collapseCategory: (category: string) =>
                l10n.t({
                    message: "Collapse {0}",
                    args: [category],
                    comment: ["{0} is the category name, e.g. Design"],
                }),
            severityForRule: (ruleId: string) =>
                l10n.t({
                    message: "Severity for {0}",
                    args: [ruleId],
                    comment: ["{0} is the rule identifier, e.g. SR0001"],
                }),
            reset: l10n.t("Reset"),
            resetConfirmTitle: l10n.t("Reset to Defaults?"),
            resetConfirmMessage: l10n.t(
                "This will reset all rules to their default severity and disable 'Enable Code Analysis on Build'. This cannot be undone. Would you like to continue?",
            ),
            unsavedChangesTitle: l10n.t("Unsaved Changes"),
            unsavedChangesMessage: l10n.t(
                "You have unsaved changes. Do you want to save before closing?",
            ),
            dontSave: l10n.t("Don't Save"),
            enableCodeAnalysisOnBuild: l10n.t("Enable Code Analysis on Build"),
            searchRules: l10n.t("Search rules..."),
            filterBySeverity: l10n.t("Filter by severity"),
            allSeverities: l10n.t("All severities"),
            noRulesMatchFilter: l10n.t("No rules match the current filter."),
            filteredRulesCount: (filtered: number, total: number) =>
                l10n.t({
                    message: "{0} of {1} rules",
                    args: [filtered, total],
                    comment: ["{0} is the filtered count, {1} is the total count"],
                }),
            ruleEnabled: l10n.t("Rule enabled"),
            ruleDisabled: l10n.t("Rule disabled"),
        };
    }

    public get firewallRules() {
        return {
            createNewFirewallRuleFor: (serverName: string) =>
                l10n.t({
                    message: "Create new firewall rule for {0}",
                    args: [serverName],
                    comment: ["{0} is the server name that the firewall rule will be created for"],
                }),
            createNewFirewallRule: l10n.t("Create a new firewall rule"),
            firewallRuleNeededMessage: l10n.t("A firewall rule is required to access this server."),
            addFirewallRule: l10n.t("Add Firewall Rule"),
            signIntoAzureToAddFirewallRule: l10n.t(
                "Sign into Azure in order to add a firewall rule.",
            ),
            ruleName: l10n.t("Rule name"),
            addMyClientIp: (ipAddress: string) =>
                l10n.t({
                    message: "Add my client IP ({0})",
                    args: [ipAddress],
                    comment: ["{0} is the IP address of the client"],
                }),
            addMySubnetRange: l10n.t("Add my subnet IP range"),
            ipAddressRange: l10n.t("IP address range"),
            fromLabel: l10n.t({
                message: "From",
                comment: ["Label for the start IP address in the firewall rule IP range"],
            }),
            toLabel: l10n.t({
                message: "To",
                comment: ["Label for the end IP address in the firewall rule IP range"],
            }),
        };
    }

    public get shortcutsConfiguration() {
        return {
            title: l10n.t("Shortcuts Configuration"),
            pageAriaLabel: l10n.t("Shortcuts configuration page"),
            configurationSections: l10n.t("Configuration sections"),
            subtitle: l10n.t("Configure Quick Query and Extension shortcuts."),
            quickQueries: l10n.t("Quick Queries"),
            quickQueriesDescription: l10n.t(
                "Run saved SQL instantly with custom keyboard shortcuts. Use {arg} to insert selected query-editor text; otherwise, it is appended to the query.",
            ),
            quickQueriesKeyboardShortcutsBanner: l10n.t(
                "Quick Queries keyboard shortcuts are managed by Visual Studio Code.",
            ),
            openKeyboardShortcutsEditor: l10n.t("Open Keyboard Shortcuts editor."),
            webviewShortcuts: l10n.t("Extension Shortcuts"),
            webviewShortcutsDescription: l10n.t(
                "Configure keyboard shortcuts used by the MSSQL extension.",
            ),
            queryEditorShortcuts: l10n.t("Query Editor"),
            queryEditorKeyboardShortcutsBanner: l10n.t(
                "Query Editor shortcuts are managed by Visual Studio Code.",
            ),
            queryEditorKeyboardShortcutsFooter: l10n.t(
                "Configure the full list of Query Editor shortcuts.",
            ),
            resultViewShortcuts: l10n.t("Result View"),
            resultViewShortcutsBanner: l10n.t(
                "Result View shortcuts are managed by the MSSQL extension. You can configure their keybindings directly here.",
            ),
            keyboardShortcutsEditor: l10n.t("Keyboard Shortcuts editor"),
            viewConfigureKeybinding: l10n.t("View/configure keybinding"),
            viewConfigureKeybindingTooltip: (name: string) =>
                l10n.t({
                    message: "View/configure keybinding for {0}",
                    args: [name],
                    comment: ["{0} is the command or shortcut display name"],
                }),
            configurableKeyCommandCategoryLabels: {
                queryExecution: l10n.t("Query Execution"),
                connection: l10n.t("Connection"),
                others: l10n.t("Others"),
            },
            configurableKeyCommandCategoryDescriptions: {
                queryExecution: l10n.t("Run, cancel, and create queries"),
                connection: l10n.t("Connect and manage database connections"),
                others: l10n.t("Extension and deployment actions"),
            },
            configurableKeyCommandLabels: {
                "mssql.runQuery": l10n.t("Execute Query"),
                "mssql.runCurrentStatement": l10n.t("Execute Selection or Current Statement"),
                "mssql.cancelQuery": l10n.t("Cancel Query"),
                "mssql.newQuery": l10n.t("New Query"),
                "mssql.toggleSqlCmd": l10n.t("Toggle SQLCMD Mode"),
                "mssql.connect": l10n.t("Connect"),
                "mssql.disconnect": l10n.t("Disconnect"),
                "mssql.changeConnection": l10n.t("Change Connection"),
                "mssql.changeDatabase": l10n.t("Change Database"),
                "mssql.showEstimatedPlan": l10n.t("Show Estimated Plan"),
                "mssql.toggleActualPlan": l10n.t("Toggle Actual Plan"),
                "mssql.copyAll": l10n.t("Copy All"),
                "mssql.toggleQueryResultPanel": l10n.t("Toggle Query Result Panel"),
            } satisfies Record<ConfigurableKeyCommandId, string>,
            configurableKeyCommandDescriptions: {
                "mssql.runQuery": l10n.t("Run a query for the current active SQL document"),
                "mssql.runCurrentStatement": l10n.t(
                    "Execute only the T-SQL statement under the cursor",
                ),
                "mssql.cancelQuery": l10n.t("Cancel the query execution in progress"),
                "mssql.newQuery": l10n.t("Open a new SQL query file"),
                "mssql.toggleSqlCmd": l10n.t(
                    "Enable or disable SQLCMD mode for the active SQL document",
                ),
                "mssql.connect": l10n.t("Connect the active SQL document to a database"),
                "mssql.disconnect": l10n.t("Disconnect the active SQL document from the database"),
                "mssql.changeConnection": l10n.t(
                    "Change the connection for the active SQL document",
                ),
                "mssql.changeDatabase": l10n.t("Change the database for the active SQL document"),
                "mssql.showEstimatedPlan": l10n.t("View the estimated query execution plan"),
                "mssql.toggleActualPlan": l10n.t(
                    "Toggle actual execution plan collection for SQL queries",
                ),
                "mssql.copyAll": l10n.t("Copy all query result content"),
                "mssql.toggleQueryResultPanel": l10n.t("Show or hide the query result panel"),
            } satisfies Record<ConfigurableKeyCommandId, string>,
            name: l10n.t("Name"),
            query: l10n.t("Query"),
            shortcut: l10n.t("Shortcut"),
            keybinding: l10n.t("Keybinding"),
            clearQuickQuery: l10n.t("Clear Quick Query"),
            clearQuickQueryTooltip: l10n.t("Clear this Quick Query"),
            showAllShortcuts: l10n.t("Show All"),
            showAllQuickQueryShortcutsTooltip: l10n.t(
                "Show all Quick Query shortcuts in VS Code Keyboard Shortcuts",
            ),
            quickQuerySlotName: (slotNumber: number) =>
                l10n.t({
                    message: "Query {0}",
                    args: [slotNumber],
                    comment: ["{0} is the Quick Query slot number"],
                }),
            queryDialogTitle: (name: string) =>
                l10n.t({
                    message: "{0} query",
                    args: [name],
                    comment: ["{0} is the Quick Query shortcut name"],
                }),
            queryEditorAriaLabel: (name: string) =>
                l10n.t({
                    message: "Query editor for {0}",
                    args: [name],
                    comment: ["{0} is the Quick Query shortcut name"],
                }),
            selectedTextArgumentHint: l10n.t(
                "Insert selected query-editor text using {arg}. If you don't use the placeholder, selected text is automatically appended to the end of the query.",
            ),
            selectedTextCompletionDetail: l10n.t("Selected query-editor text"),
            noShortcut: l10n.t("No shortcut"),
            noQuerySet: l10n.t("No query set"),
            searchWebviewShortcuts: l10n.t("Search extension shortcut"),
            noShortcutResultsTitle: l10n.t("No matching shortcuts"),
            noShortcutResultsDescription: l10n.t(
                "Try searching by command name, description, or keybinding.",
            ),
            recordShortcut: l10n.t("Record shortcut"),
            recordShortcutDescription: l10n.t(
                "Press desired key combination and then press ENTER.",
            ),
            recordingShortcut: l10n.t("Recording shortcut"),
            shortcutConflict: (target: string) =>
                l10n.t({
                    message: "Already used by {0}",
                    args: [target],
                    comment: ["{0} is the name of the command that already uses this shortcut"],
                }),
            saving: l10n.t("Saving..."),
            saved: l10n.t("Saved"),
            shortcutGroupNavigation: l10n.t("Navigation"),
            shortcutGroupNavigationDescription: l10n.t("Switch between result panes and tabs"),
            shortcutGroupResults: l10n.t("Results"),
            shortcutGroupResultsDescription: l10n.t("Control the results grid display"),
            shortcutGroupSelection: l10n.t("Selection"),
            shortcutGroupSelectionDescription: l10n.t("Move and expand the active grid selection"),
            shortcutGroupCopyExport: l10n.t("Copy & Export"),
            shortcutGroupCopyExportDescription: l10n.t("Copy data and save results to files"),
            webviewShortcutLabels: {
                [WebviewAction.QueryResultSwitchToResultsTab]: l10n.t("Switch to Results tab"),
                [WebviewAction.QueryResultSwitchToMessagesTab]: l10n.t("Switch to Messages tab"),
                [WebviewAction.QueryResultSwitchToQueryPlanTab]: l10n.t("Switch to Query Plan tab"),
                [WebviewAction.QueryResultPrevGrid]: l10n.t("Previous result grid"),
                [WebviewAction.QueryResultNextGrid]: l10n.t("Next result grid"),
                [WebviewAction.QueryResultSwitchToTextView]: l10n.t("Switch results view"),
                [WebviewAction.QueryResultMaximizeGrid]: l10n.t("Maximize results grid"),
                [WebviewAction.ResultGridSelectAll]: l10n.t("Select all"),
                [WebviewAction.ResultGridSelectRow]: l10n.t("Select row"),
                [WebviewAction.ResultGridSelectColumn]: l10n.t("Select column"),
                [WebviewAction.ResultGridToggleSort]: l10n.t("Toggle sort"),
                [WebviewAction.ResultGridChangeColumnWidth]: l10n.t("Change column width"),
                [WebviewAction.ResultGridOpenColumnMenu]: l10n.t("Open column menu"),
                [WebviewAction.ResultGridOpenFilterMenu]: l10n.t("Open filter menu"),
                [WebviewAction.ResultGridExpandSelectionLeft]: l10n.t("Expand selection left"),
                [WebviewAction.ResultGridExpandSelectionRight]: l10n.t("Expand selection right"),
                [WebviewAction.ResultGridExpandSelectionUp]: l10n.t("Expand selection up"),
                [WebviewAction.ResultGridExpandSelectionDown]: l10n.t("Expand selection down"),
                [WebviewAction.ResultGridMoveToRowStart]: l10n.t("Move to row start"),
                [WebviewAction.ResultGridMoveToRowEnd]: l10n.t("Move to row end"),
                [WebviewAction.ResultGridCopySelection]: l10n.t("Copy selection"),
                [WebviewAction.ResultGridCopyWithHeaders]: l10n.t("Copy with headers"),
                [WebviewAction.ResultGridCopyAllHeaders]: l10n.t("Copy all with headers"),
                [WebviewAction.ResultGridCopyAsCsv]: l10n.t("Copy as CSV"),
                [WebviewAction.ResultGridCopyAsJson]: l10n.t("Copy as JSON"),
                [WebviewAction.ResultGridCopyAsInsert]: l10n.t("Copy as INSERT"),
                [WebviewAction.ResultGridCopyAsInClause]: l10n.t("Copy as IN clause"),
                [WebviewAction.QueryResultSaveAsJson]: l10n.t("Save results as JSON"),
                [WebviewAction.QueryResultSaveAsCsv]: l10n.t("Save results as CSV"),
                [WebviewAction.QueryResultSaveAsExcel]: l10n.t("Save results as Excel"),
                [WebviewAction.QueryResultSaveAsInsert]: l10n.t("Save results as INSERT"),
            },
            webviewShortcutDescriptions: {
                [WebviewAction.QueryResultSwitchToResultsTab]: l10n.t(
                    "Focus the Results tab in the query results panel",
                ),
                [WebviewAction.QueryResultSwitchToMessagesTab]: l10n.t("Focus the Messages tab"),
                [WebviewAction.QueryResultSwitchToQueryPlanTab]: l10n.t("Focus the Query Plan tab"),
                [WebviewAction.QueryResultPrevGrid]: l10n.t(
                    "Move focus to the previous result set grid",
                ),
                [WebviewAction.QueryResultNextGrid]: l10n.t(
                    "Move focus to the next result set grid",
                ),
                [WebviewAction.QueryResultSwitchToTextView]: l10n.t(
                    "Toggle between grid and text view",
                ),
                [WebviewAction.QueryResultMaximizeGrid]: l10n.t(
                    "Expand the active grid to fill the panel",
                ),
                [WebviewAction.ResultGridSelectAll]: l10n.t("Select all cells in the active grid"),
                [WebviewAction.ResultGridSelectRow]: l10n.t("Select the entire current row"),
                [WebviewAction.ResultGridSelectColumn]: l10n.t("Select the entire current column"),
                [WebviewAction.ResultGridToggleSort]: l10n.t(
                    "Toggle sorting for the active column",
                ),
                [WebviewAction.ResultGridChangeColumnWidth]: l10n.t(
                    "Resize the active result grid column",
                ),
                [WebviewAction.ResultGridOpenColumnMenu]: l10n.t("Open the active column menu"),
                [WebviewAction.ResultGridOpenFilterMenu]: l10n.t(
                    "Open the active column filter menu",
                ),
                [WebviewAction.ResultGridExpandSelectionLeft]: l10n.t(
                    "Extend the current selection one cell left",
                ),
                [WebviewAction.ResultGridExpandSelectionRight]: l10n.t(
                    "Extend the current selection one cell right",
                ),
                [WebviewAction.ResultGridExpandSelectionUp]: l10n.t(
                    "Extend the current selection one cell up",
                ),
                [WebviewAction.ResultGridExpandSelectionDown]: l10n.t(
                    "Extend the current selection one cell down",
                ),
                [WebviewAction.ResultGridMoveToRowStart]: l10n.t(
                    "Move selection to the first cell in the row",
                ),
                [WebviewAction.ResultGridMoveToRowEnd]: l10n.t(
                    "Move selection to the last cell in the row",
                ),
                [WebviewAction.ResultGridCopySelection]: l10n.t(
                    "Copy selected cells to the clipboard",
                ),
                [WebviewAction.ResultGridCopyWithHeaders]: l10n.t(
                    "Copy selected cells including column headers",
                ),
                [WebviewAction.ResultGridCopyAllHeaders]: l10n.t(
                    "Copy all cells including column headers",
                ),
                [WebviewAction.ResultGridCopyAsCsv]: l10n.t(
                    "Copy selection formatted as comma-separated values",
                ),
                [WebviewAction.ResultGridCopyAsJson]: l10n.t("Copy selection formatted as JSON"),
                [WebviewAction.ResultGridCopyAsInsert]: l10n.t(
                    "Copy selection formatted as INSERT statements",
                ),
                [WebviewAction.ResultGridCopyAsInClause]: l10n.t(
                    "Copy selection formatted as a SQL IN clause",
                ),
                [WebviewAction.QueryResultSaveAsJson]: l10n.t("Export all results to a JSON file"),
                [WebviewAction.QueryResultSaveAsCsv]: l10n.t("Export all results to a CSV file"),
                [WebviewAction.QueryResultSaveAsExcel]: l10n.t(
                    "Export all results to an Excel file",
                ),
                [WebviewAction.QueryResultSaveAsInsert]: l10n.t(
                    "Export all results as INSERT statements",
                ),
            },
        };
    }

    public get connectionDialog() {
        return {
            searchFabricWorkspaces: l10n.t("Search workspaces..."),
            loadingFabricAccounts: l10n.t("Loading Fabric Accounts"),
            fabricAccount: l10n.t("Fabric Account"),
            selectAnAccount: l10n.t("Select an account"),
            addAccount: l10n.t("Add account"),
            account: l10n.t("Account"),
            tenantId: l10n.t("Tenant ID"),
            fabricDatabases: l10n.t("Fabric Databases"),
            fabricWorkspaces: l10n.t("Fabric Workspaces"),
            signIntoFabric: l10n.t("Sign into Fabric"),
            filterByKeyword: l10n.t("Filter by keyword"),
            filter: l10n.t("Filter"),
            filterByType: l10n.t("Filter by type"),
            showAll: l10n.t("Show All"),
            sqlAnalyticsEndpoint: l10n.t("SQL Analytics Endpoint"),
            sqlDatabase: l10n.t("SQL Database"),
            warehouse: l10n.t("Warehouse"),
            noFabricWorkspacesFound: l10n.t("No workspaces found"),
            nameColumnHeader: l10n.t("Name"),
            typeColumnHeader: l10n.t("Type"),
            locationColumnHeader: l10n.t("Location (Workspace)"),
            expandFabricWorkspaceExplorer: l10n.t("Expand Workspace Explorer"),
            explorer: l10n.t("Explorer"),
            collapseFabricWorkspaceExplorer: l10n.t("Collapse Workspace Explorer"),
            expandAzureSubscriptionExplorer: l10n.t("Expand Subscription Explorer"),
            collapseAzureSubscriptionExplorer: l10n.t("Collapse Subscription Explorer"),
            selectAFabricWorkspaceToViewDatabases: l10n.t(
                "Select a workspace to view the databases in it.",
            ),
            noDatabasesFoundInFabricWorkspace: (workspaceName?: string) => {
                if (workspaceName) {
                    return l10n.t({
                        message: "No databases found in workspace '{0}'.",
                        args: [workspaceName],
                        comment: ["{0} is the name of the workspace"],
                    });
                } else {
                    return l10n.t("No databases found in the selected workspace.");
                }
            },
            databaseList: l10n.t("Database list"),
            connect: l10n.t("Connect"),
            connectTooltip: l10n.t(
                "Connect with the current settings and save the connection profile",
            ),
            connectActions: l10n.t("Connection actions"),
            advancedConnectionSettings: l10n.t("Advanced Connection Settings"),
            advancedSettings: l10n.t("Advanced"),
            testConnection: l10n.t("Test connection"),
            testConnectionTooltip: l10n.t("Test connecting with the current settings"),
            testConnectionSucceeded: l10n.t("Connection test succeeded"),
            testing: l10n.t("Testing..."),
            connecting: l10n.t("Connecting..."),
            saveWithoutConnecting: l10n.t("Save without connecting"),
            saveWithoutConnectingTooltip: l10n.t(
                "Save connection profile changes without establishing a connection",
            ),
            connectToDatabase: l10n.t("Connect to Database"),
            editDatabaseConnection: (profileName: string) =>
                l10n.t({
                    message: "Edit Database Connection - {0}",
                    args: [profileName],
                    comment: ["{0} is the name of the connection profile"],
                }),
            editConnection: (profileName: string) =>
                l10n.t({
                    message: "Edit {0}",
                    args: [profileName],
                    comment: ["{0} is the name of the connection profile"],
                }),
            createCopiedConnection: (profileName: string) =>
                l10n.t({
                    message: "Create new connection copied from {0}",
                    args: [profileName],
                    comment: ["{0} is the name of the connection profile"],
                }),
            connectTo: (profileName: string) =>
                l10n.t({
                    message: "Connect to {0}",
                    args: [profileName],
                    comment: ["{0} is the name of the connection profile"],
                }),
            parameters: l10n.t("Parameters"),
            connectionString: l10n.t("Connection String"),
            browseAzure: l10n.t("Browse Azure"),
            browseFabric: l10n.t("Browse Fabric"),
            loadFromConnectionString: l10n.t("Load from Connection String"),
            savedConnections: l10n.t("Saved Connections"),
            recentConnections: l10n.t("Recent Connections"),
            subscriptionLabel: l10n.t("Subscription"),
            subscription: l10n.t("subscription"),
            resourceGroupLabel: l10n.t("Resource Group"),
            resourceGroup: l10n.t("resource group"),
            locationLabel: l10n.t("Location"),
            location: l10n.t("location"),
            serverLabel: l10n.t("Server"),
            server: l10n.t("server"),
            databaseLabel: l10n.t("Database"),
            database: l10n.t("database"),
            filterSubscriptions: l10n.t("Filter Azure subscriptions"),
            connectionErrorTitle: l10n.t("Connection Error"),
            trustServerCertMessage: l10n.t(
                "Encryption was enabled on this connection; review your SSL and certificate configuration for the target SQL Server, or enable 'Trust server certificate' in the connection dialog.",
            ),
            trustServerCertPrompt: l10n.t(
                "Note: A self-signed certificate offers only limited protection and is not a recommended practice for production environments. Do you want to enable 'Trust server certificate' on this connection and retry?",
            ),
            readMore: l10n.t("Read more"),
            enableTrustServerCertificateButton: l10n.t("Enable 'Trust Server Certificate'"),
            azureFilterPlaceholder: (dropdownContentType: string) =>
                l10n.t({
                    message: "Select a {0} for filtering",
                    args: [dropdownContentType],
                    comment: [
                        "{0} is the type of the dropdown's contents, e.g 'resource group' or 'server'",
                    ],
                }),
            invalidAzureBrowse: (dropdownContentType: string) =>
                l10n.t({
                    message: "Select a valid {0} from the dropdown",
                    args: [dropdownContentType],
                    comment: [
                        "{0} is the type of the dropdown's contents, e.g 'resource group' or 'server'",
                    ],
                }),
            default: l10n.t("Default"),
            deleteSavedConnection: l10n.t("Delete saved connection"),
            removeRecentConnection: l10n.t("Clear from recent connections list"),
            copyConnectionString: l10n.t("Copy connection string to clipboard"),
            pasteConnectionString: l10n.t("Paste connection string from clipboard"),
            copy: l10n.t("Copy"),
            paste: l10n.t("Paste"),
            searchSettings: l10n.t("Search settings..."),
            signIntoAzureToBrowse: l10n.t(
                "You must be signed into Azure in order to browse SQL databases.",
            ),
            signIntoFabricToBrowse: l10n.t(
                "You must be signed into Fabric in order to browse SQL databases.",
            ),
            azureTenantSignInStatus: (signedIn: number, total: number) =>
                l10n.t({
                    message: "{0} of {1} tenants",
                    args: [signedIn, total],
                    comment: [
                        "{0} is the number of tenants with active sessions",
                        "{1} is the total number of tenants",
                    ],
                }),
            signIntoTenantLink: l10n.t("Sign into tenant"),
            noTenantsSignedIn: l10n.t("No tenants are currently signed in."),
            loadingFabricWorkspaces: l10n.t("Loading workspaces..."),
            loadingFabricWorkspaceDatabases: (workspaceName?: string) => {
                if (workspaceName) {
                    return l10n.t({
                        message: "Loading databases in '{0}'...",
                        args: [workspaceName],
                        comment: ["{0} is the name of the workspace"],
                    });
                } else {
                    return l10n.t("Loading databases in selected workspace...");
                }
            },
            errorLoadingFabricWorkspaces: l10n.t("Error loading workspaces"),
            errorLoadingFabricWorkspaceDatabases: l10n.t("Error loading databases"),
            notSignedIntoTenant: (tenantName: string) =>
                l10n.t({
                    message: "Not signed into tenant {0}",
                    args: [tenantName],
                    comment: ["{0} is the tenant display name"],
                }),
            connectionAuthentication: l10n.t("Connection Authentication"),
            advancedOptions: l10n.t("Advanced Options"),
            importFromAzureDataStudio: l10n.t("Import from Azure Data Studio"),
            addToFavorites: l10n.t("Add to favorites"),
            removeFromFavorites: l10n.t("Remove from favorites"),
            azureDatabases: l10n.t("Azure Databases"),
            azureSubscriptions: l10n.t("Azure Subscriptions"),
            searchSubscriptions: l10n.t("Search subscriptions..."),
            noSubscriptionsFound: l10n.t("No subscriptions found"),
            selectASubscriptionToViewServers: l10n.t(
                "Select a subscription to view servers in it.",
            ),
            noServersFoundInSubscription: (subscriptionName?: string) => {
                if (subscriptionName) {
                    return l10n.t({
                        message: "No servers found in subscription '{0}'.",
                        args: [subscriptionName],
                        comment: ["{0} is the name of the subscription"],
                    });
                } else {
                    return l10n.t("No servers found in the selected subscription.");
                }
            },
            loadingSubscriptions: l10n.t("Loading subscriptions..."),
            loadingServersInSubscription: (subscriptionName?: string) => {
                if (subscriptionName) {
                    return l10n.t({
                        message: "Loading servers in '{0}'...",
                        args: [subscriptionName],
                        comment: ["{0} is the name of the subscription"],
                    });
                } else {
                    return l10n.t("Loading servers in selected subscription...");
                }
            },
            errorLoadingSubscriptions: l10n.t("Error loading subscriptions"),
            errorLoadingServers: l10n.t("Error loading servers"),
            resourceGroupColumnHeader: l10n.t("Resource Group"),
            azureSqlServer: l10n.t("Azure SQL Server"),
            azureSqlManagedInstance: l10n.t("Azure SQL Managed Instance"),
            azureSynapseAnalytics: l10n.t("Azure Synapse Analytics"),
        };
    }

    public get azure() {
        return {
            signIntoAzure: l10n.t("Sign into Azure"),
            notSignedIn: l10n.t("Not signed in"),
            azureAccount: l10n.t("Azure Account"),
            addAccount: l10n.t("Add Account"),
            addAzureAccount: l10n.t("+ Add Azure Account"),
            nAccounts: (n: number) =>
                l10n.t({
                    message: "{0} accounts",
                    args: [n],
                    comment: ["{0} is the number of accounts"],
                }),
            clickToSignIntoAnAzureAccount: l10n.t("Click to sign into an Azure account"),
            currentlySignedInAs: l10n.t("Currently signed in as:"),
            loadingAzureAccounts: l10n.t("Loading Azure Accounts"),
            tenant: l10n.t("Tenant"),
            loadingTenants: l10n.t("Loading tenants..."),
            selectATenant: l10n.t("Select a tenant"),
            tenantNotSignedIn: l10n.t("Not currently signed in. Select to sign in to tenant."),
        };
    }

    public get executionPlan() {
        return {
            loadingExecutionPlan: l10n.t("Loading execution plan..."),
            queryCostRelativeToScript: (index: number, costPercentage: string) =>
                l10n.t({
                    message: "Query {0}:  Query cost (relative to the script):  {1}%",
                    args: [index, costPercentage],
                    comment: ["{0} is the query number", "{1} is the query cost"],
                }),
            missingIndex: l10n.t("Missing index"),
            missingIndexImpact: (impact: string) =>
                l10n.t({
                    message: "Impact {0}%",
                    args: [impact],
                    comment: [
                        "{0} is the estimated percentage improvement from creating the index",
                    ],
                }),
            missingIndexRecommendations: l10n.t("Missing index recommendations"),
            openIndexRecommendationScript: l10n.t(
                "Open the recommended index script in a new query editor",
            ),
            equals: l10n.t("Equals"),
            contains: l10n.t("Contains"),
            actualElapsedTime: l10n.t("Actual Elapsed Time"),
            actualElapsedCpuTime: l10n.t("Actual Elapsed CPU Time"),
            cost: l10n.t("Cost"),
            subtreeCost: l10n.t("Subtree Cost"),
            actualNumberOfRowsForAllExecutions: l10n.t("Actual Number of Rows For All Executions"),
            numberOfRowsRead: l10n.t("Number of Rows Read"),
            off: l10n.t("Off"),
            metric: l10n.t("Metric"),
            findNodes: l10n.t("Find Nodes"),
            savePlan: l10n.t("Save Plan"),
            openXml: l10n.t("Open XML"),
            openQuery: l10n.t("Open Query"),
            zoomIn: l10n.t("Zoom In"),
            zoomOut: l10n.t("Zoom Out"),
            zoomToFit: l10n.t("Zoom to Fit"),
            customZoom: l10n.t("Custom Zoom"),
            findNode: l10n.t("Find Node"),
            highlightExpensiveOperation: l10n.t("Highlight Expensive Operation"),
            toggleTooltips: l10n.t("Toggle Tooltips"),
            properties: l10n.t("Properties"),
            executionPlanToolbar: l10n.t("Execution plan toolbar"),
            comparePlan: l10n.t("Compare Execution Plan"),
            compareExecutionPlans: l10n.t("Compare Execution Plans"),
            addExecutionPlan: l10n.t("Add execution plan"),
            replaceExecutionPlan: l10n.t("Replace execution plan"),
            resetZoom: l10n.t("Reset zoom"),
            swapPlans: l10n.t("Swap plans"),
            replaceTopPlan: l10n.t("Replace top plan…"),
            replaceBottomPlan: l10n.t("Replace bottom plan…"),
            replaceLeftPlan: l10n.t("Replace left plan…"),
            replaceRightPlan: l10n.t("Replace right plan…"),
            zoomControls: l10n.t("Zoom controls"),
            toggleMinimap: l10n.t("Toggle Minimap"),
            toggleSimilarAreas: l10n.t("Toggle Similar Areas"),
            syncZoomAndScroll: l10n.t("Sync Zoom and Scroll"),
            resizePlans: l10n.t("Resize plans"),
            copyQuery: l10n.t("Copy Query"),
            dockToSide: l10n.t("Dock to the side"),
            dockToBottom: l10n.t("Dock to the bottom"),
            minimap: l10n.t("Minimap"),
            planLayout: l10n.t("Plan layout"),
            sideBySide: l10n.t("Side by side"),
            stacked: l10n.t("Stacked"),
            findPrimaryPlan: l10n.t("Find in primary plan"),
            findSecondaryPlan: l10n.t("Find in added plan"),
            primaryPlan: l10n.t("Primary plan"),
            addedPlan: l10n.t("Added plan"),
            choosePlanToCompare: l10n.t("Choose an execution plan to compare."),
            comparisonLoading: l10n.t("Loading similar areas in compared plans..."),
            comparisonProperties: l10n.t("Comparison properties"),
            equivalentProperties: (count: number) =>
                l10n.t({
                    message: "Equivalent Properties ({0})",
                    args: [count],
                    comment: ["{0} is the number of properties with the same value in both plans"],
                }),
            differentProperties: (count: number) =>
                l10n.t({
                    message: "Different Properties ({0})",
                    args: [count],
                    comment: ["{0} is the number of properties whose values differ between plans"],
                }),
            propertyNotInPlan: l10n.t("Not in this plan"),
            topOperation: (name: string) =>
                l10n.t({
                    message: "Top operation: {0}",
                    args: [name],
                    comment: ["{0} is an execution plan operation name"],
                }),
            bottomOperation: (name: string) =>
                l10n.t({
                    message: "Bottom operation: {0}",
                    args: [name],
                    comment: ["{0} is an execution plan operation name"],
                }),
            leftOperation: (name: string) =>
                l10n.t({
                    message: "Left operation: {0}",
                    args: [name],
                    comment: ["{0} is an execution plan operation name"],
                }),
            rightOperation: (name: string) =>
                l10n.t({
                    message: "Right operation: {0}",
                    args: [name],
                    comment: ["{0} is an execution plan operation name"],
                }),
            valueTopPlan: l10n.t("Value (Top Plan)"),
            valueBottomPlan: l10n.t("Value (Bottom Plan)"),
            valueLeftPlan: l10n.t("Value (Left Plan)"),
            valueRightPlan: l10n.t("Value (Right Plan)"),
            comparison: l10n.t("Comparison"),
            notEqual: l10n.t("Not equal to"),
            lessThan: l10n.t("Less than"),
            greaterThan: l10n.t("Greater than"),
            propertyFilter: l10n.t("Filter comparison properties..."),
            selectStatement: l10n.t("Select statement"),
            statementNumber: (index: number) =>
                l10n.t({
                    message: "Statement {0}",
                    args: [index],
                    comment: ["{0} is an execution plan statement number"],
                }),
            name: l10n.t("Name"),
            value: l10n.t("Value"),
            importance: l10n.t("Importance"),
            alphabetical: l10n.t("Alphabetical"),
            reverseAlphabetical: l10n.t("Reverse Alphabetical"),
            expandAll: l10n.t("Expand All"),
            collapseAll: l10n.t("Collapse All"),
            filterAnyField: l10n.t("Filter for any field..."),
            next: l10n.t("Next"),
            previous: l10n.t("Previous"),
            expand: l10n.t("Expand"),
            collapse: l10n.t("Collapse"),
            viewFullValue: (propertyName: string) =>
                l10n.t({
                    message: "View full value of {0}",
                    args: [propertyName],
                    comment: ["{0} is the name of an execution plan property"],
                }),
            subtreeCostLabel: l10n.t("Estimated Subtree Cost"),
            operatorCostLabel: l10n.t("Estimated Operator Cost"),
            executionPlanRendererError: l10n.t("This execution plan could not be rendered."),
            live: l10n.t({
                message: "Live",
                comment: ["Badge for the execution plan of a currently running query."],
            }),
            liveStatisticsUnavailable: l10n.t("Unavailable"),
            liveDurationSeconds: (seconds: string) =>
                l10n.t({
                    message: "{0} s",
                    args: [seconds],
                    comment: [
                        "{0} is a localized elapsed duration in seconds; s is the abbreviation for seconds.",
                    ],
                }),
            liveDurationClock: (hours: string, minutes: string, seconds: string) =>
                l10n.t({
                    message: "{0}:{1}:{2}",
                    args: [hours, minutes, seconds],
                    comment: [
                        "Elapsed duration, not a time of day: {0} is total hours (may exceed 24), {1} is two-digit minutes, and {2} is two-digit seconds. All numbers are already localized.",
                    ],
                }),
            liveElapsedTime: (duration: string) => l10n.t("Elapsed: {0}", duration),
            liveRows: (actual: string, estimated: string) =>
                l10n.t({
                    message: "Rows: {0} of {1}",
                    args: [actual, estimated],
                    comment: [
                        "{0} is the actual processed row count; {1} is the optimizer's estimated total row count. Counts are already localized and may be abbreviated.",
                    ],
                }),
            liveRowsWithPercentage: (actual: string, estimated: string, percentage: string) =>
                l10n.t({
                    message: "Rows: {0} of {1} ({2})",
                    args: [actual, estimated, percentage],
                    comment: [
                        "{0} is the actual processed row count; {1} is the optimizer's estimated total row count; {2} is their ratio as a localized percentage, which can exceed 100%.",
                    ],
                }),
            liveEstimatedProgress: (percentage: string) =>
                l10n.t("Estimated query progress: {0}", percentage),
            liveEstimatedProgressLessThan: (percentage: string) =>
                l10n.t({
                    message: "Estimated query progress: <{0}",
                    args: [percentage],
                    comment: [
                        "{0} is a localized percentage. The < symbol means progress is positive but less than that percentage.",
                    ],
                }),
            liveEstimatedProgressDescription: l10n.t(
                "Estimated from pipeline input rows and plan costs adjusted using observed row counts. Inaccurate row estimates can affect progress; it stays below 100% while the query is running.",
            ),
            livePlanDescription: l10n.t(
                "Live plan of the running statement. Row counts refresh while it runs.",
            ),
            executionPlanGraph: (planNumber: number) =>
                l10n.t({
                    message: "Execution plan {0}, use arrow keys to navigate between nodes",
                    args: [planNumber],
                    comment: ["{0} is the one-based execution plan number"],
                }),
            executionPlanDetails: l10n.t("Execution plan details"),
            expandNode: (name: string) =>
                l10n.t({
                    message: "Expand {0}",
                    args: [name],
                    comment: ["{0} is the name of an execution plan operation"],
                }),
            collapseNode: (name: string) =>
                l10n.t({
                    message: "Collapse {0}",
                    args: [name],
                    comment: ["{0} is the name of an execution plan operation"],
                }),
        };
    }

    public get userFeedback() {
        return {
            primaryJobRole: l10n.t("Which of the following best describes your primary job role?"),
            selectJobRole: l10n.t("Select a role (optional)"),
            applicationDeveloper: l10n.t("Application Developer"),
            databaseDeveloper: l10n.t("Database Developer"),
            databaseAdministrator: l10n.t("Database Administrator"),
            dataEngineer: l10n.t("Data Engineer"),
            dataAnalyst: l10n.t("Data Analyst / BI Professional"),
            dataScientist: l10n.t("Data Scientist"),
            dataArchitect: l10n.t("Data Architect"),
            itDevOpsProfessional: l10n.t("IT / DevOps Professional"),
            otherJobRole: l10n.t("Other (Please specify)"),
            specifyJobRole: l10n.t("Please specify your job role (optional)"),
            microsoftWouldLikeYourFeedback: l10n.t("Microsoft would like your feedback"),
            overallHowSatisfiedAreYouWithMSSQLExtension: l10n.t(
                "Overall, how satisfied are you with the MSSQL extension?",
            ),
            verySatisfied: l10n.t("Very Satisfied"),
            satisfied: l10n.t("Satisfied"),
            dissatisfied: l10n.t("Dissatisfied"),
            veryDissatisfied: l10n.t("Very Dissatisfied"),
            submit: l10n.t("Submit"),
            notLikelyAtAll: l10n.t("Not likely at all"),
            extremelyLikely: l10n.t("Extremely likely"),
            privacyNotice: l10n.t("Privacy notice"),
            privacyStatement: l10n.t("Privacy Statement"),
            feedbackStatementLong: l10n.t(
                "Microsoft will process the feedback you submit pursuant to your organization’s instructions in order to improve your and your organization’s experience with this product. If you have any questions about the use of feedback data, please contact your tenant administrator. Processing of feedback data is governed by the Microsoft Products and Services Data Protection Addendum between your organization and Microsoft, and the feedback you submit is considered Personal Data under that addendum.",
            ),
        };
    }

    public get queryResult() {
        return {
            resultTabTooltip: (shortcut?: string) => {
                if (shortcut) {
                    return l10n.t({
                        message: "Results ({0})",
                        args: [shortcut],
                        comment: ["{0} is the keyboard shortcut for the results tab"],
                    });
                }
                return l10n.t("Results");
            },
            results: (count: number) =>
                l10n.t({
                    message: "Results ({0})",
                    args: [count],
                    comment: ["{0} is the number of results"],
                }),
            messagesTabTooltip: (shortcut?: string) => {
                if (shortcut) {
                    return l10n.t({
                        message: "Messages ({0})",
                        args: [shortcut],
                        comment: ["{0} is the keyboard shortcut for the messages tab"],
                    });
                }
                return l10n.t("Messages");
            },
            messages: l10n.t("Messages"),
            timestamp: l10n.t("Timestamp"),
            message: l10n.t("Message"),
            openResultInNewTab: l10n.t("Open in New Tab"),
            resultsToolbar: l10n.t("Results toolbar"),
            showplanXML: l10n.t("Showplan XML"),
            sortAscending: l10n.t("Sort Ascending"),
            sortDescending: l10n.t("Sort Descending"),
            clearSort: l10n.t("Clear Sort"),
            saveAsCsv: (shortcut: string) => {
                if (shortcut) {
                    return l10n.t({
                        message: "Save as CSV ({0})",
                        args: [shortcut],
                        comment: ["{0} is the keyboard shortcut for saving as CSV"],
                    });
                }
                return l10n.t("Save as CSV");
            },
            saveAsExcel: (shortcut: string) => {
                if (shortcut) {
                    return l10n.t({
                        message: "Save as Excel ({0})",
                        args: [shortcut],
                        comment: ["{0} is the keyboard shortcut for saving as Excel"],
                    });
                }
                return l10n.t("Save as Excel");
            },
            saveAsJson: (shortcut: string) => {
                if (shortcut) {
                    return l10n.t({
                        message: "Save as JSON ({0})",
                        args: [shortcut],
                        comment: ["{0} is the keyboard shortcut for saving as JSON"],
                    });
                }
                return l10n.t("Save as JSON");
            },
            saveAsInsert: (shortcut: string) => {
                if (shortcut) {
                    return l10n.t({
                        message: "Save as INSERT INTO ({0})",
                        args: [shortcut],
                        comment: ["{0} is the keyboard shortcut for saving as INSERT INTO"],
                    });
                }
                return l10n.t("Save as INSERT INTO");
            },
            moreQueryActions: l10n.t("More Query Actions"),
            clickHereToHideThisPanel: l10n.t("Hide this panel"),
            queryPlan: (count: number) => {
                return l10n.t({
                    message: "Query Plan ({0})",
                    args: [count],
                    comment: ["{0} is the number of query plans"],
                });
            },
            queryPlanTooltip: (shortcut?: string) => {
                if (shortcut) {
                    return l10n.t({
                        message: "Query Plan ({0})",
                        args: [shortcut],
                        comment: ["{0} is the keyboard shortcut for the query plan tab"],
                    });
                }
                return l10n.t("Query Plan");
            },
            selectAll: l10n.t("Select All"),
            copy: l10n.t("Copy"),
            copyWithHeaders: l10n.t("Copy with Headers"),
            copyHeaders: l10n.t("Copy Headers"),
            errorFailedToParseQueryResultData: l10n.t("Error: Failed to parse query result data."),
            errorUnrecognizedQueryResultData: l10n.t("Error: Unrecognized query result data."),
            saveAsCSV: l10n.t("Save as CSV"),
            saveAsExcelLabel: l10n.t("Save as Excel"),
            saveAsJSON: l10n.t("Save as JSON"),
            exportToolbarForResultSet: (resultSetIndex: number) =>
                l10n.t({
                    message: "Export toolbar for result set {0}",
                    args: [resultSetIndex],
                    comment: ["{0} is the result set number (1-based index)"],
                }),
            copyAs: l10n.t("Copy as..."),
            copyAsCsv: l10n.t("Copy as CSV"),
            copyAsJson: l10n.t("Copy as JSON"),
            copyAsInClause: l10n.t("Copy as IN clause"),
            copyAsInsertInto: l10n.t("Copy as INSERT INTO"),
            copyAsInClauseRequiresSingleColumn: l10n.t(
                "Copying as an IN clause requires selecting exactly one column.",
            ),
            null: l10n.t("NULL"),
            blankString: l10n.t("Blanks"),
            apply: l10n.t("Apply"),
            clear: l10n.t("Clear"),
            search: l10n.t("Search..."),
            close: l10n.t("Close"),
            maximize: (shortcut: string) => {
                if (shortcut) {
                    return l10n.t({
                        message: "Maximize ({0})",
                        args: [shortcut],
                        comment: ["{0} is the keyboard shortcut for maximizing the grid"],
                    });
                }
                return l10n.t("Maximize");
            },
            restore: (shortcut: string) => {
                if (shortcut) {
                    return l10n.t({
                        message: "Restore ({0})",
                        args: [shortcut],
                        comment: ["{0} is the keyboard shortcut for restoring the grid"],
                    });
                }
                return l10n.t("Restore");
            },
            toggleToGridView: (shortcut: string) => {
                if (shortcut) {
                    return l10n.t({
                        message: "Switch to Grid View ({0})",
                        args: [shortcut],
                        comment: ["{0} is the keyboard shortcut for switching to grid view"],
                    });
                }
                return l10n.t("Switch to Grid View");
            },
            toggleToTextView: (shortcut: string) => {
                if (shortcut) {
                    return l10n.t({
                        message: "Switch to Text View ({0})",
                        args: [shortcut],
                        comment: ["{0} is the keyboard shortcut for switching to text view"],
                    });
                }
                return l10n.t("Switch to Text View");
            },
            gridView: l10n.t("Grid View"),
            textView: l10n.t("Text View"),
            noResultsToDisplay: l10n.t("No results to display"),
            errorGeneratingTextView: l10n.t(
                "Error generating text view. Please try switching back to grid view.",
            ),
            rowsAffected: (rowCount: number) => {
                switch (rowCount) {
                    case 0:
                        return l10n.t("(0 rows affected)");
                    case 1:
                        return l10n.t("(1 row affected)");
                    default:
                        return l10n.t({
                            message: "({0} rows affected)",
                            args: [rowCount],
                            comment: ["{0} is the number of rows affected"],
                        });
                }
            },
            rowsReturned: (rowCount: number) => {
                switch (rowCount) {
                    case 0:
                        return l10n.t("0 rows returned");
                    case 1:
                        return l10n.t("1 row returned");
                    default:
                        return l10n.t({
                            message: "{0} rows returned",
                            args: [rowCount],
                            comment: ["{0} is the number of rows returned"],
                        });
                }
            },
            rowsCount: (rowCount: number) => {
                switch (rowCount) {
                    case 0:
                        return l10n.t("0 rows");
                    case 1:
                        return l10n.t("1 row");
                    default:
                        return l10n.t({
                            message: "{0} rows",
                            args: [rowCount],
                            comment: ["{0} is the number of rows"],
                        });
                }
            },
            noRowsAffected: l10n.t("No rows affected"),
            selectedItemLabel: l10n.t("Selected"),
            rowsAffectedLabel: l10n.t("Rows"),
            timeLabel: l10n.t("Time"),
            runningLabel: l10n.t("Running"),
            noSelectionSummary: l10n.t("No selection"),
            selectionSummaryCountLabel: l10n.t("Count"),
            selectionSummaryAverageLabel: l10n.t("Avg"),
            selectionSummarySumLabel: l10n.t("Sum"),
            selectionSummaryMinLabel: l10n.t("Min"),
            selectionSummaryMaxLabel: l10n.t("Max"),
            selectionSummaryDistinctLabel: l10n.t("Distinct"),
            selectionSummaryNullLabel: l10n.t("Null"),
            executionCancelled: l10n.t("Execution cancelled"),
            executionTimeUnavailable: l10n.t("Execution time unavailable"),
            runningWithDuration: (duration: string) =>
                l10n.t({
                    message: "Running: {0}",
                    args: [duration],
                    comment: ["{0} is how long the query has been running"],
                }),
            compactMilliseconds: (milliseconds: number) =>
                l10n.t({
                    message: "{0}ms",
                    args: [milliseconds],
                    comment: ["{0} is the number of milliseconds"],
                }),
            compactSeconds: (seconds: number | string) =>
                l10n.t({
                    message: "{0}s",
                    args: [seconds],
                    comment: ["{0} is the number of seconds"],
                }),
            compactMinutes: (minutes: number) =>
                l10n.t({
                    message: "{0}m",
                    args: [minutes],
                    comment: ["{0} is the number of minutes"],
                }),
            compactMinutesSeconds: (minutes: number, seconds: number) =>
                l10n.t({
                    message: "{0}m {1}s",
                    args: [minutes, seconds],
                    comment: ["{0} is the number of minutes", "{1} is the number of seconds"],
                }),
            compactHours: (hours: number) =>
                l10n.t({
                    message: "{0}h",
                    args: [hours],
                    comment: ["{0} is the number of hours"],
                }),
            compactHoursMinutes: (hours: number, minutes: number) =>
                l10n.t({
                    message: "{0}h {1}m",
                    args: [hours, minutes],
                    comment: ["{0} is the number of hours", "{1} is the number of minutes"],
                }),
            resultSet: (batchNumber: number, queryNumber: number) =>
                l10n.t({
                    message: "Result Set Batch {0} - Query {1}",
                    args: [batchNumber, queryNumber],
                    comment: ["{0} is the batch number", "{1} is the query number"],
                }),
            loadingTextView: l10n.t("Loading text view..."),
            loadingResultsMessage: l10n.t("Loading results..."),
            noResultsHeader: l10n.t("No results for the active editor"),
            noResultMessage: l10n.t(
                "Run a query in the current editor, or switch to an editor that has results.",
            ),
            failedToStartQuery: l10n.t("Failed to start query."),
            filterOptions: l10n.t("Filter Options"),
            removeSort: l10n.t("Remove Sort"),
            selectedCount: (count: number) =>
                l10n.t({
                    message: "{0} selected",
                    args: [count],
                    comment: ["{0} is the number of selected rows"],
                }),
            sort: l10n.t("Sort"),
            filter: l10n.t("Filter"),
            resize: l10n.t("Resize"),
            copyColumnName: l10n.t("Copy Column Name"),
            resizeColumn: (columnName: string) => {
                return l10n.t({
                    message: "Resize column '{0}'",
                    args: [columnName],
                    comment: ["{0} is the name of the column"],
                });
            },
            enterDesiredColumnWidth: l10n.t("Enter desired column width in pixels"),
            resizeValidationError: (minWidth: number) => {
                return l10n.t({
                    message: "Column width must be at least {0} pixels.",
                    args: [minWidth],
                    comment: ["{0} is the minimum column width in pixels"],
                });
            },
        };
    }

    public get multiResults() {
        return {
            resultsList: l10n.t("Query results"),
            resultSetCount: (count: number) =>
                l10n.t({
                    message: "Result sets: {0}",
                    args: [count],
                    comment: ["{0} is the number of result sets the query returned"],
                }),
            running: l10n.t("Running"),
            hasErrors: l10n.t("Completed with errors"),
            closedEditorTitle: (title: string) =>
                l10n.t({
                    message: "{0} (closed)",
                    args: [title],
                    comment: ["{0} is the name of a query file whose editor has been closed"],
                }),
            closedEditorTooltip: l10n.t(
                "The editor for these results is closed. The results stay until you close them.",
            ),
            closeResults: l10n.t("Close Results"),
            moveToNewGroup: l10n.t("Move to New Group"),
            joinGroup: l10n.t("Join Group"),
            resultActions: (title: string) =>
                l10n.t({
                    message: "Actions for {0}",
                    args: [title],
                    comment: ["{0} is the name of a query file"],
                }),
            resultsFor: (title: string) =>
                l10n.t({
                    message: "Results for {0}",
                    args: [title],
                    comment: ["{0} is the name of a query file"],
                }),
            noResultsHeader: l10n.t("No query results"),
            noResultsMessage: l10n.t(
                "Run a query to see its results here. Drag results onto each other to view them side by side.",
            ),
        };
    }

    public get schemaDesigner() {
        return {
            schema: l10n.t("Schema"),
            columns: l10n.t("Columns"),
            newColumn: l10n.t("Add new column"),
            name: l10n.t("Name"),
            table: l10n.t("Table"),
            foreignKeys: l10n.t("Foreign Keys"),
            save: l10n.t("Save"),
            add: l10n.t("Add"),
            cancel: l10n.t("Cancel"),
            dataType: l10n.t("Type"),
            primaryKey: l10n.t("Primary Key"),
            delete: l10n.t("Delete"),
            cannotDeleteColumnUsedInForeignKey: l10n.t(
                "Cannot delete column because it is used by a foreign key.",
            ),
            cannotDeleteColumnReferencedByForeignKey: l10n.t(
                "Cannot delete column because it is referenced by a foreign key.",
            ),
            cannotDeleteColumnUsedByForeignKeyRelations: l10n.t(
                "Cannot delete column because it is part of foreign key relationships.",
            ),
            newForeignKey: l10n.t("Add new foreign key"),
            foreignKeyIndex: (index: number) =>
                l10n.t({
                    message: "Foreign Key {0}",
                    args: [index],
                    comment: ["{0} is the index of the foreign key"],
                }),
            sourceColumn: l10n.t("Source Column"),
            targetTable: l10n.t("Target Table"),
            foreignColumn: l10n.t("Foreign Column"),
            zoomIn: l10n.t("Zoom In"),
            zoomOut: l10n.t("Zoom Out"),
            zoomToFit: l10n.t("Zoom to Fit"),
            export: l10n.t("Export"),
            addTable: l10n.t("Add Table"),
            autoArrange: l10n.t("Auto Arrange"),
            autoArrangeConfirmation: l10n.t("Auto Arrange Confirmation"),
            autoArrangeConfirmationContent: l10n.t(
                "Auto Arrange will automatically reposition all diagram elements based on optimal layout algorithms. Any custom positioning you've created will be lost. Do you want to proceed with auto-arranging your schema diagram?",
            ),
            filter: (selectedTablesCount: number) => {
                if (selectedTablesCount === 0) {
                    return l10n.t("Filter");
                } else {
                    return l10n.t({
                        message: "Filter ({0})",
                        args: [selectedTablesCount],
                        comment: ["{0} is the number of selected tables"],
                    });
                }
            },
            clearFilter: l10n.t("Clear All"),
            applyFilter: l10n.t("Apply"),
            publishChanges: l10n.t("Apply Changes"),
            openCopilotForSchemaDesigner: l10n.t("Chat"),
            openCopilotForSchemaDesignerTooltip: l10n.t("Open in GitHub Copilot Chat"),
            askGithubCopilotToFix: l10n.t("Ask GitHub Copilot to Fix"),
            askGithubCopilotToFixTooltip: l10n.t(
                "Open GitHub Copilot Chat to help fix these errors",
            ),
            schemaDesignerCopilotDiscoveryTitle: l10n.t("Design Schemas with GitHub Copilot"),
            schemaDesignerCopilotDiscoveryBody: l10n.t(
                "Ask questions or propose schema changes in chat, and GitHub Copilot updates the schema instantly in the diagram.",
            ),
            dabCopilotDiscoveryTitle: l10n.t("Build APIs with GitHub Copilot"),
            dabCopilotDiscoveryBody: l10n.t(
                "Use GitHub Copilot chat to review or change the API configuration. Changes apply here immediately.",
            ),
            editTable: l10n.t("Edit Table"),
            openInEditor: l10n.t("Open in Editor"),
            changedTables: l10n.t("Changed Tables"),
            createAsScript: l10n.t("Create as Script"),
            details: l10n.t("Details"),
            script: l10n.t("Script"),
            newColumnMapping: l10n.t("New column mapping"),
            columnName: l10n.t("Column Name"),
            dismiss: l10n.t("Dismiss"),
            tableNameRepeatedError: (tableName: string) =>
                l10n.t({
                    message: "Table '{0}' already exists",
                    args: [tableName],
                    comment: ["{0} is the table name"],
                }),
            tableNameEmptyError: l10n.t("Table name cannot be empty"),
            tableNotFound: (tableName: string) =>
                l10n.t({
                    message: "Table '{0}' not found",
                    args: [tableName],
                    comment: ["{0} is the table name"],
                }),
            schemaDesignerNotInitialized: l10n.t("Schema designer is not initialized."),
            invalidTablePayload: l10n.t(
                "Invalid table payload. Expected table with columns array.",
            ),
            failedToAddTable: l10n.t("Failed to add table."),
            failedToUpdateTable: l10n.t("Failed to update table."),
            failedToApplySchema: l10n.t("Failed to apply schema."),
            failedToDeleteTable: l10n.t("Failed to delete table."),
            tableIdAlreadyExists: l10n.t("Table id already exists."),
            foreignKeyMappingRequired: l10n.t("Foreign key column mappings are required."),
            foreignKeyMappingLengthMismatch: l10n.t(
                "Foreign key column mappings must be the same length.",
            ),
            invalidForeignKey: l10n.t("Invalid foreign key."),
            tableMustHaveColumns: l10n.t("Table must include at least one column."),
            schemaNotAvailable: (schema: string) =>
                l10n.t({
                    message: "Schema '{0}' is not available.",
                    args: [schema],
                    comment: ["{0} is the schema name"],
                }),
            referencedTableNotFound: (tableName: string) =>
                l10n.t({
                    message: "Referenced table '{0}' not found",
                    args: [tableName],
                    comment: ["{0} is the table name"],
                }),
            columnNotFound: (columnName: string) =>
                l10n.t({
                    message: "Column '{0}' not found",
                    args: [columnName],
                    comment: ["{0} is the column name"],
                }),
            referencedColumnNotFound: (columnName: string) =>
                l10n.t({
                    message: "Referenced column '{0}' not found",
                    args: [columnName],
                    comment: ["{0} is the column name"],
                }),
            incompatibleDataTypes: (
                dataType: string,
                sourceColumn: string,
                targetDataType: string,
                targetColumn: string,
            ) =>
                l10n.t({
                    message:
                        "Data type mismatch: '{0}' in column '{1}' incompatible with '{2}' in '{3}'",
                    args: [dataType, sourceColumn, targetDataType, targetColumn],
                    comment: [
                        "{0} is source data type",
                        "{1} is source column",
                        "{2} is target data type",
                        "{3} is target column",
                    ],
                }),
            incompatibleLength: (
                sourceColumn: string,
                targetColumn: string,
                sourceLength: string,
                targetLength: string,
            ) =>
                l10n.t({
                    message: "Length mismatch: Column '{0}' ({1}) incompatible with '{2}' ({3})",
                    args: [sourceColumn, sourceLength, targetColumn, targetLength],
                    comment: [
                        "{0} is source column",
                        "{1} is source length",
                        "{2} is target column",
                        "{3} is target length",
                    ],
                }),
            incompatiblePrecisionOrScale: (sourceColumn: string, targetColumn: string) =>
                l10n.t({
                    message: "Precision/scale mismatch between '{0}' and '{1}'",
                    args: [sourceColumn, targetColumn],
                    comment: ["{0} is source column", "{1} is target column"],
                }),
            incompatibleScale: (sourceColumn: string, targetColumn: string) =>
                l10n.t({
                    message: "Scale mismatch between '{0}' and '{1}'",
                    args: [sourceColumn, targetColumn],
                    comment: ["{0} is source column", "{1} is target column"],
                }),
            referencedColumnNotPK: (targetColumn: string) =>
                l10n.t({
                    message: "Column '{0}' must be a primary key",
                    args: [targetColumn],
                    comment: ["{0} is the referenced column"],
                }),
            cyclicForeignKeyDetected: (tableName: string, targetTable: string) =>
                l10n.t({
                    message: "Circular reference detected: '{0}' → '{1}' creates a cycle",
                    args: [tableName, targetTable],
                    comment: ["{0} is source table", "{1} is target table"],
                }),
            foreignKeyError: l10n.t("Cannot create foreign key"),
            duplicateForeignKeyColumns: (columnName: string) =>
                l10n.t({
                    message: "Column '{0}' already has a foreign key",
                    args: [columnName],
                    comment: ["{0} is the column name"],
                }),
            foreignKeyNameEmptyWarning: l10n.t("Consider adding a name for this foreign key"),
            foreignKeyNameRepeatedError: (foreignKeyName: string) =>
                l10n.t({
                    message: "Foreign key '{0}' already exists",
                    args: [foreignKeyName],
                    comment: ["{0} is the foreign key name"],
                }),
            tableNodeSubText: (colCount: number) =>
                l10n.t({
                    message: "{0} column data",
                    args: [colCount],
                    comment: ["{0} is the number of columns"],
                }),
            identityColumnFKConstraint: (columnName: string) =>
                l10n.t({
                    message:
                        "Column '{0}' is an identity column and cannot have a cascading foreign key",
                    args: [columnName],
                    comment: ["{0} is the column name"],
                }),
            manageRelationships: l10n.t("Manage relationships"),
            noChangesDetected: l10n.t("No changes detected"),
            allowNull: l10n.t("Allow Null"),
            maxLength: l10n.t("Max Length"),
            isIdentity: l10n.t("Is Identity"),
            scale: l10n.t("Scale"),
            precision: l10n.t("Precision"),
            defaultValue: l10n.t("Default Value"),
            isComputed: l10n.t("Is Computed"),
            computedFormula: l10n.t("Formula"),
            isPersisted: l10n.t("Is Persisted"),
            svg: l10n.t("SVG"),
            png: l10n.t("PNG"),
            jpeg: l10n.t("JPEG"),
            columnNameRepeatedError: (columnName: string) =>
                l10n.t({
                    message: "Column '{0}' already exists",
                    args: [columnName],
                    comment: ["{0} is the column name"],
                }),
            columnNameEmptyError: l10n.t("Column name cannot be empty"),
            columnPKCannotBeNull: (columnName: string) =>
                l10n.t({
                    message: "Column '{0}' cannot be null because it is a primary key",
                    args: [columnName],
                    comment: ["{0} is the column name"],
                }),
            columnMaxLengthEmptyError: l10n.t("Column max length cannot be empty"),
            columnMaxLengthInvalid: (maxLength: string) =>
                l10n.t({
                    message: "Invalid max length '{0}'",
                    args: [maxLength],
                    comment: ["{0} is the max length"],
                }),
            loadingSchemaDesigner: l10n.t("Loading Schema Designer"),
            errorLoadingSchemaDesigner: l10n.t("Error loading Schema Designer"),
            retry: l10n.t("Retry"),
            generatingReport: l10n.t("Generating report, this might take a while..."),
            nWarnings: (warningCount: number) =>
                l10n.t({
                    message: "{0} warnings",
                    args: [warningCount],
                    comment: ["{0} is the number of warnings"],
                }),
            nErrors: (errorCount: number) =>
                l10n.t({
                    message: "{0} errors",
                    args: [errorCount],
                    comment: ["{0} is the number of errors"],
                }),
            openPublishScript: l10n.t("Open Publish Script"),
            Close: l10n.t("Close"),
            publish: l10n.t("Publish"),
            publishingChanges: l10n.t("Publishing Changes"),
            changesPublishedSuccessfully: l10n.t("Changes published successfully"),
            continueEditing: l10n.t("Continue Editing"),
            onUpdate: l10n.t("On Update"),
            onDelete: l10n.t("On Delete"),
            cascade: l10n.t("Cascade"),
            setNull: l10n.t("Set Null"),
            setDefault: l10n.t("Set Default"),
            noAction: l10n.t("No Action"),
            possibleDataLoss: l10n.t("Possible Data Loss detected. Please review the changes."),
            hasWarnings: l10n.t("Warnings detected. Please review the changes."),
            definition: l10n.t("Definition"),
            showDefinition: l10n.t("Show Definition"),
            hideDefinition: l10n.t("Hide Definition"),
            definitionType: l10n.t("Definition type"),
            definitionTypeSql: l10n.t("T-SQL"),
            definitionTypePrisma: l10n.t("Prisma"),
            definitionTypeSequelize: l10n.t("Sequelize"),
            definitionTypeTypeOrm: l10n.t("TypeORM"),
            definitionTypeDrizzle: l10n.t("Drizzle"),
            definitionTypeSqlAlchemy: l10n.t("SQLAlchemy"),
            definitionTypeEfCore: l10n.t("EF Core"),
            addToWorkspace: l10n.t("Add to workspace"),
            copy: l10n.t("Copy"),
            close: l10n.t("Close"),
            deleteConfirmation: l10n.t("Delete Confirmation"),
            deleteConfirmationContent: l10n.t(
                "Are you sure you want to delete the selected items?",
            ),
            undo: l10n.t("Undo"),
            redo: l10n.t("Redo"),
            searchTables: l10n.t("Search tables..."),
            showTableRelationships: l10n.t("Show table relationships"),
            schemaDesignerNavLabel: l10n.t("Visualize and Design Schema"),
            dabNavLabel: l10n.t("Build Data API"),
            showChangesButtonLabel: l10n.t("Show Changes"),
            hideChangesButtonLabel: l10n.t("Hide Changes"),
            showCopilotChangesButtonLabel: l10n.t("Copilot Changes"),
            highlightChanges: l10n.t("Highlight Changes"),
            hideChangesHighlight: l10n.t("Hide Changes Highlight"),
            changesPanelTitle: (changeCount: number) =>
                l10n.t({
                    message: "Changes ({0})",
                    args: [changeCount],
                    comment: ["{0} is the number of schema changes"],
                }),
            copilotChangesPanelTitle: (changeCount: number) =>
                l10n.t({
                    message: "Copilot Changes ({0})",
                    args: [changeCount],
                    comment: ["{0} is the number of copilot changes"],
                }),
            noChangesYet: l10n.t("No changes yet."),
            noChangesYetSubtitle: l10n.t("Edit your schema to see changes here."),
            schemaChangeInTable: (qualifiedTableName: string, changeDescription: string) =>
                l10n.t({
                    message: "{0}: {1}",
                    args: [qualifiedTableName, changeDescription],
                    comment: ["{0} is the qualified table name", "{1} is the change description"],
                }),

            schemaDiff: {
                undefinedValue: l10n.t("undefined"),
                propertyChanged: (
                    propertyDisplayName: string,
                    oldValue: string,
                    newValue: string,
                ) =>
                    l10n.t({
                        message: "{0} changed from '{1}' to '{2}'",
                        args: [propertyDisplayName, oldValue, newValue],
                        comment: [
                            "{0} is the display name of the property",
                            "{1} is the old value",
                            "{2} is the new value",
                        ],
                    }),

                createdTable: (qualifiedTableName: string) =>
                    l10n.t({
                        message: "Created table {0}",
                        args: [qualifiedTableName],
                        comment: ["{0} is the qualified table name"],
                    }),
                deletedTable: (qualifiedTableName: string) =>
                    l10n.t({
                        message: "Deleted table {0}",
                        args: [qualifiedTableName],
                        comment: ["{0} is the qualified table name"],
                    }),
                modifiedTable: (qualifiedTableName: string) =>
                    l10n.t({
                        message: "Modified table {0}",
                        args: [qualifiedTableName],
                        comment: ["{0} is the qualified table name"],
                    }),
                modifiedTableWithChanges: (qualifiedTableName: string, propertyChanges: string) =>
                    l10n.t({
                        message: "Modified table {0}: {1}",
                        args: [qualifiedTableName, propertyChanges],
                        comment: [
                            "{0} is the qualified table name",
                            "{1} is a list of property changes",
                        ],
                    }),

                addedColumn: (columnName: string) =>
                    l10n.t({
                        message: "Added column '{0}'",
                        args: [columnName],
                        comment: ["{0} is the column name"],
                    }),
                deletedColumn: (columnName: string) =>
                    l10n.t({
                        message: "Deleted column '{0}'",
                        args: [columnName],
                        comment: ["{0} is the column name"],
                    }),
                modifiedColumn: (columnName: string) =>
                    l10n.t({
                        message: "Modified column '{0}'",
                        args: [columnName],
                        comment: ["{0} is the column name"],
                    }),
                modifiedColumnWithChanges: (columnName: string, propertyChanges: string) =>
                    l10n.t({
                        message: "Modified column '{0}': {1}",
                        args: [columnName, propertyChanges],
                        comment: ["{0} is the column name", "{1} is a list of property changes"],
                    }),

                addedForeignKey: (foreignKeyName: string) =>
                    l10n.t({
                        message: "Added foreign key '{0}'",
                        args: [foreignKeyName],
                        comment: ["{0} is the foreign key name"],
                    }),
                deletedForeignKey: (foreignKeyName: string) =>
                    l10n.t({
                        message: "Deleted foreign key '{0}'",
                        args: [foreignKeyName],
                        comment: ["{0} is the foreign key name"],
                    }),
                modifiedForeignKey: (foreignKeyName: string) =>
                    l10n.t({
                        message: "Modified foreign key '{0}'",
                        args: [foreignKeyName],
                        comment: ["{0} is the foreign key name"],
                    }),
                modifiedForeignKeyWithChanges: (foreignKeyName: string, propertyChanges: string) =>
                    l10n.t({
                        message: "Modified foreign key '{0}': {1}",
                        args: [foreignKeyName, propertyChanges],
                        comment: [
                            "{0} is the foreign key name",
                            "{1} is a list of property changes",
                        ],
                    }),
            },

            // Changes panel
            changesPanel: {
                // Change type labels
                added: l10n.t("Added"),
                modified: l10n.t("Modified"),
                deleted: l10n.t("Deleted"),

                // Filter tags
                filterAll: l10n.t("All"),
                filterAdded: l10n.t("Added"),
                filterModified: l10n.t("Modified"),
                filterDeleted: l10n.t("Deleted"),
                filterTooltip: l10n.t("Filter changes"),
                filterPanelTitle: l10n.t("Filter Changes"),
                actionTypeLabel: l10n.t("Action Type"),
                objectTypeLabel: l10n.t("Object Type"),
                actionFilterLabel: l10n.t("Action"),
                categoryFilterLabel: l10n.t("Category"),
                clearFilters: l10n.t("Clear all"),
                clearFiltersButton: l10n.t("Clear Filters"),
                applyFilters: l10n.t("Apply"),
                changeCountLabel: (changeCount: number) =>
                    l10n.t({
                        message: "{0} changes",
                        args: [changeCount],
                        comment: ["{0} is the number of property changes"],
                    }),
                propertyHeader: l10n.t("Property"),
                beforeHeader: l10n.t("Before"),
                afterHeader: l10n.t("After"),
                noPropertyChanges: l10n.t("No property changes available."),
                emptyValue: l10n.t("(empty)"),

                // Buttons
                reveal: l10n.t("Reveal"),
                revert: l10n.t("Revert"),

                // Search
                searchPlaceholder: l10n.t("Search changes..."),
                noSearchResults: l10n.t("No changes match your search."),

                // View mode segmented control
                viewModeAriaLabel: l10n.t("Changes view mode"),
                viewModeSchemaChanges: l10n.t("Schema Changes"),
                viewModeSchemaDiff: l10n.t("Schema Diff"),

                // Tooltips
                revealTooltip: l10n.t("Navigate to this item in the diagram"),
                revertTooltip: l10n.t("Revert this change to its original state"),
                cannotRevertForeignKey: l10n.t(
                    "Cannot revert: The referenced table or column has been deleted",
                ),
                cannotRevertDeletedColumn: l10n.t(
                    "Cannot revert: The column is part of a foreign key that references a deleted table",
                ),

                // Categories
                tableCategory: l10n.t("Table"),
                columnCategory: l10n.t("Column"),
                foreignKeyCategory: l10n.t("Foreign Key"),

                // Item count
                itemCount: (count: number) =>
                    l10n.t({
                        message: "{0} change(s)",
                        args: [count],
                        comment: ["{0} is the number of changes"],
                    }),
            },
            accept: l10n.t("Accept"),
            acceptAll: l10n.t("Accept All"),
            undoAll: l10n.t("Undo All"),
            undoAllConfirmation: l10n.t("Undo All Copilot Changes"),
            undoAllConfirmationContent: l10n.t(
                "Are you sure you want to undo all copilot changes? This will revert all tracked changes to their original state.",
            ),
            reject: l10n.t("Reject"),
            reviewingCopilotChange: l10n.t("Reviewing Copilot Change"),
            changeNofM: (current: number, total: number) =>
                l10n.t({
                    message: "Change {0} of {1}",
                    args: [current, total],
                    comment: [
                        "{0} is the current change number",
                        "{1} is the total number of changes",
                    ],
                }),
            copilotUnknown: l10n.t("Unknown"),
            copilotOnDelete: l10n.t("On Delete"),
            copilotOnUpdate: l10n.t("On Update"),
            copilotReferencedSchema: l10n.t("Referenced schema"),
            copilotReferencedTable: l10n.t("Referenced table"),
            copilotReferencedColumns: l10n.t("Referenced columns"),
            copilotForeignKeys: l10n.t("Foreign keys"),
            copilotDataType: l10n.t("Data type"),
            copilotPrimaryKey: l10n.t("Primary key"),
            copilotAllowNull: l10n.t("Allow null"),
            copilotPropertySummaryMore: (firstProperty: string, additionalCount: number) =>
                l10n.t({
                    message: "{0}, +{1} more",
                    args: [firstProperty, additionalCount],
                    comment: [
                        "{0} is the first changed property label",
                        "{1} is the count of additional changed properties",
                    ],
                }),

            // DAB (Data API builder) strings
            dabTitle: l10n.t("Data API builder Configuration"),
            apiType: l10n.t("API Type"),
            restApi: l10n.t("REST API"),
            graphql: l10n.t("GraphQL"),
            mcp: l10n.t("MCP"),
            enableRestForEntity: l10n.t("Expose this entity through REST"),
            enableRestForEntityHelp: l10n.t(
                "Enable REST in API Type to expose this entity through REST.",
            ),
            enableGraphQLForEntity: l10n.t("Expose this entity through GraphQL"),
            enableGraphQLForEntityHelp: l10n.t(
                "Enable GraphQL in API Type to expose this entity through GraphQL.",
            ),
            enableMcpForEntity: l10n.t("Expose this entity through MCP"),
            enableMcpForEntityHelp: l10n.t(
                "To expose this entity through MCP, enable MCP in API type.",
            ),
            storedProcedureRestMethods: l10n.t("Stored procedure REST methods"),
            storedProcedureRestMethodsHelp: l10n.t(
                "Select the HTTP method that can execute this stored procedure. DAB defaults to POST.",
            ),
            storedProcedureGraphQLOperation: l10n.t("Stored procedure GraphQL operation"),
            storedProcedureGraphQLOperationHelp: l10n.t(
                "Choose whether this stored procedure appears as a GraphQL mutation or query. DAB defaults to mutation.",
            ),
            graphqlMutation: l10n.t("Mutation"),
            graphqlQuery: l10n.t("Query"),
            mcpCustomTool: l10n.t("MCP custom tool"),
            mcpDmlTools: l10n.t("MCP DML tools"),
            exposeAsMcpCustomTool: l10n.t("Expose as MCP custom tool"),
            exposeAsMcpCustomToolHelp: l10n.t(
                "Creates a dedicated MCP tool for this stored procedure. When disabled, the procedure can still be available through generic MCP execute tools if MCP is enabled.",
            ),
            exposeAsMcpDmlTools: l10n.t("Expose as MCP DML tools"),
            exposeAsMcpDmlToolsHelp: l10n.t(
                "Allows MCP clients to use generic create, read, update, and delete tools for this table.",
            ),
            enableMcpForDmlToolsHelp: l10n.t(
                "Enable MCP in API Type to use this DML tools setting.",
            ),
            enableMcpForCustomToolHelp: l10n.t(
                "Enable MCP in API Type to use this custom tool setting.",
            ),
            mcpDmlToolsHelp: l10n.t("DML tools expose this entity through generic MCP tools."),
            mcpStoredProcedureDmlToolsHelp: l10n.t(
                "DML tools expose this stored procedure through generic execute tools.",
            ),
            mcpCustomToolHelp: l10n.t(
                "Custom tool creates a dedicated MCP tool for this stored procedure.",
            ),
            apiTypeNotEnabledGlobally: (apiType: string) =>
                l10n.t({
                    message: "{0} is not enabled globally",
                    args: [apiType],
                    comment: ["{0} is the API type, e.g. REST, GraphQL, or MCP"],
                }),
            enableApiTypeForEntity: (apiType: string) =>
                l10n.t({
                    message: "To expose this entity, enable {0} in API type.",
                    args: [apiType],
                    comment: ["{0} is the API type, e.g. REST, GraphQL, or MCP"],
                }),
            enableApiTypeGlobally: (apiType: string) =>
                l10n.t({
                    message: "Enable {0} globally",
                    args: [apiType],
                    comment: ["{0} is the API type, e.g. REST, GraphQL, or MCP"],
                }),
            all: l10n.t("All"),
            entityEndpoints: l10n.t("Entity Endpoints"),
            allSchemas: l10n.t("All Schemas"),
            filterEntities: l10n.t("Filter entities..."),
            filterEntitiesTitle: l10n.t("Filter entities"),
            status: l10n.t("Status"),
            objectType: l10n.t("Object type"),
            exposedVia: l10n.t("Exposed via"),
            authMode: l10n.t("Auth mode"),
            notExposed: l10n.t("Not exposed"),
            noPermissions: l10n.t("No permissions"),
            clearAllFilters: l10n.t("Clear all"),
            entityStatusFilterLabel: (status: "all" | "enabled" | "disabled" | "warnings") => {
                switch (status) {
                    case "enabled":
                        return l10n.t("Enabled");
                    case "disabled":
                        return l10n.t("Disabled");
                    case "warnings":
                        return l10n.t("Warnings");
                    case "all":
                        return l10n.t("All");
                }
            },
            nOfMEnabled: (enabled: number, total: number) =>
                l10n.t({
                    message: "{0} of {1} enabled",
                    args: [enabled, total],
                    comment: [
                        "{0} is the number of enabled entities",
                        "{1} is the total number of entities",
                    ],
                }),
            create: l10n.t("Create"),
            read: l10n.t("Read"),
            update: l10n.t("Update"),
            execute: l10n.t("Execute"),
            executeShort: l10n.t("Exec"),
            view: l10n.t("View"),
            storedProcedure: l10n.t("Stored Procedure"),
            tables: l10n.t("Tables"),
            views: l10n.t("Views"),
            storedProcedures: l10n.t("Stored Procedures"),
            invalidEntityReference: l10n.t(
                "Invalid entity reference. Use either id OR schemaName+tableName OR schemaName+sourceName+sourceType.",
            ),
            invalidColumnReference: l10n.t("Invalid column reference. Use either id OR name."),
            entityNotFound: (entityRef: string) =>
                l10n.t({
                    message: "Entity not found: {0}",
                    args: [entityRef],
                    comment: ["{0} is the entity reference"],
                }),
            entityReferenceNotUnique: (entityRef: string) =>
                l10n.t({
                    message: "Entity reference resolved to more than one entity: {0}",
                    args: [entityRef],
                    comment: ["{0} is the entity reference"],
                }),
            dabColumnNotFound: (columnRef: string) =>
                l10n.t({
                    message: "Column not found: {0}",
                    args: [columnRef],
                    comment: ["{0} is the column reference"],
                }),
            columnReferenceNotUnique: (columnRef: string) =>
                l10n.t({
                    message: "Column reference resolved to more than one column: {0}",
                    args: [columnRef],
                    comment: ["{0} is the column reference"],
                }),
            unsupportedByDataApiBuilder: l10n.t("Unsupported by Data API builder."),
            entityNotSupportedByDataApiBuilder: (entityName: string, reason: string) =>
                l10n.t({
                    message: "Entity '{0}' is not supported by Data API builder. {1}",
                    args: [entityName, reason],
                    comment: ["{0} is the entity name", "{1} is why the entity is unsupported"],
                }),
            bulkActions: l10n.t("Bulk Actions"),
            enableAllEntities: l10n.t("Enable all entities"),
            disableAllEntities: l10n.t("Disable all entities"),
            makeReadOnly: l10n.t("Make everything read-only"),
            enableAllCruds: l10n.t("Enable all CRUD operations"),
            includeAllColumns: l10n.t("Include all columns"),
            customizeColumnAccess: l10n.t("Customize column access"),
            entityNameDescription: l10n.t("Entity name used in API routes"),
            viewConfig: l10n.t("View Config"),
            deploy: l10n.t("Deploy"),
            atLeastOneApiTypeRequired: l10n.t("At least one API type must be selected."),
            missingLogicalKeyRequired: l10n.t(
                "Select at least one logical key column to expose this table or view.",
            ),
            backToSchema: l10n.t("Back to Schema"),
            designApi: l10n.t("Design API"),
            // DAB Advanced Settings Dialog
            advancedEntityConfiguration: l10n.t("Advanced Entity Configuration"),
            identity: l10n.t("Identity"),
            rest: l10n.t("REST"),
            entityName: l10n.t("Entity Name"),
            authorizationRole: l10n.t("Permissions"),
            authorizationRoleHelp: l10n.t("Define who can access this endpoint"),
            authorizationRoleStoredProcedureHelp: l10n.t(
                "Define who can execute this stored procedure",
            ),
            disabledGlobally: l10n.t("Disabled globally"),
            anonymous: l10n.t("Anonymous"),
            anonymousShort: l10n.t("Anon"),
            anonymousDescription: l10n.t("No authentication required"),
            authenticated: l10n.t("Authenticated"),
            authenticatedShort: l10n.t("Auth"),
            authenticatedDescription: l10n.t("Requires user authentication"),
            allowedActions: l10n.t("Actions"),
            customizeColumns: l10n.t("Customize columns"),
            done: l10n.t("Done"),
            description: l10n.t("Description"),
            parameters: l10n.t("Parameters"),
            alias: l10n.t("Alias"),
            key: l10n.t("Key"),
            logicalKey: l10n.t("Logical key"),
            expose: l10n.t("Expose"),
            exposed: l10n.t("Exposed"),
            hidden: l10n.t("Hidden"),
            required: l10n.t("Required"),
            requiredParameter: l10n.t("Required parameter"),
            optional: l10n.t("Optional"),
            noColumnsDiscovered: l10n.t("No columns found for this entity."),
            filterColumns: l10n.t("Filter columns..."),
            noColumnsMatchFilter: l10n.t("No columns match the current filter."),
            noParametersDiscovered: l10n.t("No parameters found for this stored procedure."),
            customRestPath: l10n.t("Custom REST Path"),
            customRestPathHelp: l10n.t("Optional - Override default api/entityName path"),
            customGraphQLType: l10n.t("Custom GraphQL Type"),
            customGraphQLSingularType: l10n.t("Custom GraphQL Singular Type"),
            customGraphQLSingularTypeHelp: l10n.t(
                "Optional - Override default GraphQL singular type name",
            ),
            customGraphQLPluralType: l10n.t("Custom GraphQL Plural Type"),
            customGraphQLPluralTypeHelp: l10n.t(
                "Optional - Override default GraphQL plural type name",
            ),
            applyChanges: l10n.t("Apply Changes"),
            source: l10n.t("Source"),
            sourceWithName: (sourceName: string) =>
                l10n.t({
                    message: "Source: {0}",
                    args: [sourceName],
                    comment: ["{0} is the fully qualified DAB source object name"],
                }),
            loading: l10n.t("Loading..."),
            initializingDabConfig: l10n.t("Initializing DAB configuration..."),
            noEntitiesFound: l10n.t("No entities found"),
            selectAllEntities: l10n.t("Select all entities"),
            toggleAllEntitiesInSchema: (schemaName: string) =>
                l10n.t({
                    message: "Toggle all entities in {0}",
                    args: [schemaName],
                    comment: ["{0} is the schema name"],
                }),
            toggleAllEntitiesInObjectGroup: (sourceType: string, schemaName: string) =>
                l10n.t({
                    message: "Toggle all {0} in schema {1}",
                    args: [sourceType, schemaName],
                    comment: ["{0} is the source type", "{1} is the schema name"],
                }),
            enableEntity: (entityName: string) =>
                l10n.t({
                    message: "Enable {0}",
                    args: [entityName],
                    comment: ["{0} is the entity name"],
                }),
            includeEntity: (entityName: string) =>
                l10n.t({
                    message: "Include {0}",
                    args: [entityName],
                    comment: ["{0} is the entity name"],
                }),
            toggleEntityColumns: (entityName: string) =>
                l10n.t({
                    message: "Toggle columns for {0}",
                    args: [entityName],
                    comment: ["{0} is the entity name"],
                }),
            exposeColumn: (columnName: string) =>
                l10n.t({
                    message: "Expose {0}",
                    args: [columnName],
                    comment: ["{0} is the backing database column name"],
                }),
            primaryKeyColumnExposureLocked: (columnName: string) =>
                l10n.t({
                    message: "{0} is a primary key column and can't be disabled.",
                    args: [columnName],
                    comment: ["{0} is the backing database column name"],
                }),
            logicalKeyColumnExposureLocked: (columnName: string) =>
                l10n.t({
                    message: "{0} is a logical key column. It cannot be hidden.",
                    args: [columnName],
                    comment: ["{0} is the backing database column name"],
                }),
            actionForEntity: (action: string, entityName: string) =>
                l10n.t({
                    message: "{0} action for {1}",
                    args: [action, entityName],
                    comment: [
                        "{0} is the action name (Create, Read, etc.)",
                        "{1} is the entity name",
                    ],
                }),
            settingsForEntity: (entityName: string) =>
                l10n.t({
                    message: "Settings for {0}",
                    args: [entityName],
                    comment: ["{0} is the entity name"],
                }),
            selectAllAction: (action: string) =>
                l10n.t({
                    message: "Select all {0}",
                    args: [action],
                    comment: ["{0} is the action name (Create, Read, etc.)"],
                }),

            dockerDesktopRequirement: l10n.t(
                "Requires Docker Desktop to be installed and running.",
            ),
            containerName: l10n.t("Container Name"),
            port: l10n.t("Port"),
            portInvalid: l10n.t("Port must be between 1 and 65535"),
            deploymentFailed: l10n.t("Deployment Failed"),
            copyUrl: (apiType: string) =>
                l10n.t({
                    message: "Copy {0} URL",
                    args: [apiType],
                    comment: ["{0} is the API type name, e.g. REST API or GraphQL"],
                }),
            addToVSCode: l10n.t("Add to VS Code"),
            addMcpServerToWorkspace: l10n.t("Add MCP server to workspace configuration"),
            mcpServerAdded: l10n.t("Added"),
            viewSwagger: l10n.t("View Swagger"),
            openNitro: l10n.t("Open Nitro"),

            // DAB Deployments dialog
            deployDataApiBuilder: l10n.t("Deploy Data API builder"),
            deploymentTarget: l10n.t("Deployment target"),
            dabDeploymentWaiting: l10n.t("Complete the step below to start the API."),
            dabDeploymentFailed: l10n.t("A step failed. Fix the issue and retry."),
            showDeploymentLog: l10n.t("Show log"),
            dabStepDone: l10n.t("Done"),
            dabStepWaitingForYou: l10n.t("Waiting for you"),
            dabStepCheckDocker: l10n.t("Check Docker"),
            dabStepCheckDockerRunning: l10n.t("Checking for Docker"),
            dabStepStartDocker: l10n.t("Start Docker"),
            dabStepStartDockerRunning: l10n.t("Starting Docker Desktop"),
            dabStepDockerEngine: l10n.t("Wait for Docker engine"),
            dabStepDockerEngineRunning: l10n.t("Waiting for Docker to start"),
            dabStepPullImage: l10n.t("Get Data API builder image"),
            dabStepPullImageRunning: l10n.t("Downloading the container image"),
            dabStepStartContainerRunning: l10n.t("Creating and starting the container"),
            dabStepPrepareCli: l10n.t("Prepare Data API builder"),
            dabStepPrepareCliRunning: l10n.t("Downloading the CLI and .NET runtime"),
            dabStepCheckDotnet: l10n.t("Check .NET runtime"),
            dabStepCheckDotnetRunning: l10n.t("Finding a .NET runtime"),
            dabStepGetAzureCli: l10n.t("Get Azure CLI"),
            dabStepGetAzureCliRunning: l10n.t("Checking for the Azure CLI"),
            dabStepSignInEntra: l10n.t("Sign in to Microsoft Entra"),
            dabStepSignInEntraRunning: l10n.t("Checking for an existing sign-in"),
            dabStepSigningInBrowser: l10n.t("Complete sign-in in your browser"),
            dabStepSigningInCode: l10n.t("Enter the code on the sign-in page"),
            dabStepValidateConfig: l10n.t("Validate configuration"),
            dabStepValidateConfigRunning: l10n.t(
                "Validating the configuration against the database",
            ),
            dabStepStartApi: l10n.t("Start API"),
            dabStepStartApiRunning: l10n.t("Launching the engine"),
            dabStepWaitForApi: l10n.t("Wait for API to start"),
            dabStepWaitForApiRunning: l10n.t("Waiting for the API to respond"),
            dabProgressDownloading: (completedMegabytes: number, totalMegabytes: number) =>
                l10n.t({
                    message: "Downloading Azure CLI · {0} of {1} MB",
                    args: [completedMegabytes, totalMegabytes],
                    comment: ["{0} is megabytes downloaded so far", "{1} is the total megabytes"],
                }),
            dabProgressDownloadingUnknownSize: (completedMegabytes: number) =>
                l10n.t({
                    message: "Downloading Azure CLI · {0} MB",
                    args: [completedMegabytes],
                    comment: ["{0} is megabytes downloaded so far"],
                }),
            dabProgressUnpacking: (completedFiles: number, totalFiles: number) =>
                l10n.t({
                    message: "Unpacking · {0} of {1} files",
                    args: [completedFiles, totalFiles],
                    comment: ["{0} is files unpacked so far", "{1} is the total number of files"],
                }),
            dabProgressInstalling: (percent: number) =>
                l10n.t({
                    message: "Installing with pip ({0}%). This can take a few minutes.",
                    args: [percent],
                    comment: ["{0} is the percentage of the install done so far"],
                }),
            dabProgressLoadingEntities: (entityCount: number, elapsed: string) =>
                l10n.t({
                    message: "Loading {0} entities from the database · {1}",
                    args: [entityCount, elapsed],
                    comment: [
                        "{0} is the number of entities",
                        "{1} is the time spent so far, such as 2:05",
                    ],
                }),
            viewChanges: l10n.t("View changes"),
            deploymentConfigChangedBanner: l10n.t(
                "The configuration changed since the last deployment.",
            ),
            deploymentNotRunningBanner: l10n.t("This deployment is not running."),
            deploymentMissingBanner: l10n.t("This deployment no longer exists."),
            deploymentStatusPillMissing: l10n.t("Missing"),
            deploymentTargetShortCli: l10n.t("DAB CLI"),
            deploymentTargetShortDocker: l10n.t("Docker"),
            deploymentMeta: (target: string, port: number, deployed: string) =>
                l10n.t({
                    message: "{0} · Port {1} · {2}",
                    args: [target, port, deployed],
                    comment: [
                        "{0} is where the deployment runs, such as DAB CLI",
                        "{1} is the port number",
                        "{2} is when it was deployed, such as 'Deployed 6 hours ago'",
                    ],
                }),
            deployedToCurrent: l10n.t("Deployed → current"),
            loadingChanges: l10n.t("Loading changes"),
            noConfigChanges: l10n.t("No changes since the last deployment."),
            runInBackground: l10n.t("Run in background"),
            cancelDeployment: l10n.t("Cancel deployment"),
            deployingDataApiBuilder: l10n.t("Deploying Data API builder"),
            updatingDataApiBuilder: l10n.t("Updating Data API builder"),
            dabDeploymentSubtitle: (databaseName: string, status: string) =>
                l10n.t({
                    message: "{0} · {1}",
                    args: [databaseName, status],
                    comment: ["{0} is the database name", "{1} is what the deployment is doing"],
                }),
            dabDeploymentCanceled: l10n.t("The deployment was canceled."),
            browserDidNotOpen: l10n.t("Browser did not open?"),
            entraAccountCaption: l10n.t("Microsoft Entra account for this connection"),
            signIn: l10n.t("Sign in"),
            useCodeInstead: l10n.t("Use a code instead"),
            deviceCodeInstructions: l10n.t("Go to the sign-in page and enter this code:"),
            openSignInPage: l10n.t("Open sign-in page"),
            copyCode: l10n.t("Copy code"),
            showErrorDetails: l10n.t("Show details"),
            hideErrorDetails: l10n.t("Hide details"),
            engineLogs: l10n.t("Engine logs"),
            loadingDeployment: l10n.t("Loading deployment"),
            deploymentStatusRunning: l10n.t("Running"),
            deploymentStatusStopped: l10n.t("Stopped"),
            deploymentStatusUnknown: l10n.t("Status unavailable"),
            deployedOn: (relativeTime: string) =>
                l10n.t({
                    message: "Deployed {0}",
                    args: [relativeTime],
                    comment: ["{0} is a relative time such as '5 minutes ago'"],
                }),
            deployedAt: (timestamp: string) =>
                l10n.t({
                    message: "Deployed at {0}",
                    args: [timestamp],
                    comment: ["{0} is a localized absolute date and time"],
                }),
            justNow: l10n.t("just now"),
            applyDeploymentChanges: l10n.t("Apply changes"),
            restartDeployment: l10n.t("Restart"),
            dabStatusLive: l10n.t("Live"),
            dabStatusStopped: l10n.t("Stopped"),
            dabStatusUnavailable: l10n.t("Unavailable"),
            dabStatusLiveTooltip: (port: number) =>
                l10n.t({
                    message: "Running on port {0}",
                    args: [port],
                    comment: ["{0} is the port number"],
                }),
            dabStatusNotLiveTooltip: (port: number) =>
                l10n.t({
                    message: "Not running (port {0})",
                    args: [port],
                    comment: ["{0} is the port number"],
                }),
            dabDeploymentActions: l10n.t("Deployment actions"),
            dabStatusDeploying: l10n.t("Deploying…"),
            dabStatusUpdating: l10n.t("Updating…"),
            dabStatusSignInNeeded: l10n.t("Sign in needed"),
            dabStatusDeployFailed: l10n.t("Deploy failed"),
            dabStatusChangesTooltip: l10n.t(
                "Configuration changed. Apply the changes to update the API.",
            ),
            copyApiUrl: l10n.t("Copy API URL"),
            stopDeployment: l10n.t("Stop"),
            deleteDeployment: l10n.t("Delete"),
            deleteDeploymentConfirmTitle: l10n.t("Delete deployment?"),
            deleteDeploymentConfirmMessage: (containerName: string) =>
                l10n.t({
                    message:
                        "This stops and removes the container {0}. Its endpoints stop responding.",
                    args: [containerName],
                    comment: ["{0} is the Docker container name"],
                }),
            deleteCliDeploymentConfirmMessage: (name: string) =>
                l10n.t({
                    message:
                        "This stops the engine for {0} and removes its generated configuration. Its endpoints stop responding.",
                    args: [name],
                    comment: ["{0} is the deployment name"],
                }),
            endpointsUnavailableWhenStopped: l10n.t(
                "Restart the deployment to use these endpoints.",
            ),
            deploymentTargetDocker: l10n.t("Local Docker container"),
            deploymentTargetDockerDescription: l10n.t(
                "Run the API in a Docker container on this machine.",
            ),

            // DAB CLI deployment
            deploymentTargetDabCli: l10n.t("Data API builder CLI"),
            deploymentTargetDabCliDescription: l10n.t("Run the API as a local process."),
            deploymentName: l10n.t("Name"),
            // DAB reset configuration
            resetConfig: l10n.t("Reset"),
            resetConfigTooltip: l10n.t("Reset the configuration to the schema defaults"),
            resetConfigConfirmTitle: l10n.t("Reset DAB configuration?"),
            resetConfigConfirmMessage: l10n.t(
                "This discards all entity, action, column, and advanced settings, including changes from Copilot, and rebuilds the configuration from the current schema.",
            ),

            // DAB Unsupported Reasons
            unsupportedNoPrimaryKey: (sourceType: string = "Table") =>
                l10n.t({
                    message: "{0} has no key fields. Data API builder requires at least one.",
                    args: [sourceType],
                    comment: ["{0} is the DAB source type, e.g. Table or View"],
                }),
            unsupportedDataTypes: (columns: string, sourceType: string = "Table") =>
                l10n.t({
                    message: "{0} has column types that Data API builder does not support: {1}",
                    args: [sourceType, columns],
                    comment: [
                        "{0} is the DAB source type, e.g. Table or View",
                        "{1} is a comma-separated list of column names and their data types",
                    ],
                }),
            unsupportedUnnamedResultColumns: l10n.t(
                "A result column has no name. Add an alias to each expression in the result set.",
            ),

            containerLogs: l10n.t("Container logs"),
            showFullErrorMessage: l10n.t("Show full error message"),
            hideFullErrorMessage: l10n.t("Hide full error message"),
        };
    }

    public get schemaCompare() {
        return {
            intro: l10n.t(
                "To compare two schemas, first select a source schema and target schema, then press compare.",
            ),
            selectSourceToCompare: l10n.t("Select a source schema, then press Compare."),
            selectTargetToCompare: l10n.t("Select a target schema, then press Compare."),
            readyToCompare: l10n.t(
                "Press Compare to see the differences between the source and target schemas.",
            ),
            selectSourceSchema: l10n.t("Select Source Schema"),
            selectTargetSchema: l10n.t("Select Target Schema"),
            noDifferences: l10n.t("No schema differences were found."),
            initializingComparison: l10n.t("Comparing..."),
            applyingChanges: l10n.t("Applying changes, this might take a while..."),
            applySucceededRunAgain: l10n.t(
                "Changes applied successfully. Run Schema Compare again to see updated differences.",
            ),
            applyFailedRunAgain: l10n.t(
                "Apply failed. Fix the error and retry, or run Schema Compare again.",
            ),
            connection: l10n.t("Connection"),
            database: l10n.t("Database"),
            selectConnection: l10n.t("Select a connection"),
            noConnectionsFound: l10n.t("No connections found"),
            noDatabasesFound: l10n.t("No databases found"),
            defaultUserName: l10n.t("default"),
            folderStructure: l10n.t("Folder Structure"),
            file: l10n.t("File"),
            flat: l10n.t("Flat"),
            objectType: l10n.t("Object Type"),
            schema: l10n.t("Schema"),
            schemaObjectType: l10n.t("Schema/Object Type"),
            description: l10n.t("Description"),
            settings: l10n.t("Settings"),
            compare: l10n.t("Compare"),
            schemaCompareOptions: l10n.t("Schema Compare Options"),
            searchOptions: l10n.t("Search options..."),
            generalOptions: l10n.t("General Options"),
            includeObjectTypes: l10n.t("Include Object Types"),
            selectAllOptions: l10n.t("Select all options"),
            includeAllObjectTypes: l10n.t("Include all object types"),
            optionDescription: l10n.t("Option Description"),
            allowIncompatiblePlatformDisplayName: l10n.t(
                "Allow incompatible platform during deployment",
            ),
            allowIncompatiblePlatformDescription: l10n.t(
                "Controls whether deployment blocks because of platform compatibility checks. It does not allow Schema Compare between different Azure Synapse or Microsoft Fabric platform types.",
            ),
            reset: l10n.t("Reset"),
            stop: l10n.t("Stop"),
            generateScript: l10n.t("Generate Script"),
            generateScriptToDeployChangesToTarget: l10n.t(
                "Generate script to deploy changes to target",
            ),
            apply: l10n.t("Apply"),
            applyChangesToTarget: l10n.t("Apply changes to target"),
            applyChangesTitle: (targetName: string) =>
                l10n.t({
                    message: "Apply changes to {0}",
                    args: [targetName],
                    comment: [
                        "{0} is the target connection name, optionally followed by a colon and the selected database name",
                    ],
                }),
            createChangesSummary: (count: number) =>
                l10n.t({
                    message: "Create ({0})",
                    args: [count],
                    comment: ["{0} is the total number of objects that will be created"],
                }),
            changeChangesSummary: (count: number) =>
                l10n.t({
                    message: "Change ({0})",
                    args: [count],
                    comment: ["{0} is the total number of objects that will be changed"],
                }),
            dropChangesSummary: (count: number) =>
                l10n.t({
                    message: "Drop ({0})",
                    args: [count],
                    comment: ["{0} is the total number of objects that will be dropped"],
                }),
            objectTypeChangeCount: (objectType: string, count: number) =>
                l10n.t({
                    message: "{0}: {1}",
                    args: [objectType, count],
                    comment: [
                        "{0} is a schema object type, such as Table or View",
                        "{1} is the number of objects of that type",
                    ],
                }),
            options: l10n.t("Options"),
            switchDirection: l10n.t("Switch Direction"),
            switchSourceAndTarget: l10n.t("Switch Source and Target"),
            openScmpFile: l10n.t("Open .scmp file"),
            loadSourceTargetAndOptionsSavedInAnScmpFile: l10n.t(
                "Load source, target, and options saved in an .scmp file",
            ),
            saveScmpFile: l10n.t("Save .scmp file"),
            saveSourceAndTargetOptionsAndExcludedElements: l10n.t(
                "Save source and target, options, and excluded elements",
            ),
            groupDifferencesBy: l10n.t("Group differences by"),
            layout: l10n.t("Layout"),
            classicLayout: l10n.t("Classic"),
            simplifiedLayout: l10n.t("Simplified"),
            schemaDifferences: l10n.t("Schema differences"),
            type: l10n.t("Type"),
            object: l10n.t("Object"),
            sourceName: l10n.t("Source Name"),
            include: l10n.t("Include"),
            action: l10n.t("Action"),
            targetName: l10n.t("Target Name"),
            add: l10n.t("Add"),
            change: l10n.t("Change"),
            delete: l10n.t("Delete"),
            differencesSummary: (count: number) =>
                l10n.t({
                    message: "{0} differences",
                    args: [count],
                    comment: ["{0} is the total number of schema differences"],
                }),
            addedDifferencesSummary: (count: number) =>
                l10n.t({
                    message: "{0} add",
                    args: [count],
                    comment: ["{0} is the number of objects that will be added"],
                }),
            changedDifferencesSummary: (count: number) =>
                l10n.t({
                    message: "{0} change",
                    args: [count],
                    comment: ["{0} is the number of objects that will be changed"],
                }),
            deletedDifferencesSummary: (count: number) =>
                l10n.t({
                    message: "{0} delete",
                    args: [count],
                    comment: ["{0} is the number of objects that will be deleted"],
                }),
            filterObjects: l10n.t("Filter objects"),
            filterDifferences: l10n.t("Filter"),
            allSchemas: l10n.t("All schemas"),
            allObjectTypes: l10n.t("All object types"),
            clearFilters: l10n.t("Clear filters"),
            includeAllDifferences: l10n.t("Include or exclude all differences"),
            includedInScript: l10n.t("Included in script"),
            excludedFromScript: l10n.t("Excluded from script"),
            differenceRowLabel: (type: string, name: string, action: string, included: boolean) =>
                l10n.t({
                    message: "{0}, {1}, {2}, {3}",
                    args: [
                        type,
                        name,
                        action,
                        included ? l10n.t("included in script") : l10n.t("excluded from script"),
                    ],
                    comment: [
                        "{0} is the schema object type",
                        "{1} is the schema object name",
                        "{2} is the update action",
                        "{3} indicates whether the difference is included in the generated script",
                    ],
                }),
            differenceGroupLabel: (name: string, count: number) =>
                l10n.t({
                    message: "{0}, {1} differences",
                    args: [name, count],
                    comment: [
                        "{0} is the schema difference group name",
                        "{1} is the number of differences in the group",
                    ],
                }),
            selectedDifferencesSummary: (selectedCount: number, totalCount: number) =>
                l10n.t({
                    message: "{0} of {1} selected",
                    args: [selectedCount, totalCount],
                    comment: [
                        "{0} is the number of included schema differences",
                        "{1} is the total number of schema differences",
                    ],
                }),
            selectSource: l10n.t("Select Source"),
            selectTarget: l10n.t("Select Target"),
            close: l10n.t("Close"),
            dacpacDialogFile: l10n.t("Data-tier Application File (.dacpac)"),
            databaseProject: l10n.t("Database Project"),
            ok: l10n.t("OK"),
            cancel: l10n.t("Cancel"),
            source: l10n.t("Source"),
            target: l10n.t("Target"),
            compareDetails: l10n.t("Comparison Details"),
            differencePosition: (current: number, total: number) =>
                l10n.t({
                    message: "{0} / {1}",
                    args: [current, total],
                    comment: [
                        "{0} is the one-based position of the selected schema difference",
                        "{1} is the total number of visible schema differences",
                    ],
                }),
            affectedChildrenRegionLabel: l10n.t("Affected child objects"),
            constraintsAddedLabel: l10n.t("Constraints added"),
            constraintsChangedLabel: l10n.t("Constraints changed"),
            constraintsDroppedLabel: l10n.t("Constraints dropped"),
            affectedChildrenAdded: (names: string) =>
                l10n.t({
                    message: "Constraints added: {0}",
                    args: [names],
                    comment: [
                        "{0} is a comma-separated list of fully-qualified object names (e.g. '[dbo].[PK_Customers], [dbo].[UQ_Customers_Email]') that will be added under the selected parent object when the diff is applied.",
                    ],
                }),
            affectedChildrenChanged: (names: string) =>
                l10n.t({
                    message: "Constraints changed: {0}",
                    args: [names],
                    comment: [
                        "{0} is a comma-separated list of fully-qualified object names that will be altered under the selected parent object when the diff is applied.",
                    ],
                }),
            affectedChildrenDropped: (names: string) =>
                l10n.t({
                    message: "Constraints dropped: {0}",
                    args: [names],
                    comment: [
                        "{0} is a comma-separated list of fully-qualified object names that will be dropped from under the selected parent object when the diff is applied.",
                    ],
                }),
            thereWasAnErrorUpdatingTheProject: l10n.t("There was an error updating the project"),
            schemaCompareApplyFailed: (errorMessage: string) =>
                l10n.t({
                    message: "Failed to apply changes: '{0}'",
                    args: [errorMessage ? errorMessage : "Unknown"],
                    comment: [
                        "{0} is the error message returned from the publish changes operation",
                    ],
                }),
            openScmpErrorMessage: (errorMessage: string) =>
                l10n.t({
                    message: "Failed to open scmp file: '{0}'",
                    args: [errorMessage ? errorMessage : "Unknown"],
                    comment: ["{0} is the error message returned from the open scmp operation"],
                }),
            saveScmpErrorMessage: (errorMessage: string) =>
                l10n.t({
                    message: "Failed to save scmp file: '{0}'",
                    args: [errorMessage ? errorMessage : "Unknown"],
                    comment: ["{0} is the error message returned from the save scmp operation"],
                }),
            cannotExcludeEntryWithBlockingDependency: (
                diffEntryName: string,
                firstDependentName: string,
            ) =>
                l10n.t({
                    message: "Cannot exclude {0}. Included dependents exist, such as {1}",
                    args: [diffEntryName, firstDependentName],
                    comment: [
                        "{0} is the name of the entry",
                        "{1} is the name of the blocking dependency preventing exclusion.",
                    ],
                }),
            cannotIncludeEntryWithBlockingDependency: (
                diffEntryName: string,
                firstDependentName: string,
            ) =>
                l10n.t({
                    message: "Cannot include {0}. Excluded dependents exist, such as {1}",
                    args: [diffEntryName, firstDependentName],
                    comment: [
                        "{0} is the name of the entry",
                        "{1} is the name of the blocking dependency preventing inclusion.",
                    ],
                }),
            cannotExcludeEntry: (diffEntryName: string) =>
                l10n.t({
                    message: "Cannot exclude {0}. Included dependents exist",
                    args: [diffEntryName],
                    comment: ["{0} is the name of the entry"],
                }),
            cannotIncludeEntry: (diffEntryName: string) =>
                l10n.t({
                    message: "Cannot include {0}. Excluded dependents exist",
                    args: [diffEntryName],
                    comment: ["{0} is the name of the entry"],
                }),
            includeExcludeAllOperationInProgress: l10n.t(
                "Processing include or exclude all differences operation.",
            ),
            updatingDifferenceSelection: l10n.t("Updating difference selection."),
            generatingScript: l10n.t("Generating script."),
        };
    }

    public get publishProject() {
        return {
            publishProject: l10n.t("Publish Project"),
            publishProjectTitle: (projectName: string) =>
                l10n.t({
                    message: "Publish Project - {0}",
                    args: [projectName],
                    comment: ["{0} is the name of the project being published"],
                }),
            SelectPublishProfile: l10n.t("Select Profile"),
            SaveAs: l10n.t("Save As..."),
            generateScript: l10n.t("Generate Script"),
            publish: l10n.t("Publish"),
            advancedOptions: l10n.t("Advanced"),
            advancedPublishSettings: l10n.t("Advanced Publish Options"),
            generalOptions: l10n.t("General Options"),
            ignoreOptions: l10n.t("Ignore Options"),
            excludeObjectTypes: l10n.t("Exclude Object Types"),
            SqlCmdVariablesLabel: l10n.t("SQLCMD Variables"),
            SqlCmdVariableNameColumn: l10n.t("Name"),
            SqlCmdVariableValueColumn: l10n.t("Value"),
            RevertSqlCmdVariablesToDefaults: l10n.t("Revert values to project defaults"),
            SqlPackageCommand: l10n.t("SqlPackage Command"),
            GenerateSqlPackageCommand: l10n.t("Generate sqlpackage command"),
            SqlPackageCommandTitle: l10n.t("SqlPackage Command"),
            copySqlPackageCommandToClipboard: l10n.t("Copy command to clipboard"),
            showUnmaskedCommand: l10n.t("Show unmasked command (reveals sensitive information)"),
            showMaskedCommand: l10n.t("Show masked command (hides sensitive information)"),
        };
    }

    public get connectionGroups() {
        return {
            createNew: l10n.t("Create New Connection Group"),
            editConnectionGroup: (groupName: string) =>
                l10n.t({
                    message: "Edit Connection Group: {0}",
                    args: [groupName],
                    comment: ["{0} is the name of the connection group being edited"],
                }),
            name: l10n.t("Name"),
            enterConnectionGroupName: l10n.t("Enter connection group name"),
            parentGroup: l10n.t("Parent group"),
            root: l10n.t("Root"),
            searchConnectionGroups: l10n.t("Search connection groups"),
            description: l10n.t("Description"),
            enterDescription: l10n.t("Enter description (optional)"),
            color: l10n.t("Color"),
            chooseColor: l10n.t("Choose color"),
            saveConnectionGroup: l10n.t("Save Connection Group"),
            hue: l10n.t("Hue"),
            saturation: l10n.t("Saturation"),
            brightness: l10n.t("Brightness"),
            organizationNote: l10n.t(
                "Connection profiles and groups can also be reorganized into different connection groups by dragging and dropping them in the Connections view.",
            ),
        };
    }

    public get deployment() {
        return {
            loadingDeploymentPage: l10n.t("Loading deployment"),
            deploymentHeader: l10n.t("New SQL database"),
            deploymentDescription: l10n.t("Choose an option to provision a database"),
            localProvisioning: l10n.t("Run locally"),
            remoteProvisioning: l10n.t("Run in the cloud"),
            deployToCloud: l10n.t("Deploy to the cloud"),
            sqlServerContainerHeader: l10n.t("Local SQL Server database container"),
            dockerSqlServerHeader: l10n.t("Create a Local Docker SQL Server"),
            dockerSqlServerCardHeader: l10n.t("SQL Server container"),
            dockerSqlServerDescription: l10n.t(
                "Runs SQL Server in Docker, set up in a few clicks. Best for apps on SQL Server or Azure SQL Managed Instance.",
            ),
            fabricProvisioningHeader: l10n.t("Create a SQL database in Fabric"),
            fabricProvisioningCardHeader: l10n.t("SQL database in Fabric"),
            fabricProvisioningDescription: l10n.t(
                "A fully managed database that auto-scales, auto-tunes, and copies your data to OneLake automatically. Best for apps whose data also powers analytics and reporting in Microsoft Fabric.",
            ),
            azureSqlDatabaseCardHeader: l10n.t("Azure SQL Database"),
        };
    }

    public get localContainers() {
        return {
            loadingLocalContainers: l10n.t("Loading local containers..."),
            sqlServerContainerHeader: l10n.t("Local SQL Server database container"),
            instantContainerSetup: l10n.t("Instant Container Setup"),
            instantContainerDescription: l10n.t(
                "Create a SQL Server container in seconds—no manual steps required. Manage it easily from the MSSQL extension without leaving VS Code.",
            ),
            simpleManagement: l10n.t("Simple Container Management"),
            simpleManagementDescription: l10n.t(
                "Start, stop, and remove containers directly from the extension.",
            ),
            chooseTheRightVersion: l10n.t("Choose the Right Version"),
            chooseTheRightVersionDescription: l10n.t(
                "Pick from multiple SQL Server versions, including SQL Server 2025 with built-in AI capabilities like vector search and JSON enhancements.",
            ),
            learnMoreAboutSqlServer2025: l10n.t("Learn more about SQL Server 2025 features"),
            sqlServerEditionsComparison: l10n.t("Compare SQL Server editions"),
            configureAndCustomizeSqlServer: l10n.t("Configure and customize SQL Server containers"),
            verifyContainerImageNotationCli: l10n.t(
                "Verify a container image by using the Notation CLI",
            ),
            gettingDockerReady: l10n.t("Getting Docker Ready..."),
            checkingPrerequisites: l10n.t("Checking pre-requisites"),
            createContainer: l10n.t("Create Container"),
            settingUp: l10n.t("Setting up"),
            gettingContainerReadyForConnection: l10n.t("Getting container ready for connections"),
            hideFullErrorMessage: l10n.t("Hide full error message"),
            showFullErrorMessage: l10n.t("Show full error message"),
            previousStepFailed: l10n.t(
                "Previous step failed. Please check the error message and try again.",
            ),
        };
    }

    public get fabric() {
        return {
            addFabricAccount: l10n.t("+ Add Fabric Account"),
        };
    }

    public get deploymentScripts() {
        return {
            exportInfrastructureAsCode: l10n.t("Export Infrastructure as Code"),
            downloadDeploymentScriptsTitle: l10n.t("Download deployment scripts"),
            downloadDeploymentScriptsDescription: l10n.t(
                "Save Infrastructure-as-Code templates to recreate this database later.",
            ),
            copy: l10n.t("Copy"),
            copied: l10n.t("Copied"),
            download: l10n.t("Download"),
            addToWorkspace: l10n.t("Add to workspace"),
            bicep: l10n.t("Bicep"),
            armTemplate: l10n.t("ARM template"),
            terraform: l10n.t("Terraform"),
        };
    }

    public get fabricProvisioning() {
        return {
            loadingFabricProvisioning: l10n.t("Loading Fabric provisioning..."),
            sqlDatabaseInFabric: l10n.t("SQL database in Fabric"),
            createDatabase: l10n.t("Create Database"),
            loadingWorkspaces: l10n.t("Loading workspaces"),
            errorLoadingWorkspaces: l10n.t(
                "Error loading workspaces. Please try choosing a different account or tenant.",
            ),
            finishedDeployment: l10n.t("Finished Deployment"),
            deploymentInProgress: l10n.t("Deployment in progress"),
            deploymentName: l10n.t("Deployment Name"),
            workspace: l10n.t("Workspace"),
            startTime: l10n.t("Start Time"),
            provisioning: l10n.t("Provisioning"),
            deploymentFailed: l10n.t("Deployment Failed"),
            connectionFailed: l10n.t("Connection Failed"),
            connectingToDatabase: l10n.t("Connecting to Database"),
            builtOnAzureSQL: l10n.t("OLTP, built on Azure SQL"),
            builtOnAzureSQLDescription: l10n.t(
                "Developer-friendly transactional database using the Azure SQL Database Engine.",
            ),
            analyticsReady: l10n.t("Analytics-ready by default"),
            analyticsReadyDescription: l10n.t(
                "Data automatically replicated to OneLake in real time with a SQL analytics endpoint.",
            ),
            integratedAndSecure: l10n.t("Integrated & secure"),
            integratedAndSecureDescription: l10n.t(
                "Works with VS Code/SSMS and uses Microsoft Entra authentication and Fabric access controls.",
            ),
            smartPerformance: l10n.t("Smart performance"),
            smartPerformanceDescription: l10n.t(
                "Automatic tuning features like automatic index creation enabled by default.",
            ),
        };
    }

    public get azureSqlContainer() {
        return {
            applicationClientId: l10n.t("Application (client) ID"),
            enterApplicationClientId: l10n.t("Enter the application client ID"),
            servicePrincipalAdministratorDescription: l10n.t(
                "The selected Microsoft account will be the container administrator. Grant the service principal access separately before connecting.",
            ),
            pfxFilePath: l10n.t("PFX file path"),
            selectPfxFile: l10n.t("Select a PFX file"),
            browsePfxFile: l10n.t("Browse for a PFX file"),
            sqlLogin: l10n.t("SQL Login"),
            entraMfa: l10n.t("Microsoft Entra ID - Universal with MFA support"),
            entraDefault: l10n.t("Microsoft Entra ID - Default"),
            entraServicePrincipal: l10n.t("Microsoft Entra ID - Service Principal"),
            servicePrincipalClientSecret: l10n.t("Client secret"),
            servicePrincipalClientSecretPlaceholder: l10n.t("Enter the client secret"),
            servicePrincipalClientSecretTooltip: l10n.t(
                "Client secret for the selected app registration. This is separate from the SQL administrator password.",
            ),
            sqlAdministratorUserName: l10n.t("SQL administrator user name"),
            sqlAdministratorPassword: l10n.t("SQL administrator password"),
            authenticationTooltip: l10n.t(
                "Choose SQL Login or Microsoft Entra ID authentication for the developer container.",
            ),
            userNameTooltip: l10n.t(
                "The built-in administrator login for the developer container.",
            ),
            passwordTooltip: l10n.t(
                "Use 8–128 characters with characters from at least three categories: uppercase letters, lowercase letters, numbers, and symbols.",
            ),
            passwordLengthError: l10n.t("The password must be 8–128 characters long."),
            passwordComplexityError: l10n.t(
                "The password must contain characters from at least three categories: uppercase letters, lowercase letters, numbers, and symbols.",
            ),
            savePasswordTooltip: l10n.t("Save the password securely with the connection profile."),
            profileName: l10n.t("Profile Name"),
            profileNamePlaceholder: l10n.t("Enter profile name"),
            profileNameTooltip: l10n.t("An optional display name for the connection."),
            connectionGroup: l10n.t("Connection Group"),
            selectConnectionGroup: l10n.t("Select a connection group"),
            containerName: l10n.t("Container Name"),
            containerNameTooltip: l10n.t("An optional name for the database container."),
            port: l10n.t("Port"),
            portTooltip: l10n.t(
                "The host port used to connect to the database. The default is 1433.",
            ),
            hostname: l10n.t("Hostname"),
            hostnameTooltip: l10n.t("An optional hostname assigned to the container."),
            optional: l10n.t("(optional)"),
            acceptTerms: l10n.t("Accept"),
            termsAndConditions: l10n.t("Terms & Conditions"),
            termsTooltip: l10n.t("You must accept the container license terms to continue."),
            validationFailed: l10n.t("Unable to validate the container configuration."),
            provisioningFailed: l10n.t("Container deployment failed."),
            settingUpContainer: (containerName: string) =>
                l10n.t({
                    message: "Setting up {0}...",
                    args: [containerName],
                    comment: ["{0} is the container name"],
                }),
            gettingContainerReady: l10n.t("Getting container ready for connections"),
            pullingContainerImage: l10n.t("Pulling container image"),
            pullingContainerImageDescription: l10n.t(
                "Downloading the Azure SQL Database developer container image from the registry.",
            ),
            creatingContainer: l10n.t("Creating container"),
            creatingContainerDescription: l10n.t(
                "Creating and starting your Azure SQL Database container.",
            ),
            settingUpContainerStep: l10n.t("Setting up container"),
            settingUpContainerDescription: l10n.t("Readying the container for connections."),
            connectingToContainer: l10n.t("Connecting to container"),
            connectingToContainerDescription: l10n.t(
                "Connecting to your Azure SQL Database developer container.",
            ),
        };
    }

    public get azureSqlDatabase() {
        return {
            loadingAzureSqlDatabase: l10n.t("Loading Azure SQL Database..."),
            azureSqlDatabaseHeader: l10n.t("Create an Azure SQL Database"),
            azureSqlDatabaseDescription: l10n.t(
                "Start free with the free offer for a fully managed database in Azure. Best for apps you host in Azure.",
            ),
            deployLocalDatabase: l10n.t("Local database to Azure SQL Database (Preview)"),
            deployLocalDatabaseDescription: l10n.t(
                "Checks your local database for Azure compatibility, then deploys its schema, or schema and data, to a new free tier Azure SQL Database.",
            ),
            deployToAzureSql: l10n.t("Deploy a database to Azure SQL (Preview)"),
            deployToAzureSqlDescription: l10n.t(
                "Create a free tier Azure SQL Database and deploy the schema from your local development database. Your local database and container will not be changed or removed.",
            ),
            sourceStep: l10n.t("Choose source database"),
            compatibilityStep: l10n.t("Verify Azure SQL compatibility"),
            compatibilityLabel: l10n.t("Compatibility"),
            azureStep: l10n.t("Configure your Azure SQL database"),
            reviewStep: l10n.t("Review deployment specifications"),
            deployStep: l10n.t("Deploying to Azure"),
            selectLocalDatabase: l10n.t("Select a local database"),
            localDatabase: l10n.t("Local database"),
            changeLocalDatabase: l10n.t("Change"),
            sourceConnection: l10n.t("Connection"),
            sourceServer: l10n.t("Server"),
            sourceDatabase: l10n.t("Database"),
            sourceSqlServer: l10n.t("SQL Server"),
            sourceSqlAzure: l10n.t("SQL Azure"),
            sourceStatus: l10n.t("Status"),
            sourceConnected: l10n.t("Connected"),
            sourceConnecting: l10n.t("Connecting..."),
            sourceNotConnected: l10n.t("Not connected"),
            sourceVersionUnavailable: l10n.t("Not available"),
            deployDatabaseToAzure: (database: string) =>
                l10n.t({
                    message: "Deploy {0} to Azure SQL (Preview)",
                    args: [database],
                    comment: ["{0} is the selected database name"],
                }),
            compatibilityDescription: (database: string) =>
                l10n.t({
                    message: "We'll validate the {0} schema before creating cloud resources.",
                    args: [database],
                    comment: ["{0} is the selected database name"],
                }),
            compatibilityChecking: l10n.t("Validating database schema"),
            compatibilityExtractingSchema: l10n.t("Capturing current schema"),
            compatibilityValidatingSchema: l10n.t("Building and checking Azure SQL support"),
            compatibilityCheckingPackage: l10n.t("Verifying deployment package"),
            compatibilityPrerequisites: l10n.t(
                "This check runs locally and requires the .NET SDK. Restoring SQL build dependencies may require internet access.",
            ),
            compatibilityResult: l10n.t("Azure SQL compatibility result"),
            compatibilityDiagnostics: l10n.t("Compatibility diagnostics"),
            compatibilityPassed: l10n.t("Compatible with Azure SQL"),
            compatibilityWarnings: (count: number) =>
                count === 1
                    ? l10n.t("Compatible with 1 warning")
                    : l10n.t("Compatible with {0} warnings", count),
            compatibilityWarningDescription: (database: string, count: number) =>
                count === 1
                    ? l10n.t({
                          message:
                              "{0} schema can be deployed to Azure SQL, but we found one item you may want to review.",
                          args: [database],
                          comment: ["{0} is the database name"],
                      })
                    : l10n.t({
                          message:
                              "{0} schema can be deployed to Azure SQL, but we found {1} items you may want to review.",
                          args: [database, count],
                          comment: ["{0} is the database name; {1} is the number of warnings"],
                      }),
            compatibilityBlocked: l10n.t("Schema isn't compatible with Azure SQL"),
            compatibilityBlockedDescription: (database: string) =>
                l10n.t({
                    message:
                        "These constructs aren't supported by your Azure SQL Database target. Update {0} schema, then run the check again.",
                    args: [database],
                    comment: ["{0} is the selected database name"],
                }),
            compatibilityUpdateSource: l10n.t(
                "Update the source database schema, then run the check again. No Azure resources have been created.",
            ),
            openCompatibilityOutput: l10n.t("Open output"),
            compatibilityFailed: l10n.t("Could not validate compatibility"),
            compatibilityCancelled: l10n.t("Compatibility check cancelled"),
            compatibilitySuccessDescription: (database: string) =>
                l10n.t({
                    message: "{0} schema packaged and validated successfully.",
                    args: [database],
                    comment: ["{0} is the selected database name"],
                }),
            compatibilityRetryDescription: l10n.t(
                "Review the validation details and retry the compatibility check.",
            ),
            compatibilitySchemaPackage: l10n.t("Schema package"),
            compatibilityPackagePassed: l10n.t("Passed"),
            compatibilityTarget: l10n.t("Azure SQL target"),
            compatibilitySupported: l10n.t("Supported"),
            compatibilityValidationDetails: l10n.t("Validation details"),
            compatibilitySource: l10n.t("Source"),
            compatibilityCurrentSchema: l10n.t("Current database schema"),
            compatibilityPackage: l10n.t("Package"),
            compatibilityPackageSucceeded: l10n.t("Succeeded"),
            compatibilityTargetPlatform: l10n.t("Target platform"),
            compatibilityAzureSqlDatabase: l10n.t("Azure SQL Database"),
            compatibilityDacpac: l10n.t("DACPAC"),
            compatibilityReferences: l10n.t("Database references"),
            compatibilityReferencesResolved: l10n.t("Resolved"),
            compatibilityReferencesUnresolved: l10n.t("Unresolved references reported"),
            compatibilityObjects: l10n.t("Objects validated"),
            compatibilitySqlCodeAnalysis: l10n.t("SQL Code Analysis"),
            compatibilityCodeCompatible: l10n.t("Compatible"),
            compatibilityWarningCount: (count: number) =>
                count === 1 ? l10n.t("1 warning") : l10n.t("{0} warnings", count),
            viewCompatibilityDetails: l10n.t("Show validation details"),
            hideCompatibilityDetails: l10n.t("Hide validation details"),
            retryCompatibility: l10n.t("Run check again"),
            compatibilityErrorCode: l10n.t("Error code"),
            compatibilityErrorText: l10n.t("Error text"),
            compatibilityWarningCode: l10n.t("Warning code"),
            compatibilityWarningText: l10n.t("Warning text"),
            compatibilityIssueColumn: l10n.t("Issue"),
            compatibilityLineColumn: l10n.t("Line"),
            compatibilityDependency: l10n.t("Unresolved schema dependency"),
            compatibilityTooling: l10n.t("Build or tooling issue"),
            compatibilityIssue: l10n.t("Schema compatibility issue"),
            compatibilityLocation: (file: string, line: number) =>
                l10n.t({
                    message: "{0}, line {1}",
                    args: [file, line],
                    comment: ["{0} is the source file; {1} is its line number"],
                }),
            compatibilityContinueBlocked: l10n.t(
                "Resolve blocking issues and complete compatibility validation before continuing.",
            ),
            continueToAzure: l10n.t("Continue to Azure"),
            reviewAndDeploy: l10n.t("Review and deploy"),
            reviewDescription: l10n.t("Confirm what will be created, then deploy."),
            reviewSourceDescription: (engine: string, version: string) =>
                l10n.t("Local database · {0} {1}", engine, version),
            reviewTargetDescription: l10n.t("Azure SQL Database · Free tier"),
            reviewIncludes: l10n.t("Includes"),
            reviewIncludesObjects: (content: string, count: number) =>
                count === 1
                    ? l10n.t("{0} · 1 object", content)
                    : l10n.t("{0} · {1} objects", content, count.toLocaleString()),
            reviewViewObjects: l10n.t("View object list"),
            reviewSchemaObjects: l10n.t("Schema objects"),
            reviewSearchObjects: l10n.t("Search schema objects"),
            reviewNoMatchingObjects: l10n.t("No schema objects match your search."),
            reviewNoObjects: l10n.t("No schema objects were included in the validated package."),
            reviewCompatibilityPassed: l10n.t("Ready for Azure SQL · 0 blocking"),
            reviewCompatibilityWarnings: (count: number) =>
                count === 1
                    ? l10n.t("Ready for Azure SQL · 1 warning · 0 blocking")
                    : l10n.t(
                          "Ready for Azure SQL · {0} warnings · 0 blocking",
                          count.toLocaleString(),
                      ),
            reviewAzureLocation: l10n.t("Azure location"),
            reviewAzureDestination: (subscription: string, resourceGroup: string, server: string) =>
                l10n.t({
                    message: "{0} · {1} · {2}",
                    args: [subscription, resourceGroup, server],
                    comment: [
                        "{0} is the Azure subscription; {1} is the resource group; {2} is the SQL server",
                    ],
                }),
            reviewSchemaNotice: l10n.t(
                "Database schema will be copied to Azure SQL. Your local database and container will stay unchanged.",
            ),
            reviewDataNotice: l10n.t(
                "Schema and table rows will be copied to Azure SQL. Your local database and container will stay unchanged.",
            ),
            createAndDeploy: l10n.t("Create and Deploy"),
            compatibilityCopyValue: l10n.t("Copy Value"),
            compatibilityTableActionFailed: (error: string) =>
                l10n.t({
                    message: "Unable to complete the diagnostics table action: {0}",
                    args: [error],
                    comment: ["{0} is the error returned by a diagnostics table action"],
                }),
            deploymentProgress: l10n.t("Deployment progress"),
            deployingDatabase: (database: string) =>
                l10n.t({
                    message: "Deploying {0} to Azure SQL",
                    args: [database],
                    comment: ["{0} is the database being deployed"],
                }),
            deploymentStageLabels: {
                authenticating: l10n.t("Authenticate to Azure"),
                validatingSettings: l10n.t("Validate Azure resources and schema package"),
                exportingData: l10n.t("Export source schema and data"),
                creatingDatabase: l10n.t("Create Azure SQL database"),
                connecting: l10n.t("Connect to Azure SQL"),
                publishingSchema: l10n.t("Publish validated schema"),
                importingData: l10n.t("Import schema and data"),
                verifying: l10n.t("Verify deployment"),
                savingConnection: l10n.t("Connecting to Azure SQL"),
            },
            deploymentReady: l10n.t("Your Azure SQL Database is ready"),
            deploymentCancelled: l10n.t("Deployment cancelled"),
            deploymentResourcesRemain: l10n.t(
                "Any Azure resources created have been left in place. Check the target before retrying and choose a new database name.",
            ),
            deploymentLog: l10n.t("View deployment log"),
            openInAzurePortal: l10n.t("Open in Azure portal"),
            deploymentScriptsDescription: l10n.t(
                "Save Infrastructure-as-Code templates to your workspace to recreate this database later. Templates provision infrastructure only; schema and data are not included.",
            ),
            deploymentCancelling: l10n.t("Cancelling deployment..."),
            deploymentSchema: l10n.t("Schema"),
            deploymentConnection: l10n.t("Connection"),
            deploymentSource: l10n.t("Source"),
            deploymentObjects: (count: number) =>
                count === 1
                    ? l10n.t("1 object deployed")
                    : l10n.t({
                          message: "{0} objects deployed",
                          args: [count],
                          comment: ["{0} is the number of verified schema objects"],
                      }),
            deploymentConnected: l10n.t("Saved and connected"),
            whatToDeploy: l10n.t("What to deploy"),
            schemaAndData: l10n.t("Schema and data"),
            schemaAndDataDescription: (database: string) =>
                l10n.t({
                    message:
                        "Copy the structure of {0} and the rows in its tables - a working copy of your database, ready to run in Azure SQL.",
                    args: [database],
                    comment: ["{0} is the selected local database name"],
                }),
            schemaOnly: l10n.t("Schema only"),
            schemaOnlyDescription: l10n.t(
                "Deploy tables, views, and procedures without copying any rows. You can move data later.",
            ),
            loadingLocalConnections: l10n.t("Loading local connections..."),
            noLocalServerDatabases: l10n.t("No user databases found on this server."),
            localServerDatabasesLoadFailed: (error: string) =>
                l10n.t({
                    message: "Unable to load databases: {0}. Select Refresh to retry.",
                    args: [error],
                    comment: ["{0} is the error returned while loading databases"],
                }),
            noLocalConnections: l10n.t(
                "No saved local connections found. Add a localhost server or database connection in the Connections view, then refresh this list.",
            ),
            localConnectionsLoadFailed: (error: string) =>
                l10n.t({
                    message: "Unable to load local connections: {0}",
                    args: [error],
                    comment: ["{0} is the error returned while loading connections"],
                }),
            continueDeployment: l10n.t("Continue"),
            developerContainerPreview: l10n.t("Azure SQL Database container (Preview)"),
            localContainerDescription: l10n.t(
                "Recommended for new apps or any app deploying to Azure SQL Database. Runs the same engine as Azure SQL Database, so moving to the cloud is usually just a connection string change.",
            ),
            localContainerTbd: l10n.t("TBD"),
            localContainerWizardTitle: l10n.t("(Preview) New Azure SQL Database - Container"),
            developerContainer: l10n.t("Azure SQL Database developer container"),
            paasAlignedLocalDevelopment: l10n.t("PaaS-aligned local development"),
            paasAlignedLocalDevelopmentDescription: l10n.t(
                "Build and test against the Azure SQL Database developer container so what runs locally matches what runs in Azure—no surprises at deploy time.",
            ),
            crossPlatformArmAndX64: l10n.t("Cross-platform, ARM and x64"),
            crossPlatformArmAndX64Description: l10n.t(
                "Native ARM and x64 images so you get great performance on Apple silicon, Surface, and Linux ARM devices, and on traditional Intel/AMD machines alike.",
            ),
            usePreferredContainerEngine: l10n.t("Use the container engine you prefer"),
            usePreferredContainerEngineDescription: l10n.t(
                "Create, start, stop, and remove your container from the MSSQL extension using Docker, Podman, containerd (nerdctl), or WSL containers on Windows.",
            ),
            learnMoreAboutDeveloperContainer: l10n.t(
                "Learn more about the Azure SQL Database developer container",
            ),
            useDevContainersWithAzureSqlDatabase: l10n.t(
                "Use Dev Containers with Azure SQL Database",
            ),
            configureDeveloperContainer: l10n.t("Configure and customize the developer container"),
            containerEngine: l10n.t("Container engine"),
            detectingContainerEngines: l10n.t("Detecting container engines..."),
            enginesDetected: (count: number) =>
                count === 1
                    ? l10n.t("1 engine detected")
                    : l10n.t({
                          message: "{0} engines detected",
                          args: [count],
                          comment: ["{0} is the number of detected container engines"],
                      }),
            engineNotDetected: l10n.t("Engine not detected"),
            selectContainerEngine: l10n.t("Select a container engine"),
            containerEngineDetectionFailed: l10n.t("Container engine detection failed."),
            containerEngineDetectionRetryHint: l10n.t(
                "After installing a container engine, select Retry. If it is still not detected, restart VS Code to pick up PATH changes.",
            ),
            containerEngineNotRunning: (engine: string) =>
                l10n.t({
                    message: "Unable to connect to {0}. Make sure it is running and retry.",
                    args: [engine],
                    comment: ["{0} is the name of a container engine"],
                }),
            containerEngineCheckFailed: (engine: string) =>
                l10n.t({
                    message: "Unable to verify {0}. Check its configuration and retry.",
                    args: [engine],
                    comment: ["{0} is the name of a container engine"],
                }),
            noContainerEngineFound: l10n.t("No container engine found"),
            installContainerEngineToContinue: l10n.t("Install a container engine to continue"),
            installContainerEngineDescription: l10n.t(
                "The local database runs inside a container, so you'll need a container engine. Docker is pre-selected as a common default; any of the options below will work. Install one to continue.",
            ),
            recommended: l10n.t("Recommended"),
            dockerDescription: l10n.t(
                "Widely used container engine, available as Docker Desktop or Docker Engine. · Windows, macOS, Linux",
            ),
            getDockerDesktop: l10n.t("Get Docker Desktop"),
            otherSupportedEngines: l10n.t("Other supported engines"),
            podmanDescription: l10n.t(
                "Open-source container engine, often used as a Docker alternative. · Windows, macOS, Linux",
            ),
            getPodmanDesktop: l10n.t("Get Podman Desktop"),
            containerdDescription: l10n.t(
                "Container runtime, commonly used through nerdctl or Rancher Desktop. · Windows, macOS, Linux",
            ),
            getRancherDesktop: l10n.t("Get Rancher Desktop"),
            appleContainerDescription: l10n.t(
                "Container tool from Apple for macOS on Apple silicon. · macOS 26+",
            ),
            getAppleContainer: l10n.t("Get Apple container"),
            wslContainerDescription: l10n.t(
                "Runs containers through Windows Subsystem for Linux (WSL). · Windows",
            ),
            setUpWslContainers: l10n.t("Set up WSL containers"),
            docker: l10n.t("Docker"),
            podman: l10n.t("Podman"),
            containerd: l10n.t("containerd"),
            appleContainer: l10n.t("Apple container"),
            wslContainer: l10n.t("WSL container"),
            gettingContainerEngineReady: (engine: string) =>
                l10n.t({
                    message: "Getting {0} ready...",
                    args: [engine],
                    comment: ["{0} is the name of a container engine"],
                }),
            checkingPrerequisites: l10n.t("Checking prerequisites"),
            checkingIfContainerEngineIsInstalled: (engine: string) =>
                l10n.t({
                    message: "Checking if {0} is installed",
                    args: [engine],
                    comment: ["{0} is the name of a container engine"],
                }),
            checkingIfContainerEngineIsStarted: (engine: string) =>
                l10n.t({
                    message: "Checking if {0} is started",
                    args: [engine],
                    comment: ["{0} is the name of a container engine"],
                }),
            checkingContainerEngineConfiguration: (engine: string) =>
                l10n.t({
                    message: "Checking {0} configuration",
                    args: [engine],
                    comment: ["{0} is the name of a container engine"],
                }),
            oltpAzureSql: l10n.t("OLTP, built on Azure SQL"),
            oltpAzureSqlDescription: l10n.t(
                "Developer-friendly transactional database using the Azure SQL Database Engine — at no cost for prototyping and learning.",
            ),
            freeComputeAndScaling: l10n.t("Free compute & storage"),
            freeComputeAndScalingDescription: l10n.t(
                "Up to 10 databases with 100K vCore seconds, 32 GB storage, and backups renewed monthly.",
            ),
            integratedAndSecure: l10n.t("Integrated & secure"),
            integratedAndSecureDescription: l10n.t(
                "Built-in encryption, firewall rules, and Microsoft Entra ID integration to protect your data.",
            ),
            learnMore: l10n.t("Learn more"),
            learnMoreAboutFreeTier: l10n.t("Learn more about Azure SQL Database free tier"),
            compareTiers: l10n.t("Compare Azure SQL Database service tiers"),
            configureAndCustomize: l10n.t("Configure and customize Azure SQL Databases"),
            createDatabase: l10n.t("Create Database"),
            provisioning: l10n.t("Provisioning"),
            deploymentInProgress: l10n.t("Deployment in progress"),
            finishedDeployment: l10n.t("Deployment finished"),
            deploymentFailed: l10n.t("Deployment failed"),
            deploymentName: l10n.t("Database"),
            startTime: l10n.t("Start Time"),
            subscription: l10n.t("Subscription"),
            resourceGroup: l10n.t("Resource Group"),
            server: l10n.t("Server"),
            region: l10n.t("Region"),
            loadingSubscriptions: l10n.t("Loading subscriptions"),
            loadingResourceGroups: l10n.t("Loading resource groups"),
            loadingAzureAccounts: l10n.t("Loading Azure accounts"),
            loadingTenants: l10n.t("Loading tenants"),
            loadingServers: l10n.t("Loading servers"),
            connectingToDatabase: l10n.t("Connecting to database"),
            connectionFailed: l10n.t("Connection failed"),
            createNewResourceGroup: l10n.t("Create New Resource Group"),
            resourceGroupName: l10n.t("Resource Group Name"),
            location: l10n.t("Location"),
            enterResourceGroupName: l10n.t("Enter resource group name"),
            selectLocation: l10n.t("Select location"),
            loadingLocations: l10n.t("Loading locations"),
            creatingResourceGroup: l10n.t("Creating resource group..."),
            create: l10n.t("Create"),
            createNewServer: l10n.t("Create New Server"),
            serverName: l10n.t("Server Name"),
            enterServerName: l10n.t("Enter server name"),
            creatingServer: l10n.t("Creating server..."),
            createNew: l10n.t("Create new"),
            authenticationType: l10n.t("Authentication Type"),
            sqlLogin: l10n.t("SQL Authentication"),
            azureMFA: l10n.t("Microsoft Entra ID"),
            azureMFAAndUser: l10n.t("Both"),
            userName: l10n.t("User Name"),
            enterUserName: l10n.t("Enter user name"),
            password: l10n.t("Password"),
            enterPassword: l10n.t("Enter password"),
            savePassword: l10n.t("Save password"),
            userNameIsRequired: l10n.t("User name is required"),
            passwordIsRequired: l10n.t("Password is required"),
            freeLimitBehavior: l10n.t("Behavior when free tier limit is reached"),
            autoPauseOption: l10n.t("Auto-pause the database until next month"),
            autoPauseDescription: l10n.t(
                "Database pauses until the next billing cycle when free amount is renewed.",
            ),
            continueChargesOption: l10n.t("Continue using for additional charges"),
            continueChargesDescription: l10n.t(
                "Additional usage beyond the free amount will be charged at serverless rates.",
            ),
            continueChargesWarning: l10n.t(
                "Your database will continue running after the free tier limit and you will be charged for overages.",
            ),
            freeTierApplied: l10n.t("Free tier applied"),
            monthlyLimits: l10n.t("Monthly limits"),
            freeVCoreLimit: l10n.t("100K vCore seconds"),
            freeStorageLimit: l10n.t("32 GB storage + 32 GB backup"),
            freeDatabaseLimit: l10n.t("Max 10 databases / subscription"),
            freeBackupType: l10n.t("LRS backup (locally redundant)"),
            freeSettingsFixed: l10n.t("Settings are fixed for free tier."),
            computeAndStorage: l10n.t("Compute + Storage"),
            serviceTier: l10n.t("Service tier"),
            compute: l10n.t("Compute"),
            storage: l10n.t("Storage"),
            backup: l10n.t("Backup"),
            autoPause: l10n.t("Auto-pause"),
            advanced: l10n.t("Advanced"),
            backupRedundancy: l10n.t("Backup Storage Redundancy"),
            locallyRedundant: l10n.t("Locally-redundant backup storage"),
            zoneRedundant: l10n.t("Zone-redundant backup storage"),
            geoRedundant: l10n.t("Geo-redundant backup storage"),
            collation: l10n.t("Collation"),
            connectionTimeout: l10n.t("Connection Timeout (seconds)"),
            adminLogin: l10n.t("Admin Username"),
            enterAdminLogin: l10n.t("Enter admin username"),
            adminPassword: l10n.t("Admin Password"),
            enterAdminPassword: l10n.t("Enter admin password"),
            confirmPassword: l10n.t("Confirm Password"),
            enterConfirmPassword: l10n.t("Confirm admin password"),
            passwordsDoNotMatch: l10n.t("Passwords do not match"),
            enableAlwaysEncrypted: l10n.t("Always Encrypted"),
            dataSource: l10n.t("Data Source"),
            selectDataSource: l10n.t("Select a data source"),
            loadingMaintenanceConfigs: l10n.t("Loading maintenance windows..."),
            loadingCollations: l10n.t("Loading collations..."),
            tags: l10n.t("Tags"),
            addTag: l10n.t("Add tag"),
            removeTag: l10n.t("Remove tag"),
            tagKeyPlaceholder: l10n.t("Key"),
            tagValuePlaceholder: l10n.t("Value"),
            duplicateTagKeys: l10n.t("Tag keys must be unique."),
            firewall: l10n.t("Firewall"),
            generalPurpose: l10n.t("General Purpose"),
            serverless: l10n.t("Serverless"),
            vCores: l10n.t("vCores"),
            defaultVCores: l10n.t("1"),
            defaultStorage: l10n.t("32 GB"),
            defaultBackup: l10n.t("LRS"),
            defaultAutoPause: l10n.t("60 min"),
            firewallDescription: (ip: string) =>
                l10n.t({
                    message: "Your current IP {0} will be added automatically.",
                    args: [ip],
                    comment: ["{0} is the current IP address"],
                }),
        };
    }

    public get whatsNext() {
        return {
            title: l10n.t("What's next?"),
            description: l10n.t(
                "Add tables and data, explore, and build with the MSSQL extension.",
            ),
            designTables: l10n.t("Design tables with Table Designer"),
            importFlatFile: l10n.t("Import from a flat file as a new table"),
            schemaDesigner: l10n.t("Visualize and design your database with Schema Designer"),
            schemaCompare: l10n.t("Compare and deploy schema with Schema Compare"),
            runFirstQuery: l10n.t("Run your first query"),
            githubCopilot: l10n.t("Build with AI using GitHub Copilot"),
            collapseCard: l10n.t("Collapse What's next"),
            expandCard: l10n.t("Expand What's next"),
        };
    }

    public get connectToDatabase() {
        return {
            title: l10n.t("Connect to Database"),
            subtitle: l10n.t(
                "Your new database is empty. Point your app, ORM, or migration tool at it and run your migrations, or use the extension to deploy a local database or SQL project.",
            ),
            connectionString: l10n.t("Connection string"),
            runYourMigrations: l10n.t("Run your migrations"),
            copy: l10n.t("Copy"),
            copied: l10n.t("Copied!"),
            copyConnectionString: l10n.t("Copy connection string"),
            copyMigrationCommand: l10n.t("Copy migration command"),
            toolDocs: (toolName: string) =>
                l10n.t({
                    message: "{0} docs",
                    args: [toolName],
                    comment: ["{0} is the name of a database migration tool"],
                }),
            collapseCard: l10n.t("Collapse Connect to Database"),
            expandCard: l10n.t("Expand Connect to Database"),
        };
    }

    public get changePasswordDialog() {
        return {
            title: l10n.t("Change Password"),
            description: (serverName: string) =>
                l10n.t({
                    message: "Password must be changed to continue logging into '{0}'",
                    args: [serverName],
                    comment: ["{0} is the name of the server"],
                }),
            dialogAriaLabel: (userName: string, serverName: string) =>
                l10n.t({
                    message: "Password must be changed for '{0}' to continue logging into '{1}'",
                    args: [userName, serverName],
                    comment: ["{0} is the username", "{1} is the name of the server"],
                }),
            username: l10n.t("Username"),
            newPassword: l10n.t("New Password"),
            passwordIsRequired: l10n.t("Password is required"),
            newPasswordPlaceholder: l10n.t("Enter new password"),
            showNewPassword: l10n.t("Show New Password"),
            hideNewPassword: l10n.t("Hide New Password"),
            confirmPassword: l10n.t("Confirm Password"),
            confirmPasswordPlaceholder: l10n.t("Confirm new password"),
            showConfirmPassword: l10n.t("Show Confirm Password"),
            hideConfirmPassword: l10n.t("Hide Confirm Password"),
            changePasswordButton: l10n.t("Change Password"),
            cancelButton: l10n.t("Cancel"),
            passwordsDoNotMatch: l10n.t("Passwords do not match"),
        };
    }

    public get createDatabase() {
        return {
            title: l10n.t("Create Database"),
            description: (serverName: string) =>
                l10n.t({
                    message: "Create a new database on '{0}'.",
                    args: [serverName],
                    comment: ["{0} is the name of the server"],
                }),
            loading: l10n.t("Loading..."),
            generalSection: l10n.t("General"),
            optionsSection: l10n.t("Advanced Options"),
            nameLabel: l10n.t("Database Name"),
            namePlaceholder: l10n.t("Enter database name"),
            nameRequired: this.common.databaseNameRequired,
            nameTooLong: this.common.databaseNameTooLong,
            ownerLabel: l10n.t("Owner"),
            collationLabel: l10n.t("Collation"),
            recoveryModelLabel: l10n.t("Recovery Model"),
            compatibilityLevelLabel: l10n.t("Compatibility Level"),
            containmentTypeLabel: l10n.t("Containment Type"),
            isLedgerDatabaseLabel: l10n.t("Is Ledger Database"),
            helpButton: l10n.t("Help"),
            scriptButton: l10n.t("Script"),
            createButton: l10n.t("Create"),
            cancelButton: l10n.t("Cancel"),
            creatingDatabase: l10n.t("Creating database"),
        };
    }

    public get dropDatabase() {
        return {
            title: l10n.t("Drop Database"),
            description: (databaseName: string, serverName: string) =>
                l10n.t({
                    message: "Drop '{0}' from '{1}'. This action cannot be undone.",
                    args: [databaseName, serverName],
                    comment: ["{0} is the database name", "{1} is the server name"],
                }),
            loading: l10n.t("Loading..."),
            detailsSection: l10n.t("Database Details"),
            optionsSection: l10n.t("Drop Database Options"),
            nameLabel: l10n.t("Database"),
            nameColumn: l10n.t("Name"),
            ownerColumn: l10n.t("Owner"),
            statusColumn: l10n.t("Status"),
            valueUnknown: l10n.t("-"),
            dropConnections: l10n.t("Drop active connections"),
            deleteBackupHistory: l10n.t("Delete backup and restore history"),
            confirmationLabel: l10n.t("I understand this action is permanent and irreversible"),
            helpButton: l10n.t("Help"),
            scriptButton: l10n.t("Script"),
            dropButton: l10n.t("Drop"),
            cancelButton: l10n.t("Cancel"),
            droppingDatabase: l10n.t("Dropping database"),
        };
    }

    public get renameDatabase() {
        return {
            title: l10n.t("Rename Database"),
            description: (databaseName: string, serverName: string) =>
                l10n.t({
                    message: "Rename '{0}' on '{1}'.",
                    args: [databaseName, serverName],
                    comment: ["{0} is the current database name", "{1} is the server name"],
                }),
            loading: l10n.t("Loading..."),
            detailsSection: l10n.t("Database Details"),
            optionsSection: l10n.t("Rename Options"),
            nameColumn: l10n.t("Name"),
            ownerColumn: l10n.t("Owner"),
            statusColumn: l10n.t("Status"),
            valueUnknown: l10n.t("-"),
            newNameLabel: l10n.t("New Database Name"),
            newNamePlaceholder: l10n.t("Enter new database name"),
            newNameRequired: this.common.databaseNameRequired,
            newNameTooLong: this.common.databaseNameTooLong,
            newNameUnchanged: l10n.t("New database name must be different from the current name"),
            dropConnections: l10n.t("Drop active connections"),
            helpButton: l10n.t("Help"),
            scriptButton: l10n.t("Script"),
            renameButton: l10n.t("Rename"),
            cancelButton: l10n.t("Cancel"),
            renamingDatabase: l10n.t("Renaming database"),
        };
    }

    public get dacpacDialog() {
        return {
            title: l10n.t("Data-tier Application"),
            subtitle: l10n.t(
                "Deploy, extract, import, or export data-tier applications on the selected database",
            ),
            loading: l10n.t("Loading..."),
            operationLabel: l10n.t("Operation"),
            selectOperation: l10n.t("Select an operation"),
            serverLabel: l10n.t("Server"),
            selectServer: l10n.t("Select a server"),
            noConnectionsAvailable: l10n.t(
                "No connections available. Please create a connection first.",
            ),
            connectingToServer: l10n.t("Connecting to server..."),
            loadingDatabases: l10n.t("Loading databases..."),
            connectionFailed: l10n.t("Failed to connect to server"),
            deployDacpac: l10n.t("Publish DACPAC"),
            extractDacpac: l10n.t("Extract DACPAC"),
            importBacpac: l10n.t("Import BACPAC"),
            exportBacpac: l10n.t("Export BACPAC"),
            deployDescription: l10n.t("Deploy a .dacpac file to a new or existing SQL database"),
            extractDescription: l10n.t("Extract the schema from a SQL database to a .dacpac file"),
            importDescription: l10n.t("Import a .bacpac file to a new or empty database"),
            exportDescription: l10n.t(
                "Export the schema and data from a SQL database to a .bacpac file",
            ),
            packageFileLabel: l10n.t("Package file"),
            outputFileLabel: l10n.t("Output file"),
            selectPackageFile: l10n.t("Select package file"),
            selectOutputFile: l10n.t("Enter the path for the output file"),
            browse: l10n.t("Browse..."),
            targetDatabaseLabel: l10n.t("Target Database"),
            sourceDatabaseLabel: l10n.t("Source Database"),
            databaseNameLabel: l10n.t("Database Name"),
            newDatabase: l10n.t("New Database"),
            existingDatabase: l10n.t("Existing Database"),
            selectDatabase: l10n.t("Select a database"),
            enterDatabaseName: l10n.t("Enter database name"),
            applicationNameLabel: l10n.t("Application Name"),
            enterApplicationName: l10n.t("Enter application name"),
            applicationVersionLabel: l10n.t("Application Version"),
            cancel: l10n.t("Cancel"),
            execute: l10n.t("Execute"),
            filePathRequired: l10n.t("File path is required"),
            invalidFile: l10n.t("Invalid file"),
            databaseNameRequired: this.common.databaseNameRequired,
            invalidDatabase: l10n.t("Invalid database"),
            validationFailed: l10n.t("Validation failed"),
            deployingDacpac: l10n.t("Deploying DACPAC..."),
            extractingDacpac: l10n.t("Extracting DACPAC..."),
            importingBacpac: l10n.t("Importing BACPAC..."),
            exportingBacpac: l10n.t("Exporting BACPAC..."),
            operationFailed: l10n.t("Operation failed"),
            unexpectedError: l10n.t("An unexpected error occurred"),
            failedToLoadDatabases: l10n.t("Failed to load databases"),
            databasesCannotBeLoadedDueToPermissions: l10n.t(
                "Unable to retrieve the list of databases. You may not have permission to list databases on this server. If your connection specifies a database, it will be preselected.",
            ),
            deploySuccess: l10n.t("DACPAC deployed successfully"),
            extractSuccess: l10n.t("DACPAC extracted successfully"),
            importSuccess: l10n.t("BACPAC imported successfully"),
            exportSuccess: l10n.t("BACPAC exported successfully"),
            deployToExistingWarning: l10n.t("Deploy to Existing Database"),
            deployToExistingMessage: l10n.t(
                "You are about to deploy to an existing database. This operation will make permanent changes to the database schema and may result in data loss. Do you want to continue?",
            ),
            deployToExistingConfirm: l10n.t("Deploy"),
            databaseAlreadyExists: l10n.t("A database with this name already exists on the server"),
            invalidApplicationVersion: l10n.t(
                "Application version must be in format n.n.n or n.n.n.n where n is a number (e.g., 1.0.0.0)",
            ),
            learnMore: l10n.t("Learn More"),
        };
    }

    public get tableExplorer() {
        return {
            saveChanges: l10n.t("Save Changes"),
            addRow: l10n.t("Add Row"),
            openInEditor: l10n.t("Open in Editor"),
            openInSqlEditor: l10n.t("Open in SQL Editor"),
            copyScript: l10n.t("Copy Script"),
            copyScriptToClipboard: l10n.t("Copy Script to Clipboard"),
            maximizePanelSize: l10n.t("Maximize Panel Size"),
            restorePanelSize: l10n.t("Restore Panel Size"),
            updateScript: l10n.t("Update Script"),
            deleteRow: l10n.t("Delete Row"),
            revertCell: l10n.t("Revert Cell"),
            revertRow: l10n.t("Revert Row"),
            totalRowsToFetch: l10n.t("Total rows to fetch:"),
            rowsPerPage: l10n.t("Rows per page"),
            firstPage: l10n.t("First Page"),
            previousPage: l10n.t("Previous Page"),
            nextPage: l10n.t("Next Page"),
            lastPage: l10n.t("Last Page"),
            loadingTableData: l10n.t("Loading table data..."),
            noDataAvailable: l10n.t("No data available"),
            noPendingChanges: l10n.t("No pending changes. Make edits to generate a script."),
            closeScriptPane: l10n.t("Close Script Pane"),
            modifyTable: l10n.t("Modify Table"),
            viewTableDiagram: l10n.t("View Table Diagram"),
            showSqlPane: l10n.t("Show SQL Pane"),
            hideSqlPane: l10n.t("Hide SQL Pane"),
            scriptChanges: l10n.t("Changes"),
            tableQuery: l10n.t("SQL"),
            export: l10n.t("Export"),
            columns: l10n.t("Columns"),
            deleteSelected: (count: number) =>
                count === 1 ? l10n.t("Delete 1 row") : l10n.t("Delete {0} rows", count),
            showSql: l10n.t("Show SQL"),
            openSqlInEditor: l10n.t("Open the generated SELECT statement in a new editor"),
            filters: l10n.t("Filters"),
            filtersTooltip: l10n.t("Add filters to modify the SQL query"),
            filterWhere: l10n.t("WHERE"),
            filterAnd: l10n.t("and"),
            filterOr: l10n.t("or"),
            filterConjunction: l10n.t("Conjunction"),
            filterColumn: l10n.t("Column"),
            filterOperator: l10n.t("Operator"),
            filterLogicalOperator: l10n.t("Logical operator"),
            filterValue: l10n.t("Filter value"),
            filterApply: l10n.t("Apply"),
            filterAdd: l10n.t("Add filter"),
            filterClear: l10n.t("Clear filters"),
            filterRemove: l10n.t("Remove filter"),
            filterValuePlaceholder: l10n.t("value"),
            filterOpEquals: l10n.t("equals"),
            filterOpNotEquals: l10n.t("not equals"),
            filterOpContains: l10n.t("contains"),
            filterOpNotContains: l10n.t("does not contain"),
            filterOpStartsWith: l10n.t("starts with"),
            filterOpEndsWith: l10n.t("ends with"),
            filterOpGreaterThan: l10n.t("greater than"),
            filterOpLessThan: l10n.t("less than"),
            filterOpIsNull: l10n.t("is null"),
            filterOpIsNotNull: l10n.t("is not null"),
            vectorReadonlyTooltip: l10n.t(
                "Vector values are read-only in this editor. Use T-SQL to modify the value or regenerate the embedding.",
            ),
        };
    }

    public get navigation() {
        return {
            breadcrumb: l10n.t("Breadcrumb"),
            back: l10n.t("Back"),
        };
    }

    public get performanceDashboard() {
        return {
            noChartData: l10n.t("No data for this time range."),
            total: l10n.t("Total"),
            average: l10n.t("Average"),
            maximum: l10n.t("Max"),
            minimum: l10n.t("Min"),
            standardDeviation: l10n.t("Std dev"),
            rankedMetric: (statistic: string, metric: string) =>
                l10n.t({
                    message: "{0} {1}",
                    args: [statistic, metric],
                    comment: [
                        "{0} is a statistic, for example Total or Average",
                        "{1} is a metric with its unit, for example CPU (ms)",
                    ],
                }),
            cpuMs: l10n.t("CPU (ms)"),
            durationMetric: l10n.t({
                message: "duration",
                comment: ["A metric after a statistic, for example Total duration"],
            }),
            logicalReadsMetric: l10n.t({
                message: "logical reads",
                comment: ["A metric after a statistic, for example Total logical reads"],
            }),
            highCpu: l10n.t("High CPU"),
            durationCategory: l10n.t({
                message: "Duration",
                comment: ["A category of the Queries page: the queries that run longest"],
            }),
            mostFrequent: l10n.t("Most frequent"),
            highReads: l10n.t("High reads"),
            highMemory: l10n.t("High memory"),
            highMemoryQueries: l10n.t("High memory queries"),
            durationMs: l10n.t("duration (ms)"),
            logicalReadsKb: l10n.t("logical reads (KB)"),
            memoryKb: l10n.t("memory (KB)"),
            mostFrequentQueries: l10n.t("Most frequent queries"),
            durationQueries: l10n.t("Queries by duration"),
            highReadQueries: l10n.t("High read queries"),
            queryCategory: l10n.t("Query category"),
            rankBy: l10n.t("Rank by"),
            searchQueries: l10n.t("Search queries"),
            favoritesOnly: l10n.t("Favorites only"),
            noMatchingQueries: l10n.t("No queries match."),
            addFavorite: (queryId: string) =>
                l10n.t({
                    message: "Add query {0} to favorites",
                    args: [queryId],
                    comment: ["{0} is the Query Store query ID"],
                }),
            removeFavorite: (queryId: string) =>
                l10n.t({
                    message: "Remove query {0} from favorites",
                    args: [queryId],
                    comment: ["{0} is the Query Store query ID"],
                }),
            queryNumber: (queryId: string) =>
                l10n.t({
                    message: "Query {0}",
                    args: [queryId],
                    comment: ["{0} is the Query Store query ID"],
                }),
            queryNotFound: l10n.t("Query Store has no data for this query in this time range."),
            objectName: l10n.t("Object name"),
            lastExecuted: l10n.t("Last executed"),
            planForcedBadge: (planId: string) =>
                l10n.t({
                    message: "Plan {0} forced",
                    args: [planId],
                    comment: ["{0} is the Query Store plan ID"],
                }),
            notForced: l10n.t("Not forced"),
            minShort: l10n.t({ message: "Min", comment: ["Short for minimum"] }),
            maxShort: l10n.t({ message: "Max", comment: ["Short for maximum"] }),
            executionHistory: l10n.t("Execution history"),
            plans: l10n.t("Plans"),
            queryTextTitle: l10n.t("Query text"),
            queryViews: l10n.t("Query views"),
            queryTextEditor: l10n.t("Query text, read-only"),
            noQueryText: l10n.t("The query text is not available."),
            copySql: l10n.t("Copy SQL"),
            copied: l10n.t("Copied"),
            durationMsOption: l10n.t("Duration (ms)"),
            logicalReadsKbOption: l10n.t("Logical reads (KB)"),
            memoryKbOption: l10n.t("Memory (KB)"),
            milliseconds: (value: string) =>
                l10n.t({
                    message: "{0} ms",
                    args: [value],
                    comment: ["{0} is a number of milliseconds, for example 46.54"],
                }),
            kilobytes: (value: string) =>
                l10n.t({
                    message: "{0} KB",
                    args: [value],
                    comment: ["{0} is a number of kilobytes, for example 2,588"],
                }),
            totalDuration: l10n.t("Total duration"),
            totalCpu: l10n.t("Total CPU"),
            logicalReads: l10n.t("Logical reads"),
            viewBy: l10n.t("View by"),
            timeInterval: l10n.t("Time interval"),
            timeIntervalRange: (start: string, end: string) =>
                l10n.t({
                    message: "{0} - {1}",
                    args: [start, end],
                    comment: ["{0} is the start date and time", "{1} is the end time"],
                }),
            noPlans: l10n.t("Query Store has no plans for this query."),
            selectPlan: (planId: string) =>
                l10n.t({
                    message: "Select plan {0}",
                    args: [planId],
                    comment: ["{0} is the Query Store plan ID"],
                }),
            plan: l10n.t("Plan"),
            planLegend: (planId: string) =>
                l10n.t({
                    message: "Plan {0}",
                    args: [planId],
                    comment: ["{0} is the Query Store plan ID"],
                }),
            planBandDescription: l10n.t("The plan that ran most in each interval"),
            planRanMost: (planId: string, start: string, end: string) =>
                l10n.t({
                    message: "Plan {0} ran most from {1} to {2}",
                    args: [planId, start, end],
                    comment: [
                        "{0} is the Query Store plan ID",
                        "{1} and {2} are the start and end date and time",
                    ],
                }),
            planExecutions: (planId: string, executions: string) =>
                l10n.t({
                    message: "Plan {0}: {1} executions",
                    args: [planId, executions],
                    comment: ["{0} is the Query Store plan ID", "{1} is the number of executions"],
                }),
            planSummaryTitle: (metric: string) =>
                l10n.t({
                    message: "Plan summary: {0}",
                    args: [metric],
                    comment: ["{0} is the statistic and metric, for example Total Duration (ms)"],
                }),
            runs: l10n.t("Runs"),
            mean: l10n.t("Mean duration"),
            meanCpu: l10n.t("Mean CPU"),
            force: l10n.t("Force"),
            forcedManually: l10n.t("Forced (Manual)"),
            forcedAutomatically: l10n.t("Forced (Automatic tuning)"),
            forceFailed: (reason: string) =>
                l10n.t({
                    message: "Last force failed: {0}",
                    args: [reason],
                    comment: ["{0} is the failure reason code, for example NO_INDEX"],
                }),
            selectPlans: l10n.t("Select one plan to open or force, or two plans to compare."),
            onePlanSelected: l10n.t("1 selected"),
            selectTwoToCompare: l10n.t("select two plans to compare"),
            twoPlansSelected: l10n.t("2 selected"),
            openPlanXml: l10n.t("Open plan XML"),
            planActions: (planId: string) =>
                l10n.t({
                    message: "Actions for plan {0}",
                    args: [planId],
                    comment: ["{0} is the Query Store plan ID"],
                }),
            openPlan: (planId: string) =>
                l10n.t({
                    message: "Open plan {0} in the execution plan viewer",
                    args: [planId],
                    comment: ["{0} is the Query Store plan ID"],
                }),
            comparePlansAction: l10n.t("Compare plans"),
            forcePlan: l10n.t("Force plan"),
            unforcePlan: l10n.t("Unforce plan"),
            planXmlNotFound: (planId: string) =>
                l10n.t({
                    message: "Query Store has no plan XML for plan {0}.",
                    args: [planId],
                    comment: ["{0} is the Query Store plan ID"],
                }),
            planCompareFailed: l10n.t("The plans could not be read for the comparison."),
            reviewForcePlan: (planId: string) =>
                l10n.t({
                    message: "Force plan {0}",
                    args: [planId],
                    comment: ["{0} is the Query Store plan ID"],
                }),
            reviewUnforcePlan: (planId: string) =>
                l10n.t({
                    message: "Unforce plan {0}",
                    args: [planId],
                    comment: ["{0} is the Query Store plan ID"],
                }),
            planForced: (planId: string) =>
                l10n.t({
                    message: "Plan {0} is forced.",
                    args: [planId],
                    comment: ["{0} is the Query Store plan ID"],
                }),
            planUnforced: (planId: string) =>
                l10n.t({
                    message: "Plan {0} is no longer forced.",
                    args: [planId],
                    comment: ["{0} is the Query Store plan ID"],
                }),
            verifyExplanation: l10n.t(
                "Verify after the query runs again: Query Store counts the executions from the interval after the change.",
            ),
            verifyForcedPlan: l10n.t("Verify"),
            verifyForcedPlanInUse: l10n.t("New executions use the forced plan."),
            verifyOtherPlansInUse: l10n.t(
                "Some new executions use another plan. The last force failure can say why.",
            ),
            verifyNoExecutions: l10n.t("The query has not run since the change."),
            verifyWaiting: l10n.t(
                "The first Query Store interval after the change has not started yet. Verify again later.",
            ),
            verifyNotForced: l10n.t("The plan is not forced."),
            planBlockerQueryStoreNotReadWrite: l10n.t(
                "Query Store must be read-write to change plan forcing.",
            ),
            planBlockerPlanNotFound: l10n.t("Query Store does not have this plan."),
            planBlockerPlanNotForQuery: l10n.t("The plan belongs to another query."),
            planBlockerAlreadyForced: l10n.t("The plan is already forced."),
            planBlockerNotForced: l10n.t("The plan is not forced."),
            planBlockerAutoForced: l10n.t(
                "Automatic tuning forced a plan for this query, so the plan forcing cannot be changed here.",
            ),
            planBlockerDispatcher: l10n.t(
                "A dispatcher plan cannot be forced. Force one of its variant plans.",
            ),
            planBlockerStateChanged: l10n.t(
                "The plan forcing changed after you prepared the change. Prepare it again.",
            ),
            planWarningReplacesForced: l10n.t(
                "Another plan of this query is forced. This change replaces it.",
            ),
            planWarningForcingTypeUnknown: l10n.t(
                "This version cannot tell manual from automatic forcing.",
            ),
            planWarningVariant: l10n.t("This is a variant plan of a parameter-sensitive query."),
            planWarningDispatcher: l10n.t("This is a dispatcher plan."),
            planWarningPreviousFailures: l10n.t(
                "Forcing this plan failed before. Check the last failure reason.",
            ),
            serverAndDatabase: (serverName: string, databaseName: string) =>
                l10n.t({
                    message: "{0} / {1}",
                    args: [serverName, databaseName],
                    comment: ["{0} is the server name", "{1} is the database name"],
                }),
            database: l10n.t("Database"),
            searchDatabases: l10n.t("Search databases"),
            connectionFailed: (errorMessage: string) =>
                l10n.t({
                    message: "Could not read from the database: {0}",
                    args: [errorMessage],
                    comment: ["{0} is the error message"],
                }),
            databaseListFailed: (errorMessage: string) =>
                l10n.t({
                    message: "Could not load the database list: {0}",
                    args: [errorMessage],
                    comment: ["{0} is the error message"],
                }),
            queries: l10n.t("Queries"),
            query: (queryId: string) =>
                l10n.t({
                    message: "Query {0}",
                    args: [queryId],
                    comment: ["{0} is the Query Store query ID"],
                }),
            settings: l10n.t("Settings"),
            openQueryStoreSettings: l10n.t("Open Query Store settings"),
            updatedAt: (time: string) =>
                l10n.t({
                    message: "Updated {0}",
                    args: [time],
                    comment: ["{0} is a time, for example 3:02 AM"],
                }),
            queryStore: l10n.t("Query Store"),
            stateCollecting: l10n.t("Collecting"),
            stateReadOnly: l10n.t("Read-only"),
            stateOff: l10n.t("Off"),
            stateError: l10n.t("Error"),
            stateReadCapture: l10n.t("Capturing secondary replicas"),
            storageUsed: (usedMb: string, maxMb: string) =>
                l10n.t({
                    message: "{0} MB of {1} MB",
                    args: [usedMb, maxMb],
                    comment: ["{0} is the used size in MB", "{1} is the maximum size in MB"],
                }),
            storageUsedAmount: (usedMb: string) =>
                l10n.t({
                    message: "{0} MB",
                    args: [usedMb],
                    comment: ["{0} is the used size in MB"],
                }),
            storageOfMax: (maxMb: string) =>
                l10n.t({
                    message: "of {0} MB used",
                    args: [maxMb],
                    comment: ["{0} is the maximum size in MB. It follows the used size, 1 MB"],
                }),
            storageLabel: l10n.t("Query Store storage"),
            cleanupAt: (percent: string) =>
                l10n.t({
                    message: "Cleanup starts at {0}",
                    args: [percent],
                    comment: ["{0} is a percentage of the maximum size, for example 90%"],
                }),
            cleanupOff: l10n.t("Size-based cleanup off"),
            readWrite: l10n.t("Read-write"),
            readOnly: l10n.t("Read-only"),
            off: l10n.t("Off"),
            captureAuto: l10n.t("Auto"),
            captureAll: l10n.t("All"),
            captureNone: l10n.t("None"),
            captureCustom: l10n.t("Custom"),
            minutes: (count: string) =>
                l10n.t({
                    message: "{0} min",
                    args: [count],
                    comment: ["{0} is a number of minutes"],
                }),
            operationMode: l10n.t("Operation mode"),
            operationModeDescription: l10n.t(
                "Read-only stops collecting new data. Off also stops plan forcing.",
            ),
            captureMode: l10n.t("Capture mode"),
            captureModeDescription: l10n.t("Auto skips infrequent and insignificant queries"),
            capturePolicyStale: l10n.t("Evaluation period"),
            capturePolicyStaleDescription: l10n.t(
                "Custom capture: the period in which a query must reach a threshold below",
            ),
            capturePolicyExecutionCount: l10n.t("Execution count"),
            capturePolicyExecutionCountDescription: l10n.t(
                "Capture a query that runs at least this many times",
            ),
            capturePolicyCompileCpu: l10n.t("Compile CPU"),
            capturePolicyCompileCpuDescription: l10n.t(
                "Or that uses at least this much CPU to compile",
            ),
            capturePolicyExecutionCpu: l10n.t("Execution CPU"),
            capturePolicyExecutionCpuDescription: l10n.t(
                "Or that uses at least this much CPU to run",
            ),
            maxSize: l10n.t("Max size"),
            maxSizeDescription: l10n.t("Storage limit for collected data"),
            sizeBasedCleanup: l10n.t("Size-based cleanup"),
            sizeBasedCleanupDescription: l10n.t(
                "At 90% of the max size, removes the oldest and least costly queries until about 80%. SQL Server sets these thresholds.",
            ),
            flushInterval: l10n.t("Data flush interval"),
            flushIntervalDescription: l10n.t("How often collected data is written to disk"),
            keepQueriesFor: l10n.t("Keep queries for"),
            keepQueriesDescription: l10n.t("Older query data is removed"),
            statisticsInterval: l10n.t("Statistics interval"),
            groupCollection: l10n.t("Collection"),
            groupStorage: l10n.t("Storage"),
            groupTiming: l10n.t("Timing"),
            unitMb: l10n.t({ message: "MB", comment: ["Megabytes, after a number"] }),
            unitDays: l10n.t({ message: "days", comment: ["After a number of days"] }),
            unitHours: l10n.t({ message: "hours", comment: ["After a number of hours"] }),
            unitMinutes: l10n.t({ message: "min", comment: ["Minutes, after a number"] }),
            unitMs: l10n.t({ message: "ms", comment: ["Milliseconds, after a number"] }),
            oneHour: l10n.t("1 hour"),
            oneDay: l10n.t("1 day"),
            noChanges: l10n.t("No changes"),
            changeCount: (count: number) =>
                count === 1
                    ? l10n.t("1 change")
                    : l10n.t({
                          message: "{0} changes",
                          args: [count],
                          comment: ["{0} is the number of changed settings"],
                      }),
            intervalDescription: l10n.t("How often runtime statistics are aggregated"),
            waitStatistics: l10n.t("Wait statistics"),
            waitStatisticsDescription: l10n.t("Capture what queries spend time waiting on"),
            alterPermissionMissing: l10n.t(
                "You need ALTER permission on the database to change the Query Store settings.",
            ),
            prepareForReview: l10n.t("Review change"),
            changeQueryStoreSettings: l10n.t("Change Query Store settings"),
            changeScript: l10n.t("The T-SQL of the change, read-only"),
            reviewDescription: l10n.t(
                "Apply runs this script on the database. You can also open it in a query editor and run it yourself.",
            ),
            openInQueryEditor: l10n.t("Open in query editor"),
            settingsChanged: l10n.t("Query Store settings changed."),
            settingsNotChangeable: l10n.t(
                "Query Store settings can't be changed from here on this platform.",
            ),
            noQueryStoreSettings: l10n.t("This platform has no Query Store settings."),
            queryStoreReadOnlyBecause: (reason: string) =>
                l10n.t({
                    message: "Query Store is read-only. {0}",
                    args: [reason],
                    comment: [
                        "{0} is the reason, for example: Query Store reached its maximum size.",
                    ],
                }),
            readOnlyDbReadOnly: l10n.t("The database is read-only."),
            readOnlyDbInSingleUserMode: l10n.t("The database is in single-user mode."),
            readOnlyDbInEmergencyMode: l10n.t("The database is in emergency mode."),
            readOnlyDbInLogAcceptMode: l10n.t("The database is a secondary that applies the log."),
            readOnlyDiskSizeLimit: l10n.t("Query Store reached its maximum size."),
            readOnlyMemoryLimit: l10n.t("Query Store reached its memory limit."),
            warningMaxSizeBelowCurrentSize: l10n.t(
                "The new maximum size is less than the current size, so Query Store becomes read-only.",
            ),
            warningReadOnlyStopsCapture: l10n.t(
                "Read-only stops the capture of new queries and statistics.",
            ),
            warningCaptureNoneStopsNewQueries: l10n.t(
                "Capture mode None stops the capture of new queries.",
            ),
            warningTurnsQueryStoreOn: l10n.t("This change turns Query Store on."),
            warningTurnsQueryStoreOff: l10n.t(
                "Query Store stops collecting data, and forced plans are no longer forced. The data that it has stays.",
            ),
            warningSizeBasedCleanupOff: l10n.t(
                "Without size-based cleanup, Query Store becomes read-only when it reaches its max size.",
            ),
            warningLongerFlushInterval: l10n.t(
                "A longer flush interval loses more data if the server stops unexpectedly.",
            ),
            warningShorterIntervalUsesMoreStorage: l10n.t(
                "A shorter interval gives more detail but uses more storage.",
            ),
            blockerNoChange: l10n.t("No value is different from the current settings."),
            blockerPermissionMissing: l10n.t("You need the ALTER permission on the database."),
            blockerPlatformUnsupported: l10n.t(
                "Query Store settings can't be changed from here on this platform.",
            ),
            blockerWaitStatsUnsupported: l10n.t(
                "This version of SQL Server does not capture wait statistics in Query Store.",
            ),
            blockerCapturePolicyUnsupported: l10n.t(
                "This version of SQL Server does not have the custom capture policy.",
            ),
            blockerTurnOffUnsupported: l10n.t(
                "Query Store can't be turned off on Azure SQL Database.",
            ),
            blockerQueryStoreError: l10n.t(
                "Query Store is in the error state. Turn it off and on again to recover it.",
            ),
            blockerSettingsChanged: l10n.t(
                "The settings changed after you prepared the change. Prepare it again.",
            ),
            blockerPreparedSqlMismatch: l10n.t(
                "The script is not the script for this change. Prepare it again.",
            ),
            pastHour: l10n.t("Past hour"),
            past12Hours: l10n.t("Past 12 hours"),
            past24Hours: l10n.t("Past 24 hours"),
            past7Days: l10n.t("Past 7 days"),
            past30Days: l10n.t("Past 30 days"),
            metric: l10n.t("Metric"),
            notAvailable: l10n.t("N/A"),
            highCpuQueries: l10n.t("High CPU usage queries"),
            queryId: l10n.t("Query ID"),
            averageShort: l10n.t({
                message: "Avg",
                comment: ["Short for average, before a metric"],
            }),
            metricCpu: l10n.t({
                message: "CPU",
                comment: ["A metric after a statistic, for example Total CPU"],
            }),
            metricDuration: l10n.t({
                message: "duration",
                comment: ["A metric after a statistic, for example Total duration"],
            }),
            metricMemory: l10n.t({
                message: "memory",
                comment: ["A metric after a statistic, for example Total memory"],
            }),
            metricReads: l10n.t({
                message: "reads",
                comment: ["Logical reads, after a statistic, for example Total reads"],
            }),
            criticalAtOrAbove: (threshold: string) =>
                l10n.t({
                    message: "Critical (≥ {0})",
                    args: [threshold],
                    comment: ["{0} is the threshold, for example 80%"],
                }),
            compareTab: l10n.t("Compare"),
            compareCpu: l10n.t({ message: "CPU", comment: ["A choice of measure: CPU time"] }),
            compareMemory: l10n.t({ message: "Memory", comment: ["A choice of measure: memory"] }),
            resizeQueryText: l10n.t("Resize the query text"),
            compareRecent: l10n.t({
                message: "Recent",
                comment: ["The recent period of a comparison"],
            }),
            compareBaseline: l10n.t({
                message: "Baseline",
                comment: ["The earlier period that a comparison compares with"],
            }),
            versus: l10n.t({ message: "vs", comment: ["Short for versus, between two periods"] }),
            recentSetByRange: l10n.t("The recent period is the time range at the top of the page."),
            baselineSameLength: l10n.t("Same length before"),
            baseline7Days: l10n.t("7 days before"),
            baseline30Days: l10n.t("30 days before"),
            regressed: l10n.t({
                message: "Regressed",
                comment: ["A category of the Queries page: the queries that got worse"],
            }),
            regressedQueries: l10n.t("Regressed queries"),
            addedMetric: (metric: string) =>
                l10n.t({
                    message: "Added {0}",
                    args: [metric],
                    comment: [
                        "{0} is a measure, for example duration. What a query's slowdown added: the increase in its average times its recent executions",
                    ],
                }),
            newPlans: l10n.t({
                message: "New plans",
                comment: ["The plans that ran in the recent period and not in the baseline period"],
            }),
            noRegressedQueries: l10n.t("No query got worse between these periods."),
            baselineOverlapsRecent: l10n.t(
                "The baseline must end before the recent period starts. Choose another baseline.",
            ),
            baselineRangeLabel: (range: string) =>
                l10n.t({
                    message: "Baseline period: {0}",
                    args: [range],
                    comment: ["{0} is the selected time range, for example 7 days before"],
                }),
            averagePerExecution: l10n.t("Average per execution"),
            totalPerDay: l10n.t("Total per day"),
            change: l10n.t({
                message: "Change",
                comment: ["The change from one period to another"],
            }),
            executionsRecentBaseline: l10n.t("Executions (recent / baseline)"),
            noCompareData: l10n.t("The query did not run in the recent or the baseline period."),
            compareNote: l10n.t(
                "Recent is the time range at the top. Baseline is the period before it, so the two never overlap. Per execution, periods of different length compare fairly.",
            ),
            recentPeriod: (value: string) =>
                l10n.t({
                    message: "Recent · {0}",
                    args: [value],
                    comment: ["{0} is a period, for example past 24 hours"],
                }),
            baselinePeriod: (value: string) =>
                l10n.t({
                    message: "Baseline · {0} that",
                    args: [value],
                    comment: ["{0} is a period, for example 30 days before"],
                }),
            recentColumn: (value: string) =>
                l10n.t({
                    message: "Recent {0}",
                    args: [value],
                    comment: ["{0} is a measure, for example Avg CPU"],
                }),
            baselineColumn: (value: string) =>
                l10n.t({
                    message: "Baseline {0}",
                    args: [value],
                    comment: ["{0} is a measure, for example Avg CPU"],
                }),
            metricPerDay: (value: string) =>
                l10n.t({
                    message: "{0} per day",
                    args: [value],
                    comment: ["{0} is a measure, for example CPU"],
                }),
            queryText: l10n.t("Query"),
            cpuTime: l10n.t("CPU time"),
            shareOfAllQueries: (share: string, value: string) =>
                l10n.t({
                    message: "{0} of the total of all queries, {1}",
                    args: [share, value],
                    comment: [
                        "{0} is a percentage, for example 91.3%",
                        "{1} is the exact value, for example 34,630 ms",
                    ],
                }),
            executionCount: l10n.t("Executions"),
            noQueries: l10n.t("No queries ran in this time range."),
            queryStoreOffTitle: l10n.t("Query Store is off"),
            queryStoreOff: l10n.t(
                "Query Store needs to be enabled on this database to see query performance.",
            ),
            enableQueryStoreLink: l10n.t("Learn how to enable Query Store"),
            queryStoreReadOnly: l10n.t(
                "Query Store is read-only, so it does not capture new data. The data can be old.",
            ),
            metricUnsupported: l10n.t("This platform does not record this data in Query Store."),
            permissionMissing: l10n.t(
                "You need the VIEW DATABASE STATE permission to read Query Store data.",
            ),
            temporarilyUnavailable: (errorMessage: string) =>
                l10n.t({
                    message: "The database did not answer in time. Try again. {0}",
                    args: [errorMessage],
                    comment: ["{0} is the error message"],
                }),
            readFailed: (errorMessage: string) =>
                l10n.t({
                    message: "Could not read the data: {0}",
                    args: [errorMessage],
                    comment: ["{0} is the error message"],
                }),
            dataPlaneDisabled: l10n.t(
                "Performance monitoring is off. Turn on the mssql.performanceMonitoring.enabled setting, then reload the window.",
            ),
            reloadRequired: l10n.t("Reload the window to turn on performance monitoring."),
            dataPlaneUnavailable: l10n.t("The SQL data plane is not available."),
            connectionNotFound: l10n.t(
                "The connection was not found. Connect to the database again.",
            ),
            authenticationUnsupported: l10n.t(
                "The SQL data plane does not support the authentication type of this connection.",
            ),
            waitsTab: l10n.t({ message: "Waits", comment: ["A tab: what the query waits on"] }),
            totalWait: l10n.t("Total wait"),
            waitingShare: l10n.t({
                message: "Waiting",
                comment: ["The part of the query's duration that it spent waiting"],
            }),
            topWait: l10n.t("Top wait"),
            waitCategory: l10n.t("Wait category"),
            avgWaitPerExecution: l10n.t("Average per execution"),
            maxWait: l10n.t("Longest wait"),
            shareOfWaits: l10n.t("Share of waits"),
            waitTimeMs: l10n.t("Wait time (ms)"),
            otherWaits: l10n.t({ message: "Other", comment: ["The other wait categories"] }),
            allPlans: l10n.t("All plans"),
            noWaits: l10n.t("No waits were recorded in this time range."),
            waitCaptureOff: l10n.t(
                "Query Store does not capture wait statistics, so new waits are not recorded.",
            ),
            turnOnWaitCapture: l10n.t("Turn on wait statistics capture"),
            chat: l10n.t("Chat"),
            openInChat: l10n.t("Open in GitHub Copilot Chat"),
            preview: l10n.t("Preview"),
            databaseHubEyebrow: l10n.t("Continue in Fabric Database Hub"),
            databaseHubTitle: l10n.t("Continue investigating this database"),
            databaseHubDescription: l10n.t(
                "Review performance, security, and optimization findings for this database and related resources. Database Hub opens the same database and issue so you can continue investigating and take action when available.",
            ),
            databaseHubNotNow: l10n.t("Not now"),
            openInDatabaseHub: l10n.t("Open in Database Hub"),
            queryActions: (queryId: string) =>
                l10n.t({
                    message: "Actions for query {0}",
                    args: [queryId],
                    comment: ["{0} is the Query Store query ID"],
                }),
        };
    }

    public get timeRange() {
        return {
            timeRangeLabel: (range: string) =>
                l10n.t({
                    message: "Time range: {0}",
                    args: [range],
                    comment: ["{0} is the selected time range, for example Past 24 hours"],
                }),
            range: (from: string, to: string) =>
                l10n.t({
                    message: "{0} - {1}",
                    args: [from, to],
                    comment: ["{0} is the start date and time", "{1} is the end date and time"],
                }),
            partial: l10n.t({
                message: "Partial",
                comment: ["A time range that starts before the oldest data"],
            }),
            customRange: l10n.t("Custom range"),
            from: l10n.t("From"),
            to: l10n.t("To"),
            fromDate: l10n.t("From date"),
            fromTime: l10n.t("From time"),
            toDate: l10n.t("To date"),
            toTime: l10n.t("To time"),
            invalidRange: l10n.t("The start must be before the end, inside the available data."),
            dataStarts: (from: string) =>
                l10n.t({
                    message: "Data starts {0}. Partial ranges show what's available.",
                    args: [from],
                    comment: ["{0} is the date and time of the oldest data"],
                }),
        };
    }

    public get searchDatabase() {
        return {
            // Page titles and headers
            title: l10n.t("Search Database Objects"),
            loading: l10n.t("Loading database objects"),
            connectingTo: (serverName: string) =>
                l10n.t({
                    message: "Connecting to {0}...",
                    args: [serverName],
                    comment: ["{0} is the server name"],
                }),
            defaultError: l10n.t("An error occurred while loading data."),
            errorLoadingDatabaseObjects: l10n.t("Error loading database objects"),
            searching: l10n.t("Searching..."),
            objectsFound: (count: number) =>
                l10n.t({
                    message: "{0} objects found",
                    args: [count],
                    comment: ["{0} is the number of objects found"],
                }),

            // Filter labels
            database: l10n.t("Database"),
            objectTypes: l10n.t("Object Types"),
            tables: l10n.t("Tables"),
            views: l10n.t("Views"),
            storedProcedures: l10n.t("Stored Procedures"),
            functions: l10n.t("Functions"),
            schemas: l10n.t("Schemas"),
            all: l10n.t("All"),
            none: l10n.t("None"),

            // Type names (singular, for display)
            typeTable: l10n.t("Table"),
            typeView: l10n.t("View"),
            typeStoredProcedure: l10n.t("Stored Procedure"),
            typeFunction: l10n.t("Function"),

            // Toolbar
            searchPlaceholder: l10n.t(
                "Search by object name or type (e.g. t:<name>, v:, f:, or sp:)",
            ),

            // Results table headers
            name: l10n.t("Name"),
            schema: l10n.t("Schema"),
            type: l10n.t("Type"),
            actions: l10n.t("Actions"),

            // Empty state
            noObjectsFound: l10n.t("No objects found"),
            tryAdjustingFilters: l10n.t("Try adjusting your search or filters"),

            // Column header filters
            filterByName: l10n.t("Filter by name"),
            filterBySchema: l10n.t("Filter by schema"),
            filterByType: l10n.t("Filter by type"),
            filterColumnAriaLabel: (columnName: string) => l10n.t("Filter {0}", columnName),
            selectAll: l10n.t("Select All"),

            // Action menu items
            selectTop1000: l10n.t("Select Top 1000"),
            scriptAsCreate: l10n.t("Script as Create"),
            scriptAsDrop: l10n.t("Script as Drop"),
            scriptAsAlter: l10n.t("Script as Alter"),
            scriptAsExecute: l10n.t("Script as Execute"),
            editData: l10n.t("Edit Data"),
            modifyTable: l10n.t("Modify Table"),
            copyObjectName: l10n.t("Copy Object Name"),
        };
    }

    // SlickGrid-specific localization strings
    public get slickGrid() {
        return {
            filterContains: l10n.t("Contains"),
            filterNotContains: l10n.t("Not contains"),
            filterEquals: l10n.t("Equals"),
            filterNotEqualTo: l10n.t("Not equal to"),
            filterStartsWith: l10n.t("Starts with"),
            filterEndsWith: l10n.t("Ends with"),
            allSelected: l10n.t("All selected"),
            cancel: l10n.t("Cancel"),
            clearAllFilters: l10n.t("Clear all filters"),
            clearAllGrouping: l10n.t("Clear all grouping"),
            clearAllSorting: l10n.t("Clear all sorting"),
            clearPinning: l10n.t("Unfreeze columns/rows"),
            collapseAllGroups: l10n.t("Collapse all groups"),
            columns: l10n.t("Columns"),
            columnResizeByContent: l10n.t("Column resize by content"),
            commands: l10n.t("Commands"),
            copy: l10n.t("Copy"),
            copyWithHeaders: l10n.t("Copy with Headers"),
            copyHeaders: l10n.t("Copy Headers"),
            expandAllGroups: l10n.t("Expand all groups"),
            exportToCsv: l10n.t("Export to CSV"),
            exportToExcel: l10n.t("Export to Excel"),
            exportToPdf: l10n.t("Export to PDF"),
            exportToJson: l10n.t("Export to JSON"),
            exportToTextFormat: l10n.t("Export to text format"),
            exportToTabDelimited: l10n.t("Export to tab delimited"),
            filterShortcuts: l10n.t("Filter shortcuts"),
            forceFitColumns: l10n.t("Force fit columns"),
            freezeColumns: l10n.t("Freeze columns"),
            greaterThan: l10n.t("Greater than"),
            greaterThanOrEqualTo: l10n.t("Greater than or equal to"),
            groupBy: l10n.t("Group by"),
            hideColumn: l10n.t("Hide column"),
            items: l10n.t("items"),
            itemsPerPage: l10n.t("items per page"),
            itemsSelected: l10n.t("items selected"),
            lessThan: l10n.t("Less than"),
            lessThanOrEqualTo: l10n.t("Less than or equal to"),
            loading: l10n.t("Loading..."),
            noElementsFound: l10n.t("No elements found"),
            noMatchesFound: l10n.t("No matches found"),
            of: l10n.t("of"),
            ok: l10n.t("OK"),
            options: l10n.t("Options"),
            page: l10n.t("Page"),
            refreshDataset: l10n.t("Refresh dataset"),
            removeFilter: l10n.t("Remove filter"),
            removeSort: l10n.t("Remove sort"),
            save: l10n.t("Save"),
            selectAll: l10n.t("Select all"),
            showAllColumns: l10n.t("Show all columns"),
            sortAscending: l10n.t("Sort ascending"),
            sortDescending: l10n.t("Sort descending"),
            synchronousResize: l10n.t("Synchronous resize"),
            toggleDarkMode: l10n.t("Toggle dark mode"),
            toggleFilterRow: l10n.t("Toggle filter row"),
            togglePreHeaderRow: l10n.t("Toggle pre-header row"),
            unfreezeColumns: l10n.t("Unfreeze columns"),
            xOfYSelected: l10n.t("x of y selected"),
            equalTo: l10n.t("Equal to"),
        };
    }

    public get azureDataStudioMigration() {
        return {
            title: l10n.t("Azure Data Studio Migration"),
            subtitle: l10n.t(
                "Bring your saved connections, groups, and configuration from Azure Data Studio into the MSSQL extension and discover familiar experiences.",
            ),
            configInputLabel: l10n.t("Azure Data Studio settings file"),
            configInputDescription: l10n.t(
                "Select the Azure Data Studio settings.json file to scan for connection groups and connections.",
            ),
            configInputPlaceholder: l10n.t("Browse to Azure Data Studio settings.json"),
            browseButton: l10n.t("Browse"),
            connectionGroupsHeader: l10n.t("Connection groups to import"),
            connectionGroupsSelection: (selected: number, total: number) =>
                l10n.t({
                    message: "{0} of {1} connection groups selected.",
                    args: [selected, total],
                    comment: [
                        "{0} is the number of groups selected for import",
                        "{1} is the total number of groups detected",
                    ],
                }),
            groupsRootNote: l10n.t(
                "Connections in groups that are not selected will be moved under the root.",
            ),
            noConnectionGroups: l10n.t("No connection groups were found in the file."),
            groupNameColumn: l10n.t("Name"),
            groupColorColumn: l10n.t("Color"),
            groupColorSwatch: (groupName: string, color: string) =>
                l10n.t({
                    message: "{0} color swatch ({1})",
                    args: [groupName, color],
                    comment: [
                        "{0} is the connection group name",
                        "{1} is the color value applied to the group",
                    ],
                }),
            selectAllGroupsLabel: l10n.t("Select or clear all connection groups"),
            groupSelectionToggle: (groupName: string) =>
                l10n.t({
                    message: "Toggle selection for {0}",
                    args: [groupName],
                    comment: ["{0} is the connection group name"],
                }),
            connectionsHeader: l10n.t("Connections to import"),
            connectionsSelection: (selected: number, total: number) =>
                l10n.t({
                    message: "{0} of {1} connections selected",
                    args: [selected, total],
                    comment: [
                        "{0} is the number of connections selected for import",
                        "{1} is the total number of connections detected",
                    ],
                }),
            selectAllConnectionsLabel: l10n.t("Select or clear all connections"),
            noConnections: l10n.t("No connections were found in the file."),
            connectionProfileName: l10n.t("Profile name"),
            connectionServerColumn: l10n.t("Server"),
            connectionDatabaseColumn: l10n.t("Database"),
            connectionDatabaseDefault: l10n.t("<default>"),
            connectionAuthColumn: l10n.t("Auth type"),
            connectionUserColumn: l10n.t("User ID"),
            connectionStatusColumn: l10n.t("Status"),
            connectionSelectionToggle: (connectionName: string) =>
                l10n.t({
                    message: "Toggle selection for {0}",
                    args: [connectionName],
                    comment: ["{0} is the connection display name"],
                }),
            connectionGroupsCollapse: l10n.t("Collapse connection groups"),
            connectionGroupsExpand: l10n.t("Expand connection groups"),
            connectionsCollapse: l10n.t("Collapse connections"),
            connectionsExpand: l10n.t("Expand connections"),
            connectionDisplayNameMissing: l10n.t(
                "This connection does not have a display name in Azure Data Studio.",
            ),
            connectionValueMissing: l10n.t(
                "This value was not provided in the Azure Data Studio settings file.",
            ),
            authenticationColumn: l10n.t("Authentication"),
            enterPassword: l10n.t("Enter password"),
            importButtonLabel: l10n.t("Import selected"),
            importWarningDialogTitle: l10n.t("Connection Import Warning"),
            importWarningDialogMessage: l10n.t(
                "Some connections or groups have incomplete information. You can continue, but you may need to edit these connections later before connecting.",
            ),
            importWarningConnectionsHeader: l10n.t("Incomplete or orphaned connections"),
            importWarningProceed: l10n.t("Import anyway"),
            importProgressDialogTitle: l10n.t("Importing selections"),
            entraSignInAccountLabel: l10n.t("Account"),
            entraSignInTenantLabel: l10n.t("Tenant"),
            entraSignInLink: l10n.t("Sign into additional accounts"),
            selectAccount: l10n.t("Select account"),
            entraSignInDialogTitle: l10n.t("Select an account for authentication"),
            entraSignInDialogMessage: l10n.t(
                "Select a Microsoft Entra ID account to use with this connection.  The original account information from Azure Data Studio is listed below, but you can choose a different account.",
            ),
            settingsHeader: l10n.t("Settings and Keybindings"),
            settingsCollapse: l10n.t("Collapse settings"),
            settingsExpand: l10n.t("Expand settings"),
            importSettingsCheckboxLabel: l10n.t(
                "Import connection configuration settings from Azure Data Studio",
            ),
            viewSettingsButton: l10n.t("View settings"),
            viewSettingsDialogTitle: l10n.t("Configuration to Import"),
            settingsKeyColumn: l10n.t("Setting"),
            settingsValueColumn: l10n.t("Value"),
            noCustomizedSettingsFound: l10n.t("No customized settings found"),
            noCustomizedSettingsFoundInAds: l10n.t(
                "No customized settings found in Azure Data Studio",
            ),
            keymapCallout: l10n.t(
                "Looking for Azure Data Studio key bindings, like F5 to execute queries?",
            ),
            keymapTooltip: l10n.t(
                "Download the keymap extension to automatically import key mappings from Azure Data Studio. These changes will show in your keyboard shortcut preferences.",
            ),
            keymapCalloutLink: l10n.t("Install the MSSQL Database Management Keymap extension"),
            importedConnectionGroups: (count: number) =>
                count === 1
                    ? l10n.t({
                          message: "{0} connection group imported",
                          args: [count],
                          comment: ["{0} is the number of connection groups imported (singular)"],
                      })
                    : l10n.t({
                          message: "{0} connection groups imported",
                          args: [count],
                          comment: ["{0} is the number of connection groups imported (plural)"],
                      }),
            importedConnections: (count: number) =>
                count === 1
                    ? l10n.t({
                          message: "{0} connection imported",
                          args: [count],
                          comment: ["{0} is the number of connections imported (singular)"],
                      })
                    : l10n.t({
                          message: "{0} connections imported",
                          args: [count],
                          comment: ["{0} is the number of connections imported (plural)"],
                      }),
            importedSettings: (count: number) =>
                count === 1
                    ? l10n.t({
                          message: "{0} setting imported",
                          args: [count],
                          comment: ["{0} is the number of settings imported (singular)"],
                      })
                    : l10n.t({
                          message: "{0} settings imported",
                          args: [count],
                          comment: ["{0} is the number of settings imported (plural)"],
                      }),
        };
    }

    public get changelog() {
        return {
            pageTitle: l10n.t("MSSQL: What's new"),
            headerIconAlt: l10n.t("MSSQL extension icon"),
            highlightsSectionTitle: l10n.t("Highlights"),
            resourcesSectionTitle: l10n.t("Resources"),
            gettingStartedSectionTitle: l10n.t("Getting Started"),
            gettingStartedDescription: l10n.t(
                "New to MSSQL extension? Check out our quick-start guide.",
            ),
            previewBadge: l10n.t("Preview"),
        };
    }

    public get fileBrowser() {
        return {
            fileBrowserFileTitle: l10n.t("Select a file"),
            fileBrowserFolderTitle: l10n.t("Select a folder"),
            folderRequired: l10n.t("Folder is required"),
            fileRequired: l10n.t("File is required"),
            pleaseSelectAFile: l10n.t("Please select a file, not a folder."),
            selectedPath: l10n.t("Selected Path"),
            filesOfType: l10n.t("Files of Type"),
            filePath: l10n.t("File path"),
            folderPath: l10n.t("Folder path"),
        };
    }

    public get backupDatabase() {
        return {
            backupDatabaseTitle: (databaseName: string) =>
                l10n.t({
                    message: "Backup Database - {0}",
                    args: [databaseName],
                    comment: ["{0} is the database name"],
                }),
            loadingBackupDatabase: l10n.t("Loading backup database..."),
            backup: l10n.t("Backup"),
            script: l10n.t("Script"),
            advanced: l10n.t("Advanced"),
            advancedBackupOptions: l10n.t("Advanced Backup Options"),
            searchOptions: l10n.t("Search options"),
            saveToUrl: l10n.t("Save to URL"),
            saveToDisk: l10n.t("Save to Disk"),
            backupLocation: l10n.t("Backup Location"),
            backupFiles: l10n.t("Backup Files"),
            createNew: l10n.t("Create New"),
            chooseExisting: l10n.t("Choose Existing"),
            folderPath: l10n.t("Folder Path"),
            fileName: l10n.t("File Name"),
            existingFile: l10n.t("Existing File"),
            newFile: l10n.t("New File"),
            browseForPath: l10n.t("Browse forvpath"),
            removeFile: l10n.t("Remove file"),
            chooseAtLeastOneFile: l10n.t("Please choose at least one backup file"),
            chooseUniqueFile: l10n.t("Please choose a unique backup file name"),
            loading: l10n.t("Loading..."),
            folderPathRequired: l10n.t("Folder path is required"),
            fileNameRequired: l10n.t("File name is required"),
            transactionLog: l10n.t("Transaction Log"),
            encryption: l10n.t("Encryption"),
            media: l10n.t("Media"),
        };
    }

    public get profiler() {
        return {
            // Toolbar buttons
            newSession: l10n.t("New Session"),
            creatingSession: l10n.t("Creating..."),
            start: l10n.t("Start"),
            stop: l10n.t("Stop"),
            pause: l10n.t("Pause"),
            resume: l10n.t("Resume"),
            clear: l10n.t("Clear Data"),
            autoScroll: l10n.t("Auto-scroll"),
            filter: l10n.t("Filter..."),
            clearFilter: l10n.t("Clear Filter"),

            // Toolbar labels
            sessionLabel: l10n.t("Session"),
            selectSessionAriaLabel: l10n.t("Select session"),
            selectSessionLabel: l10n.t("Select session"),
            viewLabel: l10n.t("View:"),
            selectASession: l10n.t("Select a session..."),
            readOnlyFileLabel: l10n.t("File (Read-Only)"),

            // Tooltips
            creatingSessionTooltip: l10n.t("Creating session..."),
            createNewSessionTooltip: l10n.t("Create a new profiling session"),
            noTemplatesAvailableTooltip: l10n.t("No templates available"),
            selectSessionFirstTooltip: l10n.t("Select a session first"),
            startSessionTooltip: l10n.t("Start profiling session"),
            stopSessionTooltip: l10n.t("Stop session"),
            sessionNotRunningTooltip: l10n.t("Session not running"),
            pauseEventCollectionTooltip: l10n.t("Pause event collection"),
            pausedClickToResumeTooltip: l10n.t("Paused - click to resume"),
            notRunningTooltip: l10n.t("Not running"),
            clearEventsTooltip: l10n.t("Clear all events (keeps session running)"),
            autoScrollEnabledTooltip: l10n.t("Auto-scroll enabled"),
            autoScrollDisabledTooltip: l10n.t("Auto-scroll disabled"),
            filterTooltip: l10n.t("Filter events by column values"),
            sortTooltip: l10n.t("Sort column"),
            clearFilterTooltip: l10n.t("Clear all filters and show all events"),
            clearFilterDisabledTooltip: l10n.t("No filter is currently active"),

            // Filter operators
            operatorEquals: l10n.t("="),
            operatorNotEquals: l10n.t("<>"),
            operatorLessThan: l10n.t("<"),
            operatorLessThanOrEqual: l10n.t("<="),
            operatorGreaterThan: l10n.t(">"),
            operatorGreaterThanOrEqual: l10n.t(">="),
            operatorIsNull: l10n.t("Is Null"),
            operatorIsNotNull: l10n.t("Is Not Null"),
            operatorContains: l10n.t("Contains"),
            operatorNotContains: l10n.t("Not Contains"),
            operatorStartsWith: l10n.t("Starts With"),
            operatorNotStartsWith: l10n.t("Not Starts With"),
            operatorIn: l10n.t("In"),

            // Filter status
            filterActive: l10n.t("Filter active"),
            filterActiveTooltip: (filteredCount: number, totalCount: number) =>
                l10n.t({
                    message: "Showing {0} of {1} events",
                    args: [filteredCount, totalCount],
                    comment: ["{0} is filtered count, {1} is total count"],
                }),
            readOnlyDisabledTooltip: l10n.t("Not available for read-only file sessions"),
            sessionActiveCannotChangeTooltip: l10n.t("Cannot change session while active"),
            xelFileReadOnlyDisconnectedTooltip: (fileName: string) =>
                l10n.t({
                    message:
                        "Read-only disconnected mode for '{0}'. Cannot create or start live sessions without a database connection.",
                    args: [fileName],
                    comment: ["{0} is the XEL file name"],
                }),

            // Session states
            stateRunning: l10n.t("Running"),
            statePaused: l10n.t("Paused"),
            stateStopped: l10n.t("Stopped"),
            stateNotStarted: l10n.t("Not Started"),
            stateReadOnly: l10n.t("Read-Only"),

            // Status bar
            noSession: l10n.t("Query Profiler: No session"),
            sessionStatusTooltip: l10n.t("Query Profiler Session Status"),
            eventsCount: (count: number) =>
                l10n.t({
                    message: "{0} events",
                    args: [count],
                    comment: ["{0} is the number of events"],
                }),

            // Filter popover
            filterColumnHeader: (columnName: string) =>
                l10n.t({
                    message: "Filter: {0}",
                    args: [columnName],
                    comment: ["{0} is the column name"],
                }),
            operatorEndsWith: l10n.t("Ends With"),
            operatorNotEndsWith: l10n.t("Not Ends With"),
            applyFilter: l10n.t("Apply"),
            clearColumnFilter: l10n.t("Clear"),
            searchValues: l10n.t("Search values..."),
            enterText: l10n.t("Enter text..."),
            enterNumber: l10n.t("Enter a number..."),
            enterDate: l10n.t("Enter a date..."),
            selectAll: l10n.t("Select All"),
            deselectAll: l10n.t("Deselect All"),
            numericFilterHint: (columnName: string) =>
                l10n.t({
                    message: "Example: Find queries with {0} > 100",
                    args: [columnName],
                    comment: ["{0} is the column name"],
                }),
            textFilterHint: (columnName: string) =>
                l10n.t({
                    message: "Search within {0} text content",
                    args: [columnName],
                    comment: ["{0} is the column name"],
                }),
            noResultsMatchFilter: l10n.t("No results match the current filters"),
            noDataToDisplay: l10n.t("No data to display."),

            // Quick filter
            quickFilterPlaceholder: l10n.t("Quick filter all columns..."),
            clearAllFilters: l10n.t("Clear All Filters"),
            clearAllFiltersTooltip: l10n.t("Clear quick filter and all column filters"),

            // Popover
            closePopover: l10n.t("Close"),
            emptyCategory: l10n.t("(empty)"),
            selectedCount: (selected: number, total: number) =>
                l10n.t({
                    message: "{0}/{1}",
                    args: [selected, total],
                    comment: ["{0} is selected count", "{1} is total count"],
                }),
            enterDateFormat: l10n.t("YYYY-MM-DD HH:mm:ss"),
            dateFormatError: l10n.t("Use format: YYYY-MM-DD HH:mm:ss[.SSS]"),
            filterValue: l10n.t("Filter value"),
            filterOperator: l10n.t("Filter operator"),

            // Validation
            validationValueRequired: l10n.t("Value is required"),
            validationMustBeNumber: l10n.t("Must be a valid number"),

            // Active filters bar
            filterNoneSelected: l10n.t("none selected"),
            filterCountSelected: (count: number) =>
                l10n.t({
                    message: "{0} selected",
                    args: [count],
                    comment: ["{0} is the number of selected filter values"],
                }),
            activeFiltersLabel: l10n.t("Active filters:"),
            filterBadge: (columnName: string, desc: string) =>
                l10n.t({
                    message: "{0}: {1}",
                    args: [columnName, desc],
                    comment: ["{0} is the column name", "{1} is the filter description"],
                }),
            removeFilter: (columnName: string) =>
                l10n.t({
                    message: "Remove filter for {0}",
                    args: [columnName],
                    comment: ["{0} is the column name"],
                }),
            // Details panel
            detailsPanel: {
                textTab: l10n.t("Text"),
                detailsTab: l10n.t("Details"),
                openInEditor: l10n.t("Open in Editor"),
                maximize: l10n.t("Maximize"),
                restore: l10n.t("Restore"),
                noEventSelected: l10n.t("No event selected"),
                noTextData: l10n.t("No text data available"),
                openInEditorTooltip: l10n.t("Open text data in a new editor"),
                copyTooltip: l10n.t("Copy text data to clipboard"),
                maximizeTooltip: l10n.t("Maximize details panel"),
                restoreTooltip: l10n.t("Restore panel size"),
                closeTooltip: l10n.t("Close details panel"),
                textTabAriaLabel: l10n.t("Text tab - displays SQL text data"),
                detailsTabAriaLabel: l10n.t("Details tab - displays all event properties"),
                editorAriaLabel: l10n.t("Read-only SQL text editor"),
                propertiesListAriaLabel: l10n.t("Event properties list"),
                copiedToClipboard: l10n.t("Copied to clipboard"),
                detailsPanelTabsAriaLabel: l10n.t("Details panel tabs"),
                detailsPanelActionsAriaLabel: l10n.t("Details panel actions"),
                eventDetailsAriaLabel: (eventName: string) =>
                    l10n.t({
                        message: "Event details for {0}",
                        args: [eventName],
                        comment: ["{0} is the name of the profiler event"],
                    }),
            },
            // Export
            exportToCsv: l10n.t("Export to CSV"),
            exportTooltip: l10n.t("Export all captured events to a CSV file"),
            noEventsToExport: l10n.t("No events to export"),
            defaultExportFileName: l10n.t("profiler_events"),
        };
    }

    public get flatFileImport() {
        return {
            importFile: l10n.t("Import File"),
            stepOne: l10n.t("Specify Input File"),
            loadingFlatFileImport: l10n.t("Loading flat file import..."),
            loadingTablePreview: l10n.t("Loading table preview..."),
            browse: l10n.t("Browse"),
            stepTwo: l10n.t("Preview Data"),
            operationPreviewText: l10n.t(
                "This operation analyzed the input file structure to generate the preview below for up to the first 50 rows.",
            ),
            stepThree: l10n.t("Modify Columns"),
            columnName: l10n.t("Column Name"),
            dataType: l10n.t("Data Type"),
            allowNulls: l10n.t("Allow Nulls"),
            primaryKey: l10n.t("Primary Key"),
            importData: l10n.t("Import Data"),
            stepFour: l10n.t("Summary"),
            importInformation: l10n.t("Import Information"),
            importStatus: l10n.t("Import Status"),
            objectType: l10n.t("Object Type"),
            name: l10n.t("Name"),
            serverName: l10n.t("Server Name"),
            databaseName: l10n.t("Database Name"),
            tableName: l10n.t("Table Name"),
            tableSchema: l10n.t("Table Schema"),
            fileToBeImported: l10n.t("File to be imported"),
            importingData: l10n.t("Importing data..."),
            importSuccessful: l10n.t("File imported successfully"),
            showFullErrorMessage: l10n.t("Show full error message"),
            hideFullErrorMessage: l10n.t("Hide full error message"),
            importNewFile: l10n.t("Import New File"),
        };
    }

    public get restoreDatabase() {
        return {
            loadingRestoreDatabase: l10n.t("Loading restore database..."),
            restore: l10n.t("Restore"),
            restoreDatabase: l10n.t("Restore Database"),
            database: l10n.t("Database"),
            backupFile: l10n.t("Backup File"),
            url: l10n.t("URL"),
            browseFiles: l10n.t("Browse files"),
            tailLogBackup: l10n.t("Tail-log backup"),
            files: l10n.t("Files"),
            loadingRestorePlan: l10n.t("Loading restore plan..."),
            noBackupSets: l10n.t("No backup sets found in the restore plan"),
            noDatabaseFiles: l10n.t("No database files found in the restore plan"),
            invalidTableType: l10n.t("Invalid table type"),
            logicalFileName: l10n.t("Logical file name"),
            originalFileName: l10n.t("Original file name"),
            restoreAs: l10n.t("Restore as"),
            fileType: l10n.t("File type"),
            backupSetsToRestore: l10n.t("Backup sets to restore"),
            advancedRestoreOptions: l10n.t("Advanced restore options"),
            couldNotLoadRestorePlan: l10n.t("Could not load restore plan"),
            chooseBackupFile: l10n.t("Please choose a backup file to load restore plan"),
            chooseBlob: l10n.t("Please choose a blob to load restore plan"),
        };
    }

    public get overview() {
        return {
            title: l10n.t("SQL Server (mssql)"),
            subtitle: l10n.t("Connect a database, start from a template, or learn something new."),
            version: (version: string) =>
                l10n.t({
                    message: "v{0}",
                    args: [version],
                    comment: ["{0} is the extension version, e.g. 1.46.0"],
                }),
            showReleaseNotesAfterUpdates: l10n.t("Show release notes after updates"),
            addConnection: l10n.t("Add connection"),
            create: l10n.t("Create"),
            moreCreateOptions: l10n.t("More create options"),
            newAzureSqlContainer: l10n.t("Local Azure SQL Database container (Preview)"),
            newLocalContainer: l10n.t("Local SQL Server container"),
            newFabricDatabase: l10n.t("SQL database in Fabric"),
            newAzureSqlDatabase: l10n.t("Azure SQL Database"),
            deployLocalDatabase: l10n.t("Deploy local database to Azure SQL (Preview)"),
            freeTag: l10n.t("Free"),
            moreNewOptions: l10n.t("More new options"),
            newQuery: l10n.t("New query"),
            newNotebook: l10n.t("New SQL Notebook"),
            openSqlFile: l10n.t("Open SQL file..."),

            build: l10n.t("Build"),
            agentSkillsTab: l10n.t("Agent skills"),
            agentSkillsIntro: l10n.t(
                "Add specialized skills to GitHub Copilot to help you work with SQL Server and Azure SQL.",
            ),
            walkthroughsIntro: l10n.t(
                "Short guided tours that set up a working example, one step at a time.",
            ),
            walkthroughsTab: l10n.t("Walkthroughs"),
            devContainersTab: l10n.t("Dev containers"),

            extensionPublisher: l10n.t("Microsoft"),
            agentSkillsName: l10n.t("Microsoft SQL"),
            agentSkillsPlugin: l10n.t("Plugin"),
            agentSkillsMeta: (count: number) =>
                count === 1
                    ? l10n.t("Plugin · Includes 1 skill")
                    : l10n.t({
                          message: "Plugin · Includes {0} skills",
                          args: [count],
                          comment: ["{0} is the number of skills the plugin bundles"],
                      }),
            addToGitHubCopilot: l10n.t("Add to GitHub Copilot"),
            manageAgentSkillsPlugin: l10n.t("Manage plugin"),
            agentSkillsInstalling: l10n.t("Installing..."),
            agentSkillsDescription: l10n.t(
                "Give GitHub Copilot Azure SQL expertise to help you connect your app, design schemas, write queries, add vector search, and troubleshoot database issues.",
            ),
            migrationSkillsName: l10n.t("Microsoft SQL migration"),
            migrationSkillsDescription: l10n.t(
                "Let GitHub Copilot guide your migration from assessment through validation — recommend a target and method, build the prerequisite plan, size the Azure SQL SKU, run the migration, and validate the data afterwards.",
            ),
            agentSkillsRepository: l10n.t("Repository"),
            viewAgentSkills: l10n.t("View skills"),
            agentSkillsLoading: l10n.t("Loading skills..."),
            agentSkillsLoadFailed: l10n.t(
                "The skills list couldn't be loaded from GitHub. Check your connection and try again.",
            ),
            retry: l10n.t("Retry"),
            agentSkillsFilterPlaceholder: l10n.t("Filter skills"),
            agentSkillsFilterMatches: (shown: number, total: number) =>
                l10n.t({
                    message: "{0} of {1} skills",
                    args: [shown, total],
                    comment: [
                        "{0} is the number of skills matching the filter",
                        "{1} is the total number of skills in the collection",
                    ],
                }),
            agentSkillsNoMatches: l10n.t("No skills match that filter."),
            viewSkillSource: l10n.t("Open this skill on GitHub"),
            agentSkillsCount: (count: number) =>
                count === 1
                    ? l10n.t("1 skill")
                    : l10n.t({
                          message: "{0} skills",
                          args: [count],
                          comment: [
                              "{0} is the number of agent skills available in the repository",
                          ],
                      }),
            agentSkillsGroupHeader: (name: string, count: number) =>
                l10n.t({
                    message: "{0} ({1})",
                    args: [name, count],
                    comment: [
                        "{0} is the name of a collection of agent skills",
                        "{1} is the number of skills listed in that collection",
                    ],
                }),
            tryThesePrompts: l10n.t("Try these prompts"),
            promptsNeedSkills: l10n.t(
                "For best results, install plugin before using these prompts.",
            ),
            copyPrompt: l10n.t("Copy"),
            promptCopied: l10n.t("Copied"),
            openPromptInCopilot: l10n.t("Open in Copilot"),

            promptTagBuild: l10n.t("Build"),
            promptTagAi: l10n.t("AI"),
            promptTagAutomate: l10n.t("Automate"),
            promptTagDiagnose: l10n.t("Diagnose"),
            promptScaffoldAppTitle: l10n.t(
                "Scaffold the schema, migrations, and data layer for this app",
            ),
            promptScaffoldAppDescription: l10n.t(
                "Build a persistence layer in its own schema, with migrations safe to re-run.",
            ),
            promptVectorSearchTitle: l10n.t(
                "Add native vector search and verify the index is used",
            ),
            promptVectorSearchDescription: l10n.t(
                "Store embeddings, write the similarity query, and catch silent full-table scans.",
            ),
            promptSqlTriggerFunctionTitle: l10n.t(
                "Run an Azure Function whenever a row in my table changes",
            ),
            promptSqlTriggerFunctionDescription: l10n.t(
                "Wire up a SQL trigger and an HTTP endpoint, verified locally against your data.",
            ),
            promptSlowEndpointTitle: l10n.t("Why did this endpoint get slow?"),
            promptSlowEndpointDescription: l10n.t(
                "Trace the queries behind a slow endpoint and find the cause, with evidence.",
            ),

            promptTagAssess: l10n.t("Assess"),
            promptTagPlan: l10n.t("Plan"),
            promptTagMigrate: l10n.t("Migrate"),
            promptTagValidate: l10n.t("Validate"),
            promptAssessMigrationTitle: l10n.t("Assess my database for migration to Azure SQL"),
            promptAssessMigrationDescription: l10n.t(
                "Discover migration blockers, compatibility issues, and the best-fit Azure SQL target.",
            ),
            promptPlanMigrationTitle: l10n.t("Create a migration plan for my database"),
            promptPlanMigrationDescription: l10n.t(
                "Turn assessment findings into an actionable, safe migration plan.",
            ),
            promptMigrateDatabaseTitle: l10n.t("Migrate my database to Azure SQL"),
            promptMigrateDatabaseDescription: l10n.t(
                "Execute the migration, monitor progress, and surface anything that needs attention.",
            ),
            promptValidateMigrationTitle: l10n.t("Validate my migration before I cut over"),
            promptValidateMigrationDescription: l10n.t(
                "Verify the target is complete, healthy, and ready for application traffic.",
            ),

            promptScaffoldAppBody: l10n.t(
                "Build the persistence layer for this app: tables for its entities, ordered migrations that are safe to re-run, and the data access code it calls. Keep the app's tables, migration history and locks in their own schema, and run migrations only against the app's database. Make sure a migration can never report success while leaving something that fails later.",
            ),
            promptVectorSearchBody: l10n.t(
                "Add semantic search to one of my tables using the database's native vector support, after checking this engine supports it. Store the embeddings and write the similarity query. Then give me a check I can run that proves the query, exactly as the app runs it, uses the vector index, and that fails loudly if it ever falls back to scanning.",
            ),
            promptSqlTriggerFunctionBody: l10n.t(
                "Build an Azure Function app that reacts whenever a row in one of my tables is inserted or updated, plus an HTTP endpoint that adds rows to that table. Run it locally against my database and prove both work: show the reaction firing for a change you make, and show what happens when a new row's key already exists.",
            ),
            promptSlowEndpointBody: l10n.t(
                "One of my app's endpoints got slow. Find the database queries behind it, work out why they're slow, and show the evidence. Tell me what the database didn't record that you'd need. Don't change anything yet.",
            ),
            promptAssessMigrationBody: l10n.t(
                "Assess my database for migration to Azure SQL. Analyze its configuration, compatibility, dependencies, and workload characteristics. Identify blockers, warnings, and changes required for migration, and recommend the best-fit Azure SQL target with evidence. Give me a clear readiness summary and the actions I should take before migrating.",
            ),
            promptPlanMigrationBody: l10n.t(
                "Using my assessment results, create an end-to-end migration plan for the recommended Azure SQL target. Resolve or account for identified blockers and dependencies, choose an appropriate migration approach, and define the sequence of steps from preparation through cutover. Include prerequisites, validation checkpoints, rollback considerations, and anything I need to address before starting the migration.",
            ),
            promptMigrateDatabaseBody: l10n.t(
                "Migrate my database to the selected Azure SQL target using the migration plan. Validate prerequisites before starting, configure the migration, move the required schema and data, and monitor its progress. Surface errors, warnings, or conditions that could affect the migration or cutover, and don't proceed past a critical failure without telling me what needs to be fixed.",
            ),
            promptValidateMigrationBody: l10n.t(
                "Validate the migrated Azure SQL database before cutover. Check that the expected schema and data were migrated successfully, identify discrepancies or migration errors, and verify that the target is ready for application connectivity. Give me a clear go or no-go recommendation, show the evidence behind it, and provide remediation steps for anything that still needs attention.",
            ),

            walkthroughMediaAlt: l10n.t("Animated walkthrough of MSSQL features in VS Code"),

            exploreFeaturesSubtitle: l10n.t(
                "A tour of what the extension can do, grouped by what you want to accomplish.",
            ),
            featureGroupDesignSchema: l10n.t("Design schema"),
            featureGroupAddEditData: l10n.t("Add & edit data"),
            featureGroupQueryAnalyze: l10n.t("Query & analyze"),
            featureGroupMoveProtect: l10n.t("Move & protect data"),
            featureGroupBuildShip: l10n.t("Build & ship"),
            featureSchemaDesignerTitle: l10n.t("Schema Designer"),
            featureSchemaDesignerDescription: l10n.t(
                "Use the Schema Designer to visualize your app's tables and relationships, and to add, edit, or delete them.",
            ),
            featureTableDesignerTitle: l10n.t("Table Designer"),
            featureTableDesignerDescription: l10n.t(
                "Create and manage tables with a visual interface",
            ),
            featureEditDataTitle: l10n.t("Edit Data"),
            featureEditDataDescription: l10n.t(
                "Browse and modify table data inline without writing T-SQL",
            ),
            featureImportFlatFileTitle: l10n.t("Import flat file"),
            featureImportFlatFileDescription: l10n.t(
                "Import flat files (CSV, TXT) as new database tables using a guided wizard",
            ),
            featureQueryEditorTitle: l10n.t("Query Editor"),
            featureQueryEditorDescription: l10n.t("Write T-SQL with IntelliSense."),
            featureQueryPerformanceDashboardTitle: l10n.t("Query Performance Dashboard"),
            featureQueryPerformanceDashboardHeading: l10n.t(
                "Query Performance Dashboard (Preview)",
            ),
            featureQueryPerformanceDashboardDescription: l10n.t(
                "Use the Query Performance Dashboard to find query store insights, analyze performance trends, investigate execution plans, and optimize queries with GitHub Copilot.",
            ),
            featureQueryPlansTitle: l10n.t("Query Plans"),
            featureQueryPlansDescription: l10n.t(
                "Analyze execution plans with interactive node navigation",
            ),
            featureQueryProfilerTitle: l10n.t("Query Profiler"),
            featureQueryProfilerDescription: l10n.t(
                "Real-time database activity monitoring with Extended Events",
            ),
            featureNotebooksTitle: l10n.t("SQL Notebooks"),
            featureNotebooksDescription: l10n.t(
                "Jupyter-based SQL notebooks with rich results and IntelliSense.",
            ),
            featureDacpacTitle: l10n.t("DACPAC / BACPAC"),
            featureDacpacDescription: l10n.t(
                "Deploy, extract, import, and export DACPAC and BACPAC files",
            ),
            featureBackupRestoreTitle: l10n.t("Backup & restore"),
            featureBackupRestoreDescription: l10n.t("Back up and restore SQL Server databases"),
            featureSchemaCompareTitle: l10n.t("Schema Compare"),
            featureSchemaCompareDescription: l10n.t(
                "Compare and synchronize schemas between databases or DACPACs",
            ),
            featureSqlProjectsTitle: l10n.t("SQL Projects"),
            featureSqlProjectsDescription: l10n.t(
                "Build, publish with the visual Publish Dialog, and analyze SQL projects with Code Analysis",
            ),
            featureDataApiBuilderTitle: l10n.t("Data API Builder"),
            featureDataApiBuilderDescription: l10n.t(
                "Use Database API Builder to generate a backend data API directly from your schema, exposing REST, GraphQL, or MCP endpoints.",
            ),

            stepOfTotal: (step: number, total: number) =>
                l10n.t({
                    message: "Step {0} of {1}",
                    args: [step, total],
                    comment: ["{0} is the current step number", "{1} is the total step count"],
                }),

            wtConnectStep1Title: l10n.t("Create a connection"),
            wtConnectStep1Description: l10n.t(
                "Open the Connection dialog and connect to your SQL database",
            ),
            wtConnectStep1Action: l10n.t("Open Connection dialog"),
            wtConnectStep2Title: l10n.t("Explore in Object Explorer"),
            wtConnectStep2Description: l10n.t(
                "Explore your databases, tables, views, and stored procedures in the Object Explorer.",
            ),
            wtConnectStep3Title: l10n.t("Open a new query"),
            wtConnectStep3Description: l10n.t(
                "Open a new SQL editor and start writing queries with IntelliSense",
            ),
            wtConnectStep3Action: l10n.t("New query"),
            wtConnectStep4Title: l10n.t("Run and read results"),
            wtConnectStep4Description: (runShortcut: string) =>
                l10n.t(
                    "Execute with Run (or {0}) and sort, filter, and export the results grid.",
                    runShortcut,
                ),

            walkthroughAppTitle: l10n.t("Build & connect an app"),
            walkthroughAppDescription: l10n.t(
                "Build a database-backed app from setup to API and running.",
            ),
            wtAppLocalContainerTitle: l10n.t("Create a local container"),
            wtAppLocalContainerDescription: l10n.t(
                "Create a local SQL Server container for your app.",
            ),
            wtAppLocalContainerAction: l10n.t("Create local container"),
            wtAppCreateDatabaseTitle: l10n.t("Create a database"),
            wtAppCreateDatabaseDescription: l10n.t(
                "Create a database on your local SQL Server instance.",
            ),
            wtAppStep1Title: l10n.t("Design your schema"),
            wtAppStep1Description: l10n.t(
                "Use the Schema Designer to model tables and relationships for your app.",
            ),
            wtAppEditDataTitle: l10n.t("Add and edit data"),
            wtAppEditDataDescription: l10n.t(
                "Add and edit rows in your tables using the Edit Data grid.",
            ),
            wtAppStep2Title: l10n.t("Generate a data API"),
            wtAppStep2Description: l10n.t(
                "Point Data API Builder at your tables to expose REST and GraphQL endpoints.",
            ),
            wtAppStep4Title: l10n.t("Run and iterate"),
            wtAppStep4Description: l10n.t(
                "Run your app against the API and keep refining the schema as you go.",
            ),

            wtCopilotStep1Title: l10n.t("Agent mode"),
            wtCopilotStep1Description: l10n.t(
                "Delegate multi-step database tasks to Copilot, from connecting to databases and exploring schemas to running queries and making changes.",
            ),
            wtCopilotStep2Title: l10n.t("Ask mode"),
            wtCopilotStep2Description: l10n.t(
                "Ask questions about your connected database, generate queries, and understand schemas or database objects using natural language using the @mssql command.",
            ),
            wtCopilotStep3Title: l10n.t("Query quick actions"),
            wtCopilotStep3Description: l10n.t(
                "Explain, fix, or analyze query performance directly from the SQL editor with GitHub Copilot.",
            ),
            wtCopilotStep4Title: l10n.t("Schema designer"),
            wtCopilotStep4Description: l10n.t(
                "Visualize and design your database with natural language, while GitHub Copilot turns your requests into tables, relationships, and schema changes.",
            ),
            wtCopilotStep5Title: l10n.t("Data API Builder"),
            wtCopilotStep5Description: l10n.t(
                "Create REST, GraphQL, and MCP endpoints from your database using natural language in Data API Builder.",
            ),
            walkthroughLearnMoreAction: l10n.t("Learn more"),

            walkthroughConnectTitle: l10n.t("Connect & run your first query"),
            walkthroughConnectDescription: l10n.t(
                "Get familiar with the core database experience in the MSSQL extension.",
            ),
            walkthroughCopilotTitle: l10n.t("GitHub Copilot for SQL"),
            walkthroughCopilotDescription: l10n.t(
                "Explore AI-assisted SQL development, from queries to schemas and data APIs.",
            ),

            devContainersDescription: l10n.t(
                "Launch a preconfigured code template with a local SQL container and your app stack, giving you everything needed to start developing locally.",
            ),
            devContainerDotNet: l10n.t(".NET + Azure SQL"),
            devContainerDotNetAspire: l10n.t("Aspire + Azure SQL"),
            devContainerNode: l10n.t("Node.js + Azure SQL"),
            devContainerPython: l10n.t("Python + Azure SQL"),
            devContainerDotNetSubtitle: l10n.t("Dev container \u00b7 C# \u00b7 .NET"),
            devContainerDotNetAspireSubtitle: l10n.t("Dev container \u00b7 C# \u00b7 Aspire"),
            devContainerNodeSubtitle: l10n.t("Dev container \u00b7 JavaScript \u00b7 Node.js"),
            devContainerPythonSubtitle: l10n.t("Dev container \u00b7 Python"),
            devContainersLearnMore: l10n.t("Learn more about dev containers for Azure SQL"),
            viewOnGitHub: l10n.t("View on GitHub"),

            prerequisites: l10n.t("Prerequisites"),
            showLog: l10n.t("Show log"),
            templateLocation: l10n.t("Location"),
            locationWorkspace: l10n.t("Add configuration to the current workspace"),
            locationWorkspaceDescription: l10n.t(
                "Shares the configuration with others through source control",
            ),
            locationNewFolder: l10n.t("Create a new project folder"),
            locationNewFolderDescription: l10n.t("Sets the project up somewhere else and opens it"),
            // Says what the folder is for without promising it exists yet: with nothing open,
            // this is a folder that gets created when the template is applied.
            templateLocationDescription: l10n.t("Where the project will be created."),
            browse: l10n.t("Browse..."),
            templateOptions: l10n.t("Options"),
            templateOptionDefault: (value: string) =>
                l10n.t({
                    message: "{0} (default)",
                    args: [value],
                    comment: ["{0} is a template option value, such as a version number"],
                }),
            prerequisiteDocker: l10n.t("Docker Desktop"),
            prerequisiteDockerDescription: l10n.t("Required for running containers."),
            prerequisiteDevContainers: l10n.t("Dev Containers extension"),
            prerequisiteDevContainersDescription: l10n.t("Enables working with dev containers."),
            openFolder: l10n.t("Open Folder"),
            devContainerConfigFound: l10n.t(
                "The workspace already has a dev container configuration.",
            ),
            openVsCodeInContainer: l10n.t("Open VS Code in container"),
            openInContainerHint: l10n.t(
                "Opening builds the container and reloads this window inside it.",
            ),
            devContainerSetUpSteps: l10n.t("Set up"),
            stepAddConfigurationFailed: l10n.t("Could not write the configuration."),
            stepAddConfigurationConflict: l10n.t("Setup was canceled. No files were overwritten."),
            stepAddConfigurationPicker: l10n.t(
                "Opened the Dev Containers extension's template picker instead.",
            ),
            stepAddConfiguration: l10n.t("Dev container configuration"),
            stepAddConfigurationDescription: l10n.t(
                "Writes this template's .devcontainer files into the current workspace.",
            ),

            recheck: l10n.t("Recheck"),
            prerequisiteReady: l10n.t("Ready"),
            prerequisiteMissing: l10n.t("Not found"),
            prerequisiteChecking: l10n.t("Checking..."),
            install: l10n.t("Install"),
            learnMoreAboutTemplate: l10n.t("Learn more about this template"),

            videos: l10n.t("Videos"),
            videoWhatsNewTitle: l10n.t("Explore what's new in the MSSQL extension (v1.48)"),
            videoWhatsNewSubtitle: l10n.t(
                "Local Azure SQL Database container, query performance dashboard, and more",
            ),
            videoGettingStartedTitle: l10n.t(
                "Getting started with the MSSQL extension in 5 minutes",
            ),
            videoGettingStartedSubtitle: l10n.t("Connect to your database & run your first query"),
            videoVsCodeLiveTitle: l10n.t("Build an AI-ready app"),
            videoVsCodeLiveSubtitle: l10n.t(
                "GitHub Copilot, Schema Designer, and Data API Builder",
            ),
            seeFullPlaylistPrefix: l10n.t("See the full playlist on"),
            youtube: l10n.t("YouTube"),
            openLinkTooltip: (label: string) =>
                l10n.t({
                    message: "Open {0}",
                    args: [label],
                    comment: ["{0} is the label of the link destination"],
                }),

            recentFiles: l10n.t("Recent SQL files"),
            noRecentFiles: l10n.t("SQL files you open will show up here."),

            discover: l10n.t("Discover"),
            exploreFeaturesTitle: l10n.t("Explore features"),
            exploreFeaturesDescription: l10n.t(
                "A tour of what the extension can do, grouped by task.",
            ),
            keyboardShortcutsTitle: l10n.t("Keyboard shortcuts"),
            shortcutsIntro: l10n.t(
                "These are the default MSSQL extension keyboard shortcuts, for Command Palette commands and the query results pane. Customize any of them in Shortcuts Configuration.",
            ),
            shortcutsCommand: l10n.t("Command"),
            shortcutsWindowsLinux: l10n.t("Windows / Linux"),
            shortcutsMacOs: l10n.t("macOS"),
            shortcutsQueryResultsPane: l10n.t("Query Results Pane"),
            shortcutsNavigateResultGrids: l10n.t("Navigate result grids"),
            shortcutsKeymapPrefix: l10n.t(
                "Prefer Azure Data Studio or SSMS-style shortcuts? Install the",
            ),
            shortcutsKeymapLink: l10n.t("MSSQL Database Management Keymap extension."),
            openShortcutsConfiguration: l10n.t("Open Shortcuts Configuration"),
            whatsNewGotIt: l10n.t("Got it"),
            whatsNewAllReleaseNotes: l10n.t("See all release notes"),
            preview: l10n.t("Preview"),
            keyboardShortcutsDescription: l10n.t(
                "Default shortcuts for commands and the results grid.",
            ),
            whatsNewTitle: l10n.t("What's new"),
            whatsNewDescription: (version: string) =>
                l10n.t({
                    message: "Highlights from recent releases - v{0}.",
                    args: [version],
                    comment: ["{0} is the extension version, e.g. 1.46.0"],
                }),
            devHubTitle: l10n.t("Azure SQL Dev Hub"),
            devHubDescription: l10n.t("Learning paths, tutorials, samples, and community."),

            resourcesAndFeedback: l10n.t("Resources & feedback"),
            resources: l10n.t("Resources"),
            feedback: l10n.t("Feedback"),
            watchDemos: l10n.t("Watch demos on YouTube"),
            viewRoadmap: l10n.t("View the roadmap"),
            readDocs: l10n.t("Read the docs on Microsoft Learn"),
            joinSqlAiWorkshop: l10n.t("Join a free SQL + AI workshop"),
            reportBug: l10n.t("Report a bug"),
            requestFeature: l10n.t("Request a feature"),
            joinDiscussions: l10n.t("Join the discussions"),

            eventDates: l10n.t("Event dates"),
            eventLocation: l10n.t("Event location"),
            copyDiscountCode: (code: string) =>
                l10n.t({
                    message: "Copy discount code {0}",
                    args: [code],
                    comment: ["{0} is a registration discount code, e.g. VSCODE200"],
                }),
            discountCodeCopied: l10n.t("Discount code copied"),
        };
    }
    public get sqlApp() {
        return {
            boardInBrowser: l10n.t("Try in browser"),
            boardSample: l10n.t(
                "React and Data API builder with sample data. Opens a separate browser draft.",
            ),
            boardTitle: l10n.t("SQL app browser project"),
            boardUnsupported: l10n.t(
                "This project format or model is unsupported. Check .azuresql/project.json and model/app.json before running any code.",
            ),
            boardName: (business: string) => l10n.t("Task board for {0}", business),
            boardVersion: (release: string, count: number) =>
                l10n.t("{0} · Custom fields {1}", release, count),
            boardGuide: l10n.t("Read setup instructions"),
            boardModel: l10n.t("View app model"),
            boardLocal: l10n.t("Run the app in this workspace"),
            boardIntro: l10n.t(
                "Use Node.js 24. Install the project and UI packages, then start the sample preview. Open the address shown by Vite in the task terminal. Local sample changes reset on refresh.",
            ),
            boardTrust: l10n.t(
                "Review this repository before granting Workspace Trust. Tasks are disabled in Restricted Mode.",
            ),
            boardInstall: l10n.t("Install project packages"),
            boardSetup: l10n.t("Install UI packages"),
            boardDev: l10n.t("Start local preview"),
            boardChecks: l10n.t("Run local checks"),
            boardSql: l10n.t("Test SQL and Data API builder"),
            boardDevSql: l10n.t("Start with disposable SQL"),
            boardDevSqlHint: l10n.t(
                "For a real development database, keep the app port private. Follow the task terminal prompts and enter the code from your browser there. Use synthetic data only. The database lasts until you type stop in the terminal.",
            ),
            boardDevSqlStop: l10n.t("Type stop in the task terminal to remove the database."),
            boardTests: l10n.t(
                "Run checks after stopping the preview. The SQL test requires .NET 10 and Docker or Podman. It uses a disposable SQL Server container.",
            ),
            boardStop: l10n.t("Stop task"),
            boardResults: {
                running: l10n.t("Running"),
                stopped: l10n.t("Stopped"),
                failed: l10n.t("Failed. Review the task terminal."),
                passed: l10n.t("Completed successfully"),
            },
            boardResult: (task: string, status: string) => l10n.t("{0} · {1}", task, status),
            boardRelease: l10n.t("Deployment history"),
            boardReceiptGuide: l10n.t(
                "Save an exported receipt as .azuresql/receipt.json to compare it with the current checkout. A local record cannot verify the deployed app or grant access.",
            ),
            boardMissing: l10n.t("No deployment receipt in this folder."),
            boardInvalid: l10n.t(
                "Unable to read the local receipt. Check the release and file format.",
            ),
            boardSimulation: l10n.t("Simulation only"),
            boardReported: l10n.t("Reported Azure release, unverified"),
            boardRecord: (sha: string, run: string, date: string) =>
                l10n.t("App commit {0} · Deployment run {1} · {2}", sha, run, date),
            boardPreviousRelease: l10n.t(
                "This receipt lists a previous app version. After a restore, the deployment run can use a different commit and the database can retain newer columns. Check the schema before applying SQL changes.",
            ),
            boardComparison: {
                unknown: l10n.t("Local Git status unavailable."),
                same: l10n.t("Local Git status matches this commit."),
                changed: l10n.t("This checkout has other commits or local changes."),
            },
            boardStarterTitle: l10n.t("Original starter files"),
            boardStarterHint: l10n.t(
                "Before installing packages, check the extracted files against the starter included with this extension. This local check runs no project code and grants no trust.",
            ),
            boardCompareStarter: l10n.t("Compare with bundled starter"),
            boardStarterUnavailable: l10n.t(
                "Could not compare this folder. Extract the ZIP to a new empty folder and check for links, extra files or installed packages.",
            ),
            boardStarterMatch: (files: number) =>
                l10n.t("At the last check, all {0} files matched the bundled starter.", files),
            boardStarterDifference: (changed: number, missing: number, extra: number) =>
                l10n.t(
                    "Differences at the last check · {0} changed · {1} missing · {2} added",
                    changed,
                    missing,
                    extra,
                ),
            boardStarterChanges: l10n.t(
                "A different starter version, line endings or edits to the draft can explain differences. Review the files before running tasks.",
            ),
            boardCompareFiles: l10n.t("Compare extracted files"),
            boardReadBrief: l10n.t("Read agent brief"),
            boardBrief: {
                ui: l10n.t(
                    "At the last check, BRIEF.md matched one local request for a user interface change.",
                ),
                "add-field": l10n.t(
                    "At the last check, BRIEF.md matched one local request that allowed a new task field.",
                ),
                unmatched: l10n.t(
                    "Could not match BRIEF.md to one request in this project. Compare the original ZIP with the private repository.",
                ),
            },
            boardBriefGuide: l10n.t(
                "Review the request and changes in GitHub. Local files cannot confirm who acted or whether an agent ran.",
            ),
            boardCompareHint: l10n.t(
                "Use a fresh ZIP extraction before installing packages. This reads the files on disk locally without running project code.",
            ),
            boardFileResult: {
                match: l10n.t(
                    "At the last check, the extracted files matched the digest in this local receipt. Check the receipt against a trusted release record.",
                ),
                different: l10n.t(
                    "The extracted files differed from the digest in this receipt. Check for missing files, local edits or a receipt from another version.",
                ),
                unavailable: l10n.t(
                    "Could not compare this folder. Use an unmodified ZIP extraction with the matching receipt and no extra files, links or dependency folders.",
                ),
            },
            boardRefresh: l10n.t("Refresh project status"),
            // Gallery
            pageTitle: l10n.t("Build a SQL app"),
            preview: l10n.t("Preview"),
            subhead: l10n.t(
                "Pick a template. Copilot builds it on Azure SQL, running on your machine.",
            ),
            ideaPlaceholder: l10n.t("Describe the app you want to build"),
            build: l10n.t("Build"),
            tryLabel: l10n.t("Try:"),
            surpriseMe: l10n.t("Surprise me"),
            closestTemplates: l10n.t("Closest templates:"),
            ideaCounter: (length: number, max: number) =>
                l10n.t({
                    message: "{0} of {1} characters",
                    args: [length, max],
                    comment: ["{0} is the number of characters typed", "{1} is the limit"],
                }),
            ideaTooShort: (min: number) =>
                l10n.t({
                    message: "Type at least {0} characters to build.",
                    args: [min],
                    comment: ["{0} is the minimum number of characters"],
                }),
            tabApps: l10n.t("Apps"),
            tabBlocks: l10n.t("Building blocks"),
            tabPrompts: l10n.t("Prompts"),
            galleryTabs: l10n.t("Template types"),
            categoryAll: l10n.t("All"),
            categories: l10n.t("Categories"),
            categoryMenu: (category: string) =>
                l10n.t({
                    message: "Category: {0}",
                    args: [category],
                    comment: ["{0} is the selected category, such as All or Websites"],
                }),
            searchTemplates: l10n.t("Search templates"),
            searchBlocks: l10n.t("Search building blocks"),
            searchPrompts: l10n.t("Search prompts"),
            filters: l10n.t("Filters"),
            withCount: (label: string, n: number) =>
                l10n.t({
                    message: "{0} ({1})",
                    args: [label, n],
                    comment: ["{0} is a filter name", "{1} is the number of active choices"],
                }),
            stack: l10n.t("Stack"),
            more: l10n.t("More"),
            clear: l10n.t("Clear"),
            done: l10n.t("Done"),
            clearFilters: l10n.t("Clear filters"),
            removeFilter: (label: string) =>
                l10n.t({
                    message: "Remove filter {0}",
                    args: [label],
                    comment: ["{0} is the filter, such as SQL feature: Temporal tables"],
                }),
            sortLabel: (label: string) =>
                l10n.t({
                    message: "Sort: {0}",
                    args: [label],
                    comment: ["{0} is the sort order, such as Recommended"],
                }),
            allTemplates: l10n.t("All templates"),
            templateCount: (n: number) =>
                n === 1
                    ? l10n.t("1 template")
                    : l10n.t({
                          message: "{0} templates",
                          args: [n],
                          comment: ["{0} is the number of templates"],
                      }),
            noResults: l10n.t("No templates match those filters."),
            noPromptResults: l10n.t("No prompts match that search."),
            noBlockResults: l10n.t("No building blocks match that search."),
            describeInstead: l10n.t("Describe your app instead"),
            notWhatYouNeed: l10n.t("Not what you need?"),
            describeYourApp: l10n.t("Describe your app and we will write the prompt."),
            offlineBanner: l10n.t("You are offline. Showing saved templates."),
            fallbackBanner: l10n.t(
                "Could not load the latest templates. Showing the built-in set.",
            ),
            retry: l10n.t("Retry"),
            newerTemplate: l10n.t("That template needs a newer version of the MSSQL extension."),
            update: l10n.t("Update"),
            deepLinkInfo: l10n.t(
                "Opened from the Azure SQL Developer Hub. Nothing has run yet. Review the template, then choose Build with Copilot.",
            ),
            dismiss: l10n.t("Dismiss"),

            // Tiles
            copyPrompt: l10n.t("Copy prompt"),
            copyPromptFor: (title: string) =>
                l10n.t({
                    message: "Copy prompt for {0}",
                    args: [title],
                    comment: ["{0} is a template or prompt title"],
                }),
            buildTemplate: (title: string) =>
                l10n.t({
                    message: "Build {0}",
                    args: [title],
                    comment: ["{0} is a template title"],
                }),
            moreActionsFor: (title: string) =>
                l10n.t({
                    message: "More actions for {0}",
                    args: [title],
                    comment: ["{0} is a template title"],
                }),
            openPromptFor: (title: string) =>
                l10n.t({
                    message: "Open the prompt for {0}",
                    args: [title],
                    comment: ["{0} is a template title"],
                }),
            copyFullPrompt: l10n.t("Copy full prompt"),
            getTheCode: l10n.t("Get the code"),
            comingSoon: l10n.t("Coming soon"),
            openOnHub: l10n.t("Open on the Developer Hub"),
            viewDetails: l10n.t("View details"),
            details: l10n.t("Details"),
            cannotRunLocally: l10n.t("Needs a cloud database on this machine"),
            moreFeatures: (n: number) =>
                l10n.t({
                    message: "+{0}",
                    args: [n],
                    comment: ["{0} is the number of SQL features not shown"],
                }),
            moreFeaturesLabel: (n: number) =>
                n === 1
                    ? l10n.t("1 more SQL feature")
                    : l10n.t({
                          message: "{0} more SQL features",
                          args: [n],
                          comment: ["{0} is a number"],
                      }),
            levelLabel: (level: string) =>
                l10n.t({
                    message: "Level: {0}",
                    args: [level],
                    comment: ["{0} is Basic, Intermediate, or Advanced"],
                }),
            copied: l10n.t("Copied"),
            promptCopied: l10n.t("Prompt copied"),
            sqlCopied: l10n.t("SQL copied"),
            urlCopied: l10n.t("URL copied"),
            copyFailed: l10n.t("Could not copy. Select the text and copy it."),

            // Prompt cards and building blocks
            copy: l10n.t("Copy"),
            run: l10n.t("Run"),
            runPromptFor: (title: string) =>
                l10n.t({
                    message: "Run {0}",
                    args: [title],
                    comment: ["{0} is a prompt title"],
                }),
            inputCount: (n: number) =>
                n === 0
                    ? l10n.t("No inputs")
                    : n === 1
                      ? l10n.t("1 input")
                      : l10n.t({
                            message: "{0} inputs",
                            args: [n],
                            comment: ["{0} is the number of inputs"],
                        }),
            sentToCopilot: l10n.t("Sent to Copilot"),
            markAsDone: l10n.t("Mark as done"),
            promptDone: l10n.t("Done"),
            availableWhenRunning: l10n.t("Available when the app is running."),
            fromDatabase: (database: string) =>
                l10n.t({
                    message: "From your database, {0}.",
                    args: [database],
                    comment: ["{0} is a database name, such as appdb"],
                }),
            fromTemplate: l10n.t("From the template's data model."),
            chooseFile: l10n.t("Choose file"),
            selectTable: l10n.t("Select a table"),
            selectOption: l10n.t("Select an option"),
            promptPreview: l10n.t("Prompt preview"),
            showPrompt: l10n.t("Show prompt"),
            hidePrompt: l10n.t("Hide prompt"),

            // Template detail
            screens: l10n.t("Screens"),
            whatYouGet: l10n.t("What you get"),
            howItUsesSql: l10n.t("How it uses Azure SQL"),
            dataModel: l10n.t("Data model"),
            checkItWorks: l10n.t("Check it works"),
            prompt: l10n.t("Prompt"),
            makeItYours: l10n.t("Make it yours"),
            secureAndShip: l10n.t("Secure and ship"),
            relatedTemplates: l10n.t("Related templates"),
            showSql: l10n.t("Show SQL"),
            hideSql: l10n.t("Hide SQL"),
            copySqlFor: (title: string) =>
                l10n.t({
                    message: "Copy SQL for {0}",
                    args: [title],
                    comment: ["{0} is a SQL feature, such as Temporal tables"],
                }),
            dataModelLabel: (tables: string) =>
                l10n.t({
                    message: "Data model with the tables {0}",
                    args: [tables],
                    comment: ["{0} is a list of table names"],
                }),
            relation: (from: string, to: string) =>
                l10n.t({
                    message: "{0} to {1}",
                    args: [from, to],
                    comment: ["{0} and {1} are related table names"],
                }),
            promptForm: l10n.t("Prompt length"),
            short: l10n.t("Short"),
            full: l10n.t("Full"),
            viewAsMarkdown: l10n.t("View as Markdown"),
            aboutWords: (words: string) =>
                l10n.t({
                    message: "About {0} words",
                    args: [words],
                    comment: ["{0} is a rounded number of words, such as 3,000"],
                }),
            promptHelper: l10n.t(
                "Copy this prompt to build with another agent. Build with Copilot sets up the project and sends Copilot its own prompt.",
            ),
            loadingBrief: l10n.t("Loading the brief"),
            briefUnavailable: l10n.t("The full brief is not available. Showing the short prompt."),
            buildWithCopilot: l10n.t("Build with Copilot"),
            moreActions: l10n.t("More actions"),
            youNeed: l10n.t("You need"),

            // Build panel
            buildTitle: (name: string) =>
                l10n.t({
                    message: "Build: {0}",
                    args: [name],
                    comment: ["{0} is a template title or the idea the user typed"],
                }),
            close: l10n.t("Close"),
            back: l10n.t("Back"),
            startWith: l10n.t("Start with"),
            starterCode: l10n.t("Starter code"),
            generate: l10n.t("Generate"),
            starterComingSoon: l10n.t("Coming soon for this template."),
            starterHelper: (minutes: number) =>
                l10n.t({
                    message: "Verified code. Runs in about {0} minutes.",
                    args: [minutes],
                    comment: ["{0} is a number of minutes"],
                }),
            starterHelperNoTime: l10n.t("Verified code."),
            generateHelper: l10n.t(
                "Copilot builds it from the brief. Pick another stack if you like.",
            ),
            ideaHelper: l10n.t(
                "Copilot proposes the screens and tables first and waits for your OK.",
            ),
            database: l10n.t("Database"),
            existingShort: l10n.t("Existing"),
            connection: l10n.t("Connection"),
            chooseConnection: l10n.t("Choose a connection"),
            noConnections: l10n.t("No saved connections. Add one in the Connections view."),
            businessName: l10n.t("Business name"),
            verified: l10n.t("Verified"),
            notVerified: l10n.t("Not verified"),
            folder: l10n.t("Folder"),
            change: l10n.t("Change"),
            changeFolder: l10n.t("Change folder"),
            folderName: l10n.t("Folder name"),
            folderConflict: l10n.t(
                "That folder already exists and is not empty. Choose another folder or name.",
            ),
            readyCheck: l10n.t("Ready check"),
            checkAgain: l10n.t("Check again"),
            whatHappensNext: l10n.t("What happens next"),
            createAndBuild: l10n.t("Create and build"),
            createAndRun: l10n.t("Create and run"),
            fixItems: (n: number) =>
                n === 1
                    ? l10n.t("Fix 1 item to continue.")
                    : l10n.t({
                          message: "Fix {0} items to continue.",
                          args: [n],
                          comment: ["{0} is a number"],
                      }),
            waitForCheck: l10n.t("Wait for the ready check to finish."),
            copyPromptInstead: l10n.t("Copy prompt instead"),
            showOutput: l10n.t("Show output"),
            buildProgress: l10n.t("Build progress"),
            statusPass: l10n.t("Passed"),
            statusInfo: l10n.t("Information"),
            statusWarning: l10n.t("Warning"),
            statusError: l10n.t("Error"),
            statusChecking: l10n.t("Checking"),
            stepPending: l10n.t("Pending"),
            stepRunning: l10n.t("Running"),
            stepDone: l10n.t("Done"),
            stepFailed: l10n.t("Failed"),
            stepAnnouncement: (label: string, status: string) =>
                l10n.t({
                    message: "{0}: {1}",
                    args: [label, status],
                    comment: ["{0} is a step name", "{1} is its status, such as Done"],
                }),
            elapsed: (time: string) =>
                l10n.t({
                    message: "Elapsed time {0}",
                    args: [time],
                    comment: ["{0} is a duration, such as 04:12"],
                }),
            tookTime: (time: string) =>
                l10n.t({
                    message: "Took {0}",
                    args: [time],
                    comment: ["{0} is a duration, such as 0:12"],
                }),

            // Project page
            openApp: l10n.t("Open app"),
            runAndDebug: l10n.t("Run and debug"),
            stop: l10n.t("Stop"),
            openTerminal: l10n.t("Open folder in terminal"),
            openBrief: l10n.t("Open BRIEF.md"),
            openRecord: l10n.t("Open quickstart.json"),
            removeProject: l10n.t("Remove from SQL apps"),
            provenance: (business: string, title: string, version: string, mode: string) =>
                l10n.t({
                    message: "{0} · from the {1} template, version {2}, {3}",
                    args: [business, title, version, mode],
                    comment: [
                        "{0} is the business name",
                        "{1} is the template title",
                        "{2} is a version number",
                        "{3} is Starter code or Generate",
                    ],
                }),
            provenanceNoBusiness: (title: string, version: string, mode: string) =>
                l10n.t({
                    message: "From the {0} template, version {1}, {2}",
                    args: [title, version, mode],
                    comment: [
                        "{0} is the template title",
                        "{1} is a version number",
                        "{2} is Starter code or Generate",
                    ],
                }),
            provenanceIdea: l10n.t("Built from your idea"),
            databasePill: (status: string) =>
                l10n.t({
                    message: "Database: {0}",
                    args: [status],
                    comment: ["{0} is a status, such as Running"],
                }),
            appPill: (status: string) =>
                l10n.t({
                    message: "App: {0}",
                    args: [status],
                    comment: ["{0} is a status, such as Running"],
                }),
            statusRunning: l10n.t("Running"),
            statusStarting: l10n.t("Starting"),
            statusStopped: l10n.t("Stopped"),
            statusNotBuilt: l10n.t("Not built yet"),
            statusErrorValue: l10n.t("Error"),
            statusUnknown: l10n.t("Checking"),
            startDatabase: l10n.t("Start database"),
            journey: l10n.t("Journey"),
            stageDone: (label: string) =>
                l10n.t({
                    message: "{0}, done",
                    args: [label],
                    comment: ["{0} is a journey stage, such as Set up"],
                }),
            stageCurrent: (label: string) =>
                l10n.t({
                    message: "{0}, current stage",
                    args: [label],
                    comment: ["{0} is a journey stage, such as Make it yours"],
                }),
            settingUp: l10n.t("Setting up"),
            trustBanner: l10n.t(
                "Trust this folder to continue. The extension runs only the commands listed above.",
            ),
            buildingTitle: l10n.t("Copilot is building your app"),
            buildingUsual: (minutes: number) =>
                l10n.t({
                    message: "Usually about {0} minutes. You can keep working.",
                    args: [minutes],
                    comment: ["{0} is a number of minutes"],
                }),
            buildingNoEstimate: l10n.t("You can keep working."),
            buildingSteps: [
                l10n.t("Read the brief"),
                l10n.t("Create the schema"),
                l10n.t("Build the screens"),
                l10n.t("Load sample data"),
                l10n.t("Run the checks"),
            ],
            showChat: l10n.t("Show chat"),
            firstRun: (title: string) =>
                l10n.t({
                    message: "{0} is running.",
                    args: [title],
                    comment: ["{0} is the app's title"],
                }),
            nextLabel: l10n.t("Next:"),
            builtFromBrief: l10n.t("Copilot built this app from BRIEF.md in the project folder."),
            buildNotStarted: l10n.t("The build has not started yet."),
            addCapabilities: l10n.t("Add capabilities"),
            checksSummary: (passed: number, total: number) =>
                l10n.t({
                    message: "{0} of {1} passed",
                    args: [passed, total],
                    comment: ["{0} is the number of checks that passed", "{1} is the total"],
                }),
            runChecks: l10n.t("Run checks"),
            runChecksToSee: l10n.t("Run checks to see results"),
            lastRun: (time: string) =>
                l10n.t({
                    message: "Last run {0}",
                    args: [time],
                    comment: ["{0} is a time, such as 3:42 PM"],
                }),
            fixWithCopilot: l10n.t("Fix with Copilot"),
            markPassed: (text: string) =>
                l10n.t({
                    message: "Mark as passed: {0}",
                    args: [text],
                    comment: ["{0} is a check, such as Create a deal and drag it across stages."],
                }),
            checksPassedExit: l10n.t("Checks passed."),
            checksFailedExit: (code: number) =>
                l10n.t({
                    message: "Checks failed with exit code {0}.",
                    args: [code],
                    comment: ["{0} is a process exit code"],
                }),
            checkFailed: l10n.t("Failed"),
            checkNotRun: l10n.t("Not run"),
            tools: l10n.t("Tools"),
            schemaDesigner: l10n.t("Schema Designer"),
            performanceDashboard: l10n.t("Query Performance Dashboard"),
            dataApiBuilder: l10n.t("Data API builder"),
            openInConnections: l10n.t("Open in Connections"),

            // Ship
            shipIntro: l10n.t(
                "Put the database and the app on Azure. Nothing is created without your OK.",
            ),
            shipDbTitle: l10n.t("Move the database to Azure"),
            shipDbText: l10n.t(
                "Creates a free Azure SQL database and copies your schema. You choose whether to copy data.",
            ),
            shipAppTitle: l10n.t("Deploy the app"),
            shipAppText: l10n.t(
                "Copilot deploys to Azure Container Apps. It lists every resource and waits for your OK.",
            ),
            shipPasswordlessTitle: l10n.t("Switch to passwordless"),
            shipPasswordlessText: l10n.t(
                "The app signs in to the database with a managed identity.",
            ),
            startWizard: l10n.t("Start wizard"),
            moveDbFirst: l10n.t("Move the database first."),
            deployAppFirst: l10n.t("Deploy the app first."),
            shipLive: l10n.t("Your app is live."),
            copyUrl: l10n.t("Copy URL"),
            afterYouShip: l10n.t("After you ship"),
            showAllBlocks: l10n.t("Show all building blocks"),
            showFewerBlocks: l10n.t("Show fewer"),
        };
    }
}

export let locConstants = LocConstants.getInstance();
