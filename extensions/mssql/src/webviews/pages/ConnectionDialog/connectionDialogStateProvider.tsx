/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { createContext, useLayoutEffect, useMemo, useRef } from "react";
import {
    AddFirewallRuleDialogProps,
    AddFirewallRuleRequest,
    AZURE_SIGN_IN_ACTION_ID,
    AuthenticationType,
    ChangeConnectionPasswordRequest,
    ConnectionComponentsInfo,
    ConnectionDialogContextProps,
    ConnectionDialogMessageButtons,
    ConnectionDialogReducers,
    ConnectionDialogWebviewState,
    ConnectionInputMode,
    ConnectionStringDialogProps,
    ConnectionSubmitAction,
    CreateConnectionGroupRequest,
    GetConnectionDialogInitialDataRequest,
    GetConnectionStringRequest,
    GetCreateConnectionGroupDialogRequest,
    GetDatabaseListRequest,
    GetEntraAccountsRequest,
    GetEntraTenantsRequest,
    GetSqlAnalyticsEndpointUriFromFabricRequest,
    IConnectionDialogProfile,
    IDialogProps,
    LoadConnectionRequest,
    LoadedConnection,
    MessageButtonClickedNotification,
    OpenOptionInfoLinkNotification,
    ParseConnectionStringRequest,
    SignIntoAzureForFirewallRuleRequest,
    SetAzureDataStudioImportVisibleNotification,
    SignIntoEntraAccountRequest,
    SubmitConnectionRequest,
} from "../../../sharedInterfaces/connectionDialog";
import { FirewallRuleSpec } from "../../../sharedInterfaces/firewallRule";
import { useVscodeWebview } from "../../common/vscodeWebviewProvider";
import { getCoreRPCs } from "../../common/utils";
import { ConnectionGroupSpec } from "../../../sharedInterfaces/connectionGroup";
import { SqlDbInfo } from "../../../sharedInterfaces/fabric";
import { ChangePasswordResult } from "../../../sharedInterfaces/changePassword";
import { FormEvent, FormItemOptions } from "../../../sharedInterfaces/form";
import { DialogMessageSpec } from "../../../sharedInterfaces/dialogMessage";
import { ApiStatus } from "../../../sharedInterfaces/webview";
import { locConstants } from "../../common/locConstants";
import { createStore, Store } from "./store";
import {
    applyFieldRules,
    captureOriginalLabels,
    cleanConnection,
    DATABASE_FETCH_TRIGGER_PROPS,
    FormComponents,
    getDatabaseFetchKey,
    getInvalidFields,
    isReadyForDatabaseFetch,
    OriginalLabels,
    validateField,
} from "./connectionFormRules";
import { BrowseActions, BrowseStore, createBrowseActions, createBrowseStore } from "./browseState";
import { takePrefetchedInitialData } from "./prefetch";
import {
    ConnectButtonId,
    fieldSelector,
    FocusTargets,
    focusIdSelector,
    focusWhenReady,
} from "./focus";

/** The dialog's UI state. It lives only in the webview. */
export interface ConnectionDialogViewState {
    /** False until the initial data arrives. */
    isInitialized: boolean;
    formState: IConnectionDialogProfile;
    formComponents: FormComponents;
    connectionComponents: ConnectionComponentsInfo;
    selectedInputMode: ConnectionInputMode;
    isEditingConnection: boolean;
    editingConnectionDisplayName: string | undefined;
    connectionStatus: ApiStatus;
    connectionAction: ConnectionSubmitAction;
    testConnectionSucceeded: boolean;
    readyToConnect: boolean;
    formMessage: DialogMessageSpec | undefined;
    dialog: IDialogProps | undefined;
    /** Undefined until the initial data arrives, so the button does not flash for users who hid it. */
    showAzureDataStudioImport: boolean | undefined;
}

const initialViewState: ConnectionDialogViewState = {
    isInitialized: false,
    formState: {} as IConnectionDialogProfile,
    formComponents: {},
    connectionComponents: { mainOptions: [], groupedAdvancedOptions: [] },
    selectedInputMode: ConnectionInputMode.Parameters,
    isEditingConnection: false,
    editingConnectionDisplayName: undefined,
    connectionStatus: ApiStatus.NotStarted,
    connectionAction: ConnectionSubmitAction.Connect,
    testConnectionSucceeded: false,
    readyToConnect: false,
    formMessage: undefined,
    dialog: undefined,
    showAzureDataStudioImport: undefined,
};

