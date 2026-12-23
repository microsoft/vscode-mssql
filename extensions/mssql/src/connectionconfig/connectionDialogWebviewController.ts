/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as vscode from "vscode";
import { getConnectionTelemetryInfo } from "../utils/telemetryUtils";
import { shallowEqualObjects } from "shallow-equal";
import * as LocalizedConstants from "../constants/locConstants";
import { getAccounts, getTenants, VsCodeAzureHelper } from "./azureHelpers";
import { sendActionEvent, sendErrorEvent, startActivity } from "extension-toolkit/vscode";

import { ActivityStatus, TelemetryActions, TelemetryViews } from "../sharedInterfaces/telemetry";
import {
    AddFirewallRuleDialogProps,
    AddFirewallRuleRequest,
    AuthenticationType,
    BrowseMode,
    BrowseTenantsResult,
    ChangeConnectionPasswordRequest,
    ChangePasswordDialogProps,
    ConnectionDialogFormItemSpec,
    ConnectionDialogInitialData,
    ConnectionDialogMessageButtons,
    ConnectionDialogReducers,
    ConnectionDialogWebviewState,
    ConnectionInputMode,
    ConnectionLists,
    ConnectionSubmitAction,
    CreateConnectionGroupRequest,
    DeleteSavedConnectionRequest,
    GetBrowseAccountsRequest,
    GetBrowseCollectionContentsRequest,
    GetBrowseCollectionsRequest,
    GetBrowseTenantsRequest,
    GetBrowseTenantSignInStatusRequest,
    BrowseTenantSignInResult,
    GetConnectionDialogInitialDataRequest,
    GetConnectionListsRequest,
    GetConnectionStringRequest,
    GetCreateConnectionGroupDialogRequest,
    GetDatabaseListRequest,
    GetEntraAccountsRequest,
    GetEntraTenantsRequest,
    GetSqlAnalyticsEndpointUriFromFabricRequest,
    IAzureAccount,
    IAzureTenant,
    IConnectionDialogProfile,
    LoadConnectionRequest,
    LoadedConnection,
    MessageButtonClickedNotification,
    OpenAzureDataStudioMigrationRequest,
    SetAzureDataStudioImportVisibleNotification,
    OpenOptionInfoLinkNotification,
    ParseConnectionStringRequest,
    ParseConnectionStringResult,
    RemoveRecentConnectionRequest,
    SignIntoAzureForFirewallRuleRequest,
    SignIntoBrowseAccountRequest,
    SignIntoBrowseTenantRequest,
    SignIntoEntraAccountRequest,
    SubmitConnectionParams,
    SubmitConnectionRequest,
    SubmitConnectionResult,
    ToggleBrowseFavoriteRequest,
    TrustServerCertDialogProps,
    DatabaseListErrorReason,
    DatabaseListResult,
    EntraSignInResult,
    BrowseSignInResult,
} from "../sharedInterfaces/connectionDialog";
import { FormItemOptions } from "../sharedInterfaces/form";
import { ApiStatus } from "../sharedInterfaces/webview";
import { DialogMessageSpec } from "../sharedInterfaces/dialogMessage";
import { ConnectionDetails, IConnectionInfo } from "vscode-mssql";
import MainController from "../controllers/mainController";
import { ObjectExplorerProvider } from "../objectExplorer/objectExplorerProvider";
import { UserSurvey } from "../nps/userSurvey";
import {
    getConnectionDisplayName,
    getServerTypes,
    getDefaultConnection,
} from "../models/connectionInfo";
import { getErrorMessage, uuid } from "../utils/utils";
import {
    CredentialsQuickPickItemType,
    IConnectionGroup,
    IConnectionProfile,
    IConnectionProfileWithSource,
} from "../models/interfaces";
import { generateConnectionComponents, groupAdvancedOptions } from "./formComponentHelpers";
import { WebviewPanelController } from "../controllers/webviewPanelController";
import { ConnectionCredentials } from "../models/connectionCredentials";
import { Deferred } from "../protocol";
import {
    cmdOpenAzureDataStudioMigration,
    configShowAzureDataStudioImport,
    defaultDatabase,
    errorLoginFailed,
    Links,
} from "../constants/constants";
import * as AzureConstants from "../azure/constants";
import { AddFirewallRuleState } from "../sharedInterfaces/addFirewallRule";
import {
    createConnectionGroup,
    getDefaultConnectionGroupDialogProps,
} from "../controllers/connectionGroupWebviewController";
import { populateAzureAccountInfo } from "../controllers/addFirewallRuleWebviewController";
import { FabricHelper } from "../fabric/fabricHelper";
import {
    ConnectionInfo,
    getSqlConnectionErrorType,
    SqlConnectionErrorType,
} from "../controllers/connectionManager";
import { ChangePasswordWebviewState } from "../sharedInterfaces/changePassword";
import { ConnectionConfig } from "./connectionconfig";
import {
    areCompatibleEntraAccountIds,
    getVscodeEntraAccountOptions,
    getVscodeEntraTenantOptions,
    resolveVscodeEntraAccount,
} from "../azure/vscodeEntraMfaUtils";
import { getUseMsalEntraMfaAuthConfig } from "../azure/utils";
import { getCloudId } from "../azure/providerSettings";
import { AzureBrowseProvider, BrowseProvider, FabricBrowseProvider } from "./browseProvider";
import { buildDatabaseOptions } from "../utils/databaseUtils";

const CONNECTION_DIALOG_VIEW_ID = "connectionDialog";
/** How long one Azure or Fabric browse request may take before it fails. */
const BROWSE_REQUEST_TIMEOUT_MS = 60_000;
/** How many tenant sign-in checks run at once. Each one is a silent token request. */
const TENANT_SIGN_IN_CHECK_CONCURRENCY = 4;
/** How long one tenant sign-in check may take before the dialog treats it as unknown. */
const TENANT_SIGN_IN_CHECK_TIMEOUT_MS = 5000;

/** Resolves with the promise's value, or undefined if it takes longer than `ms`. */
async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | undefined> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<undefined>((resolve) => {
        timer = setTimeout(() => resolve(undefined), ms);
    });
    try {
        return await Promise.race([promise, timeout]);
    } finally {
        clearTimeout(timer);
    }
}

/** How a connection is loaded into the dialog. */
type LoadMode =
    /** Edit the saved connection in place. */
    | "edit"
    /** Prefill the form from a connection, keeping its name, but save as a new connection. */
    | "prefill"
    /** Copy the connection into a new, unnamed draft. */
    | "copy";

/**
 * Hosts the connection dialog. It holds no webview state: the webview owns the form and all UI
 * state and calls the request handlers registered here.
 */
export class ConnectionDialogWebviewController extends WebviewPanelController<
    ConnectionDialogWebviewState,
    ConnectionDialogReducers
