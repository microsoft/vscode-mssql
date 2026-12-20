/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import {
    AZURE_SUBSCRIPTION_AUTOLOAD_LIMIT,
    BrowseMode,
    ConnectionInputMode,
    FABRIC_WORKSPACE_AUTOLOAD_LIMIT,
    GetBrowseAccountsRequest,
    GetBrowseCollectionContentsRequest,
    GetBrowseCollectionsRequest,
    GetBrowseTenantsRequest,
    GetBrowseTenantSignInStatusRequest,
    IAzureAccount,
    IAzureTenant,
    SignIntoBrowseAccountRequest,
    SignIntoBrowseTenantRequest,
    ToggleBrowseFavoriteRequest,
} from "../../../sharedInterfaces/connectionDialog";
import { SqlCollectionInfo } from "../../../sharedInterfaces/fabric";
import { ApiStatus, Status } from "../../../sharedInterfaces/webview";
import type { WebviewRpc } from "../../common/rpc";
import type { RequestType } from "vscode-jsonrpc";
import { createStore, Store } from "./store";

/** The subscriptions or workspaces of one browse mode. */
export interface BrowseModeState {
    collectionsStatus: Status;
    collections: SqlCollectionInfo[];
    favoriteIds: string[];
    /** The `accountId|tenantId` the collections were loaded for. */
    loadedForKey: string | undefined;
    /** What the user had picked and typed, kept when they switch to another input type. */
    view: BrowseModeView;
}

/** "all", or a SqlArtifactTypes value. */
export const ALL_TYPES = "all";

/** The grid column the contents are sorted by: the name, or the type (Fabric) or resource group (Azure). */
export type BrowseSortColumn = "name" | "detail";

export interface BrowseModeView {
    selectedCollectionId?: string;
    /** The database or server row the user picked. */
    selectedItemId?: string;
    collectionQuery: string;
    contentsQuery: string;
    typeFilter: string;
    expandedServerIds: string[];
    sortColumn: BrowseSortColumn;
    sortDescending: boolean;
}

const emptyView = (): BrowseModeView => ({
    collectionQuery: "",
    contentsQuery: "",
    typeFilter: ALL_TYPES,
    expandedServerIds: [],
    sortColumn: "name",
    sortDescending: false,
});

/** Browse state shared by Azure and Fabric browse. It lives only in the webview. */
export interface BrowseViewState {
    accountsStatus: ApiStatus;
    accounts: IAzureAccount[];
    selectedAccountId: string | undefined;
    tenantsStatus: ApiStatus;
    /** Why the tenants did not load, when tenantsStatus is Error. */
    tenantsError?: string;
    tenants: IAzureTenant[];
    selectedTenantId: string | undefined;
    /** The selected tenant when it needs a sign-in before it can be browsed. */
    notSignedInTenant: { id: string; name: string } | undefined;
    modes: Record<BrowseMode, BrowseModeState>;
}

export type BrowseStore = Store<BrowseViewState>;

/** How many collections load their contents at once when the list opens. */
const CONTENTS_AUTOLOAD_CONCURRENCY = 3;

const emptyModeState = (view: BrowseModeView = emptyView()): BrowseModeState => ({
    collectionsStatus: { status: ApiStatus.NotStarted },
    collections: [],
    favoriteIds: [],
    loadedForKey: undefined,
    view,
});

export function createBrowseStore(): BrowseStore {
    return createStore<BrowseViewState>({
        accountsStatus: ApiStatus.NotStarted,
        accounts: [],
        selectedAccountId: undefined,
        tenantsStatus: ApiStatus.NotStarted,
        tenants: [],
        selectedTenantId: undefined,
        notSignedInTenant: undefined,
        modes: {
            [ConnectionInputMode.AzureBrowse]: emptyModeState(),
            [ConnectionInputMode.FabricBrowse]: emptyModeState(),
        },
    });
}

/** The error's own message, without the RPC layer's "Request X failed with message:" prefix. */
export function getRequestErrorMessage(error: unknown): string {
    const message = error instanceof Error ? error.message : String(error);
    return message.replace(/^Request \S+ failed with message: /, "");
}

/** What the browse actions need from the rest of the dialog. */
export interface BrowseDialogHooks {
    showMessage: (message: string) => void;
    /** Reloads the Microsoft accounts of the form and selects the given account. */
    refreshEntraAccounts: (selectAccountId?: string) => Promise<void>;
}

