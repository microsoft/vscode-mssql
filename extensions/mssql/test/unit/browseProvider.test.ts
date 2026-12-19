/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as vscode from "vscode";
import * as sinon from "sinon";
import sinonChai from "sinon-chai";
import * as chai from "chai";
import { expect } from "chai";

import {
    AzureBrowseProvider,
    FabricBrowseProvider,
} from "../../src/connectionconfig/browseProvider";
import {
    AzureSqlServerInfo,
    BrowseCollection,
    ConnectionInputMode,
} from "../../src/sharedInterfaces/connectionDialog";
import { SqlDbInfo } from "../../src/sharedInterfaces/fabric";
import * as AzureHelpers from "../../src/connectionconfig/azureHelpers";
import { FabricHelper } from "../../src/fabric/fabricHelper";
import {
    configSelectedAzureSubscriptions,
    configSelectedFabricWorkspaces,
} from "../../src/constants/constants";
import { createStubLogger } from "./utils";
import {
    mockAccounts,
    mockSubscriptions,
    mockTenants,
    stubFetchServersFromAzure,
    stubVscodeAzureSignIn,
} from "./azureHelperStubs";

chai.use(sinonChai);

function createFakeWorkspaceConfig(): {
    config: vscode.WorkspaceConfiguration;
    values: Record<string, unknown>;
} {
    const values: Record<string, unknown> = {};
    const config = {
        get: (key: string, defaultValue: unknown) => values[key] ?? defaultValue,
        update: (key: string, value: unknown) => {
            values[key] = value;
            return Promise.resolve();
        },
        has: () => true,
        inspect: () => undefined,
    } as unknown as vscode.WorkspaceConfiguration;
    return { config, values };
}

