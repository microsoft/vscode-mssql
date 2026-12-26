/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { l10n } from "vscode";
import * as os from "os";
import { getErrorMessage } from "../utils/utils";
import { Dab } from "../sharedInterfaces/dab";

// Warning: Only update these strings if you are sure you want to affect _all_ locations they're shared between.
export class Common {
    public static remindMeLater = l10n.t("Remind Me Later");
    public static dontShowAgain = l10n.t("Don't Show Again");
    public static learnMore = l10n.t("Learn More");
    public static openFile = l10n.t("Open File");
    public static revealInExplorer = l10n.t("Reveal in Explorer");
    public static revealInFinder = l10n.t("Reveal in Finder");
    public static openContainingFolder = l10n.t("Open Containing Folder");
    public static delete = l10n.t("Delete");
    public static cancel = l10n.t("Cancel");
    public static areYouSure = l10n.t("Are you sure?");
    public static areYouSureYouWantTo = (action: string) =>
        l10n.t({
            message: "Are you sure you want to {0}?",
            args: [action],
            comment: ["{0} is the action being confirmed"],
        });
    public static accept = l10n.t("Accept");
    public static error = l10n.t("Error");
    public static publicString = l10n.t("Public");
    public static privateString = l10n.t("Private");
    public static remove = l10n.t("Remove");
    public static invalidPort = l10n.t("Port must be a number between 1 and 65535");
    public static provisioningTarget = (target: string) =>
        l10n.t({
            message: "Provisioning {0}",
            args: [target],
            comment: ["{0} is the server, container, or database target being provisioned"],
        });
}

export class SqlToolsMcp {
    public static serverLabel = l10n.t("SQL Tools (MSSQL)");
}

export class LocalToCloud {
    public static localDatabaseRequired = l10n.t(
        "Select a database on a local SQL Server connection to deploy to Azure SQL.",
    );
    public static sourceConnectionFailed = l10n.t(
        "Unable to connect to the selected local connection.",
    );
    public static sourceUnavailable = l10n.t(
        "The selected local database is no longer connected. Return to Source and reconnect.",
    );
    public static sourceVersionFailed = l10n.t(
        "Unable to determine the selected SQL Server release year.",
    );
    public static extractionFailed = l10n.t("The local database schema could not be extracted.");
    public static buildFailed = l10n.t(
        "The Azure SQL compatibility build failed. See the validation details for diagnostics.",
    );
    public static packageMissing = l10n.t(
        "The compatibility build did not produce a valid schema package.",
    );
    public static validationTimedOut = l10n.t(
        "Azure SQL compatibility validation timed out. Retry the check.",
    );
    public static invalidRequest = l10n.t(
        "The compatibility request is invalid or the wizard has been closed.",
    );
    public static validationExpired = l10n.t(
        "The validated schema package is no longer available. Run compatibility validation again.",
    );
    public static invalidDeployment = l10n.t(
        "The deployment request is invalid, another deployment is running, or the wizard has been closed.",
    );
    public static invalidAzureSettings = l10n.t(
        "Review the Azure settings, credentials, and tags before deploying. A sample database cannot be used as a migration target.",
    );
    public static deploymentAuthenticationFailed = l10n.t(
        "Unable to authenticate to the selected Azure subscription.",
    );
    public static targetDatabaseExists = l10n.t(
        "The target database already exists. Choose a new database name; existing databases will not be overwritten.",
    );
    public static sourceChanged = l10n.t(
        "The source changed since validation or during export. Pause writes and schema changes, then run compatibility validation again.",
    );
    public static sourceTooLarge = l10n.t(
        "The source uses more than the Azure SQL free offer's 32 GB data capacity.",
    );
    public static deploymentConnectionFailed = l10n.t(
        "Unable to connect to the Azure SQL database. Review the credentials, server networking, and firewall settings.",
    );
    public static deploymentPortalFailed = l10n.t("Unable to open the Azure portal.");
    public static deploymentOperationFailed = l10n.t(
        "The SQL package operation failed. See the MSSQL output for details.",
    );
    public static deploymentVerificationFailed = l10n.t(
        "Deployment verification failed: the expected schema objects or table row counts do not match.",
    );
    public static deploymentProfileFailed = l10n.t(
        "The database was deployed, but its connection could not be saved and connected in Object Explorer.",
    );
    public static deploymentQueryFailed = l10n.t(
        "Unable to read the database metadata required for deployment verification.",
    );
    public static deploymentCancelled = l10n.t("Deployment cancelled.");
    public static deploymentSucceeded = l10n.t("Azure SQL database deployment completed.");
    public static deployingDatabase = (database: string) =>
        l10n.t({
            message: "Deploying {0} to Azure",
            args: [database],
            comment: ["{0} is the database being deployed"],
        });
    public static deploymentCleanupFailed = l10n.t(
        "Unable to remove temporary deployment packages. They may contain source data. See the MSSQL output.",
    );
    public static deploymentStages = {
        authenticating: l10n.t("Authenticating to Azure"),
        validatingSettings: l10n.t("Validating Azure resources and the schema package"),
        exportingData: l10n.t("Exporting source schema and data to a BACPAC"),
        creatingDatabase: l10n.t("Creating the Azure SQL database"),
        connecting: l10n.t("Connecting to Azure SQL"),
        publishingSchema: l10n.t("Publishing the validated schema"),
        importingData: l10n.t("Importing schema and data"),
        verifying: l10n.t("Verifying the deployed database"),
        savingConnection: l10n.t("Connecting to Azure SQL"),
    };
    public static modelMissing = l10n.t(
        "The schema package does not contain a valid database model.",
    );
    public static buildOutputTooLarge = l10n.t(
        "The compatibility build produced too much output. See the Azure SQL compatibility output channel.",
    );
}

export class LegacyProjectExtensionWarning {
    public static message = l10n.t(
        "Data Workspace and SQL Database Projects functionality is now included in the SQL Server (mssql) extension. Uninstall Data Workspace 0.7.0 or earlier and SQL Database Projects 1.8.0 or earlier to avoid duplicated user interface elements.",
    );
    public static showExtensions = l10n.t("Show Extensions");
    public static showExtensionsFailed = l10n.t(
        "The affected extensions could not be opened. Open the Extensions view and uninstall older Data Workspace and SQL Database Projects extensions.",
    );
}

export let createDatabaseDialogTitle = l10n.t("Create Database");
export let dropDatabaseDialogTitle = l10n.t("Drop Database");
export let renameDatabaseDialogTitle = l10n.t("Rename Database");
export let createDatabaseWebviewTitle = l10n.t("Create Database");
export let dropDatabaseWebviewTitle = l10n.t("Drop Database");
export let renameDatabaseWebviewTitle = l10n.t("Rename Database");
export let shortcutsConfigurationTitle = l10n.t("Shortcuts Configuration");
export let shortcutsConfigurationSaved = l10n.t("Configuration saved.");
export let quickQuerySlotOutOfRange = (maxSlot: number) =>
    l10n.t({
        message: "Quick Query slot must be between 1 and {0}.",
        args: [maxSlot],
        comment: ["{0} is the maximum Quick Query slot number"],
    });
export let quickQuerySelectedTextRequired = l10n.t(
    "This shortcut requires selected text to be passed as a parameter. Select text in the SQL editor, then run the shortcut again.",
);
export let msgSelectServerNodeToCreateDatabase = l10n.t(
    "Please select a server node in Object Explorer to create a database.",
);
export let msgSelectDatabaseNodeToDrop = l10n.t(
    "Please select a database node in Object Explorer to drop.",
);
export let msgSelectDatabaseNodeToRename = l10n.t(
    "Please select a database node in Object Explorer to rename.",
);
export function createDatabaseError(databaseName: string, errorMessage: string) {
    return l10n.t({
        message: "Failed to create database '{0}'. {1}",
        args: [databaseName, errorMessage],
        comment: ["{0} is the database name", "{1} is the error message"],
    });
}
export function dropDatabaseError(databaseName: string, errorMessage: string) {
    return l10n.t({
        message: "Failed to drop database '{0}'. {1}",
        args: [databaseName, errorMessage],
        comment: ["{0} is the database name", "{1} is the error message"],
    });
}
export function renameDatabaseError(
    databaseName: string,
    newDatabaseName: string,
    errorMessage: string,
) {
    return l10n.t({
        message: "Failed to rename database '{0}' to '{1}'. {2}",
        args: [databaseName, newDatabaseName, errorMessage],
        comment: [
            "{0} is the current database name",
            "{1} is the new database name",
            "{2} is the error message",
        ],
    });
}
export function renamingDatabase(databaseName: string, newDatabaseName: string) {
    return l10n.t({
        message: "Renaming database '{0}' to '{1}'...",
        args: [databaseName, newDatabaseName],
        comment: ["{0} is the current database name", "{1} is the new database name"],
    });
}

export let viewMore = l10n.t("View More");
export let releaseNotesPromptDescription = l10n.t(
    "View mssql for Visual Studio Code release notes?",
);
export function msgStartedExecute(documentName: string) {
    return l10n.t({
        message: 'Started query execution for document "{0}"',
        args: [documentName],
        comment: ["{0} is the document name"],
    });
}
export function msgFinishedExecute(documentName: string) {
    return l10n.t({
        message: 'Finished query execution for document "{0}"',
        args: [documentName],
        comment: ["{0} is the document name"],
    });
}
export let msgRunQueryInProgress = l10n.t(
    "A query is already running for this editor session. Please cancel this query or wait for its completion.",
);
export let msgRunQueryInProgressCancelAction = l10n.t("Cancel query");
export let msgQueryNoLongerRunning = l10n.t(
    "The service is no longer running a query for this editor. The editor's execution state has been reset.",
);
export let msgCancelQueryTimedOut = l10n.t(
    "The cancel request did not complete in time. The editor's execution state has been reset.",
);
export let runQueryBatchStartMessage = l10n.t("Started executing query at ");
export function runQueryBatchStartLine(lineNumber: number) {
    return l10n.t({
        message: "Line {0}",
        args: [lineNumber],
        comment: ["{0} is the line number"],
    });
}
export function msgCancelQueryFailed(error: string) {
    return l10n.t({
        message: "Canceling the query failed: {0}",
        args: [error],
        comment: ["{0} is the error message"],
    });
}
export let msgCancelQueryNotRunning = l10n.t("Cannot cancel query as no query is running.");
export let msgChooseDatabaseNotConnected = l10n.t(
    "No connection was found. Please connect to a server first.",
);
export let msgChooseDatabasePlaceholder = l10n.t("Choose a database from the list below");
export function msgConnectionError(errorNumber: number, errorMessage: string) {
    return l10n.t({
        message: "Error {0}: {1}",
        args: [errorNumber, errorMessage],
        comment: ["{0} is the error number", "{1} is the error message"],
    });
}
export function msgConnectionError2(errorMessage: string) {
    return l10n.t({
        message: "Failed to connect: {0}",
        args: [errorMessage],
        comment: ["{0} is the error message"],
    });
}
export let serverNameMissing = l10n.t("Server name not set.");
export function msgConnectionErrorPasswordExpired(errorNumber: number, errorMessage: string) {
    return l10n.t({
        message:
            "Error {0}: {1} Please login as a different user and change the password using ALTER LOGIN.",
        args: [errorNumber, errorMessage],
        comment: ["{0} is the error number", "{1} is the error message"],
    });
}
export let msgPromptCancelConnect = l10n.t("Server connection in progress. Do you want to cancel?");
export let msgConnectionInProgress = l10n.t(
    "A connection is already being established. Please wait for it to complete before running a query.",
);
export let msgPromptClearRecentConnections = l10n.t("Confirm to clear recent connections list");
export let msgOpenSqlFile = l10n.t(
    'To use this command, Open a .sql file -or- Change editor language to "SQL" -or- Select T-SQL text in the active SQL editor.',
);
export let recentConnectionsPlaceholder = l10n.t("Choose a connection profile from the list below");
export let CreateProfileFromConnectionsListLabel = l10n.t("Create Connection Profile");
export let CreateProfileLabel = l10n.t("Create a new connection profile");
export let ClearRecentlyUsedLabel = l10n.t("Clear Recent Connections List");
export let EditProfilesLabel = l10n.t("Edit an existing connection profile");
export let RemoveProfileLabel = l10n.t("Remove a connection profile");
export let ManageProfilesPrompt = l10n.t("Manage Connection Profiles");
export let SampleServerName = l10n.t("{{put-server-name-here}}");
export let serverPrompt = l10n.t("Server name or ADO.NET connection string");
export let serverPlaceholder = l10n.t(
    "hostname\\instance or <server>.database.windows.net or ADO.NET connection string",
);
export let databasePrompt = l10n.t("Database name");
export let startIpAddressPrompt = l10n.t("Start IP Address");
export let endIpAddressPrompt = l10n.t("End IP Address");
export let firewallRuleNamePrompt = l10n.t("Firewall rule name");
export let databasePlaceholder = l10n.t(
    "[Optional] Database to connect (press Enter to connect to <default> database)",
);
export let authTypePrompt = l10n.t("Authentication Type");
export let authTypeName = l10n.t("authenticationType");
export let authTypeIntegrated = l10n.t("Integrated");
export let authTypeSql = l10n.t("SQL Login");
export let authTypeAzureActiveDirectory = l10n.t("Microsoft Entra Id - Universal w/ MFA Support");
export let authTypeAzureActiveDirectoryDefault = l10n.t("Microsoft Entra Id - Default");
export let authTypeAzureServicePrincipal = l10n.t("Microsoft Entra Id - Service Principal");
export let azureAuthTypeCodeGrant = l10n.t("Azure Code Grant");
export let azureAuthTypeDeviceCode = l10n.t("Azure Device Code");
export let azureLogChannelName = l10n.t("MSSQL - Azure Auth Logs");
export let azureConsentDialogOpen = l10n.t("Open");
export let azureConsentDialogIgnore = l10n.t("Ignore Tenant");
export function azureConsentDialogBody(tenantName: string, tenantId: string, resource: string) {
    return l10n.t({
        message:
            "Your tenant '{0} ({1})' requires you to re-authenticate again to access {2} resources. Press Open to start the authentication process.",
        args: [tenantName, tenantId, resource],
        comment: ["{0} is the tenant name", "{1} is the tenant id", "{2} is the resource"],
    });
}
export function azureConsentDialogBodyAccount(resource: string) {
    return l10n.t({
        message:
            "Your account needs re-authentication to access {0} resources. Press Open to start the authentication process.",
        args: [resource],
        comment: ["{0} is the resource"],
    });
}
export let azureMicrosoftCorpAccount = l10n.t("Microsoft Corp");
export let azureMicrosoftAccount = l10n.t("Microsoft Entra Account");
export function azureNoMicrosoftResource(provider: string) {
    return l10n.t({
        message: "Provider '{0}' does not have a Microsoft resource endpoint defined.",
        args: [provider],
        comment: ["{0} is the provider"],
    });
}
export let azureServerCouldNotStart = l10n.t(
    "Server could not start. This could be a permissions error or an incompatibility on your system. You can try enabling device code authentication from settings.",
);
export let azureAuthNonceError = l10n.t(
    "Authentication failed due to a nonce mismatch, please close Azure Data Studio and try again.",
);
export let azureAuthStateError = l10n.t(
    "Authentication failed due to a state mismatch, please close ADS and try again.",
);
export let encryptPrompt = l10n.t("Encrypt");
export let encryptName = l10n.t("encrypt");
export let encryptOptional = l10n.t("Optional (False)");
export let encryptMandatory = l10n.t("Mandatory (True)");
export let encryptMandatoryRecommended = l10n.t("Mandatory (Recommended)");
export let enableTrustServerCertificate = l10n.t("Enable Trust Server Certificate");
export let readMore = l10n.t("Read more");
export let msgCopyAndOpenWebpage = l10n.t("Copy code and open webpage");
export let azureChooseAccount = l10n.t("Choose a Microsoft Entra account");
export let azureAddAccount = l10n.t("Add a Microsoft Entra account...");
export function accountAddedSuccessfully(account: string) {
    return l10n.t({
        message: "Microsoft Entra account {0} successfully added.",
        args: [account],
        comment: ["{0} is the account name"],
    });
}
export let accountCouldNotBeAdded = l10n.t("New Microsoft Entra account could not be added.");
export let accountRemovedSuccessfully = l10n.t(
    "Selected Microsoft Entra account removed successfully.",
);
export function accountRemovalFailed(error: string) {
    return l10n.t({
        message: "An error occurred while removing Microsoft Entra account: {0}",
        args: [error],
        comment: ["{0} is the error message"],
    });
}
export let noAzureAccountForRemoval = l10n.t(
    "No Microsoft Entra account can be found for removal.",
);
export let cannotConnect = l10n.t(
    "Cannot connect due to expired tokens. Please re-authenticate and try again.",
);
export let aad = l10n.t("Microsoft Entra Id");
export let azureChooseTenant = l10n.t("Choose a Microsoft Entra tenant");
export let tenant = l10n.t("Tenant");
export let usernamePrompt = l10n.t("User name");
export let usernamePlaceholder = l10n.t("User name (SQL Login)");
export let passwordPrompt = l10n.t("Password");
export let passwordPlaceholder = l10n.t("Password (SQL Login)");
export let msgSavePassword = l10n.t(
    "Save Password? If 'No', password will be required each time you connect",
);
export let profileNamePrompt = l10n.t("Profile Name");
export let msgCannotOpenContent = l10n.t("Error occurred opening content in editor.");
export function msgSaveStarted(filePath: string) {
    return l10n.t({
        message: "Started saving results to {0}",
        args: [filePath],
        comment: ["{0} is the file path"],
    });
}
export function msgSaveFailed(error: string) {
    return l10n.t({
        message: "Failed to save results. {0}",
        args: [error],
        comment: ["{0} is the error message"],
    });
}
export const msgSaveResultsWhileLoading = l10n.t(
    "These results can't be saved until they finish loading.",
);
export function msgSaveSucceeded(filePath: string) {
    return l10n.t({
        message: "Successfully saved results to {0}",
        args: [filePath],
        comment: ["{0} is the file path"],
    });
}
export let msgLiveQueryStatisticsUnavailable = l10n.t(
    "Live query statistics aren't available for this query because its server session couldn't be identified.",
);
export function msgLiveQueryStatisticsStopped(error: string) {
    return l10n.t({
        message:
            "Live query statistics stopped. They need SQL Server 2016 SP1 or later and permission to view server state. {0}",
        args: [error],
        comment: ["{0} is the error message"],
    });
}
export let msgSelectProfileToRemove = l10n.t("Select profile to remove");
export let msgSelectProfileToEdit = l10n.t("Select profile to edit");
export let confirmRemoveProfilePrompt = l10n.t("Confirm to remove this profile.");
export let msgNoProfilesToRemove = l10n.t("No connection profiles to remove.");
export let msgNoProfilesToEdit = l10n.t("No connection profiles to edit.");
export let msgProfileRemoved = l10n.t("Profile removed successfully");
export let msgProfileCreated = l10n.t("Profile created successfully");
export let msgProfileCreatedAndConnected = l10n.t("Profile created and connected");
export let msgClearedRecentConnections = l10n.t("Recent connections list cleared");
export let msgIsRequired = l10n.t(" is required.");
export let msgError = l10n.t("Error: ");
export let msgYes = l10n.t("Yes");
export let msgNo = l10n.t("No");
export let defaultDatabaseLabel = l10n.t("<default>");
export let connectingTooltip = l10n.t("Connecting to: ");
export let connectErrorTooltip = l10n.t("Error connecting to: ");
export let connectErrorCode = l10n.t("Error code: ");
export let connectErrorMessage = l10n.t("Error Message: ");
export let cancelingQueryLabel = l10n.t("Canceling query ");
export let updatingIntelliSenseLabel = l10n.t("Updating IntelliSense...");
export let extensionNotInitializedError = l10n.t(
    "Unable to execute the command while the extension is initializing. Please try again later.",
);
export let untitledScheme = l10n.t("untitled");
export let msgChangeLanguageMode = l10n.t(
    'To use this command, you must set the language to "SQL". Confirm to change language mode.',
);
export function msgChangedDatabaseContext(databaseName: string, documentName: string) {
    return l10n.t({
        message: 'Changed database context to "{0}" for document "{1}"',
        args: [databaseName, documentName],
        comment: ["{0} is the database name", "{1} is the document name"],
    });
}
export let msgPromptRetryCreateProfile = l10n.t(
    "Error: Unable to connect using the connection information provided. Retry profile creation?",
);
export let refreshTokenLabel = l10n.t("Refresh Credentials");
export let msgGetTokenFail = l10n.t("Failed to fetch user tokens.");
export let msgPromptRetryConnectionDifferentCredentials = l10n.t(
    "Error: Login failed. Retry using different credentials?",
);
export let msgPromptRetryFirewallRuleNotSignedIn = l10n.t(
    "Your client IP address does not have access to the server. Add a Microsoft Entra account and create a new firewall rule to enable access.",
);
export function msgPromptRetryFirewallRuleSignedIn(clientIp: string, serverName: string) {
    return l10n.t({
        message:
            "Your client IP Address '{0}' does not have access to the server '{1}' you're attempting to connect to. Would you like to create new firewall rule?",
        args: [clientIp, serverName],
        comment: ["{0} is the client IP address", "{1} is the server name"],
    });
}
export let msgPromptRetryFirewallRuleAdded = l10n.t(
    "Firewall rule successfully added. Retry profile creation? ",
);
export function msgAccountRefreshFailed(error?: string) {
    if (!error) {
        return l10n.t(
            "Credential Error: An error occurred while attempting to refresh account credentials. Please re-authenticate.",
        );
    } else {
        return l10n.t({
            message:
                "Credential Error: An error occurred while attempting to refresh account credentials. Please re-authenticate. Error: {0}",
            args: [error],
            comment: ["{0} is the error message"],
        });
    }
}
export let msgPromptProfileUpdateFailed = l10n.t(
    "Connection Profile could not be updated. Please modify the connection details manually in settings.json and try again.",
);
export let msgUnableToExpand = l10n.t("Unable to expand. Please check logs for more information.");
export let msgPromptFirewallRuleCreated = l10n.t("Firewall rule successfully created.");
export let msgAuthTypeNotFound = l10n.t(
    "Failed to get authentication method, please remove and re-add the account.",
);
export let msgAccountNotFound = l10n.t("Account not found");
export let msgChooseQueryHistory = l10n.t("Choose Query History");
export let msgChooseQueryHistoryAction = l10n.t("Choose An Action");
export let msgOpenQueryHistory = l10n.t("Open Query History");
export let msgRunQueryHistory = l10n.t("Run Query History");
export let msgInvalidIpAddress = l10n.t("Invalid IP Address");
export let msgInvalidRuleName = l10n.t("Invalid Firewall rule name");
export let msgNoQueriesAvailable = l10n.t("No Queries Available");
export let retryLabel = l10n.t("Retry");
export let createFirewallRuleLabel = l10n.t("Create Firewall Rule");
export function msgConnecting(serverName: string, documentName: string) {
    return l10n.t({
        message: 'Connecting to server "{0}" on document "{1}".',
        args: [serverName, documentName],
        comment: ["{0} is the server name", "{1} is the document name"],
    });
}
export function msgConnectionNotFound(uri: string) {
    return l10n.t({
        message: 'Connection not found for uri "{0}".',
        args: [uri],
        comment: ["{0} is the uri"],
    });
}
export function msgFoundPendingReconnect(uri: string) {
    return l10n.t({
        message: "Found pending reconnect promise for uri {0}, waiting.",
        args: [uri],
        comment: ["{0} is the uri"],
    });
}
export function msgPendingReconnectSuccess(uri: string) {
    return l10n.t({
        message: "Previous pending reconnection for uri {0}, succeeded.",
        args: [uri],
        comment: ["{0} is the uri"],
    });
}
export function msgFoundPendingReconnectFailed(uri: string) {
    return l10n.t({
        message: "Found pending reconnect promise for uri {0}, failed.",
        args: [uri],
        comment: ["{0} is the uri"],
    });
}
export function msgFoundPendingReconnectError(uri: string, error: string) {
    return l10n.t({
        message:
            "Previous pending reconnect promise for uri {0} is rejected with error {1}, will attempt to reconnect if necessary.",
        args: [uri, error],
        comment: ["{0} is the uri", "{1} is the error"],
    });
}
export function msgAcessTokenExpired(connectionId: string, uri: string) {
    return l10n.t({
        message: "Access token expired for connection {0} with uri {1}",
        args: [connectionId, uri],
        comment: ["{0} is the connection id", "{1} is the uri"],
    });
}
export let msgRefreshTokenError = l10n.t("Error when refreshing token");
export let msgAzureCredStoreSaveFailedError = l10n.t(
    'Keys for token cache could not be saved in credential store, this may cause Microsoft Entra Id access token persistence issues and connection instabilities. It\'s likely that SqlTools has reached credential storage limit on Windows, please clear at least 2 credentials that start with "Microsoft.SqlTools|" in Windows Credential Manager and reload.',
);
export function msgRefreshConnection(connectionId: string, uri: string) {
    return l10n.t({
        message: "Failed to refresh connection ${0} with uri {1}, invalid connection result.",
        args: [connectionId, uri],
        comment: ["{0} is the connection id", "{1} is the uri"],
    });
}
export function msgRefreshTokenSuccess(connectionId: string, uri: string, message: string) {
    return l10n.t({
        message: "Successfully refreshed token for connection {0} with uri {1}, {2}",
        args: [connectionId, uri, message],
        comment: ["{0} is the connection id", "{1} is the uri", "{2} is the message"],
    });
}
export function msgRefreshTokenNotNeeded(connectionId: string, uri: string) {
    return l10n.t({
        message:
            "No need to refresh Microsoft Entra acccount token for connection {0} with uri {1}",
        args: [connectionId, uri],
        comment: ["{0} is the connection id", "{1} is the uri"],
    });
}
export function msgConnectedServerInfo(
    serverName: string,
    documentName: string,
    serverInfo: string,
) {
    return l10n.t({
        message: 'Connected to server "{0}" on document "{1}". Server information: {2}',
        args: [serverName, documentName, serverInfo],
        comment: ["{0} is the server name", "{1} is the document name", "{2} is the server info"],
    });
}
export function msgConnectionFailed(serverName: string, errorMessage: string) {
    return l10n.t({
        message: 'Error connecting to server "{0}". Details: {1}',
        args: [serverName, errorMessage],
        comment: ["{0} is the server name", "{1} is the error message"],
    });
}
export function msgChangingDatabase(
    databaseName: string,
    serverName: string,
    documentName: string,
) {
    return l10n.t({
        message: 'Changing database context to "{0}" on server "{1}" on document "{2}".',
        args: [databaseName, serverName, documentName],
        comment: ["{0} is the database name", "{1} is the server name", "{2} is the document name"],
    });
}
export function msgChangedDatabase(databaseName: string, serverName: string, documentName: string) {
    return l10n.t({
        message: 'Changed database context to "{0}" on server "{1}" on document "{2}".',
        args: [databaseName, serverName, documentName],
        comment: ["{0} is the database name", "{1} is the server name", "{2} is the document name"],
    });
}
export function msgDisconnected(documentName: string) {
    return l10n.t({
        message: 'Disconnected on document "{0}"',
        args: [documentName],
        comment: ["{0} is the document name"],
    });
}
export let help = l10n.t("Help");
export let macSierraRequiredErrorMessage = l10n.t(
    "macOS Sierra or newer is required to use this feature.",
);
export let gettingDefinitionMessage = l10n.t("Getting definition ...");
export let definitionRequestedStatus = l10n.t("DefinitionRequested");
export let definitionRequestCompletedStatus = l10n.t("DefinitionRequestCompleted");
export let updatingIntelliSenseStatus = l10n.t("updatingIntelliSense");
export let intelliSenseUpdatedStatus = l10n.t("intelliSenseUpdated");
export let testLocalizationConstant = l10n.t("test");
export let disconnectOptionLabel = l10n.t("Disconnect");
export let disconnectOptionDescription = l10n.t("Close the current connection");
export let disconnectConfirmationMsg = l10n.t("Are you sure you want to disconnect?");
export function elapsedBatchTime(batchTime: string) {
    return l10n.t({
        message: "Batch execution time: {0}",
        args: [batchTime],
        comment: ["{0} is the batch time"],
    });
}
export let noActiveEditorMsg = l10n.t("A SQL editor must have focus before executing this command");
export let maximizeLabel = l10n.t("Maximize");
export let restoreLabel = l10n.t("Restore");
export let saveCSVLabel = l10n.t("Save as CSV");
export let saveJSONLabel = l10n.t("Save as JSON");
export let saveExcelLabel = l10n.t("Save as Excel");
export let fileTypeCSVLabel = l10n.t("CSV");
export let fileTypeJSONLabel = l10n.t("JSON");
export let fileTypeExcelLabel = l10n.t("Excel");
export let fileTypeAllFilesLabel = l10n.t("All files");
export let resultPaneLabel = l10n.t("Results");
export let selectAll = l10n.t("Select all");
export let copyLabel = l10n.t("Copy");
export let copyWithHeadersLabel = l10n.t("Copy with Headers");
export let executeQueryLabel = l10n.t("Executing query...");
export let QueryExecutedLabel = l10n.t("Query executed");
export let messagePaneLabel = l10n.t("Messages");
export let messagesTableTimeStampColumn = l10n.t("Timestamp");
export let messagesTableMessageColumn = l10n.t("Message");
export function lineSelectorFormatted(lineNumber: number) {
    return l10n.t({
        message: "Line {0}",
        args: [lineNumber],
        comment: ["{0} is the line number"],
    });
}
export function elapsedTimeLabel(elapsedTime: string) {
    return l10n.t({
        message: "Total execution time: {0}",
        args: [elapsedTime],
        comment: ["{0} is the elapsed time"],
    });
}
export let msgCannotSaveMultipleSelections = l10n.t(
    "Save results command cannot be used with multiple selections.",
);
export let mssqlProviderName = l10n.t("MSSQL");
export let noneProviderName = l10n.t("None");
export let flavorChooseLanguage = l10n.t("Choose SQL Language");
export let flavorDescriptionMssql = l10n.t(
    "Use T-SQL intellisense and syntax error checking on current document",
);
export let flavorDescriptionNone = l10n.t(
    "Disable intellisense and syntax error checking on current document",
);
export let autoDisableNonTSqlLanguageServicePrompt = l10n.t(
    "Non-SQL Server SQL file detected. Disable IntelliSense for such files?",
);
export let msgAddConnection = l10n.t("Add Connection");
export let msgConnect = l10n.t("Connect");
export let azureSignIn = l10n.t("Azure: Sign In");
export let azureSignInDescription = l10n.t("Sign in to your Azure subscription");
export let azureSignInWithDeviceCode = l10n.t("Azure: Sign In with Device Code");
export let azureSignInWithDeviceCodeDescription = l10n.t(
    "Sign in to your Azure subscription with a device code. Use this in setups where the Sign In command does not work",
);
export let azureSignInToAzureCloud = l10n.t("Azure: Sign In to Azure Cloud");
export let azureSignInToAzureCloudDescription = l10n.t(
    "Sign in to your Azure subscription in one of the sovereign clouds.",
);
export let noBackgroundTasks = l10n.t("No background tasks");
export function backgroundTaskName(taskName: string) {
    return l10n.t({
        message: "Task: {0}",
        args: [taskName],
        comment: ["{0} is the task name"],
    });
}
export function backgroundTaskDescription(description: string) {
    return l10n.t({
        message: "Description: {0}",
        args: [description],
        comment: ["{0} is the task description"],
    });
}
export function backgroundTaskStatus(status: string) {
    return l10n.t({
        message: "Status: {0}",
        args: [status],
        comment: ["{0} is the task status"],
    });
}
export function backgroundTaskSource(source: string) {
    return l10n.t({
        message: "Source: {0}",
        args: [source],
        comment: ["{0} is the task source"],
    });
}
export function backgroundTaskConnection(connectionLabel: string) {
    return l10n.t({
        message: "Connection: {0}",
        args: [connectionLabel],
        comment: ["{0} is the task connection label"],
    });
}
export function backgroundTaskTarget(targetLocation: string) {
    return l10n.t({
        message: "Target: {0}",
        args: [targetLocation],
        comment: ["{0} is the task target location"],
    });
}
export function backgroundTaskElapsedTime(elapsedTime: string) {
    return l10n.t({
        message: "Elapsed time: {0}",
        args: [elapsedTime],
        comment: ["{0} is the task elapsed time"],
    });
}
export let backgroundTaskLogsHeader = l10n.t("Logs");
export let backgroundTaskNoLogEntries = l10n.t("No log entries yet.");
export let backgroundTaskLogUnavailable = l10n.t("Task log is unavailable.");
export let backgroundTaskCancelConfirmation = l10n.t(
    "Are you sure you want to cancel this background task?",
);
export let backgroundTaskCancelConfirm = l10n.t("Cancel Task");
export function backgroundTaskLogLine(timestamp: string, entry: string) {
    return l10n.t({
        message: "[{0}] {1}",
        args: [timestamp, entry],
        comment: ["{0} is the timestamp", "{1} is the log entry text"],
    });
}
export function backgroundTaskLogStateWithMessage(status: string, message: string) {
    return l10n.t({
        message: "{0}: {1}",
        args: [status, message],
        comment: ["{0} is the task status", "{1} is the task message"],
    });
}
export function backgroundTaskLogStateWithProgress(status: string, percent: number) {
    return l10n.t({
        message: "{0} ({1}%)",
        args: [status, percent],
        comment: ["{0} is the task status", "{1} is the completion percent"],
    });
}
export function backgroundTaskLogStateWithProgressAndMessage(
    status: string,
    percent: number,
    message: string,
) {
    return l10n.t({
        message: "{0} ({1}%): {2}",
        args: [status, percent, message],
        comment: [
            "{0} is the task status",
            "{1} is the completion percent",
            "{2} is the task message",
        ],
    });
}
export function backgroundTaskElapsedMilliseconds(milliseconds: number) {
    return l10n.t({
        message: "{0}ms",
        args: [milliseconds],
        comment: ["{0} is the elapsed time in milliseconds"],
    });
}
export function backgroundTaskElapsedSeconds(seconds: number) {
    return l10n.t({
        message: "{0}s",
        args: [seconds],
        comment: ["{0} is the elapsed time in seconds"],
    });
}
export function backgroundTaskElapsedMinutesAndSeconds(minutes: number, seconds: number) {
    return l10n.t({
        message: "{0}m {1}s",
        args: [minutes, seconds],
        comment: [
            "{0} is the elapsed time in minutes",
            "{1} is the remaining elapsed time in seconds",
        ],
    });
}
export function backgroundTaskElapsedHoursAndMinutes(hours: number, minutes: number) {
    return l10n.t({
        message: "{0}h {1}m",
        args: [hours, minutes],
        comment: [
            "{0} is the elapsed time in hours",
            "{1} is the remaining elapsed time in minutes",
        ],
    });
}
export function backgroundTaskElapsedDaysAndHours(days: number, hours: number) {
    return l10n.t({
        message: "{0}d {1}h",
        args: [days, hours],
        comment: ["{0} is the elapsed time in days", "{1} is the remaining elapsed time in hours"],
    });
}
export function taskStatusWithName(taskName: string, status: string) {
    return l10n.t({
        message: "{0}: {1}",
        args: [taskName, status],
        comment: ["{0} is the task name", "{1} is the status"],
    });
}
export function taskStatusWithMessage(status: string, message: string) {
    return l10n.t({
        message: "{0}. {1}",
        args: [status, message],
        comment: ["{0} is the status", "{1} is the message"],
    });
}
export function taskStatusWithNameAndMessage(taskName: string, status: string, message: string) {
    return l10n.t({
        message: "{0}: {1}. {2}",
        args: [taskName, status, message],
        comment: ["{0} is the task name", "{1} is the status", "{2} is the message"],
    });
}
export let failed = l10n.t("Failed");
export let succeeded = l10n.t("Succeeded");
export let succeededWithWarning = l10n.t("Succeeded with warning");
export let canceled = l10n.t("Canceled");
export let inProgress = l10n.t("In progress");
export let canceling = l10n.t("Canceling");
export let notStarted = l10n.t("Not started");
export let nodeErrorMessage = l10n.t("Parent node was not TreeNodeInfo.");
export function deleteCredentialError(id: string, error: string) {
    return l10n.t({
        message: "Failed to delete credential with id: {0}. {1}",
        args: [id, error],
        comment: ["{0} is the id", "{1} is the error"],
    });
}
export let msgClearedRecentConnectionsWithErrors = l10n.t(
    "The recent connections list has been cleared but there were errors while deleting some associated credentials. View the errors in the MSSQL output channel.",
);
export let connectProgressNoticationTitle = l10n.t("Testing connection profile...");
export let msgMultipleSelectionModeNotSupported = l10n.t(
    "Running query is not supported when the editor is in multiple selection mode.",
);
export let msgNoQueryTextToExecute = l10n.t(
    "There is no query text to execute. Enter a query or select non-empty query text.",
);
export let msgSelectNodeToScript = l10n.t("Please select a node from Object Explorer to script.");
export let msgSelectSingleNodeToScript = l10n.t(
    "Please select only one node to script. Multiple node scripting is not supported.",
);
export function msgScriptingObjectNotFound(nodeType: string, nodeLabel: string): string {
    return l10n.t({
        message: "Could not find scripting metadata for {0} '{1}'.",
        args: [nodeType, nodeLabel],
        comment: ["{0} is the node type", "{1} is the node label"],
    });
}
export let msgScriptingFailed = l10n.t(
    "Failed to generate script. Please check the logs for more details.",
);
export let msgScriptingEditorFailed = l10n.t("Failed to open script in editor.");
export let msgNoScriptGenerated = l10n.t("No script generated.");
export let msgObjectManagementUnknownDialog = l10n.t("Unknown object management dialog.");
export function msgScriptingOperationFailed(error: string): string {
    return l10n.t({
        message: "Failed to generate script: {0}",
        args: [error],
        comment: ["{0} is the error message"],
    });
}
export let newColumnWidthPrompt = l10n.t("Enter new column width");
export let columnWidthInvalidNumberError = l10n.t("Invalid column width");
export let columnWidthMustBePositiveError = l10n.t("Width cannot be 0 or negative");
export let objectExplorerNodeRefreshError = l10n.t(
    "An error occurred refreshing nodes. See the MSSQL output channel for more details.",
);
export let showOutputChannelActionButtonText = l10n.t("Show MSSQL output");
export let reloadPrompt = l10n.t(
    "Authentication Library has changed, please reload Visual Studio Code.",
);
export let reloadPromptGeneric = l10n.t(
    "Visual Studio Code must be relaunched for this setting to come into effect.  Please reload Visual Studio Code.",
);
export let reloadChoice = l10n.t("Reload Visual Studio Code");
export let switchToMsal = l10n.t("Switch to MSAL");
export let dismiss = l10n.t("Dismiss");
export let querySuccess = l10n.t("Query succeeded");
export let queryFailed = l10n.t("Query failed");

