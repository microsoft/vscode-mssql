/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as vscodeMssql from "vscode-mssql";
import { FormItemSpec, FormContextProps, FormState, FormItemOptions } from "./form";
import { FirewallRuleSpec } from "./firewallRule";
import { AddFirewallRuleState } from "./addFirewallRule";
import { ConnectionGroupSpec, ConnectionGroupState } from "./connectionGroup";
import { NotificationType, RequestType } from "vscode-jsonrpc";
import { SqlDbInfo, SqlCollectionInfo } from "./fabric";
import { ChangePasswordResult, ChangePasswordWebviewState } from "./changePassword";
import { DialogMessageSpec } from "./dialogMessage";
import { ApiStatus } from "./webview";

/**
 * The connection dialog keeps no shared webview state. The webview owns all of its UI state and
 * talks to the extension only through the requests and notifications in this file.
 *
 * Do not add fields here. Each state update sends the whole object to the webview, which is what
 * made this dialog slow. Add a request or a notification instead.
 */
export type ConnectionDialogWebviewState = Record<string, never>;

/** The connection dialog registers no reducers. See {@link ConnectionDialogWebviewState}. */
export type ConnectionDialogReducers = Record<string, never>;

/**
 * Form state for the connection form. It lives only in the webview; it never crosses the RPC
 * boundary as a whole.
 */
export interface ConnectionDialogFormState
    extends FormState<
        IConnectionDialogProfile,
        ConnectionDialogFormState,
        ConnectionDialogFormItemSpec
    > {}

export interface IAzureAccount {
    id: string;
    name: string;
}

export interface IAzureTenant {
    id: string;
    name: string;
    /**
     * Whether the account has a session for this tenant. Undefined until checked: each check is
     * a token request, so the dialog checks the selected tenant first and the rest later.
     */
    isSignedIn?: boolean;
}

export interface IDialogProps {
    type:
        | "trustServerCert"
        | "addFirewallRule"
        | "loadFromConnectionString"
        | "createConnectionGroup"
        | "changePassword"
        | "fileBrowser";
}

export interface TrustServerCertDialogProps extends IDialogProps {
    type: "trustServerCert";
    message: string;
}

export interface AddFirewallRuleDialogProps extends IDialogProps {
    type: "addFirewallRule";
    props: AddFirewallRuleState;
}

export interface ChangePasswordDialogProps extends IDialogProps {
    type: "changePassword";
    props: ChangePasswordWebviewState;
}

export interface ConnectionStringDialogProps extends IDialogProps {
    type: "loadFromConnectionString";
    connectionString: string;
    connectionStringError?: string;
}
export interface CreateConnectionGroupDialogProps extends IDialogProps {
    type: "createConnectionGroup";
    props: ConnectionGroupState;
}

/** @see SqlCollectionInfo */
export type AzureSubscriptionInfo = SqlCollectionInfo;

/** @see SqlDbInfo */
export type AzureSqlServerInfo = SqlDbInfo;

export interface ConnectionComponentsInfo {
    mainOptions: (keyof IConnectionDialogProfile)[];
    groupedAdvancedOptions: ConnectionComponentGroup[];
}

export interface ConnectionComponentGroup {
    groupName: string;
    options: (keyof IConnectionDialogProfile)[];
}

export interface ConnectionDialogFormItemSpec
    extends FormItemSpec<
        IConnectionDialogProfile,
        ConnectionDialogFormState,
        ConnectionDialogFormItemSpec
    > {
    optionCategory?: string;
    optionCategoryLabel?: string;
}

export enum ConnectionInputMode {
    Parameters = "parameters",
    AzureBrowse = "azureBrowse",
    FabricBrowse = "fabricBrowse",
}

/** The browse modes. */
export type BrowseMode = ConnectionInputMode.AzureBrowse | ConnectionInputMode.FabricBrowse;

export enum ConnectionSubmitAction {
    Connect = "connect",
    TestConnection = "testConnection",
    SaveWithoutConnecting = "saveWithoutConnecting",
}

