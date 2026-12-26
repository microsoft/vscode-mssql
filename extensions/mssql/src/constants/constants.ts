/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// Collection of Non-localizable Constants
export const languageId = "sql";
export const extensionId = "ms-mssql.mssql";
export const extensionName = "mssql";
export const extensionConfigSectionName = "mssql";
export const telemetryConfigSectionName = "telemetry";
export const configProfilerEventBufferSize = "profiler.eventBufferSize";
export const mssqlProviderName = "MSSQL";
export const noneProviderName = "None";
export const objectExplorerId = "objectExplorer";
export const objectExplorerFilterEncryptionKeySecretStorageKey =
    "mssql.objectExplorerFilterEncryptionKey";
export const objectExplorerFilterGlobalStorageFileName = "objectExplorerFilters.enc";
export const queryHistory = "queryHistory";
export const backgroundTasks = "backgroundTasks";
export const queryHistoryEncryptionKeySecretStorageKey = "mssql.queryHistoryTreeEncryptionKey";
export const queryHistoryGlobalStorageFileName = "queryHistoryTree.enc";
export const connectionApplicationName = "vscode-mssql";
export const outputChannelName = "MSSQL";
export const connectionConfigFilename = "settings.json";
export const connectionsArrayName = "connections";
export const connectionGroupsArrayName = "connectionGroups";
export const disconnectedServerNodeType = "disconnectedServer";
export const disconnected = "disconnected";
export const serverLabel = "Server";
export const disconnectedDockerContainer = "disconnectedDockerContainer";
export const disconnectedDockerContainerDatabase = "disconnectedDockerContainerDatabase";
export const dockerContainer = "DockerContainer";
export const dockerContainerDatabase = "DockerContainerDatabase";
export const databasesSubNodeType = "Databases";
export const folderLabel = "Folder";
export const database_green = "Database_green";
export const database_red = "Database_red";
export const cmdRunQuery = "mssql.runQuery";
export const cmdRunQueryWithUriOwnership = "mssql.runQueryWithUriOwnership";
export const cmdRunCurrentStatement = "mssql.runCurrentStatement";
export const cmdOpenShortcutsConfiguration = "mssql.shortcutsConfiguration.open";
export const cmdCancelQuery = "mssql.cancelQuery";
export const cmdRevealQueryResult = "mssql.revealQueryResult";
export const cmdToggleQueryResultPanel = "mssql.toggleQueryResultPanel";
export const cmdEnableFollowActiveEditor = "mssql.queryResults.enableFollowActiveEditor";
export const cmdDisableFollowActiveEditor = "mssql.queryResults.disableFollowActiveEditor";
export const cmdEnableMultiResults = "mssql.queryResults.enableMultiResults";
export const cmdDisableMultiResults = "mssql.queryResults.disableMultiResults";
export const cmdCopyAll = "mssql.copyAll";
export const cmdConnect = "mssql.connect";
export const cmdConnectWithUriOwnership = "mssql.connectWithUriOwnership";
export const cmdDisconnect = "mssql.disconnect";
export const cmdCancelConnect = "mssql.cancelConnect";
export const cmdChangeConnection = "mssql.changeConnection";
export const cmdChangeDatabase = "mssql.changeDatabase";
export const cmdChooseDatabase = "mssql.chooseDatabase";
export const cmdChooseLanguageFlavor = "mssql.chooseLanguageFlavor";
export const cmdShowReleaseNotes = "mssql.showReleaseNotes";
export const cmdShowGettingStarted = "mssql.showGettingStarted";
export const cmdRefreshQueryHistory = "mssql.refreshQueryHistory";
export const cmdClearAllQueryHistory = "mssql.clearAllQueryHistory";
export const cmdClearFinishedBackgroundTasks = "mssql.clearFinishedBackgroundTasks";
export const cmdDeleteQueryHistory = "mssql.deleteQueryHistory";
export const cmdOpenQueryHistory = "mssql.openQueryHistory";
export const cmdOpenBackgroundTask = "mssql.openBackgroundTask";
export const cmdViewBackgroundTaskLogs = "mssql.viewBackgroundTaskLogs";
export const cmdRunQueryHistory = "mssql.runQueryHistory";
export const cmdStartQueryHistory = "mssql.startQueryHistoryCapture";
export const cmdPauseQueryHistory = "mssql.pauseQueryHistoryCapture";
export const cmdCommandPaletteQueryHistory = "mssql.commandPaletteQueryHistory";
export const cmdCancelBackgroundTask = "mssql.cancelBackgroundTask";
export const cmdBackgroundTaskAction = "mssql.backgroundTaskAction";
export const backgroundTaskLogUriScheme = "mssql-background-task-log";
export const cmdNewQuery = "mssql.newQuery";
export const cmdSchemaCompare = "mssql.schemaCompare";
export const cmdTableExplorer = "mssql.tableExplorer";
export const cmdSearchDatabase = "mssql.searchDatabase";
export const cmdOpenPerformanceDashboard = "mssql.performance.openDashboard";
export const cmdTableNodeAction = "mssql.tableNodeAction";
export const cmdSchemaCompareOpenFromCommandPalette = "mssql.schemaCompareOpenFromCommandPalette";
export const triggerSchemaCompareAutomatic = "automatic";
export const triggerSchemaCompareManual = "manual";
export const cmdDacpacDialog = "mssql.dacpacDialog.launch";
export const cmdDeployDacpac = "mssql.dacpacDialog.deploy";
export const cmdExtractDacpac = "mssql.dacpacDialog.extract";
export const cmdImportBacpac = "mssql.dacpacDialog.import";
export const cmdExportBacpac = "mssql.dacpacDialog.export";
export const cmdPublishDatabaseProject = "mssql.publishDatabaseProject";
export const cmdConfigureCodeAnalysisSettings = "mssql.configureCodeAnalysisSettings";
export const cmdManageConnectionProfiles = "mssql.manageProfiles";
export const cmdClearPooledConnections = "mssql.clearPooledConnections";
export const cmdRebuildIntelliSenseCache = "mssql.rebuildIntelliSenseCache";
export const cmdAddObjectExplorer = "mssql.addObjectExplorer";
export const cmdConnectionGroupCreate = "mssql.connectionGroups.create";
export const cmdConnectionGroupCreateWithParent = "mssql.connectionGroups.createWithParent";
export const cmdConnectionGroupEdit = "mssql.connectionGroups.edit";
export const cmdConnectionGroupDelete = "mssql.connectionGroups.delete";
export const cmdObjectExplorerNewQuery = "mssql.objectExplorerNewQuery";
export const cmdCreateDatabase = "mssql.createDatabase";
export const cmdDropDatabase = "mssql.dropDatabase";
export const cmdRenameDatabase = "mssql.renameDatabase";
export const cmdChatWithDatabaseInAgentMode = "mssql.objectExplorerChatWithDatabaseInAgentMode";
export const cmdRemoveObjectExplorerNode = "mssql.removeObjectExplorerNode";
export const cmdRefreshObjectExplorerNode = "mssql.refreshObjectExplorerNode";
export const cmdDisconnectObjectExplorerNode = "mssql.disconnectObjectExplorerNode";
export const cmdObjectExplorerNodeSignIn = "mssql.objectExplorerNodeSignIn";
export const cmdConnectObjectExplorerNode = "mssql.connectObjectExplorerNode";
export const cmdConnectObjectExplorerProfile = "mssql.connectObjectExplorerProfile";
export const cmdOpenObjectExplorerCommand = "workbench.view.extension.objectExplorer";
export const cmdObjectExplorerGroupBySchemaFlagName = "mssql.objectExplorer.groupBySchema";
export const cmdObjectExplorerEnableGroupBySchemaCommand =
    "mssql.objectExplorer.enableGroupBySchema";