export let parameters = l10n.t("Parameters");
export let loading = l10n.t("Loading");
export let executionPlan = l10n.t("Execution Plan");
export let executionPlanFileFilter = l10n.t("SQL Plan Files");
export let compareExecutionPlans = l10n.t("Compare Execution Plans");
export let compareExecutionPlansEditor = (index: number) =>
    l10n.t({
        message: "Compare Execution Plans {0}",
        args: [index],
        comment: ["{0} is the unique comparison editor number"],
    });
export let browseForExecutionPlan = l10n.t("Browse for an execution plan...");
export let selectExecutionPlanToCompare = l10n.t("Select an execution plan to compare");
export let selectExecutionPlanToReplace = (planName: string) =>
    l10n.t({
        message: "Select an execution plan to replace {0}",
        args: [planName],
        comment: ["{0} is the name of the execution plan being replaced"],
    });
export let executionPlanComparisonFailed = l10n.t("Failed to compare execution plans.");
export let executionPlanComparisonLoadFailed = l10n.t(
    "Failed to load the selected execution plan.",
);
export let executionPlanComparisonFileContainsNoPlans = l10n.t(
    "The selected file does not contain an execution plan.",
);
export let openExecutionPlan = l10n.t("Open execution plan");
export let scriptCopiedToClipboard = l10n.t("Script copied to clipboard");
export let copied = l10n.t("Copied");
export let failedToOpenTextInEditor = (errorMessage: string) =>
    l10n.t({
        message: "Failed to open text in editor: {0}",
        args: [errorMessage],
        comment: ["{0} is the error message"],
    });
export let failedToCopyTextToClipboard = (errorMessage: string) =>
    l10n.t({
        message: "Failed to copy text to clipboard: {0}",
        args: [errorMessage],
        comment: ["{0} is the error message"],
    });
export let failedToAddTextToWorkspace = (errorMessage: string) =>
    l10n.t({
        message: "Failed to add text to workspace: {0}",
        args: [errorMessage],
        comment: ["{0} is the error message"],
    });
export let schemaDesignerDetailsUnavailable = l10n.t("Schema designer details are not available.");
export let copyingResults = l10n.t("Copying results...");
export let copyingResultsCanceled = l10n.t("Copying results canceled");

export let openQueryResultsInTabByDefaultPrompt = l10n.t(
    "Do you want to always display query results in a new tab instead of the query pane?",
);
export let alwaysShowInNewTab = l10n.t("Always show in new tab");
export let keepInQueryPane = l10n.t("Keep in query pane");
export let inMemoryDataProcessingThresholdExceeded = l10n.t(
    "Max row count for filtering/sorting has been exceeded. To update it, navigate to User Settings and change the setting: mssql.resultsGrid.inMemoryDataProcessingThreshold",
);

export let newDeployment = l10n.t("New Deployment");
export let noWorkspaceOpenForDeploymentScript = l10n.t(
    "No workspace folder is open. Open a folder to add the deployment script.",
);
export let deploymentScriptAlreadyExists = (fileName: string) =>
    l10n.t({
        message: "A file named '{0}' already exists in the workspace root.",
        args: [fileName],
        comment: ["{0} is the deployment script file name"],
    });
export let overwriteDeploymentScript = l10n.t("Overwrite");

export class Notebooks {
    // Status bar
    public static statusBarClickToChangeConnection = l10n.t("MSSQL: Click to change connection");
    public static statusBarClickToChangeDatabase = l10n.t("MSSQL: Click to change database");
    public static selectionSummaryStatusBarName = l10n.t("MSSQL Notebook Selection Summary");

    // Errors
    public static connectionFailed = l10n.t("Connection failed");
    public static queryExecutionFailed = l10n.t("Query execution failed");
    public static noActiveNotebook = l10n.t("No active notebook.");
    public static noActiveConnection = l10n.t("No active connection.");
    public static noConnectionSelected = l10n.t("No connection selected.");

    // Copy cell output
    public static copyMessages = l10n.t("Copy messages");
    public static copyMessagesTooltip = l10n.t(
        "Copy all text output for this cell (messages, PRINT, errors)",
    );
    public static copiedMessages = l10n.t("$(check) Copied messages");

    // Execution results
    public static rowsAffected(count: number) {
        return l10n.t({
            message: "({0} row(s) affected)",
            args: [count],
            comment: ["{0} is the number of rows affected"],
        });
    }
    public static commandCompletedSuccessfully = l10n.t("(Command completed successfully)");
    public static zeroRows = l10n.t("(0 rows)");
    public static resultSetTruncated(actual: number, expected: number) {
        return l10n.t({
            message:
                "Warning: Result set is incomplete. Showing {0} of {1} rows. The full result set could not be loaded.",
            args: [actual, expected],
            comment: [
                "{0} is the number of rows actually returned",
                "{1} is the total number of rows expected",
            ],
        });
    }
    public static rowCountPlain(count: number) {
        if (count === 1) {
            return l10n.t({
                message: "({0} row)",
                args: [count],
                comment: ["{0} is the number of rows (singular)"],
            });
        }
        return l10n.t({
            message: "({0} rows)",
            args: [count],
            comment: ["{0} is the number of rows (plural)"],
        });
    }

    // Magic commands
    public static disconnected = l10n.t("Disconnected.");
    public static connectedTo(label: string) {
        return l10n.t({
            message: "Connected to {0}",
            args: [label],
            comment: ["{0} is the connection label"],
        });
    }
    public static switchedTo(label: string) {
        return l10n.t({
            message: "Switched to {0}",
            args: [label],
            comment: ["{0} is the connection label"],
        });
    }
    public static noDatabaseSelected = l10n.t("No database selected.");
    public static unknownMagicCommand(cmd: string) {
        return l10n.t({
            message: "Unknown magic command: %%{0}",
            args: [cmd],
            comment: ["{0} is the magic command name"],
        });
    }

    // UI
    public static selectDatabase = l10n.t("Select Database");
    public static chooseDatabasePlaceholder = l10n.t("Choose a database");
    public static currentDatabaseLabel = l10n.t("(current)");

    // Code lens
    public static codeLensClickToChangeConnection = l10n.t("Click to change connection");
    public static codeLensClickToChangeDatabase = l10n.t("Click to change database");
    public static codeLensConnectToSqlServer = l10n.t("Connect to SQL Server");

    // Info
    public static notebookConnectedTo(label: string) {
        return l10n.t({
            message: "MSSQL Notebook connected to {0}",
            args: [label],
            comment: ["{0} is the connection label"],
        });
    }
    public static errorPrefix(msg: string) {
        return l10n.t({
            message: "Error: {0}",
            args: [msg],
            comment: ["{0} is the error message"],
        });
    }

    // Cancellation
    public static executionCanceled = l10n.t("Query execution was canceled.");

    // Controller
    public static controllerDescription = l10n.t("Execute SQL against SQL Server / Azure SQL");

    // General
    public static notConnected = l10n.t("Not connected");

    // Renderer
    public static parseError = l10n.t("Error: Failed to parse query result data.");

    // Save as
    public static saveAsCsvDialogTitle = l10n.t("Save results as CSV");
    public static saveAsExcelDialogTitle = l10n.t("Save results as Excel");
    public static saveAsJsonDialogTitle = l10n.t("Save results as JSON");
    public static saveResultsFailed(message: string) {
        return l10n.t({
            message: "Failed to save results: {0}",
            args: [message],
            comment: ["{0} is the underlying error message"],
        });
    }
    public static savedResultsTo(uri: string) {
        return l10n.t({
            message: "Saved results to {0}",
            args: [uri],
            comment: ["{0} is the saved file path"],
        });
    }
}

export class Scripting {
    public static objectNotFound = (name: string) =>
        l10n.t({
            message: "{0} was not found, or your login cannot see it.",
            args: [name],
            comment: ["{0} is the name of the object"],
        });
    public static objectLocked = (name: string) =>
        l10n.t({
            message: "{0} is locked by another session. Try again when that session is done.",
            args: [name],
            comment: ["{0} is the name of the object"],
        });
    public static noteEncrypted = (name: string) =>
        l10n.t({
            message: "{0} is encrypted. The server does not give its text.",
            args: [name],
            comment: ["{0} is the name of the object"],
        });
    public static noteNoPermission = (name: string, permission: string) =>
        l10n.t({
            message: "{0}: your login cannot read its definition. It needs the {1} permission.",
            args: [name, permission || "VIEW DEFINITION"],
            comment: [
                "{0} is the name of the object",
                "{1} is the name of a permission in SQL, such as VIEW DEFINITION",
            ],
        });
    public static noteClr = (name: string) =>
        l10n.t({
            message: "{0} is a CLR object and is not in this script.",
            args: [name],
            comment: ["{0} is the name of the object"],
        });
    public static noteOperation = (name: string) =>
        l10n.t({
            message: "{0}: there is no script of this kind for it.",
            args: [name],
            comment: ["{0} is the name of the object"],
        });
    public static noteFileTable = (name: string) =>
        l10n.t({
            message: "{0} is a FileTable and is not in this script.",
            args: [name],
            comment: ["{0} is the name of the object"],
        });
    public static noteIndexType = (name: string, type: string) =>
        l10n.t({
            message: "{0} is not in this script: indexes of the type {1} are not supported.",
            args: [name, type],
            comment: [
                "{0} is the name of the object",
                "{1} is the type of the index, such as VECTOR",
            ],
        });
    public static noteGraphIndex = (name: string) =>
        l10n.t({
            message: "{0} is not in this script: it is on internal columns of a graph table.",
            args: [name],
            comment: ["{0} is the name of the object"],
        });
    public static noteDisabledIndex = (name: string) =>
        l10n.t({
            message: "{0} is disabled. This script makes it, but does not disable it.",
            args: [name],
            comment: ["{0} is the name of the object"],
        });
    public static noteAnsiPadding = (name: string) =>
        l10n.t({
            message:
                "{0} has columns with and without ANSI_PADDING. This script makes all of them with it.",
            args: [name],
            comment: ["{0} is the name of the object"],
        });
    public static noteChangeDataCapture = (name: string) =>
        l10n.t({
            message: "{0} uses change data capture. This script does not turn it on again.",
            args: [name],
            comment: ["{0} is the name of the object"],
        });
    public static noteDataRetention = (name: string) =>
        l10n.t({
            message: "{0} deletes its old rows by itself. This script does not turn that on again.",
            args: [name],
            comment: ["{0} is the name of the table"],
        });
    public static noteClassification = (name: string) =>
        l10n.t({
            message:
                "{0}: your login cannot see if it has sensitivity classifications. It needs the VIEW ANY SENSITIVITY CLASSIFICATION permission.",
            args: [name],
            comment: [
                "{0} is the name of the table",
                "{Locked='VIEW ANY SENSITIVITY CLASSIFICATION'}",
            ],
        });
    public static noteSavedCopy = (database: string, time: string) =>
        l10n.t({
            message:
                "This script is from a saved copy of {0} ({1}). The database can be different now.",
            args: [database, time],
            comment: ["{0} is the name of the database", "{1} is a date and time"],
        });
    public static noteNeedsConnection = (name: string) =>
        l10n.t({
            message: "{0}: this script needs a connection to the server.",
            args: [name],
            comment: ["{0} is the name of the object"],
        });
    public static noteRoundedData = (name: string) =>
        l10n.t({
            message:
                "{0}: the server writes vectors with 8 digits, so a value can change in its last digit.",
            args: [name],
            comment: ["{0} is the name of the table"],
        });
    public static noteSignature = (name: string) =>
        l10n.t({
            message: "{0} is signed. The signature is not in this script.",
            args: [name],
            comment: ["{0} is the name of the object"],
        });
    public static noteModuleText = (name: string) =>
        l10n.t({
            message:
                "{0} is not in this script: its definition could not be changed to this kind of script.",
            args: [name],
            comment: ["{0} is the name of the object"],
        });
    public static noteIndexStatistic = (name: string) =>
        l10n.t({
            message: "{0} is the statistic of an index. Script the index instead.",
            args: [name],
            comment: ["{0} is the name of the object"],
        });
    public static noteUsedSequence = (name: string) =>
        l10n.t({
            message: "{0} has given its last number. In this script it starts again.",
            args: [name],
            comment: ["{0} is the name of the object"],
        });
    public static valueTooLong = l10n.t(
        "A value is longer than 1 MB, so it cannot be in a script.",
    );
    public static noteSystemPrincipal = (name: string) =>
        l10n.t({
            message: "{0} is in every database, so it is not in this script.",
            args: [name],
            comment: ["{0} is the name of the object"],
        });
    public static noteCertificateUser = (name: string) =>
        l10n.t({
            message: "{0} is a user for a certificate or key and is not in this script.",
            args: [name],
            comment: ["{0} is the name of the object"],
        });
    public static noteSystemObject = (name: string) =>
        l10n.t({
            message: "{0} is a part of SQL Server. You cannot create, change or drop it.",
            args: [name],
            comment: ["{0} is the name of the object"],
        });
    public static noteServerPrincipal = (name: string) =>
        l10n.t({
            message: "{0} is on every server, so it is not in this script.",
            args: [name],
            comment: ["{0} is the name of a login or server role"],
        });
    public static noteCertificateLogin = (name: string) =>
        l10n.t({
            message: "{0} is a login for a certificate or key and is not in this script.",
            args: [name],
            comment: ["{0} is the name of the login"],
        });
    public static noteAuditOption = (name: string) =>
        l10n.t({
            message: "{0} has an option that scripts do not support.",
            args: [name],
            comment: ["{0} is the name of an audit or audit specification"],
        });
    public static noteMissingAudit = (name: string) =>
        l10n.t({
            message: "{0} is not in this script, because its audit is not on this server.",
            args: [name],
            comment: ["{0} is the name of an audit specification"],
        });
    public static notePermission = (name: string) =>
        l10n.t({
            message:
                "{0} has a permission that is not in this script: your login cannot see what it is for, or scripts do not support it.",
            args: [name],
            comment: ["{0} is the name of the object"],
        });
    public static noteEncryptedData = (name: string) =>
        l10n.t({
            message: "{0} has encrypted columns, so its rows are not in this script.",
            args: [name],
            comment: ["{0} is the name of the object"],
        });
    public static noteEdgeData = (name: string) =>
        l10n.t({
            message:
                "{0} is an edge table. Its rows are not in this script, because node IDs are different in every database.",
            args: [name],
            comment: ["{0} is the name of the object"],
        });
    public static noteNoKey = (name: string) =>
        l10n.t({
            message: "{0} has no key that finds one row, so this script cannot be made.",
            args: [name],
            comment: ["{0} is the name of the object"],
        });
    public static notePermissionsHidden = (name: string) =>
        l10n.t({
            message: "{0}: your login cannot see all of its owner and permissions.",
            args: [name],
            comment: ["{0} is the name of the object"],
        });
    public static noteLoginUnknown = (name: string) =>
        l10n.t({
            message:
                "{0}: the server does not show its login. This script uses the name of the user.",
            args: [name],
            comment: ["{0} is the name of the object"],
        });
    public static noteViewIndexes = (name: string) =>
        l10n.t({
            message: "{0}: ALTER VIEW removes its indexes, so this script makes them again.",
            args: [name],
            comment: ["{0} is the name of the object"],
        });
    public static noteOtherIndexes = (name: string) =>
        l10n.t({
            message:
                "{0}: its DROP also removes indexes and statistics that need it, so this script makes them again.",
            args: [name],
            comment: ["{0} is the name of the index"],
        });
    public static noteOpenChanges = (name: string) =>
        l10n.t({
            message:
                "{0}: another session is changing this database. This script can have a change that is not final.",
            args: [name],
            comment: ["{0} is the name of the object"],
        });
    public static noteDropLeftOut = (name: string) =>
        l10n.t({
            message: "{0}: there is no DROP, because this script cannot make all of it again.",
            args: [name],
            comment: ["{0} is the name of the object"],
        });
    public static noteMaskedData = (name: string) =>
        l10n.t({
            message:
                "{0} has masked columns, so its rows are not in this script. Your login needs the UNMASK permission.",
            args: [name],
            comment: ["{0} is the name of the object"],
        });
    public static noteNoRows = (name: string) =>
        l10n.t({
            message: "{0} has no rows.",
            args: [name],
            comment: ["{0} is the name of the object"],
        });
    public static noteQueryFailed = (name: string, error: string) =>
        l10n.t({
            message: "The server refused to read {0}: {1}",
            args: [name, error],
            comment: ["{0} is the name of a catalog query", "{1} is the error of the server"],
        });
    public static noteReadOnlyEndpoint = (name: string) =>
        l10n.t({
            message: "{0}: this endpoint is read-only. The script only describes the table.",
            args: [name],
            comment: ["{0} is the name of the object"],
        });
    public static notePassword = (name: string) =>
        l10n.t({
            message: "{0}: the server does not give its password. Replace <password>.",
            args: [name],
            comment: ["{0} is the name of the object"],
        });
    public static noteCreatedByLedger = (name: string) =>
        l10n.t({
            message: "{0} is created by its ledger table.",
            args: [name],
            comment: ["{0} is the name of the object"],
        });
    public static noteRowLimit = (name: string, count: string) =>
        l10n.t({
            message: "{0} has more rows. This script has the first {1}.",
            args: [name, count],
            comment: ["{0} is the name of the object", "{1} is the number of rows"],
        });
    public static needsPreview = l10n.t(
        "This script needs the new scripting engine. Turn on mssql.scripting.v2.enabled and mssql.sqlDataPlane.enabled, then reload.",
    );
    public static pickOperation = (name: string) =>
        l10n.t({
            message: "Script {0} as",
            args: [name],
            comment: ["{0} is the name of the object. A list of scripts follows, such as Create"],
        });
    public static copied = (name: string) =>
        l10n.t({
            message: "The script of {0} is on the clipboard.",
            args: [name],
            comment: ["{0} is the name of the object"],
        });
    public static saved = (path: string) =>
        l10n.t({
            message: "The script is saved in {0}.",
            args: [path],
            comment: ["{0} is the path of the file"],
        });
    public static openFile = l10n.t("Open File");
    public static sqlFiles = l10n.t("SQL files");
    public static operationNames: Readonly<Record<string, string>> = {
        Create: l10n.t("Create"),
        Alter: l10n.t("Alter"),
        CreateOrAlter: l10n.t("Create or Alter"),
        Delete: l10n.t("Drop"),
        DropAndCreate: l10n.t("Drop and Create"),
        Select: l10n.t("Select"),
        Insert: l10n.t("Insert"),
        Update: l10n.t("Update"),
        DeleteRows: l10n.t("Delete"),
        Merge: l10n.t("Merge"),
        Data: l10n.t("Data as Insert"),
        CrudProcedures: l10n.t("CRUD Procedures"),
        Execute: l10n.t("Execute"),
        Refresh: l10n.t("Refresh"),
    };
    public static needsReload = l10n.t(
        "This script needs the SQL data plane. Reload the window to start it.",
    );
    public static notSupported = l10n.t("This script is not available for this object.");
    public static needsConnection = l10n.t(
        "This script needs a connection. Turn off mssql.metadataCache.offlineMode, then try again.",
    );
    public static signInNotSupported = l10n.t(
        "This script is not available for the authentication type of this connection.",
    );
    public static connectionOption = (option: string) =>
        l10n.t({
            message: "This script is not available for connections that use {0}.",
            args: [option],
            comment: ["{0} is the name of a connection option, such as hostNameInCertificate"],
        });
    public static cannotConnect = (error: string) =>
        l10n.t({
            message: "The script needs its own connection, which did not open: {0}",
            args: [error],
            comment: ["{0} is the error message"],
        });
}

export class ObjectExplorer {
    public static ErrorLoadingRefreshToTryAgain = l10n.t("Error loading; refresh to try again");
    public static NoItems = l10n.t("No items");
    public static FailedOEConnectionError = l10n.t(
        "We couldn't connect using the current connection information. Would you like to retry the connection or edit the connection profile?",
    );
    public static FailedOEConnectionErrorRetry = l10n.t("Retry");
    public static FailedOEConnectionErrorUpdate = l10n.t("Edit connection profile");
    public static FailedOEConnectionErrorSignIn = l10n.t("Sign in and retry");
    public static Connecting = l10n.t("Connecting...");
    public static ResumingDatabase = l10n.t("Resuming database");
    public static NodeDeletionConfirmation(nodeLabel: string) {
        return l10n.t({
            message: "Are you sure you want to remove {0}?",
            args: [nodeLabel],
            comment: ["{0} is the node label"],
        });
    }
    public static NodeDeletionConfirmationYes = l10n.t("Yes");
    public static NodeDeletionConfirmationNo = l10n.t("No");
    public static LoadingNodeLabel = l10n.t("Loading...");
    public static GeneratingScript = l10n.t("Generating script...");
    public static FetchingScriptLabel(scriptType: string) {
        return l10n.t({
            message: "Fetching {0} script...",
            args: [scriptType],
            comment: ["{0} is the script type"],
        });
    }
    public static ScriptSelectLabel = l10n.t("Select");
    public static ScriptCreateLabel = l10n.t("Create");
    public static ScriptInsertLabel = l10n.t("Insert");
    public static ScriptUpdateLabel = l10n.t("Update");
    public static ScriptDeleteLabel = l10n.t("Delete");
    public static ScriptExecuteLabel = l10n.t("Execute");
    public static ScriptAlterLabel = l10n.t("Alter");
    public static AzureSignInMessage(accountName: string) {
        return l10n.t({
            message: "Signing in to Azure as {0}...",
            args: [accountName],
            comment: ["{0} is the account name"],
        });
    }

    public static ConnectionGroupDeletionConfirmationWithContents(groupName: string) {
        return l10n.t({
            message:
                "Are you sure you want to delete {0}?  You can delete its connections as well, or move them to the root folder.",
            args: [groupName],
            comment: ["{0} is the group name"],
        });
    }

    public static ConnectionGroupDeleteContents = l10n.t("Delete Contents");
    public static ConnectionGroupMoveContents = l10n.t("Move to Root");

    public static ConnectionGroupDeletionConfirmationWithoutContents(groupName: string) {
        return l10n.t({
            message: "Are you sure you want to delete {0}?",
            args: [groupName],
            comment: ["{0} is the group name"],
        });
    }
    public static ConnectionStringCopied = l10n.t("Connection string copied to clipboard");
}

/** User-visible strings for the Connections (Private Preview) surface. */
export class ObjectExplorerV2 {
    public static startContainer = l10n.t("Start Container");
    public static containerAndConnectionFailed = (dockerError: string, sqlError: string) =>
        l10n.t("Docker preparation failed: {0}\nSQL connection failed: {1}", dockerError, sqlError);
    public static containerConnectionFailed = l10n.t(
        "Connections (Private Preview) could not connect to the new container.",
    );
    public static containerStartupTimedOut = l10n.t(
        "The SQL container did not become ready in time. Docker may be unresponsive.",
    );
    public static containerStartupFailed = l10n.t(
        "The SQL container could not be started. Check the Docker logs and try again.",
    );
    static selectObjectToScript = l10n.t("Select a database object to script.");
    static connectBeforeScripting = l10n.t(
        "Connect this profile in Connections (Private Preview) first.",
    );
    static objectMissingForScript = (schema: string, name: string) =>
        l10n.t(
            "-- Cannot script {0}.{1}: object is not present in the current metadata snapshot.",
            schema,
            name,
        );
    private static readonly folderLabels = new Map<string, string>([
        ["Databases", l10n.t("Databases")],
        ["Security", l10n.t("Security")],
        ["Logins", l10n.t("Logins")],
        ["Server Roles", l10n.t("Server Roles")],
        ["Credentials", l10n.t("Credentials")],
        ["Cryptographic Providers", l10n.t("Cryptographic Providers")],
        ["Server Audits", l10n.t("Server Audits")],
        ["Server Audit Specifications", l10n.t("Server Audit Specifications")],
        ["Server Objects", l10n.t("Server Objects")],
        ["Endpoints", l10n.t("Endpoints")],
        ["Linked Servers", l10n.t("Linked Servers")],
        ["Server Triggers", l10n.t("Server Triggers")],
        ["Error Messages", l10n.t("Error Messages")],
        ["Tables", l10n.t("Tables")],
        ["System Tables", l10n.t("System Tables")],
        ["Dropped Ledger Tables", l10n.t("Dropped Ledger Tables")],
        ["External Tables", l10n.t("External Tables")],
        ["Views", l10n.t("Views")],
        ["System Views", l10n.t("System Views")],
        ["Dropped Ledger Views", l10n.t("Dropped Ledger Views")],
        ["Synonyms", l10n.t("Synonyms")],
        ["Programmability", l10n.t("Programmability")],
        ["Stored Procedures", l10n.t("Stored Procedures")],
        ["System Stored Procedures", l10n.t("System Stored Procedures")],
        ["Functions", l10n.t("Functions")],
        ["Database Triggers", l10n.t("Database Triggers")],
        ["Assemblies", l10n.t("Assemblies")],
        ["Types", l10n.t("Types")],
        ["User-Defined Data Types", l10n.t("User-Defined Data Types")],
        ["User-Defined Table Types", l10n.t("User-Defined Table Types")],
        ["XML Schema Collections", l10n.t("XML Schema Collections")],
        ["Sequences", l10n.t("Sequences")],
        ["Service Broker", l10n.t("Service Broker")],
        ["Message Types", l10n.t("Message Types")],
        ["Contracts", l10n.t("Contracts")],
        ["Queues", l10n.t("Queues")],
        ["Services", l10n.t("Services")],
        ["Remote Service Bindings", l10n.t("Remote Service Bindings")],
        ["Broker Priorities", l10n.t("Broker Priorities")],
        ["Storage", l10n.t("Storage")],
        ["Filegroups", l10n.t("Filegroups")],
        ["Full Text Catalogs", l10n.t("Full Text Catalogs")],
        ["Full Text Stop Lists", l10n.t("Full Text Stop Lists")],
        ["Log Files", l10n.t("Log Files")],
        ["Partition Functions", l10n.t("Partition Functions")],
        ["Partition Schemes", l10n.t("Partition Schemes")],
        ["Search Property Lists", l10n.t("Search Property Lists")],
        ["Users", l10n.t("Users")],
        ["Roles", l10n.t("Roles")],
        ["Database Roles", l10n.t("Database Roles")],
        ["Application Roles", l10n.t("Application Roles")],
        ["Schemas", l10n.t("Schemas")],
        ["Asymmetric Keys", l10n.t("Asymmetric Keys")],
        ["Certificates", l10n.t("Certificates")],
        ["Symmetric Keys", l10n.t("Symmetric Keys")],
        ["Database Scoped Credentials", l10n.t("Database Scoped Credentials")],
        ["Database Audit Specifications", l10n.t("Database Audit Specifications")],
        ["Security Policies", l10n.t("Security Policies")],
        ["Always Encrypted Keys", l10n.t("Always Encrypted Keys")],
        ["Column Master Keys", l10n.t("Column Master Keys")],
        ["Column Encryption Keys", l10n.t("Column Encryption Keys")],
    ]);
    private static readonly objectKindLabels = new Map<string, string>([
        ["table", l10n.t("Table")],
        ["view", l10n.t("View")],
        ["procedure", l10n.t("Stored Procedure")],
        ["scalarFunction", l10n.t("Scalar-valued Function")],
        ["tableFunction", l10n.t("Table-valued Function")],
        ["synonym", l10n.t("Synonym")],
    ]);
    private static readonly databaseStateLabels = new Map<string, string>([
        ["RESTORING", l10n.t("restoring")],
        ["RECOVERING", l10n.t("recovering")],
        ["RECOVERY_PENDING", l10n.t("recovery pending")],
        ["SUSPECT", l10n.t("suspect")],
        ["EMERGENCY", l10n.t("emergency")],
        ["OFFLINE", l10n.t("offline")],
        ["COPYING", l10n.t("copying")],
        ["OFFLINE_SECONDARY", l10n.t("offline secondary")],
    ]);

    public static folderLabel(label: string): string {
        return this.folderLabels.get(label) ?? label;
    }

    public static objectKindLabel(kind: string): string {
        return this.objectKindLabels.get(kind) ?? kind;
    }

    public static databaseStateLabel(state: string): string {
        return this.databaseStateLabels.get(state) ?? state;
    }

    public static loading = l10n.t("Loading…");
    public static noItems = l10n.t("No items");
    public static disabled = l10n.t("disabled");
    public static systemDatabases = l10n.t("System Databases");
    public static columns = l10n.t("Columns");
    public static keys = l10n.t("Keys");
    public static foreignKeys = l10n.t("Foreign Keys");
    public static parameters = l10n.t("Parameters");
    public static returnValue = l10n.t("(return value)");
    public static connecting = l10n.t("connecting…");
    public static disconnecting = l10n.t("disconnecting…");
    public static connectionLostDescription = l10n.t("connection lost");
    public static connectError = l10n.t("connect error");
    public static noAccess = l10n.t("no access");
    public static readOnly = l10n.t("read-only");
    public static databaseNoAccess = l10n.t("No access to this database.");
    public static metadataFailed = l10n.t("Metadata failed to load. Refresh to retry.");
    public static metadataLoadFailed = l10n.t("Metadata failed to load.");
    public static permissionDenied = l10n.t("Permission denied.");
    public static unsupportedConnection = l10n.t("Not supported for this connection.");
    public static dataPlaneUnavailable = l10n.t("SQL Data Plane is disabled or unavailable.");
    public static connectionLost = l10n.t("Connection lost. Reconnect from the context menu.");
    public static dataPlaneRequired = l10n.t(
        "Connections (Private Preview) requires the SQL Data Plane. Enable mssql.sqlDataPlane.enabled, then reload.",
    );
    public static noSavedProfiles = l10n.t(
        "No saved connection profiles. Create one with 'MS SQL: Add Connection'.",
    );
    public static connectHint = l10n.t(
        "Use 'Connect' on this profile to browse in Connections (Private Preview).",
    );
    public static savedConnectionNotFound = l10n.t(
        "That connection could not be found in saved connections.",
    );
    public static outputChannelName = l10n.t("MSSQL Connections (Private Preview)");
    public static filterTitle = l10n.t("Filter Connections (Private Preview) Folder");
    public static filterPrompt = l10n.t("Enter text to match object names");
    public static searchTitle = l10n.t("Search Connections (Private Preview)");
    public static searchPrompt = l10n.t("Enter an object name or prefix");
    public static moveConnectionTitle = l10n.t("Move connection to group");
    public static rootGroup = l10n.t("(Root)");
    public static groupNoLongerExists = l10n.t(
        "That connection group no longer exists. Refresh the view.",
    );
    public static filterObjectsPrompt = l10n.t(
        "Objects whose name contains this text remain visible.",
    );
    public static searchNamePrefixPrompt = l10n.t("Name prefix to search for.");
    public static sectionFailed = l10n.t("section failed");
    public static serverCatalogFailed = l10n.t("server catalog failed");
    public static unknownError = l10n.t("unknown error");
    public static profilePreparationFailed = l10n.t("Connection profile preparation failed.");
    public static serverVersion = l10n.t("Server Version");
    public static sameNameDifferences = l10n.t("Differs from same-named connections:");
    public static updatableLedger = l10n.t("(Updatable Ledger)");
    public static appendOnlyLedger = l10n.t("(Append-Only Ledger)");
    public static systemVersioned = l10n.t("(System-Versioned)");
    public static external = l10n.t("(External)");
    public static fileTable = l10n.t("(FileTable)");
    public static history = l10n.t("(History)");
    public static primaryKey = l10n.t("PK");
    public static uniqueKey = l10n.t("UQ");
    public static identity = l10n.t("identity");
    public static computed = l10n.t("computed");
    public static nullValue = l10n.t("null");
    public static notNull = l10n.t("not null");
    public static output = l10n.t("OUTPUT");
    public static outputLowercase = l10n.t("output");
    public static unknown = l10n.t("(unknown)");
    public static notSet = l10n.t("(not set)");
    public static unnamedGroup = l10n.t("Group");
    public static metadataStillLoading = l10n.t(
        "Metadata is still loading. Wait a moment, then try the search again.",
    );
    public static legacyActionUnavailable = l10n.t("This action is not available here.");
    public static legacyActionNotOnThisNode = l10n.t("This action is not available on this node.");
    public static legacyActionNeedsDatabase = l10n.t(
        "This action needs a database. Use a database node.",
    );
    public static legacyActionConnectFirst = l10n.t(
        "Connect this profile in Connections (Private Preview) first.",
    );
    public static legacyNodeNotAdaptable = l10n.t(
        "The selected node cannot be used with this legacy feature.",
    );