export interface ConnectionDialogContextValue extends ConnectionDialogContextProps {
    store: Store<ConnectionDialogViewState>;
    browseStore: BrowseStore;
    browseActions: BrowseActions;
    /** Loads the initial data. The provider calls it once on mount. */
    initialize: () => Promise<void>;
    /** Reads the message to screen readers through a polite live region. */
    announce: (message: string) => void;
    /**
     * Moves focus to what the user has to do next: the first empty required field that
     * `include` allows, or the Connect button when none is left.
     */
    focusNextStep: (include?: (field: keyof IConnectionDialogProfile) => boolean) => void;
    /** Shows or hides the Import from Azure Data Studio button, and remembers the choice. */
    setAzureDataStudioImportVisible: (visible: boolean) => void;
}

const visuallyHidden: React.CSSProperties = {
    position: "absolute",
    width: "1px",
    height: "1px",
    margin: "-1px",
    padding: 0,
    overflow: "hidden",
    clip: "rect(0 0 0 0)",
    whiteSpace: "nowrap",
    border: 0,
};

const ConnectionDialogContext = createContext<ConnectionDialogContextValue | undefined>(undefined);

interface ConnectionDialogProviderProps {
    children: React.ReactNode;
}

/** The fields an input type fills in, kept per input type when the user switches. */
const MODE_FIELDS: readonly (keyof IConnectionDialogProfile)[] = [
    "server",
    "port",
    "database",
    "authenticationType",
    "user",
    "password",
    "accountId",
    "tenantId",
    "profileName",
    "resourceId",
];

function pickModeFields(profile: IConnectionDialogProfile): Partial<IConnectionDialogProfile> {
    const picked: Partial<IConnectionDialogProfile> = {};
    for (const field of MODE_FIELDS) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (picked as any)[field] = profile[field];
    }
    return picked;
}

const signInActionButton = {
    id: AZURE_SIGN_IN_ACTION_ID,
    get label() {
        return locConstants.connectionDialog.signIn;
    },
    // Action buttons run through formAction; the callback is not used in the webview.
    callback: () => undefined,
};