export const cmdObjectExplorerDisableGroupBySchemaCommand =
    "mssql.objectExplorer.disableGroupBySchema";
export const cmdEnableExperimentalFeatures = "mssql.enableExperimentalFeatures";
export const cmdScriptSelect = "mssql.scriptSelect";
export const cmdScriptCreate = "mssql.scriptCreate";
export const cmdScriptDelete = "mssql.scriptDelete";
export const cmdScriptExecute = "mssql.scriptExecute";
export const cmdScriptAlter = "mssql.scriptAlter";
export const cmdScriptInsert = "mssql.scriptInsert";
export const cmdScriptUpdate = "mssql.scriptUpdate";
export const cmdScriptDeleteRows = "mssql.scriptDeleteRows";
export const cmdScriptDropAndCreate = "mssql.scriptDropAndCreate";
export const cmdScriptCreateOrAlter = "mssql.scriptCreateOrAlter";
export const cmdScriptData = "mssql.scriptData";
export const cmdScriptAsSelect = "mssql.scriptAsSelect";
export const cmdScriptMerge = "mssql.scriptMerge";
export const cmdScriptCrudProcedures = "mssql.scriptCrudProcedures";
export const cmdScriptRefresh = "mssql.scriptRefresh";
export const cmdScriptToClipboard = "mssql.scriptToClipboard";
export const cmdScriptToFile = "mssql.scriptToFile";
export const cmdToggleSqlCmd = "mssql.toggleSqlCmd";
export const cmdCopyObjectName = "mssql.copyObjectName";
export const cmdCopyConnectionString = "mssql.copyConnectionString";
export const cmdFilterNode = "mssql.filterNode";
export const cmdFilterNodeWithExistingFilters = "mssql.filterNodeWithExistingFilters";
export const cmdClearFilters = "mssql.clearFilters";
export const cmdOpenExtension = "extension.open";
export const cmdLoadCompletionExtension = "mssql.loadCompletionExtension";
export const cmdAzureSignIn = "azure-account.login";
export const cmdAzureSignInWithDeviceCode = "azure-account.loginWithDeviceCode";
export const cmdAzureSignInToCloud = "azure-account.loginToCloud";
export const cmdAadRemoveAccount = "mssql.removeAadAccount";
export const cmdAadAddAccount = "mssql.addAadAccount";
export const cmdClearAzureTokenCache = "mssql.clearAzureAccountTokenCache";
export const vscodeWorkbenchChatOpenAgent = "workbench.action.chat.openagent";
export const vscodeWorkbenchChatOpenAgentLegacy = "workbench.action.chat.openAgent";
export const cmdShowEstimatedPlan = "mssql.showEstimatedPlan";
export const cmdEnableActualPlan = "mssql.enableActualPlan";
export const cmdDisableActualPlan = "mssql.disableActualPlan";
export const cmdToggleActualPlan = "mssql.toggleActualPlan";
export const cmdCompareExecutionPlans = "mssql.compareExecutionPlans";
export const cmdEnableLiveQueryStatistics = "mssql.enableLiveQueryStatistics";
export const cmdDisableLiveQueryStatistics = "mssql.disableLiveQueryStatistics";
export const cmdNewTable = "mssql.newTable";
export const cmdEditTable = "mssql.editTable";
export const cmdEditConnection = "mssql.editConnection";
export const cmdLaunchUserFeedback = "mssql.userFeedback";
export const cmdDesignSchema = "mssql.schemaDesigner";
export const cmdDesignSchemaForTable = "mssql.schemaDesignerForTable";
export const cmdBuildDataApi = "mssql.buildDataApi";
export const cmdDeployNewDatabase = "mssql.deployNewDatabase";
export const cmdDeployDatabaseToAzure = "mssql.deployDatabaseToAzure";
export const cmdStopContainer = "mssql.stopContainer";
export const cmdDeleteContainer = "mssql.deleteContainer";
export const cmdStartContainer = "mssql.startContainer";
export const cmdCancelContainerOperation = "mssql.cancelContainerOperation";
export const cmdHandleSummaryOperation = "mssql.handleSummaryOperation";
export const cmdMoveToSchema = "mssql.moveToSchema";
export const cmdOpenChangelog = "mssql.openChangelog";
export const cmdOpenOverview = "mssql.openOverview";
/**
 * Menu items take their label from the command, so this exists only to read as "Open" next to the
 * node rather than the full title.
 */