export interface BrowseActions {
    /** Loads accounts, tenants, and collections as needed. Called when a browse page opens. */
    ensureLoaded: (mode: BrowseMode) => Promise<void>;
    signIn: (mode: BrowseMode) => Promise<void>;
    selectAccount: (mode: BrowseMode, accountId: string) => Promise<void>;
    selectTenant: (mode: BrowseMode, tenantId: string) => Promise<void>;
    signIntoSelectedTenant: (mode: BrowseMode) => Promise<void>;
    /** Loads the contents of a collection if they are not loaded or failed. */
    selectCollection: (mode: BrowseMode, collectionId: string) => void;
    toggleFavorite: (mode: BrowseMode, collectionId: string) => Promise<void>;
    /** Loads again whatever failed: the tenants, or the collections. */
    retry: (mode: BrowseMode) => Promise<void>;
    /** Updates what the user picked or typed in a mode. */
    setView: (mode: BrowseMode, change: Partial<BrowseModeView>) => void;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyWebviewRpc = WebviewRpc<any>;

export function createBrowseActions(
    store: BrowseStore,
    rpc: AnyWebviewRpc,
    hooks: BrowseDialogHooks,
): BrowseActions {
    /**
     * Sends a request and turns a failure into a result, so a failed load ends its loading
     * state instead of leaving a skeleton up forever.
     */
    async function request<P, R>(
        type: RequestType<P, R, void>,
        params: P,
        onError: (message: string) => R,
    ): Promise<R> {
        try {
            return await rpc.sendRequest(type, params);
        } catch (error) {
            return onError(getRequestErrorMessage(error));
        }
    }

    const selectionKey = (state: BrowseViewState) =>
        `${state.selectedAccountId ?? ""}|${state.selectedTenantId ?? ""}`;

    function setMode(
        mode: BrowseMode,
        change: (state: BrowseModeState) => Partial<BrowseModeState>,
    ) {
        store.setState((state) => ({
            modes: {
                ...state.modes,
                [mode]: { ...state.modes[mode], ...change(state.modes[mode]) },
            },
        }));
    }

    function setCollection(
        mode: BrowseMode,
        collectionId: string,
        change: Partial<SqlCollectionInfo>,
    ) {
        setMode(mode, (modeState) => ({
            collections: modeState.collections.map((c) =>
                c.id === collectionId ? { ...c, ...change } : c,
            ),
        }));
    }

    /** Drops the loaded collections and the picks in them; keeps the searches and filters. */
    function clearCollections() {
        store.setState((state) => {
            const keepFilters = (view: BrowseModeView): BrowseModeView => ({
                ...emptyView(),
                collectionQuery: view.collectionQuery,
                contentsQuery: view.contentsQuery,
                typeFilter: view.typeFilter,
            });
            return {
                modes: {
                    [ConnectionInputMode.AzureBrowse]: emptyModeState(
                        keepFilters(state.modes[ConnectionInputMode.AzureBrowse].view),
                    ),
                    [ConnectionInputMode.FabricBrowse]: emptyModeState(
                        keepFilters(state.modes[ConnectionInputMode.FabricBrowse].view),
                    ),
                },
            };
        });
    }

    async function loadAccounts() {
        store.setState({ accountsStatus: ApiStatus.Loading });
        const accounts = await request(GetBrowseAccountsRequest.type, undefined, (message) => {
            hooks.showMessage(message);
            return [];
        });
        const selected = store.getState().selectedAccountId;
        store.setState({
            accounts,
            accountsStatus: ApiStatus.Loaded,
            selectedAccountId: accounts.some((a) => a.id === selected) ? selected : accounts[0]?.id,
        });
    }

    async function loadTenants() {
        const accountId = store.getState().selectedAccountId;
        if (!accountId) {
            return;
        }

        store.setState({
            tenantsStatus: ApiStatus.Loading,
            tenantsError: undefined,
            tenants: [],
            selectedTenantId: undefined,
            notSignedInTenant: undefined,
        });

        const result = await request(GetBrowseTenantsRequest.type, { accountId }, (message) => ({
            tenants: [],
            errorMessage: message,
        }));
        if (store.getState().selectedAccountId !== accountId) {
            return;
        }

        if (result.errorMessage) {
            // Shown in the explorer with a way to try again.
            store.setState({ tenantsStatus: ApiStatus.Error, tenantsError: result.errorMessage });
            return;
        }

        const defaultTenant = result.tenants.find((t) => t.id === result.defaultTenantId);
        store.setState({
            tenants: result.tenants,
            selectedTenantId: result.defaultTenantId,
            tenantsStatus: ApiStatus.Loaded,
            tenantsError: undefined,
            notSignedInTenant:
                defaultTenant?.isSignedIn === false
                    ? { id: defaultTenant.id, name: defaultTenant.name }
                    : undefined,
        });
    }

    /** Checks the sign-in state of the given tenants and stores it. */
    async function checkTenantSignIn(tenantIds: string[]) {
        const accountId = store.getState().selectedAccountId;
        if (!accountId || tenantIds.length === 0) {
            return;
        }

        const statuses = await request(
            GetBrowseTenantSignInStatusRequest.type,
            { accountId, tenantIds },
            () => ({}) as Record<string, boolean>,
        );
        if (store.getState().selectedAccountId !== accountId) {
            return;
        }

        store.setState((state) => ({
            tenants: state.tenants.map((t) =>
                t.id in statuses ? { ...t, isSignedIn: statuses[t.id] } : t,
            ),
        }));
    }

    /** Fills in the sign-in state of the other tenants, after the selected one has loaded. */
    function checkRemainingTenantsInBackground() {
        const unknown = store
            .getState()
            .tenants.filter((t) => t.isSignedIn === undefined)
            .map((t) => t.id);
        void checkTenantSignIn(unknown).catch(() => undefined);
    }

    async function loadContents(mode: BrowseMode, collection: SqlCollectionInfo) {
        setCollection(mode, collection.id, { loadStatus: { status: ApiStatus.Loading } });

        const result = await request(
            GetBrowseCollectionContentsRequest.type,
            {
                mode,
                collection: {
                    id: collection.id,
                    displayName: collection.displayName,
                    tenantId: collection.tenantId,
                },
            },
            (message) => ({ databases: [], errorMessage: message }),
        );

        setCollection(mode, collection.id, {
            databases: result.databases,
            loadStatus: result.errorMessage
                ? { status: ApiStatus.Error, message: result.errorMessage }
                : { status: ApiStatus.Loaded },
        });
    }

    async function loadCollections(mode: BrowseMode, force = false) {
        const state = store.getState();
        const { selectedAccountId: accountId, selectedTenantId: tenantId } = state;
        if (!accountId || !tenantId || state.notSignedInTenant) {
            return;
        }

        const key = selectionKey(state);
        const modeState = state.modes[mode];
        if (
            !force &&
            modeState.loadedForKey === key &&
            modeState.collectionsStatus.status !== ApiStatus.Error
        ) {
            return;
        }

        setMode(mode, () => ({
            collections: [],
            collectionsStatus: { status: ApiStatus.Loading },
            loadedForKey: key,
        }));

        const result = await request(
            GetBrowseCollectionsRequest.type,
            { mode, accountId, tenantId },
            (message) => ({ collections: [], favoriteIds: [], errorMessage: message }),
        );

        // The user picked another account or tenant while this was loading.
        if (selectionKey(store.getState()) !== key) {
            return;
        }

        const collections: SqlCollectionInfo[] = result.collections.map((c) => ({
            ...c,
            databases: [],
            loadStatus: { status: ApiStatus.NotStarted },
        }));

        setMode(mode, () => ({
            collections,
            favoriteIds: result.favoriteIds,
            collectionsStatus: result.errorMessage
                ? { status: ApiStatus.Error, message: result.errorMessage }
                : { status: ApiStatus.Loaded, message: result.emptyMessage },
        }));

        if (result.errorMessage) {
            return;
        }

        // Load favorites first, then everything else when the list is small enough.
        const limit =
            mode === ConnectionInputMode.AzureBrowse
                ? AZURE_SUBSCRIPTION_AUTOLOAD_LIMIT
                : FABRIC_WORKSPACE_AUTOLOAD_LIMIT;
        const favorites = collections.filter((c) => result.favoriteIds.includes(c.id));
        const rest = collections.filter((c) => !result.favoriteIds.includes(c.id));

        const queue = [...favorites, ...(collections.length <= limit ? rest : [])];

        // A few at a time, so the collection the user is looking at is not starved.
        const worker = async () => {
            for (let next = queue.shift(); next; next = queue.shift()) {
                const current = store
                    .getState()
                    .modes[mode].collections.find((c) => c.id === next!.id);
                // Skip what the user already opened, or what a newer load replaced.
                if (
                    selectionKey(store.getState()) !== key ||
                    current?.loadStatus.status !== ApiStatus.NotStarted
                ) {
                    continue;
                }
                await loadContents(mode, current);
            }
        };
        await Promise.all(Array.from({ length: CONTENTS_AUTOLOAD_CONCURRENCY }, worker));
    }

    async function ensureLoaded(mode: BrowseMode) {
        const state = store.getState();
        if (state.accountsStatus === ApiStatus.NotStarted) {
            await loadAccounts();
        }
        if (!store.getState().selectedAccountId) {
            return;
        }
        if (store.getState().tenantsStatus === ApiStatus.NotStarted) {
            await loadTenants();
        }
        await loadCollections(mode);
        checkRemainingTenantsInBackground();
    }

    return {
        ensureLoaded,
        signIn: async (mode) => {
            const previousAccountId = store.getState().selectedAccountId;
            if (store.getState().accountsStatus === ApiStatus.NotStarted) {
                store.setState({ accountsStatus: ApiStatus.Loading });
            }

            const result = await request(
                SignIntoBrowseAccountRequest.type,
                undefined,
                (message) => ({
                    accounts: [],
                    errorMessage: message,
                }),
            );
            if (result.errorMessage) {
                // Settle on Loaded so the page shows its accounts, or the sign-in prompt.
                store.setState({ accountsStatus: ApiStatus.Loaded });
                hooks.showMessage(result.errorMessage);
                return;
            }

            store.setState({
                accounts: result.accounts,
                accountsStatus: ApiStatus.Loaded,
                selectedAccountId: result.selectedAccountId,
            });

            // A new sign-in can bring in new collections, so reload them.
            clearCollections();
            if (result.selectedAccountId !== previousAccountId || result.newAccountId) {
                await loadTenants();
            }
            await loadCollections(mode, true);

            if (result.formAccountId) {
                await hooks.refreshEntraAccounts(result.formAccountId);
            }
        },
        selectAccount: async (mode, accountId) => {
            const state = store.getState();
            if (state.selectedAccountId === accountId && state.tenants.length > 0) {
                return;
            }

            store.setState({ selectedAccountId: accountId });
            clearCollections();
            await loadTenants();
            await loadCollections(mode);
            checkRemainingTenantsInBackground();
        },
        selectTenant: async (mode, tenantId) => {
            const state = store.getState();
            if (state.selectedTenantId === tenantId) {
                return;
            }

            clearCollections();
            store.setState({ selectedTenantId: tenantId, notSignedInTenant: undefined });

            if (state.tenants.find((t) => t.id === tenantId)?.isSignedIn === undefined) {
                await checkTenantSignIn([tenantId]);
                if (store.getState().selectedTenantId !== tenantId) {
                    return;
                }
            }

            const tenant = store.getState().tenants.find((t) => t.id === tenantId);
            if (tenant && tenant.isSignedIn === false) {
                store.setState({
                    selectedTenantId: tenantId,
                    notSignedInTenant: { id: tenant.id, name: tenant.name },
                });
                await signIntoTenant(mode, tenantId);
                return;
            }

            store.setState({ selectedTenantId: tenantId, notSignedInTenant: undefined });
            await loadCollections(mode);
        },
        signIntoSelectedTenant: async (mode) => {
            const tenant = store.getState().notSignedInTenant;
            if (tenant) {
                await signIntoTenant(mode, tenant.id);
            }
        },
        selectCollection: (mode, collectionId) => {
            setMode(mode, (modeState) => ({
                view: { ...modeState.view, selectedCollectionId: collectionId },
            }));
            const collection = store
                .getState()
                .modes[mode].collections.find((c) => c.id === collectionId);
            if (
                collection &&
                (collection.loadStatus.status === ApiStatus.NotStarted ||
                    collection.loadStatus.status === ApiStatus.Error)
            ) {
                void loadContents(mode, collection);
            }
        },
        setView: (mode, change) => {
            setMode(mode, (modeState) => ({ view: { ...modeState.view, ...change } }));
        },
        retry: async (mode) => {
            if (store.getState().tenantsStatus === ApiStatus.Error) {
                await loadTenants();
            }
            await loadCollections(mode, true);
        },
        toggleFavorite: async (mode, collectionId) => {
            const favoriteIds = await rpc.sendRequest(ToggleBrowseFavoriteRequest.type, {
                mode,
                collectionId,
            });
            setMode(mode, () => ({ favoriteIds }));
        },
    };

    async function signIntoTenant(mode: BrowseMode, tenantId: string) {
        const accountId = store.getState().selectedAccountId;
        if (!accountId) {
            return;
        }

        const result = await request(
            SignIntoBrowseTenantRequest.type,
            { accountId, tenantId },
            (message) => {
                hooks.showMessage(message);
                return { signedIn: false, tenants: [] };
            },
        );
        if (!result.signedIn) {
            return;
        }

        store.setState({
            tenants: result.tenants,
            selectedTenantId: tenantId,
            notSignedInTenant: undefined,
        });
        await loadCollections(mode, true);
    }
}