    public static couldNotConnect(reason?: string): string {
        return reason
            ? l10n.t("Connections (Private Preview) could not connect: {0}", reason)
            : l10n.t("Connections (Private Preview) could not connect.");
    }
    public static connectingFor(seconds: number): string {
        return l10n.t("connecting… ({0}s)", seconds);
    }
    public static failed(reason: string): string {
        return l10n.t("failed: {0}", reason);
    }
    public static expansionFailed(reason: string): string {
        return l10n.t("Expansion failed: {0}. Refresh to retry.", reason);
    }
    public static connectFailed(reason: string): string {
        return l10n.t("Connect failed: {0}.", reason);
    }
    public static legacyFeatureFailed(reason: string): string {
        return l10n.t(
            "The legacy feature could not run with a Connections (Private Preview) node ({0}). Use Classic Object Explorer for this command.",
            reason,
        );
    }
    public static noFilterMatches(filter: string): string {
        return l10n.t("No matches for filter '{0}'. Use Clear Filters to remove it.", filter);
    }
    public static filterSummary(filter: string, shown: number, total: number): string {
        return l10n.t("Filter: '{0}' ({1} of {2} shown)", filter, shown, total);
    }
    public static noObjectsMatch(term: string): string {
        return l10n.t("No objects match '{0}'.", term);
    }
    public static filterFolderTitle(folder: string): string {
        return l10n.t("Filter {0} by name", folder);
    }
    public static searchDatabaseTitle(database: string): string {
        return l10n.t("Search objects in {0}", database);
    }
    public static searchResultsTitle(term: string): string {
        return l10n.t("Objects matching '{0}' — pick to copy qualified name", term);
    }
    public static folderNotCurrent(folder: string): string {
        return l10n.t(
            "Folder '{0}' is not part of the current layout. Refresh the parent node.",
            folder,
        );
    }
    public static folderUnavailable(folder: string, reason: string): string {
        return l10n.t("{0} unavailable: {1}. Refresh to retry.", folder, reason);
    }
    public static databasesUnavailable(reason: string): string {
        return l10n.t("Databases unavailable: {0}. Refresh to retry.", reason);
    }
    public static metadataSectionFailed(section: string): string {
        return l10n.t("Metadata section '{0}' failed. Refresh to retry.", section);
    }
    public static objectNotFound = l10n.t(
        "Object not found in the current catalog generation. Refresh the parent folder.",
    );
    public static metadataNotValidated(detail: string): string {
        return l10n.t("Metadata not validated — {0} (refresh to retry).", detail);
    }
    public static databaseAccessMayHaveChanged = l10n.t("database access may have changed");
    public static permissionsMayHaveChanged = l10n.t("permissions may have changed");
    public static usingLastKnownCatalog = l10n.t("using last known catalog");
}

export class ConnectionDialog {
    public static connectionDialog = l10n.t("Connection Dialog");
    public static microsoftAccount = l10n.t("Microsoft Account");
    public static microsoftAccountIsRequired = l10n.t("Microsoft Account is required");
    public static selectAnAccount = l10n.t("Select an account");
    public static addAccount = l10n.t("Add account");
    public static savePassword = l10n.t("Save Password");
    public static tenantId = l10n.t("Tenant ID");
    public static selectATenant = l10n.t("Select a tenant");
    public static tenantIdIsRequired = l10n.t("Tenant ID is required");
    public static profileName = l10n.t("Profile Name");
    public static profileNamePlaceholder = l10n.t("Enter profile name");
    public static profileNameTooltip = l10n.t(
        "[Optional] Enter a display name for this connection profile",
    );
    public static connectionGroup = l10n.t("Connection Group");
    public static serverIsRequired = l10n.t("Server is required");
    public static usernameIsRequired = l10n.t("User name is required");
    public static connectionString = l10n.t("Connection String");
    public static connectionStringIsRequired = l10n.t("Connection string is required");
    public static signIn = l10n.t("Sign in");
    public static additionalParameters = l10n.t("Additional parameters");
    public static connect = l10n.t("Connect");
    public static default = l10n.t("<Default>");
    public static entraDefaultAuthTooltip = l10n.t(
        "Automatically selects an available Microsoft Entra ID identity from providers installed on your system. Click the info icon to learn more.",
    );
    public static entraMfaAuthTooltip = l10n.t(
        "Sign in with your Microsoft Entra ID account, including accounts with multi-factor authentication. Click the info icon to learn more.",
    );
    public static entraServicePrincipalAuthTooltip = l10n.t(
        "Authenticate using a Microsoft Entra service principal. Enter the Application (client) ID as the user name and the client secret as the password. Click the info icon to learn more.",
    );
    public static kerberosAuthTooltip = l10n.t(
        "Kerberos must be configured to use Windows Authentication on macOS and Linux. Click the info icon to learn more.",
    );
    public static applicationClientId = l10n.t("Application (Client) ID");
    public static applicationClientIdTooltip = l10n.t(
        "The Application (Client) ID of your Microsoft Entra app registration.",
    );
    public static clientSecret = l10n.t("Client Secret");
    public static clientSecretTooltip = l10n.t(
        "The client secret for your Microsoft Entra app registration.",
    );
    public static applicationClientIdIsRequired = l10n.t("Application (Client) ID is required.");
    public static clientSecretIsRequired = l10n.t("Client secret is required.");
    public static saveSecret = l10n.t("Save Secret");
    public static createConnectionGroup = l10n.t("+ Create Connection Group");
    public static selectConnectionGroup = l10n.t("Select a connection group");
    public static searchConnectionGroups = l10n.t("Search connection groups");

    public static errorLoadingAzureDatabases(subscriptionName: string, subscriptionId: string) {
        return l10n.t({
            message:
                "Error loading Azure databases for subscription {0} ({1}).  Confirm that you have permission.",
            args: [subscriptionName, subscriptionId],
            comment: ["{0} is the subscription name", "{1} is the subscription id"],
        });
    }
    public static deleteTheSavedConnection = (connectionName: string) => {
        return l10n.t({
            message: "delete the saved connection: {0}?",
            args: [connectionName],
            comment: ["{0} is the connection name"],
        });
    };
    public static multipleMatchingTokensError(accountDisplayName?: string, tenantId?: string) {
        if (!accountDisplayName || !tenantId) {
            return l10n.t(
                "Authentication error for account. Resolving this requires clearing your token cache, which will sign you out of all connected accounts.",
            );
        }
        return l10n.t({
            message:
                "Authentication error for account '{0}' (tenant '{1}'). Resolving this requires clearing your token cache, which will sign you out of all connected accounts.",
            args: [accountDisplayName, tenantId],
            comment: ["{0} is the account display name", "{1} is the tenant id"],
        });
    }
    public static clearCacheAndRefreshToken = l10n.t("Clear cache and refresh token");
    public static clearTokenCache = l10n.t("Clear token cache");
    public static tokenRefreshedSuccessfully = l10n.t("Token refreshed successfully.");

    public static unableToAcquireValidToken(expiresOn: string, currentTime: string) {
        return l10n.t({
            message: "Unable to acquire a valid token. (expires: {0}, but is currently {1})",
            args: [expiresOn, currentTime],
            comment: ["{0} is the token expiration time", "{1} is the current time"],
        });
    }
    public static errorRefreshingToken(errorMessage: string) {
        return l10n.t({
            message: "Error refreshing token; you may need to sign out and sign back in: {0}",
            args: [errorMessage],
            comment: ["{0} is the error message"],
        });
    }
    public static errorValidatingEntraToken(errorMessage: string) {
        return l10n.t({
            message:
                "Error validating Entra authentication token; you may need to refresh your token: {0}",
            args: [errorMessage],
            comment: ["{0} is the error message"],
        });
    }

    public static noWorkspacesFound = l10n.t(
        "No workspaces found. Please change Fabric account or tenant to view available workspaces.",
    );

    public static noSubscriptionsFound = l10n.t(
        "No subscriptions found. Please change Azure account or tenant to view available subscriptions.",
    );

    public static selectDatabase = l10n.t("Select a database");
    public static userDatabasesGroup = l10n.t("User databases");
    public static systemDatabasesGroup = l10n.t("System databases");
    public static unableToLoadDatabaseList(errorMessage: string) {
        return l10n.t({
            message:
                "Unable to load database list from server: {0} You may enter the database name directly.",
            args: [errorMessage],
            comment: ["{0} is the connection error message"],
        });
    }

    public static unsupportedAuthType(authenticationType: string) {
        return l10n.t({
            message:
                "Unsupported authentication type in connection string: {0}. Only SQL Login, Integrated, Azure MFA, and Active Directory Default authentication are supported.",
            args: [authenticationType],
            comment: ["{0} is the authentication type"],
        });
    }
}

export class FirewallRule {
    public static addFirewallRule = l10n.t("Add Firewall Rule");
    public static addFirewallRuleToServer = (serverName: string) => {
        return l10n.t({
            message: "Add Firewall Rule to {0}",
            args: [serverName],
            comment: ["{0} is the server name"],
        });
    };
}

export class DatabaseHub {
    public static findingResource = l10n.t("Finding this resource in Database Hub...");
    public static learnHowToConnectToArc = l10n.t("Learn how to connect to Arc");
    public static openDatabaseHub = l10n.t("Open Database Hub");
    public static notInDatabaseHub = l10n.t(
        "Database Hub doesn't track this kind of server or database.",
    );
    public static arcNotRegistered(serverName: string): string {
        return l10n.t({
            message:
                "'{0}' isn't connected to Azure Arc, so Database Hub can't show it. Connect it to Azure Arc to review its findings in Database Hub.",
            args: [serverName],
            comment: ["{0} is the name of a SQL Server machine"],
        });
    }
}

export class Azure {
    public static unexpectedSqlTokenAudience = l10n.t(
        "The requested token audience does not match the configured SQL resource or the selected Dataverse organization.",
    );
    public static systemDatabaseNotInFabricDatabaseHub(databaseName: string): string {
        return l10n.t({
            message: "'{0}' is a system database, so it isn't tracked in the Fabric Database Hub.",
            args: [databaseName],
            comment: ["{0} is the name of the system database, such as 'master'"],
        });
    }

    public static unableToAcquireEntraTokenFromVsCode(accountDisplayName: string): string {
        return l10n.t({
            message:
                "Unable to acquire a Microsoft Entra token from VS Code for the selected account: {0}",
            args: [accountDisplayName],
            comment: ["{0} is the account label or ID"],
        });
    }

    public static noResourceConfiguredForCurrentCloud(
        resourceType: string,
        cloudName: string,
    ): string {
        return l10n.t({
            message:
                "No resource of type '{0}' is configured for the current cloud '{1}'. Please update your Azure account settings.",
            args: [resourceType, cloudName],
            comment: ["{0} is the resource type", "{1} is the display name of the current cloud"],
        });
    }

    public static accountNotFound(accountDisplayName: string): string {
        return l10n.t({
            message:
                "Azure account '{0}' was not found. Sign in with the correct account or select a different one.",
            args: [accountDisplayName],
            comment: ["{0} is the display name or ID of the Azure account that was not found"],
        });
    }

    public static errorSigningIntoAzure(errorMessage: string): string {
        return l10n.t({
            message: "Error signing into Azure: {0}",
            args: [errorMessage],
            comment: ["{0} is the error message"],
        });
    }

    public static errorLoadingAzureAccountInfoForTenantId = (tenantId: string) => {
        return l10n.t({
            message: "Error loading Azure account information for tenant ID '{0}'",
            args: [tenantId],
            comment: ["{0} is the tenant ID"],
        });
    };

    public static errorCreatingFirewallRule = (ruleInfo: string, error: string) => {
        return l10n.t({
            message:
                "Error creating firewall rule {0}.  Check your Azure account settings and try again.  Error: {1}",
            args: [ruleInfo, error],
            comment: [
                "{0} is the rule info in format 'name (startIp - endIp)'",
                "{1} is the error message",
            ],
        });
    };

    public static unableToLocateSqlServer = (serverName: string) => {
        return l10n.t({
            message: "Unable to locate Azure SQL server '{0}' in the selected Azure account.",
            args: [serverName],
            comment: ["{0} is the server name"],
        });
    };

    public static failedToGetTenantForAccount = (tenantId: string, accountName: string) => {
        return l10n.t({
            message: "Failed to get tenant '{0}' for account '{1}'.",
            args: [tenantId, accountName],
            comment: ["{0} is the tenant id", "{1} is the account name"],
        });
    };

    public static PublicCloud = l10n.t("Azure (Public)");
    public static USGovernmentCloud = l10n.t("Azure (US Government)");
    public static ChinaCloud = l10n.t("Azure (China)");

    public static customCloudNotConfigured = (missingSetting: string) => {
        return l10n.t(
            "The custom cloud choice is not configured. Please configure the setting `{0}`.",
            missingSetting,
        );
    };
}

export class Fabric {
    public static failedToGetWorkspacesForTenant = (
        tenantName: string,
        tenantId: string,
        errorMessage?: string,
    ) => {
        if (errorMessage) {
            return l10n.t({
                message: "Failed to get Fabric workspaces for tenant '{0} ({1})': {2}",
                args: [tenantName, tenantId, errorMessage],
                comment: [
                    "{0} is the tenant name",
                    "{1} is the tenant id",
                    "{2} is the error message",
                ],
            });
        } else {
            return l10n.t({
                message: "Failed to get Fabric workspaces for tenant '{0} ({1})'.",
                args: [tenantName, tenantId],
                comment: ["{0} is the tenant name", "{1} is the tenant id"],
            });
        }
    };

    public static listingCapacitiesForTenant = (tenantId: string) => {
        return l10n.t({
            message: "Listing Fabric capacities for tenant '{0}'",
            args: [tenantId],
            comment: ["{0} is the tenant ID"],
        });
    };

    public static listingWorkspacesForTenant = (tenantId: string) => {
        return l10n.t({
            message: "Listing Fabric workspaces for tenant '{0}'",
            args: [tenantId],
            comment: ["{0} is the tenant ID"],
        });
    };

    public static gettingWorkspace = (workspaceId: string) => {
        return l10n.t({
            message: "Getting Fabric workspace '{0}'",
            args: [workspaceId],
            comment: ["{0} is the workspace ID"],
        });
    };

    public static listingSqlDatabasesForWorkspace = (workspaceId: string) => {
        return l10n.t({
            message: "Listing Fabric SQL Databases for workspace '{0}'",
            args: [workspaceId],
            comment: ["{0} is the workspace ID"],
        });
    };

    public static listingSqlEndpointsForWorkspace = (workspaceId: string) => {
        return l10n.t({
            message: "Listing Fabric SQL Endpoints for workspace '{0}'",
            args: [workspaceId],
            comment: ["{0} is the workspace ID"],
        });
    };

    public static listingWarehousesForWorkspace = (workspaceId: string) => {
        return l10n.t({
            message: "Listing Fabric Warehouses for workspace '{0}'",
            args: [workspaceId],
            comment: ["{0} is the workspace ID"],
        });
    };

    public static gettingConnectionStringForSqlEndpoint = (
        sqlEndpointId: string,
        workspaceId: string,
    ) => {
        return l10n.t({
            message: "Getting connection string for SQL Endpoint '{0}' in workspace '{1}'",
            args: [sqlEndpointId, workspaceId],
            comment: ["{0} is the SQL endpoint ID", "{1} is the workspace ID"],
        });
    };

    public static createWorkspaceWithCapacity = (capacityId: string) => {
        return l10n.t({
            message: "Creating workspace with capacity {0}",
            args: [capacityId],
            comment: ["{0} is the capacity ID"],
        });
    };

    public static createSqlDatabaseForWorkspace = (workspaceId: string) => {
        return l10n.t({
            message: "Creating SQL Database for workspace {0}",
            args: [workspaceId],
            comment: ["{0} is the workspace ID"],
        });
    };

    public static listingRoleAssignmentsForWorkspace = (workspaceId: string) => {
        return l10n.t({
            message: "Listing role assignments for workspace '${workspaceId}'",
            args: [workspaceId],
            comment: ["{0} is the workspace ID"],
        });
    };

    public static gettingFabricDatabase = (databaseId: string) => {
        return l10n.t({
            message: "Getting Fabric database '{0}'",
            args: [databaseId],
            comment: ["{0} is the database ID"],
        });
    };

    public static fabricApiError = (resultCode: string, resultMessage: string) => {
        return l10n.t({
            message: "Fabric API error occurred ({0}): {1}",
            args: [resultCode, resultMessage],
            comment: ["{0} is the error code", "{1} is the error message"],
        });
    };

    public static fabricLongRunningApiError = (resultCode: string, error: string) => {
        return l10n.t({
            message: "Fabric long-running API error with error code '{0}': {1}",
            args: [resultCode, error],
            comment: ["{0} is the error code", "{1} is the error message"],
        });
    };

    public static fabricLongRunningApiMissingLocation = l10n.t(
        "Fabric long-running operation response did not include a location header.",
    );

    public static fabricAccount = l10n.t("Fabric Account");
    public static fabricAccountIsRequired = l10n.t("Fabric Account is required");
    public static workspace = l10n.t("Workspace");
    public static selectAWorkspace = l10n.t("Select a Workspace");
    public static searchWorkspaces = l10n.t("Search Workspaces");
    public static workspaceIsRequired = l10n.t("Workspace is required");
    public static insufficientWorkspacePermissions = l10n.t("Insufficient Workspace Permissions");

    public static fabricNotSupportedInCloud = (cloudName: string, settingName: string) => {
        return l10n.t({
            message:
                "Fabric is not supported in the current cloud ({0}).  Ensure setting '{1}' is configured correctly.",
            args: [cloudName, settingName],
            comment: ["{0} is the cloud name", "{1} is the setting name"],
        });
    };
}

export class Accounts {
    static entraAccountNotAvailableThroughMsal(
        accountDisplayName: string,
        tenantId?: string,
    ): string {
        if (tenantId === undefined || tenantId === "") {
            return l10n.t({
                message:
                    "The selected profile authenticates using Entra ID '{0}' but that account is not signed into the MSSQL extension. Edit the connection or sign into MSSQL with that account to connect.",
                args: [accountDisplayName],
                comment: ["{0} is the account ID or label"],
            });
        } else {
            return l10n.t({
                message:
                    "The selected profile authenticates using Entra ID '{0}' on tenant '{1}', but that account is not signed into the MSSQL extension. Edit the connection or sign into MSSQL with that account to connect.",
                args: [accountDisplayName, tenantId],
                comment: ["{0} is the account ID or label", "{1} is the tenant ID"],
            });
        }
    }
    static accountNotAvailableThroughVsCode(accountDisplayName: string, tenantId?: string): string {
        if (tenantId === undefined || tenantId === "") {
            return l10n.t({
                message:
                    "The selected profile authenticates using Entra ID '{0}', but that account is not available through VS Code sign-in. Edit the connection or sign into VS Code with that account to connect.",
                args: [accountDisplayName],
                comment: ["{0} is the account ID or label"],
            });
        } else {
            return l10n.t({
                message:
                    "The selected profile authenticates using Entra ID '{0}' on tenant '{1}', but that account is not available through VS Code sign-in. Edit the connection or sign into VS Code with that account to connect.",
                args: [accountDisplayName, tenantId],
                comment: ["{0} is the account ID or label", "{1} is the tenant ID"],
            });
        }
    }
    public static invalidEntraAccountsRemoved = (numRemoved: number) => {
        return l10n.t({
            message:
                "{0} invalid Entra accounts have been removed; you may need to run `MS SQL: Clear Microsoft Entra account token cache` and log in again.",
            args: [numRemoved],
            comment: ["{0} is the number of invalid accounts that have been removed"],
        });
    };
    public static clearedEntraTokenCache = l10n.t("Entra token cache cleared successfully.");
}

export class AzureSqlDatabase {
    public static azureAccount = l10n.t("Azure Account");
    public static azureAccountIsRequired = l10n.t("Azure Account is required");
    public static subscription = l10n.t("Subscription");
    public static selectASubscription = l10n.t("Select a subscription");
    public static subscriptionIsRequired = l10n.t("Subscription is required");
    public static resourceGroup = l10n.t("Resource Group");
    public static selectAResourceGroup = l10n.t("Select a resource group");
    public static resourceGroupIsRequired = l10n.t("Resource Group is required");
    public static databaseName = l10n.t("Database Name");
    public static enterDatabaseName = l10n.t("Enter database name");
    public static databaseNameIsRequired = l10n.t("Database Name is required");
    public static noAzureAccountsFound = l10n.t("No Azure accounts found");
    public static noTenantsFound = l10n.t("No tenants found");
    public static noSubscriptionsFound = l10n.t("No subscriptions found");
    public static noResourceGroupsFound = l10n.t("No resource groups found");
    public static server = l10n.t("Server");
    public static selectAServer = l10n.t("Select a server");
    public static serverIsRequired = l10n.t("SQL Server is required");
    public static noServersFound = l10n.t("No servers found");
    public static connectionFailed = l10n.t("Connection failed");
    public static firewallRuleCreationFailed = (error: string) =>
        l10n.t({
            message: "Failed to create firewall rule: {0}",
            args: [error],
            comment: ["{0} is the error message"],
        });
    public static clientIpDetectionFailed = l10n.t(
        "Could not detect your client IP address. Please add a firewall rule manually in the Azure portal.",
    );
    public static createNew = l10n.t("Create New");
    public static enterResourceGroupName = l10n.t("Enter a name for the new resource group");
    public static selectLocation = l10n.t("Select a location for the resource group");
    public static resourceGroupNameIsRequired = l10n.t("Resource group name is required");
    public static creating = l10n.t("Creating...");
    public static enterServerName = l10n.t("Enter a name for the new server");
    public static serverNameIsRequired = l10n.t("Server name is required");
    public static creatingServer = l10n.t("Creating server...");
    public static authenticationType = l10n.t("Authentication Type");
    public static sqlLogin = l10n.t("SQL Authentication");
    public static azureMFA = l10n.t("Microsoft Entra ID");
    public static azureMFAAndUser = l10n.t("Both");
    public static userName = l10n.t("Username");
    public static enterUserName = l10n.t("Enter username");
    public static password = l10n.t("Password");
    public static enterPassword = l10n.t("Enter password");
    public static savePassword = l10n.t("Save password");
    public static userNameIsRequired = l10n.t("Username is required");
    public static passwordIsRequired = l10n.t("Password is required");
    public static dataSource = l10n.t("Data Source");
    public static selectDataSource = l10n.t("Select a data source");
    public static noDataSource = l10n.t("None (empty database)");
    public static collation = l10n.t("Collation");
    public static selectCollation = l10n.t("Select a collation");
    public static loadingCollations = l10n.t("Loading collations...");
    public static enableAlwaysEncrypted = l10n.t("Always Encrypted");
    public static maintenanceWindow = l10n.t("Maintenance Window");
    public static selectMaintenanceWindow = l10n.t("Select a maintenance window");
    public static loadingMaintenanceConfigs = l10n.t("Loading maintenance windows...");
    public static serverTooltipMFA = l10n.t(
        "This server only supports Microsoft Entra ID authentication.",
    );
    public static databaseTooltipMFA = l10n.t(
        "Use Microsoft Entra ID authentication to provision and connect to this database.",
    );
    public static serverTooltipMFAAndUser = l10n.t(
        "This server supports Microsoft Entra ID and SQL Authentication.",
    );
    public static databaseTooltipMFAAndUser = l10n.t(
        "Connect using either Microsoft Entra ID or SQL Authentication.",
    );
    public static userNameTooltip = l10n.t("[Read-only] Pre-filled from the server properties.");
    public static serverTooltipSqlLogin = l10n.t("This server only supports SQL Authentication.");
    public static databaseTooltipSqlLogin = l10n.t(
        "Use SQL Authentication with a valid username and password.",
    );
    public static serverAuthTypeUnknown = l10n.t(
        "Unable to determine the server authentication type.",
    );
    public static maxVcores = l10n.t("Max vCores");
    public static selectMaxVcores = l10n.t("Select Max vCores");
    public static provisioningTaskSucceeded = (databaseName: string) =>
        l10n.t({
            message: "Azure SQL database '{0}' was provisioned successfully.",
            args: [databaseName],
            comment: ["{0} is the database name"],
        });
    public static provisioningTaskFailed = (databaseName: string, error: string) =>
        l10n.t({
            message: "Failed to provision Azure SQL database '{0}': {1}",
            args: [databaseName, error],
            comment: ["{0} is the database name", "{1} is the error message"],
        });
}

export class FabricProvisioning {
    public static databaseName = l10n.t("Database Name");
    public static enterDatabaseName = l10n.t("Enter Database Name");
    public static databaseNameIsRequired = l10n.t("Database Name is required");
    public static databaseDescription = l10n.t("Database Description");
    public static enterDatabaseDescription = l10n.t("Enter Database Description");
    public static workspacePermissionsError = l10n.t(
        "Please select a workspace where you have sufficient permissions (Contributor or higher)",
    );
    public static databaseNameError = l10n.t(
        "This database name is already in use. Please choose a different name.",
    );
    public static provisioningTaskSucceeded = (databaseName: string) =>
        l10n.t({
            message: "Fabric SQL database '{0}' was provisioned successfully.",
            args: [databaseName],
            comment: ["{0} is the database name"],
        });
    public static provisioningTaskFailed = (databaseName: string, error: string) =>
        l10n.t({
            message: "Failed to provision Fabric SQL database '{0}': {1}",
            args: [databaseName, error],
            comment: ["{0} is the database name", "{1} is the error message"],
        });
}

export class QueryResult {
    public static nonNumericSelectionSummary = (
        count: number,
        distinctCount: number,
        nullCount: number,
    ) =>
        l10n.t({
            message: "Count: {0}  Distinct Count: {1}  Null Count: {2}",
            args: [count, distinctCount, nullCount],
            comment: ["{0} is the count, {1} is the distinct count, and {2} is the null count"],
        });
    public static numericSelectionSummary = (average: string, count: number, sum: number) =>
        l10n.t({
            message: "Average: {0}  Count: {1}  Sum: {2}",
            args: [average, count, sum],
            comment: ["{0} is the average, {1} is the count, {2} is the sum"],
        });
    public static numericSelectionSummaryTooltip = (
        average: string,
        count: number,
        distinctCount: number,
        max: number,
        min: number,
        nullCount: number,
        sum: number,
    ) => {
        return [
            l10n.t({
                message: "Average: {0}",
                args: [average],
                comment: ["{0} is the average"],
            }),
            l10n.t({
                message: "Count: {0}",
                args: [count],
                comment: ["{0} is the count"],
            }),
            l10n.t({
                message: "Distinct Count: {0}",
                args: [distinctCount],
                comment: ["{0} is the distinct count"],
            }),
            l10n.t({
                message: "Max: {0}",
                args: [max],
                comment: ["{0} is the max"],
            }),
            l10n.t({
                message: "Min: {0}",
                args: [min],
                comment: ["{0} is the min"],
            }),
            l10n.t({
                message: "Null Count: {0}",
                args: [nullCount],
                comment: ["{0} is the null count"],
            }),
            l10n.t({
                message: "Sum: {0}",
                args: [sum],
                comment: ["{0} is the sum"],
            }),
        ].join(os.EOL);
    };
    public static nonNumericSelectionSummaryTooltip = (
        count: number,
        distinctCount: number,
        nullCount: number,
    ) => {
        return [
            l10n.t({
                message: "Count: {0}",
                args: [count],
                comment: ["{0} is the count"],
            }),
            l10n.t({
                message: "Distinct Count: {0}",
                args: [distinctCount],
                comment: ["{0} is the distinct count"],
            }),
            l10n.t({
                message: "Null Count: {0}",
                args: [nullCount],
                comment: ["{0} is the null count"],
            }),
        ].join(os.EOL);
    };
    public static copyError = (error: string) =>
        l10n.t({
            message: "An error occurred while copying results: {0}",
            args: [error],
            comment: ["{0} is the error message"],
        });
    public static summaryFetchConfirmation = (numRows: number) =>
        l10n.t({
            message: "{0} rows selected, click to load summary",
            args: [numRows],
            comment: ["{0} is the number of rows to fetch summary statistics for"],
        });
    public static clickToFetchSummary = l10n.t("Click to load summary");
    public static summaryLoadingProgress = (totalRows: number) => {
        return l10n.t({
            message: `Loading summary for {0} rows (Click to cancel)`,
            args: [totalRows],
            comment: ["{0} is the total number of rows"],
        });
    };
    public static clickToCancelLoadingSummary = l10n.t("Click to cancel loading summary");
    public static summaryLoadingCanceled = l10n.t("Summary loading canceled");
    public static summaryLoadingCanceledTooltip = l10n.t("Summary loading was canceled by user");
    public static errorLoadingSummary = l10n.t("Error loading summary");
    public static errorLoadingSummaryTooltip = (error: string) =>
        l10n.t({
            message: "Error loading summary: {0}",
            args: [error],
            comment: ["{0} is the error message"],
        });
    public static getRowsError = (error: string) =>
        l10n.t({
            message: "An error occurred while retrieving rows: {0}",
            args: [error],
            comment: ["{0} is the error message"],
        });
    public static queryResultPanelFailedToLoad = l10n.t(
        "The query results panel failed to load. Please try running the query again.",
    );
}

export class AzureSqlContainer {
    public static selectPfxFile = l10n.t("Select PFX file");
    public static pfxFiles = l10n.t("PFX files");
    public static invalidAuthenticationType = l10n.t("Select a supported authentication type.");
    public static selectEntraAccount = l10n.t("Select a Microsoft Entra account.");
    public static invalidApplicationClientId = l10n.t("Enter a valid application (client) ID.");
    public static pfxFileRequired = l10n.t("Select an existing, readable local PFX file.");
    public static invalidEntraAdministrator = l10n.t(
        "Unable to determine the selected Microsoft account's administrator identity in this tenant. Sign in to the tenant and try again.",
    );
    public static servicePrincipalClientSecretRequired = l10n.t(
        "Enter the client secret for the selected app registration.",
    );
    public static invalidProvisioningStep = l10n.t(
        "This container provisioning step is not supported.",
    );
    public static provisioningTask = l10n.t("Provisioning Azure SQL Database container");
    public static invalidPort = l10n.t("Enter a port number between 1 and 65535.");
    public static portInUse = l10n.t("This port is already in use. Choose a different port.");
    public static portDetectionFailed = l10n.t(
        "Unable to find an available container port. Check that Docker is running and try again.",
    );
    public static invalidContainerName = l10n.t(
        "Container names must start with a letter or number and contain only letters, numbers, underscores, periods, or hyphens.",
    );
    public static invalidHostname = l10n.t("Enter a valid hostname.");
    public static acceptTerms = l10n.t("Accept the terms and conditions to continue.");
    public static selectConnectionGroup = l10n.t("Select a connection group.");
    public static pullImageFailed = l10n.t(
        "Failed to pull the Azure SQL Database container image. Sign in to the private registry with your preview credentials, then retry.",
    );
    public static createContainerFailed = l10n.t(
        "Failed to create and start the Azure SQL Database container.",
    );
    public static containerNotReady = l10n.t(
        "The Azure SQL Database container did not become ready for connections within five minutes.",
    );
    public static unknownContainerEngine = (engine: string) =>
        l10n.t("Unknown container engine: {0}", engine);
    public static invalidContainerState = (engine: string) =>
        l10n.t("Could not read the container state from {0}.", engine);
    public static connectContainerFailed = l10n.t(
        "The container started, but the extension could not create its database connection.",
    );
    public static provisioningTaskSucceeded = (containerName: string) =>
        l10n.t({
            message: "Azure SQL Database container '{0}' was provisioned successfully.",
            args: [containerName],
            comment: ["{0} is the container name"],
        });
    public static provisioningTaskFailed = (containerName: string, error: string) =>
        l10n.t({
            message: "Failed to provision Azure SQL Database container '{0}': {1}",
            args: [containerName, error],
            comment: ["{0} is the container name", "{1} is the error message"],
        });
    public static provisioningTaskCanceled = (containerName: string) =>
        l10n.t({
            message: "Provisioning Azure SQL Database container '{0}' was canceled.",
            args: [containerName],
            comment: ["{0} is the container name"],
        });
    public static pullingContainerImage = l10n.t("Pulling container image");
    public static creatingContainer = l10n.t("Creating container");
    public static settingUpContainer = l10n.t("Setting up container");
    public static connectingToContainer = l10n.t("Connecting to container");
}