export const cmdOpenOverviewFromNode = "mssql.objectExplorer.openOverview";
export const cmdHideOverviewInObjectExplorer = "mssql.hideOverviewInObjectExplorer";
export const cmdShowOverviewInObjectExplorer = "mssql.showOverviewInObjectExplorer";
export const overviewVisibleContextKey = "mssql.overviewVisible";
export const cmdOpenAzureDataStudioMigration = "mssql.openAzureDataStudioMigration";
export const cmdOpenInMssqlExtensionFromAzureResources =
    "mssql.openInMssqlExtensionFromAzureResources";
export const cmdOpenInFabricDatabaseHub = "mssql.openInFabricDatabaseHub";
export const cmdOpenGithubChat = "workbench.action.chat.open";
export const cmdBackupDatabase = "mssql.backupDatabase";
export const cmdRestoreDatabase = "mssql.restoreDatabase";
export const cmdLaunchProfiler = "mssql.profiler.launchFromObjectExplorer";
export const cmdFlatFileImport = "mssql.flatFileImport";
export const cmdNotebooksCreate = "mssql.notebooks.createNotebook";
export const cmdNotebooksChangeDatabase = "mssql.notebooks.changeDatabase";
export const cmdNotebooksChangeConnection = "mssql.notebooks.changeConnection";
export const cmdNotebooksCopyCellMessages = "mssql.notebooks.copyCellMessages";

export const piiLogging = "piiLogging";
export const mssqlPiiLogging = "mssql.piiLogging";
export const enableConnectionPooling = "mssql.enableConnectionPooling";
export const sqlDbSuffix = ".database.windows.net";
export const defaultConnectionTimeout = 15;
export const azureSqlDbConnectionTimeout = 30;
export const defaultCommandTimeout = 30;
export const stsImmediateActivityTimeout = 5000; // 5 seconds
// Upper bound for a query cancel round-trip to SQL Tools Service before the editor is reset.
export const queryCancelRequestTimeoutMs = 15000; // 15 seconds
// Grace period for a completion notification to arrive after the service reported that it has
// no running query for an editor we still consider executing.
export const queryCancelOrphanGraceMs = 2000; // 2 seconds
export const azureDatabase = "Azure";
export const azureMfa = "AzureMFA";
export const azureServicePrincipal = "ActiveDirectoryServicePrincipal";
export const defaultPortNumber = 1433;
export const integratedauth = "Integrated";
export const sqlAuthentication = "SqlLogin";
export const defaultDatabase = "master";
export const systemDatabases = ["master", "tempdb", "model", "msdb"];
export const defaultSchema = "dbo";
export const errorPasswordExpired = 18487;
export const errorPasswordNeedsReset = 18488;
export const errorLoginFailed = 18456;
export const errorFirewallRule = 40615;
export const errorSSLCertificateValidationFailed = -2146893019;
export const errorKerberosSubString = "Kerberos";