> {
    //#region Properties

    public readonly initialized: Deferred<void> = new Deferred<void>();

    public static mainOptions: readonly (keyof IConnectionDialogProfile)[] = [
        "server",
        "port",
        "trustServerCertificate",
        "authenticationType",
        "user",
        "password",
        "savePassword",
        "accountId",
        "tenantId",
        "database",
        "encrypt",
    ];

    /** The saved connection being edited, if any. Saving updates this profile in place. */
    private _connectionBeingEdited: IConnectionDialogProfile | undefined;
    private readonly _azureBrowseProvider: AzureBrowseProvider;
    private readonly _fabricBrowseProvider: FabricBrowseProvider;
    private readonly _initialDataPromise: Promise<ConnectionDialogInitialData>;

    /** Cached Entra account options for the Microsoft account field, invalidated on sign-in */
    private _cachedEntraAccounts: FormItemOptions[] | undefined;
    /** Cached Entra tenant options per account ID, invalidated on sign-in */
    private _cachedEntraTenants: Map<string, FormItemOptions[]> = new Map();

    //#endregion

    constructor(
        context: vscode.ExtensionContext,
        private _mainController: MainController,
        private _objectExplorerProvider: ObjectExplorerProvider,
        connectionToEdit?: IConnectionInfo,
        initialConnectionGroup?: IConnectionGroup,
        openAsNewDraft?: boolean,
    ) {
        super(
            context,
            CONNECTION_DIALOG_VIEW_ID,
            CONNECTION_DIALOG_VIEW_ID,
            {},
            {
                title: LocalizedConstants.ConnectionDialog.connectionDialog,
                viewColumn: vscode.ViewColumn.Active,
                iconPath: {
                    dark: vscode.Uri.joinPath(
                        context.extensionUri,
                        "media",
                        "connectionDialogEditor_dark.svg",
                    ),
                    light: vscode.Uri.joinPath(
                        context.extensionUri,
                        "media",
                        "connectionDialogEditor_light.svg",
                    ),
                },
            },
        );

        this._azureBrowseProvider = new AzureBrowseProvider(this.logger);
        this._fabricBrowseProvider = new FabricBrowseProvider(this.logger);

        this._initialDataPromise = this.loadInitialData(
            connectionToEdit,
            initialConnectionGroup,
            openAsNewDraft,
        );
        this.registerRpcHandlers();

        this._initialDataPromise
            .then(() => this.initialized.resolve())
            .catch((err) => {
                void vscode.window.showErrorMessage(getErrorMessage(err));

                // The spots in loadInitialData() that handle potential PII have their own error catches that emit error telemetry with `includeErrorMessage` set to false.
                // Everything else during initialization shouldn't have PII, so it's okay to include the error message here.
                sendErrorEvent(TelemetryViews.ConnectionDialog, TelemetryActions.Initialize, {
                    error: err,
                    includeErrorMessage: true,
                    errorType: "catchAll",
                });
                this.initialized.reject(getErrorMessage(err));
            });
    }

    /** The data the webview requests for its first render. Exposed for tests. */
    public get initialData(): Promise<ConnectionDialogInitialData> {
        return this._initialDataPromise;
    }

    private async loadInitialData(
        connectionToEdit: IConnectionInfo | undefined,
        initialConnectionGroup: IConnectionGroup | undefined,
        openAsNewDraft: boolean | undefined,
    ): Promise<ConnectionDialogInitialData> {
        const formComponents = await generateConnectionComponents(
            this._mainController.connectionManager,
            this._mainController.connectionManager.connectionUI.getConnectionGroupOptions(),
        );

        const mainOptions = [...ConnectionDialogWebviewController.mainOptions];
        const connectionComponents = {
            mainOptions,
            groupedAdvancedOptions: groupAdvancedOptions(
                formComponents as Record<
                    keyof IConnectionDialogProfile,
                    ConnectionDialogFormItemSpec
                >,
                { mainOptions, groupedAdvancedOptions: [] },
            ),
        };

        let loaded: LoadedConnection = {
            connection: getDefaultConnection() as IConnectionDialogProfile,
            isEditingConnection: false,
        };

        if (connectionToEdit) {
            try {
                loaded = await this.loadConnection(
                    connectionToEdit,
                    openAsNewDraft ? "prefill" : "edit",
                );
            } catch (err) {
                void vscode.window.showErrorMessage(getErrorMessage(err));

                sendErrorEvent(TelemetryViews.ConnectionDialog, TelemetryActions.Initialize, {
                    error: err,
                    includeErrorMessage: false,
                    errorType: "loadConnectionToEdit",
                });
            }
        }

        // Set the connection group in precedence order:
        // 1. explicitly-specified initialConnectionGroup
        // 2. existing groupId on connection being edited
        // 3. default to root group
        if (initialConnectionGroup) {
            loaded.connection.groupId = initialConnectionGroup.id;
        } else {
            loaded.connection.groupId ??= ConnectionConfig.ROOT_GROUP_ID;
        }

        return {
            formComponents,
            connectionComponents,
            defaultConnection: getDefaultConnection() as IConnectionDialogProfile,
            showAzureDataStudioImport: vscode.workspace
                .getConfiguration()
                .get<boolean>(configShowAzureDataStudioImport, true),
            ...loaded,
        };
    }

    private registerRpcHandlers() {
        //#region Form

        this.onRequest(GetConnectionDialogInitialDataRequest.type, async () => {
            return await this._initialDataPromise;
        });

        this.onRequest(LoadConnectionRequest.type, async ({ connection, asNewDraft }) => {
            sendActionEvent(TelemetryViews.ConnectionDialog, TelemetryActions.LoadConnection, {
                ...getConnectionTelemetryInfo(this._mainController.connectionManager, connection),
                additionalProps: asNewDraft ? { mode: "newDraft" } : undefined,
            });
            return await this.loadConnection(connection, asNewDraft ? "copy" : "edit");
        });

        this.onRequest(GetEntraAccountsRequest.type, async () => {
            return await this.getEntraAccountOptions();
        });

        this.onRequest(GetEntraTenantsRequest.type, async ({ accountId }) => {
            return await this.getEntraTenantOptions(accountId);
        });

        this.onRequest(SignIntoEntraAccountRequest.type, async () => {
            return await this.signIntoEntraAccount();
        });

        this.onRequest(GetDatabaseListRequest.type, async (profile) => {
            return await this.getDatabaseList(profile);
        });

        this.onNotification(OpenOptionInfoLinkNotification.type, async (payload) => {
            const authInfoLinkMap: Partial<Record<AuthenticationType, string>> = {
                [AuthenticationType.Integrated]: Links.authKerberosHelp,
                [AuthenticationType.ActiveDirectoryDefault]: Links.authEntraDefault,
                [AuthenticationType.AzureMFA]: Links.authEntraMfa,
                [AuthenticationType.ActiveDirectoryServicePrincipal]:
                    Links.authActiveDirectoryServicePrincipal,
            };

            const url = authInfoLinkMap[payload.option.value as AuthenticationType];

            if (url) {
                void vscode.env.openExternal(vscode.Uri.parse(url));
            } else {
                this.logger.error(
                    `No authentication info link found for option: ${payload.option.value}`,
                );
            }
        });

        this.onNotification(MessageButtonClickedNotification.type, async ({ buttonId }) => {
            if (buttonId === ConnectionDialogMessageButtons.clearTokenCache) {
                this._mainController.connectionManager.azureController.clearTokenCache();
                void vscode.window.showInformationMessage(
                    LocalizedConstants.Accounts.clearedEntraTokenCache,
                );
            } else if (buttonId === ConnectionDialogMessageButtons.openKerberosHelp) {
                await vscode.env.openExternal(vscode.Uri.parse(Links.authKerberosHelp));
            } else {
                this.logger.error(`Unknown message button clicked: ${buttonId}`);
            }
        });

        //#endregion

        //#region Submit and sub-dialogs

        this.onRequest(SubmitConnectionRequest.type, async (params) => {
            return await this.submitConnection(params);
        });

        this.onRequest(AddFirewallRuleRequest.type, async ({ firewallRuleSpec, server }) => {
            try {
                await this._mainController.connectionManager.firewallService.createFirewallRuleWithVscodeAccount(
                    firewallRuleSpec,
                    server,
                );
            } catch (err) {
                sendErrorEvent(TelemetryViews.ConnectionDialog, TelemetryActions.AddFirewallRule, {
                    error: err,
                    includeErrorMessage: false,
                    errorType: err.Name,
                    additionalProps: {
                        failure: err.Name,
                        cloudType: getCloudId(),
                    },
                });
                return { errorMessage: getErrorMessage(err) };
            }

            sendActionEvent(TelemetryViews.ConnectionDialog, TelemetryActions.AddFirewallRule);
            return {};
        });

        this.onRequest(SignIntoAzureForFirewallRuleRequest.type, async (firewallState) => {
            await populateAzureAccountInfo(firewallState, true /* forceSignInPrompt */);
            return firewallState;
        });

        this.onRequest(
            ChangeConnectionPasswordRequest.type,
            async ({ connection, newPassword }) => {
                return await this._mainController.connectionManager.changePasswordService.changePassword(
                    connection,
                    newPassword,
                );
            },
        );

        this.onRequest(GetCreateConnectionGroupDialogRequest.type, async () => {
            return getDefaultConnectionGroupDialogProps(
                await this._mainController.connectionManager.connectionStore.connectionConfig.getGroups(),
            );
        });

        this.onRequest(CreateConnectionGroupRequest.type, async (spec) => {
            const result = await createConnectionGroup(
                spec,
                this._mainController.connectionManager,
                TelemetryViews.ConnectionDialog,
            );
            const groupOptions =
                await this._mainController.connectionManager.connectionUI.getConnectionGroupOptions();

            return typeof result === "string"
                ? { errorMessage: result, groupOptions }
                : { groupId: result.id, groupOptions };
        });

        this.onRequest(GetConnectionStringRequest.type, async (connection) => {
            return await this.getConnectionString(connection);
        });

        this.onRequest(ParseConnectionStringRequest.type, async (params) => {
            return await this.parseConnectionString(
                params.connectionString,
                params.currentConnection,
            );
        });

        this.onRequest(OpenAzureDataStudioMigrationRequest.type, async () => {
            await vscode.commands.executeCommand(cmdOpenAzureDataStudioMigration);
        });

        this.onNotification(
            SetAzureDataStudioImportVisibleNotification.type,
            async ({ visible }) => {
                await vscode.workspace
                    .getConfiguration()
                    .update(
                        configShowAzureDataStudioImport,
                        visible,
                        vscode.ConfigurationTarget.Global,
                    );
            },
        );

        //#endregion

        //#region Saved and recent connections

        this.onRequest(GetConnectionListsRequest.type, async () => {
            return await this.loadConnections();
        });

        this.onRequest(DeleteSavedConnectionRequest.type, async (connection) => {
            const confirm = await vscode.window.showQuickPick(
                [LocalizedConstants.Common.delete, LocalizedConstants.Common.cancel],
                {
                    title: LocalizedConstants.Common.areYouSureYouWantTo(
                        LocalizedConstants.ConnectionDialog.deleteTheSavedConnection(
                            getConnectionDisplayName(connection),
                        ),
                    ),
                },
            );

            if (confirm !== LocalizedConstants.Common.delete) {
                return undefined;
            }

            await this._mainController.connectionManager.connectionStore.removeProfile(
                connection as IConnectionProfile,
            );

            return await this.loadConnections();
        });

        this.onRequest(RemoveRecentConnectionRequest.type, async (connection) => {
            await this._mainController.connectionManager.connectionStore.removeRecentlyUsed(
                connection as IConnectionProfile,
            );

            return await this.loadConnections();
        });

        //#endregion

        //#region Azure and Fabric browse

        this.onRequest(GetBrowseAccountsRequest.type, async () => {
            return await this.timed("getBrowseAccounts", () => this.getBrowseAccounts());
        });

        this.onRequest(SignIntoBrowseAccountRequest.type, async () => {
            return await this.signIntoBrowseAccount();
        });

        this.onRequest(GetBrowseTenantsRequest.type, async ({ accountId }) => {
            return await this.timed("getBrowseTenants", () => this.getBrowseTenants(accountId));
        });

        this.onRequest(
            GetBrowseTenantSignInStatusRequest.type,
            async ({ accountId, tenantIds }) => {
                return await this.timed(`getBrowseTenantSignInStatus (${tenantIds.length})`, () =>
                    this.getBrowseTenantSignInStatus(accountId, tenantIds),
                );
            },
        );

        this.onRequest(SignIntoBrowseTenantRequest.type, async ({ accountId, tenantId }) => {
            return await this.signIntoBrowseTenant(accountId, tenantId);
        });

        this.onRequest(GetBrowseCollectionsRequest.type, async ({ mode, accountId, tenantId }) => {
            return await this.timed(`getBrowseCollections (${mode})`, () =>
                this.getProvider(mode).loadCollections(accountId, tenantId),
            );
        });

        this.onRequest(GetBrowseCollectionContentsRequest.type, async ({ mode, collection }) => {
            return await this.timed(`getBrowseCollectionContents (${mode})`, () =>
                this.getProvider(mode).loadCollectionContents(collection),
            );
        });

        this.onRequest(ToggleBrowseFavoriteRequest.type, async ({ mode, collectionId }) => {
            return await this.getProvider(mode).toggleFavorite(collectionId);
        });

        this.onRequest(GetSqlAnalyticsEndpointUriFromFabricRequest.type, async (payload) => {
            const getUriActivity = startActivity(
                TelemetryViews.ConnectionDialog,
                TelemetryActions.GetSqlAnalyticsEndpointUrlFromFabric,
            );
            try {
                const result = FabricHelper.getFabricSqlEndpointServerUri(
                    payload.id,
                    payload.collectionId,
                    payload.tenantId,
                );

                getUriActivity.end(ActivityStatus.Succeeded);

                return result;
            } catch (err) {
                this.logger.error(
                    `Failed to get URL for Fabric SQL Endpoint: ${getErrorMessage(err)}`,
                );

                getUriActivity.endFailed(
                    new Error("Failed to get URL for Fabric SQL Endpoint"),
                    true,
                );
                return undefined;
            }
        });

        //#endregion
    }

    //#region Loading connections

    /**
     * Prepares a connection for the form: loads its saved password, splits "server,port", and
     * resolves its Entra account. Tracks it as the connection being edited when `mode` is "edit".
     */
    private async loadConnection(
        connectionToLoad: IConnectionInfo,
        mode: LoadMode,
    ): Promise<LoadedConnection> {
        const connection = await this.initializeConnectionForDialog(
            structuredClone(connectionToLoad),
        );

        if (mode === "edit") {
            this._connectionBeingEdited = structuredClone(connection);
        } else {
            this._connectionBeingEdited = undefined;
            connection.id = undefined;

            if (mode === "prefill") {
                connection.groupId = undefined;
            } else {
                connection.profileName = undefined;
                delete (connection as IConnectionProfile).order;
                // clear management properties that aren't serialized
                delete (connection as IConnectionProfileWithSource).configSource;
                delete (connection as IConnectionProfileWithSource).workspaceFolderUri;
            }
        }

        const formMessage = await this.resolveEntraAccount(connection);

        return {
            connection,
            isEditingConnection: mode === "edit",
            editingConnectionDisplayName:
                mode === "edit" ? getConnectionDisplayName(connection) : undefined,
            formMessage,
        };
    }

    private async initializeConnectionForDialog(
        connection: IConnectionInfo,
    ): Promise<IConnectionDialogProfile> {
        // Load the password if it's saved
        if (!connection.password) {
            // look up password in credential store if one isn't already set
            const password =
                await this._mainController.connectionManager.connectionStore.lookupPassword(
                    connection,
                );
            connection.password = password;
        }

        // The server is serialized to config in "server,port" form; split the port into its own
        // field so it can be shown in the dedicated port input next to the server input.
        if (connection.server?.includes(",")) {
            const commaIndex = connection.server.indexOf(",");
            const portString = connection.server.substring(commaIndex + 1).trim();
            const parsedPort = Number(portString);

            if (portString !== "" && !isNaN(parsedPort)) {
                connection.server = connection.server.substring(0, commaIndex).trim();
                connection.port = parsedPort;
            }
        }

        return connection;
    }

    /**
     * Maps a Microsoft Entra MFA connection's account ID to a signed-in account. When no account
     * matches, clears the account fields and returns a message that offers sign-in.
     */
    private async resolveEntraAccount(
        connection: IConnectionDialogProfile,
    ): Promise<DialogMessageSpec | undefined> {
        if (
            connection.authenticationType !== AuthenticationType.AzureMFA ||
            !connection.accountId
        ) {
            return undefined;
        }

        const accounts = await this.getEntraAccountOptions();
        const match =
            accounts.find((a) => a.value === connection.accountId) ??
            accounts.find((a) => areCompatibleEntraAccountIds(a.value, connection.accountId));

        if (match) {
            connection.accountId = match.value;
            return undefined;
        }

        const accountDisplayString = connection.email ?? connection.accountId;
        connection.accountId = undefined;
        connection.tenantId = undefined;
        connection.email = undefined;

        return {
            message: LocalizedConstants.Azure.accountNotFound(accountDisplayString),
            intent: "error",
            buttons: [
                {
                    id: ConnectionDialogMessageButtons.signInToAzure,
                    label: LocalizedConstants.ConnectionDialog.signIn,
                },
            ],
        };
    }

    private async loadConnections(): Promise<ConnectionLists> {
        const recentConnectionsLimit =
            this._mainController.connectionManager.connectionStore.getMaxRecentConnectionsCount();
        const unsortedConnections: IConnectionProfileWithSource[] =
            await this._mainController.connectionManager.connectionStore.readAllConnections(
                true /* includeRecentConnections */,
                recentConnectionsLimit,
            );

        const savedConnections = unsortedConnections.filter(
            (c) => c.profileSource === CredentialsQuickPickItemType.Profile,
        );

        const recentConnections = this.normalizeRecentConnectionsForDisplay(
            unsortedConnections.filter((c) => c.profileSource === CredentialsQuickPickItemType.Mru),
            savedConnections,
        );

        sendActionEvent(TelemetryViews.ConnectionDialog, TelemetryActions.LoadRecentConnections, {
            additionalMeasurements: {
                savedConnectionsCount: savedConnections.length,
                recentConnectionsCount: recentConnections.length,
            },
        });

        const processConnections = async (
            conns: IConnectionProfileWithSource[],
            connType: "recent" | "saved",
        ): Promise<IConnectionDialogProfile[]> => {
            const results = await Promise.all(
                conns.map(async (conn) => {
                    try {
                        return await this.initializeConnectionForDialog(conn);
                    } catch (err) {
                        this.logger.error(
                            `Error initializing ${connType} connection: ${getErrorMessage(err)}`,
                        );

                        sendErrorEvent(
                            TelemetryViews.ConnectionDialog,
                            TelemetryActions.LoadConnections,
                            {
                                error: err,
                                includeErrorMessage: false,
                                additionalProps: {
                                    connectionType: connType,
                                    authType: conn.authenticationType,
                                },
                            },
                        );

                        return undefined;
                    }
                }),
            );
            return results.filter((c) => c !== undefined);
        };

        const toListItems = (connections: IConnectionDialogProfile[]) =>
            connections.map((connection) => ({
                connection,
                displayName: getConnectionDisplayName(connection),
            }));

        return {
            recentConnections: toListItems(await processConnections(recentConnections, "recent")),
            savedConnections: toListItems(await processConnections(savedConnections, "saved")),
        };
    }

    private normalizeRecentConnectionsForDisplay(
        recentConnections: IConnectionProfileWithSource[],
        savedConnections: IConnectionProfileWithSource[],
    ): IConnectionProfileWithSource[] {
        return recentConnections.map((recentConnection) => {
            const matchingSavedConnection = savedConnections.find((savedConnection) =>
                this.isOriginalSavedProfile(savedConnection, recentConnection),
            );

            if (
                matchingSavedConnection &&
                !this.isSameDatabaseName(
                    matchingSavedConnection.database,
                    recentConnection.database,
                )
            ) {
                return {
                    ...recentConnection,
                    profileName: undefined,
                };
            }

            return recentConnection;
        });
    }

    private isOriginalSavedProfile(
        savedConnection: IConnectionProfileWithSource,
        recentConnection: IConnectionProfileWithSource,
    ): boolean {
        if (savedConnection.id && recentConnection.id) {
            return savedConnection.id === recentConnection.id;
        }

        if (
            !savedConnection.profileName ||
            !recentConnection.profileName ||
            savedConnection.profileName !== recentConnection.profileName
        ) {
            return false;
        }

        if (savedConnection.server !== recentConnection.server) {
            return false;
        }

        const savedAuthType = savedConnection.authenticationType || AuthenticationType.SqlLogin;
        const recentAuthType = recentConnection.authenticationType || AuthenticationType.SqlLogin;

        if (savedAuthType !== recentAuthType) {
            return false;
        }

        if ((savedConnection.user ?? "") !== (recentConnection.user ?? "")) {
            return false;
        }

        if (savedConnection.accountId || recentConnection.accountId) {
            return areCompatibleEntraAccountIds(
                savedConnection.accountId,
                recentConnection.accountId,
            );
        }

        return true;
    }

    private isSameDatabaseName(currentDatabase?: string, expectedDatabase?: string): boolean {
        const normalizedCurrentDatabase = currentDatabase?.trim() || defaultDatabase;
        const normalizedExpectedDatabase = expectedDatabase?.trim() || defaultDatabase;

        return normalizedCurrentDatabase === normalizedExpectedDatabase;
    }

    //#endregion

    //#region Submit

    /**
     * Runs a connect, test, or save. The webview has already validated the profile and cleared
     * the fields hidden by its selections.
     */
    private async submitConnection(
        params: SubmitConnectionParams,
    ): Promise<SubmitConnectionResult> {
        const { action, inputMode } = params;
        const connection = this.prepareConnectionForSubmit(params.connection);
        const wasEditingConnection = this._connectionBeingEdited !== undefined;

        try {
            if (action === ConnectionSubmitAction.TestConnection) {
                return (
                    (await this.testConnectionStep(connection, action, inputMode)) ?? {
                        status: ApiStatus.Loaded,
                    }
                );
            }

            if (action === ConnectionSubmitAction.SaveWithoutConnecting) {
                const preparedConnection = this.prepareConnectionForSave(connection);
                if (!(await this.saveProfileStep(preparedConnection))) {
                    return { status: ApiStatus.NotStarted };
                }
                this.closeDialog();
                return { status: ApiStatus.Loaded };
            }

            const testFailure = await this.testConnectionStep(connection, action, inputMode);
            if (testFailure) {
                return testFailure;
            }

            const preparedConnection = this.prepareConnectionForSave(connection);
            if (!(await this.saveProfileStep(preparedConnection))) {
                return { status: ApiStatus.NotStarted };
            }
            await this.connectAndRevealStep(preparedConnection);

            sendActionEvent(TelemetryViews.ConnectionDialog, TelemetryActions.CreateConnection, {
                ...getConnectionTelemetryInfo(
                    this._mainController.connectionManager,
                    preparedConnection,
                ),
                additionalProps: {
                    result: "success",
                    submitAction: action,
                    newOrEditedConnection: wasEditingConnection ? "edited" : "new",
                    connectionInputType: inputMode,
                    authMode: connection.authenticationType,
                    serverTypes: getServerTypes(connection).join(","),
                    cloudType: getCloudId(),
                },
            });

            this.closeDialog();
            UserSurvey.getInstance().promptUserForNPSFeedback(CONNECTION_DIALOG_VIEW_ID);
            return { status: ApiStatus.Loaded };
        } catch (error) {
            sendErrorEvent(TelemetryViews.ConnectionDialog, TelemetryActions.CreateConnection, {
                ...getConnectionTelemetryInfo(this._mainController.connectionManager, connection),
                error,
                additionalProps: {
                    submitAction: action,
                    connectionInputType: inputMode,
                    authMode: connection.authenticationType,
                    cloudType: getCloudId(),
                },
            });

            return { status: ApiStatus.Error, formMessage: { message: getErrorMessage(error) } };
        }
    }

    /** Closes the panel. The webview goes with it, so it never sees the reply. */
    private closeDialog(): void {
        this.panel.dispose();
        this.dispose();
    }

    private prepareConnectionForSubmit(
        connection: IConnectionDialogProfile,
    ): IConnectionDialogProfile {
        const cleanedConnection = structuredClone(connection);

        if (cleanedConnection.secureEnclaves !== "Enabled") {
            cleanedConnection.attestationProtocol = undefined;
            cleanedConnection.enclaveAttestationUrl = undefined;
        }

        this.combineServerAndPort(cleanedConnection);
        return cleanedConnection;
    }

    private combineServerAndPort(connection: IConnectionDialogProfile): void {
        const port = String(connection.port ?? "").trim();
        if (port) {
            if (connection.server && !connection.server.includes(",")) {
                connection.server = `${connection.server},${port}`;
            }
        }
        connection.port = undefined;
    }

    /** Returns undefined when the test connection succeeds, or the failure to report. */
    private async testConnectionStep(
        connection: IConnectionDialogProfile,
        action: ConnectionSubmitAction,
        inputMode: ConnectionInputMode,
    ): Promise<SubmitConnectionResult | undefined> {
        const tempConnectionUri = uuid();

        try {
            const result = await this._mainController.connectionManager.connect(
                tempConnectionUri,
                connection,
                {
                    shouldHandleErrors: false, // Connect should not handle errors, as we want to handle them here
                    connectionSource: CONNECTION_DIALOG_VIEW_ID,
                },
            );

            if (!result) {
                const connectionInfo =
                    this._mainController.connectionManager.getConnectionInfo(tempConnectionUri);
                return await this.handleConnectionErrorCodes(connectionInfo, connection, inputMode);
            }

            return undefined;
        } catch (error) {
            const formMessage: DialogMessageSpec = { message: getErrorMessage(error) };

            if (getErrorMessage(error).includes(AzureConstants.multiple_matching_tokens_error)) {
                formMessage.buttons = [
                    {
                        id: ConnectionDialogMessageButtons.clearTokenCache,
                        label: LocalizedConstants.ConnectionDialog.clearTokenCache,
                    },
                ];
            }

            sendErrorEvent(TelemetryViews.ConnectionDialog, TelemetryActions.CreateConnection, {
                ...getConnectionTelemetryInfo(this._mainController.connectionManager, connection),
                error,
                includeErrorMessage: false,
                additionalProps: {
                    submitAction: action,
                    connectionInputType: inputMode,
                    authMode: connection.authenticationType,
                    cloudType: getCloudId(),
                },
            });

            return { status: ApiStatus.Error, formMessage };
        } finally {
            try {
                await this._mainController.connectionManager.disconnect(tempConnectionUri);
            } catch (err) {
                this.logger.error(
                    `Error disconnecting after connection test: ${getErrorMessage(err)}`,
                );
            }
        }
    }

    private prepareConnectionForSave(
        connection: IConnectionDialogProfile,
    ): IConnectionDialogProfile {
        const preparedConnection = ConnectionCredentials.removeUndefinedProperties(
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            connection as any,
        ) as IConnectionDialogProfile;
        // Browse clears the resource ID with an empty string when the pick has none.
        if (!preparedConnection.resourceId) {
            delete preparedConnection.resourceId;
        }

        if ((preparedConnection as IConnectionProfile).configSource === undefined) {
            const connectionGroup =
                this._mainController.connectionManager.connectionStore.connectionConfig.getGroupById(
                    preparedConnection.groupId,
                );
            (preparedConnection as IConnectionProfile).configSource = connectionGroup.configSource;
            (preparedConnection as IConnectionProfile).workspaceFolderUri =
                connectionGroup.workspaceFolderUri;
        }

        return preparedConnection;
    }

    private async removeEditedConnectionNodeIfNeeded(): Promise<void> {
        if (!this._connectionBeingEdited) {
            return;
        }

        await this._objectExplorerProvider.removeConnectionNodes([this._connectionBeingEdited], {
            preserveProfiles: true,
        });

        this._connectionBeingEdited = undefined;
    }

    private async saveProfileStep(connection: IConnectionDialogProfile): Promise<boolean> {
        if (this._connectionBeingEdited) {
            const updated =
                await this._mainController.connectionManager.connectionStore.updateProfile(
                    connection as IConnectionProfile,
                    this._connectionBeingEdited as IConnectionProfile,
                );
            if (!updated) {
                return false;
            }
            await this.removeEditedConnectionNodeIfNeeded();
        } else {
            await this._mainController.connectionManager.connectionStore.saveProfile(
                connection as IConnectionProfile,
            );
        }
        return true;
    }

    private async connectAndRevealStep(connection: IConnectionDialogProfile): Promise<void> {
        let node = await this._mainController.createObjectExplorerSession(connection);

        try {
            await this._mainController.objectExplorerTree.reveal(node, {
                focus: true,
                select: true,
                expand: true,
            });
        } catch {
            // If revealing the node fails, we've hit an event-based race condition; re-saving and creating the profile should fix it.
            await this.saveProfileStep(connection);
            node = await this._mainController.createObjectExplorerSession(connection);
            await this._mainController.objectExplorerTree.reveal(node, {
                focus: true,
                select: true,
                expand: true,
            });
        }
    }

    private async handleConnectionErrorCodes(
        result: ConnectionInfo,
        connection: IConnectionDialogProfile,
        inputMode: ConnectionInputMode,
    ): Promise<SubmitConnectionResult> {
        const errorType = await getSqlConnectionErrorType(
            {
                errorNumber: result.errorNumber,
                errorMessage: result.errorMessage,
                message: result.messages,
            },
            result.credentials,
        );

        if (errorType === SqlConnectionErrorType.TrustServerCertificateNotEnabled) {
            // connection failing because the user didn't trust the server cert is not an error worth logging;
            // just prompt the user to trust the cert
            return {
                status: ApiStatus.Error,
                dialog: {
                    type: "trustServerCert",
                    message: result.errorMessage,
                } as TrustServerCertDialogProps,
            };
        }

        if (errorType === SqlConnectionErrorType.FirewallRuleError) {
            const handleFirewallErrorResult =
                await this._mainController.connectionManager.firewallService.handleFirewallRule(
                    result.errorNumber,
                    result.errorMessage,
                );

            if (!handleFirewallErrorResult.result) {
                sendErrorEvent(TelemetryViews.ConnectionDialog, TelemetryActions.AddFirewallRule, {
                    ...getConnectionTelemetryInfo(
                        this._mainController.connectionManager,
                        result.credentials,
                    ),
                    error: new Error(result.errorMessage),
                    // Parse failed because it couldn't detect an IP address, so that'd be the only PII.
                    includeErrorMessage: true,
                    errorType: "parseIP",
                });

                // Proceed with 0.0.0.0 as the client IP, and let user fill it out manually.
                handleFirewallErrorResult.ipAddress = "0.0.0.0";
            }

            const addFirewallDialogState: AddFirewallRuleState = {
                message: result.errorMessage,
                clientIp: handleFirewallErrorResult.ipAddress,
                accounts: [],
                tenants: {},
                isSignedIn: true,
                loadingAccounts: false,
                serverName: connection.server,
                addFirewallRuleStatus: ApiStatus.NotStarted,
            };

            await populateAzureAccountInfo(addFirewallDialogState, false /* forceSignInPrompt */);
            addFirewallDialogState.isSignedIn = await VsCodeAzureHelper.isSignedIn();

            return {
                status: ApiStatus.Error,
                dialog: {
                    type: "addFirewallRule",
                    props: addFirewallDialogState,
                } as AddFirewallRuleDialogProps,
            };
        }

        if (errorType === SqlConnectionErrorType.PasswordExpired) {
            return {
                status: ApiStatus.Error,
                formMessage: { message: `${result.errorNumber}: ${result.errorMessage}` },
                dialog: {
                    type: "changePassword",
                    props: {
                        server: result.credentials.server,
                        userName: result.credentials.user,
                    } as ChangePasswordWebviewState,
                } as ChangePasswordDialogProps,
            };
        }

        sendActionEvent(TelemetryViews.ConnectionDialog, TelemetryActions.CreateConnection, {
            ...getConnectionTelemetryInfo(
                this._mainController.connectionManager,
                result.credentials,
            ),
            additionalProps: {
                result: "connectionError",
                errorNumber: String(result.errorNumber),
                newOrEditedConnection: this._connectionBeingEdited ? "edited" : "new",
                connectionInputType: inputMode,
                authMode: connection.authenticationType,
            },
        });

        return {
            status: ApiStatus.Error,
            formMessage: {
                message: result.errorMessage,
                buttons:
                    errorType === SqlConnectionErrorType.KerberosNonWindows
                        ? [
                              {
                                  id: ConnectionDialogMessageButtons.openKerberosHelp,
                                  label: LocalizedConstants.Common.learnMore,
                              },
                          ]
                        : undefined,
            },
        };
    }

    //#endregion

    //#region Database list

    /** Connects with the profile and lists its databases. */
    private async getDatabaseList(profile: IConnectionDialogProfile): Promise<DatabaseListResult> {
        const tempUri = uuid();
        let isConnected = false;
        try {
            isConnected = await this._mainController.connectionManager.connect(
                tempUri,
                { ...this.prepareConnectionForSubmit(profile), database: "" },
                {
                    shouldHandleErrors: false,
                    connectionSource: CONNECTION_DIALOG_VIEW_ID,
                },
            );

            if (!isConnected) {
                const connInfo = this._mainController.connectionManager.getConnectionInfo(tempUri);
                const errorType = connInfo
                    ? await getSqlConnectionErrorType(connInfo, profile)
                    : SqlConnectionErrorType.Generic;
                if (errorType === SqlConnectionErrorType.TrustServerCertificateNotEnabled) {
                    return {
                        error: {
                            reason: DatabaseListErrorReason.Certificate,
                            message:
                                LocalizedConstants.Connection
                                    .trustServerCertificateMustBeEnabledMessage,
                        },
                    };
                }
                const isSignInError =
                    connInfo?.errorNumber === errorLoginFailed ||
                    errorType === SqlConnectionErrorType.PasswordExpired ||
                    errorType === SqlConnectionErrorType.EntraTokenExpired;
                return {
                    error: {
                        reason: isSignInError
                            ? DatabaseListErrorReason.SignIn
                            : DatabaseListErrorReason.Connection,
                        message: connInfo?.errorMessage ?? "",
                    },
                };
            }

            const databases = await this._mainController.connectionManager.listDatabases(tempUri);
            return {
                options: buildDatabaseOptions(databases, {
                    userDatabases: LocalizedConstants.ConnectionDialog.userDatabasesGroup,
                    systemDatabases: LocalizedConstants.ConnectionDialog.systemDatabasesGroup,
                }),
            };
        } catch (err) {
            return {
                error: {
                    reason: isConnected
                        ? DatabaseListErrorReason.List
                        : DatabaseListErrorReason.Connection,
                    message: getErrorMessage(err),
                },
            };
        } finally {
            try {
                await this._mainController.connectionManager.disconnect(tempUri);
            } catch {
                // ignore disconnect errors
            }
        }
    }

    //#endregion

    //#region Connection strings

    private async getConnectionString(connection: IConnectionDialogProfile): Promise<string> {
        // if the current connection is the untouched default connection, connection string is left empty
        if (shallowEqualObjects(connection, getDefaultConnection())) {
            return "";
        }

        try {
            const connectionDetails =
                this._mainController.connectionManager.createConnectionDetails(
                    this.prepareConnectionForSubmit(connection),
                );

            let tempUserId = false;
            if (
                connectionDetails.options.authenticationType === AuthenticationType.AzureMFA &&
                connectionDetails.options.user === undefined
            ) {
                // STS call for getting connection string expects a user when AzureMFA is used; if user is not set, set it to empty string
                connectionDetails.options.user = "";
                tempUserId = true;
            }

            let connectionString = await this._mainController.connectionManager.getConnectionString(
                connectionDetails,
                true /* includePassword */,
            );

            if (tempUserId) {
                // remove temporary userId from connection string
                connectionString = connectionString.replace("User Id=;", "");
            }

            return connectionString;
        } catch (error) {
            this.logger.error("Error generating connection string: " + getErrorMessage(error));
            return "";
        }
    }

    private async parseConnectionString(
        connectionString: string,
        currentConnection: IConnectionDialogProfile,
    ): Promise<ParseConnectionStringResult> {
        try {
            const connDetails =
                await this._mainController.connectionManager.parseConnectionString(
                    connectionString,
                );

            const supportedAuthenticationTypes = [
                AuthenticationType.SqlLogin,
                AuthenticationType.Integrated,
                AuthenticationType.AzureMFA,
                AuthenticationType.ActiveDirectoryDefault,
                AuthenticationType.ActiveDirectoryServicePrincipal,
            ];

            if (!supportedAuthenticationTypes.includes(connDetails.options.authenticationType)) {
                sendActionEvent(
                    TelemetryViews.ConnectionDialog,
                    TelemetryActions.LoadFromConnectionString,
                    {
                        ...getConnectionTelemetryInfo(
                            this._mainController.connectionManager,
                            ConnectionCredentials.createConnectionInfo(connDetails),
                        ),
                        additionalProps: {
                            result: "unsupportedAuthType",
                            details: connDetails.options.authenticationType,
                        },
                    },
                );

                return {
                    errorMessage: LocalizedConstants.ConnectionDialog.unsupportedAuthType(
                        connDetails.options.authenticationType,
                    ),
                };
            }

            const connection = await this.hydrateConnectionDetailsFromProfile(
                connDetails,
                currentConnection,
            );
            const formMessage = await this.resolveEntraAccount(connection);

            sendActionEvent(
                TelemetryViews.ConnectionDialog,
                TelemetryActions.LoadFromConnectionString,
                {
                    ...getConnectionTelemetryInfo(
                        this._mainController.connectionManager,
                        connection,
                    ),
                    additionalProps: {
                        result: "success",
                    },
                },
            );

            return { connection, formMessage };
        } catch (error) {
            this.logger.error("Error parsing connection string: " + getErrorMessage(error));

            sendErrorEvent(
                TelemetryViews.ConnectionDialog,
                TelemetryActions.LoadFromConnectionString,
                { error, includeErrorMessage: false },
            );

            return {
                errorMessage: LocalizedConstants.invalidConnectionString0(getErrorMessage(error)),
            };
        }
    }

    private async hydrateConnectionDetailsFromProfile(
        connDetails: ConnectionDetails,
        fromProfile: IConnectionDialogProfile,
    ): Promise<IConnectionDialogProfile> {
        const toProfile: IConnectionDialogProfile =
            ConnectionCredentials.createConnectionInfo(connDetails);

        toProfile.applicationName =
            connDetails.options.applicationName === "sqltools"
                ? fromProfile.applicationName || "vscode-mssql"
                : connDetails.options.applicationName;

        toProfile.savePassword = !!toProfile.password; // Save password if it's included in the connection string

        toProfile.profileName = fromProfile.profileName;
        toProfile.id = fromProfile.id;
        toProfile.groupId = fromProfile.groupId;

        if (
            toProfile.authenticationType === AuthenticationType.AzureMFA &&
            toProfile.user !== undefined
        ) {
            if (!getUseMsalEntraMfaAuthConfig()) {
                const matchingAccount = await resolveVscodeEntraAccount(undefined, toProfile.user);
                if (matchingAccount) {
                    toProfile.accountId = matchingAccount.id;
                    toProfile.email = matchingAccount.label;
                }
            } else {
                const accounts = await this._mainController.azureAccountService.getAccounts();

                const matchingAccount = accounts.find(
                    (account) => account.displayInfo.email === toProfile.user,
                );

                if (matchingAccount) {
                    toProfile.accountId = matchingAccount.displayInfo.userId;
                    toProfile.email = matchingAccount.displayInfo.email;
                }
            }
        }

        return toProfile;
    }

    //#endregion

    //#region Entra accounts for the form

    private async getEntraAccountOptions(): Promise<FormItemOptions[]> {
        if (this._cachedEntraAccounts) {
            return this._cachedEntraAccounts;
        }

        this._cachedEntraAccounts = getUseMsalEntraMfaAuthConfig()
            ? await getAccounts(this._mainController.azureAccountService, this.logger)
            : await getVscodeEntraAccountOptions();

        this.logger.debug(
            `Read ${this._cachedEntraAccounts.length} Azure accounts: ${this._cachedEntraAccounts.map((a) => a.value).join(", ")}`,
        );

        return this._cachedEntraAccounts;
    }

    private async getEntraTenantOptions(accountId?: string): Promise<FormItemOptions[]> {
        if (!accountId) {
            return [];
        }

        if (!this._cachedEntraTenants.has(accountId)) {
            this._cachedEntraTenants.set(
                accountId,
                getUseMsalEntraMfaAuthConfig()
                    ? await getTenants(
                          this._mainController.azureAccountService,
                          accountId,
                          this.logger,
                      )
                    : await getVscodeEntraTenantOptions(accountId),
            );
        }

        return this._cachedEntraTenants.get(accountId) ?? [];
    }

    /** Clears cached Entra accounts and tenants, forcing a re-fetch on next access */
    private clearEntraAccountCache(): void {
        this._cachedEntraAccounts = undefined;
        this._cachedEntraTenants.clear();
    }

    private async signIntoEntraAccount(): Promise<EntraSignInResult> {
        if (getUseMsalEntraMfaAuthConfig()) {
            const account = await this._mainController.azureAccountService.addAccount();
            this.logger.debug(
                `Added Azure account '${account.displayInfo?.displayName}', ${account.key.id}`,
            );
            this.clearEntraAccountCache();
            return {
                accounts: await this.getEntraAccountOptions(),
                newAccountId: account.key.id,
            };
        }

        const existingAccountIds = new Set(
            (await this.getEntraAccountOptions()).map((a) => a.value),
        );

        const signedIn = await VsCodeAzureHelper.getProvider().signIn();
        if (!signedIn) {
            this.logger.warn("VS Code Azure sign-in was canceled or failed.");
            return {};
        }

        this.clearEntraAccountCache();
        const accounts = await this.getEntraAccountOptions();

        return {
            accounts,
            newAccountId: accounts.find((a) => !existingAccountIds.has(a.value))?.value,
        };
    }

    //#endregion

    //#region Azure and Fabric browse

    private getProvider(mode: BrowseMode): BrowseProvider {
        return mode === ConnectionInputMode.AzureBrowse
            ? this._azureBrowseProvider
            : this._fabricBrowseProvider;
    }

    private async getBrowseAccounts(): Promise<IAzureAccount[]> {
        return (await VsCodeAzureHelper.getAccounts(false)).map((a) => ({
            id: a.id,
            name: a.label,
        }));
    }

    private async signIntoBrowseAccount(): Promise<BrowseSignInResult> {
        let existingAccountIds: string[] = [];
        let signInResult: { newAccountId?: string };

        try {
            existingAccountIds = (await this.getBrowseAccounts()).map((a) => a.id);
            signInResult = await VsCodeAzureHelper.signIn(true /* forceSignInPrompt */);
        } catch (error) {
            this.logger.error("Error signing into Azure: " + getErrorMessage(error));
            return {
                accounts: [],
                errorMessage: LocalizedConstants.Azure.errorSigningIntoAzure(
                    getErrorMessage(error),
                ),
            };
        }

        const accounts = await this.getBrowseAccounts();
        const newAccountId =
            signInResult.newAccountId ??
            accounts.find((a) => !existingAccountIds.includes(a.id))?.id;

        // A new sign-in may bring in new collections and new Entra accounts.
        this._azureBrowseProvider.invalidateCache();
        this._fabricBrowseProvider.invalidateCache();
        if (newAccountId) {
            this.clearEntraAccountCache();
        }

        return {
            accounts,
            selectedAccountId: newAccountId ?? accounts[0]?.id,
            newAccountId,
            formAccountId:
                newAccountId && !getUseMsalEntraMfaAuthConfig() ? newAccountId : undefined,
        };
    }

    /** Lists the account's tenants. Does not check sign-in: that is one token request per tenant. */
    private async loadBrowseTenants(accountId: string): Promise<IAzureTenant[]> {
        const azureAccount = await this.timed("getAccountById", () =>
            VsCodeAzureHelper.getAccountById(accountId),
        );
        const tenants = await this.timed("getTenantsForAccount", () =>
            VsCodeAzureHelper.getTenantsForAccount(azureAccount),
        );
        return tenants.map((t) => ({ id: t.tenantId!, name: t.displayName! }));
    }

    private async getBrowseTenants(accountId: string): Promise<BrowseTenantsResult> {
        try {
            const tenants = await this.loadBrowseTenants(accountId);

            // Response from VS Code account system shows all tenants as "Home", so we need to extract the home tenant ID manually
            const homeTenantId = VsCodeAzureHelper.getHomeTenantIdForAccount(accountId);
            const defaultTenantId =
                tenants.find((t) => t.id === homeTenantId)?.id ?? tenants[0]?.id;

            // Check only the tenant the dialog opens with; the webview checks the rest later.
            if (defaultTenantId) {
                const statuses = await this.getBrowseTenantSignInStatus(accountId, [
                    defaultTenantId,
                ]);
                const defaultTenant = tenants.find((t) => t.id === defaultTenantId)!;
                defaultTenant.isSignedIn = statuses[defaultTenantId];
            }

            return { tenants, defaultTenantId };
        } catch (error) {
            this.logger.error(`Error loading tenants: ${getErrorMessage(error)}`);
            return { tenants: [], errorMessage: getErrorMessage(error) };
        }
    }

    /** Checks the account's session for each tenant, a few at a time. */
    private async getBrowseTenantSignInStatus(
        accountId: string,
        tenantIds: string[],
    ): Promise<Record<string, boolean>> {
        const azureAccount = await VsCodeAzureHelper.getAccountById(accountId);
        const auth = VsCodeAzureHelper.getProvider();
        const result: Record<string, boolean> = {};
        const queue = [...tenantIds];

        const worker = async () => {
            for (let tenantId = queue.shift(); tenantId; tenantId = queue.shift()) {
                // A silent token request can hang on the network; treat a slow check as
                // unknown rather than holding up the dialog. Loading the tenant reports the
                // real failure if there is one.
                const signedIn = await withTimeout(
                    auth.isSignedIn(tenantId, azureAccount).catch(() => false),
                    TENANT_SIGN_IN_CHECK_TIMEOUT_MS,
                );
                if (signedIn === undefined) {
                    this.logger.warn(
                        `Connection dialog: sign-in check for tenant ${tenantId} timed out`,
                    );
                } else {
                    result[tenantId] = signedIn;
                }
            }
        };
        await Promise.all(Array.from({ length: TENANT_SIGN_IN_CHECK_CONCURRENCY }, worker));

        return result;
    }

    /** Signs in to one tenant of the account, then reloads the account's tenants. */
    private async signIntoBrowseTenant(
        accountId: string,
        tenantId: string,
    ): Promise<BrowseTenantSignInResult> {
        const azureAccount = await VsCodeAzureHelper.getAccountById(accountId);
        const auth = VsCodeAzureHelper.getProvider();
        const homeTenantId = VsCodeAzureHelper.getHomeTenantIdForAccount(azureAccount);

        const signedIn = await auth.signIn(
            tenantId === homeTenantId ? undefined : tenantId,
            azureAccount,
        );

        if (!signedIn) {
            return { signedIn, tenants: [] };
        }

        // Reload tenant metadata after sign-in so a home-tenant fallback is replaced by the full list.
        this._azureBrowseProvider.invalidateCache();
        const tenants = await this.loadBrowseTenants(accountId);
        const signedInTenant = tenants.find((t) => t.id === tenantId);
        if (signedInTenant) {
            signedInTenant.isSignedIn = true;
        }
        return { signedIn, tenants };
    }

    /** Runs a browse step and logs how long it took, to find slow Azure and Fabric calls. */
    /**
     * Runs a browse step, logs how long it took, and gives up after a time limit. A hung network
     * call (for example HTTPS in a debugged extension host) then ends in an error the user can
     * retry, not an endless loading state.
     */
    private async timed<T>(
        name: string,
        run: () => Promise<T>,
        timeoutMs: number = BROWSE_REQUEST_TIMEOUT_MS,
    ): Promise<T> {
        const start = Date.now();
        this.logger.info(`Connection dialog: ${name} started`);
        let timer: ReturnType<typeof setTimeout> | undefined;
        const deadline = new Promise<never>((_, reject) => {
            timer = setTimeout(() => {
                this.logger.error(`Connection dialog: ${name} timed out after ${timeoutMs}ms`);
                reject(
                    new Error(
                        LocalizedConstants.ConnectionDialog.browseRequestTimedOut(timeoutMs / 1000),
                    ),
                );
            }, timeoutMs);
        });
        try {
            return await Promise.race([run(), deadline]);
        } finally {
            clearTimeout(timer);
            this.logger.info(`Connection dialog: ${name} took ${Date.now() - start}ms`);
        }
    }

    //#endregion
}