export class LocalContainers {
    public static stoppedContainerSucessfully = (name: string) =>
        l10n.t({
            message: "{0} stopped successfully.",
            args: [name],
            comment: ["{0} stopped successfully."],
        });
    public static failStopContainer = (name: string) =>
        l10n.t({
            message: "Failed to stop {0}.",
            args: [name],
            comment: ["Failed to stop {0}."],
        });
    public static startedContainerSucessfully = (name: string) =>
        l10n.t({
            message: "{0} started successfully.",
            args: [name],
            comment: ["{0} started successfully."],
        });
    public static startingContainer = (name: string) =>
        l10n.t({
            message: "Starting {0}...",
            args: [name],
            comment: ["{0} is the container name"],
        });
    public static failStartContainer = (name: string) =>
        l10n.t({
            message: "Failed to start {0}.",
            args: [name],
            comment: ["Failed to start {0}."],
        });
    public static deletedContainerSucessfully = (name: string) =>
        l10n.t({
            message: "{0} deleted successfully.",
            args: [name],
            comment: ["{0} deleted successfully."],
        });
    public static failDeleteContainer = (name: string) =>
        l10n.t({
            message: "Failed to delete {0}.",
            args: [name],
            comment: ["Failed to delete {0}."],
        });
    public static selectImage = l10n.t("Select image");
    public static selectImageTooltip = l10n.t("Select the SQL Server Container Image");
    public static sqlServerVersionImage = (version: string) =>
        l10n.t({
            message: "SQL Server {0} - latest",
            args: [version],
            comment: ["{0} is the SQL Server version"],
        });
    public static sqlServerPasswordTooltip = l10n.t("SQL Server Container SA Password");
    public static pleaseChooseUniqueProfileName = l10n.t(
        "Please choose a unique name for the profile",
    );
    public static containerName = l10n.t("Container Name");
    public static containerNameTooltip = l10n.t(
        "Choose a name for the SQL Server Docker Container",
    );
    public static pleaseChooseUniqueContainerName = l10n.t(
        "Please choose a unique name for the container",
    );
    public static port = l10n.t("Port");
    public static portTooltip = l10n.t("Choose a port to host the SQL Server Docker Container");
    public static pleaseChooseUnusedPort = l10n.t(
        "Please make sure the port is a number, and choose a port that is not in use",
    );
    public static hostname = l10n.t("Hostname");
    public static hostnameTooltip = l10n.t("Choose a hostname for the container");
    public static termsAndConditions = l10n.t("Terms & Conditions");
    public static acceptSqlServerEulaTooltip = l10n.t(
        "Accept the SQL Server EULA to deploy a SQL Server Docker container",
    );
    public static acceptSqlServerEula = l10n.t("Please Accept the SQL Server EULA");
    public static dockerInstallHeader = l10n.t("Checking if Docker is installed");
    public static dockerInstallBody = l10n.t("Checking if Docker is installed on your machine");
    public static dockerInstallError = l10n.t(
        "Docker is not installed or not in PATH. Please install Docker Desktop and try again.",
    );
    public static startDockerHeader = l10n.t("Checking if Docker is started");
    public static startDockerBody = l10n.t(
        "Checking if Docker is running on your machine. If not, we'll start it for you.",
    );
    public static dockerError = l10n.t(
        "Error running Docker commands. Please make sure Docker is running.",
    );
    public static startDockerEngineHeader = l10n.t("Checking Docker Engine Configuration");
    public static startDockerEngineBody = l10n.t(
        "Checking if the Docker Engine is configured correctly on your machine.",
    );
    public static pullImageHeader = l10n.t("Pulling SQL Server Image");
    public static pullImageBody = l10n.t(
        "Pulling the SQL Server container image. This might take a few minutes depending on your internet connection.",
    );

    public static creatingContainerHeader = l10n.t("Creating Container");
    public static creatingContainerBody = l10n.t("Creating and starting your SQL Server container");
    public static settingUpContainerHeader = l10n.t("Setting up container");
    public static settingUpContainerBody = l10n.t("Readying container for connections.");
    public static connectingToContainerHeader = l10n.t("Connecting to Container");
    public static connectingToContainerBody = l10n.t(
        "Connecting to your SQL Server Docker container",
    );
    public static provisioningTaskSucceeded = (containerName: string) =>
        l10n.t({
            message: "SQL Server container '{0}' was provisioned successfully.",
            args: [containerName],
            comment: ["{0} is the container name"],
        });
    public static provisioningTaskFailed = (containerName: string, error: string) =>
        l10n.t({
            message: "Failed to provision SQL Server container '{0}': {1}",
            args: [containerName, error],
            comment: ["{0} is the container name", "{1} is the error message"],
        });
    public static passwordLengthError = l10n.t("Please make your password 8-128 characters long.");
    public static passwordComplexityError = l10n.t(
        "Your password must contain characters from at least three of the following categories: uppercase letters, lowercase letters, numbers (0-9), and special characters (!, $, #, %, etc.).",
    );
    public static pullSqlServerContainerImageError = l10n.t(
        "Failed to pull SQL Server image. Please check your network connection and try again.",
    );
    public static unsupportedDockerPlatformError = (platform: string) =>
        l10n.t({
            message: "Unsupported platform for Docker: {0}",
            args: [platform],
            comment: ["{0} is the platform name of the machine"],
        });
    public static unsupportedDockerArchitectureError = (architecture: string) =>
        l10n.t({
            message: "Unsupported architecture for Docker: {0}",
            args: [architecture],
            comment: ["{0} is the architecture name of the machine"],
        });
    public static rosettaError = l10n.t(
        'Rosetta is required to run SQL Server container images on Apple Silicon. Enable "Use Rosetta for x86_64/amd64 emulation on Apple Silicon" in Docker Desktop > Settings > General.',
    );
    public static windowsContainersError = l10n.t(
        "SQL Server does not support Windows containers. Please switch to Linux containers in Docker Desktop settings.",
    );
    public static linuxDockerPermissionsError = l10n.t(
        "Docker requires root permissions to run. Please run Docker with sudo or add your user to the docker group using sudo usermod -aG docker $USER. Then, reboot your machine and retry.",
    );
    public static dockerSocketPermissionError = l10n.t(
        "Cannot access the Docker socket. Your user may not be in the 'docker' group, or VS Code was started before group membership took effect. Run 'sudo usermod -aG docker $USER' and then log out and back in (or reboot) before relaunching VS Code.",
    );
    public static dockerFailedToStartWithinTimeout = l10n.t(
        "Docker failed to start within the timeout period. Please manually start Docker and try again.",
    );
    public static containerFailedToStartWithinTimeout = l10n.t(
        "Container failed to start within the timeout period. Please wait a few minutes and try again.",
    );
    public static dockerDesktopPathError = l10n.t(
        "We can't find where Docker Desktop is located on your machine. Please manually start Docker Desktop and try again.",
    );
    public static installDocker = l10n.t("Install Docker");
    public static msgCreateLocalSqlContainer = l10n.t("Create Local SQL Container");
    public static startingDockerLoadingLabel = l10n.t("Starting Docker...");
    public static startingContainerLoadingLabel = l10n.t("Starting Container...");
    public static readyingContainerLoadingLabel = l10n.t("Readying container for connections...");
    public static stoppingContainerLoadingLabel = l10n.t("Stopping Container...");
    public static deletingContainerLoadingLabel = l10n.t("Deleting Container...");
    public static deleteContainerConfirmation = (containerName: string) => {
        return l10n.t({
            message:
                "Are you sure you want to delete the container '{0}'?\n\nThis will remove both the container and its connection from VS Code.",
            args: [containerName],
            comment: ["{0} is the container name"],
        });
    };
    public static deleteSharedContainerConfirmation = (
        containerName: string,
        connectionDisplayNames: string[],
    ) => {
        return l10n.t({
            message:
                "The container '{0}' is also used by other saved connections:\n{1}\n\nDeleting it will remove both the container and this connection from VS Code, and the other connections will stop working.\n\nAre you sure you want to continue?",
            args: [containerName, connectionDisplayNames.map((n) => `· ${n}`).join(os.EOL)],
            comment: ["{0} is the container name", "{1} is the list of connection display names"],
        });
    };
    public static configureLinuxContainers = l10n.t("Configure Linux containers");
    public static configureRosetta = l10n.t("Configure Rosetta in Docker Desktop");
    public static switchToLinuxContainersConfirmation = l10n.t(
        "Your Docker Engine currently runs Windows containers. SQL Server only supports Linux containers. Would you like to switch to Linux containers?",
    );
    public static switchToLinuxContainersCanceled = l10n.t(
        "Switching to Linux containers was canceled. SQL Server only supports Linux containers.",
    );
    public static startSqlServerContainerError = l10n.t(
        "Failed to start SQL Server container. Please check the error message for more details, and then try again.",
    );
    public static containerDoesNotExistError = l10n.t(
        "Container does not exist. Would you like to remove the connection?",
    );
    public static passwordPlaceholder = l10n.t("Enter password");
    public static containerNamePlaceholder = l10n.t("Enter container name");
    public static portPlaceholder = l10n.t("Enter port");
    public static hostnamePlaceholder = l10n.t("Enter hostname");
    // DAB (Data API builder) deployment strings
    public static dabPortAlreadyInUse = (port: number) =>
        l10n.t({
            message: "Port {0} is already in use",
            args: [port],
            comment: ["{0} is the port number"],
        });
    public static dabStartContainerMissingParams = l10n.t(
        "Container name, port, and config content are required to start the container.",
    );
    public static dabFailedToStartContainer = l10n.t("Failed to start DAB container.");
    public static dabCheckContainerMissingParams = l10n.t(
        "Container name and port are required to check container readiness.",
    );
    public static dabUnknownDeploymentStep = (step: number) =>
        l10n.t({
            message: "Unknown deployment step: {0}",
            args: [step],
            comment: ["{0} is the deployment step number"],
        });
    public static dabPullImageError = l10n.t(
        "Failed to pull DAB container image. Please check your network connection.",
    );
    public static dabStartContainerError = l10n.t(
        "Failed to start DAB container. Please check the Docker logs for details.",
    );
    public static dabContainerReadyTimeout = l10n.t(
        "DAB container failed to become ready within the timeout period.",
    );
    public static dabStopContainerError = l10n.t("Failed to stop and remove DAB container.");
    public static dabContainerNotFound = (containerName: string) =>
        l10n.t({
            message: "Container {0} no longer exists.",
            args: [containerName],
            comment: ["{0} is the Docker container name"],
        });
    public static dabStartExistingContainerError = l10n.t("Failed to start the DAB container.");
    public static dabStopExistingContainerError = l10n.t("Failed to stop the DAB container.");
    public static dabDeploymentNotFound = l10n.t(
        "This deployment is no longer tracked. Close the dialog and open it again.",
    );
    public static dabDeployTaskTitle = l10n.t("Deploy Data API builder");
    public static dabDeployTaskStarting = l10n.t("Starting");
    public static dabDeployTaskWaiting = l10n.t(
        "Waiting for you to sign in. Open Data API builder in the schema designer to continue.",
    );
    public static dabDeployTaskSucceeded = (url: string) =>
        l10n.t({
            message: "Running at {0}",
            args: [url],
            comment: ["{0} is the URL the API is published on"],
        });
    public static dabDeployTaskStep = (step: Dab.DabDeploymentStepOrder): string => {
        switch (step) {
            case Dab.DabDeploymentStepOrder.dockerInstallation:
                return l10n.t("Checking Docker");
            case Dab.DabDeploymentStepOrder.startDockerDesktop:
                return l10n.t("Starting Docker");
            case Dab.DabDeploymentStepOrder.checkDockerEngine:
                return l10n.t("Waiting for the Docker engine");
            case Dab.DabDeploymentStepOrder.pullImage:
                return l10n.t("Getting the Data API builder image");
            case Dab.DabDeploymentStepOrder.acquireDabCli:
            case Dab.DabDeploymentStepOrder.checkDotnetRuntime:
                return l10n.t("Preparing Data API builder");
            case Dab.DabDeploymentStepOrder.acquireAzureCli:
                return l10n.t("Getting Azure CLI");
            case Dab.DabDeploymentStepOrder.signInEntra:
                return l10n.t("Signing in to Microsoft Entra");
            case Dab.DabDeploymentStepOrder.startContainer:
            case Dab.DabDeploymentStepOrder.startCliEngine:
            case Dab.DabDeploymentStepOrder.validateCliConfig:
                return l10n.t("Starting the API");
            case Dab.DabDeploymentStepOrder.checkContainer:
            case Dab.DabDeploymentStepOrder.checkCliEngine:
                return l10n.t("Waiting for the API to start");
        }
    };
    public static dabPortOwnedByDeployment = (port: number) =>
        l10n.t({
            message: "Port {0} belongs to another Data API builder deployment",
            args: [port],
            comment: ["{0} is the port number"],
        });
    public static dabNoAvailablePort = (startPort: number) =>
        l10n.t({
            message:
                "No free port was found from port {0}. Free a port for Data API builder and try again.",
            args: [startPort],
            comment: ["{0} is the port number the search started from"],
        });
    public static dabDeploymentStoreUnavailable = l10n.t(
        "Deployments cannot be tracked because the extension's storage location is unavailable.",
    );
    // DAB CLI deployment strings
    public static dabCliDownloadFailed = l10n.t(
        "Failed to download the Data API builder CLI. Please check your network connection.",
    );
    public static dabCliPrepareFailed = l10n.t("Failed to prepare the Data API builder CLI.");
    public static dabCliVerificationFailed = l10n.t(
        "The Data API builder CLI that was downloaded is not the official release, so it was not used. If you use a NuGet mirror, check that it serves the official package.",
    );
    public static dabCliArchitectureUnsupported = (runtimeIdentifier: string) =>
        l10n.t({
            message:
                "Data API builder does not publish a build for {0}, so it cannot run directly on this machine. Try deploying to a container instead.",
            args: [runtimeIdentifier],
            comment: ["{0} is a .NET runtime identifier, such as osx-arm64"],
        });
    public static dabCliNotAcquired = l10n.t(
        "The Data API builder CLI is not available. Run the prerequisite checks again.",
    );
    public static dabCliDotnetNotFound = l10n.t(
        "No .NET runtime was found to run the Data API builder CLI. Install .NET and try again.",
    );
    public static dabCliInstallDotnet = l10n.t("Download .NET");
    public static dabCliDotnetNotResolved = l10n.t(
        "The .NET runtime has not been resolved yet. Run the prerequisite checks again.",
    );
    public static dabCliConfigWriteFailed = l10n.t(
        "Failed to write the Data API builder configuration file.",
    );
    public static dabCliDatabaseConnectionFailed = l10n.t(
        "Data API builder could not reach the database. Check that the server is running and the connection still works, then run this step again.",
    );
    public static dabCliEntraConnectionFailed = l10n.t(
        "Data API builder signed in with Microsoft Entra but could not connect to the database. Check that the signed-in account can access this database, then try again.",
    );
    public static dabCliReady = (version: string) =>
        l10n.t({
            message: "Data API builder {0} ready",
            args: [version],
            comment: ["{0} is the Data API builder version"],
        });
    public static dabAzureCliPrivateReady = l10n.t("Azure CLI ready");
    public static dabAzureCliNotReady = l10n.t(
        "The Azure CLI is not set up yet. Run the deployment again from the start.",
    );
    public static dabAzureCliDownloadFailed = l10n.t(
        "The Azure CLI could not be downloaded. Check your network connection, then try again.",
    );
    public static dabAzureCliInstallFailed = l10n.t("The Azure CLI could not be set up.");
    public static dabAzureCliVerificationFailed = l10n.t(
        "The Azure CLI that was downloaded is not the official release, so it was not used.",
    );
    public static dabAzureCliPythonMissing = l10n.t(
        "A private Azure CLI on macOS and Linux needs Python 3.10 or later. Install Python, then try again.",
    );
    public static dabAzureCliInstallPython = l10n.t("Install Python");
    public static dabEntraSignedInAs = (account: string) =>
        l10n.t({
            message: "Signed in as {0}",
            args: [account],
            comment: ["{0} is the Microsoft Entra account name"],
        });
    public static dabEntraSignedIn = l10n.t("Signed in");
    public static dabEntraSignInFailed = l10n.t("Sign-in did not finish. Try again.");
    public static dabEntraSignInCodeUnavailable = l10n.t(
        "The Azure CLI did not provide a sign-in code. Sign in with the browser instead.",
    );
    public static dabCliStartFailed = l10n.t("Failed to start the Data API builder engine.");
    public static dabCliEngineNotReady = l10n.t(
        "The Data API builder engine did not become ready within the timeout period.",
    );
    public static dabCliStartMissingParams = l10n.t(
        "Deployment name, port, and configuration are required to start the engine.",
    );
    public static dabCliEngineDidNotStart = l10n.t("The Data API builder engine did not start.");
    public static dabCliEngineExited = l10n.t(
        "Data API builder stopped while it was starting. The engine logs show why.",
    );
    public static dabCliEngineReadyTimeout = l10n.t(
        "The Data API builder engine did not answer in time.",
    );
    public static dabDockerWindowsAuthNotSupported = l10n.t(
        "A container cannot use Windows Authentication, because it runs outside your Windows session. Deploy with the Data API builder CLI instead, which runs as you.",
    );
    public static dabTargetAuthNotSupported = l10n.t(
        "This connection's authentication type is not supported for local deployment. Only SQL Authentication and Windows Authentication can be used.",
    );
    public static dabCliDeploymentNotStartable = l10n.t(
        "This deployment's configuration file is missing, so it cannot be started. Redeploy it instead.",
    );
}

export class UserSurvey {
    public static overallHowSatisfiedAreYouWithMSSQLExtension = l10n.t(
        "Overall, how satisfied are you with the MSSQL extension?",
    );
    public static howlikelyAreYouToRecommendMSSQLExtension = l10n.t(
        "How likely it is that you would recommend the MSSQL extension to a friend or colleague?",
    );
    public static whatCanWeDoToImprove = l10n.t("What can we do to improve?");
    public static takeSurvey = l10n.t("Take Survey");
    public static doYouMindTakingAQuickFeedbackSurvey = l10n.t(
        "Do you mind taking a quick feedback survey about the MSSQL Extension for VS Code?",
    );
    public static mssqlFeedback = l10n.t("MSSQL Feedback");
    public static privacyDisclaimer = l10n.t(
        "Microsoft reviews your feedback to improve our products, so don't share any personal data or confidential/proprietary content.",
    );
    public static overallHowStatisfiedAreYouWithFeature = (featureName: string) =>
        l10n.t({
            message: "Overall, how satisfied are you with {0}?",
            args: [featureName],
            comment: ["{0} is the feature name"],
        });

    public static howLikelyAreYouToRecommendFeature = (featureName: string) =>
        l10n.t({
            message: "How likely it is that you would recommend {0} to a friend or colleague?",
            args: [featureName],
            comment: ["{0} is the feature name"],
        });
    public static fileAnIssuePrompt = l10n.t(
        "Encountering a problem?  Share the details with us by opening a GitHub issue so we can improve!",
    );
    public static submitIssue = l10n.t("Submit an issue");
    public static mssqlMarketplaceReviewPrompt = l10n.t(
        "We're glad you're enjoying MSSQL for VS Code!  Please consider leaving a quick review on the VS Code Marketplace.",
    );
    public static writeReview = l10n.t("Write a review");
}

/** Display strings for the survey feature hints defined in src/nps/featureHints/featureHints.config.ts */
export class FeatureHints {
    public static copilotJustification = l10n.t(
        "Copilot checks whether your survey feedback describes an MSSQL extension feature that already exists.",
    );
    public static keymapName = l10n.t("MSSQL Database Management Keymap");
    public static keymapDescription = l10n.t(
        "Use familiar SQL Server Management Studio keyboard shortcuts, such as F5 to run a query, in the MSSQL extension.",
    );
    public static viewExtension = l10n.t("View extension");
    public static schemaCompareName = l10n.t("Schema Compare");
    public static schemaCompareDescription = l10n.t(
        "Compare the schemas of two databases, SQL projects, or .dacpac files, review the differences, and apply or script the changes.",
    );
    public static openSchemaCompare = l10n.t("Open Schema Compare");
    public static openObjectExplorer = l10n.t("Open Object Explorer");
    public static editDataName = l10n.t("Edit Data");
    public static editDataDescription = l10n.t(
        "View and edit table rows in a grid, then review and save your changes. Right-click a table in Object Explorer and select Edit Table Data.",
    );
    public static tableDesignerName = l10n.t("Table Designer");
    public static tableDesignerDescription = l10n.t(
        "Create or change tables, columns, keys, indexes, and constraints visually, and preview the generated script. Right-click Tables or a table in Object Explorer and select New Table or Modify Table Structure.",
    );
    public static schemaDesignerName = l10n.t("Schema Designer");
    public static schemaDesignerDescription = l10n.t(
        "View your database as an interactive entity relationship diagram, and design tables and relationships visually. Right-click a database in Object Explorer and select Visualize and Design Schema.",
    );
    public static localContainerName = l10n.t("Local SQL Server containers");
    public static localContainerDescription = l10n.t(
        "Create, start, and connect to a SQL Server instance running in a local Docker container.",
    );
    public static createContainer = l10n.t("Create a container");
    public static objectSearchName = l10n.t("Database object search");
    public static objectSearchDescription = l10n.t(
        "Find tables, views, stored procedures, and functions by name across a server or database. Right-click a server or database in Object Explorer and select Search Database Objects.",
    );
    public static dacpacName = l10n.t("Data-tier applications (.dacpac and .bacpac)");
    public static dacpacDescription = l10n.t(
        "Deploy or extract a .dacpac file, and import or export a .bacpac file, without leaving VS Code.",
    );
    public static openDataTierApplication = l10n.t("Open data-tier application");
    public static localToCloudName = l10n.t("Deploy a local database to Azure SQL");
    public static localToCloudDescription = l10n.t(
        "Move a database from a local SQL Server container to Azure SQL Database with a guided wizard that checks compatibility, then deploys the schema, or schema and data.",
    );
    public static startDeployment = l10n.t("Start deployment");
}

export class Webview {
    public static webviewRestorePrompt = (webviewName: string) =>
        l10n.t({
            message: "{0} has been closed. Would you like to restore it?",
            args: [webviewName],
            comment: ["{0} is the webview name"],
        });
    public static Restore = l10n.t("Restore");
    public static webviewNotReadyTimeout = (webviewName: string, timeoutMs: number) =>
        l10n.t({
            message: "Webview '{0}' did not become ready within {1}ms",
            args: [webviewName, timeoutMs],
            comment: ["{0} is the webview name", "{1} is the timeout in milliseconds"],
        });
    public static webviewDisposedBeforeReady = l10n.t(
        "Webview was disposed before it became ready",
    );
}

export class TableDesigner {
    public static General = l10n.t("General");
    public static Columns = l10n.t("Columns");
    public static AdvancedOptions = l10n.t("Advanced Options");
}

export class PublishProject {
    public static Title = l10n.t("Publish Project");
    public static PublishProfileLabel = l10n.t("Publish Profile");
    public static PublishProfilePlaceholder = l10n.t("Load profile...");
    public static SelectPublishProfile = l10n.t("Select Profile");
    public static SaveAs = l10n.t("Save As");
    public static PublishSettingsFile = l10n.t("Publish Settings File");
    public static ServerLabel = l10n.t("Server");
    public static DatabaseLabel = l10n.t("Database");
    public static DatabaseRequiredMessage = l10n.t("Database name is required");
    public static SqlCmdVariablesLabel = l10n.t("SQLCMD Variables");
    public static PublishTargetLabel = l10n.t("Publish Target");
    public static PublishTargetExisting = l10n.t("Existing SQL Server");
    public static PublishTargetContainer = l10n.t("New Local Docker SQL Server");
    public static PublishTargetNewAzureServer = l10n.t("New Azure SQL logical server (Preview)");
    public static GenerateScript = l10n.t("Generate Script");
    public static Publish = l10n.t("Publish");
    public static BuildProjectTaskLabel(projectName: string) {
        return l10n.t("Build {0}", projectName);
    }
    public static BuildingProjectProgress(projectName: string) {
        return l10n.t("Building {0}...", projectName);
    }
    public static BuildFailedWithExitCode(exitCode: number) {
        return l10n.t("Build failed with exit code {0}", exitCode);
    }
    public static SqlServerPortNumber = l10n.t("SQL Server port number");
    public static SqlServerAdminPassword = l10n.t("SQL Server admin password");
    public static SqlServerAdminPasswordConfirm = l10n.t("Confirm SQL Server admin password");
    public static SqlServerImageTag = l10n.t("Image tag");
    public static SqlServerLicenseAgreement = l10n.t("Microsoft SQL Server License Agreement");
    public static ServerConnectionPlaceholder = l10n.t("Select Connection");
    public static CheckingDockerPrerequisites = l10n.t("Checking Docker prerequisites...");
    public static CreatingSqlServerContainer = l10n.t("Creating SQL Server container...");
    // Validation messages
    public static PortAlreadyInUse = (port: number) =>
        l10n.t({
            message: "Port {0} is already in use. Please choose a different port.",
            args: [port],
            comment: ["{0} is the port number"],
        });
    public static InvalidSQLPasswordMessage(name: string) {
        return l10n.t(
            "Invalid SQL Server password for {0}. Password must be 8–128 characters long and meet the complexity requirements.  For more information see https://docs.microsoft.com/sql/relational-databases/security/password-policy",
            name,
        );
    }
    public static PasswordNotMatchMessage = (name: string) => {
        return l10n.t("{0} password doesn't match the confirmation password", name);
    };
    public static RequiredFieldMessage = l10n.t("Required");
    public static LicenseAcceptanceMessage = l10n.t("You must accept the license");
    public static PublishProfileLoadFailed = l10n.t("Failed to load publish profile");
    public static PublishProfileSavedSuccessfully = (path: string) => {
        return l10n.t("Publish profile saved to: {0}", path);
    };
    public static PublishProfileSaveFailed = l10n.t("Failed to save publish profile");
    public static DacFxServiceNotAvailable = l10n.t(
        "DacFx service is not available. Publish and generate script operations cannot be performed.",
    );
    public static DacFxServiceNotAvailableProfileLoaded = l10n.t(
        "DacFx service is not available. Profile loaded without deployment options. Publish and generate script operations cannot be performed.",
    );
    public static FailedToListDatabases = l10n.t("Failed to list databases");
    public static FailedToConnectToServer = l10n.t("Failed to connect to server");
    public static ConnectionProfileNotFound = l10n.t(
        "Connection profile not found. Please create a new connection using the Connection Dialog.",
    );
    public static FailedToFetchContainerTags = (errorMessage: string) => {
        return l10n.t("Failed to fetch Docker container tags: {0}", errorMessage);
    };
    public static ProfileLoadedConnectionFailed = (serverName: string) =>
        l10n.t({
            message:
                "Profile loaded, but the connection could not be automatically established. Please create a connection to {0} then try again.",
            args: [serverName],
            comment: ["{0} is the server name"],
        });
    public static FailedToGenerateSqlPackageCommand(errorMessage: string) {
        return l10n.t("Failed to generate SqlPackage command: {0}", errorMessage);
    }
    public static FailedToGetConnectionString(errorMessage: string) {
        return l10n.t("Failed to get connection string: {0}", errorMessage);
    }
    public static NoActiveConnection = l10n.t("No active connection");
    public static DacpacPathNotFound = l10n.t(
        "DACPAC path not found. Please build the project first.",
    );
}

export class CodeAnalysis {
    public static Title = l10n.t("Code Analysis");
    public static failedToLoadRules = l10n.t("Failed to load code analysis rules");
    public static failedToLoadOverrides = l10n.t(
        "Failed to read saved rule overrides from project",
    );
    public static failedToSaveRules = l10n.t("Failed to save code analysis rules");
    public static rulesSaved = l10n.t("Code analysis rules saved successfully");
}

export class SchemaCompare {
    public static Title = l10n.t("Schema Compare");
    public static Open = l10n.t("Open");
    public static Save = l10n.t("Save");
    public static defaultUserName = l10n.t("default");
    public static failedToConnectToServer = l10n.t("Failed to connect to server");
    public static savedConnectionNotFound = (connectionId: string) =>
        l10n.t({
            message: "Saved connection '{0}' not found.",
            args: [connectionId],
            comment: ["{0} is the saved connection ID"],
        });
    public static Yes = l10n.t("Yes");
    public static No = l10n.t("No");
    public static optionsChangedMessage = l10n.t(
        "Options have changed. Recompare to see the comparison?",
    );
    public static generateScriptErrorMessage = (errorMessage: string) =>
        l10n.t({
            message: "Failed to generate script: '{0}'",
            args: [errorMessage ? errorMessage : "Unknown"],
            comment: ["{0} is the error message returned from the generate script operation"],
        });
    public static schemaCompareApplyFailed = (errorMessage: string) =>
        l10n.t({
            message: "Failed to apply changes: '{0}'",
            args: [errorMessage ? errorMessage : "Unknown"],
            comment: ["{0} is the error message returned from the publish changes operation"],
        });
    public static openScmpErrorMessage = (errorMessage: string) =>
        l10n.t({
            message: "Failed to open scmp file: '{0}'",
            args: [errorMessage ? errorMessage : "Unknown"],
            comment: ["{0} is the error message returned from the open scmp operation"],
        });
    public static saveScmpErrorMessage = (errorMessage: string) =>
        l10n.t({
            message: "Failed to save scmp file: '{0}'",
            args: [errorMessage ? errorMessage : "Unknown"],
            comment: ["{0} is the error message returned from the save scmp operation"],
        });
    public static cancelErrorMessage = (errorMessage: string) =>
        l10n.t({
            message: "Cancel schema compare failed: '{0}'",
            args: [errorMessage ? errorMessage : "Unknown"],
            comment: ["{0} is the error message returned from the cancel operation"],
        });
    public static compareErrorMessage = (errorMessage: string) =>
        l10n.t({
            message: "Schema Compare failed: '{0}'",
            args: [errorMessage ? errorMessage : "Unknown"],
            comment: ["{0} is the error message returned from the compare operation"],
        });
    public static cannotExcludeEntryWithBlockingDependency = (
        diffEntryName: string,
        blockingObjectNames: string,
    ) =>
        l10n.t({
            message: "Cannot exclude {0}. Blocking included objects: {1}",
            args: [diffEntryName, blockingObjectNames],
            comment: [
                "{0} is the name of the entry",
                "{1} is a comma-separated list of objects preventing exclusion.",
            ],
        });
    public static cannotIncludeEntryWithBlockingDependency = (
        diffEntryName: string,
        blockingObjectNames: string,
    ) =>
        l10n.t({
            message: "Cannot include {0}. Blocking excluded objects: {1}",
            args: [diffEntryName, blockingObjectNames],
            comment: [
                "{0} is the name of the entry",
                "{1} is a comma-separated list of objects preventing inclusion.",
            ],
        });
    public static cannotExcludeEntry = (diffEntryName: string) =>
        l10n.t({
            message: "Cannot exclude {0}. Included dependents exist",
            args: [diffEntryName],
            comment: ["{0} is the name of the entry"],
        });
    public static cannotIncludeEntry = (diffEntryName: string) =>
        l10n.t({
            message: "Cannot include {0}. Excluded dependents exist",
            args: [diffEntryName],
            comment: ["{0} is the name of the entry"],
        });
    public static connectionFailed = (errorMessage: string) =>
        l10n.t({
            message: "Connection failed: {0}",
            args: [errorMessage],
            comment: ["{0} is the error message from the connection attempt"],
        });
}

export class SchemaDesigner {
    public static LoadingSchemaDesginerModel = l10n.t("Loading Schema Designer Model...");
    public static PanelTitle = l10n.t("Visualize and Design Schema");
    public static ReadOnlyPanelTitle = l10n.t("Table Diagram");
    public static SchemaReady = l10n.t(
        "Schema Designer Model is ready. Changes can now be published.",
    );
    public static SaveAs = l10n.t("Save As");
    public static Save = l10n.t("Save");
    public static SchemaDesigner = l10n.t("Schema Designer");
    public static OpeningPublishScript = l10n.t("Opening Publish Script. This may take a while...");
    public static GeneratingReport = l10n.t("Generating Report. This may take a while...");
    public static PublishScriptFailed = (errorMessage: string) =>
        l10n.t({
            message: "Failed to generate publish script: '{0}'",
            args: [errorMessage ? errorMessage : "Unknown"],
            comment: ["{0} is the error message returned from the generate script operation"],
        });
    public static mcpServerAddedToWorkspace = (filePath: string) =>
        l10n.t({
            message: "MCP server added to {0}",
            args: [filePath],
            comment: ["{0} is the file path where the MCP server was added"],
        });
    public static mcpServerAlreadyExists = (filePath: string) =>
        l10n.t({
            message: "MCP server is already configured in {0}",
            args: [filePath],
            comment: ["{0} is the file path where the MCP server configuration exists"],
        });
    public static noWorkspaceOpenForMcp = l10n.t(
        "No workspace folder is open. Open a folder to add the MCP server configuration.",
    );
    public static noWorkspaceOpenForGeneratedFile = l10n.t(
        "No workspace folder is open. Open a folder to add the generated file.",
    );
    public static generatedFileAddedToWorkspace = (filePath: string) =>
        l10n.t({
            message: "Generated file added to {0}",
            args: [filePath],
            comment: ["{0} is the generated file path"],
        });
    public static configCopiedToClipboard = l10n.t("Config copied to clipboard");
    public static urlCopiedToClipboard = l10n.t("URL copied to clipboard");
    public static logsCopiedToClipboard = l10n.t("Logs copied to clipboard");
    public static dabLogsEditorTitle = l10n.t("DAB container logs");
    public static failedToOpenUrl = l10n.t(
        "Failed to open URL. The built-in Simple Browser may be disabled.",
    );
    public static dabDeploymentNotSupported = l10n.t(
        "Local container deployment is currently only supported with SQL Authentication connections.",
    );
}

export class StatusBar {
    public static disconnectedLabel = l10n.t("Connect to MSSQL");
    public static notConnectedTooltip = l10n.t("Click to connect to a database");
    public static connectingLabel = l10n.t("Connecting");
    public static connectErrorLabel = l10n.t("Connection error"); // {0} is the server name
    public static sqlCmdModeOnLabel = l10n.t("SQLCMD: On");
    public static sqlCmdModeOffLabel = l10n.t("SQLCMD: Off");
    public static sqlCmdModeAutoLabel = l10n.t("SQLCMD: Auto");
    public static sqlCmdModeAutoTooltip = l10n.t(
        "SQLCMD mode is enabled for an execution only if the executed text contains SQLCMD syntax.",
    );
    public static serverProcessIdLabel = (serverProcessId: string) => {
        return l10n.t({
            message: "SPID: {0}",
            args: [serverProcessId],
            comment: ["{0} is the server process ID (SPID) of the connection"],
        });
    };
    public static serverProcessIdTooltip = l10n.t(
        "Server process ID (SPID) of this editor's connection",
    );
}

export class Connection {
    public static connectingToProfile = (profileName: string) => {
        return l10n.t({
            message: "Connecting to {0}...",
            args: [profileName],
            comment: ["{0} is the connection display name"],
        });
    };

    public static missingConnectionIdsError = (connectionDisplayNames: string[]) => {
        return l10n.t({
            message:
                "The following workspace or workspace folder connections are missing the 'id' property and are being ignored.  Please manually add the 'id' property to the connection in order to use it. \n\n {0}",
            args: [connectionDisplayNames.join(os.EOL)],
            comment: [
                "{0} is the list of display names for the connections that have been ignored",
            ],
        });
    };

    public static missingConnectionInformation = (connectionId: string) => {
        return l10n.t({
            message:
                "The connection with ID '{0}' does not have the 'server' property set and is being ignored.  Please set the 'server' property on this connection in order to use it.",
            args: [connectionId],
            comment: ["{0} is the connection ID for the connection that has been ignored"],
        });
    };

    public static connectionStringPropertyRemoved = (
        connectionDisplayName: string,
        connectionString: string,
    ) => {
        return l10n.t({
            message:
                "The 'connectionString' property was removed from connection '{0}'. Removed connection string: '{1}'.",
            args: [connectionDisplayName, connectionString],
            comment: [
                "{0} is the connection display name",
                "{1} is the connection string that was removed",
            ],
        });
    };

    public static connectionDeletedAfterConnectionStringRemoval = (
        connectionDisplayName: string,
        connectionString: string,
    ) => {
        return l10n.t({
            message:
                "Connection '{0}' was deleted because its 'connectionString' property was removed and no 'server' property was defined. Removed connection string: '{1}'.",
            args: [connectionDisplayName, connectionString],
            comment: [
                "{0} is the connection display name",
                "{1} is the connection string that was removed",
            ],
        });
    };