/**
 * SqlClient connection timeout error number
 */
export const errorConnectionTimeout = -2;

export const oeExpandTimeoutErrorCode = "EXPAND_TIMEOUT";
export const oeCreateSessionTimeoutErrorCode = "CREATE_SESSION_TIMEOUT";

/**
 * SQL Tools Service error codes for operation timeouts
 */
export const serverlessWakeTimeoutErrorCodes = [
    oeExpandTimeoutErrorCode,
    oeCreateSessionTimeoutErrorCode,
];

export const outputContentTypeRoot = "root";
export const outputContentTypeMessages = "messages";
export const outputContentTypeResultsetMeta = "resultsetsMeta";
export const outputContentTypeColumns = "columns";
export const outputContentTypeRows = "rows";
export const outputContentTypeConfig = "config";
export const outputContentTypeSaveResults = "saveResults";
export const outputContentTypeOpenLink = "openLink";
export const outputContentTypeCopy = "copyResults";
export const outputContentTypeEditorSelection = "setEditorSelection";
export const outputContentTypeShowError = "showError";
export const outputContentTypeShowWarning = "showWarning";
export const outputServiceLocalhost = "http://localhost:";
export const localhost = "localhost";
export const defaultSqlServerContainerName = "sql_server_container";
export const containerConnectionMaxAttempts = 3;
export const containerConnectionRetryDelayMs = 3000;
export const msgContentProviderSqlOutputHtml = "dist/html/sqlOutput.ejs";
export const contentProviderMinFile = "dist/js/app.min.js";
export const timeToWaitForLanguageModeChange = 10000.0;

export class Links {
    public static readonly authKerberosHelp = "https://aka.ms/vscode-mssql-kerberos";
    public static readonly authEntraDefault = "https://aka.ms/vscode-mssql-auth-entra-default";
    public static readonly authEntraMfa = "https://aka.ms/vscode-mssql-auth-entra-mfa";
    public static readonly authActiveDirectoryServicePrincipal =
        "https://learn.microsoft.com/en-us/sql/connect/ado-net/sql/azure-active-directory-authentication?view=sql-server-ver17#using-service-principal-authentication";
}

export const gettingStartedGuideLink = "https://aka.ms/mssql-getting-started";
export const changelogLink = "https://aka.ms/vscode-mssql-changes";
export const feedbackUrl = "https://aka.ms/vscode-mssql-bug";
export const connectionSharingMigrationGuideUrl = "https://aka.ms/mssql-connection-sharing";
export const encryptionBlogLink = "https://aka.ms/vscodemssql-connection";
export const createDatabaseHelpLink =
    "https://learn.microsoft.com/sql/t-sql/statements/create-database-transact-sql";
export const dropDatabaseHelpLink =
    "https://learn.microsoft.com/sql/t-sql/statements/drop-database-transact-sql";
export const renameDatabaseHelpLink =
    "https://learn.microsoft.com/sql/t-sql/statements/alter-database-transact-sql";
export const backupDatabaseHelpLink =
    "https://learn.microsoft.com/sql/t-sql/statements/backup-transact-sql";
export const restoreDatabaseHelpLink =
    "https://learn.microsoft.com/sql/t-sql/statements/restore-statements-transact-sql";
export const sqlToolsServiceCrashLink =
    "https://github.com/Microsoft/vscode-mssql/wiki/SqlToolsService-Known-Issues";