// A Connection Profile contains all the properties of connection credentials, with additional
// optional name and details on whether password should be saved
export interface IConnectionDialogProfile extends vscodeMssql.IConnectionInfo {
    profileName?: string;
    groupId?: string;
    savePassword?: boolean;
    emptyPasswordInput?: boolean;
    azureAuthType?: vscodeMssql.AzureAuthType;
    id?: string;
    /**
     * The ARM ID of the Azure SQL server or managed instance, or the item ID of the Fabric SQL
     * database, set when the user picks it in Azure or Fabric browse.
     */
    resourceId?: string;
}

export enum AuthenticationType {
    /**
     * Username and password
     */
    SqlLogin = "SqlLogin",
    /**
     * Windows Authentication
     */
    Integrated = "Integrated",
    /**
     * Microsoft Entra Id - Universal with MFA support
     */
    AzureMFA = "AzureMFA",
    /**
     * Microsoft Entra Id - Default
     */
    ActiveDirectoryDefault = "ActiveDirectoryDefault",
    /**
     * Microsoft Entra Id - Password
     */
    AzureMFAAndUser = "AzureMFAAndUser",
    /**
     * Microsoft Entra Id - Service Principal (client ID + client secret)
     */
    ActiveDirectoryServicePrincipal = "ActiveDirectoryServicePrincipal",
    /**
     * Datacenter Security Token Service Authentication
     */
    DSTSAuth = "dstsAuth",
    /**
     * No authentication required
     */
    None = "None",
}

/** IDs of the buttons that the dialog can show on a form message. */
export const ConnectionDialogMessageButtons = {
    clearTokenCache: "clearTokenCache",
    signInToAzure: "signInToAzure",
    openKerberosHelp: "openKerberosHelp",
} as const;

/** ID of the "Sign in" action button on the Microsoft account field. */
export const AZURE_SIGN_IN_ACTION_ID = "azureSignIn";

/** Per-mode limit for auto-loading the contents of every collection on the current tenant. */
export const AZURE_SUBSCRIPTION_AUTOLOAD_LIMIT = 20;
/** Fabric REST API rate-limits to 50 requests/user/minute; each workspace takes three requests, so leave some headroom */
export const FABRIC_WORKSPACE_AUTOLOAD_LIMIT = 7;

/** Commands the webview components can run. The webview implements them with local state and requests. */
export interface ConnectionDialogContextProps extends FormContextProps<IConnectionDialogProfile> {
    loadConnectionForEdit: (connection: IConnectionDialogProfile) => void;
    loadConnectionAsNewDraft: (connection: IConnectionDialogProfile) => void;
    setConnectionInputType: (inputType: ConnectionInputMode) => void;
    connect: () => void;
    testConnection: () => void;
    saveWithoutConnecting: () => void;
    retryLastSubmitAction: () => void;
    closeDialog: () => void;
    closeMessage: () => void;
    addFirewallRule: (firewallRuleSpec: FirewallRuleSpec) => void;
    openCreateConnectionGroupDialog: () => void;
    createConnectionGroup: (connectionGroupSpec: ConnectionGroupSpec) => void;
    loadFromConnectionString: (connectionString: string) => void;
    openConnectionStringDialog: () => void;
    signIntoAzureForFirewallRule: () => void;
    messageButtonClicked: (buttonId: string) => void;
    /** Sets several profile fields at once, for example after a pick in Azure or Fabric browse. */
    setConnectionProperties: (values: Partial<IConnectionDialogProfile>) => void;
    /** Sets every advanced option back to its value for a new connection. */
    resetAdvancedOptions: () => void;
    /** Reloads the Microsoft account list of the form, for example after a browse sign-in. */
    refreshEntraAccounts: (selectAccountId?: string) => Promise<void>;