    public static orphanedConnectionGroupsWarning = (groupNames: string) => {
        return l10n.t({
            message:
                "One or more connection groups reference parent groups that do not exist and have been ignored: {0}. Update your settings file to fix these entries.",
            args: [groupNames],
            comment: ["{0} is the comma separated list of connection group names"],
        });
    };

    public static orphanedConnectionsWarning = (connectionDisplayNames: string[]) => {
        return l10n.t({
            message:
                "One or more connections reference groups that do not exist and have been ignored: {0}. Update your connection settings to fix these entries.",
            args: [connectionDisplayNames.join(", ")],
            comment: ["{0} is the comma separated list of connection display names"],
        });
    };

    public static multipleRootGroupsFoundError = (rootId: string) => {
        return l10n.t({
            message:
                "Multiple connection groups with ID '{0}' found.  Delete or rename all of them, except one in User/Global settings.json, then restart the extension.",
            args: [rootId],
            comment: ["{0} is the root id"],
        });
    };

    public static defaultConnectionIdNotFoundWarning = (connectionId: string) => {
        return l10n.t({
            message:
                "The connection ID '{0}' set in 'mssql.defaultConnectionId' does not match any known connection profile. New editors will fall back to transferring the active connection.",
            args: [connectionId],
            comment: ["{0} is the connection ID that was not found"],
        });
    };

    public static defaultConnectionIdNotSetWarning = l10n.t(
        "'mssql.newEditorConnectionBehavior' is set to 'defaultConnection', but 'mssql.defaultConnectionId' is not configured. New editors will fall back to transferring the active connection.",
    );

    public static defaultConnectionSelectConnection = l10n.t("Select Connection");

    public static defaultConnectionChangeSetting = l10n.t("Change Setting");

    public static defaultConnectionSelectConnectionPlaceholder = l10n.t(
        "Select a connection to use as the default",
    );

    public static defaultConnectionChangeSettingPlaceholder = l10n.t(
        "Choose the behavior for new editors",
    );

    public static defaultConnectionBehaviorTransferActive = l10n.t(
        "Transfer active connection (Default)",
    );

    public static defaultConnectionBehaviorNone = l10n.t("Do not connect");

    public static errorMigratingLegacyConnection = (connectionId: string, errorMessage: string) => {
        return l10n.t({
            message:
                "Error migrating connection ID {0} to new format.  Please recreate this connection to use it.\nError:\n{1}",
            args: [connectionId, errorMessage],
            comment: ["{0} is the connection id", "{1} is the error message"],
        });
    };
    public static noAccountSelected = l10n.t("No account selected");
    public static currentAccount = (accountDisplayName: string) => {
        return l10n.t({
            message: "{0} (Current Account)",
            args: [accountDisplayName],
            comment: ["{0} is the account display name"],
        });
    };
    public static signInToAzure = l10n.t("Sign in to a new account");
    public static SelectAccountForKeyVault = l10n.t(
        "Select Azure account with Key Vault access for column decryption",
    );
    public static NoTenantSelected = l10n.t("No tenant selected");
    public static SelectTenant = l10n.t("Select a tenant");

    public static ChangePassword = l10n.t("Change Password");

    public static trustServerCertificateMustBeEnabledMessage = l10n.t(
        "Encryption was enabled on this connection; review your SSL and certificate configuration for the target SQL Server, or set 'Trust server certificate' to 'true'. Note: A self-signed certificate offers only limited protection and is not a recommended practice for production environments.",
    );

    public static trustServerCertificateMustBeEnabledPrompt = l10n.t(
        "Do you want to enable 'Trust server certificate' on this connection and retry?",
    );

    public static securityTokenRequestFailed = (errorMessage: string, resource: string) => {
        return l10n.t({
            message: "Failed to obtain token for resource '{1}'.  Error: {0}",
            args: [errorMessage, resource],
            comment: ["{0} is the error message", "{1} is the resource"],
        });
    };
    public static failedToAcquireToken = (accountId: string, tenantId: string) => {
        return l10n.t({
            message: "Failed to acquire token for account '{0}' and tenant '{1}'",
            args: [accountId, tenantId],
            comment: ["{0} is the account ID", "{1} is the tenant ID"],
        });
    };
    public static ConnectionStringContainsSecrets = l10n.t(
        "Connection string redacted due to containing authentication secrets",
    );
}

export class MssqlChatAgent {
    public static listServersToolConfirmationTitle = l10n.t("List Connections");
    public static listServersToolConfirmationMessage = l10n.t(
        "List all connections registered with the mssql extension?",
    );
    public static listServersToolInvocationMessage = l10n.t("Listing server connections");
    public static connectToolConfirmationTitle = l10n.t("Connect to Server");
    public static connectToolConfirmationMessageWithServerOnly = (serverName: string) => {
        return l10n.t({
            message: "Connect to server {0}?",
            args: [serverName],
            comment: ["{0} is the server name"],
        });
    };
    public static connectToolConfirmationMessageWithServerAndDatabase = (
        serverName: string,
        databaseName: string,
    ) => {
        return l10n.t({
            message: "Connect to server {0} and database {1}?",
            args: [serverName, databaseName],
            comment: ["{0} is the server name", "{1} is the database name"],
        });
    };
    public static connectToolInvocationMessageWithServerOnly = (serverName: string) => {
        return l10n.t({
            message: "Connecting to server {0}",
            args: [serverName],
            comment: ["{0} is the server name"],
        });
    };
    public static connectToolInvocationMessageWithServerAndDatabase = (
        serverName: string,
        databaseName: string,
    ) => {
        return l10n.t({
            message: "Connecting to server {0} and database {1}",
            args: [serverName, databaseName],
            comment: ["{0} is the server name", "{1} is the database name"],
        });
    };
    public static connectToolServerNotFoundError = (serverName: string) => {
        return l10n.t({
            message: "Server {0} not found.",
            args: [serverName],
            comment: ["{0} is the server name"],
        });
    };
    public static connectToolSuccessMessage = l10n.t("Successfully connected to server.");
    public static connectToolFailMessage = l10n.t("Failed to connect to server.");
    public static connectToolProfileNotFoundError = (profileId: string) => {
        return l10n.t({
            message: "Connection profile '{0}' not found.",
            args: [profileId],
            comment: ["{0} is the profile ID"],
        });
    };
    public static connectToolInvalidInputError = () => {
        return l10n.t("Either profileId or serverName must be provided.");
    };
    public static connectToolConfirmationMessageWithProfile = (profileId: string) => {
        return l10n.t({
            message: "Connect using profile {0}?",
            args: [profileId],
            comment: ["{0} is the profile ID"],
        });
    };
    public static connectToolInvocationMessageWithProfile = (profileId: string) => {
        return l10n.t({
            message: "Connecting using profile {0}",
            args: [profileId],
            comment: ["{0} is the profile ID"],
        });
    };
    public static disconnectToolConfirmationTitle = l10n.t("Disconnect");
    public static disconnectToolConfirmationMessage = (
        displayName: string,
        connectionId: string,
    ) => {
        return l10n.t({
            message: "Disconnect from connection '{0}' (ID: {1})?",
            args: [displayName, connectionId],
            comment: ["{0} is the connection display name", "{1} is the connection ID"],
        });
    };
    public static disconnectToolInvocationMessage = (displayName: string, connectionId: string) => {
        return l10n.t({
            message: "Disconnecting from connection '{0}' (ID: {1})",
            args: [displayName, connectionId],
            comment: ["{0} is the connection display name", "{1} is the connection ID"],
        });
    };
    public static showSchemaToolConfirmationTitle = l10n.t("Show Schema");
    public static showSchemaToolConfirmationMessage = (
        displayName: string,
        connectionId: string,
    ) => {
        return l10n.t({
            message: "Show schema for connection '{0}' (ID: {1})?",
            args: [displayName, connectionId],
            comment: ["{0} is the connection display name", "{1} is the connection ID"],
        });
    };
    public static showSchemaToolInvocationMessage = (displayName: string, connectionId: string) => {
        return l10n.t({
            message: "Showing schema for connection '{0}' (ID: {1})",
            args: [displayName, connectionId],
            comment: ["{0} is the connection display name", "{1} is the connection ID"],
        });
    };
    public static noConnectionError = (connectionId: string) => {
        return l10n.t({
            message: "No connection found for connectionId: {0}",
            args: [connectionId],
            comment: ["{0} is the connection ID"],
        });
    };
    public static unknownConnection = l10n.t("Unknown Connection");
    public static schemaDesignerToolShowSuccessMessage = l10n.t({
        message:
            "Schema designer opened. For schema mutations, continue with {0} operations ({1}/{2}).",
        args: ["mssql_schema_designer", "get_overview", "apply_edits"],
        comment: [
            "{0} is the command identifier 'mssql_schema_designer' and must not be translated",
            "{1} is the operation name 'get_overview' and must not be translated",
            "{2} is the operation name 'apply_edits' and must not be translated",
        ],
    });
    public static dabToolShowSuccessMessage = l10n.t({
        message: "Data API builder opened. Continue with {0} operations ({1}/{2}).",
        args: ["mssql_dab", "get_state", "apply_changes"],
        comment: [
            "{0} is the command identifier 'mssql_dab' and must not be translated",
            "{1} is the operation name 'get_state' and must not be translated",
            "{2} is the operation name 'apply_changes' and must not be translated",
        ],
    });
    public static schemaDesignerToolConfirmationTitle = l10n.t("Schema Designer");
    public static schemaDesignerToolConfirmationMessage = (operation: string) => {
        return l10n.t({
            message: "Execute '{0}' operation on the schema designer?",
            args: [operation],
            comment: ["{0} is the operation name"],
        });
    };
    public static schemaDesignerToolInvocationMessage = (operation: string) => {
        return l10n.t({
            message: "Executing '{0}' operation on schema designer",
            args: [operation],
            comment: ["{0} is the operation name"],
        });
    };
    public static dabToolConfirmationTitle = l10n.t("Data API builder");
    public static dabToolConfirmationMessage = (operation: string) => {
        return l10n.t({
            message: "Execute '{0}' operation on Data API builder?",
            args: [operation],
            comment: ["{0} is the operation name"],
        });
    };
    public static dabToolInvocationMessage = (operation: string) => {
        return l10n.t({
            message: "Executing '{0}' operation on Data API builder",
            args: [operation],
            comment: ["{0} is the operation name"],
        });
    };
    public static dabToolNoActiveDesigner = l10n.t(
        "No active schema designer found. Please open Data API builder first using mssql_dab with operation 'show' or from the UI.",
    );
    public static dabToolStateRequired = l10n.t(
        "Read the active Data API builder configuration with mssql_dab operation 'get_state' before applying changes.",
    );
    public static dabToolStateChanged = l10n.t(
        "The active Data API builder configuration changed after it was read. Run mssql_dab operation 'get_state' again before retrying; do not open another designer.",
    );
    public static toolMissingConnectionReference = l10n.t(
        "Missing connection reference. Please provide exactly one of connectionId or connectionName.",
    );
    public static toolAmbiguousConnectionReference = l10n.t(
        "Ambiguous connection reference. Please provide only one of connectionId or connectionName.",
    );
    public static noSqlToolsMcpConnectionName = (connectionName: string) => {
        return l10n.t({
            message: "No SQL Tools MCP connection found for connectionName: {0}",
            args: [connectionName],
            comment: ["{0} is the SQL Tools MCP registered connection name"],
        });
    };
    public static schemaDesignerNoActiveDesigner = l10n.t(
        "No active schema designer found. Please open one first using mssql_schema_designer with operation 'show' or from the UI.",
    );
    public static schemaDesignerStaleState = l10n.t(
        "Schema designer state changed. Fetch the latest schema and retry the operation.",
    );
    public static schemaDesignerAddTableSuccess = l10n.t(
        "Table added to schema designer successfully.",
    );
    public static schemaDesignerAddTableFailed = l10n.t("Failed to add table to schema designer.");
    public static schemaDesignerUpdateTableSuccess = l10n.t(
        "Table updated in schema designer successfully.",
    );
    public static schemaDesignerUpdateTableFailed = l10n.t(
        "Failed to update table in schema designer.",
    );
    public static schemaDesignerDeleteTableSuccess = l10n.t(
        "Table deleted from schema designer successfully.",
    );
    public static schemaDesignerDeleteTableFailed = l10n.t(
        "Failed to delete table from schema designer.",
    );
    public static schemaDesignerReplaceSchemaSuccess = l10n.t(
        "Schema designer updated successfully.",
    );
    public static schemaDesignerReplaceSchemaFailed = l10n.t("Failed to update schema designer.");
    public static schemaDesignerGetSchemaSuccess = l10n.t(
        "Schema designer state retrieved successfully.",
    );
    public static schemaDesignerMissingSchema = l10n.t(
        "Missing schema payload for replace_schema operation.",
    );
    public static schemaDesignerMissingTable = l10n.t(
        "Missing table payload for update_table operation.",
    );
    public static schemaDesignerMissingDeleteTableTarget = l10n.t(
        "Missing table target for delete_table operation. Provide tableId or tableName+schemaName.",
    );
    public static schemaDesignerUnknownOperation = (operation: string) => {
        return l10n.t({
            message:
                "Unknown operation: {0}. Supported operations: add_table, update_table, delete_table, replace_schema, get_schema",
            args: [operation],
            comment: ["{0} is the operation name"],
        });
    };
    public static getConnectionDetailsToolConfirmationTitle = l10n.t("Get Connection Details");
    public static getConnectionDetailsToolConfirmationMessage = (
        displayName: string,
        connectionId: string,
    ) => {
        return l10n.t({
            message: "Get connection details for connection '{0}' (ID: {1})?",
            args: [displayName, connectionId],
            comment: ["{0} is the connection display name", "{1} is the connection ID"],
        });
    };
    public static getConnectionDetailsToolInvocationMessage = (
        displayName: string,
        connectionId: string,
    ) => {
        return l10n.t({
            message: "Getting connection details for connection '{0}' (ID: {1})",
            args: [displayName, connectionId],
            comment: ["{0} is the connection display name", "{1} is the connection ID"],
        });
    };
    public static listDatabasesToolConfirmationTitle = l10n.t("List Databases");
    public static listDatabasesToolConfirmationMessage = (
        displayName: string,
        connectionId: string,
    ) => {
        return l10n.t({
            message: "List databases for connection '{0}' (ID: {1})?",
            args: [displayName, connectionId],
            comment: ["{0} is the connection display name", "{1} is the connection ID"],
        });
    };
    public static listDatabasesToolInvocationMessage = (
        displayName: string,
        connectionId: string,
    ) => {
        return l10n.t({
            message: "Listing databases for connection '{0}' (ID: {1})",
            args: [displayName, connectionId],
            comment: ["{0} is the connection display name", "{1} is the connection ID"],
        });
    };
    public static changeDatabaseToolConfirmationTitle = l10n.t("Change Database");
    public static changeDatabaseToolConfirmationMessage = (
        displayName: string,
        connectionId: string,
        database: string,
    ) => {
        return l10n.t({
            message: "Change database to '{2}' for connection '{0}' (ID: {1})?",
            args: [displayName, connectionId, database],
            comment: [
                "{0} is the connection display name",
                "{1} is the connection ID",
                "{2} is the database name",
            ],
        });
    };
    public static changeDatabaseToolInvocationMessage = (
        displayName: string,
        connectionId: string,
        database: string,
    ) => {
        return l10n.t({
            message: "Changing database to '{2}' for connection '{0}' (ID: {1})",
            args: [displayName, connectionId, database],
            comment: [
                "{0} is the connection display name",
                "{1} is the connection ID",
                "{2} is the database name",
            ],
        });
    };
    public static changeDatabaseToolSuccessMessage = (database: string) => {
        return l10n.t({
            message: "Successfully changed to database: {0}",
            args: [database],
            comment: ["{0} is the database name"],
        });
    };
    public static changeDatabaseToolFailMessage = (database: string) => {
        return l10n.t({
            message: "Failed to connect to database: {0}",
            args: [database],
            comment: ["{0} is the database name"],
        });
    };
    public static ListTablesToolConfirmationTitle = l10n.t("List Tables");
    public static ListTablesToolConfirmationMessage = (
        displayName: string,
        connectionId: string,
    ) => {
        return l10n.t({
            message: "List tables for connection '{0}' (ID: {1})?",
            args: [displayName, connectionId],
            comment: ["{0} is the connection display name", "{1} is the connection ID"],
        });
    };
    public static ListTablesToolInvocationMessage = (displayName: string, connectionId: string) => {
        return l10n.t({
            message: "Listing tables for connection '{0}' (ID: {1})",
            args: [displayName, connectionId],
            comment: ["{0} is the connection display name", "{1} is the connection ID"],
        });
    };
    public static ListSchemasToolConfirmationTitle = l10n.t("List Schemas");
    public static ListSchemasToolConfirmationMessage = (
        displayName: string,
        connectionId: string,
    ) => {
        return l10n.t({
            message: "List schemas for connection '{0}' (ID: {1})?",
            args: [displayName, connectionId],
            comment: ["{0} is the connection display name", "{1} is the connection ID"],
        });
    };
    public static ListSchemasToolInvocationMessage = (
        displayName: string,
        connectionId: string,
    ) => {
        return l10n.t({
            message: "Listing schemas for connection '{0}' (ID: {1})",
            args: [displayName, connectionId],
            comment: ["{0} is the connection display name", "{1} is the connection ID"],
        });
    };
    public static ListViewsToolConfirmationTitle = l10n.t("List Views");
    public static ListViewsToolConfirmationMessage = (
        displayName: string,
        connectionId: string,
    ) => {
        return l10n.t({
            message: "List views for connection '{0}' (ID: {1})?",
            args: [displayName, connectionId],
            comment: ["{0} is the connection display name", "{1} is the connection ID"],
        });
    };
    public static ListViewsToolInvocationMessage = (displayName: string, connectionId: string) => {
        return l10n.t({
            message: "Listing views for connection '{0}' (ID: {1})",
            args: [displayName, connectionId],
            comment: ["{0} is the connection display name", "{1} is the connection ID"],
        });
    };
    public static ListFunctionsToolConfirmationTitle = l10n.t("List Functions");
    public static ListFunctionsToolConfirmationMessage = (
        displayName: string,
        connectionId: string,
    ) => {
        return l10n.t({
            message: "List functions for connection '{0}' (ID: {1})?",
            args: [displayName, connectionId],
            comment: ["{0} is the connection display name", "{1} is the connection ID"],
        });
    };
    public static ListFunctionsToolInvocationMessage = (
        displayName: string,
        connectionId: string,
    ) => {
        return l10n.t({
            message: "Listing functions for connection '{0}' (ID: {1})",
            args: [displayName, connectionId],
            comment: ["{0} is the connection display name", "{1} is the connection ID"],
        });
    };
    public static RunQueryToolConfirmationTitle = l10n.t("Run Query");
    public static RunQueryToolConfirmationMessage = (
        displayName: string,
        connectionId: string,
        query: string,
    ) => {
        return l10n.t({
            message: "Run query on connection '{0}' (ID: {1})?\n\nQuery: {2}",
            args: [displayName, connectionId, query],
            comment: [
                "{0} is the connection display name",
                "{1} is the connection ID",
                "{2} is the SQL query",
            ],
        });
    };
    public static RunQueryToolInvocationMessage = (displayName: string, connectionId: string) => {
        return l10n.t({
            message: "Running query on connection '{0}' (ID: {1})",
            args: [displayName, connectionId],
            comment: ["{0} is the connection display name", "{1} is the connection ID"],
        });
    };

    public static chatCommandNotAvailable = l10n.t(
        "Chat command not available in this VS Code version",
    );
}

export class QueryEditor {
    public static codeLensConnect = l10n.t("$(plug)  Connect to MSSQL");
    public static queryCancelFailed(errorMessage: string) {
        return l10n.t({
            message: "Cancel failed: {0}",
            args: [errorMessage],
            comment: ["{0} is the error message"],
        });
    }
    public static queryDisposeFailed(errorMessage: string) {
        return l10n.t({
            message: "Failed disposing query: {0}",
            args: [errorMessage],
            comment: ["{0} is the error message"],
        });
    }
}

export class ConnectionSharing {
    public static deprecationWarning(extensionName: string) {
        return l10n.t({
            message:
                "The “{0}” extension uses an older connection-sharing API. Its author should move to the new API, which lets you manage which extensions can use your SQL Server connections from the Accounts menu.",
            args: [extensionName],
            comment: ["{0} is the extension name"],
        });
    }
    public static authenticationProviderLabel = l10n.t("SQL Server (mssql)");
    public static authenticationAccountLabel = l10n.t("Shared connections");
    public static invalidAccessToken = l10n.t(
        "The access token is not valid. Request a new session from the SQL Server (mssql) authentication provider.",
    );
    public static connectionSharingRequestNotification(extensionName: string) {
        return l10n.t({
            message:
                "The extension '{0}' is requesting access to your SQL Server connections. This will allow it to execute queries and access your database.",
            args: [extensionName],
            comment: ["{0} is the extension name"],
        });
    }
    public static Approve = l10n.t("Approve");
    public static Deny = l10n.t("Deny");
    public static GrantAccess = l10n.t("✅ Grant Access");
    public static GrantAccessCurrent = l10n.t("✅ Grant Access (Current)");
    public static DenyAccess = l10n.t("❌ Deny Access");
    public static DenyAccessCurrent = l10n.t("❌ Deny Access (Current)");
    public static AllowThisExtensionToAccessYourConnections = l10n.t(
        "Allow this extension to access your connections",
    );
    public static BlockThisExtensionFromAccessingYourConnections = l10n.t(
        "Block this extension from accessing your connections",
    );
    public static SelectAnExtensionToManage = l10n.t(
        "Select an extension to manage connection sharing permissions",
    );
    public static SelectNewPermission = (extensionName: string) => {
        return l10n.t({
            message: "Select new permission for extension: '{0}'",
            args: [extensionName],
            comment: ["{0} is the extension name"],
        });
    };
    public static ClearAllPermissions = l10n.t(
        "Clear permissions for all extensions to access your connections",
    );
    public static Clear = l10n.t("Clear");
    public static Cancel = l10n.t("Cancel");
    public static AllPermissionsCleared = l10n.t(
        "All permissions for extensions to access your connections have been cleared.",
    );
    public static noActiveEditorError = l10n.t(
        "No active text editor found. Please open a file with an active database connection.",
    );
    public static connectionNotFoundError(connectionId: string) {
        return l10n.t({
            message: `Connection with ID "{0}" not found. Please verify the connection ID exists.`,
            args: [connectionId],
            comment: ["{0} is the connection ID"],
        });
    }
    public static failedToEstablishConnectionError(connectionId: string) {
        return l10n.t({
            message: `Failed to establish connection with ID "{0}". Please check connection details and network connectivity.`,
            args: [connectionId],
            comment: ["{0} is the connection ID"],
        });
    }
    public static invalidConnectionUri = l10n.t("Invalid connection URI provided.");
    public static connectionNotActive = l10n.t(
        "Connection is not active. Please establish a connection before performing this action.",
    );
    public static permissionDenied(extensionId: string) {
        return l10n.t({
            message: `Connection sharing permission denied for extension: '{0}'. Use the permission management commands to change this.`,
            args: [extensionId],
            comment: ["{0} is the extension ID"],
        });
    }
    public static permissionRequired(extensionId: string) {
        return l10n.t({
            message: `Connection sharing permission is required for extension: '{0}'`,
            args: [extensionId],
            comment: ["{0} is the extension ID"],
        });
    }
}

export class ConnectionGroup {
    public static createNewGroup = l10n.t("Create Connection Group");
    public static editExistingGroup = (groupName: string) => {
        return l10n.t({
            message: "Edit Connection Group - {0}",
            args: [groupName],
            comment: ["{0} is the connection group name"],
        });
    };
}

export class ConnectionConfig {
    public static itemNotFound = (id: string) =>
        l10n.t({
            message: "The connection or connection group with ID '{0}' no longer exists.",
            args: [id],
            comment: ["{0} is the ID of the connection or connection group being updated"],
        });
    public static settingsWriteFailed = (location: string, error: string) =>
        l10n.t({
            message:
                "Failed to write connection settings to {0}: {1}. Any copies saved before the failure have been kept. Review the saved settings before retrying.",
            args: [location, error],
            comment: ["{0} is the configuration location", "{1} is the write error"],
        });
    public static parentGroupNotFound = (parentId: string) =>
        l10n.t({
            message: "Parent connection group with ID '{0}' was not found.",
            args: [parentId],
            comment: ["{0} is the missing parent connection group ID"],
        });
    public static groupMoveCreatesCycle = (groupName: string, parentGroupName: string) =>
        l10n.t({
            message:
                "Connection group '{0}' cannot be moved under '{1}' because that would create a cycle.",
            args: [groupName, parentGroupName],
            comment: [
                "{0} is the connection group being moved",
                "{1} is the selected parent connection group",
            ],
        });
    public static groupHierarchyContainsCycle = l10n.t(
        "Connection groups cannot be added because their parent hierarchy contains a cycle.",
    );
    public static moveToDifferentSaveLocation = (
        itemName: string,
        currentLocation: string,
        parentGroupName: string,
        parentLocation: string,
    ) =>
        l10n.t({
            message:
                "'{0}' is saved to {1}, but '{2}' is saved to {3}. Would you like to update the save location for {0}?",
            args: [itemName, currentLocation, parentGroupName, parentLocation],
            comment: [
                "{0} is the connection profile or group name",
                "{1} is the item's current configuration location",
                "{2} is the new parent group name",
                "{3} is the new parent group's configuration location",
            ],
        });
    public static updateSaveLocation = (location: string) =>
        l10n.t({
            message: "Update to {0}",
            args: [location],
            comment: ["{0} is a configuration location"],
        });
    public static leaveSaveLocation = (location: string) =>
        l10n.t({
            message: "Leave in {0}",
            args: [location],
            comment: ["{0} is a configuration location"],
        });
    public static globalConfig = l10n.t("global config");
    public static workspaceConfig = l10n.t("workspace config");
    public static workspaceFolderConfig = (folderName: string) =>
        l10n.t({
            message: "workspace folder config ({0})",
            args: [folderName],
            comment: ["{0} is the workspace folder name"],
        });
}

export class DacpacDialog {
    public static Title = l10n.t("Data-tier Application");
    public static FilePathRequired = l10n.t("File path is required");
    public static FileNotFound = l10n.t("File not found");
    public static InvalidFileExtension = l10n.t(
        "Invalid file extension. Expected .dacpac or .bacpac",
    );
    public static DirectoryNotFound = l10n.t("Directory not found");
    public static FileAlreadyExists = l10n.t(
        "File already exists. It will be overwritten if you continue",
    );
    public static DatabaseNameRequired = l10n.t("Database name is required");
    public static InvalidDatabaseName = l10n.t(
        'Database name contains invalid characters. Avoid using: < > * ? " / \\ |',
    );
    public static DatabaseNameTooLong = l10n.t(
        "Database name is too long. Maximum length is 128 characters",
    );
    public static DatabaseAlreadyExists = l10n.t(
        "A database with this name already exists on the server",
    );
    public static DatabaseNotFound = l10n.t("Database not found on the server");
    public static ValidationFailed = l10n.t("Validation failed. Please check your inputs");
    public static DeployToExistingWarning = l10n.t("Deploy to Existing Database");
    public static DeployToExistingMessage = l10n.t(
        "You are about to deploy to an existing database. This operation will make permanent changes to the database schema and may result in data loss. Do you want to continue?",
    );
    public static DeployToExistingConfirm = l10n.t("Deploy");
    public static Cancel = l10n.t("Cancel");
    public static Select = l10n.t("Select");
    public static Save = l10n.t("Save");
    public static Files = l10n.t("Files");
    public static InvalidApplicationVersion = l10n.t(
        "Application version must be in format n.n.n.n where n is a number (e.g., 1.0.0.0)",
    );
    public static RevealInExplorer = Common.revealInExplorer;
    public static RevealInFinder = Common.revealInFinder;
    public static OpenContainingFolder = Common.openContainingFolder;
    public static FailedToListDatabases = l10n.t(
        "Unable to retrieve the list of databases. You may not have permission to list databases on this server.",
    );
    public static DeploySuccessWithDatabase(databaseName: string): string {
        return l10n.t({
            message: "DACPAC deployed successfully to database '{0}'",
            args: [databaseName],
            comment: ["{0} is the database name"],
        });
    }
    public static ExtractSuccessWithFile(filePath: string): string {
        return l10n.t({
            message: "DACPAC extracted successfully to '{0}'",
            args: [filePath],
            comment: ["{0} is the file path"],
        });
    }
    public static ImportSuccessWithDatabase(databaseName: string): string {
        return l10n.t({
            message: "BACPAC imported successfully to database '{0}'",
            args: [databaseName],
            comment: ["{0} is the database name"],
        });
    }
    public static ExportSuccessWithFile(filePath: string): string {
        return l10n.t({
            message: "BACPAC exported successfully to '{0}'",
            args: [filePath],
            comment: ["{0} is the file path"],
        });
    }
}

export class PerformanceDashboard {
    public static connectionMayBeResuming = (detail: string) =>
        l10n.t({
            message:
                "The server did not finish the login. A paused serverless database can take a minute to resume, so try again shortly. {0}",
            args: [detail],
            comment: ["{0} is the error from the server"],
        });
    public static title = (databaseName: string) =>
        l10n.t({
            message: "Performance (Preview) - {0}",
            args: [databaseName],
            comment: ["{0} is the database name"],
        });
    public static noSavedConnection = l10n.t(
        "Open performance monitoring from a database of a saved connection in Object Explorer.",
    );
    public static planTitle = (queryId: string, planId: string) =>
        l10n.t({
            message: "Query {0} - Plan {1}",
            args: [queryId, planId],
            comment: ["{0} is the Query Store query ID", "{1} is the Query Store plan ID"],
        });
}

export class QueryStoreTools {
    public static savedProfileRequired = l10n.t(
        "Query Store tools need a connection that was opened from a saved connection profile.",
    );
    public static invalidTimeWindow = l10n.t(
        "Give hours from 1 to 8760, or both startUtc and endUtc as ISO 8601 times, with startUtc before endUtc.",
    );
    public static connectionOrProfileRequired = l10n.t(
        "Give the connectionId of an open connection or the profileId of a saved connection profile.",
    );
    public static profileNotFound = (profileId: string) =>
        l10n.t({
            message: "There is no saved connection profile with the ID '{0}'.",
            args: [profileId],
            comment: ["{0} is the connection profile ID"],
        });
    public static readInvocation = (databaseName: string, displayName: string) =>
        l10n.t({
            message: "Reading Query Store data of database '{0}' on '{1}'",
            args: [databaseName, displayName],
            comment: ["{0} is the database name", "{1} is the connection display name"],
        });
    public static forcePlanTitle = l10n.t("Force Query Store Plan");
    public static unforcePlanTitle = l10n.t("Unforce Query Store Plan");
    public static forcePlanConfirmation = (
        planId: string,
        queryId: string,
        databaseName: string,
        displayName: string,
    ) =>
        l10n.t({
            message:
                "Force plan {0} for query {1} in database '{2}' on '{3}'? This runs the following T-SQL:",
            args: [planId, queryId, databaseName, displayName],
            comment: [
                "{0} is the Query Store plan ID",
                "{1} is the Query Store query ID",
                "{2} is the database name",
                "{3} is the connection display name",
            ],
        });
    public static unforcePlanConfirmation = (
        planId: string,
        queryId: string,
        databaseName: string,
        displayName: string,
    ) =>
        l10n.t({
            message:
                "Unforce plan {0} for query {1} in database '{2}' on '{3}'? This runs the following T-SQL:",
            args: [planId, queryId, databaseName, displayName],
            comment: [
                "{0} is the Query Store plan ID",
                "{1} is the Query Store query ID",
                "{2} is the database name",
                "{3} is the connection display name",
            ],
        });
    public static forcePlanInvocation = (planId: string, queryId: string) =>
        l10n.t({
            message: "Forcing plan {0} for query {1}",
            args: [planId, queryId],
            comment: ["{0} is the Query Store plan ID", "{1} is the Query Store query ID"],
        });
    public static unforcePlanInvocation = (planId: string, queryId: string) =>
        l10n.t({
            message: "Unforcing plan {0} for query {1}",
            args: [planId, queryId],
            comment: ["{0} is the Query Store plan ID", "{1} is the Query Store query ID"],
        });
    public static planChangeWarnings = l10n.t("Warnings:");
    public static warningReplacesForcedPlan = l10n.t(
        "Forcing this plan replaces the plan that is forced now.",
    );
    public static warningPlanForcingTypeUnknown = l10n.t(
        "The server does not show whether automatic tuning forced the current plan.",
    );
    public static warningVariantPlan = l10n.t(
        "This is a variant plan of parameter sensitive plan optimization.",
    );
    public static warningDispatcherPlan = l10n.t("This is a dispatcher plan.");
    public static warningPreviousForceFailures = l10n.t("Forcing this plan failed before.");
    public static planChangeNotReviewed = l10n.t(
        "The plan change was not reviewed, so it did not run. Call the tool again.",
    );
    public static openDashboardInvocation = (databaseName: string, displayName: string) =>
        l10n.t({
            message: "Opening the performance dashboard of database '{0}' on '{1}'",
            args: [databaseName, displayName],
            comment: ["{0} is the database name", "{1} is the connection display name"],
        });
}

export class SearchDatabase {
    public static title = (serverName: string) =>
        l10n.t({
            message: "Search Database Objects - {0}",
            args: [serverName],
            comment: ["{0} is the server name"],
        });

    public static failedToEstablishConnection = l10n.t("Failed to establish connection");

    public static noConnectionAvailable = l10n.t(
        "Connect to a server in Object Explorer or open a connected query editor to search database objects.",
    );

    public static typeTable = l10n.t("Table");
    public static typeView = l10n.t("View");
    public static typeStoredProcedure = l10n.t("Stored Procedure");
    public static typeFunction = l10n.t("Function");
    public static typeUnknown = l10n.t("Unknown");

    public static copiedToClipboard = (objectName: string) =>
        l10n.t({
            message: 'Copied "{0}" to clipboard',
            args: [objectName],
            comment: ["{0} is the object name"],
        });

    public static failedToScriptObject = (errorMessage: string) =>
        l10n.t({
            message: "Failed to script object: {0}",
            args: [errorMessage],
            comment: ["{0} is the error message"],
        });

    public static failedToOpenEditData = (errorMessage: string) =>
        l10n.t({
            message: "Failed to open Edit Data: {0}",
            args: [errorMessage],
            comment: ["{0} is the error message"],
        });

    public static failedToOpenModifyTable = (errorMessage: string) =>
        l10n.t({
            message: "Failed to open Modify Table: {0}",
            args: [errorMessage],
            comment: ["{0} is the error message"],
        });
}

export class TableExplorer {
    public static unableToOpenTableExplorer = l10n.t(
        "Unable to open Table Explorer: No target node provided.",
    );
    public static changesSavedSuccessfully = l10n.t("Changes saved successfully.");
    public static rowCreatedSuccessfully = l10n.t("Row created.");
    public static rowMarkedForRemoval = l10n.t("Row marked for removal.");
    public static rowDeletedSuccessfully = l10n.t("Row deleted.");