const ConnectionDialogStateProvider: React.FC<ConnectionDialogProviderProps> = ({ children }) => {
    const { extensionRpc } = useVscodeWebview<
        ConnectionDialogWebviewState,
        ConnectionDialogReducers
    >();
    // eslint-disable-next-line no-restricted-syntax -- React refs start as null
    const liveRegionRef = useRef<HTMLDivElement | null>(null);

    const value = useMemo<ConnectionDialogContextValue>(() => {
        const store = createStore<ConnectionDialogViewState>(initialViewState);
        const browseStore = createBrowseStore();

        let originalLabels: OriginalLabels = {};
        let defaultConnection = {} as IConnectionDialogProfile;
        let lastSubmitAction = ConnectionSubmitAction.Connect;
        /** Incremented by each Entra load, to drop results that a newer load replaced. */
        let entraLoadCounter = 0;
        /** The connection fields each input type had when the user left it. */
        const modeSnapshots = new Map<ConnectionInputMode, Partial<IConnectionDialogProfile>>();
        /** Fields the user has changed since the connection was loaded. */
        const editedFields = new Set<keyof IConnectionDialogProfile>();
        let databaseFetchCounter = 0;
        /** The database list key currently shown in the form. */
        let activeDatabaseFetchKey = "";
        const databaseListCache = new Map<string, FormItemOptions[]>();

        //#region Focus and announcements

        let announceTimer: ReturnType<typeof setTimeout> | undefined;

        function announce(message: string) {
            const region = liveRegionRef.current;
            if (!region) {
                return;
            }
            // Clear first, so that the same message is read again.
            region.textContent = "";
            clearTimeout(announceTimer);
            announceTimer = setTimeout(() => {
                region.textContent = message;
            }, 100);
        }

        function focusNextStep(
            include: (field: keyof IConnectionDialogProfile) => boolean = () => true,
        ) {
            const state = store.getState();
            const field = state.connectionComponents.mainOptions.find((option) => {
                const component = state.formComponents[option];
                const value = state.formState[option];
                return (
                    include(option) &&
                    component?.required &&
                    !component.hidden &&
                    (value === undefined || value === "")
                );
            });
            focusWhenReady(field ? fieldSelector(field) : `#${ConnectButtonId}`);
        }

        //#endregion

        //#region State helpers

        /** Applies an update and recomputes the derived fields (visibility, ready-to-connect). */
        function update(
            change:
                | Partial<ConnectionDialogViewState>
                | ((state: ConnectionDialogViewState) => Partial<ConnectionDialogViewState>),
        ) {
            store.setState((state) => {
                const partial = typeof change === "function" ? change(state) : change;
                const next = { ...state, ...partial };
                const formComponents = applyFieldRules(
                    next.formComponents,
                    next.formState,
                    originalLabels,
                );
                const readyToConnect =
                    getInvalidFields(next.formState, formComponents, activeFields(next)).length ===
                    0;
                return { ...partial, formComponents, readyToConnect };
            });
        }

        function activeFields(state: ConnectionDialogViewState) {
            return [...state.connectionComponents.mainOptions, "groupId" as const];
        }

        function updateComponent(
            propertyName: keyof IConnectionDialogProfile,
            change: Partial<NonNullable<FormComponents[keyof IConnectionDialogProfile]>>,
        ) {
            update((state) => {
                const component = state.formComponents[propertyName];
                if (!component) {
                    return {};
                }
                return {
                    formComponents: {
                        ...state.formComponents,
                        [propertyName]: { ...component, ...change },
                    },
                };
            });
        }

        function setProfile(values: Partial<IConnectionDialogProfile>) {
            update((state) => ({ formState: { ...state.formState, ...values } }));
        }

        function clearValidation(state: ConnectionDialogViewState): FormComponents {
            const next: FormComponents = {};
            for (const [key, component] of Object.entries(state.formComponents)) {
                next[key as keyof IConnectionDialogProfile] = component.validation
                    ? { ...component, validation: undefined }
                    : component;
            }
            return next;
        }

        //#endregion

        //#region Microsoft Entra accounts for the form

        /**
         * Loads the Microsoft account and tenant options when the form uses Entra MFA, and picks
         * a default account and tenant when none is set.
         */
        async function loadEntraOptions(trigger: keyof IConnectionDialogProfile) {
            const state = store.getState();
            if (
                state.formState.authenticationType !== AuthenticationType.AzureMFA ||
                !["authenticationType", "accountId"].includes(trigger)
            ) {
                return;
            }

            const loadId = ++entraLoadCounter;
            const accountComponent = state.formComponents.accountId;
            if (!accountComponent?.options?.length) {
                updateComponent("accountId", { loadStatus: { status: ApiStatus.Loading } });
            }

            try {
                const accounts = await extensionRpc.sendRequest(GetEntraAccountsRequest.type);
                if (loadId !== entraLoadCounter) {
                    return;
                }

                updateComponent("accountId", {
                    options: accounts,
                    actionButtons: [signInActionButton],
                    loadStatus: { status: ApiStatus.Loaded },
                });

                let accountId = store.getState().formState.accountId;
                if (!accountId && trigger === "authenticationType" && accounts[0]) {
                    accountId = accounts[0].value;
                    setProfile({ accountId });
                }

                if (!accountId) {
                    updateComponent("tenantId", { options: [] });
                    return;
                }

                const tenants = await extensionRpc.sendRequest(GetEntraTenantsRequest.type, {
                    accountId,
                });
                if (loadId !== entraLoadCounter) {
                    return;
                }

                updateComponent("tenantId", { options: tenants });
                const tenantId = store.getState().formState.tenantId;
                if (tenants.length > 0 && !tenants.some((t) => t.value === tenantId)) {
                    // if expected tenantId is not in the list of tenants, set it to the first tenant
                    setProfile({ tenantId: tenants[0].value });
                }
            } catch (error) {
                extensionRpc.log.error(`Error loading Microsoft accounts: ${String(error)}`);
                updateComponent("accountId", { loadStatus: { status: ApiStatus.Loaded } });
            }
        }

        async function refreshEntraAccounts(selectAccountId?: string) {
            const accounts = await extensionRpc.sendRequest(GetEntraAccountsRequest.type);
            updateComponent("accountId", { options: accounts });
            if (selectAccountId) {
                setProfile({ accountId: selectAccountId });
            }
            await loadEntraOptions("accountId");
        }

        async function signIntoEntraAccount() {
            updateComponent("accountId", { loadStatus: { status: ApiStatus.Loading } });
            const result = await extensionRpc.sendRequest(SignIntoEntraAccountRequest.type);

            if (!result.accounts) {
                updateComponent("accountId", { loadStatus: { status: ApiStatus.Loaded } });
                return;
            }

            updateComponent("accountId", { options: result.accounts });
            const currentAccountId = store.getState().formState.accountId;
            setProfile({
                accountId: result.newAccountId ?? currentAccountId ?? result.accounts[0]?.value,
            });
            await loadEntraOptions("accountId");
        }

        //#endregion

        //#region Database list

        function triggerDatabaseFetchIfReady() {
            const profile = store.getState().formState;

            if (!isReadyForDatabaseFetch(profile)) {
                if (activeDatabaseFetchKey !== "") {
                    activeDatabaseFetchKey = "";
                    updateComponent("database", { options: [], loadStatus: undefined });
                }
                return;
            }

            const fetchKey = getDatabaseFetchKey(profile);
            if (fetchKey !== activeDatabaseFetchKey) {
                void loadDatabaseList(profile, fetchKey);
            }
        }

        async function loadDatabaseList(profile: IConnectionDialogProfile, fetchKey: string) {
            const fetchId = ++databaseFetchCounter;
            activeDatabaseFetchKey = fetchKey;

            const cached = databaseListCache.get(fetchKey);
            if (cached) {
                updateComponent("database", { options: cached, loadStatus: undefined });
                return;
            }

            updateComponent("database", {
                options: [],
                loadStatus: { status: ApiStatus.Loading },
            });

            const state = store.getState();
            const result = await extensionRpc.sendRequest(
                GetDatabaseListRequest.type,
                cleanConnection(profile, state.formComponents),
            );

            // A newer fetch replaced this one.
            if (fetchId !== databaseFetchCounter) {
                return;
            }

            if (result.options) {
                databaseListCache.set(fetchKey, result.options);
                updateComponent("database", { options: result.options, loadStatus: undefined });
            } else {
                activeDatabaseFetchKey = "";
                updateComponent("database", {
                    loadStatus: { status: ApiStatus.Error, message: result.errorMessage },
                });
            }
        }

        //#endregion

        //#region Loading connections

        function applyLoadedConnection(loaded: LoadedConnection) {
            editedFields.clear();
            modeSnapshots.clear();
            update((state) => ({
                formState: loaded.connection,
                isEditingConnection: loaded.isEditingConnection,
                editingConnectionDisplayName: loaded.editingConnectionDisplayName,
                selectedInputMode: ConnectionInputMode.Parameters,
                formMessage: loaded.formMessage,
                testConnectionSucceeded: false,
                connectionStatus: ApiStatus.NotStarted,
                formComponents: clearValidation(state),
            }));

            void loadEntraOptions("authenticationType");
            triggerDatabaseFetchIfReady();
        }

        async function loadConnection(connection: IConnectionDialogProfile, asNewDraft: boolean) {
            const loaded = await extensionRpc.sendRequest(LoadConnectionRequest.type, {
                connection,
                asNewDraft,
            });
            applyLoadedConnection(loaded);
            focusNextStep();
        }

        async function initialize() {
            const data = await (takePrefetchedInitialData() ??
                extensionRpc.sendRequest(GetConnectionDialogInitialDataRequest.type));

            originalLabels = captureOriginalLabels(data.formComponents);
            defaultConnection = data.defaultConnection;
            const formComponents = { ...data.formComponents };
            if (formComponents.accountId) {
                formComponents.accountId = {
                    ...formComponents.accountId,
                    actionButtons: [signInActionButton],
                };
            }

            update({
                isInitialized: true,
                formComponents,
                connectionComponents: data.connectionComponents,
                showAzureDataStudioImport: data.showAzureDataStudioImport,
            });
            applyLoadedConnection(data);
            focusNextStep();
        }

        //#endregion

        //#region Submit

        async function submit(action: ConnectionSubmitAction) {
            lastSubmitAction = action;
            const state = store.getState();
            const connection = cleanConnection(state.formState, state.formComponents);
            const invalidFields = getInvalidFields(
                connection,
                state.formComponents,
                activeFields(state),
            );

            if (invalidFields.length > 0) {
                update((s) => {
                    const formComponents = { ...s.formComponents };
                    for (const field of invalidFields) {
                        formComponents[field] = {
                            ...formComponents[field]!,
                            validation: validateField(field, connection),
                        };
                    }
                    return { formComponents, connectionStatus: ApiStatus.Error };
                });
                const firstInvalid =
                    state.connectionComponents.mainOptions.find((option) =>
                        invalidFields.includes(option),
                    ) ?? invalidFields[0];
                focusWhenReady(fieldSelector(firstInvalid));
                return;
            }

            update((s) => ({
                connectionAction: action,
                connectionStatus: ApiStatus.Loading,
                formMessage: undefined,
                formComponents: clearValidation(s),
            }));
            announce(
                action === ConnectionSubmitAction.TestConnection
                    ? locConstants.connectionDialog.testing
                    : locConstants.connectionDialog.connecting,
            );

            try {
                const result = await extensionRpc.sendRequest(SubmitConnectionRequest.type, {
                    connection,
                    action,
                    inputMode: state.selectedInputMode,
                });

                update({
                    connectionStatus: result.status,
                    formMessage: result.formMessage,
                    dialog: result.dialog,
                    testConnectionSucceeded:
                        action === ConnectionSubmitAction.TestConnection &&
                        result.status === ApiStatus.Loaded,
                });
                if (
                    action === ConnectionSubmitAction.TestConnection &&
                    result.status === ApiStatus.Loaded
                ) {
                    announce(locConstants.connectionDialog.testConnectionSucceeded);
                }
                if (result.formMessage && !result.dialog) {
                    focusWhenReady(focusIdSelector(FocusTargets.formMessage));
                }
            } catch (error) {
                update({
                    connectionStatus: ApiStatus.Error,
                    formMessage: { message: String(error) },
                });
                focusWhenReady(focusIdSelector(FocusTargets.formMessage));
            }
        }

        //#endregion

        //#region Form events

        function setField(
            propertyName: keyof IConnectionDialogProfile,
            value: IConnectionDialogProfile[keyof IConnectionDialogProfile],
            updateValidation: boolean,
        ) {
            update((state) => {
                const formState = { ...state.formState, [propertyName]: value };
                const component = state.formComponents[propertyName];
                if (!updateValidation && state.formState[propertyName] !== value) {
                    editedFields.add(propertyName);
                }

                // Show an error on blur only once the user has changed the field or it has a
                // value; tabbing through an empty required field is not a mistake yet. While an
                // error shows, check again on every change so it clears as soon as it is fixed.
                const showsError = component?.validation?.isValid === false;
                const hasValue = value !== undefined && value !== "";
                const shouldValidate =
                    showsError ||
                    (updateValidation && (editedFields.has(propertyName) || hasValue));
                const formComponents =
                    shouldValidate && component
                        ? {
                              ...state.formComponents,
                              [propertyName]: {
                                  ...component,
                                  validation: validateField(propertyName, formState),
                              },
                          }
                        : state.formComponents;

                return {
                    formState,
                    formComponents,
                    testConnectionSucceeded:
                        propertyName === "profileName" || propertyName === "groupId"
                            ? state.testConnectionSucceeded
                            : false,
                };
            });

            void loadEntraOptions(propertyName);

            if (updateValidation && DATABASE_FETCH_TRIGGER_PROPS.includes(propertyName)) {
                triggerDatabaseFetchIfReady();
            }
        }

        function formAction(event: FormEvent<IConnectionDialogProfile>) {
            if (event.isAction) {
                if (event.value === AZURE_SIGN_IN_ACTION_ID) {
                    void signIntoEntraAccount();
                }
                return;
            }

            setField(event.propertyName, event.value, !!event.updateValidation);
        }

        //#endregion

        const commands: ConnectionDialogContextValue = {
            ...getCoreRPCs(extensionRpc),
            store,
            browseStore,
            browseActions: createBrowseActions(browseStore, extensionRpc, {
                showMessage: (message) => update({ formMessage: { message } }),
                refreshEntraAccounts,
            }),
            initialize,
            announce,
            focusNextStep,
            setAzureDataStudioImportVisible: (visible) => {
                store.setState({ showAzureDataStudioImport: visible });
                void extensionRpc.sendNotification(
                    SetAzureDataStudioImportVisibleNotification.type,
                    { visible },
                );
            },
            formAction,
            loadConnectionForEdit: (connection) => void loadConnection(connection, false),
            loadConnectionAsNewDraft: (connection) => void loadConnection(connection, true),
            setConnectionInputType: (inputMode) => {
                const previousMode = store.getState().selectedInputMode;
                if (previousMode === inputMode) {
                    return;
                }
                update((state) => {
                    // Each input type keeps what the user picked or typed there.
                    modeSnapshots.set(previousMode, pickModeFields(state.formState));
                    const snapshot = modeSnapshots.get(inputMode);
                    let formState = state.formState;
                    if (snapshot) {
                        formState = { ...formState, ...snapshot };
                    } else if (inputMode !== ConnectionInputMode.Parameters) {
                        // Don't port connection information into a browse mode the first time
                        formState = {
                            ...formState,
                            server: "",
                            database: "",
                            user: "",
                            resourceId: undefined,
                        };
                    }
                    return { selectedInputMode: inputMode, formMessage: undefined, formState };
                });
                void loadEntraOptions("authenticationType");
                if (inputMode !== ConnectionInputMode.Parameters) {
                    // The explorer search renders once the accounts and collections load.
                    focusWhenReady(focusIdSelector(FocusTargets.browseSearch), 15000);
                }
            },
            connect: () => void submit(ConnectionSubmitAction.Connect),
            testConnection: () => void submit(ConnectionSubmitAction.TestConnection),
            saveWithoutConnecting: () => void submit(ConnectionSubmitAction.SaveWithoutConnecting),
            retryLastSubmitAction: () => void submit(lastSubmitAction),
            closeDialog: () => update({ dialog: undefined }),
            closeMessage: () => update({ formMessage: undefined }),
            addFirewallRule: async (firewallRuleSpec: FirewallRuleSpec) => {
                const dialog = store.getState().dialog as AddFirewallRuleDialogProps;
                update({
                    dialog: {
                        ...dialog,
                        props: { ...dialog.props, addFirewallRuleStatus: ApiStatus.Loading },
                    } as AddFirewallRuleDialogProps,
                });

                const result = await extensionRpc.sendRequest(AddFirewallRuleRequest.type, {
                    firewallRuleSpec,
                    server: store.getState().formState.server,
                });

                if (result.errorMessage) {
                    update({ dialog: undefined, formMessage: { message: result.errorMessage } });
                    return;
                }

                update({ dialog: undefined });
                await submit(lastSubmitAction);
            },
            openCreateConnectionGroupDialog: async () => {
                const dialog = await extensionRpc.sendRequest(
                    GetCreateConnectionGroupDialogRequest.type,
                );
                update({ dialog });
            },
            createConnectionGroup: async (connectionGroupSpec: ConnectionGroupSpec) => {
                const result = await extensionRpc.sendRequest(
                    CreateConnectionGroupRequest.type,
                    connectionGroupSpec,
                );
                updateComponent("groupId", { options: result.groupOptions });
                update((state) => ({
                    dialog: undefined,
                    formMessage: result.errorMessage ? { message: result.errorMessage } : undefined,
                    formState: result.groupId
                        ? { ...state.formState, groupId: result.groupId }
                        : state.formState,
                }));
            },
            loadFromConnectionString: async (connectionString: string) => {
                const result = await extensionRpc.sendRequest(ParseConnectionStringRequest.type, {
                    connectionString,
                    currentConnection: store.getState().formState,
                });

                if (result.errorMessage) {
                    update((state) =>
                        state.dialog?.type === "loadFromConnectionString"
                            ? {
                                  dialog: {
                                      ...state.dialog,
                                      connectionStringError: result.errorMessage,
                                  } as ConnectionStringDialogProps,
                              }
                            : { formMessage: { message: result.errorMessage! } },
                    );
                    return;
                }

                update((state) => ({
                    formState: result.connection!,
                    dialog: undefined,
                    formMessage: result.formMessage,
                    testConnectionSucceeded: false,
                    formComponents: clearValidation(state),
                }));
                void loadEntraOptions("accountId");
            },
            openConnectionStringDialog: async () => {
                update({
                    selectedInputMode: ConnectionInputMode.Parameters,
                    formMessage: undefined,
                });
                const state = store.getState();
                const connectionString = await extensionRpc.sendRequest(
                    GetConnectionStringRequest.type,
                    cleanConnection(state.formState, state.formComponents),
                );
                update({
                    dialog: {
                        type: "loadFromConnectionString",
                        connectionString,
                    } as ConnectionStringDialogProps,
                });
            },
            signIntoAzureForFirewallRule: async () => {
                const dialog = store.getState().dialog;
                if (dialog?.type !== "addFirewallRule") {
                    return;
                }
                const props = await extensionRpc.sendRequest(
                    SignIntoAzureForFirewallRuleRequest.type,
                    (dialog as AddFirewallRuleDialogProps).props,
                );
                update({ dialog: { ...dialog, props } as AddFirewallRuleDialogProps });
            },
            messageButtonClicked: (buttonId: string) => {
                update({ formMessage: undefined });
                if (buttonId === ConnectionDialogMessageButtons.signInToAzure) {
                    void signIntoEntraAccount();
                } else {
                    void extensionRpc.sendNotification(MessageButtonClickedNotification.type, {
                        buttonId,
                    });
                }
            },
            setConnectionProperties: (values: Partial<IConnectionDialogProfile>) => {
                update((state) => ({
                    formState: { ...state.formState, ...values },
                    testConnectionSucceeded: false,
                }));
                if ("authenticationType" in values) {
                    void loadEntraOptions("authenticationType");
                } else if ("accountId" in values) {
                    void loadEntraOptions("accountId");
                }
            },
            refreshEntraAccounts,
            resetAdvancedOptions: () => {
                update((state) => {
                    const formState = { ...state.formState };
                    const formComponents = { ...state.formComponents };
                    for (const group of state.connectionComponents.groupedAdvancedOptions) {
                        for (const option of group.options) {
                            // eslint-disable-next-line @typescript-eslint/no-explicit-any
                            (formState as any)[option] = defaultConnection[option];
                            const component = formComponents[option];
                            if (component?.validation) {
                                formComponents[option] = { ...component, validation: undefined };
                            }
                        }
                    }
                    return { formState, formComponents, testConnectionSucceeded: false };
                });
            },
            openInfoLink: (option: FormItemOptions) => {
                void extensionRpc.sendNotification(OpenOptionInfoLinkNotification.type, {
                    option,
                });
            },
            getSqlAnalyticsEndpointUriFromFabric: async (sqlDb: SqlDbInfo) => {
                return await extensionRpc.sendRequest(
                    GetSqlAnalyticsEndpointUriFromFabricRequest.type,
                    sqlDb,
                );
            },
            changePassword: async (
                newPassword: string,
            ): Promise<ChangePasswordResult | undefined> => {
                const result = await extensionRpc.sendRequest(
                    ChangeConnectionPasswordRequest.type,
                    { connection: store.getState().formState, newPassword },
                );
                if (!result.result) {
                    return result;
                }

                update((state) => ({
                    dialog: undefined,
                    formState: { ...state.formState, password: newPassword },
                }));
                await submit(lastSubmitAction);
                return undefined;
            },
        };

        return commands;
    }, [extensionRpc]);

    // A layout effect: when the prefetched data has already arrived, the form replaces the
    // skeleton before the first paint.
    useLayoutEffect(() => {
        value.initialize().catch((error: unknown) => {
            value.log.error(`Failed to load the connection dialog: ${String(error)}`);
        });
    }, [value]);

    return (
        <ConnectionDialogContext.Provider value={value}>
            {children}
            <div ref={liveRegionRef} role="status" aria-live="polite" style={visuallyHidden} />
        </ConnectionDialogContext.Provider>
    );
};

export { ConnectionDialogContext, ConnectionDialogStateProvider };