    getSqlAnalyticsEndpointUriFromFabric: (sqlEndpoint: SqlDbInfo) => Promise<string>;
    changePassword: (newPassword: string) => Promise<ChangePasswordResult | undefined>;
}

//#region Requests: initialization and form

/** Everything the dialog needs for its first render. */
export interface ConnectionDialogInitialData {
    formComponents: Partial<Record<keyof IConnectionDialogProfile, ConnectionDialogFormItemSpec>>;
    connectionComponents: ConnectionComponentsInfo;
    /** The profile to start from: defaults, the connection being edited, or a copied draft. */
    connection: IConnectionDialogProfile;
    isEditingConnection: boolean;
    editingConnectionDisplayName?: string;
    /** A message to show when the dialog opens, for example an Entra account that was not found. */
    formMessage?: DialogMessageSpec;
    /** The values of a new connection; "Reset to defaults" restores advanced options to these. */
    defaultConnection: IConnectionDialogProfile;
    /** Whether the sidebar shows the Import from Azure Data Studio button (a user setting). */
    showAzureDataStudioImport: boolean;
}

export namespace GetConnectionDialogInitialDataRequest {
    export const type = new RequestType<void, ConnectionDialogInitialData, void>(
        "connectionDialog/getInitialData",
    );
}

/** A connection loaded into the form, prepared by the extension. */
export interface LoadedConnection {
    connection: IConnectionDialogProfile;
    isEditingConnection: boolean;
    editingConnectionDisplayName?: string;
    formMessage?: DialogMessageSpec;
}

export interface LoadConnectionParams {
    connection: IConnectionDialogProfile;
    /** True to copy the connection into a new draft instead of editing it. */
    asNewDraft: boolean;
}

export namespace LoadConnectionRequest {
    export const type = new RequestType<LoadConnectionParams, LoadedConnection, void>(
        "connectionDialog/loadConnection",
    );
}

export interface EntraTenantsParams {
    accountId: string;
}

export namespace GetEntraAccountsRequest {
    export const type = new RequestType<void, FormItemOptions[], void>(
        "connectionDialog/getEntraAccounts",
    );
}

export namespace GetEntraTenantsRequest {
    export const type = new RequestType<EntraTenantsParams, FormItemOptions[], void>(
        "connectionDialog/getEntraTenants",
    );
}

export interface EntraSignInResult {
    /** Undefined when the user canceled sign-in. */
    accounts?: FormItemOptions[];
    newAccountId?: string;
}

export namespace SignIntoEntraAccountRequest {
    export const type = new RequestType<void, EntraSignInResult, void>(
        "connectionDialog/signIntoEntraAccount",
    );
}

/** The step that failed while the databases of a server were loading. */
export enum DatabaseListErrorReason {
    SignIn = "signIn",
    Certificate = "certificate",
    Connection = "connection",
    /** The connection worked, but the databases could not be listed. */
    List = "list",
}

export interface DatabaseListError {
    reason: DatabaseListErrorReason;
    /** The message of the server or driver. */
    message: string;
}

export interface DatabaseListResult {
    /** Database options, grouped into user and system databases. */
    options?: FormItemOptions[];
    error?: DatabaseListError;
}

export namespace GetDatabaseListRequest {
    export const type = new RequestType<IConnectionDialogProfile, DatabaseListResult, void>(
        "connectionDialog/getDatabaseList",
    );
}

//#endregion

//#region Requests: submit and sub-dialogs

export interface SubmitConnectionParams {
    /** The profile with hidden fields already cleared by the webview. */
    connection: IConnectionDialogProfile;
    action: ConnectionSubmitAction;
    inputMode: ConnectionInputMode;
}

export interface SubmitConnectionResult {
    /**
     * Loaded on success, Error on failure, NotStarted when the user canceled a step.
     * The dialog closes after a successful connect or save.
     */
    status: ApiStatus;
    formMessage?: DialogMessageSpec;
    dialog?: IDialogProps;
}

export namespace SubmitConnectionRequest {
    export const type = new RequestType<SubmitConnectionParams, SubmitConnectionResult, void>(
        "connectionDialog/submit",
    );
}

