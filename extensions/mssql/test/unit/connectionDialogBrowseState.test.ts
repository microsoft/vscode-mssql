/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as sinon from "sinon";
import sinonChai from "sinon-chai";
import * as chai from "chai";
import { expect } from "chai";

import {
    BrowseActions,
    BrowseStore,
    createBrowseActions,
    createBrowseStore,
} from "../../src/webviews/pages/ConnectionDialog/browseState";
import {
    BrowseCollectionsResult,
    ConnectionInputMode,
    FABRIC_WORKSPACE_AUTOLOAD_LIMIT,
    GetBrowseAccountsRequest,
    GetBrowseCollectionContentsRequest,
    GetBrowseCollectionsRequest,
    GetBrowseTenantsRequest,
    GetBrowseTenantSignInStatusRequest,
    SignIntoBrowseAccountRequest,
    SignIntoBrowseTenantRequest,
} from "../../src/sharedInterfaces/connectionDialog";
import { ApiStatus } from "../../src/sharedInterfaces/webview";

chai.use(sinonChai);

const fabric = ConnectionInputMode.FabricBrowse;
const azure = ConnectionInputMode.AzureBrowse;

suite("Connection dialog browse state", () => {
    let sandbox: sinon.SinonSandbox;
    let store: BrowseStore;
    let actions: BrowseActions;
    let handlers: Map<string, sinon.SinonStub>;
    let showMessage: sinon.SinonStub;
    let refreshEntraAccounts: sinon.SinonStub;

    function handle(method: string): sinon.SinonStub {
        const stub = sandbox.stub();
        handlers.set(method, stub);
        return stub;
    }

    function collections(count: number): BrowseCollectionsResult {
        return {
            collections: Array.from({ length: count }, (_, i) => ({
                id: `c-${i}`,
                displayName: `Collection ${i}`,
                tenantId: "tenant-1",
            })),
            favoriteIds: [],
        };
    }

    setup(() => {
        sandbox = sinon.createSandbox();
        handlers = new Map();
        showMessage = sandbox.stub();
        refreshEntraAccounts = sandbox.stub().resolves();

        const rpc = {
            sendRequest: (type: { method: string }, params?: unknown) => {
                const stub = handlers.get(type.method);
                if (!stub) {
                    throw new Error(`unexpected request ${type.method}`);
                }
                return Promise.resolve(stub(params));
            },
        };

        store = createBrowseStore();
        actions = createBrowseActions(store, rpc as never, { showMessage, refreshEntraAccounts });

        handle(GetBrowseAccountsRequest.type.method).returns([
            { id: "account-1", name: "Account 1" },
        ]);
        handle(GetBrowseTenantsRequest.type.method).returns({
            tenants: [
                { id: "tenant-1", name: "Tenant 1", isSignedIn: true },
                { id: "tenant-2", name: "Tenant 2", isSignedIn: false },
            ],
            defaultTenantId: "tenant-1",
        });
        handle(GetBrowseCollectionContentsRequest.type.method).returns({ databases: [] });
        handle(GetBrowseTenantSignInStatusRequest.type.method).returns({});
    });

    teardown(() => {
        sandbox.restore();
    });

    test("ensureLoaded selects the first account and default tenant, then loads collections", async () => {
        handle(GetBrowseCollectionsRequest.type.method).returns(collections(2));

        await actions.ensureLoaded(azure);

        const state = store.getState();
        expect(state.selectedAccountId).to.equal("account-1");
        expect(state.selectedTenantId).to.equal("tenant-1");
        expect(state.modes[azure].collectionsStatus.status).to.equal(ApiStatus.Loaded);
        expect(state.modes[azure].collections).to.have.lengthOf(2);
        expect(state.modes[fabric].collectionsStatus.status).to.equal(ApiStatus.NotStarted);
    });

    test("ensureLoaded does not reload collections that are already loaded", async () => {
        const getCollections = handle(GetBrowseCollectionsRequest.type.method).returns(
            collections(1),
        );

        await actions.ensureLoaded(azure);
        await actions.ensureLoaded(azure);

        expect(getCollections).to.have.been.calledOnce;
    });

    test("loads every collection's contents when the list is within the limit", async () => {
        handle(GetBrowseCollectionsRequest.type.method).returns(collections(3));
        const getContents = handlers.get(GetBrowseCollectionContentsRequest.type.method)!;

        await actions.ensureLoaded(fabric);

        expect(getContents).to.have.callCount(3);
        expect(
            store
                .getState()
                .modes[fabric].collections.every((c) => c.loadStatus.status === ApiStatus.Loaded),
        ).to.be.true;
    });

    test("loads only favorites when the list is over the limit", async () => {
        const result = collections(FABRIC_WORKSPACE_AUTOLOAD_LIMIT + 1);
        result.favoriteIds = ["c-0", "c-3"];
        handle(GetBrowseCollectionsRequest.type.method).returns(result);
        const getContents = handlers.get(GetBrowseCollectionContentsRequest.type.method)!;

        await actions.ensureLoaded(fabric);

        expect(getContents.getCalls().map((c) => c.args[0].collection.id)).to.deep.equal([
            "c-0",
            "c-3",
        ]);
    });

    test("drops collections that arrive after the user picked another tenant", async () => {
        let resolveFirst!: (value: BrowseCollectionsResult) => void;
        const getCollections = handle(GetBrowseCollectionsRequest.type.method);
        getCollections
            .onFirstCall()
            .returns(new Promise<BrowseCollectionsResult>((r) => (resolveFirst = r)));
        getCollections.returns(collections(0));
        handle(SignIntoBrowseTenantRequest.type.method).returns({
            signedIn: true,
            tenants: [
                { id: "tenant-1", name: "Tenant 1", isSignedIn: true },
                { id: "tenant-2", name: "Tenant 2", isSignedIn: true },
            ],
        });

        const firstLoad = actions.ensureLoaded(azure);
        await new Promise((r) => setImmediate(r));
        await actions.selectTenant(azure, "tenant-2");
        resolveFirst(collections(5));
        await firstLoad;

        const state = store.getState();
        expect(state.selectedTenantId).to.equal("tenant-2");
        expect(state.modes[azure].collections).to.be.empty;
    });

    test("checks the other tenants in the background once collections load", async () => {
        handle(GetBrowseTenantsRequest.type.method).returns({
            tenants: [
                { id: "tenant-1", name: "Tenant 1", isSignedIn: true },
                { id: "tenant-2", name: "Tenant 2" },
            ],
            defaultTenantId: "tenant-1",
        });
        handle(GetBrowseCollectionsRequest.type.method).returns(collections(1));
        const check = handle(GetBrowseTenantSignInStatusRequest.type.method).returns({
            "tenant-2": false,
        });

        await actions.ensureLoaded(azure);
        await new Promise((r) => setImmediate(r));

        expect(check).to.have.been.calledOnceWith({
            accountId: "account-1",
            tenantIds: ["tenant-2"],
        });
        expect(store.getState().tenants[1].isSignedIn).to.be.false;
    });

    test("shows the sign-in state when the default tenant is signed out", async () => {
        handle(GetBrowseTenantsRequest.type.method).returns({
            tenants: [{ id: "tenant-1", name: "Tenant 1", isSignedIn: false }],
            defaultTenantId: "tenant-1",
        });
        const getCollections = handle(GetBrowseCollectionsRequest.type.method).returns(
            collections(1),
        );

        await actions.ensureLoaded(azure);

        expect(store.getState().notSignedInTenant).to.deep.equal({
            id: "tenant-1",
            name: "Tenant 1",
        });
        expect(getCollections).to.not.have.been.called;
    });

    test("checks a tenant of unknown state before loading it", async () => {
        handle(GetBrowseTenantsRequest.type.method).returns({
            tenants: [
                { id: "tenant-1", name: "Tenant 1", isSignedIn: true },
                { id: "tenant-2", name: "Tenant 2" },
            ],
            defaultTenantId: "tenant-1",
        });
        handle(GetBrowseCollectionsRequest.type.method).returns(collections(1));
        // The background check comes back empty, so tenant-2 is still unknown when selected.
        let checks = 0;
        const check = handle(GetBrowseTenantSignInStatusRequest.type.method).callsFake(() =>
            checks++ === 0 ? {} : { "tenant-2": true },
        );
        await actions.ensureLoaded(azure);
        await new Promise((r) => setImmediate(r));
        check.resetHistory();

        await actions.selectTenant(azure, "tenant-2");

        expect(check).to.have.been.calledWith({ accountId: "account-1", tenantIds: ["tenant-2"] });
        expect(store.getState().modes[azure].loadedForKey).to.equal("account-1|tenant-2");
    });

    test("selecting a signed-out tenant signs in to it, then loads its collections", async () => {
        handle(GetBrowseCollectionsRequest.type.method).returns(collections(1));
        const signIn = handle(SignIntoBrowseTenantRequest.type.method).returns({
            signedIn: true,
            tenants: [
                { id: "tenant-1", name: "Tenant 1", isSignedIn: true },
                { id: "tenant-2", name: "Tenant 2", isSignedIn: true },
            ],
        });
        await actions.ensureLoaded(azure);

        await actions.selectTenant(azure, "tenant-2");

        expect(signIn).to.have.been.calledWith({ accountId: "account-1", tenantId: "tenant-2" });
        const state = store.getState();
        expect(state.notSignedInTenant).to.be.undefined;
        expect(state.modes[azure].loadedForKey).to.equal("account-1|tenant-2");
    });

    test("keeps the not-signed-in state when the tenant sign-in is canceled", async () => {
        handle(GetBrowseCollectionsRequest.type.method).returns(collections(1));
        handle(SignIntoBrowseTenantRequest.type.method).returns({ signedIn: false, tenants: [] });
        await actions.ensureLoaded(azure);

        await actions.selectTenant(azure, "tenant-2");

        expect(store.getState().notSignedInTenant).to.deep.equal({
            id: "tenant-2",
            name: "Tenant 2",
        });
    });

    test("keeps a tenant load failure in the explorer, and retry loads again", async () => {
        const getTenants = handlers.get(GetBrowseTenantsRequest.type.method)!;
        getTenants
            .onFirstCall()
            .throws(
                new Error("Request connectionDialog/getBrowseTenants failed with message: slow"),
            );
        handle(GetBrowseCollectionsRequest.type.method).returns(collections(1));

        await actions.ensureLoaded(azure);

        expect(store.getState().tenantsStatus).to.equal(ApiStatus.Error);
        expect(store.getState().tenantsError).to.equal("slow");
        expect(showMessage).to.not.have.been.called;

        await actions.retry(azure);

        expect(store.getState().tenantsStatus).to.equal(ApiStatus.Loaded);
        expect(store.getState().modes[azure].collections).to.have.lengthOf(1);
    });

    test("sign-in shows the error and settles on no accounts on failure", async () => {
        handle(SignIntoBrowseAccountRequest.type.method).returns({
            accounts: [],
            errorMessage: "sign-in failed",
        });

        await actions.signIn(azure);

        expect(showMessage).to.have.been.calledWith("sign-in failed");
        expect(store.getState().accountsStatus).to.equal(ApiStatus.Loaded);
        expect(store.getState().accounts).to.be.empty;
    });

    test("sign-in with a new account reloads tenants and refreshes the form's accounts", async () => {
        handle(GetBrowseCollectionsRequest.type.method).returns(collections(1));
        handle(SignIntoBrowseAccountRequest.type.method).returns({
            accounts: [{ id: "account-2", name: "Account 2" }],
            selectedAccountId: "account-2",
            newAccountId: "account-2",
            formAccountId: "account-2",
        });

        await actions.signIn(fabric);

        const state = store.getState();
        expect(state.selectedAccountId).to.equal("account-2");
        expect(state.selectedTenantId).to.equal("tenant-1");
        expect(state.modes[fabric].collectionsStatus.status).to.equal(ApiStatus.Loaded);
        expect(refreshEntraAccounts).to.have.been.calledWith("account-2");
    });

    test("keeps each mode's picks, and keeps searches but drops picks on a tenant change", async () => {
        handle(GetBrowseCollectionsRequest.type.method).returns(collections(2));
        handle(SignIntoBrowseTenantRequest.type.method).returns({
            signedIn: true,
            tenants: [
                { id: "tenant-1", name: "Tenant 1", isSignedIn: true },
                { id: "tenant-2", name: "Tenant 2", isSignedIn: true },
            ],
        });
        await actions.ensureLoaded(azure);
        actions.selectCollection(azure, "c-1");
        actions.setView(azure, {
            collectionQuery: "prod",
            typeFilter: "SQLDatabase",
            selectedItemId: "server::db",
            expandedServerIds: ["server"],
        });
        actions.setView(fabric, { contentsQuery: "sales" });

        expect(store.getState().modes[azure].view.selectedCollectionId).to.equal("c-1");
        expect(store.getState().modes[fabric].view.contentsQuery).to.equal("sales");

        await actions.selectTenant(azure, "tenant-2");

        const view = store.getState().modes[azure].view;
        expect(view.collectionQuery).to.equal("prod");
        expect(view.typeFilter).to.equal("SQLDatabase");
        expect(view.selectedCollectionId).to.be.undefined;
        expect(view.selectedItemId).to.be.undefined;
        expect(view.expandedServerIds).to.be.empty;
    });

    test("selectCollection loads contents that failed before", async () => {
        handle(GetBrowseCollectionsRequest.type.method).returns(collections(1));
        const getContents = handlers.get(GetBrowseCollectionContentsRequest.type.method)!;
        getContents.onFirstCall().returns({ databases: [], errorMessage: "boom" });
        await actions.ensureLoaded(azure);
        expect(store.getState().modes[azure].collections[0].loadStatus.status).to.equal(
            ApiStatus.Error,
        );

        actions.selectCollection(azure, "c-0");
        await new Promise((r) => setImmediate(r));

        expect(getContents).to.have.been.calledTwice;
        expect(store.getState().modes[azure].collections[0].loadStatus.status).to.equal(
            ApiStatus.Loaded,
        );
    });
});