suite("BrowseProvider", () => {
    let sandbox: sinon.SinonSandbox;

    setup(() => {
        sandbox = sinon.createSandbox();
    });

    teardown(() => {
        sandbox.restore();
    });

    suite("AzureBrowseProvider", () => {
        suite("parseFavoriteEntry", () => {
            test("strips legacy `tenantId/subscriptionId` prefix", () => {
                const provider = new AzureBrowseProvider(createStubLogger());

                expect(provider["parseFavoriteEntry"]("tenant-1/sub-1")).to.equal("sub-1");
                expect(provider["parseFavoriteEntry"]("sub-1")).to.equal("sub-1");
                expect(provider["parseFavoriteEntry"]("")).to.equal("");
            });
        });

        suite("loadCollections", () => {
            test("returns the subscriptions of the requested tenant", async () => {
                stubVscodeAzureSignIn(sandbox);
                const provider = new AzureBrowseProvider(createStubLogger());

                const result = await provider.loadCollections(
                    mockAccounts.signedInAccount.id,
                    mockTenants[0].tenantId,
                );

                expect(result.errorMessage).to.be.undefined;
                expect(result.collections).to.have.lengthOf(1);
                expect(result.collections[0].tenantId).to.equal(mockTenants[0].tenantId);
            });

            test("reuses the cached subscription list for the same account", async () => {
                const getSubscriptions = sandbox.stub().resolves(mockSubscriptions);
                sandbox.stub(AzureHelpers.VsCodeAzureHelper, "signIn").resolves({
                    auth: { getSubscriptions } as never,
                    newAccountId: undefined,
                } as never);
                const provider = new AzureBrowseProvider(createStubLogger());

                await provider.loadCollections(
                    mockAccounts.signedInAccount.id,
                    mockTenants[0].tenantId,
                );
                const second = await provider.loadCollections(
                    mockAccounts.signedInAccount.id,
                    mockTenants[0].tenantId,
                );

                expect(getSubscriptions).to.have.been.calledOnce;
                expect(second.collections).to.have.lengthOf(1);
            });

            test("clears the cache when the account changes", async () => {
                stubVscodeAzureSignIn(sandbox);
                const provider = new AzureBrowseProvider(createStubLogger());

                await provider.loadCollections("account-1", mockTenants[0].tenantId);
                const invalidate = sandbox.spy(provider, "invalidateCache");
                await provider.loadCollections("account-2", mockTenants[0].tenantId);

                expect(invalidate).to.have.been.calledOnce;
            });

            test("returns an error when sign-in fails", async () => {
                sandbox
                    .stub(AzureHelpers.VsCodeAzureHelper, "signIn")
                    .rejects(new Error("no session"));
                const provider = new AzureBrowseProvider(createStubLogger());

                const result = await provider.loadCollections("account", "tenant");

                expect(result.collections).to.be.empty;
                expect(result.errorMessage).to.contain("no session");
            });
        });

        suite("loadCollectionContents", () => {
            test("returns the servers of the subscription", async () => {
                stubFetchServersFromAzure(sandbox);
                const provider = new AzureBrowseProvider(createStubLogger());
                provider["_subscriptionCache"].set(
                    mockSubscriptions[0].subscriptionId,
                    mockSubscriptions[0],
                );

                const subscription: BrowseCollection = {
                    id: mockSubscriptions[0].subscriptionId,
                    displayName: mockSubscriptions[0].name,
                    tenantId: mockSubscriptions[0].tenantId,
                };

                const result = await provider.loadCollectionContents(subscription);

                expect(result.errorMessage).to.be.undefined;
                expect(result.databases).to.have.lengthOf(2);
                expect(
                    result.databases.some(
                        (s) => (s as AzureSqlServerInfo).server === "testServer-Ten0Sub1-2",
                    ),
                ).to.be.true;
                expect(result.databases.every((s) => s.collectionId === subscription.id)).to.be
                    .true;
            });

            test("returns an error when the subscription is not found", async () => {
                stubVscodeAzureSignIn(sandbox);
                const provider = new AzureBrowseProvider(createStubLogger());

                const result = await provider.loadCollectionContents({
                    id: "unknown",
                    displayName: "Unknown",
                    tenantId: "tenant",
                });

                expect(result.databases).to.be.empty;
                expect(result.errorMessage).to.not.be.undefined;
            });
        });

        suite("invalidateCache", () => {
            test("clears the cached subscriptions", () => {
                const provider = new AzureBrowseProvider(createStubLogger());
                provider["_subscriptionCache"].set(
                    mockSubscriptions[0].subscriptionId,
                    mockSubscriptions[0],
                );

                provider.invalidateCache();

                expect(provider["_subscriptionCache"].size).to.equal(0);
            });
        });

        suite("toggleFavorite", () => {
            test("writes bare subscription IDs and migrates legacy composite entries", async () => {
                const { config, values } = createFakeWorkspaceConfig();
                values[configSelectedAzureSubscriptions] = ["legacy-tenant/legacy-sub"];
                sandbox.stub(vscode.workspace, "getConfiguration").returns(config);

                const provider = new AzureBrowseProvider(createStubLogger());

                const favorites = await provider.toggleFavorite("new-sub");

                expect(values[configSelectedAzureSubscriptions]).to.deep.equal([
                    "legacy-sub",
                    "new-sub",
                ]);
                expect(favorites).to.deep.equal(["legacy-sub", "new-sub"]);
            });

            test("removes a subscription that was already favorited", async () => {
                const { config, values } = createFakeWorkspaceConfig();
                values[configSelectedAzureSubscriptions] = ["sub-1", "sub-2"];
                sandbox.stub(vscode.workspace, "getConfiguration").returns(config);

                const provider = new AzureBrowseProvider(createStubLogger());

                const favorites = await provider.toggleFavorite("sub-1");

                expect(values[configSelectedAzureSubscriptions]).to.deep.equal(["sub-2"]);
                expect(favorites).to.deep.equal(["sub-2"]);
            });
        });
    });

    suite("FabricBrowseProvider", () => {
        function stubFabricHelpers() {
            sandbox.stub(AzureHelpers.VsCodeAzureHelper, "getAccountById").resolves({
                id: mockAccounts.signedInAccount.id,
                label: mockAccounts.signedInAccount.label,
            } as vscode.AuthenticationSessionAccountInformation);
            sandbox
                .stub(AzureHelpers.VsCodeAzureHelper, "getTenant")
                .resolves(mockTenants[0] as never);
        }

        suite("loadCollections", () => {
            test("returns workspaces with favorites and caches them for the next call", async () => {
                stubFabricHelpers();
                const { config, values } = createFakeWorkspaceConfig();
                values[configSelectedFabricWorkspaces] = ["ws-2"];
                sandbox.stub(vscode.workspace, "getConfiguration").returns(config);
                const fabricStub = sandbox
                    .stub(FabricHelper, "getFabricWorkspaces")
                    .resolves([
                        { id: "ws-1", displayName: "Workspace One" } as never,
                        { id: "ws-2", displayName: "Workspace Two" } as never,
                    ]);

                const provider = new FabricBrowseProvider(createStubLogger());

                const result = await provider.loadCollections(
                    mockAccounts.signedInAccount.id,
                    mockTenants[0].tenantId,
                );

                expect(result.collections.map((w) => w.id)).to.deep.equal(["ws-1", "ws-2"]);
                expect(result.favoriteIds).to.deep.equal(["ws-2"]);

                // Second call must hit the cache instead of the API.
                await provider.loadCollections(
                    mockAccounts.signedInAccount.id,
                    mockTenants[0].tenantId,
                );
                expect(fabricStub.callCount).to.equal(1);
            });

            test("returns an empty-list message when there are no workspaces", async () => {
                stubFabricHelpers();
                sandbox.stub(FabricHelper, "getFabricWorkspaces").resolves([]);
                const provider = new FabricBrowseProvider(createStubLogger());

                const result = await provider.loadCollections("account", mockTenants[0].tenantId);

                expect(result.collections).to.be.empty;
                expect(result.emptyMessage).to.not.be.undefined;
                expect(result.errorMessage).to.be.undefined;
            });

            test("returns an error when the API call fails", async () => {
                stubFabricHelpers();
                sandbox.stub(FabricHelper, "getFabricWorkspaces").rejects(new Error("fabric boom"));
                const provider = new FabricBrowseProvider(createStubLogger());

                const result = await provider.loadCollections(
                    mockAccounts.signedInAccount.id,
                    mockTenants[0].tenantId,
                );

                expect(result.errorMessage).to.contain("fabric boom");
            });
        });

        suite("loadCollectionContents", () => {
            const workspace: BrowseCollection = {
                id: "ws-1",
                displayName: "Workspace One",
                tenantId: mockTenants[0].tenantId,
            };

            test("returns databases, endpoints, and warehouses sorted by name", async () => {
                sandbox.stub(FabricHelper, "getFabricDatabases").resolves([
                    {
                        id: "db-1",
                        displayName: "C Database",
                        databases: [],
                        server: "server-1",
                        type: "SqlDatabase",
                    } as SqlDbInfo,
                ]);
                sandbox.stub(FabricHelper, "getFabricSqlEndpoints").resolves([
                    {
                        id: "ep-1",
                        displayName: "A Endpoint",
                        databases: [],
                        server: "server-2",
                        type: "SqlEndpoint",
                    } as SqlDbInfo,
                ]);
                sandbox.stub(FabricHelper, "getFabricWarehouses").resolves([
                    {
                        id: "wh-1",
                        displayName: "B Warehouse",
                        databases: [],
                        server: "server-3",
                        type: "Warehouse",
                    } as SqlDbInfo,
                ]);

                const provider = new FabricBrowseProvider(createStubLogger());
                const result = await provider.loadCollectionContents(workspace);

                expect(result.errorMessage).to.be.undefined;
                expect(result.databases.map((d) => d.id)).to.deep.equal(["ep-1", "wh-1", "db-1"]);
                expect(result.databases.every((d) => d.collectionName === "Workspace One")).to.be
                    .true;
            });

            test("returns the loaded items and an error when one API fails", async () => {
                sandbox.stub(FabricHelper, "getFabricDatabases").rejects(new Error("dbs boom"));
                sandbox.stub(FabricHelper, "getFabricSqlEndpoints").resolves([
                    {
                        id: "ep-1",
                        displayName: "Endpoint",
                        databases: [],
                        server: "server-2",
                        type: "SqlEndpoint",
                    } as SqlDbInfo,
                ]);
                sandbox.stub(FabricHelper, "getFabricWarehouses").resolves([]);

                const provider = new FabricBrowseProvider(createStubLogger());
                const result = await provider.loadCollectionContents(workspace);

                expect(result.databases.map((d) => d.id)).to.deep.equal(["ep-1"]);
                expect(result.errorMessage).to.contain("dbs boom");
            });
        });

        suite("invalidateCache", () => {
            test("clears the cached workspaces", () => {
                const provider = new FabricBrowseProvider(createStubLogger());
                provider["_workspaceCache"].set("key", []);

                provider.invalidateCache();

                expect(provider["_workspaceCache"].size).to.equal(0);
            });
        });
    });

    suite("BrowseProvider.inputMode", () => {
        test("AzureBrowseProvider reports AzureBrowse", () => {
            expect(new AzureBrowseProvider(createStubLogger()).inputMode).to.equal(
                ConnectionInputMode.AzureBrowse,
            );
        });

        test("FabricBrowseProvider reports FabricBrowse", () => {
            expect(new FabricBrowseProvider(createStubLogger()).inputMode).to.equal(
                ConnectionInputMode.FabricBrowse,
            );
        });
    });
});