export const dotnetRuntimeExtensionId = "ms-dotnettools.vscode-dotnet-runtime";
export const dotnetAcquireCommand = "dotnet.acquire";
export const offlineVsixUrl = "https://github.com/microsoft/vscode-mssql/releases/latest";
export const databaseString = "Database";
export const localizedTexts = "localizedTexts";
export const ipAddressRegex =
    /\b(?:(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.){3}(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\b/;
export const xml = "xml";
export const json = "json";
export const queryPlan = "Query Plan";
export const queryPlanXmlStart = "<ShowPlanXML";
export const https = "https://";

/**
 * Azure Firewall rule name convention is specified here:
 * https://azure.github.io/PSRule.Rules.Azure/en/rules/Azure.Firewall.Name/
 * When naming Azure resources, resource names must meet service requirements. The requirements for Firewall names are:
 * - Between 1 and 80 characters long.
 * - Alphanumerics, underscores, periods, and hyphens.
 * - Start with alphanumeric.
 * - End alphanumeric or underscore.
 * - Firewall names must be unique within a resource group (we can't do string validation for this, so this is ignored)
 */
export const ruleNameRegex = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,78}[a-zA-Z0-9_]?$/;
export const configAzureAccount = "azureAccount";
export const azureAccountProviderCredentials = "azureAccountProviderCredentials";
export const msalCacheFileName = "accessTokenCache";
export const copilotConnectToolName = "mssql_connect";
export const copilotDisconnectToolName = "mssql_disconnect";
export const copilotListServersToolName = "mssql_list_servers";
export const copilotListDatabasesToolName = "mssql_list_databases";
export const copilotListTablesToolName = "mssql_list_tables";
export const copilotListSchemasToolName = "mssql_list_schemas";
export const copilotListViewsToolName = "mssql_list_views";
export const copilotListFunctionsToolName = "mssql_list_functions";
export const copilotRunQueryToolName = "mssql_run_query";
export const copilotChangeDatabaseToolName = "mssql_change_database";
export const copilotGetConnectionDetailsToolName = "mssql_get_connection_details";
export const copilotSchemaDesignerToolName = "mssql_schema_designer";
export const copilotDabToolName = "mssql_dab";
export const copilotQueryStoreStatusToolName = "mssql_query_store_status";
export const copilotQueryStoreTopQueriesToolName = "mssql_query_store_top_queries";
export const copilotQueryStoreQueryDetailsToolName = "mssql_query_store_query_details";
export const copilotQueryStoreQueryHistoryToolName = "mssql_query_store_query_history";
export const copilotQueryStorePlanForcingToolName = "mssql_query_store_plan_forcing";
export const copilotQueryStoreVerifyForcedPlanToolName = "mssql_query_store_verify_forced_plan";
export const copilotQueryStoreWaitStatsToolName = "mssql_query_store_wait_stats";
export const copilotQueryStorePlanSummaryToolName = "mssql_query_store_plan_summary";
export const copilotQueryStoreAnalyzeQueryToolName = "mssql_query_store_analyze_query";
export const copilotOpenPerformanceDashboardToolName = "mssql_open_performance_dashboard";

// Configuration Constants
export const copyIncludeHeaders = "mssql.copyIncludeHeaders";
export const configLogDebugInfo = "logDebugInfo";
export const configMyConnections = "connections";
export const configSaveAsCsv = "saveAsCsv";
export const configSaveAsJson = "saveAsJson";
export const configSaveAsExcel = "saveAsExcel";
export const configResultsOpenAfterSave = "results.openAfterSave";
export const configRecentConnections = "recentConnections";
export const configMaxRecentConnections = "maxRecentConnections";
export const configCopyRemoveNewLine = "copyRemoveNewLine";
export const configSplitPaneSelection = "splitPaneSelection";
export const configShowBatchTime = "showBatchTime";
export const configResultsShowBatchMessages = "results.showBatchMessages";
export const configMessagesCopyIncludeTimestamps = "messages.copyIncludeTimestamps";
export const configPreventAutoExecuteScript = "mssql.query.preventAutoExecuteScript";
export enum extConfigResultKeys {
    Shortcuts = "shortcuts",
    MessagesDefaultOpen = "messagesDefaultOpen",
    ResultsFontSize = "resultsFontSize",
    ResultsFontFamily = "resultsFontFamily",
}
export const sqlToolsServiceInstallDirConfigKey = "installDir";
export const sqlToolsServiceExecutableFilesConfigKey = "executableFiles";
export const sqlToolsServiceVersionConfigKey = "version";
export const sqlToolsServiceDownloadUrlConfigKey = "downloadUrl";
export const extConfigResultFontFamily = "resultsFontFamily";
export const configPersistQueryResultTabs = "persistQueryResultTabs";
export const configQueryHistoryLimit = "queryHistoryLimit";
export const configEnableQueryHistoryCapture = "enableQueryHistoryCapture";
export const configEnableQueryHistoryFeature = "enableQueryHistoryFeature";
export const configDefaultSqlCmdMode = "query.defaultSqlCmdMode";
export const configQueryCompletionSoundEnabled = "query.playCompletionSound";
export const configQueryCompletionSoundFile = "query.completionSoundFile";
export const configQueryErrorSoundFile = "query.errorSoundFile";
export const configEnableExperimentalFeatures = "mssql.enableExperimentalFeatures";
export const configUseMsalEntraMfaAuth = "mssql.useMsalEntraMfaAuth";
export const configOpenQueryResultsInTabByDefault = "mssql.openQueryResultsInTabByDefault";
export const configOpenQueryResultsInTabByDefaultDoNotShowPrompt =
    "mssql.openQueryResultsInTabByDefaultDoNotShowPrompt";
export const configAutoColumnSizingMode = "resultsGrid.autoSizeColumnsMode";
export const configInMemoryDataProcessingThreshold =
    "mssql.resultsGrid.inMemoryDataProcessingThreshold";
export const configResultsGridAlternatingRowColors = "resultsGrid.alternatingRowColors";
export const configResultsGridFreezeFirstColumnByDefault = "resultsGrid.freezeFirstColumnByDefault";
export const configResultsGridShowGridLines = "resultsGrid.showGridLines";
export const configResultsGridRowPadding = "resultsGrid.rowPadding";
export const configResultsGridRightAlignNumbers = "resultsGrid.rightAlignNumbers";
export const configAutoDisableNonTSqlLanguageService = "mssql.autoDisableNonTSqlLanguageService";
export const configSelectedAzureSubscriptions = "mssql.selectedAzureSubscriptions";
export const configSelectedFabricWorkspaces = "mssql.selectedFabricWorkspaces";
export const configShowActiveConnectionAsCodeLensSuggestion =
    "mssql.query.showActiveConnectionAsCodeLensSuggestion";
export const configQueryCodeLensShowActiveConnection = "mssql.queryCodeLens.showActiveConnection";
export const configQueryCodeLensShowSqlCmdMode = "mssql.queryCodeLens.showSqlCmdMode";
export const configStatusBarConnectionInfoMaxLength = "statusBar.connectionInfoMaxLength";
export const configStatusBarEnableConnectionColor = "mssql.statusBar.enableConnectionColor";
export const configStatusBarShowQueryExecutionStatus = "statusBar.showQueryExecutionStatus";
export const configStatusBarShowServerProcessId = "statusBar.showServerProcessId";
export const configSchemaDesignerEnableExpandCollapseButtons =
    "mssql.schemaDesigner.enableExpandCollapseButtons";
export const configSavePasswordsUntilRestart =
    "mssql.connectionManagement.rememberPasswordsUntilRestart";
export const configAutoRevealResultsPanel = "mssql.autoRevealResultsPanel";
export const configQueryResultsFollowActiveEditor = "mssql.queryResults.followActiveEditor";
/** Context key that is true while the results view shows the multi-results layout. */
export const multiResultsActiveContextKey = "mssql.multiResults.active";
export const configCustomEnvironment = "mssql.customEnvironment";
export const configShortcuts = "mssql.shortcuts";
export const configQuickQueries = "mssql.quickQueries";
export const configShowChangelogOnUpdate = "mssql.showChangelogOnUpdate";
/** @deprecated Use configNewEditorConnectionBehavior instead. */
export const configTransferActiveEditorConnections = "mssql.transferActiveEditorConnections";
export const configNewEditorConnectionBehavior = "mssql.newEditorConnectionBehavior";
export const configDefaultConnectionId = "mssql.defaultConnectionId";
/** @deprecated Use configObjectExplorerDefaultGroupExpansion instead. */
export const configObjectExplorerCollapseConnectionGroupsOnStartup =
    "mssql.objectExplorer.collapseConnectionGroupsOnStartup";
export const configObjectExplorerDefaultGroupExpansion =
    "mssql.objectExplorer.defaultGroupExpansion";

/**
 * Controls whether Object Explorer connection groups are expanded or collapsed when they are loaded.
 */
export enum DefaultGroupExpansion {
    /** Always expand connection groups. */
    Expanded = "expanded",
    /** Always collapse connection groups. */
    Collapsed = "collapsed",
    /** Restore each group's last expanded/collapsed state; groups without saved state are expanded. */
    Preserved = "preserved",
}

/**
 * Controls how new SQL editor windows and opened SQL files are automatically connected.
 */
export enum NewEditorConnectionBehavior {
    /** Do not auto-connect; the user must connect manually. */
    None = "none",
    /** Carry the last active editor's connection to the new document (legacy default). */
    TransferActive = "transferActive",
    /** Connect using the profile identified by mssql.defaultConnectionId. */
    DefaultConnection = "defaultConnection",
}

/**
 * Values for the mssql.query.defaultSqlCmdMode setting, which controls the initial
 * SQLCMD mode of newly opened SQL editors.
 */
export enum DefaultSqlCmdMode {
    /** Editors open with SQLCMD mode disabled. */
    Disabled = "disabled",
    /** Editors open with SQLCMD mode enabled. */
    Enabled = "enabled",
    /**
     * Editors open with SQLCMD mode auto-detected: each execution uses SQLCMD mode only if the
     * executed text contains SQLCMD syntax.
     */
    Auto = "auto",
}

/**
 * SQLCMD mode of a SQL editor. The Toggle SQLCMD Mode command cycles Off → On → Auto → Off.
 */
export enum SqlCmdMode {
    /** Executions never use SQLCMD mode. */
    Off = "off",
    /** Executions always use SQLCMD mode. */
    On = "on",
    /** Each execution uses SQLCMD mode only if the executed text contains SQLCMD syntax. */
    Auto = "auto",
}

// Built into VS Code
export const sovereignCloudSectionName = "microsoft-sovereign-cloud";
export const environmentSettingName = "environment";
export const customEnvironmentSettingName = "customEnvironment";
export const configSovereignCloudEnvironment = `${sovereignCloudSectionName}.${environmentSettingName}`;
export const configSovereignCloudCustomEnvironment = `${sovereignCloudSectionName}.${customEnvironmentSettingName}`;

// ToolsService Constants
export const serviceInstallingTo = "Installing SQL tools service to";
export const serviceInstalling = "Installing";
export const serviceDownloading = "Downloading";
export const serviceInstalled = "Sql Tools Service installed";

export const sqlToolsServiceName = "SQLToolsService";
export const resourceServiceName = "AzureResourceProvider";
export const resourceProviderId = "azurePublicCloud";
export const sqlToolsServiceConfigKey = "service";
export const v1SqlToolsServiceConfigKey = "v1Service";
export const scriptSelectText = "SELECT TOP (1000) * FROM ";
export const tenantDisplayName = "Microsoft";
export const windowsResourceClientPath = "SqlToolsResourceProviderService.exe";
export const unixResourceClientPath = "SqlToolsResourceProviderService";
export const microsoftPrivacyStatementUrl = "https://go.microsoft.com/fwlink/?LinkId=521839";
export const sqlPlanLanguageId = "sqlplan";
export const showPlanXmlColumnName = "Microsoft SQL Server 2005 XML Showplan";
export enum Platform {
    Windows = "win32",
    Mac = "darwin",
    Linux = "linux",
}
export const sa = "SA";
export const x64 = "x64";
export const simple = "Simple";
export const allFileTypes = ["*.*"];

// Backup+Restore Constants
export const defaultBackupFileTypes = [".bak", ".log", ".trn"];
export const disk = "Disk";
export const url = "URL";

// Flat File Import Constants
export const flatFileImportFileTypes = ["csv", "txt"];

// Deployment Constants
export const windowsDockerDesktopExecutable = "Docker Desktop.exe";
export const docker = "docker";
export const dockerDeploymentLoggerChannelName = "Docker Deployment";

/**
 * Error substrings from Docker daemon stderr that indicate a socket permission
 * problem (not a stopped daemon). These are system-level strings from Linux/Docker
 * and are not locale-dependent.
 */
export const dockerPermissionErrorPatterns = ["permission denied", "eacces"];

// SQL Database Projects Constants
export const DSP_PREFIX = "Microsoft.Data.Tools.Schema.Sql.Sql";
export const DSP_SUFFIX = "DatabaseSchemaProvider";
export const sqlServerDockerRegistry = "mcr.microsoft.com";
export const sqlServerDockerRepository = "mssql/server";
export const sqlServerEulaLink = "https://aka.ms/mssql-container-license";
export const licenseAgreementUrl =
    "https://github.com/microsoft/containerregistry/blob/main/legal/Container-Images-Legal-Notice.md";
export const dockerImageDefaultTag = "latest";
export const AzureSqlDbFullDockerImageName = "Azure SQL Database (Edge emulation)";
export const SqlServerDockerImageName = "SQL Server";
export const MAX_PORT_NUMBER = 65535;
export const SqlServerName = "SQL server";
export const AzureSqlServerName = "Azure SQL server";
export const DefaultSqlPortNumber = "1433";
export const DefaultAdminUsername = "sa";
export const DBProjectConfigurationKey = "sqlDatabaseProjects";
export const sharedConnectionsAuthenticationProviderId = "mssql-shared-connections";
export const sharedConnectionsCommandPrefix = "mssql.sharedConnections.";
export const enableSqlProjPreviewFeaturesKey = "enablePreviewFeatures";
export const AzureSqlV12 = "AzureV12";
export const PublishProfileExtension = "publish.xml";
export const DacpacExtension = ".dacpac";
export const SqlPackagePublishAction = "Publish";
export const TargetServerName = "TargetServerName";
export const dotnet = "dotnet";
export const build = "build";
export const sqlProjBuildTaskType = "sqlproj-build";
export const msBuildProblemMatcher = "$msCompile";
export const buildDirectory = "BuildDirectory";
export const user = "User";
export const activeDirectory = "ActiveDirectory";
// Regex pattern to match and replace database names in connection strings. Matches: (Initial Catalog|Database)
export const catalogPairPattern =
    /(^|;)\s*(Initial\s+Catalog|Database)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^;]*?))\s*(?=;|$)/gi;