export interface AddFirewallRuleParams {
    firewallRuleSpec: FirewallRuleSpec;
    server: string;
}

export namespace AddFirewallRuleRequest {
    export const type = new RequestType<AddFirewallRuleParams, { errorMessage?: string }, void>(
        "connectionDialog/addFirewallRule",
    );
}

export namespace SignIntoAzureForFirewallRuleRequest {
    export const type = new RequestType<AddFirewallRuleState, AddFirewallRuleState, void>(
        "connectionDialog/signIntoAzureForFirewallRule",
    );
}

export interface ChangeConnectionPasswordParams {
    connection: IConnectionDialogProfile;
    newPassword: string;
}

export namespace ChangeConnectionPasswordRequest {
    export const type = new RequestType<ChangeConnectionPasswordParams, ChangePasswordResult, void>(
        "connectionDialog/changePassword",
    );
}

export namespace GetCreateConnectionGroupDialogRequest {
    export const type = new RequestType<void, CreateConnectionGroupDialogProps, void>(
        "connectionDialog/getCreateConnectionGroupDialog",
    );
}

export interface CreateConnectionGroupResult {
    groupId?: string;
    errorMessage?: string;
    groupOptions: FormItemOptions[];
}

export namespace CreateConnectionGroupRequest {
    export const type = new RequestType<ConnectionGroupSpec, CreateConnectionGroupResult, void>(
        "connectionDialog/createConnectionGroup",
    );
}

export namespace GetConnectionStringRequest {
    export const type = new RequestType<IConnectionDialogProfile, string, void>(
        "connectionDialog/getConnectionString",
    );
}

export interface ParseConnectionStringParams {
    connectionString: string;
    currentConnection: IConnectionDialogProfile;
}

export interface ParseConnectionStringResult {
    connection?: IConnectionDialogProfile;
    errorMessage?: string;
    formMessage?: DialogMessageSpec;
}

export namespace ParseConnectionStringRequest {
    export const type = new RequestType<
        ParseConnectionStringParams,
        ParseConnectionStringResult,
        void
    >("connectionDialog/parseConnectionString");
}

/** Handles a form message button that needs the extension: clear token cache, Kerberos help. */
export namespace MessageButtonClickedNotification {
    export const type = new NotificationType<{ buttonId: string }>(
        "connectionDialog/messageButtonClicked",
    );
}

//#endregion

//#region Requests: saved and recent connections

/** A saved or recent connection, with the name the sidebar shows for it. */
export interface ConnectionListItem {
    connection: IConnectionDialogProfile;
    displayName: string;
}

export interface ConnectionLists {
    savedConnections: ConnectionListItem[];
    recentConnections: ConnectionListItem[];
}

export namespace GetConnectionListsRequest {
    export const type = new RequestType<void, ConnectionLists, void>(
        "connectionDialog/getConnectionLists",
    );
}

/** Returns the new lists, or undefined when the user canceled the delete. */
export namespace DeleteSavedConnectionRequest {
    export const type = new RequestType<
        IConnectionDialogProfile,
        ConnectionLists | undefined,
        void
    >("connectionDialog/deleteSavedConnection");
}

export namespace RemoveRecentConnectionRequest {
    export const type = new RequestType<IConnectionDialogProfile, ConnectionLists, void>(
        "connectionDialog/removeRecentConnection",
    );
}

//#endregion

//#region Requests: Azure and Fabric browse

export namespace GetBrowseAccountsRequest {
    export const type = new RequestType<void, IAzureAccount[], void>(
        "connectionDialog/getBrowseAccounts",
    );
}

export interface BrowseSignInResult {
    accounts: IAzureAccount[];
    /**
     * Set when the new account also belongs in the Microsoft account field of the form (VS Code
     * accounts mode). The form reloads its accounts and selects this one.
     */
    formAccountId?: string;
    /** The account to select: the one just added, or the first one. */
    selectedAccountId?: string;
    /** The account that did not exist before sign-in, if any. */
    newAccountId?: string;
    errorMessage?: string;
}