    public static failedToSaveChanges = (errorMessage: string) =>
        l10n.t({
            message: "Failed to save changes: {0}",
            args: [errorMessage],
            comment: ["{0} is the error message"],
        });

    public static failedToLoadData = (errorMessage: string) =>
        l10n.t({
            message: "Failed to load data: {0}",
            args: [errorMessage],
            comment: ["{0} is the error message"],
        });

    public static failedToCreateNewRow = (errorMessage: string) =>
        l10n.t({
            message: "Failed to create a new row: {0}",
            args: [errorMessage],
            comment: ["{0} is the error message"],
        });

    public static failedToRemoveRow = (errorMessage: string) =>
        l10n.t({
            message: "Failed to remove row: {0}",
            args: [errorMessage],
            comment: ["{0} is the error message"],
        });

    public static failedToUpdateCell = (errorMessage: string) =>
        l10n.t({
            message: "Failed to update cell: {0}",
            args: [errorMessage],
            comment: ["{0} is the error message"],
        });

    public static failedToRevertCell = (errorMessage: string) =>
        l10n.t({
            message: "Failed to revert cell: {0}",
            args: [errorMessage],
            comment: ["{0} is the error message"],
        });

    public static failedToRevertRow = (errorMessage: string) =>
        l10n.t({
            message: "Failed to revert row: {0}",
            args: [errorMessage],
            comment: ["{0} is the error message"],
        });

    public static failedToGenerateScript = (errorMessage: string) =>
        l10n.t({
            message: "Failed to generate script: {0}",
            args: [errorMessage],
            comment: ["{0} is the error message"],
        });

    public static noScriptToOpen = l10n.t(
        "No script available. Make changes to the table data and generate a script first.",
    );

    public static failedToOpenScript = (errorMessage: string) =>
        l10n.t({
            message: "Failed to open script: {0}",
            args: [errorMessage],
            comment: ["{0} is the error message"],
        });

    public static scriptCopiedToClipboard = l10n.t("Script copied to clipboard.");

    public static noScriptToCopy = l10n.t(
        "No script available. Make changes to the table data and generate a script first.",
    );

    public static failedToCopyScript = (errorMessage: string) =>
        l10n.t({
            message: "Failed to copy script: {0}",
            args: [errorMessage],
            comment: ["{0} is the error message"],
        });

    public static unsavedChangesPrompt = (tableName: string) =>
        l10n.t({
            message:
                "Table Explorer for '{0}' has unsaved changes. Do you want to save or discard them?",
            args: [tableName],
            comment: ["{0} is the table name"],
        });

    public static Save = l10n.t("Save");
    public static Discard = l10n.t("Discard");
    public static Cancel = l10n.t("Cancel");

    public static exportSuccessful = (filePath: string) =>
        l10n.t({
            message: "Results exported successfully to {0}",
            args: [filePath],
            comment: ["{0} is the file path"],
        });

    public static exportFailed = (errorMessage: string) =>
        l10n.t({
            message: "Failed to export results: {0}",
            args: [errorMessage],
            comment: ["{0} is the error message"],
        });

    public static failedToOpenTableDesigner = (errorMessage: string) =>
        l10n.t({
            message: "Failed to open Table Designer: {0}",
            args: [errorMessage],
            comment: ["{0} is the error message"],
        });

    public static failedToOpenSchemaDesigner = (errorMessage: string) =>
        l10n.t({
            message: "Failed to open Schema Designer: {0}",
            args: [errorMessage],
            comment: ["{0} is the error message"],
        });

    public static failedToRunTableQuery = (errorMessage: string) =>
        l10n.t({
            message: "Failed to run table query: {0}",
            args: [errorMessage],
            comment: ["{0} is the error message"],
        });

    public static failedToRunTableQueryUnknown = l10n.t("Failed to run table query.");

    public static pendingChangesWillBeLost = l10n.t(
        "Running a custom query will discard all pending changes. Do you want to continue?",
    );

    public static Continue = l10n.t("Continue");
}

export class AzureDataStudioMigration {
    public static PageTitle = l10n.t("Azure Data Studio Migration");
    public static SelectConfigFileDialogTitle = l10n.t(
        "Locate an Azure Data Studio settings.json file to import",
    );
    public static ImportStatusReady = l10n.t("Ready for import");
    public static ConnectionStatusNeedsAttention = l10n.t("Needs attention");
    public static ConnectionStatusAlreadyImported = (
        connectionDisplayName: string,
        connectionId: string,
    ) =>
        l10n.t({
            message: "Connection with the same ID is already imported: {0} (ID: {1})",
            args: [connectionDisplayName, connectionId],
            comment: ["{0} is the connection display name", "{1} is the connection ID"],
        });

    public static ConnectionGroupStatusAlreadyImported = (groupName: string, groupId: string) =>
        l10n.t({
            message: "Connection group with the same ID is already imported: {0} (ID: {1})",
            args: [groupName, groupId],
            comment: ["{0} is the group name", "{1} is the group ID"],
        });
    public static connectionIssueMissingSqlPassword = (username: string) =>
        l10n.t({
            message: "Enter the SQL Login password for user '{0}'.",
            args: [username],
            comment: ["{0} is the SQL Login username"],
        });
    public static connectionIssueMissingAzureAccount = (username: string) =>
        l10n.t({
            message: "Sign in with Entra ID '{0}'.",
            args: [username],
            comment: ["{0} is the Entra ID username"],
        });

    public static EntraSignInDialogUnknownAccount = l10n.t("Unknown account");
    public static EntraSignInDialogUnknownTenant = l10n.t("Unknown tenant ID");

    public static importProgressSuccessMessage = l10n.t(
        "Import complete. You can close this dialog.",
    );
    public static importProgressErrorMessage = (error: string) =>
        l10n.t({
            message: "Import failed: {0}",
            args: [error],
            comment: ["{0} is the error message returned from the import helper."],
        });

    public static groupNotSelectedWillBeMovedToRootWarning = l10n.t(
        "This connection's group has not been selected, so this connection will be imported to the root.",
    );
}

export class Overview {
    public static OverviewDocumentTitle = l10n.t("SQL Server (mssql)");
    public static OverviewTreeNodeLabel = l10n.t("Getting Started");
    public static OverviewTreeNodeDescription = l10n.t("Connect, build, and learn");
    public static DevContainerTemplateFileConflict = (relativePath: string) =>
        l10n.t({
            message: "The template file '{0}' already exists. What would you like to do?",
            args: [relativePath],
            comment: ["{0} is a file path relative to the workspace folder."],
        });
    public static DevContainerTemplateFileConflictDetail = (remaining: number) =>
        l10n.t({
            message: "Including this one, {0} of the template's files already exist here.",
            args: [remaining],
            comment: ["{0} is the number of conflicting files left to decide on."],
        });
    public static SkipTemplateFile = l10n.t("Skip");
    public static OverwriteTemplateFile = l10n.t("Overwrite");
    public static OverwriteAllTemplateFiles = l10n.t("Overwrite All");
    public static InstallAgentSkillsFailed = l10n.t(
        "Could not install the selected agent skills. Check your network connection and try again.",
    );
    public static InstallAgentSkillsRemoteUnsupported = l10n.t(
        "Agent skills can only be installed from a local window. Reopen this workspace locally, install them there, and they will be available to Copilot everywhere.",
    );
    public static DevContainersExtensionRequired = l10n.t(
        "The Dev Containers extension is required to reopen this folder in a container.",
    );
    public static InstallDevContainersExtension = l10n.t("Install");
    public static SelectDevContainerFolder = l10n.t("Select Folder");
    public static ShortcutExecuteQuery = l10n.t("Execute query");
    public static ShortcutConnect = l10n.t("Connect");
    public static ShortcutDisconnect = l10n.t("Disconnect");
    public static ShortcutFocusObjectExplorer = l10n.t("Focus on Object Explorer");
    public static ShortcutCopyObjectName = l10n.t("Copy object name");
}

export class Changelog {
    public static ChangelogDocumentTitle = l10n.t("MSSQL: Welcome & What's New");
    public static tryIt = l10n.t("Try it");
    public static watchDemo = l10n.t("Watch demo");
    public static learnMore = l10n.t("Learn more");
    public static watchDemosOnYoutube = l10n.t("Watch demos on YouTube");
    public static viewRoadmap = l10n.t("View roadmap");
    public static readTheDocumentation = l10n.t("Read docs on Microsoft Learn");
    public static joinTheDiscussions = l10n.t("Join the discussions");
    public static customizeKeyboardShortcuts = l10n.t("Customize keyboard shortcuts");

    // Main content
    public static mainContentTitle = l10n.t("Highlights");
    public static azureSqlContainerTitle = l10n.t("Local Azure SQL Database containers");
    public static azureSqlContainerDescription = l10n.t(
        "Create and manage local Azure SQL Database containers in just a few clicks, so you can develop and test locally using the Azure SQL Database engine—no credit card or Azure subscription required.",
    );
    public static localToCloudTitle = l10n.t("Deploy database to Azure SQL");
    public static localToCloudDescription = l10n.t(
        "Move a database from a local SQL container to Azure SQL Database with a guided wizard that validates compatibility, then deploys the schema, or schema and data.",
    );
    public static queryPerformanceDashboardTitle = l10n.t("Query Performance Dashboard");
    public static queryPerformanceDashboardDescription = l10n.t(
        "Explore performance insights, analyze trends, investigate execution plans, and optimize queries with GitHub Copilot using the new Query Performance Dashboard, powered by Query Store.",
    );
    public static schemaDesignerCopilotTitle = l10n.t("Schema Designer with GitHub Copilot");
    public static schemaDesignerCopilotDescription = l10n.t(
        "Use natural language to design database schemas directly within the visual Schema Designer. Create schemas from scratch, evolve existing designs, review changes through a diff view, and import external artifacts - all reflected live in the visual diagram and T-SQL script.",
    );
    public static shortcutsConfigurationTitle = l10n.t("Shortcuts Configuration");
    public static shortcutsConfigurationDescription = l10n.t(
        "Create and manage keyboard shortcuts for frequently used queries, as well as query editor and results grid actions, to discover available commands and execute them more efficiently.",
    );
    public static azureSqlProvisioningTitle = l10n.t("Azure SQL databases provisioning");
    public static azureSqlProvisioningDescription = l10n.t(
        "Easily start with the Azure SQL database free tier to create and connect to a database directly from your editor at no cost.",
    );
    public static dabTitle = l10n.t("Data API builder");
    public static dabDescription = l10n.t(
        "Create REST, GraphQL, and MCP endpoints for your SQL database tables from a visual interface within Visual Studio Code. Configure entities, permissions, and deployment settings — then deploy locally with Docker.",
    );
    public static dabWithCopilotTitle = l10n.t("Data API builder with GitHub Copilot");
    public static dabWithCopilotDescription = l10n.t(
        "Generate REST, GraphQL, and MCP endpoints from your SQL database objects (tables). You can modify the configuration manually or through GitHub Copilot to plan and generate updates - then deploy locally with Docker.",
    );
    public static dabCopilotTitle = l10n.t("GitHub Copilot integration in Data API builder");
    public static dabCopilotDescription = l10n.t(
        "Generate Data API builder configurations using natural language through GitHub Copilot chat and agent tools. Describe your API requirements and let GitHub Copilot scaffold the configuration for you.",
    );
    public static sqlNotebooksTitle = l10n.t("SQL Notebooks");
    public static sqlNotebooksDescription = l10n.t(
        "Write and run SQL queries in native Visual Studio Code Jupyter notebooks with interactive results, sorting, filtering, and Markdown documentation.",
    );
    public static fabricQueryProfilerTitle = l10n.t("Fabric databases in Query Profiler");
    public static fabricQueryProfilerDescription = l10n.t(
        "The Query Profiler now supports SQL database in Microsoft Fabric connections, with new Azure SQL Database templates including {code-snippet-0} for lightweight T-SQL profiling.",
    );
    public static adsMigrationTitle = l10n.t(
        "Azure Data Studio Migration Toolkit - Now Including Keymap!",
    );
    public static adsMigrationDescription = l10n.t(
        "Migrate saved connections, connection groups, and connection settings from Azure Data Studio into the MSSQL extension. Additionally, the MSSQL Data Management Keymap can be installed to add familiar shortcuts from Azure Data Studio.",
    );
    public static dacpacTitle = l10n.t("Data-Tier Application (DACPAC / BACPAC) Import & Export");
    public static dacpacDescription = l10n.t(
        "Deploy and extract .dacpac files or import/export .bacpac packages using an integrated, streamlined workflow in the MSSQL extension.",
    );

    // Secondary content
    public static secondaryContentTitle = l10n.t("In case you missed it");
    public static secondaryContentDescription = l10n.t(
        "Previously released features you may not have explored yet.",
    );
    public static editDataTitle = l10n.t("Edit Data");
    public static editDataDescription = l10n.t(
        "View, add, edit, and delete table rows in an interactive grid with real-time validation and live DML script previews.",
    );
    public static fabricIntegrationTitle = l10n.t("Microsoft Fabric integration");
    public static fabricIntegrationDescription = l10n.t(
        "Browse Fabric workspaces and provision SQL databases in Fabric without leaving VS Code.",
    );
    public static sqlProjCodeAnalysisTitle = l10n.t("SQL Database Projects — Code Analysis");
    public static sqlProjCodeAnalysisDescription = l10n.t(
        "Analyze static code with customizable rulesets in SQL Database Projects.",
    );
    public static sqlFormatterTitle = l10n.t("SQL Formatter");
    public static sqlFormatterDescription = l10n.t(
        "Format T-SQL with expanded configuration options and greater control over query style and layout using the new SQL Formatter.",
    );

    // Sidebar content
    public static resourcesTitle = l10n.t("Resources");
    public static resourcesDescription = l10n.t("Explore tutorials, docs, and what's coming next.");
    public static feedbackTitle = l10n.t("Feedback");
    public static feedbackDescription = l10n.t("Help us improve by sharing your thoughts.");
    public static openNewBug = l10n.t("Open a new bug");
    public static requestNewFeature = l10n.t("Request a new feature");
    public static copilotSurvey = l10n.t("GitHub Copilot survey");
    public static gettingStartedTitle = l10n.t("Getting Started");
    public static gettingStartedDescription = l10n.t(
        "New to the MSSQL extension? Check out our quick-start guide.",
    );
    public static mssqlWalkthrough = l10n.t("MSSQL - VS Code walkthrough");
    public static copilotWalkthrough = l10n.t("GitHub Copilot - VS Code walkthrough");

    // Event banner
    public static sqlconSecondaryTitle = l10n.t({
        message: "Microsoft SQL\nCOMMUNITY CONFERENCE",
        comment: [
            "Subtitle under the SQLCON event name. Keep the line break; Microsoft SQL is a product name",
        ],
    });
    public static sqlconLocation = l10n.t({
        message: "ATLANTA",
        comment: ["City where the SQLCON conference takes place, shown in capital letters"],
    });
    public static sqlconDescription1 = l10n.t(
        "Discover how SQL Database in Fabric, Azure SQL, and SQL Server are redefining modern app development. Join engineers and peers pushing the limits of performance, AI integration, and developer productivity.",
    );
    public static sqlconDescription2 = l10n.t(
        "Use discount code {0} to save $200 on registration.",
    );
    public static sqlconRegister = l10n.t("Register");
    public static gettingStartedPageTitle = l10n.t("MSSQL Getting Started Page");
    public static gettingStartedPageDescription = l10n.t(
        "Easily start using the extension with one-click Microsoft SQL Agent skills installation, dev container templates, walkthrough, and learning resources.",
    );
}

export class Profiler {
    // Error messages
    public static failedToLaunchProfiler = (error: string) =>
        l10n.t({
            message: "Failed to launch profiler: {0}",
            args: [error],
            comment: ["{0} is the error message"],
        });
    public static failedToStartProfiler = (error: string) =>
        l10n.t({
            message: "Failed to start profiler: {0}",
            args: [error],
            comment: ["{0} is the error message"],
        });
    public static failedToCreateSession = (error: string) =>
        l10n.t({
            message: "Failed to create profiler session: {0}",
            args: [error],
            comment: ["{0} is the error message"],
        });
    public static connectionError = (error: string) =>
        l10n.t({
            message: "Connection error: {0}",
            args: [error],
            comment: ["{0} is the error message"],
        });
    public static failedToConnect = l10n.t("Failed to connect to the selected server.");
    public static noConnectionAvailable = l10n.t("No profiler connection available");
    public static noSavedConnections = l10n.t(
        "No saved connections found. Please create a connection first.",
    );
    public static noTemplatesAvailable = l10n.t("No profiler templates available");
    public static sessionCreationTimedOut = l10n.t("Session creation timed out");

    // XEL file error messages
    public static failedToOpenXelFile = (error: string) =>
        l10n.t({
            message: "Failed to open XEL file: {0}",
            args: [error],
            comment: ["{0} is the error message"],
        });
    public static invalidXelFile = l10n.t("The selected file is not a valid XEL file.");
    public static xelFileNotFound = l10n.t("The XEL file was not found.");
    public static xelFileAccessDenied = l10n.t("Access to the XEL file was denied.");

    // Validation messages
    public static sessionNameEmpty = l10n.t("Session name cannot be empty");
    public static sessionNameTooLong = (maxLength: number) =>
        l10n.t({
            message: "Session name must be {0} characters or less",
            args: [maxLength],
            comment: ["{0} is the maximum length"],
        });
    public static sessionNameInvalidChars = l10n.t(
        "Session name can only contain letters, numbers, underscores, and hyphens",
    );

    // Quick pick and input prompts
    public static selectTemplate = l10n.t("Select a profiler template");
    public static newSessionSelectTemplate = l10n.t("New Query Profiler - Select Template");
    public static enterSessionName = l10n.t("Enter a name for the new profiler session");
    public static sessionNamePlaceholder = l10n.t("MyProfilerSession");
    public static newSessionEnterName = l10n.t("New Query Profiler - Enter Name");
    public static engineLabel = (engineType: string) =>
        l10n.t({
            message: "Engine: {0}",
            args: [engineType],
            comment: ["{0} is the engine type"],
        });
    public static selectXelFile = l10n.t("Select XEL File");
    public static xelFileFilter = l10n.t("Extended Events Log Files");

    // Success messages
    public static sessionCreatedSuccessfully = (sessionName: string) =>
        l10n.t({
            message: "Profiler session '{0}' created successfully. Starting profiling...",
            args: [sessionName],
            comment: ["{0} is the session name"],
        });
    public static sessionStartedSuccessfully = (sessionName: string) =>
        l10n.t({
            message: "Profiler session '{0}' started successfully.",
            args: [sessionName],
            comment: ["{0} is the session name"],
        });
    public static profilerReady = l10n.t(
        "Profiler ready. Select a session from the dropdown and click Start to begin profiling.",
    );
    public static stoppingSession = (sessionName: string) =>
        l10n.t({
            message: 'Stopping profiler session "{0}"...',
            args: [sessionName],
            comment: ["{0} is the session name"],
        });
    public static loadingXelFile = (fileName: string) =>
        l10n.t({
            message: "Loading XEL file: {0}",
            args: [fileName],
            comment: ["{0} is the file name"],
        });
    public static xelFileReadOnlyDisconnectedNotification = (fileName: string) =>
        l10n.t({
            message:
                "Profiler is in read-only and disconnected mode for XEL file '{0}' and cannot start or create live sessions without a database connection.",
            args: [fileName],
            comment: ["{0} is the file name"],
        });
    public static xelFileReadOnlyDisconnectedTooltip = (fileName: string) =>
        l10n.t({
            message:
                "Profiler is in read-only and disconnected mode for XEL file '{0}' and cannot start or create live sessions without a database connection",
            args: [fileName],
            comment: ["{0} is the file name"],
        });

    // Status bar
    public static statusBarNoSession = l10n.t("Query Profiler: No session");
    public static statusBarTooltip = l10n.t("Query Profiler Session Status");

    // Panel titles
    public static panelTitleWithSession = (name: string) =>
        l10n.t({
            message: "Query Profiler: {0}",
            args: [name],
            comment: ["{0} is the file name or session name"],
        });
    public static panelTitleDefault = l10n.t("Query Profiler");
    public static stateRunning = l10n.t("Running");
    public static statePaused = l10n.t("Paused");
    public static stateStopped = l10n.t("Stopped");
    public static stateNotStarted = l10n.t("Not Started");
    public static stateReadOnly = l10n.t("Read-Only");
    public static eventsCount = (count: number) =>
        l10n.t({
            message: "{0} events",
            args: [count],
            comment: ["{0} is the number of events"],
        });
    public static eventsCountFiltered = (filtered: number, total: number) =>
        l10n.t({
            message: "{0}/{1} events",
            args: [filtered, total],
            comment: ["{0} is the filtered count, {1} is the total count"],
        });
    public static fileSessionLabel = (fileName: string) =>
        l10n.t({
            message: "File: {0}",
            args: [fileName],
            comment: ["{0} is the file name"],
        });

    // Details panel
    public static failedToOpenInEditor = (error: string) =>
        l10n.t({
            message: "Failed to open text in editor: {0}",
            args: [error],
            comment: ["{0} is the error message"],
        });

    // Export messages
    public static defaultExportFileName = l10n.t("profiler_events");
    public static exportToCsv = l10n.t("Export to CSV");
    public static exportSuccess = (filePath: string) =>
        l10n.t({
            message: "Profiler events exported successfully to {0}",
            args: [filePath],
            comment: ["{0} is the file path"],
        });
    public static openFile = Common.openFile;
    public static exportFailed = (error: string) =>
        l10n.t({
            message: "Failed to export profiler events: {0}",
            args: [error],
            comment: ["{0} is the error message"],
        });

    public static copiedToClipboard = l10n.t("Copied to clipboard");
    // Close prompt messages
    public static unexportedEventsMessage = l10n.t(
        "You have captured Profiler events that have not been exported. If you close now, you will lose all captured events. Do you want to export them to a CSV file?",
    );
    public static exportAndClose = l10n.t("Export & Close");
    public static closeWithoutExport = l10n.t("Close Without Export");
    public static closeSessionConfirmation = l10n.t(
        "Are you sure you want to close the current session? All captured events will be lost. You can export events to CSV from the toolbar before closing.",
    );
    // Database selection for Azure SQL
    public static selectDatabaseForProfiler = l10n.t(
        "Select a database for profiling (Azure SQL requires a specific database)",
    );
    public static noDatabasesFound = l10n.t(
        "No databases found on the server. Please check your connection.",
    );
}

export class BackupDatabase {
    public static backupDatabaseTitle = (databaseName: string) =>
        l10n.t({
            message: "Backup Database - {0}",
            args: [databaseName],
            comment: ["{0} is the database name"],
        });
    public static backupName = l10n.t("Backup Name");
    public static recoveryModel = l10n.t("Recovery Model");
    public static full = l10n.t("Full");
    public static bulkLogged = l10n.t("Bulk-logged");
    public static simple = l10n.t("Simple");
    public static backupType = l10n.t("Backup Type");
    public static differential = l10n.t("Differential");
    public static transactionLog = l10n.t("Transaction Log");
    public static copyOnly = l10n.t("Copy-only Backup");
    public static saveToUrl = l10n.t("Save backup to URL");
    public static azureAccount = l10n.t("Azure Account");
    public static azureAccountIsRequired = l10n.t("Azure Account is required");
    public static tenant = l10n.t("Tenant");
    public static tenantIsRequired = l10n.t("Tenant is required");
    public static storageAccount = l10n.t("Storage Account");
    public static storageAccountIsRequired = l10n.t("Storage Account is required");
    public static selectAStorageAccount = l10n.t("Select a storage account");
    public static blobContainer = l10n.t("Blob Container");
    public static selectABlobContainer = l10n.t("Select a blob container");
    public static blobContainerIsRequired = l10n.t("Blob Container is required");
    public static subscription = l10n.t("Subscription");
    public static selectASubscription = l10n.t("Select a subscription");
    public static subscriptionIsRequired = l10n.t("Subscription is required");
    public static backupFiles = l10n.t("Backup Files");
    public static compression = l10n.t("Compression");
    public static backupCompression = l10n.t("Set backup Compression");
    public static useDefault = l10n.t("Use the default server setting");
    public static compressBackup = l10n.t("Compress backup");
    public static doNotCompressBackup = l10n.t("Do not compress backup");
    public static media = l10n.t("Media");
    public static append = l10n.t("Append to the existing backup set");
    public static overwrite = l10n.t("Overwrite all existing backup sets");
    public static create = l10n.t("Backup to a new media set");
    public static unavailableForBackupsToExistingFiles = l10n.t(
        "Unavailable for backups to existing files",
    );
    public static pleaseChooseValidMediaOption = l10n.t("Please choose a valid media option");
    public static backupMediaSet = l10n.t("Set backup Media Set");
    public static newMediaSetName = l10n.t("New media set name");
    public static mediaSetNameIsRequired = l10n.t("Media set name is required");
    public static newMediaSetDescription = l10n.t("New media set description");
    public static mediaSetDescriptionIsRequired = l10n.t("Media set description is required");
    public static reliability = l10n.t("Reliability");
    public static performChecksum = l10n.t("Perform checksum before writing to media");
    public static verifyBackup = l10n.t("Verify backup when finished");
    public static continueOnError = l10n.t("Continue on error");
    public static truncateLog = l10n.t("Truncate the transaction log");
    public static backupTail = l10n.t("Backup the tail of the log");
    public static expiration = l10n.t("Expiration");
    public static retainDays = l10n.t("Set backup retain days");
    public static encryption = l10n.t("Encryption");
    public static enableEncryption = l10n.t("Use encryption for this backup");
    public static encryptionAlgorithm = l10n.t("Encryption Algorithm");
    public static encryptionType = l10n.t("Encryption Type");
    public static backupFileTypes = l10n.t("Backup Files (*.bak, *.log, *.trn)");
    public static allFiles = l10n.t("All Files (*.*)");
    public static noTenantsFound = l10n.t("No tenants found");
    public static noSubscriptionsFound = l10n.t("No subscriptions found");
    public static noStorageAccountsFound = l10n.t("No storage accounts found");
    public static noBlobContainersFound = l10n.t("No blob containers found");
    public static generatingSASKeyFailedWithError = (errorMessage: string) => {
        return l10n.t({
            message: "Generating SAS key failed: {0}",
            args: [errorMessage],
            comment: ["{0} is the error message"],
        });
    };
    public static unableToLoadBackupConfig = l10n.t(
        "Unable to load backup configuration. Please try again.",
    );
    public static couldNotConnectToDatabase = (database: string) => {
        return l10n.t({
            message: "Could not connect to database: {0}",
            args: [database],
            comment: ["{0} is the database name"],
        });
    };
    public static azureSqlDbNotSupported = l10n.t(
        "Azure SQL Database is not supported for backup.",
    );
}

export class FlatFileImport {
    public static serviceStarting = (serviceName: string) =>
        l10n.t({
            message: "Starting '{0}'...",
            args: [serviceName],
            comment: ["{0} is the service name"],
        });
    public static serviceStarted = (serviceName: string) =>
        l10n.t({
            message: "'{0}' started.",
            args: [serviceName],
            comment: ["{0} is the service name"],
        });
    public static serviceStartFailed = (serviceName: string, errorMessage: string) =>
        l10n.t({
            message: "Failed to start '{0}': {1}",
            args: [serviceName, errorMessage],
            comment: ["{0} is the service name", "{1} is the error message"],
        });
    public static flatFileImportTitle = l10n.t("Import Flat File");
    public static databaseTheTableIsCreatedIn = l10n.t("Database the table is created in");
    public static locationOfTheFileToBeImported = l10n.t("Location of the file to be imported");
    public static newTableName = l10n.t("New Table Name");
    public static tableSchema = l10n.t("Table Schema");
    public static importFileTypes = l10n.t("CSV/TXT Files (*.csv;*.txt)");
    public static noDatabasesFoundToImportInto = l10n.t("No databases found to import into.");
    public static selectFileToImport = l10n.t("Select file to import");
    public static databaseRequired = l10n.t("Database is required");
    public static importFileRequired = l10n.t("Import file is required");
    public static tableNameRequired = l10n.t("Table name is required");
    public static schemaRequired = l10n.t("Schema is required");
    public static fetchTablePreviewError = l10n.t("Error fetching the table preview.");
    public static fetchSchemasError = l10n.t("Error fetching schemas for the selected database.");
    public static loadingSchemas = l10n.t("Loading schemas...");
    public static noSchemasFound = l10n.t("No schemas found");
    public static importFailed = l10n.t("Failed to import file.");
    public static flatFilePathTooltip = l10n.t(
        "Please ensure the file is not open in another application before importing",
    );
}

export class RestoreDatabase {
    public static restoreDatabaseTitle = l10n.t("Restore Database");
    public static sourceDatabase = l10n.t("Source Database");
    public static targetDatabase = l10n.t("Target Database");
    public static files = l10n.t("Files");
    public static relocateDbFiles = l10n.t("Relocate all files");
    public static general = l10n.t("General");
    public static overwriteExistingDb = l10n.t("Overwrite the existing database");
    public static overwriteExistingDbTooltip = l10n.t(
        "Uses the WITH REPLACE option during restore",
    );
    public static preserveReplicationSettings = l10n.t("Preserve the replication settings");
    public static preserveReplicationSettingsTooltip = l10n.t(
        "Uses the WITH KEEP_REPLICATION option during restore",
    );
    public static restrictAccessToRestoredDb = l10n.t("Restrict access to the restored database");
    public static restrictAccessToRestoredDbTooltip = l10n.t(
        "Uses the WITH RESTRICTED_USER option during restore",
    );
    public static recoveryState = l10n.t("Recovery state");
    public static restoreWithRecovery = l10n.t("RESTORE WITH RECOVERY");
    public static restoreWithNoRecovery = l10n.t("RESTORE WITH NORECOVERY");
    public static restoreWithStandby = l10n.t("RESTORE WITH STANDBY");
    public static dataFileFolder = l10n.t("Data file folder");
    public static logFileFolder = l10n.t("Log file folder");
    public static standbyFile = l10n.t("Standby file");
    public static tailLogBackup = l10n.t("Tail-log backup");
    public static takeTailLogBackup = l10n.t("Take tail-log backup before restore");
    public static leaveSourceDatabase = l10n.t("Leave the source database in the restoring state");
    public static leaveSourceDatabaseTooltip = l10n.t(
        "Uses the WITH NORECOVERY option during restore",
    );
    public static tailLogBackupFile = l10n.t("Tail-log backup file");
    public static serverConnections = l10n.t("Server Connections");
    public static closeExistingConnections = l10n.t(
        "Close existing connections to destination database",
    );
    public static blob = l10n.t("Blob");
    public static selectABlob = l10n.t("Select a blob");
    public static blobIsRequired = l10n.t("Blob is required");
    public static blobDatabaseError = l10n.t("Blob does not contain a valid database backup");
    public static noBlobsFound = l10n.t("No blobs found");
    public static backupFileDatabaseError = l10n.t(
        "Selected backup file does not contain a valid database backup",
    );
    public static cannotGenerateScriptWithNoRestorePlan = l10n.t(
        "Cannot generate script without a restore plan",
    );
    public static pleaseChooseAtLeastOneBackupSetToRestore = l10n.t(
        "Please choose at least one backup set to restore",
    );
    public static noDatabasesWithBackups = l10n.t("No databases with backups found");
    public static azureSqlDbNotSupported = l10n.t(
        "Azure SQL Database is not supported for restore.",
    );
}

export class ServiceClient {
    public static runtimeNotFoundError = l10n.t(
        "A required .NET runtime could not be found or installed.",
    );
    public static unableToStartService = (errorMessage: string) =>
        l10n.t({
            message:
                "The SQL Server extension couldn't start because its required background service failed to launch. Install the offline VSIX for your operating system, or check your network connection and try again. Details: {0}",
            args: [errorMessage],
            comment: ["{0} is the error message"],
        });
    public static downloadOfflineVsix = l10n.t("Download offline VSIX");
    public static copyLinkToClipboard = l10n.t("Copy link");
    public static linkCopiedToClipboard = l10n.t("Link copied to clipboard");

    public static serviceCrashed = (name: string, error: string) =>
        l10n.t({
            message: "The {0} service has crashed. Details: {1}",
            args: [name, error],
            comment: ["{0} is the service name", "{1} is the error message"],
        });
    public static viewKnownIssues = l10n.t("View known issues");

    public static installFailedStatusText = l10n.t("Service installation failed.");
}

export class Formatter {
    public static parseError = l10n.t(
        "SQL formatting could not be completed because the T-SQL could not be fully parsed. If you believe the syntax is valid, please send feedback.",
    );
    public static sendFeedback = l10n.t("Send Feedback");
}

export const azureSignInFailed = l10n.t("Azure sign in failed.");

export const selectSubscriptions = l10n.t("Select subscriptions");

export const errorLoadingAzureSubscriptions = l10n.t("Error loading Azure subscriptions.");

export const azureSubscriptionNotFoundInCache = l10n.t("Azure subscription not found in cache.");

export function invalidConnectionString0(arg0: string | number | boolean) {
    return l10n.t("Invalid connection string: {0}", arg0);
}

export const serializationFailed = l10n.t("Serialization failed");

export const azureMFA = l10n.t("Azure MFA");

export const windowsAuthentication = l10n.t("Windows Authentication");

export const enabled = l10n.t("Enabled");

export const disabled = l10n.t("Disabled");

export const server = l10n.t("Server");

export const database = l10n.t("Database");

export const authenticationType = l10n.t("Authentication Type");

export const user = l10n.t("User");

export const port = l10n.t("Port");

export const sqlContainerName = l10n.t("SQL Container Name");

export const sqlContainerVersion = l10n.t("SQL Container Version");

export const applicationIntent = l10n.t("Application Intent");

export const connectionTimeout = l10n.t("Connection Timeout");

export const commandTimeout = l10n.t("Command Timeout");

export const alwaysEncrypted = l10n.t("Always Encrypted");

export const replication = l10n.t("Replication");

export function loc0Filtered(arg0: string | number | boolean) {
    return l10n.t("{0} (filtered)", arg0);
}

export const objectExplorerFilter = l10n.t("Object Explorer Filter");

export const descriptionForTheTable = l10n.t("Description for the table.");

export const description = l10n.t("Description");

export const theNameOfTheColumnObject = l10n.t("The name of the column object.");

export const name = l10n.t("Name");

export const displaysTheDescriptionOfTheColumn = l10n.t("Displays the description of the column");

export const description2 = l10n.t("Description");

export const displaysTheUnifiedDataTypeIncludingLength = l10n.t(
    "Displays the unified data type (including length, scale and precision) for the column",
);

export const dataType = l10n.t("Data Type");

export const displaysTheDataTypeNameForThe = l10n.t("Displays the data type name for the column");

export const typeLabel = l10n.t("Type");

export const theMaximumLengthInCharactersThatCan = l10n.t(
    "The maximum length (in characters) that can be stored in this database object.",
);

export const length = l10n.t("Length");

export const aPredefinedGlobalDefaultValueForThe = l10n.t(
    "A predefined global default value for the column or binding.",
);

export const defaultValue = l10n.t("Default Value");