// DacFx operation IDs (as reported by SQL Tools Service via taskOperation field)
export const operationIdExportBacpac = "ExportOperation";
export const operationIdExtractDacpac = "ExtractOperation";
export const operationIdImportBacpac = "ImportOperation";
export const operationIdDeployDacpac = "DeployOperation";

// Code Analysis Constants
export const codeAnalysisViewId = "codeAnalysis";

// Inline SQL completions (ported from dev/karlb/completions)
export const cmdCopilotInlineCompletionRefreshSchemaContext =
    "mssql.copilot.inlineCompletion.refreshSchemaContext";
export const cmdSetAnthropicSdkLanguageModelApiKey =
    "mssql.copilot.sdkProviders.anthropic.setApiKey";
export const cmdClearAnthropicSdkLanguageModelApiKey =
    "mssql.copilot.sdkProviders.anthropic.clearApiKey";
export const cmdSetOpenAiSdkLanguageModelApiKey = "mssql.copilot.sdkProviders.openai.setApiKey";
export const cmdClearOpenAiSdkLanguageModelApiKey = "mssql.copilot.sdkProviders.openai.clearApiKey";
export const cmdSetXAiSdkLanguageModelApiKey = "mssql.copilot.sdkProviders.xai.setApiKey";
export const cmdClearXAiSdkLanguageModelApiKey = "mssql.copilot.sdkProviders.xai.clearApiKey";
export const documentationLink = "https://aka.ms/vscode-mssql-docs";
export const configCopilotInlineCompletionsEnabled = "mssql.copilot.inlineCompletions.enabled";
export const configCopilotInlineCompletionsUseSchemaContext =
    "mssql.copilot.inlineCompletions.useSchemaContext";