export namespace SignIntoBrowseAccountRequest {
    export const type = new RequestType<void, BrowseSignInResult, void>(
        "connectionDialog/signIntoBrowseAccount",
    );
}

export interface BrowseTenantsResult {
    /** The account's tenants. Only the default tenant's sign-in state is known. */
    tenants: IAzureTenant[];
    /** The home tenant, else the first tenant. */
    defaultTenantId?: string;
    errorMessage?: string;
}

export namespace GetBrowseTenantsRequest {
    export const type = new RequestType<{ accountId: string }, BrowseTenantsResult, void>(
        "connectionDialog/getBrowseTenants",
    );
}

/** Checks whether the account has a session for each tenant. Returns tenant ID to signed in. */
export namespace GetBrowseTenantSignInStatusRequest {
    export const type = new RequestType<
        { accountId: string; tenantIds: string[] },
        Record<string, boolean>,
        void
    >("connectionDialog/getBrowseTenantSignInStatus");
}

export interface BrowseTenantSignInResult {
    signedIn: boolean;
    tenants: IAzureTenant[];
}

export namespace SignIntoBrowseTenantRequest {
    export const type = new RequestType<
        { accountId: string; tenantId: string },
        BrowseTenantSignInResult,
        void
    >("connectionDialog/signIntoBrowseTenant");
}

/** A subscription or workspace, without its contents. */
export interface BrowseCollection {
    id: string;
    displayName: string;
    tenantId: string;
}

export interface BrowseCollectionsParams {
    mode: BrowseMode;
    accountId: string;
    tenantId: string;
}

export interface BrowseCollectionsResult {
    collections: BrowseCollection[];
    favoriteIds: string[];
    /** Set when the load failed. */
    errorMessage?: string;
    /** Shown in place of the list when it is empty. */
    emptyMessage?: string;
}

export namespace GetBrowseCollectionsRequest {
    export const type = new RequestType<BrowseCollectionsParams, BrowseCollectionsResult, void>(
        "connectionDialog/getBrowseCollections",
    );
}

export interface BrowseCollectionContentsParams {
    mode: BrowseMode;
    collection: BrowseCollection;
}

export interface BrowseCollectionContentsResult {
    databases: SqlDbInfo[];
    /** Set when the load failed, fully or in part. */
    errorMessage?: string;
}

export namespace GetBrowseCollectionContentsRequest {
    export const type = new RequestType<
        BrowseCollectionContentsParams,
        BrowseCollectionContentsResult,
        void
    >("connectionDialog/getBrowseCollectionContents");
}

/** Returns the new list of favorite IDs for the mode. */
export namespace ToggleBrowseFavoriteRequest {
    export const type = new RequestType<{ mode: BrowseMode; collectionId: string }, string[], void>(
        "connectionDialog/toggleBrowseFavorite",
    );
}

//#endregion

export namespace OpenOptionInfoLinkNotification {
    export const type = new NotificationType<{ option: FormItemOptions }>(
        "connectionDialog/openOptionInfoLink",
    );
}

/** Saves whether the sidebar shows the Import from Azure Data Studio button. */
export namespace SetAzureDataStudioImportVisibleNotification {
    export const type = new NotificationType<{ visible: boolean }>(
        "connectionDialog/setAzureDataStudioImportVisible",
    );
}

export namespace OpenAzureDataStudioMigrationRequest {
    export const type = new RequestType<void, void, void>(
        "connectionDialog/openAzureDataStudioMigration",
    );
}

export namespace GetSqlAnalyticsEndpointUriFromFabricRequest {
    export const type = new RequestType<SqlDbInfo, string, void>(
        "getSqlAnalyticsEndpointUriFromFabric",
    );
}

export type ConnectionSubDialogDisplayType = "standalone" | "modal";