export const specifiesWhetherTheColumnMayHaveA = l10n.t(
    "Specifies whether the column may have a NULL value.",
);

export const allowNulls = l10n.t("Allow Nulls");

export const specifiesWhetherTheColumnIsIncludedIn = l10n.t(
    "Specifies whether the column is included in the primary key for the table.",
);

export const primaryKey = l10n.t("Primary Key");

export const forNumericDataTheMaximumNumberOf = l10n.t(
    "For numeric data, the maximum number of decimal digits that can be stored in this database object.",
);

export const precision = l10n.t("Precision");

export const forNumericDataTheMaximumNumberOf2 = l10n.t(
    "For numeric data, the maximum number of decimal digits that can be stored in this database object to the right of decimal point.",
);

export const scale = l10n.t("Scale");

export const columns = l10n.t("Columns");

export const column = l10n.t("Column");

export const newColumn = l10n.t("New Column");

export const theNameOfTheColumn = l10n.t("The name of the column.");

export const column2 = l10n.t("Column");

export const nameOfThePrimaryKey = l10n.t("Name of the primary key.");

export const name2 = l10n.t("Name");

export const theDescriptionOfThePrimaryKey = l10n.t("The description of the primary key.");

export const description3 = l10n.t("Description");

export const columnsInThePrimaryKey = l10n.t("Columns in the primary key.");

export const primaryKeyColumns = l10n.t("Primary Key Columns");

export const primaryKeyColumns2 = l10n.t("Primary Key Columns");

export const addColumn = l10n.t("Add Column");

export const theNameOfTheColumn2 = l10n.t("The name of the column.");

export const column3 = l10n.t("Column");

export const theNameOfTheIndex = l10n.t("The name of the index.");

export const name3 = l10n.t("Name");

export const theDescriptionOfTheIndex = l10n.t("The description of the index.");

export const description4 = l10n.t("Description");

export const theColumnsOfTheIndex = l10n.t("The columns of the index.");

export const columns2 = l10n.t("Columns");

export const addColumn2 = l10n.t("Add Column");

export const indexes = l10n.t("Indexes");

export const index = l10n.t("Index");

export const newIndex = l10n.t("New Index");

export const foreignColumn = l10n.t("Foreign Column");

export const column4 = l10n.t("Column");

export const theNameOfTheForeignKey = l10n.t("The name of the foreign key.");

export const name4 = l10n.t("Name");

export const theDescriptionOfTheForeignKey = l10n.t("The description of the foreign key.");

export const description5 = l10n.t("Description");

export const theTableWhichContainsThePrimaryOr = l10n.t(
    "The table which contains the primary or unique key column.",
);

export const foreignTable = l10n.t("Foreign Table");

export const theBehaviorWhenAUserTriesTo = l10n.t(
    "The behavior when a user tries to update a row with data that is involved in a foreign key relationship.",
);

export const onUpdateAction = l10n.t("On Update Action");

export const theBehaviorWhenAUserTriesTo2 = l10n.t(
    "The behavior when a user tries to delete a row with data that is involved in a foreign key relationship.",
);

export const onDeleteAction = l10n.t("On Delete Action");

export const theMappingBetweenForeignKeyColumnsAnd = l10n.t(
    "The mapping between foreign key columns and primary key columns.",
);

export const columns3 = l10n.t("Columns");

export const columns4 = l10n.t("Columns");

export const newColumnMapping = l10n.t("New Column Mapping");

export const foreignKeys = l10n.t("Foreign Keys");

export const foreignKey = l10n.t("Foreign Key");

export const newForeignKey = l10n.t("New Foreign Key");

export const theNameOfTheCheckConstraint = l10n.t("The name of the check constraint.");

export const name5 = l10n.t("Name");

export const theDescriptionOfTheCheckConstraint = l10n.t(
    "The description of the check constraint.",
);

export const description6 = l10n.t("Description");

export const theExpressionDefiningTheCheckConstraint = l10n.t(
    "The expression defining the check constraint.",
);

export const expression = l10n.t("Expression");

export const checkConstraints = l10n.t("Check Constraints");

export const checkConstraint = l10n.t("Check Constraint");

export const newCheckConstraint = l10n.t("New Check Constraint");

export const columns5 = l10n.t("Columns");

export const primaryKey2 = l10n.t("Primary Key");

export const indexes2 = l10n.t("Indexes");

export const foreignKeys2 = l10n.t("Foreign Keys");

export const checkConstraints2 = l10n.t("Check Constraints");

export const advancedOptions = l10n.t("Advanced Options");

export class SqlSymbolRename {
    public static renameNotSupportedAtPosition = l10n.t(
        "Rename is not supported at this position.",
    );
    public static renameOnlyInProjectFiles = l10n.t(
        "Rename is only supported for SQL files that are part of an open SQL project. Open the project in the Database Projects panel first.",
    );
    public static renameNotSupportedForSymbol = l10n.t("Please select a valid symbol.");
    public static renameRequestFailed = (message: string): string =>
        l10n.t("Rename request failed: {0}", message);
    public static noRenameableSymbolAtCursor = l10n.t("No renameable symbol found at cursor.");
}

export class SqlMoveToSchema {
    public static moveToSchemaTitle = l10n.t("Move to Schema...");
    public static moveToSchemaOnlyInProjectFiles = l10n.t(
        "Move to Schema is only supported for SQL files that are part of an open SQL project. Open the project in the Database Projects panel first.",
    );
    public static selectTargetSchemaPlaceholder = (currentSchema?: string): string =>
        currentSchema
            ? l10n.t("Current Schema: {0}, Select the new schema:", currentSchema)
            : l10n.t("Select the target schema");
    public static noSchemasFound = l10n.t("No schemas were found in the project.");
    public static noMovableSymbolAtCursor = l10n.t(
        "No object that can be moved to another schema was found at the cursor.",
    );
    public static moveToSchemaRequestFailed = (message: string): string =>
        l10n.t("Move to Schema request failed: {0}", message);
    public static resolveRefactorLogFailed = (message: string): string =>
        l10n.t("Failed to resolve the refactor log for this file: {0}", message);
    public static previewLabel = (targetSchema: string): string =>
        l10n.t("Move to schema '{0}'", targetSchema);
    public static moveFileFailed = (message: string): string =>
        l10n.t("Failed to move file to the new schema folder: {0}", message);
    public static moveFileRejected = l10n.t("The move was rejected or could not be completed.");
    public static sqlprojUpdateFailed = (message: string): string =>
        l10n.t("Failed to update the .sqlproj after moving the file: {0}", message);
}
export class SpatialBasemap {
    public static privateNetworkConsent = (name: string) =>
        l10n.t(
            "Allow map layer {0} to connect to private or local network addresses, including services on this machine? Only enable this for a provider you trust.",
            name,
        );
    public static noCredentialSources = l10n.t(
        "Configure a map layer with a credentialRef in mssql.queryStudio.spatial.basemap.sources first.",
    );
    public static selectCredentialSource = l10n.t(
        "Select the map layer whose credential you want to set",
    );
    public static credentialPrompt = l10n.t(
        "Enter the map provider bearer token. Leave empty to remove the stored credential.",
    );
    public static invalidCredential = l10n.t("The credential cannot contain line breaks.");
    public static credentialSaved = l10n.t("Map layer credential updated.");
    public static addOpenStreetMap = l10n.t("Add OpenStreetMap");
    public static dontAskAgain = l10n.t("Don't Ask Again");
    public static setupOfferMessage = l10n.t(
        "Spatial results can draw your data over a world map. Add OpenStreetMap as a map layer? The tile provider receives only the tile coordinates of the area you view — never your query results.",
    );
    public static setupConfirmation = l10n.t(
        "OpenStreetMap added. Pick it from the Layers dropdown in the spatial results pane.",
    );
    public static enable = l10n.t("Enable");
    public static viewProviderTerms = l10n.t("View provider terms");
    public static consentPrompt = (displayName: string, attributionText: string) =>
        l10n.t({
            message:
                'Enable online map layer "{0}"? The provider ({1}) will receive tile coordinates that reveal the approximate area you view. Query results, labels, SQL text, and credentials are not sent as map data.',
            args: [displayName, attributionText],
            comment: [
                "{0} is the configured display name of the map layer",
                "{1} is the provider attribution text",
            ],
        });
    public static tileCacheCleared = l10n.t("Spatial map tile cache cleared.");
    public static consentCleared = l10n.t(
        "Spatial map layer consent cleared. Online layers will ask again before their next use.",
    );
}

/** Strings for the Projects workspace surface (src/dataWorkspace). */
export class DataWorkspace {
    public static ExtensionActivationError = (extensionId: string, error: string): string => {
        return l10n.t(
            "Failed to load the project provider extension '{0}'. Error message: {1}",
            extensionId,
            error,
        );
    };
    public static UnknownProjectsError = (projectFiles: string[]): string => {
        return l10n.t(
            "No provider was found for the following projects: {0}",
            projectFiles.join(os.EOL),
        );
    };
    public static SelectProjectFileActionName = l10n.t("Select");
    public static AllProjectTypes = l10n.t("All Project Types");
    public static ProviderNotFoundForProjectTypeError = (projectType: string): string => {
        return l10n.t("No provider was found for project type with id: '{0}'", projectType);
    };
    public static projectFailedToLoad = (project: string, error: string) => {
        return l10n.t(
            "Project '{0}' failed to load: {1}  To view more details, [open the developer console](command:workbench.action.toggleDevTools).",
            project,
            error,
        );
    };
    public static fileDoesNotExist = (name: string): string => {
        return l10n.t("File '{0}' doesn't exist", name);
    };
    public static projectNameNull = l10n.t("Project name is null");
    public static noPreviousData = (tableName: string): string => {
        return l10n.t(
            "Prior {0} for the current project will appear here, please run to see the results.",
            tableName,
        );
    };
    public static gitCloneMessage = (url: string): string => {
        return l10n.t("Cloning git repository '{0}'...", url);
    };
    public static gitCloneError = l10n.t(
        "Error during git clone. View git output for more details",
    );
    public static openedProjectsUndefinedAfterRefresh = l10n.t(
        "List of opened projects should not be undefined after refresh from disk.",
    );
    public static dragAndDropNotSupported = l10n.t(
        "This project type does not support drag and drop.",
    );
    public static onlyMovingOneFileIsSupported = l10n.t(
        "Only moving one file at a time is supported.",
    );
    public static noProjectProvidingExtensionsInstalled = l10n.t(
        "No database project extensions are installed. Please install a database project extension to use this feature.",
    );
    // UI
    public static OkButtonText = l10n.t("OK");
    public static BrowseButtonText = l10n.t("Browse");
    public static BrowseEllipsis = l10n.t("Browse...");
    public static OpenButtonText = l10n.t("Open");
    public static CreateButtonText = l10n.t("Create");
    public static Select = l10n.t("Select");
    // New Project Dialog
    public static NewProjectDialogTitle = l10n.t("Create new database project");
    public static TypeTitle = l10n.t("Type");
    public static ProjectNameTitle = l10n.t("Name");
    public static ProjectNamePlaceholder = l10n.t("Enter project name");
    public static EnterProjectName = l10n.t("Enter Project Name");
    public static ProjectLocationTitle = l10n.t("Location");
    public static ProjectLocationPlaceholder = l10n.t("Select location to create project");
    public static ProjectParentDirectoryNotExistError = (location: string): string => {
        return l10n.t(
            "The selected project location '{0}' does not exist or is not a directory.",
            location,
        );
    };
    public static ProjectDirectoryAlreadyExistError = (
        projectName: string,
        location: string,
    ): string => {
        return l10n.t(
            "There is already a directory named '{0}' in the selected location: '{1}'.",
            projectName,
            location,
        );
    };
    public static ProjectDirectoryAlreadyExistErrorShort = (projectName: string) => {
        return l10n.t(
            "Directory '{0}' already exists in the selected location, please choose another",
            projectName,
        );
    };
    public static SelectProjectType = l10n.t("Select Database Project Type");
    public static SelectProjectLocation = l10n.t("Select Project Location");
    public static NameCannotBeEmpty = l10n.t("Name cannot be empty");
    public static TargetPlatform = l10n.t("Target Platform");
    public static SdkStyleProject = l10n.t("SDK-style project");
    public static LearnMore = l10n.t("Learn More");
    public static YesRecommended = l10n.t("Yes (Recommended)");
    public static No = l10n.t("No");
    public static Yes = l10n.t("Yes");
    public static SdkLearnMorePlaceholder = l10n.t(
        'Click "Learn More" button for more information about SDK-style projects',
    );
    public static Default = l10n.t("Default");
    public static SelectTargetPlatform = l10n.t("Select Target Platform");
    public static LocalDevInfo = (target: string) =>
        l10n.t(
            'Click "Learn more" button for more information about local development experience to {0}',
            target,
        );
    public static undefinedFilenameErrorMessage = l10n.t("Undefined name");
    public static filenameEndingIsPeriodErrorMessage = l10n.t("File name cannot end with a period");
    public static whitespaceFilenameErrorMessage = l10n.t("File name cannot be whitespace");
    public static invalidFileCharsErrorMessage = l10n.t("Invalid file characters");
    public static reservedWindowsFilenameErrorMessage = l10n.t(
        "This file name is reserved for use by Windows. Choose another name and try again",
    );
    public static reservedValueErrorMessage = l10n.t(
        "Reserved file name. Choose another name and try again",
    );
    public static trailingWhitespaceErrorMessage = l10n.t(
        "File name cannot start or end with whitespace",
    );
    public static tooLongFilenameErrorMessage = l10n.t("File name cannot be over 255 characters");
    public static confirmCreateProjectWithBuildTaskDialogName = l10n.t(
        "Do you want to configure SQL project build as the default build configuration for this folder?",
    );
    //Open Existing Dialog
    public static OpenExistingDialogTitle = l10n.t("Open Existing Project");
    public static FileNotExistError = (fileType: string, filePath: string): string => {
        return l10n.t(
            "The selected {0} file '{1}' does not exist or is not a file.",
            fileType,
            filePath,
        );
    };
    public static CloneParentDirectoryNotExistError = (location: string): string => {
        return l10n.t(
            "The selected clone path '{0}' does not exist or is not a directory.",
            location,
        );
    };
    public static Project = l10n.t("Project");
    public static LocationSelectorTitle = l10n.t("Location");
    public static ProjectFilePlaceholder = l10n.t("Select project file");
    public static WorkspacePlaceholder = (workspaceFileExtension: string) =>
        l10n.t("Select workspace ({0}) file", workspaceFileExtension);
    public static ProjectAlreadyOpened = (path: string): string => {
        return l10n.t("Project '{0}' is already opened.", path);
    };
    public static Local = l10n.t("Local");
    public static RemoteGitRepo = l10n.t("Remote git repository");
    public static GitRepoUrlTitle = l10n.t("Git repository URL");
    public static GitRepoUrlPlaceholder = l10n.t("Enter remote git repository URL");
    public static LocalClonePathTitle = l10n.t("Local clone path");
    public static LocalClonePathPlaceholder = l10n.t("Select location to clone repository locally");
    public static ProjectFileTitle = l10n.t("Project file");
    // Dashboard dialog
    public static Refresh = l10n.t("Refresh");
}

export class SqlDataPlane {
    public static openWithProvider = (alternativeDisplayName: string): string =>
        l10n.t({
            message: "Open with {0}",
            args: [alternativeDisplayName],
            comment: ["{0} is the display name of the alternative SQL data plane provider"],
        });

    public static fallbackPrompt = (
        missingCapabilities: string,
        currentDisplayName: string,
    ): string =>
        l10n.t({
            message: "This connection requires {0}, which {1} does not support.",
            args: [missingCapabilities, currentDisplayName],
            comment: [
                "{0} is a list of required capabilities",
                "{1} is the display name of the current SQL data plane provider",
            ],
        });

    public static fallbackNotification = (
        missingCapabilities: string,
        currentDisplayName: string,
        alternativeDisplayName: string,
    ): string =>
        l10n.t({
            message:
                "This connection requires {0}, which {1} does not support. Connected with {2} instead.",
            args: [missingCapabilities, currentDisplayName, alternativeDisplayName],
            comment: [
                "{0} is a list of required capabilities",
                "{1} is the display name of the current SQL data plane provider",
                "{2} is the display name of the alternative SQL data plane provider",
            ],
        });
}

export class MetadataCache {
    public static notEnabled = l10n.t(
        "The metadata cache is not enabled. Enable mssql.metadataCache.enabled and reload the window.",
    );
    public static cleared = l10n.t("MSSQL metadata cache cleared.");
    public static noEntries = l10n.t("The metadata cache has no entries to clear.");
    public static clearForConnectionTitle = l10n.t("Clear cached metadata for a connection");
    public static capturedAt = (capturedAtUtc: string): string =>
        l10n.t({
            message: "captured {0}",
            args: [capturedAtUtc],
            comment: ["{0} is the UTC timestamp when the metadata cache entry was captured"],
        });
    public static entryCleared = l10n.t("MSSQL metadata cache entry cleared.");
}

export class Metadata {
    public static dataPlaneRequired = l10n.t(
        "Metadata requires mssql.enableExperimentalFeatures and mssql.sqlDataPlane.enabled to be enabled.",
    );
}

export class SqlProjects {
    private static readonly dataSourcesFileName = "datasources.json";
    private static readonly illegalSqlCmdChars = ["$", "@", "#", '"', "'", "-"];

    public static checkoutOutputMessage = l10n.t("Check output pane for more details");

    public static emptyProjectTypeDisplayName = l10n.t("SQL Server Database");

    public static emptyProjectTypeDescription = l10n.t(
        "Develop and publish schemas for SQL Server databases starting from an empty project",
    );

    public static edgeProjectTypeDisplayName = l10n.t("Azure SQL Edge Database");

    public static edgeProjectTypeDescription = l10n.t(
        "Start with the core pieces to develop and publish schemas for Azure SQL Edge Database",
    );

    public static emptySdkProjectTypeDisplayName = l10n.t("SQL Database (SDK)");

    public static emptySdkProjectTypeDescription = l10n.t(
        "Develop and publish schemas for SQL databases with Microsoft.Build.Sql, starting from an empty SDK-style project.",
    );

    public static emptyAzureDbProjectTypeDisplayName = l10n.t("Azure SQL Database");

    public static emptyAzureDbProjectTypeDescription = l10n.t(
        "Develop and publish schemas for Azure SQL Database starting from an empty project",
    );

    public static addItemAction = l10n.t("Add Item");

    public static schemaCompareAction = l10n.t("Schema Compare");

    public static buildAction = l10n.t("Build");

    public static publishAction = l10n.t("Publish");

    public static changeTargetPlatformAction = l10n.t("Change Target Platform");

    public static Status = l10n.t("Status");

    public static Time = l10n.t("Time");

    public static Date = l10n.t("Date");

    public static TargetPlatform = l10n.t("Target Platform");

    public static TargetServer = l10n.t("Target Server");

    public static TargetDatabase = l10n.t("Target Database");

    public static BuildHistory = l10n.t("Build History");

    public static PublishHistory = l10n.t("Publish History");

    public static Success = l10n.t("Success");

    public static Failed = l10n.t("Failed");

    public static InProgress = l10n.t("In progress");

    public static hr = l10n.t("hr");

    public static min = l10n.t("min");

    public static sec = l10n.t("sec");

    public static msec = l10n.t("msec");

    public static at = l10n.t("at");

    public static databaseReferencesNodeName = l10n.t("Database References");

    public static sqlcmdVariablesNodeName = l10n.t("SQLCMD Variables");

    public static sqlConnectionStringFriendly = l10n.t("SQL connection string");

    public static yesString = l10n.t("Yes");

    public static openEulaString = l10n.t("Open License Agreement");

    public static noString = l10n.t("No");

    public static noStringDefault = l10n.t("No (default)");

    public static okString = l10n.t("Ok");

    public static selectString = l10n.t("Select");

    public static selectFileString = l10n.t("Select File");

    public static dacpacFiles = l10n.t("dacpac Files");

    public static publishSettingsFiles = l10n.t("Publish Settings File");

    public static file = l10n.t("File");

    public static flat = l10n.t("Flat");

    public static objectType = l10n.t("Object Type");

    public static schema = l10n.t("Schema");

    public static schemaObjectType = l10n.t("Schema/Object Type");

    public static defaultProjectNameStarter = l10n.t("DatabaseProject");

    public static location = l10n.t("Location");

    public static reloadProject = l10n.t("Would you like to reload your database project?");

    public static learnMore = l10n.t("Learn More");

    public static newObjectNamePrompt(objectType: string) {
        return l10n.t("New {0} name:", objectType);
    }

    public static deleteConfirmation(toDelete: string) {
        return l10n.t("Are you sure you want to delete {0}?", toDelete);
    }

    public static deleteConfirmationContents(toDelete: string) {
        return l10n.t("Are you sure you want to delete {0} and all of its contents?", toDelete);
    }

    public static deleteReferenceConfirmation(toDelete: string) {
        return l10n.t("Are you sure you want to delete the reference to {0}?", toDelete);
    }

    public static deleteSqlCmdVariableConfirmation(toDelete: string) {
        return l10n.t("Are you sure you want to delete the SQLCMD Variable '{0}'?", toDelete);
    }

    public static selectTargetPlatform(currentTargetPlatform: string) {
        return l10n.t(
            "Current target platform: {0}. Select new target platform",
            currentTargetPlatform,
        );
    }

    public static currentTargetPlatform(projectName: string, currentTargetPlatform: string) {
        return l10n.t(
            "Target platform of the project {0} is now {1}",
            projectName,
            currentTargetPlatform,
        );
    }

    public static projectUpdatedToSdkStyle(projectName: string) {
        return l10n.t(
            "The project {0} has been updated to be an SDK-style project. Click 'Learn More' for details on the Microsoft.Build.Sql SDK and ways to simplify the project file.",
            projectName,
        );
    }

    public static convertToSdkStyleConfirmation(projectName: string) {
        return l10n.t(
            "The project '{0}' will not be fully compatible with SSDT after conversion. A backup copy of the project file will be created in the project folder prior to conversion. More information is available at https://aka.ms/sqlprojsdk. Continue with converting to SDK-style project?",
            projectName,
        );
    }

    public static updatedToSdkStyleError(projectName: string) {
        return l10n.t(
            "Converting the project {0} to SDK-style was unsuccessful. Changes to the .sqlproj have been rolled back.",
            projectName,
        );
    }

    public static enterNewName = l10n.t("Enter new name");

    public static addProjectGuidLabel = l10n.t("Add ProjectGuid");

    public static missingProjectGuids(count: number, projectNames: string[]): string {
        if (count === 1) {
            return l10n.t(
                "Project '{0}' is missing a ProjectGuid. A unique ProjectGuid helps identify the project for cross-project references. Would you like one to be added?",
                projectNames[0],
            );
        }
        return l10n.t(
            "{0} projects in this workspace are missing a ProjectGuid. A unique ProjectGuid helps identify projects for cross-project references. Would you like one to be added to each project?\n\nProjects:\n{1}",
            count,
            projectNames.map((n) => `'${n}'`).join(", "),
        );
    }

    public static publishDialogName = l10n.t("Publish project");

    public static publish = l10n.t("Publish");

    public static cancelButtonText = l10n.t("Cancel");

    public static databaseNameLabel = l10n.t("Database");

    public static targetConnectionLabel = l10n.t("Connection");

    public static dataSourceRadioButtonLabel = l10n.t("Data sources");

    public static connectionRadioButtonLabel = l10n.t("Connections");

    public static dataSourceDropdownTitle = l10n.t("Data source");

    public static noDataSourcesText = l10n.t("No data sources in this project");

    public static loadProfilePlaceholderText = l10n.t("Load profile...");

    public static profileReadError = (err: any) =>
        l10n.t("Error loading the publish profile. {0}", getErrorMessage(err));

    public static sqlCmdVariables = l10n.t("SQLCMD Variables");

    public static sqlCmdVariableColumn = l10n.t("Name");

    public static sqlCmdValueColumn = l10n.t("Value");

    public static revertSqlCmdVarsButtonTitle = l10n.t("Revert values to project defaults");

    public static profile = l10n.t("Profile");

    public static selectConnection = l10n.t("Select connection");

    public static server = l10n.t("Server");

    public static defaultUser = l10n.t("default");

    public static selectProfileToUse = l10n.t("Select publish profile to load");

    public static selectProfile = l10n.t("Select Profile");

    public static saveProfileAsButtonText = l10n.t("Save As...");

    public static save = l10n.t("Save");

    public static dontUseProfile = l10n.t("Don't use profile");

    public static browseForProfileWithIcon = `$(folder) ${l10n.t("Browse for profile")}`;

    public static chooseSqlcmdVarsToModify = l10n.t("Choose SQLCMD variables to modify");

    public static enterNewValueForVar = (varName: string) =>
        l10n.t("Enter new default value for variable '{0}'", varName);

    public static enterNewSqlCmdVariableName = l10n.t("Enter new SQLCMD Variable name");

    public static enterNewSqlCmdVariableDefaultValue = (varName: string) =>
        l10n.t("Enter default value for SQLCMD variable '{0}'", varName);

    public static addSqlCmdVariableWithoutDefaultValue = (varName: string) =>
        l10n.t("Add SQLCMD variable '{0}' to project without default value?", varName);

    public static sqlcmdVariableAlreadyExists = l10n.t(
        "A SQLCMD Variable with the same name already exists in this project",
    );

    public static resetAllVars = l10n.t("Reset all variables");

    public static createNew = l10n.t("Create New");

    public static enterNewDatabaseName = l10n.t("Enter new database name");

    public static newText = l10n.t("New");

    public static selectDatabase = l10n.t("Select database");

    public static done = l10n.t("Done");

    public static nameMustNotBeEmpty = l10n.t("Name must not be empty");

    public static versionMustNotBeEmpty = l10n.t("Version must not be empty");

    public static AdvancedOptionsButton = l10n.t("Advanced...");

    public static AdvancedPublishOptions = l10n.t("Advanced Publish Options");

    public static PublishOptions = l10n.t("Publish Options");

    public static ExcludeObjectTypeTab = l10n.t("Exclude Object Types");

    public static ResetButton: string = l10n.t("Reset");

    public static OptionDescription: string = l10n.t("Option Description");

    public static OptionName: string = l10n.t("Option Name");

    public static OptionInclude: string = l10n.t("Include");

    public static OptionNotFoundWarningMessage(label: string) {
        return l10n.t("label: {0} does not exist in the options value name lookup", label);
    }

    public static addDatabaseReferenceDialogName = l10n.t("Add database reference");

    public static addDatabaseReferenceOkButtonText = l10n.t("Add reference");

    public static referenceRadioButtonsGroupTitle = l10n.t("Referenced Database Type");

    public static projectLabel = l10n.t("Project (.sqlproj)");

    public static systemDatabase = l10n.t("System database");

    public static dacpacText = l10n.t("Data-tier application (.dacpac)");

    public static nupkgText = l10n.t("Published data-tier application (.nupkg)");

    public static nupkgNamePlaceholder = l10n.t("NuGet package name");

    public static version = l10n.t("Version");

    public static versionPlaceholder = l10n.t("NuGet package version");

    public static selectDacpac = l10n.t("Select .dacpac");

    public static sameDatabase = l10n.t("Same database");

    public static differentDbSameServer = l10n.t("Different database, same server");

    public static differentDbDifferentServer = l10n.t("Different database, different server");

    public static systemDbLocationDropdownValues = [SqlProjects.differentDbSameServer];

    public static locationDropdownValues = [
        SqlProjects.sameDatabase,
        SqlProjects.differentDbSameServer,
        SqlProjects.differentDbDifferentServer,
    ];

    public static databaseName = l10n.t("Database name");

    public static databaseVariable = l10n.t("Database variable");

    public static serverName = l10n.t("Server name");

    public static serverVariable = l10n.t("Server variable");

    public static suppressMissingDependenciesErrors = l10n.t(
        "Suppress errors caused by unresolved references in the referenced project",
    );

    public static exampleUsage = l10n.t("Example Usage");

    public static enterSystemDbName = l10n.t("Enter a database name for this system database");

    public static databaseNameRequiredVariableOptional = l10n.t(
        "A database name is required. The database variable is optional.",
    );

    public static databaseNameServerNameVariableRequired = l10n.t(
        "A database name, server name, and server variable are required. The database variable is optional",
    );

    public static databaseProject = l10n.t("Database project");

    public static dacpacMustBeOnSameDrive = l10n.t(
        "Dacpac references need to be located on the same drive as the project file.",
    );

    public static dacpacNotOnSameDrive = (projectLocation: string): string => {
        return l10n.t(
            "Dacpac references need to be located on the same drive as the project file. The project file is located at {0}",
            projectLocation,
        );
    };

    public static referencedDatabaseType = l10n.t("Referenced Database type");

    public static excludeFolderNotSupported = l10n.t("Excluding folders is not yet supported");

    public static unhandledDeleteType = (itemType: string): string => {
        return l10n.t("Unhandled item type during delete: '{0}", itemType);
    };

    public static unhandledExcludeType = (itemType: string): string => {
        return l10n.t("Unhandled item type during exclude: '{0}", itemType);
    };

    public static artifactReference = l10n.t("Artifact Reference");

    public static packageReference = l10n.t("Package Reference");

    public static referenceTypeRadioButtonsGroupTitle = l10n.t("Reference Type");

    public static createProjectFromDatabaseDialogName = l10n.t("Create project from database");

    public static createProjectDialogOkButtonText = l10n.t("Create");

    public static sourceDatabase = l10n.t("Source database");

    public static targetProject = l10n.t("Target project");

    public static createProjectSettings = l10n.t("Settings");

    public static projectNameLabel = l10n.t("Name");

    public static projectNamePlaceholderText = l10n.t("Enter project name");

    public static projectLocationLabel = l10n.t("Location");

    public static projectLocationPlaceholderText = l10n.t("Select location to create project");

    public static browseButtonText = l10n.t("Browse folder");

    public static selectFolderStructure = l10n.t("Select folder structure");

    public static folderStructureLabel = l10n.t("Folder structure");

    public static includePermissionsLabel = l10n.t("Include permissions");

    public static includePermissionsInProject = l10n.t("Include permissions in project");

    public static browseEllipsisWithIcon = `$(folder) ${l10n.t("Browse...")}`;

    public static selectProjectLocation = l10n.t("Select project location");

    public static sdkStyleProject = l10n.t("SDK-style project");

    public static YesRecommended = l10n.t("Yes (Recommended)");

    public static SdkLearnMorePlaceholder = l10n.t(
        'Click "Learn More" button for more information about SDK-style projects',
    );

    public static ProjectParentDirectoryNotExistError = (location: string): string => {
        return l10n.t(
            "The selected project location '{0}' does not exist or is not a directory.",
            location,
        );
    };

    public static ProjectDirectoryAlreadyExistError = (
        projectName: string,
        location: string,
    ): string => {
        return l10n.t(
            "There is already a directory named '{0}' in the selected location: '{1}'.",
            projectName,
            location,
        );
    };

    public static confirmCreateProjectWithBuildTaskDialogName = l10n.t(
        "Do you want to configure SQL project build as the default build configuration for this folder?",
    );

    public static buildTaskName = l10n.t("Build");

    public static buildWithCodeAnalysisTaskName = l10n.t("Build with Code Analysis");

    public static restoreTaskName = l10n.t("Restore NuGet packages");

    public static updateProjectFromDatabaseDialogName = l10n.t("Update project from database");

    public static updateText = l10n.t("Update");

    public static noSqlProjFile = l10n.t("The selected project file does not exist");

    public static noSchemaCompareExtension = l10n.t(
        "The Schema Compare extension must be installed to a update a project from a database.",
    );

    public static projectToUpdatePlaceholderText = l10n.t("Select project file");

    public static updateAction = l10n.t("Update action");

    public static compareActionRadioButtonLabel = l10n.t("View changes in Schema Compare");

    public static updateActionRadioButtonLabel = l10n.t("Apply all changes");

    public static actionLabel = l10n.t("Action");

    public static applyConfirmation: string = l10n.t(
        "Are you sure you want to update the target project?",
    );

    public static selectProjectFile: string = l10n.t("Select project file");

    public static applySuccess = l10n.t("Project was successfully updated.");

    public static equalComparison = l10n.t("The project is already up to date with the database.");

    public static applyError(errorMessage: string): string {
        return l10n.t("There was an error updating the project: {0}", errorMessage);
    }

    public static updatingProjectFromDatabase(projectName: string, databaseName: string): string {
        return l10n.t("Updating {0} from {1}...", projectName, databaseName);
    }

    public static errorPrefix(errorMessage: string): string {
        return l10n.t("Error: {0}", errorMessage);
    }

    public static compareErrorMessage(errorMessage: string): string {
        return l10n.t("Schema Compare failed: {0}", errorMessage ? errorMessage : "Unknown");
    }

    public static multipleSqlProjFiles = l10n.t(
        "Multiple .sqlproj files selected; please select only one.",
    );

    public static noSqlProjFiles = l10n.t("No .sqlproj file selected; please select one.");

    public static noDataSourcesFile = l10n.t("No {0} found", SqlProjects.dataSourcesFileName);

    public static missingVersion = l10n.t(
        "Missing 'version' entry in {0}",
        SqlProjects.dataSourcesFileName,
    );

    public static unrecognizedDataSourcesVersion = l10n.t("Unrecognized version: ");

    public static unknownDataSourceType = l10n.t("Unknown data source type: ");

    public static invalidSqlConnectionString = l10n.t("Invalid SQL connection string");

    public static extractTargetRequired = l10n.t(
        "Target information for extract is required to create database project.",
    );

    public static schemaCompareNotInstalled = l10n.t(
        "Schema compare extension installation is required to run schema compare",
    );

    public static buildFailedCannotStartSchemaCompare = l10n.t(
        "Schema compare could not start because build failed",
    );

    public static projectNeedsUpdatingForCrossPlat(projectName: string) {
        return l10n.t(
            "The targets, references, and system database references need to be updated to build the project '{0}'.",
            projectName,
        );
    }

    public static updateProjectForCrossPlatform(projectName: string) {
        return l10n.t(
            "{0} If the project was created in SSDT, it will continue to work in both tools. Do you want to update the project?",
            SqlProjects.projectNeedsUpdatingForCrossPlat(projectName),
        );
    }

    public static updateProjectForCrossPlatformShort(projectName: string) {
        return l10n.t("Update {0} for cross-platform support?", projectName);
    }

    public static updateProjectDatabaseReferencesForCrossPlatform(projectName: string) {
        return l10n.t(
            "The system database references need to be updated to build the project '{0}'. If the project was created in SSDT, it will continue to work in both tools. Do you want to update the project?",
            projectName,
        );
    }

    public static databaseReferenceTypeRequired = l10n.t(
        "Database reference type is required for adding a reference to a database",
    );

    public static systemDatabaseReferenceRequired = l10n.t(
        "System database selection is required for adding a reference to a system database",
    );

    public static dacpacFileLocationRequired = l10n.t(
        "Dacpac file location is required for adding a reference to a database",
    );

    public static databaseLocationRequired = l10n.t(
        "Database location is required for adding a reference to a database",
    );

    public static databaseNameRequired = l10n.t(
        "Database name is required for adding a reference to a different database",
    );