export const configCopilotInlineCompletionsIncludeSqlDiagnostics =
    "mssql.copilot.inlineCompletions.includeSqlDiagnostics";
export const configCopilotInlineCompletionsProfile = "mssql.copilot.inlineCompletions.profile";
export const configCopilotInlineCompletionsModelFamily =
    "mssql.copilot.inlineCompletions.modelFamily";
export const configCopilotInlineCompletionsContinuationModelFamily =
    "mssql.copilot.inlineCompletions.continuationModelFamily";
export const configCopilotInlineCompletionsModelVendors =
    "mssql.copilot.inlineCompletions.modelVendors";
export const configCopilotInlineCompletionsEnabledCategories =
    "mssql.copilot.inlineCompletions.enabledCategories";
export const configCopilotInlineCompletionsDebugRecordWhenClosed =
    "mssql.copilot.inlineCompletions.debug.recordWhenClosed";
export const configCopilotInlineCompletionsTraceCaptureEnabled =
    "mssql.copilot.inlineCompletions.trace.captureEnabled";
export const configCopilotInlineCompletionsTraceFolder =
    "mssql.copilot.inlineCompletions.trace.folder";
export const configCopilotInlineCompletionsTraceRedactPrompts =
    "mssql.copilot.inlineCompletions.trace.redactPrompts";
