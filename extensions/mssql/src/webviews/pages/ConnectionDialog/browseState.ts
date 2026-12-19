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
    IAzureAccount,
    IAzureTenant,
    SignIntoBrowseAccountRequest,
    SignIntoBrowseTenantRequest,
    ToggleBrowseFavoriteRequest,
} from "../../../sharedInterfaces/connectionDialog";
import { SqlCollectionInfo } from "../../../sharedInterfaces/fabric";
import { ApiStatus, Status } from "../../../sharedInterfaces/webview";
import type { WebviewRpc } from "../../common/rpc";
import { createStore, Store } from "./store";

/** The subscriptions or workspaces of one browse mode. */
export interface BrowseModeState {
    collectionsStatus: Status;
    collections: SqlCollectionInfo[];
    favoriteIds: string[];
    /** The `accountId|tenantId` the collections were loaded for. */
    loadedForKey: string | undefined;
}

/** Browse state shared by Azure and Fabric browse. It lives only in the webview. */
export interface BrowseViewState {
    accountsStatus: ApiStatus;
    accounts: IAzureAccount[];
    selectedAccountId: string | undefined;
    tenantsStatus: ApiStatus;
    tenants: IAzureTenant[];
    selectedTenantId: string | undefined;
    /** The selected tenant when it needs a sign-in before it can be browsed. */
    notSignedInTenant: { id: string; name: string } | undefined;
    modes: Record<BrowseMode, BrowseModeState>;
}

export type BrowseStore = Store<BrowseViewState>;

const emptyModeState = (): BrowseModeState => ({
    collectionsStatus: { status: ApiStatus.NotStarted },
    collections: [],
    favoriteIds: [],
    loadedForKey: undefined,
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
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyWebviewRpc = WebviewRpc<any>;

export function createBrowseActions(
    store: BrowseStore,
    rpc: AnyWebviewRpc,
    hooks: BrowseDialogHooks,
): BrowseActions {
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

    function clearCollections() {
        store.setState({
            modes: {
                [ConnectionInputMode.AzureBrowse]: emptyModeState(),
                [ConnectionInputMode.FabricBrowse]: emptyModeState(),
            },
        });
    }

    async function loadAccounts() {
        store.setState({ accountsStatus: ApiStatus.Loading });
        const accounts = await rpc.sendRequest(GetBrowseAccountsRequest.type);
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
            tenants: [],
            selectedTenantId: undefined,
            notSignedInTenant: undefined,
        });

        const result = await rpc.sendRequest(GetBrowseTenantsRequest.type, { accountId });
        if (store.getState().selectedAccountId !== accountId) {
            return;
        }

        if (result.errorMessage) {
            hooks.showMessage(result.errorMessage);
        }

        store.setState({
            tenants: result.tenants,
            selectedTenantId: result.defaultTenantId,
            tenantsStatus: ApiStatus.Loaded,
        });
    }

    async function loadContents(mode: BrowseMode, collection: SqlCollectionInfo) {
        setCollection(mode, collection.id, { loadStatus: { status: ApiStatus.Loading } });

        const result = await rpc.sendRequest(GetBrowseCollectionContentsRequest.type, {
            mode,
            collection: {
                id: collection.id,
                displayName: collection.displayName,
                tenantId: collection.tenantId,
            },
        });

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

        const result = await rpc.sendRequest(GetBrowseCollectionsRequest.type, {
            mode,
            accountId,
            tenantId,
        });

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

        await Promise.all(favorites.map((c) => loadContents(mode, c)));
        if (collections.length <= limit) {
            await Promise.all(rest.map((c) => loadContents(mode, c)));
        }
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
    }

    return {
        ensureLoaded,
        signIn: async (mode) => {
            const previousAccountId = store.getState().selectedAccountId;
            if (store.getState().accountsStatus === ApiStatus.NotStarted) {
                store.setState({ accountsStatus: ApiStatus.Loading });
            }

            const result = await rpc.sendRequest(SignIntoBrowseAccountRequest.type);
            if (result.errorMessage) {
                store.setState((s) => ({
                    accountsStatus:
                        s.accountsStatus === ApiStatus.Loading
                            ? ApiStatus.NotStarted
                            : s.accountsStatus,
                }));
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
        },
        selectTenant: async (mode, tenantId) => {
            const state = store.getState();
            if (state.selectedTenantId === tenantId) {
                return;
            }

            const tenant = state.tenants.find((t) => t.id === tenantId);
            clearCollections();

            if (tenant && !tenant.isSignedIn) {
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

        const result = await rpc.sendRequest(SignIntoBrowseTenantRequest.type, {
            accountId,
            tenantId,
        });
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