    public static invalidDataSchemaProvider = l10n.t("Invalid DSP in .sqlproj file");

    public static invalidDatabaseReference = l10n.t("Invalid database reference in .sqlproj file");

    public static databaseSelectionRequired = l10n.t(
        "Database selection is required to create a project from a database",
    );

    public static databaseReferenceAlreadyExists = l10n.t(
        "A reference to this database already exists in this project",
    );

    public static outsideFolderPath = l10n.t(
        "Items with absolute path outside project folder are not supported. Please make sure the paths in the project file are relative to project folder.",
    );

    public static parentTreeItemUnknown = l10n.t("Cannot access parent of provided tree item");

    public static prePostDeployCount = l10n.t(
        "To successfully build, update the project to have one pre-deployment script and/or one post-deployment script",
    );

    public static invalidProjectReload = l10n.t(
        "Cannot access provided database project. Only valid, open database projects can be reloaded.",
    );

    public static externalStreamingJobValidationPassed = l10n.t(
        "Validation of external streaming job passed.",
    );

    public static errorRetrievingBuildFiles = l10n.t(
        "Could not build project. Error retrieving files needed to build.",
    );

    public static projectAlreadyOpened(path: string) {
        return l10n.t("Project '{0}' is already opened.", path);
    }

    public static projectAlreadyExists(name: string, path: string) {
        return l10n.t("A project named {0} already exists in {1}.", name, path);
    }

    public static noFileExist(fileName: string) {
        return l10n.t("File {0} doesn't exist", fileName);
    }

    public static fileOrFolderDoesNotExist(name: string) {
        return l10n.t("File or directory '{0}' doesn't exist", name);
    }

    public static cannotResolvePath(path: string) {
        return l10n.t("Cannot resolve path {0}", path);
    }

    public static fileAlreadyExists(filename: string) {
        return l10n.t(
            "A file with the name '{0}' already exists on disk at this location. Please choose another name.",
            filename,
        );
    }

    public static folderAlreadyExists(filename: string) {
        return l10n.t(
            "A folder with the name '{0}' already exists on disk at this location. Please choose another name.",
            filename,
        );
    }

    public static folderAlreadyExistsChooseNewLocation(filename: string) {
        return l10n.t(
            "A folder with the name '{0}' already exists on disk at this location. Please choose another location.",
            filename,
        );
    }

    public static invalidInput(input: string) {
        return l10n.t("Invalid input: {0}", input);
    }

    public static invalidProjectPropertyValueInSqlProj(propertyName: string) {
        return l10n.t(
            "Invalid value specified for the property '{0}' in .sqlproj file",
            propertyName,
        );
    }

    public static invalidProjectPropertyValueProvided(propertyName: string) {
        return l10n.t("Project property value '{0} is invalid", propertyName);
    }

    public static unableToCreatePublishConnection(input: string) {
        return l10n.t("Unable to construct connection: {0}", input);
    }

    public static circularProjectReference(project1: string, project2: string) {
        return l10n.t("Circular reference from project {0} to project {1}", project1, project2);
    }

    public static errorFindingBuildFilesLocation(err: any) {
        return l10n.t("Error finding build files location: {0}", getErrorMessage(err));
    }

    public static projBuildFailed(errorMessage: string) {
        return l10n.t("Build failed. Check output pane for more details. {0}", errorMessage);
    }

    /**
     * @param errorMessage omitted when dotnet reported the failure itself, since the details are
     * already in the task terminal.
     */
    public static projRestoreFailed(errorMessage?: string) {
        const message = l10n.t(
            "Restore NuGet packages failed. Check the terminal output for more details.",
        );
        return errorMessage ? `${message} ${errorMessage}` : message;
    }

    public static unexpectedProjectContext(uri: string) {
        return l10n.t(
            "Unable to establish project context.  Command invoked from unexpected location: {0}",
            uri,
        );
    }

    public static unableToPerformAction(action: string, uri: string, error?: string) {
        return l10n.t("Unable to locate '{0}' target: '{1}'. {2}", action, uri, error);
    }

    public static unableToFindObject(path: string, objType: string) {
        return l10n.t("Unable to find {1} with path '{0}'", path, objType);
    }

    public static deployScriptExists(scriptType: string) {
        return l10n.t(
            "A {0} script already exists. The new script will not be included in build.",
            scriptType,
        );
    }

    public static cantAddCircularProjectReference(project: string) {
        return l10n.t(
            "A reference to project '{0}' cannot be added. Adding this project as a reference would cause a circular dependency",
            project,
        );
    }

    public static unableToFindSqlCmdVariable(variableName: string) {
        return l10n.t("Unable to find SQLCMD variable '{0}'", variableName);
    }

    public static unableToFindDatabaseReference(reference: string) {
        return l10n.t("Unable to find database reference {0}", reference);
    }

    public static invalidGuid(guid: string) {
        return l10n.t("Specified GUID is invalid: {0}", guid);
    }

    public static invalidTargetPlatform(
        targetPlatform: string,
        supportedTargetPlatforms: string[],
    ) {
        return l10n.t(
            "Invalid target platform: {0}. Supported target platforms: {1}",
            targetPlatform,
            supportedTargetPlatforms.toString(),
        );
    }

    public static errorReadingProject(section: string, path: string, error?: string) {
        return l10n.t("Error trying to read {0} of project '{1}'. {2}", section, path, error);
    }

    public static errorAddingDatabaseReference(referenceName: string, error: string) {
        return l10n.t("Error adding database reference to {0}. Error: {1}", referenceName, error);
    }

    public static errorNotSupportedInVsCode(actionDescription: string) {
        return l10n.t(
            "Error: {0} is not currently supported in SQL Database Projects for VS Code.",
            actionDescription,
        );
    }

    public static sqlcmdVariableNameCannotContainWhitespace(name: string) {
        return l10n.t("SQLCMD variable name '{0}' cannot contain whitespace", name);
    }

    public static sqlcmdVariableNameCannotContainIllegalChars(name: string) {
        return l10n.t(
            "SQLCMD variable name '{0}' cannot contain any of the following characters: {1}",
            name,
            SqlProjects.illegalSqlCmdChars.join(", "),
        );
    }

    public static deleteAction = l10n.t("Delete");

    public static excludeAction = l10n.t("Exclude");

    public static fileObject = l10n.t("file");

    public static folderObject = l10n.t("folder");

    public static folderFriendlyName = l10n.t("Folder");

    public static scriptFriendlyName = l10n.t("Script");

    public static tableFriendlyName = l10n.t("Table");

    public static viewFriendlyName = l10n.t("View");

    public static storedProcedureFriendlyName = l10n.t("Stored Procedure");

    public static tableValuedFunctionFriendlyName = l10n.t("Table-Valued Function");

    public static triggerFriendlyName = l10n.t("Trigger");

    public static databaseTriggerFriendlyName = l10n.t("Database Trigger");

    public static schemaFriendlyName = l10n.t("Schema");

    public static dataSourceFriendlyName = l10n.t("Data Source");

    public static fileFormatFriendlyName = l10n.t("File Format");

    public static externalStreamFriendlyName = l10n.t("External Stream");

    public static externalStreamingJobFriendlyName = l10n.t("External Streaming Job");

    public static sequenceFriendlyName = l10n.t("Sequence");

    public static preDeployScriptFriendlyName = l10n.t("Script.PreDeployment");

    public static postDeployScriptFriendlyName = l10n.t("Script.PostDeployment");

    public static publishProfileFriendlyName = l10n.t("Publish Profile");

    public static tasksJsonFriendlyName = l10n.t("Tasks.json");

    public static DotnetInstallationConfirmation: string = l10n.t(
        "The .NET SDK cannot be located. Project build will not work. Please install .NET 10 SDK or higher or update the .NET SDK location in settings if already installed.",
    );

    public static AcquiringDotnetSdk = l10n.t("Acquiring the .NET SDK for SQL project builds...");

    public static DotnetSdkAcquisitionFailed = l10n.t(
        "The .NET SDK could not be acquired. Check the .NET Install Tool output and try again.",
    );

    public static DotnetSdkAcquisitionUnavailable = l10n.t(
        "A supported .NET SDK was not found. Install or enable the .NET Install Tool extension to acquire it automatically.",
    );

    public static NetCoreSupportedVersionInstallationConfirmation(installedVersion: string) {
        return l10n.t(
            "Currently installed .NET SDK version is {0}, which is not supported. Project build will not work. Please install .NET 10 SDK or higher or update the .NET SDK supported version location in settings if already installed.",
            installedVersion,
        );
    }

    public static UpdateDotnetLocation: string = l10n.t("Update Location");

    public static projectsOutputChannel = l10n.t("Database Projects");

    public static findFileTitle = l10n.t("Find File in Database Projects");

    public static findFilePlaceholder = l10n.t("Search by file name, path, or project");

    public static findFileProjectLoadError(projectFileName: string, error: string): string {
        return l10n.t({
            message: "Find File skipped {0} because it could not be loaded: {1}",
            args: [projectFileName, error],
            comment: ["{0} is a project file name", "{1} is the error message"],
        });
    }

    public static findFileProjectsSkipped(skippedCount: number): string {
        return l10n.t({
            message:
                "Find File skipped {0} project(s) that could not be loaded. See the Database Projects output for details.",
            args: [skippedCount],
            comment: ["{0} is the number of projects that could not be loaded"],
        });
    }

    public static Install: string = l10n.t("Install");

    public static DoNotAskAgain: string = l10n.t("Don't Ask Again");

    public static BuildElements = l10n.t("Build Elements");

    public static FolderElements = l10n.t("Folder Elements");

    public static PreDeployElements = l10n.t("PreDeploy Elements");

    public static PostDeployElements = l10n.t("PostDeploy Elements");

    public static NoneElements = l10n.t("None Elements");

    public static ImportElements = l10n.t("Import Elements");

    public static ProjectReferenceNameElement = l10n.t("Project reference name element");

    public static ProjectReferenceElement = l10n.t("Project reference");

    public static DacpacReferenceElement = l10n.t("Dacpac reference");

    public static PublishProfileElements = l10n.t("Publish profile elements");

    public static azureAddAccount = l10n.t("Add an Account...");

    public static downloadError = l10n.t("Download error");

    public static downloadProgress = l10n.t("Download progress");

    public static downloading = l10n.t("Downloading");

    public static nugetDownloadFailedHelp(buildDirPath: string): string {
        return l10n.t(
            "Unable to reach nuget.org. If you are behind a proxy or in an offline environment, you can manually place the required DLL files in the build directory: {0}",
            buildDirPath,
        );
    }

    public static downloadingNuget(nuget: string) {
        return l10n.t("Downloading {0} nuget to get build DLLs ", nuget);
    }

    public static downloadingFromTo(from: string, to: string) {
        return l10n.t("Downloading from {0} to {1}", from, to);
    }

    public static extractingDacFxDlls(location: string) {
        return l10n.t("Extracting DacFx build DLLs to {0}", location);
    }

    public static errorDownloading(url: string, error: string) {
        return l10n.t("Error downloading {0}. Error: {1}", url, error);
    }

    public static errorExtracting(path: string, error: string) {
        return l10n.t("Error extracting files from {0}. Error: {1}", path, error);
    }

    public static onlyMoveFilesFoldersSupported = l10n.t(
        "Only moving files and folders are supported",
    );

    public static movingFilesBetweenProjectsNotSupported = l10n.t(
        "Moving files between projects is not supported",
    );

    public static errorMovingFile(source: string, destination: string, error: string) {
        return l10n.t(
            "Error when moving file from {0} to {1}. Error: {2}",
            source,
            destination,
            error,
        );
    }

    public static moveConfirmationPrompt(source: string, destination: string) {
        return l10n.t("Are you sure you want to move {0} to {1}?", source, destination);
    }

    public static move = l10n.t("Move");

    public static errorRenamingFile(source: string, destination: string, error: string) {
        return l10n.t(
            "Error when renaming file from {0} to {1}. Error: {2}",
            source,
            destination,
            error,
        );
    }

    public static unhandledMoveNode = l10n.t("Unhandled node type for move");

    public static updatingExistingTasksJson = l10n.t(
        "A SQL Projects build task has been added to the existing tasks.json file.",
    );

    public static getSqlProjectBuildTaskDetail(projectName: string): string {
        return l10n.t("Builds the {0} SQL project", projectName);
    }

    public static tasksJsonUpdateError(error: string): string {
        return l10n.t("Error updating existing tasks.json: {0}", error);
    }

    public static tasksJsonInvalidTasksArrayError = l10n.t(
        "Invalid format in tasks.json: expected 'tasks' to be an array. Please fix the tasks.json file and try again.",
    );

    public static loc0ErroredOut1(
        arg0: string | number | boolean,
        arg1: string | number | boolean,
    ) {
        return l10n.t("\t>>> {0}   … errored out: {1}", arg0, arg1);
    }

    public static loc0ExitedWithCode1(
        arg0: string | number | boolean,
        arg1: string | number | boolean,
    ) {
        return l10n.t("    >>> {0}    … exited with code: {1}", arg0, arg1);
    }

    public static loc0ExitedWithSignal1(
        arg0: string | number | boolean,
        arg1: string | number | boolean | null,
    ) {
        return l10n.t("    >>> {0}   … exited with signal: {1}", arg0, arg1);
    }

    public static stdout = l10n.t("    stdout: ");

    public static stderr = l10n.t("    stderr: ");
}

export const copilotEnableGuardMessage = l10n.t(
    "MSSQL inline SQL completions are active. For best results, disable GitHub Copilot's default completions for SQL files.",
);
export const copilotEnableGuardDisableForSql = l10n.t("Disable for SQL");
export const copilotEnableGuardKeepAsIs = l10n.t("Keep as-is");
export const copilotEnableGuardLearnMore = l10n.t("Learn more");
export const copilotEnableGuardApplied = l10n.t(
    "GitHub Copilot's default completions are now disabled for SQL files.",
);
export function copilotEnableGuardApplyFailed(errorMessage: string): string {
    return l10n.t({
        message: "Couldn't update the 'github.copilot.enable' setting. {0}",
        args: [errorMessage],
        comment: ["{0} is the error message"],
    });
}

export const inlineCompletionAccepted = l10n.t("MSSQL inline SQL completion accepted");

export function copilotSdkSetApiKeyTitle(providerLabel: string): string {
    return l10n.t("Set {0} API Key", providerLabel);
}

export function copilotSdkApiKeyPrompt(providerLabel: string): string {
    return l10n.t("Enter the {0} API key to store in VS Code SecretStorage.", providerLabel);
}

export function copilotSdkApiKeySaved(providerLabel: string): string {
    return l10n.t("{0} API key saved.", providerLabel);
}

export function copilotSdkApiKeyCleared(providerLabel: string): string {
    return l10n.t("{0} API key cleared.", providerLabel);
}

export function copilotSdkApiKeyRequired(providerLabel: string): string {
    return l10n.t("{0} API key is required.", providerLabel);
}

export function copilotSdkApiKeyPrefix(providerLabel: string, prefixes: string): string {
    return l10n.t("{0} API keys should start with {1}.", providerLabel, prefixes);
}

export const copilotSdkSetAnthropicApiKey = l10n.t("Set Anthropic API Key");
export const copilotSdkSetOpenAiApiKey = l10n.t("Set OpenAI API Key");
export const copilotSdkSetXAiApiKey = l10n.t("Set xAI API Key");
export const copilotSdkSetApiKey = l10n.t("Set API Key");
export const copilotSdkOpenSettings = l10n.t("Open Settings");
export const copilotSdkDontShowAgain = l10n.t("Don't show again");
export const copilotSdkNoProviderAvailable = l10n.t(
    "MSSQL inline completion is configured but no language model providers are available.",
);

export function copilotSdkConfigureApiKey(providerLabel: string): string {
    return l10n.t(
        "Configure your {0} API key to enable {0} models in MSSQL inline completion.",
        providerLabel,
    );
}

export function inlineCompletionTraceSaveFailed(errorMessage: string): string {
    return l10n.t("Failed to save inline completion trace: {0}", errorMessage);
}

export const inlineCompletionTraceOpenFolder = l10n.t("Open folder");
export const inlineCompletionTraceOpenOutput = l10n.t("Open output");

export const copilotSdkAuthenticationFailed = (provider: string) =>
    l10n.t("{0} API authentication failed. Check your API key.", provider);
export const copilotSdkRateLimitExceeded = (provider: string) =>
    l10n.t("{0} API rate limit exceeded.", provider);
export const copilotSdkRequestRejected = (provider: string, message: string) =>
    l10n.t("{0} API rejected the request: {1}", provider, message);
export const copilotSdkApiError = (provider: string, status: number | undefined, message: string) =>
    l10n.t("{0} API error ({1}): {2}", provider, String(status), message);
export const inlineCompletionTraceSizeTooSmall = l10n.t(
    "The trace file size limit is too small to store trace metadata.",
);
export const copilotSdkKeyNotConfigured = (provider: string) =>
    l10n.t("{0} API key is not configured.", provider);
export const copilotSdkProviderDisabled = (provider: string) =>
    l10n.t("{0} SDK language models are disabled.", provider);
export const copilotSdkTextOnly = (provider: string) =>
    l10n.t("{0} only handles text content.", provider);
export const debugConsoleSessionTooLarge = l10n.t(
    "This session exceeds the Debug Console history loading limit (8 MB or 20,000 events). Open a smaller session or inspect the session files directly.",
);

export class SessionDiag {
    public static invalidCaptureMode = l10n.t("Unsupported diagnostics capture mode.");
    public static privatePreviewRequired = l10n.t(
        "Enable mssql.enableExperimentalFeatures and mssql.sessionDiag.enabled, then reload the window to use session diagnostics.",
    );
    public static deleteAll = l10n.t("Delete all");
    public static clearConfirm = (count: number): string =>
        l10n.t({
            message:
                "Delete {0} locally stored diagnostic session(s)? The current session keeps recording if capture is on.",
            args: [count],
            comment: ["{0} is the number of locally stored diagnostic sessions"],
        });
    public static removedSessions = (count: number): string =>
        l10n.t({
            message: "Removed {0} diagnostic session(s).",
            args: [count],
            comment: ["{0} is the number of removed diagnostic sessions"],
        });
    public static elevateReasonPrompt = l10n.t(
        "Reason for elevated (full) capture — recorded in the session log",
    );
    public static elevateReasonPlaceholder = l10n.t("e.g. reproducing bug #1234");
    public static elevateDurationTitle = l10n.t("Elevated capture duration (auto-reverts)");
    public static minutes = (count: number): string =>
        l10n.t({
            message: "{0} minutes",
            args: [count],
            comment: ["{0} is a number of minutes"],
        });
    public static statusName = l10n.t("MSSQL Session Diagnostics");
    public static statusOff = l10n.t("$(circle-slash) MSSQL Diag");
    public static statusOffTooltip = l10n.t(
        "MSSQL session diagnostics: capture off. Click to open the Debug Console.",
    );
    public static statusOffTooltipNoConsole = l10n.t("MSSQL session diagnostics: capture off.");
    public static statusFull = l10n.t("$(record) MSSQL Diag: FULL");
    public static statusFullTooltip = l10n.t(
        "Elevated (full) capture is active and time-bounded. Click to open the Debug Console.",
    );
    public static statusFullTooltipNoConsole = l10n.t(
        "Elevated (full) capture is active and time-bounded.",
    );
    public static statusMode = (mode: string): string =>
        l10n.t({
            message: "$(shield) MSSQL Diag: {0}",
            args: [mode],
            comment: ["{0} is the capture mode (redacted or digest)"],
        });
    public static statusModeTooltip = (mode: string): string =>
        l10n.t({
            message:
                "MSSQL session diagnostics capturing ({0}, local only). Click to open the Debug Console.",
            args: [mode],
            comment: ["{0} is the capture mode (redacted or digest)"],
        });
    public static statusModeTooltipNoConsole = (mode: string): string =>
        l10n.t({
            message: "MSSQL session diagnostics capturing ({0}, local only).",
            args: [mode],
            comment: ["{0} is the capture mode (redacted or digest)"],
        });
}

export class DebugConsole {
    public static resultDumpTooLarge = l10n.t(
        "Result exceeds the preview size limit and cannot be safely redacted.",
    );
    public static resultDumpInvalid = l10n.t(
        "Result contains invalid JSON and cannot be safely redacted.",
    );
    public static panelTitle = l10n.t("MSSQL Debug Console");
    public static enableSettingFirst = l10n.t(
        "Enable mssql.enableExperimentalFeatures and mssql.debugConsole.enabled, then reload the window to use the MSSQL Debug Console.",
    );
    public static restartForSts = l10n.t(
        "Restart VS Code so SQL Tools Service diagnostics are included in the Debug Console.",
    );
    public static deleteRun = l10n.t("Delete run");
    public static deleteRunConfirm = (runId: string): string =>
        l10n.t({
            message:
                "Delete perf run '{0}'? This removes the run directory and its artifacts from disk.",
            args: [runId],
            comment: ["{0} is the perf run id"],
        });
    public static importRunTitle = l10n.t("Select a perftest run directory (perf-runs/<runId>)");
    public static noMarkersFound = l10n.t("No harness markers found in the selected directory.");
    public static exportTitle = l10n.t("Export diagnostic events (redacted JSONL)");
    public static exportTitleFull = l10n.t(
        "Export diagnostic events (JSONL — full capture, may contain SQL text)",
    );
    public static jsonLinesFilter = l10n.t("JSON Lines");
    public static addSqliteTitle = l10n.t("Connect a perftest SQLite store (read-only preview)");
    public static addBundleTitle = l10n.t("Import a perf-runs bundle directory (read-only)");
    public static addDirectoryTitle = l10n.t("Open a perf-runs directory");
}

export const InlineCompletionDebug = {
    journalInactive: (setting: string) =>
        l10n.t('Completions journal is not active — enable "{0}" to capture it.', setting),
    datasetLoadCancelled: l10n.t("Dataset load cancelled because it exceeds 100,000 events."),
    useThisFolder: l10n.t("Use this folder"),
    chooseOtherFolder: l10n.t("Choose other folder"),
    traceTooLarge: l10n.t("The trace exceeds the 64 MB import limit."),
    completionsJournalHasNoRecordsForThe: l10n.t(
        "Completions journal has no records for the current capture epoch yet.",
    ),
    value0FullReport1: (value0: string, value1: string) =>
        l10n.t("{0} Full report: {1}", value0, value1),
    completionsJournalReconciliationFailed0: (value0: string) =>
        l10n.t("Completions journal reconciliation failed: {0}", value0),
    someEventsWereNoLongerInThe: l10n.t(
        "Some events were no longer in the live ring and were not added to the replay cart.",
    ),
    capturedSchema: l10n.t("Captured schema"),
    value0X1: (value0: string, value1: string) => l10n.t("{0} x {1}", value0, value1),
    theSelectedTraceDatasetContains0Events: (value0: string) =>
        l10n.t(
            "The selected trace dataset contains {0} events. Loading it may use significant memory.",
            value0,
        ),
    loadTraces: l10n.t("Load traces"),
    addInlineCompletionTraceFile: l10n.t("Add Inline Completion Trace File"),
    chooseInlineCompletionTraceFolder: l10n.t("Choose Inline Completion Trace Folder"),
    enableInlineCompletionTraceCollectionAndSave: (value0: string) =>
        l10n.t("Enable inline completion trace collection and save trace files to {0}?", value0),
    databaseSyncIsNotYetImplementedTraces: (value0: string) =>
        l10n.t("Database sync is not yet implemented. Traces are currently saved to: {0}", value0),
    exportInlineCompletionDebugSession: l10n.t("Export Inline Completion Debug Session"),
    importInlineCompletionDebugSession: l10n.t("Import Inline Completion Debug Session"),
};

export let msgExportingResults = l10n.t("Exporting results…");
export const QueryStudio = {
    openMssqlDocument: l10n.t(
        "Open a .mssql document or create an untitled query to use Query Studio.",
    ),
    disabled: l10n.t(
        "Enable the Query Studio private preview and SQL Data Plane, then reload VS Code to open queries from Connections.",
    ),
};

export const QueryStudioCore = {
    generatedDefinitionExpired: l10n.t(
        "-- This generated definition has expired. Run Go to Definition again.",
    ),
    incompleteExportResults: l10n.t(
        "The result data is no longer available in full. The export could not be completed.",
    ),
    productionWarningDetail: l10n.t(
        "This connection's server group is marked as production, and the query contains statements that can change or destroy data. This can result in data loss. Would you like to continue?",
    ),
    resultRowLimitReached: (limit: string) =>
        l10n.t(
            "Query Studio reached the result row limit of {0} rows. The result set was truncated and the query was canceled. Increase mssql.queryStudio.maxRowsPerResultSet to allow more rows.",
            limit,
        ),
    resultStorageLimitReached: l10n.t(
        "Stopped because local result storage reached its configured limit. The result set was truncated and the query was canceled. Adjust the Query Studio tuning storage limits to allow more.",
    ),
    providerChangeAfterReconnect: (next: string, current: string) =>
        l10n.t(
            "This document will use {0} on its next connect. The current session stays on {1} until you reconnect.",
            next,
            current,
        ),
    theSQLDataPlaneIsDisabledEnableMssql: l10n.t(
        "The SQL data plane is disabled. Enable mssql.sqlDataPlane.enabled (and reload) to use Query Studio connections.",
    ),
    connectionStoreUnavailable: l10n.t("Connection store unavailable."),
    noSavedConnectionProfilesCreateOneWithMS: l10n.t(
        "No saved connection profiles. Create one with 'MS SQL: Add Connection' first.",
    ),
    queryStudioConnectWithSavedProfile: l10n.t("Query Studio: connect with saved profile"),
    theConnectionProfileForThisRequestNoLonger: l10n.t(
        "The connection profile for this request no longer exists.",
    ),
    queryStudioCouldNotConnectValue: (value0: string) =>
        l10n.t("Query Studio could not connect: {0}", value0),
    retry: l10n.t("Retry"),
    openInClassicEditor: l10n.t("Open in classic editor"),
    thisSessionHasValueOpenTransactionSDisconnecting: (value0: string) =>
        l10n.t(
            "This session has {0} open transaction(s). Disconnecting will roll them back.",
            value0,
        ),
    thisFileHasSQLCMDCommandsDoYouWant: l10n.t(
        "This file has SQLCMD commands. Do you want to enable SQLCMD mode?",
    ),
    resultSetNotFound: l10n.t("Result set not found."),
    noExecutionPlanResultsAreAvailableYet: l10n.t("No execution plan results are available yet."),
    executionPlanServiceIsUnavailable: l10n.t("Execution plan service is unavailable."),
    runQuery: l10n.t("Run Query"),
    runAndDonTAskAgainThisSession: l10n.t("Run and Don't Ask Again This Session"),
    youAreAboutToModifyAPRODUCTIONDatabase: l10n.t(
        "You are about to modify a PRODUCTION database.",
    ),
    noLiveQueryStudioModelValue: (value0: string) =>
        l10n.t("no live Query Studio model{0}", value0),
    noQueryStudioDocumentIsOpen: l10n.t("No Query Studio document is open."),
    noQueryStudioDocumentIsOpenOpenOne: l10n.t(
        "No Query Studio document is open — open one to inspect its language service.",
    ),
    noQueryStudioDocumentIsOpenOpenOne2: l10n.t(
        "No Query Studio document is open — open one to pick its SQL provider.",
    ),
    useWorkspaceDefault: l10n.t("Use workspace default"),
    clearThePerDocumentOverrideValue: (value0: string) =>
        l10n.t("clear the per-document override ({0})", value0),
    queryStudioSQLProviderForThisDocumentNext: l10n.t(
        "Query Studio: SQL provider for this document (next connect)",
    ),
    queryStudioTabActivationArgumentsMustBeAn: l10n.t(
        "Query Studio tab activation arguments must be an object.",
    ),
    queryStudioTabActivationRequestedAnUnsupportedTab: l10n.t(
        "Query Studio tab activation requested an unsupported tab.",
    ),
    queryStudioTabActivationURIMustBeA: l10n.t(
        "Query Studio tab activation URI must be a non-empty string.",
    ),
    queryStudioInteractionArgumentsMustIncludeAnAction: l10n.t(
        "Query Studio interaction arguments must include an action object.",
    ),
    queryStudioInteractionURIMustBeANon: l10n.t(
        "Query Studio interaction URI must be a non-empty string.",
    ),
    queryStudioReceivedAnInvalidGridSelectionCopy: l10n.t(
        "Query Studio received an invalid grid selection/copy action.",
    ),
    queryStudioInteractionRequestedAnUnsupportedScrollTarget: l10n.t(
        "Query Studio interaction requested an unsupported scroll target.",
    ),
    queryStudioReceivedAnInvalidResultStackSweep: l10n.t(
        "Query Studio received an invalid result-stack sweep action.",
    ),
    queryStudioReceivedAnInvalidGridScrollAction: l10n.t(
        "Query Studio received an invalid grid scroll action.",
    ),
    queryStudioInteractionRequestedAnUnsupportedAction: l10n.t(
        "Query Studio interaction requested an unsupported action.",
    ),
    valueRows: (value0: string) => l10n.t("{0} rows", value0),
    pinnedResultDocumentsAreDisabledMssqlQueryResultsPinnedDocuments: l10n.t(
        "Pinned result documents are disabled (mssql.queryResults.pinnedDocuments.enabled).",
    ),
    thePinnedResultsTabCouldNotBeOpened: l10n.t("The pinned results tab could not be opened."),
    resultSetNotFoundInThisSnapshot: l10n.t("Result set not found in this snapshot."),
    noExecutionPlanResultsAreAvailableInThis: l10n.t(
        "No execution plan results are available in this snapshot.",
    ),
    valuePinnedResultTabsAreOpenEachKeeps: (value0: string) =>
        l10n.t(
            "{0} pinned result tabs are open. Each keeps its data and view in memory — close ones you no longer need.",
            value0,
        ),
    pinnedResultsValueValueValueValue: (
        value0: string,
        value1: string,
        value2: string,
        value3: string,
    ) => l10n.t("Pinned Results {0}.{1}.{2} {3}", value0, value1, value2, value3),
    pinnedResultsDocument: l10n.t("Pinned results document"),
    queryStudioLiveRun: l10n.t("Query Studio live run"),
    untitledQuery: (name: string) => l10n.t("Untitled query ({0})", name),
    disconnectRollBack: l10n.t("Disconnect (roll back)"),
    notConnectedConnectFirst: l10n.t("Not connected — connect first."),
    restartingCancelingTheRunningQueryFirst: l10n.t(
        "Restarting — canceling the running query first.",
    ),
    nothingToExecute: l10n.t("Nothing to execute."),
    confirmTheProductionWarningToRunThisQuery: l10n.t(
        "Confirm the production warning to run this query.",
    ),
    totalExecutionTime0: (value0: string) => l10n.t("Total execution time: {0}", value0),
    startedExecutingQueryAtLine0: (value0: string) =>
        l10n.t("Started executing query at Line {0}", value0),
    sQLCMDErrorLine01: (value0: string, value1: string) =>
        l10n.t("SQLCMD error (Line {0}): {1}", value0, value1),
    sQLCMDConnectTo0Failed1: (value0: string, value1: string) =>
        l10n.t('SQLCMD :connect to "{0}" failed: {1}', value0, value1),
    connectedTo0: (value0: string) => l10n.t("Connected to {0}.", value0),
    readyNotConnected: l10n.t("Ready — not connected"),
    enable: l10n.t("Enable"),
    donTEnable: l10n.t("Don't Enable"),
    donTShowAgainAutoEnable: l10n.t("Don't show again, auto-enable"),
    executingQuery: l10n.t("Executing query…"),
    cancelRequested: l10n.t("Cancel requested…"),
    queryExecutedSuccessfully: l10n.t("Query executed successfully."),
    completedWithErrors: l10n.t("Completed with errors."),
    queryFailed: l10n.t("Query failed."),
    queryWasCancelled: l10n.t("Query was cancelled."),
    connectionLostDuringExecution: l10n.t("Connection lost during execution."),
    connected: l10n.t("Connected."),
    connecting: l10n.t("Connecting…"),
    connectionLost: l10n.t("Connection lost."),
    couldNotReconnectToDatabase0: (value0: string) =>
        l10n.t('Could not reconnect to database "{0}".', value0),
    couldNotSwitchToDatabase0USEFailed: (value0: string) =>
        l10n.t('Could not switch to database "{0}" (USE failed).', value0),
};

export class SpatialResults {
    public static disabled = l10n.t(
        "Spatial results are disabled. Enable the Query Studio spatial preview to use this view.",
    );
    public static transformedSnapshot = l10n.t(
        "Transformed snapshots cannot be mapped — pin the original result set instead.",
    );
    public static noresultstoreisavailableforthisdocument = l10n.t(
        "No result store is available for this document.",
    );
    public static theresultsetisnolongeravailable = l10n.t(
        "The result set is no longer available.",
    );
    public static spatialanalysiswaitsuntiltheresultsetiscomplete = l10n.t(
        "Spatial analysis waits until the result set is complete.",
    );
    public static theselectedcolumnwasnottransportedastypedspatial = l10n.t(
        "The selected column was not transported as typed spatial WKB.",
    );
    public static aselectedlabelorcolorcolumnisoutsidethe = l10n.t(
        "A selected label or color column is outside the result schema.",
    );
    public static theresultstoreisclosingrerunthequeryto = l10n.t(
        "The result store is closing; rerun the query to inspect it.",
    );
    public static theSpatialsessionhasexpired = l10n.t("The Spatial session has expired.");
    public static staleoroutoforderSpatialchunkrequest = l10n.t(
        "Stale or out-of-order Spatial chunk request.",
    );
}

export class NativeSqlProvider {
    public static strictUnsupported = l10n.t(
        "Strict encryption is not supported by the Native TypeScript preview. Use SQL Tools Service for this connection.",
    );
    public static tcpOnly = l10n.t(
        "The Native TypeScript provider supports TCP connections only. Use SQL Tools Service for other protocols or LocalDB.",
    );
    public static backendDisposed = l10n.t("The Native TypeScript provider has been disposed.");
    public static openAbandoned = l10n.t("The connection finished opening after its deadline.");
    public static sessionFactsFailed = l10n.t("Could not read SQL Server session information.");
    public static loginFailed = l10n.t("Login failed.");
    public static connectionTimedOut = l10n.t("Connection timed out.");
    public static connectionFailed = l10n.t("Connection failed.");
    public static valueUnavailable = (type: string) =>
        l10n.t("<exact {0} value unavailable from this provider>", type);
    public static approximateValue = (value: string) => l10n.t("{0} (approximate)", value);
    public static resultDeliveryFailed = (kind: string, callback: string) =>
        l10n.t("Query result delivery failed ({0}) while processing {1}.", kind, callback);
    public static name = l10n.t("Native TypeScript (Tedious)");
    public static unsupportedRuntime = (minimum: number, actual: string) =>
        l10n.t(
            "The Native TypeScript provider requires Node.js {0} or newer; this host uses {1}.",
            minimum,
            actual,
        );
    public static bundleUnavailable = l10n.t(
        "The Native TypeScript provider could not be loaded. Reinstall the extension or select SQL Tools Service.",
    );
}