export const configCopilotInlineCompletionsTraceMaxFileSizeMB =
    "mssql.copilot.inlineCompletions.trace.maxFileSizeMB";
export const configCopilotSdkProvidersAnthropicEnabled =
    "mssql.copilot.sdkProviders.anthropic.enabled";
export const configCopilotSdkProvidersAnthropicAdditionalModels =
    "mssql.copilot.sdkProviders.anthropic.additionalModels";
export const configCopilotSdkProvidersAnthropicBaseUrl =
    "mssql.copilot.sdkProviders.anthropic.baseUrl";
export const configCopilotSdkProvidersAnthropicTimeout =
    "mssql.copilot.sdkProviders.anthropic.timeout";
export const configCopilotSdkProvidersAnthropicEnv = "mssql.copilot.sdkProviders.anthropic.env";
export const configCopilotSdkProvidersOpenAiEnabled = "mssql.copilot.sdkProviders.openai.enabled";
export const configCopilotSdkProvidersOpenAiAdditionalModels =
    "mssql.copilot.sdkProviders.openai.additionalModels";
export const configCopilotSdkProvidersOpenAiBaseUrl = "mssql.copilot.sdkProviders.openai.baseUrl";
export const configCopilotSdkProvidersOpenAiTimeout = "mssql.copilot.sdkProviders.openai.timeout";
export const configCopilotSdkProvidersOpenAiEnv = "mssql.copilot.sdkProviders.openai.env";
export const configCopilotSdkProvidersXAiEnabled = "mssql.copilot.sdkProviders.xai.enabled";
export const configCopilotSdkProvidersXAiAdditionalModels =
    "mssql.copilot.sdkProviders.xai.additionalModels";
export const configCopilotSdkProvidersXAiBaseUrl = "mssql.copilot.sdkProviders.xai.baseUrl";
export const configCopilotSdkProvidersXAiTimeout = "mssql.copilot.sdkProviders.xai.timeout";
export const configCopilotSdkProvidersXAiEnv = "mssql.copilot.sdkProviders.xai.env";

export const configCopilotInlineCompletionsSchemaContext =
    "mssql.copilot.inlineCompletions.schemaContext";
export const configCopilotInlineCompletionsTraceJournalPrimary =
    "mssql.copilot.inlineCompletions.trace.journalPrimary";
