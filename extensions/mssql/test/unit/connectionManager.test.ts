/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as vscode from "vscode";
import * as sinon from "sinon";
import sinonChai from "sinon-chai";
import * as chai from "chai";
import { expect } from "chai";
import { IToken, IConnectionInfo, IServerInfo } from "vscode-mssql";
import { ConnectionStore } from "../../src/models/connectionStore";
import { ILogger } from "../../src/sharedInterfaces/logger";
import ConnectionManager, {
    ConnectionInfo,
    getSqlConnectionErrorType,
    serverlessWakeMaxRetryAttempts,
    SqlConnectionErrorType,
} from "../../src/controllers/connectionManager";
import * as Utils from "../../src/models/utils";
import { SqlStartupRetry } from "../../src/services/sqlStartupRetry";
import SqlToolsServerClient from "../../src/languageservice/serviceclient";
import StatusView from "../../src/views/statusView";
import { CredentialStore } from "../../src/credentialstore/credentialstore";
import { IConnectionProfile } from "../../src/models/interfaces";
import * as ConnectionContracts from "../../src/models/contracts/connection";
import * as Constants from "../../src/constants/constants";
import { IAccount, RequestSecurityTokenParams } from "../../src/models/contracts/azure";
import { AzureController } from "../../src/azure/azureController";
import {
    azureCloudProviderId,
    publicAzureProviderSettings,
} from "../../src/azure/providerSettings";
import { ConnectionUI } from "../../src/views/connectionUI";
import { AccountStore } from "../../src/azure/accountStore";
import { IPrompter } from "../../src/prompts/question";
import { TestPrompter } from "./stubs";
import {
    stubExtensionContext,
    stubMessageBoxes,
    createStubLogger,
    stubInstantiationService,
    stubUseMsalEntraMfaAuthConfig,
} from "./utils";
import { Deferred } from "../../src/protocol";
import { Perf } from "../../src/perf/perfTelemetry";
import { MsalAzureController } from "../../src/azure/msal/msalAzureController";
import * as vscodeEntraMfaUtils from "../../src/azure/vscodeEntraMfaUtils";
import * as azureHelpers from "../../src/connectionconfig/azureHelpers";
import * as telemetry from "extension-toolkit/vscode/telemetry";
import { TelemetryActions, TelemetryViews } from "../../src/sharedInterfaces/telemetry";
import { PlatformInformation } from "../../src/models/platform";
import { getConnectionTelemetryInfo } from "../../src/utils/telemetryUtils";

chai.use(sinonChai);

suite("ConnectionManager Tests", () => {
    let sandbox: sinon.SinonSandbox;
    let connectionManager: ConnectionManager;

    let mockContext: vscode.ExtensionContext;
    let mockLogger: sinon.SinonStubbedInstance<ILogger>;
    let mockCredentialStore: sinon.SinonStubbedInstance<CredentialStore>;
    let mockConnectionStore: sinon.SinonStubbedInstance<ConnectionStore>;
    let mockServiceClient: sinon.SinonStubbedInstance<SqlToolsServerClient>;
    let mockStatusView: sinon.SinonStubbedInstance<StatusView>;
    let mockAccountStore: sinon.SinonStubbedInstance<AccountStore>;
    let mockAzureController: sinon.SinonStubbedInstance<MsalAzureController>;
    let mockConnectionUI: sinon.SinonStubbedInstance<ConnectionUI>;

    setup(async () => {
        sandbox = sinon.createSandbox();
        mockContext = stubExtensionContext(sandbox);
        // The Entra token cache clear is kept in global state, so it must keep values.
        const globalState = new Map<string, unknown>();
        (mockContext.globalState.get as sinon.SinonStub).callsFake((key: string) =>
            globalState.get(key),
        );
        (mockContext.globalState.update as sinon.SinonStub).callsFake(
            async (key: string, value: unknown) => {
                globalState.set(key, value);
            },
        );
        stubMessageBoxes(sandbox);
        mockLogger = createStubLogger(sandbox);
        mockConnectionStore = sandbox.createStubInstance(ConnectionStore);
        mockCredentialStore = sandbox.createStubInstance(CredentialStore);
        mockServiceClient = sandbox.createStubInstance(SqlToolsServerClient);
        mockStatusView = sandbox.createStubInstance(StatusView);
        mockAccountStore = sandbox.createStubInstance(AccountStore);
        mockAzureController = sandbox.createStubInstance(MsalAzureController);
        mockConnectionUI = sandbox.createStubInstance(ConnectionUI);

        const initializedDeferred = new Deferred<void>();
        initializedDeferred.resolve();
        Object.defineProperty(mockConnectionStore, "initialized", {
            get: () => initializedDeferred,
        });

        mockConnectionStore.readAllConnections.resolves([]);
        mockConnectionStore.readAllConnectionGroups.resolves([]);
    });

    teardown(() => {
        vscodeEntraMfaUtils.resetVscodeEntraTokenCacheForTest();
        sandbox.restore();
    });

    suite("getSqlConnectionErrorType", () => {
        test("classifies Kerberos errors case-insensitively on Linux", async () => {
            sandbox
                .stub(PlatformInformation, "getCurrent")
                .resolves(new PlatformInformation("linux", "x64"));

            const result = await getSqlConnectionErrorType(
                { errorMessage: "Cannot authenticate using kerberos" },
                {} as IConnectionInfo,
            );

            expect(result).to.equal(SqlConnectionErrorType.KerberosNonWindows);
        });

        test("does not classify Kerberos errors on Windows", async () => {
            sandbox
                .stub(PlatformInformation, "getCurrent")
                .resolves(new PlatformInformation("win32", "x64"));

            const result = await getSqlConnectionErrorType(
                { errorMessage: "Cannot authenticate using Kerberos" },
                {} as IConnectionInfo,
            );

            expect(result).to.equal(SqlConnectionErrorType.Generic);
        });
    });

    /**
     * Creates a ConnectionManager using the suite's default mocks, allowing callers to
     * override individual dependencies for the handful of tests that need distinct instances.
     */
    function createConnectionManager(overrides?: {
        prompter?: IPrompter;
        client?: SqlToolsServerClient;
        connectionStore?: sinon.SinonStubbedInstance<ConnectionStore>;
        accountStore?: sinon.SinonStubbedInstance<AccountStore>;
        connectionUI?: sinon.SinonStubbedInstance<ConnectionUI>;
    }): ConnectionManager {
        return new ConnectionManager(
            mockContext,
            mockStatusView,
            overrides?.prompter,
            overrides?.connectionStore ?? mockConnectionStore,
            mockCredentialStore,
            overrides?.accountStore ?? mockAccountStore,
            stubInstantiationService(sandbox),
            mockLogger,
            overrides?.client ?? mockServiceClient,
            overrides?.connectionUI ?? mockConnectionUI,
        );
    }

    suite("Initialization Tests", () => {
        test("Initializes correctly", async () => {
            expect(() => {
                connectionManager = createConnectionManager();
            }).to.not.throw();

            await connectionManager.initialized; // Wait for initialization to complete
        });
    });

    suite("Functionality tests", () => {
        setup(() => {
            connectionManager = createConnectionManager();
        });

        test("profile telemetry resolves the correct database from the real same-profile cache", () => {
            const databaseA = {
                id: "shared-profile",
                server: "localhost",
                database: "database-a",
            } as IConnectionProfile;
            const databaseB = { ...databaseA, database: "database-b" };
            const infoA = {
                engineEditionId: 5,
                databaseServiceTier: "GeneralPurpose",
                databaseServiceObjective: "GP_Gen5_2",
            } as IServerInfo;
            const infoB = {
                ...infoA,
                databaseServiceTier: "BusinessCritical",
                databaseServiceObjective: "BC_Gen5_4",
            };
            connectionManager["_connectionCredentialsToServerInfoMap"].set(databaseA, infoA);
            connectionManager["_connectionCredentialsToServerInfoMap"].set(databaseB, infoB);

            expect(
                getConnectionTelemetryInfo(connectionManager, { ...databaseB }).serverInfo,
            ).to.equal(infoB);
            expect(
                getConnectionTelemetryInfo(connectionManager, databaseA, "database-b").serverInfo,
            ).to.equal(infoB);
        });

        test("profile telemetry omits database fields when only another database is cached", () => {
            const profile = {
                id: "shared-profile",
                server: "localhost",
                database: "database-a",
            } as IConnectionProfile;
            const cachedServerInfo = {
                engineEditionId: 5,
                databaseServiceTier: "GeneralPurpose",
                databaseServiceObjective: "GP_Gen5_2",
            } as IServerInfo;
            connectionManager["_connectionCredentialsToServerInfoMap"].set(
                profile,
                cachedServerInfo,
            );

            for (const database of ["database-b", ""]) {
                expect(
                    getConnectionTelemetryInfo(connectionManager, {
                        ...profile,
                        database,
                    }).serverInfo,
                ).to.include({
                    engineEditionId: 5,
                    databaseServiceTier: undefined,
                    databaseServiceObjective: undefined,
                });
            }
            expect(cachedServerInfo.databaseServiceTier).to.equal("GeneralPurpose");
        });

        test("one-argument server info lookups select the requested database for copied profiles", () => {
            const profile = {
                id: "shared-profile",
                server: "localhost",
                database: "database-a",
            } as IConnectionProfile;
            const infoA = {
                engineEditionId: 5,
                databaseServiceTier: "GeneralPurpose",
                databaseServiceObjective: "GP_Gen5_2",
            } as IServerInfo;
            const infoB = {
                ...infoA,
                databaseServiceTier: "BusinessCritical",
                databaseServiceObjective: "BC_Gen5_4",
            };
            connectionManager["_connectionCredentialsToServerInfoMap"].set(profile, infoA);
            connectionManager["_connectionCredentialsToServerInfoMap"].set(
                { ...profile, database: "database-b" },
                infoB,
            );

            expect(
                connectionManager.getServerInfo({ ...profile, database: "database-b" }),
            ).to.equal(infoB);
        });

        test("one-argument server info lookup finds an ID-less connection resolved to its default database", () => {
            const credentials = {
                server: "localhost",
                database: "",
                authenticationType: "SqlLogin",
                user: "sa",
            } as IConnectionInfo;
            const serverInfo = {
                engineEditionId: 5,
                databaseServiceTier: "GeneralPurpose",
                databaseServiceObjective: "GP_Gen5_2",
            } as IServerInfo;
            connectionManager["cacheServerInfo"](
                { ...credentials, database: "login-default" },
                serverInfo,
            );

            expect(connectionManager.getServerInfo(credentials)).to.include({
                engineEditionId: 5,
                databaseServiceTier: undefined,
                databaseServiceObjective: undefined,
            });
            expect(
                connectionManager.getServerInfo({ ...credentials, server: "other-server" }),
            ).to.equal(undefined);
        });

        for (const database of ["database-b", "", undefined]) {
            test(`one-argument server info lookup omits unmatched database fields for ${database === undefined ? "a missing database" : database === "" ? "an empty database" : database}`, () => {
                const profile = {
                    id: "shared-profile",
                    server: "localhost",
                    database: "database-a",
                } as IConnectionProfile;
                const serverInfo = {
                    engineEditionId: 5,
                    databaseServiceTier: "GeneralPurpose",
                    databaseServiceObjective: "GP_Gen5_2",
                } as IServerInfo;
                connectionManager["_connectionCredentialsToServerInfoMap"].set(profile, serverInfo);

                expect(connectionManager.getServerInfo({ ...profile, database })).to.include({
                    engineEditionId: 5,
                    databaseServiceTier: undefined,
                    databaseServiceObjective: undefined,
                });
                expect(serverInfo.databaseServiceTier).to.equal("GeneralPurpose");
            });
        }

        for (const hasRefreshedServerInfo of [true, false]) {
            test(`database A to B to A replaces stale cache entries ${hasRefreshedServerInfo ? "with refreshed metadata" : "without retaining old database fields"}`, () => {
                const uri = "file:///database-context.sql";
                const profile = {
                    id: "shared-profile",
                    server: "localhost",
                    database: "database-a",
                    user: "user",
                } as IConnectionProfile;
                const oldServerInfo = {
                    engineEditionId: 5,
                    databaseServiceTier: "Standard",
                    databaseServiceObjective: "S0",
                } as IServerInfo;
                const connection = new ConnectionInfo();
                connection.credentials = { ...profile };
                connection.connectionId = "connection-id";
                connection.connecting = false;
                connection.serverInfo = oldServerInfo;
                connectionManager["_connections"][uri] = connection;
                connectionManager["_connectionCredentialsToServerInfoMap"].set(
                    profile,
                    oldServerInfo,
                );
                const onConnectionChanged = connectionManager.handleConnectionChangedNotification();
                onConnectionChanged({
                    ownerUri: uri,
                    connection: {
                        serverName: "localhost",
                        databaseName: "database-b",
                        userName: "user",
                    },
                    serverInfo: {
                        ...oldServerInfo,
                        databaseServiceTier: "BusinessCritical",
                        databaseServiceObjective: "BC_Gen5_4",
                    },
                });
                onConnectionChanged({
                    ownerUri: uri,
                    connection: {
                        serverName: "localhost",
                        databaseName: "database-a",
                        userName: "user",
                    },
                    serverInfo: hasRefreshedServerInfo
                        ? {
                              ...oldServerInfo,
                              databaseServiceTier: "GeneralPurpose",
                              databaseServiceObjective: "GP_Gen5_2",
                          }
                        : undefined,
                });

                for (const credentials of [connection.credentials, { ...profile }]) {
                    expect(connectionManager.getServerInfo(credentials)).to.equal(
                        connection.serverInfo,
                    );
                    expect(connectionManager.getServerInfo(credentials, "database-a")).to.equal(
                        connection.serverInfo,
                    );
                }
                expect(connection.serverInfo).to.include({
                    databaseServiceTier: hasRefreshedServerInfo ? "GeneralPurpose" : undefined,
                    databaseServiceObjective: hasRefreshedServerInfo ? "GP_Gen5_2" : undefined,
                });
                expect(connectionManager.getServerInfo(profile, "database-b")).to.include({
                    databaseServiceTier: "BusinessCritical",
                    databaseServiceObjective: "BC_Gen5_4",
                });
                expect(oldServerInfo.databaseServiceTier).to.equal("Standard");
            });
        }

        test("refreshes cached database tier and endpoint tags after a context change", () => {
            const uri = "file:///tier-test.sql";
            const connection = new ConnectionInfo();
            connection.credentials = { server: "localhost", database: "old" } as IConnectionInfo;
            connection.connectionId = "connection-id";
            connection.connecting = false;
            connection.serverInfo = {
                engineEditionId: 5,
                databaseServiceTier: "Standard",
            } as IServerInfo;
            connectionManager["_connections"][uri] = connection;

            connectionManager.handleConnectionChangedNotification()({
                ownerUri: uri,
                connection: { serverName: "localhost", databaseName: "new", userName: "user" },
                serverInfo: {
                    ...connection.serverInfo,
                    databaseServiceTier: "General Purpose",
                    databaseServiceObjective: "GP_Gen5_2",
                },
            });

            expect(connectionManager.getServerInfo(connection.credentials)).to.include({
                databaseServiceTier: "General Purpose",
                databaseServiceObjective: "GP_Gen5_2",
            });
            expect(connection.serverInfo.serverTypes).to.deep.equal(["Local", "SQL"]);
        });

        test("does not attribute the previous database tier to older-service context changes", () => {
            const uri = "file:///tier-test.sql";
            const connection = new ConnectionInfo();
            connection.credentials = { server: "localhost", database: "old" } as IConnectionInfo;
            connection.connectionId = "connection-id";
            connection.connecting = false;
            connection.serverInfo = {
                engineEditionId: 5,
                databaseServiceTier: "Standard",
                databaseServiceObjective: "S0",
            } as IServerInfo;
            connectionManager["_connections"][uri] = connection;

            connectionManager.handleConnectionChangedNotification()({
                ownerUri: uri,
                connection: { serverName: "localhost", databaseName: "new", userName: "user" },
            });

            const serverInfo = connectionManager.getServerInfo(connection.credentials);
            expect(serverInfo.engineEditionId).to.equal(5);
            expect(serverInfo.databaseServiceTier).to.equal(undefined);
            expect(serverInfo.databaseServiceObjective).to.equal(undefined);
        });

        test("strips a trailing comma from the server", () => {
            const credentials = {
                server: "localhost,",
            } as IConnectionInfo;

            connectionManager["normalizeServerName"](credentials);

            expect(credentials.server).to.equal("localhost");
        });

        test("a cancelled connection completion closes its perf interval before rethrowing", async () => {
            const perfMarkerStub = sandbox.stub(Perf, "marker");
            const completion = new Deferred<ConnectionContracts.ConnectionCompleteParams>();
            const failure = new Error("Connection cancelled");

            const pending = connectionManager["awaitConnectionCompletion"](completion.promise);
            completion.reject(failure);

            let thrown: unknown;
            try {
                await pending;
            } catch (error) {
                thrown = error;
            }

            expect(thrown).to.equal(failure);
            expect(perfMarkerStub).to.have.been.calledOnceWith(
                "mssql.connection.failed",
                "instant",
                sinon.match({ error: true, reason: "cancelled" }),
            );
        });

        test("a resolved connection completion emits no failure marker", async () => {
            const perfMarkerStub = sandbox.stub(Perf, "marker");
            const completion = new Deferred<ConnectionContracts.ConnectionCompleteParams>();
            const params = {
                ownerUri: "file:///test.sql",
            } as ConnectionContracts.ConnectionCompleteParams;

            const pending = connectionManager["awaitConnectionCompletion"](completion.promise);
            completion.resolve(params);

            expect(await pending).to.equal(params);
            expect(perfMarkerStub).to.not.have.been.called;
        });

        test("publishes editor connection contexts as Uri values", () => {
            const executeCommandStub = sandbox.stub(vscode.commands, "executeCommand").resolves();
            const connectedUri = vscode.Uri.file("/home/user/My Scripts/connected.sql").toString();
            const connectingUri = "untitled:Untitled-1";
            const connected = new ConnectionInfo();
            connected.connectionId = "connection-id";
            connected.connecting = false;
            const connecting = new ConnectionInfo();
            connecting.connecting = true;

            connectionManager["addActiveConnection"](connectedUri, connected);
            connectionManager["addActiveConnection"](connectingUri, connecting);

            // VS Code maps Uri values, but not strings, to the window's URIs in remote windows.
            const uriContextValue = (expected: string[]) =>
                sinon.match(
                    (value: unknown) =>
                        Array.isArray(value) &&
                        value.every((uri) => uri instanceof vscode.Uri) &&
                        JSON.stringify(value.map((uri: vscode.Uri) => uri.toString())) ===
                            JSON.stringify(expected),
                    `Uri values ${expected.join(", ")}`,
                );
            expect(executeCommandStub).to.have.been.calledWith(
                "setContext",
                "mssql.connections",
                uriContextValue([connectedUri]),
            );
            expect(executeCommandStub).to.have.been.calledWith(
                "setContext",
                "mssql.connecting",
                uriContextValue([connectingUri]),
            );
        });
    });

    suite("Token request handling", () => {
        setup(() => {
            // Test the MSAL (non-VS-Code-accounts) path
            stubUseMsalEntraMfaAuthConfig(sandbox, true);
            connectionManager = createConnectionManager();
        });
        test("should return cached token when valid", async () => {
            const params: RequestSecurityTokenParams = {
                resource: "test-resource",
                provider: "",
                authority: "",
                scopes: [],
            };
            const cachedToken: IToken = {
                key: "cached-key",
                token: "cached-token",
                tokenType: "test",
                expiresOn: Date.now() / 1000 + 3600, // 1 hour from now
            };

            connectionManager["_keyVaultTokenCache"].set(JSON.stringify(params), cachedToken);

            const result = await connectionManager["handleSecurityTokenRequest"](params);

            expect(result).to.deep.equal(
                {
                    accountKey: cachedToken.key,
                    token: cachedToken.token,
                    expiresOn: cachedToken.expiresOn,
                },
                "Should return cached token",
            );
        });

        test("should return new token when no valid cached token exists", async () => {
            const params: RequestSecurityTokenParams = {
                resource: "test-resource",
                provider: "",
                authority: "",
                scopes: [],
            };

            // _accountStore is needed by the getAccounts and getTenants delegates
            const mockAccountStore = sandbox.createStubInstance(AccountStore);
            const mockAccount = {
                key: { id: "account-key", providerId: azureCloudProviderId },
                displayInfo: { name: "Test User", email: "test@contoso.com" },
                properties: { tenants: [] },
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
            } as any;
            mockAccountStore.getAccounts.resolves([mockAccount]);
            mockAccountStore.getAccount.resolves(mockAccount);
            connectionManager = createConnectionManager({ accountStore: mockAccountStore });
            connectionManager["_keyVaultTokenCache"].clear();

            // selectAccount and selectTenantId return string IDs in the new delegate-based flow
            connectionManager["selectAccount"] = sandbox.stub().resolves("account-key");
            connectionManager["selectTenantId"] = sandbox.stub().resolves("tenant-id");

            const stubbedAzureController = sandbox.createStubInstance(MsalAzureController);
            const token: IToken = {
                key: "new-key",
                token: "new-token",
                tokenType: "test",
                expiresOn: Date.now() / 1000 + 3600, // 1 hour from now
            };
            stubbedAzureController.getAccountSecurityToken.resolves(token);
            connectionManager.azureController = stubbedAzureController;

            const result = await connectionManager["handleSecurityTokenRequest"](params);

            expect(result).to.deep.equal(
                {
                    accountKey: "new-key",
                    token: "new-token",
                    expiresOn: token.expiresOn,
                },
                "Should return new token",
            );

            // verify new token is cached
            expect(
                connectionManager["_keyVaultTokenCache"].get(JSON.stringify(params)),
            ).to.deep.equal(token, "New token should be cached");
        });
    });

    suite("handleSecurityTokenRequest - VS Code accounts path", () => {
        let acquireTokenStub: sinon.SinonStub;

        setup(() => {
            stubUseMsalEntraMfaAuthConfig(sandbox, false);
            connectionManager = createConnectionManager();
            acquireTokenStub = sandbox.stub(
                vscodeEntraMfaUtils,
                "acquireTokenFromVscodeAccountForResource",
            );
        });

        test("Should acquire token for SQL when accountId is specified", async () => {
            const expiresOn = Math.floor(Date.now() / 1000) + 3600;
            acquireTokenStub.resolves({ token: { token: "vscode-token", expiresOn } });

            const params: RequestSecurityTokenParams = {
                accountId: "account-id",
                tenantId: "tenant-id",
                resource: "",
                provider: "",
                authority: "",
                scopes: [],
            };

            const result = await connectionManager["handleSecurityTokenRequest"](params);

            expect(result).to.deep.equal({
                accountKey: "account-id",
                token: "vscode-token",
                expiresOn,
            });
            expect(acquireTokenStub).to.have.been.calledWithMatch(
                publicAzureProviderSettings.settings.sqlResource.endpoint,
                "account-id",
                "tenant-id",
            );
        });

        test("Should acquire a token for the selected Dataverse organization", async () => {
            const expiresOn = Math.floor(Date.now() / 1000) + 3600;
            acquireTokenStub.resolves({ token: { token: "dataverse-token", expiresOn } });

            const params: RequestSecurityTokenParams = {
                accountId: "account-id",
                tenantId: "tenant-id",
                resource: "https://org6603e467.crm.dynamics.com/",
                dataverseHost: "org6603e467.crm.dynamics.com",
                provider: "",
                authority: "",
                scopes: [],
            };

            const result = await connectionManager["handleSecurityTokenRequest"](params);

            expect(result).to.deep.equal({
                accountKey: "account-id",
                token: "dataverse-token",
                expiresOn,
            });
            expect(acquireTokenStub).to.have.been.calledWithMatch(
                "https://org6603e467.crm.dynamics.com/",
                "account-id",
                "tenant-id",
            );
        });

        for (const [resource, dataverseHost] of [
            ["https://management.azure.com/", undefined],
            ["https://graph.microsoft.com/", "graph.microsoft.com"],
            ["https://vault.azure.net/", undefined],
            ["https://other.crm.dynamics.com/", "selected.crm.dynamics.com"],
            ["https://selected.crm.dynamics.com/", undefined],
        ]) {
            test(`rejects ${resource} with target ${dataverseHost} before calling the broker`, async () => {
                const result = await connectionManager["handleSecurityTokenRequest"]({
                    resource,
                    dataverseHost,
                    accountId: "account-id",
                    tenantId: "tenant-id",
                    authority: "",
                    provider: "Azure",
                    scopes: [],
                });
                expect(result).to.deep.equal({ accountKey: "", token: "", expiresOn: 0 });
                expect(acquireTokenStub).not.to.have.been.called;
            });
        }

        test("should return empty token on failure", async () => {
            acquireTokenStub.rejects(new Error("auth failed"));

            const params: RequestSecurityTokenParams = {
                accountId: "account-id",
                tenantId: "tenant-id",
                resource: "",
                provider: "",
                authority: "",
                scopes: [],
            };

            const result = await connectionManager["handleSecurityTokenRequest"](params);

            expect(result).to.deep.equal({ accountKey: "", token: "", expiresOn: 0 });
        });

        test("should acquire token using AKV resource when accountId is not specified", async () => {
            const expiresOn = Math.floor(Date.now() / 1000) + 3600;
            acquireTokenStub.resolves({
                token: { key: "akv-key", token: "akv-token", tokenType: "bearer", expiresOn },
            });
            sandbox.stub(azureHelpers.VsCodeAzureHelper, "getAccounts").resolves([]);
            connectionManager["selectAccount"] = sandbox.stub().resolves("account-id");
            connectionManager["selectTenantId"] = sandbox.stub().resolves("tenant-id");

            const params: RequestSecurityTokenParams = {
                accountId: undefined,
                tenantId: "",
                resource: "",
                provider: "",
                authority: "",
                scopes: [],
            };

            await connectionManager["handleSecurityTokenRequest"](params);

            expect(acquireTokenStub).to.have.been.calledWithMatch(
                publicAzureProviderSettings.settings.azureKeyVaultResource.endpoint,
                "account-id",
                "tenant-id",
            );
        });

        test("does not reuse a Key Vault token cached by a refresh in flight when the token cache was cleared", async () => {
            const expiresOn = Math.floor(Date.now() / 1000) + 3600;
            // Keeps the clear away from the real MSAL cache on disk.
            connectionManager.azureController = mockAzureController;
            acquireTokenStub.onFirstCall().callsFake(async () => {
                await connectionManager.onClearAzureTokenCache();
                return { token: { key: "akv-key", token: "pre-clear-token", expiresOn } };
            });
            acquireTokenStub.onSecondCall().resolves({
                token: { key: "akv-key", token: "post-clear-token", expiresOn },
            });
            sandbox.stub(azureHelpers.VsCodeAzureHelper, "getAccounts").resolves([]);
            connectionManager["selectAccount"] = sandbox.stub().resolves("account-id");
            connectionManager["selectTenantId"] = sandbox.stub().resolves("tenant-id");

            const params: RequestSecurityTokenParams = {
                accountId: undefined,
                tenantId: "",
                resource: "",
                provider: "",
                authority: "",
                scopes: [],
            };

            await connectionManager["handleSecurityTokenRequest"](params);
            const result = await connectionManager["handleSecurityTokenRequest"](params);

            expect(result.token).to.equal("post-clear-token");
            expect(acquireTokenStub).to.have.been.calledTwice;
        });
    });

    suite("should acquire token for AKV when accountId is not specified (MSAL)", () => {
        let sendNotificationStub: sinon.SinonStub;

        function invokeHandler(params: ConnectionContracts.RefreshTokenParams): Promise<void> {
            const handler = connectionManager.handleRefreshTokenNotification();
            handler(params);
            return new Promise((resolve) => setTimeout(resolve, 0));
        }

        function makeParams(
            overrides: Partial<ConnectionContracts.RefreshTokenParams> = {},
        ): ConnectionContracts.RefreshTokenParams {
            return {
                accountId: "account-id",
                tenantId: "tenant-id",
                uri: "file:///test.sql",
                provider: "Azure",
                resource: "SQL",
                ...overrides,
            };
        }

        setup(() => {
            stubUseMsalEntraMfaAuthConfig(sandbox, true);
            connectionManager = createConnectionManager();
            sendNotificationStub = mockServiceClient.sendNotification as sinon.SinonStub;
            sendNotificationStub.reset();
            connectionManager["client"] = mockServiceClient;
        });

        test("happy path: sends TokenRefreshedNotification with token and expiresOn", async () => {
            const expiresOn = Math.floor(Date.now() / 1000) + 3600;
            const mockAccount = {
                key: { id: "account-id", providerId: azureCloudProviderId },
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
            } as any;
            mockAccountStore.getAccount.resolves(mockAccount);
            mockAzureController.refreshAccessToken.resolves({
                token: "refreshed-token",
                expiresOn,
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
            } as any);
            connectionManager.azureController = mockAzureController;

            await invokeHandler(makeParams());

            expect(sendNotificationStub).to.have.been.calledOnce;
            const [, sentParams] = sendNotificationStub.firstCall.args;
            expect(sentParams).to.deep.equal({
                token: "refreshed-token",
                expiresOn,
                uri: "file:///test.sql",
            });
        });

        test("missing accountId: sends failure notification", async () => {
            await invokeHandler(makeParams({ accountId: undefined }));

            expect(sendNotificationStub).to.have.been.calledOnce;
            const [, sentParams] = sendNotificationStub.firstCall.args;
            expect(sentParams).to.deep.equal({
                token: "",
                expiresOn: 0,
                uri: "file:///test.sql",
            });
        });

        test("account not found: sends failure notification", async () => {
            mockAccountStore.getAccount.resolves(undefined);

            await invokeHandler(makeParams());

            expect(sendNotificationStub).to.have.been.calledOnce;
            const [, sentParams] = sendNotificationStub.firstCall.args;
            expect(sentParams).to.deep.equal({
                token: "",
                expiresOn: 0,
                uri: "file:///test.sql",
            });
        });

        test("refreshAccessToken returns nothing: sends failure notification", async () => {
            const mockAccount = {
                key: { id: "account-id", providerId: azureCloudProviderId },
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
            } as any;
            mockAccountStore.getAccount.resolves(mockAccount);
            mockAzureController.refreshAccessToken.resolves(undefined);
            connectionManager.azureController = mockAzureController;

            await invokeHandler(makeParams());

            expect(sendNotificationStub).to.have.been.calledOnce;
            const [, sentParams] = sendNotificationStub.firstCall.args;
            expect(sentParams).to.deep.equal({
                token: "",
                expiresOn: 0,
                uri: "file:///test.sql",
            });
        });

        test("unexpected exception: sends failure notification", async () => {
            const mockAccount = {
                key: { id: "account-id", providerId: azureCloudProviderId },
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
            } as any;
            mockAccountStore.getAccount.resolves(mockAccount);
            mockAzureController.refreshAccessToken.rejects(new Error("unexpected"));
            connectionManager.azureController = mockAzureController;

            await invokeHandler(makeParams());

            expect(sendNotificationStub).to.have.been.calledOnce;
            const [, sentParams] = sendNotificationStub.firstCall.args;
            expect(sentParams).to.deep.equal({
                token: "",
                expiresOn: 0,
                uri: "file:///test.sql",
            });
        });

        test("client unavailable: sends serviceClientUnavailable error event", async () => {
            const sendErrorEventStub = sandbox.stub(telemetry, "sendErrorEvent");

            const mockAccount = {
                key: { id: "account-id", providerId: azureCloudProviderId },
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
            } as any;
            mockAccountStore.getAccount.resolves(mockAccount);
            mockAzureController.refreshAccessToken.resolves({
                token: "refreshed-token",
                expiresOn: Math.floor(Date.now() / 1000) + 3600,
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
            } as any);
            connectionManager.azureController = mockAzureController;
            connectionManager["client"] = undefined; // no client

            await invokeHandler(makeParams());

            expect(sendErrorEventStub).to.have.been.calledWithMatch(
                TelemetryViews.ConnectionManager,
                TelemetryActions.RefreshTokenNotification,
                {
                    error: sinon.match.instanceOf(Error),
                    includeErrorMessage: true,
                    errorCode: "serviceClientUnavailable",
                    additionalProps: { useVscodeAccountsForEntraMFA: "false" },
                    additionalMeasurements: {
                        currentTimestamp: sinon.match.number,
                        refreshedTokenExpirationTimestamp: sinon.match.number,
                    },
                },
            );
            expect(sendNotificationStub).to.not.have.been.called;
        });

        test("getAccountSecurityToken is called with AKV resource", async () => {
            const expiresOn = Math.floor(Date.now() / 1000) + 3600;
            const mockAccount = {
                key: { id: "account-id", providerId: azureCloudProviderId },
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
            } as any;
            mockAccountStore.getAccounts.resolves([]);
            mockAccountStore.getAccount.resolves(mockAccount);
            const token: IToken = {
                key: "akv-key",
                token: "akv-token",
                tokenType: "bearer",
                expiresOn,
            };
            mockAzureController.getAccountSecurityToken.resolves(token);
            connectionManager.azureController = mockAzureController;
            connectionManager["selectAccount"] = sandbox.stub().resolves("account-id");
            connectionManager["selectTenantId"] = sandbox.stub().resolves("tenant-id");

            const params: RequestSecurityTokenParams = {
                accountId: undefined,
                tenantId: "",
                resource: "",
                provider: "",
                authority: "",
                scopes: [],
            };

            await connectionManager["handleSecurityTokenRequest"](params);

            expect(mockAzureController.getAccountSecurityToken).to.have.been.calledWithMatch(
                sinon.match.any,
                "tenant-id",

                publicAzureProviderSettings.settings.azureKeyVaultResource,
            );
        });
    });

    suite("handleRefreshTokenNotification - VS Code accounts path", () => {
        let sendNotificationStub: sinon.SinonStub;
        let acquireTokenStub: sinon.SinonStub;

        function invokeHandler(params: ConnectionContracts.RefreshTokenParams): Promise<void> {
            const handler = connectionManager.handleRefreshTokenNotification();
            handler(params);
            return new Promise((resolve) => setTimeout(resolve, 0));
        }

        function makeParams(
            overrides: Partial<ConnectionContracts.RefreshTokenParams> = {},
        ): ConnectionContracts.RefreshTokenParams {
            return {
                accountId: "account-id",
                tenantId: "tenant-id",
                uri: "file:///test.sql",
                provider: "Azure",
                resource: "SQL",
                ...overrides,
            };
        }

        setup(async () => {
            stubUseMsalEntraMfaAuthConfig(sandbox, false);
            connectionManager = createConnectionManager();
            acquireTokenStub = sandbox.stub(
                vscodeEntraMfaUtils,
                "acquireTokenFromVscodeAccountForResource",
            );
            sendNotificationStub = mockServiceClient.sendNotification as sinon.SinonStub;
            sendNotificationStub.reset();
            connectionManager["client"] = mockServiceClient;
            await connectionManager.initialized;
        });

        test("happy path: sends TokenRefreshedNotification with token and expiresOn", async () => {
            const expiresOn = Math.floor(Date.now() / 1000) + 3600;
            acquireTokenStub.resolves({ token: { token: "vscode-token", expiresOn } });

            await invokeHandler(makeParams());

            expect(sendNotificationStub).to.have.been.calledOnce;
            const [, sentParams] = sendNotificationStub.firstCall.args;
            expect(sentParams).to.deep.equal({
                token: "vscode-token",
                expiresOn,
                uri: "file:///test.sql",
            });
        });

        test("exception thrown: sends failure notification", async () => {
            acquireTokenStub.rejects(new Error("token error"));

            await invokeHandler(makeParams());

            expect(sendNotificationStub).to.have.been.calledOnce;
            const [, sentParams] = sendNotificationStub.firstCall.args;
            expect(sentParams).to.deep.equal({
                token: "",
                expiresOn: 0,
                uri: "file:///test.sql",
            });
        });
    });

    suite("refreshEntraTokenIfNeeded - self-managed auth", () => {
        let withProgressStub: sinon.SinonStub;

        const account = {
            key: { id: "account-1", providerId: azureCloudProviderId },
            displayInfo: {
                displayName: "Test User",
                email: "user@example.com",
                name: "Test User",
            },
            properties: {
                owningTenant: { id: "tenant-1" },
            },
        } as IAccount;

        function createAzureMfaConnectionInfo(overrides: Partial<IConnectionInfo> = {}) {
            return {
                server: "test-server",
                authenticationType: "AzureMFA",
                accountId: "account-1",
                tenantId: "tenant-1",
                azureAccountToken: "expired-token",
                expiresOn: Math.floor(Date.now() / 1000) - 1000, // default to expired token
                ...overrides,
            } as IConnectionInfo;
        }

        setup(async () => {
            // Test the MSAL (non-VS-Code-accounts) path
            stubUseMsalEntraMfaAuthConfig(sandbox, true);

            mockAccountStore = sandbox.createStubInstance(AccountStore);
            mockAzureController = sandbox.createStubInstance(MsalAzureController);
            connectionManager = createConnectionManager();
            connectionManager.azureController = mockAzureController;

            mockAccountStore.getAccount.resolves(account);

            withProgressStub = sandbox.stub(vscode.window, "withProgress").callsFake((_, task) =>
                task(
                    {} as vscode.Progress<{}>,
                    {
                        onCancellationRequested: () => ({ dispose: () => {} }),
                        isCancellationRequested: false,
                    } as vscode.CancellationToken,
                ),
            );
        });

        test("refreshes MSAL account cache and clears outbound SQL token fields", async () => {
            const connectionInfo = createAzureMfaConnectionInfo();
            await connectionManager.refreshEntraTokenIfNeeded(connectionInfo);

            expect(mockAzureController.refreshAccessToken).to.have.been.calledOnce;
            expect(mockAzureController.refreshAccessToken.firstCall.args[0]).to.equal(account);
            expect(mockAzureController.refreshAccessToken.firstCall.args[1]).to.equal(
                mockAccountStore,
            );
            expect(mockAzureController.refreshAccessToken.firstCall.args[2]).to.equal("tenant-1");
            expect(withProgressStub).to.not.have.been.called;
            expect(connectionInfo.user).to.equal("user@example.com");
            expect(connectionInfo.email).to.equal("user@example.com");
            expect(connectionInfo.azureAccountToken).to.be.undefined;
            expect(connectionInfo.expiresOn).to.be.undefined;
        });

        test("is a no-op for non-Azure MFA auth", async () => {
            const connectionInfo = createAzureMfaConnectionInfo({
                authenticationType: "SqlLogin",
            });

            await connectionManager.refreshEntraTokenIfNeeded(connectionInfo);

            expect(mockAccountStore.getAccount).to.not.have.been.called;
            expect(mockAzureController.refreshAccessToken).to.not.have.been.called;
            expect(withProgressStub).to.not.have.been.called;
        });

        test("onClearAzureTokenCache clears the MSAL token cache", async () => {
            await connectionManager.onClearAzureTokenCache();

            expect(mockAzureController.clearTokenCache).to.have.been.calledOnce;
        });
    });

    suite("refreshEntraTokenIfNeeded - VS Code accounts path", () => {
        let acquireTokenStub: sinon.SinonStub;

        const expiresOn = Math.floor(Date.now() / 1000) + 3600;

        setup(() => {
            stubUseMsalEntraMfaAuthConfig(sandbox, false);
            mockAzureController = sandbox.createStubInstance(MsalAzureController);
            connectionManager = createConnectionManager();
            connectionManager.azureController = mockAzureController;
            acquireTokenStub = sandbox
                .stub(vscodeEntraMfaUtils, "acquireTokenFromVscodeAccountForResource")
                .resolves({
                    account: { id: "account-1", label: "Test User" },
                    session: { account: { label: "user@example.com" } },
                    tenantId: "tenant-1",
                    token: { token: "refreshed-token", expiresOn },
                } as unknown as vscodeEntraMfaUtils.VscodeEntraSqlTokenInfo);
        });

        test("refreshes an unexpired token cached before the token cache was cleared", async () => {
            const connectionInfo = {
                server: "test-server",
                authenticationType: "AzureMFA",
                accountId: "account-1",
                tenantId: "tenant-1",
                azureAccountToken: "cached-token",
                expiresOn,
            } as IConnectionInfo;
            connectionManager["_keyVaultTokenCache"].set("key-vault-request", {
                key: "account-1",
                token: "key-vault-token",
                tokenType: "Bearer",
                expiresOn,
            });

            await connectionManager.onClearAzureTokenCache();
            await connectionManager.refreshEntraTokenIfNeeded(connectionInfo);

            expect(connectionManager["_keyVaultTokenCache"].size).to.equal(0);
            expect(acquireTokenStub).to.have.been.calledOnce;
            expect(connectionInfo.azureAccountToken).to.equal("refreshed-token");
        });
    });

    suite("prepareConnectionInfo", () => {
        let mockConnectionStore: sinon.SinonStubbedInstance<ConnectionStore>;
        let mockConnectionUI: sinon.SinonStubbedInstance<ConnectionUI>;
        let mockAccountStore: sinon.SinonStubbedInstance<AccountStore>;
        let mockAzureController: sinon.SinonStubbedInstance<AzureController>;
        let testConnectionManager: ConnectionManager;
        let handlePasswordBasedCredentialsStub: sinon.SinonStub;
        let refreshEntraTokenIfNeededStub: sinon.SinonStub;

        setup(async () => {
            mockConnectionStore = sandbox.createStubInstance(ConnectionStore);
            mockConnectionUI = sandbox.createStubInstance(ConnectionUI);
            mockAccountStore = sandbox.createStubInstance(AccountStore);
            mockAzureController = sandbox.createStubInstance(AzureController);

            const initializedDeferred = new Deferred<void>();
            initializedDeferred.resolve();
            Object.defineProperty(mockConnectionStore, "initialized", {
                get: () => initializedDeferred,
            });
            mockConnectionStore.readAllConnections.resolves([]);
            mockConnectionStore.readAllConnectionGroups.resolves([]);

            const mockPrompter = sandbox.createStubInstance(TestPrompter);

            // Create a new connection manager instance for this test suite
            testConnectionManager = createConnectionManager({
                prompter: mockPrompter,
                connectionStore: mockConnectionStore,
                connectionUI: mockConnectionUI,
                accountStore: mockAccountStore,
            });

            testConnectionManager.azureController = mockAzureController;

            // Setup default behaviors
            mockConnectionStore.lookupPassword.resolves("");
            handlePasswordBasedCredentialsStub = sandbox
                .stub(testConnectionManager, "handlePasswordBasedCredentials")
                .resolves(true);
            refreshEntraTokenIfNeededStub = sandbox
                .stub(testConnectionManager, "refreshEntraTokenIfNeeded")
                .resolves();
            await testConnectionManager.initialized;
        });

        teardown(() => {
            sandbox.restore();
        });

        test("should throw error when neither server nor connectionString is provided", async () => {
            const mockConnectionInfo = {
                database: "testDB",
                authenticationType: "SqlLogin",
                user: "testUser",
                password: "testPass",
            } as unknown as IConnectionInfo;

            try {
                await testConnectionManager.prepareConnectionInfo(mockConnectionInfo);
                expect.fail("Should have thrown an error");
            } catch (error) {
                expect(error.message).to.contain("Server name not set");
            }
        });

        test("should handle Entra/Azure MFA authentication", async () => {
            const mockConnectionInfo = {
                server: "testServer",
                database: "testDB",
                authenticationType: "AzureMFA",
                user: "testUser",
            } as unknown as IConnectionInfo;

            const result = await testConnectionManager.prepareConnectionInfo(mockConnectionInfo);

            expect(result).to.exist;
            expect(refreshEntraTokenIfNeededStub).to.have.been.calledOnceWith(mockConnectionInfo);
            expect(handlePasswordBasedCredentialsStub).to.have.been.calledOnceWith(
                mockConnectionInfo,
            );
        });

        test("should throw error when password handling fails", async () => {
            handlePasswordBasedCredentialsStub.resolves(false);

            const mockConnectionInfo = {
                server: "testServer",
                database: "testDB",
                authenticationType: "SqlLogin",
                user: "testUser",
                password: "testPass",
            } as unknown as IConnectionInfo;

            try {
                await testConnectionManager.prepareConnectionInfo(mockConnectionInfo);
                expect.fail("Should have thrown an error");
            } catch (error) {
                expect(error.message).to.contain("Cannot connect");
            }
        });

        test("should clear Azure account token for Integrated authentication", async () => {
            const mockConnectionInfo = {
                server: "testServer",
                database: "testDB",
                authenticationType: "Integrated",
                user: "",
                password: "",
                email: "",
                accountId: "",
                tenantId: "",
                azureAccountToken: "some-token",
            } as unknown as IConnectionInfo;

            const result = await testConnectionManager.prepareConnectionInfo(mockConnectionInfo);

            expect(result.azureAccountToken).to.be.undefined;
            expect(result.server).to.equal("testServer");
        });

        test("should handle SQL Login authentication successfully", async () => {
            const mockConnectionInfo = {
                server: "testServer",
                database: "testDB",
                authenticationType: "SqlLogin",
                user: "testUser",
                password: "testPass",
                email: "",
                accountId: "",
                tenantId: "",
            } as unknown as IConnectionInfo;

            const result = await testConnectionManager.prepareConnectionInfo(mockConnectionInfo);

            expect(result).to.exist;
            expect(result.server).to.equal("testServer");
            expect(result.user).to.equal("testUser");
            expect(handlePasswordBasedCredentialsStub).to.have.been.calledOnceWith(
                mockConnectionInfo,
            );
        });

        test("should preserve other properties while processing", async () => {
            const mockConnectionInfo = {
                server: "testServer",
                database: "testDB",
                port: 1433,
                authenticationType: "SqlLogin",
                user: "testUser",
                password: "testPass",
                email: "test@example.com",
                accountId: "account123",
                tenantId: "tenant456",
                options: { encrypt: true },
            } as unknown as IConnectionInfo;

            const result = await testConnectionManager.prepareConnectionInfo(mockConnectionInfo);

            expect(result.server).to.equal("testServer");
            expect(result.database).to.equal("testDB");
            expect(result.port).to.equal(1433);
            expect(result.email).to.equal("test@example.com");
            expect(result.accountId).to.equal("account123");
            expect(result.tenantId).to.equal("tenant456");
        });
    });

    suite("handlePasswordBasedCredentials", () => {
        let mockConnectionStore: sinon.SinonStubbedInstance<ConnectionStore>;
        let mockConnectionUI: sinon.SinonStubbedInstance<ConnectionUI>;
        let testConnectionManager: ConnectionManager;

        setup(async () => {
            mockConnectionStore = sandbox.createStubInstance(ConnectionStore);
            mockConnectionUI = sandbox.createStubInstance(ConnectionUI);

            const initializedDeferred = new Deferred<void>();
            initializedDeferred.resolve();
            Object.defineProperty(mockConnectionStore, "initialized", {
                get: () => initializedDeferred,
            });
            mockConnectionStore.readAllConnections.resolves([]);
            mockConnectionStore.readAllConnectionGroups.resolves([]);

            const mockPrompter = sandbox.createStubInstance(TestPrompter);

            testConnectionManager = createConnectionManager({
                prompter: mockPrompter,
                connectionStore: mockConnectionStore,
                connectionUI: mockConnectionUI,
            });
        });

        teardown(() => {
            sandbox.restore();
        });

        test("skips lookup and prompt when emptyPasswordInput is already set", async () => {
            const creds = {
                server: "testServer",
                authenticationType: "SqlLogin",
                password: "",
                emptyPasswordInput: true,
            } as unknown as IConnectionProfile;

            mockConnectionStore.lookupPassword.resolves("should-not-be-used");
            mockConnectionUI.promptForPassword.resolves("should-not-be-used");

            const result = await testConnectionManager.handlePasswordBasedCredentials(creds);

            expect(result).to.be.true;
            expect(mockConnectionStore.lookupPassword).to.not.have.been.called;
            expect(mockConnectionUI.promptForPassword).to.not.have.been.called;
            expect(creds.password).to.equal("");
        });

        test("prompts once, allows empty password, and sets flag", async () => {
            const creds = {
                server: "testServer",
                authenticationType: "SqlLogin",
                password: "",
                azureAccountToken: "token",
                emptyPasswordInput: false,
            } as unknown as IConnectionProfile;

            mockConnectionStore.lookupPassword.resolves(undefined);
            mockConnectionUI.promptForPassword.resolves("");

            const result = await testConnectionManager.handlePasswordBasedCredentials(creds);

            expect(result).to.be.true;
            expect(mockConnectionStore.lookupPassword).to.have.been.calledOnce;
            expect(mockConnectionUI.promptForPassword).to.have.been.calledOnce;
            expect(creds.emptyPasswordInput).to.be.true;
            expect(creds.password).to.equal("");
            expect(creds.azureAccountToken).to.be.undefined;
        });
    });

    suite("Retry while a local SQL Server starts", () => {
        const uri = "file:///starting.sql";
        const startingResult = {
            errorMessage:
                "An error occurred during the pre-login handshake. (provider: TCP Provider)",
        };
        let manager: ConnectionManager;
        /** The results of the connection attempts, in order. The last one repeats. */
        let results: { connectionId?: string; errorMessage?: string }[];
        let connectRequests: number;

        setup(async () => {
            sandbox.stub(vscode.commands, "executeCommand").resolves();
            manager = createConnectionManager({});
            await manager.initialized;
            sandbox.stub(manager, "prepareConnectionInfo").callsFake(async (info) => info);
            sandbox.stub(manager as any, "handleConnectionSuccess").resolves();
            connectRequests = 0;
            mockServiceClient.sendRequest.callsFake((async (type: unknown) => {
                if (type === ConnectionContracts.ConnectionRequest.type) {
                    const result = results[Math.min(connectRequests++, results.length - 1)];
                    setTimeout(() =>
                        manager["_uriToConnectionCompleteParamsMap"]
                            .get(uri)
                            ?.resolve({ serverInfo: {}, ...result } as any),
                    );
                    return true;
                }
                return false;
            }) as any);
        });

        const connect = (
            server: string,
            startupRetry = new SqlStartupRetry({ server } as any, 5),
        ) => manager.connect(uri, { server } as any, { shouldHandleErrors: false, startupRetry });

        test("connects once the server is ready", async () => {
            results = [startingResult, startingResult, { connectionId: "1" }];

            expect(await connect("localhost")).to.be.true;
            expect(connectRequests).to.equal(3);
        });

        test("does not retry a remote server or another error", async () => {
            results = [startingResult];
            expect(await connect("example.com")).to.be.false;
            expect(connectRequests).to.equal(1);

            results = [{ errorMessage: "Login failed for user 'sa'." }];
            expect(await connect("localhost")).to.be.false;
            expect(connectRequests).to.equal(2);
        });

        test("reports the error when the server does not start in time", async () => {
            results = [startingResult];
            const retry = new SqlStartupRetry(
                { server: "localhost", connectTimeout: 0.05 } as any,
                5,
            );

            expect(await connect("localhost", retry)).to.be.false;
            expect(connectRequests).to.be.greaterThan(1);
            expect(manager.getConnectionInfo(uri).errorMessage).to.equal(
                startingResult.errorMessage,
            );
        });

        test("can be cancelled between two tries", async () => {
            results = [startingResult];
            sandbox.stub(Utils, "getActiveTextEditorUri").returns(uri);
            const retry = new SqlStartupRetry({ server: "localhost" } as any, 50);
            const waiting = sandbox.spy(retry, "wait");
            const connection = connect("localhost", retry).then(
                () => undefined,
                (error: Error) => error,
            );
            while (!waiting.called) {
                await new Promise((resolve) => setTimeout(resolve, 1));
            }
            expect(manager.isConnecting(uri)).to.be.true;

            await manager.cancelConnect();

            expect((await connection)?.message).to.equal("Connection cancelled");
            expect(connectRequests).to.equal(1);
            expect(manager.isConnecting(uri)).to.be.false;
        });
    });

    suite("Serverless pause-aware retry helpers", () => {
        let testConnectionManager: ConnectionManager;

        setup(() => {
            const mockPrompter = sandbox.createStubInstance(TestPrompter);
            testConnectionManager = createConnectionManager({
                prompter: mockPrompter,
            });
        });

        teardown(() => {
            sandbox.restore();
        });

        const azureMfaUserDbConnection = (): IConnectionInfo =>
            ({
                server: "test.database.windows.net",
                database: "userDb",
                authenticationType: Constants.azureMfa,
                accountId: "account-1",
            }) as IConnectionInfo;

        suite("isServerlessWakeRetryableTimeout", () => {
            test("returns false for a null/undefined error", () => {
                expect(testConnectionManager.isServerlessWakeRetryableTimeout(undefined as any)).to
                    .be.false;
            });

            test("returns true for the OE expand timeout error code", () => {
                expect(
                    testConnectionManager.isServerlessWakeRetryableTimeout({
                        errorCode: Constants.oeExpandTimeoutErrorCode,
                    }),
                ).to.be.true;
            });

            test("returns true for the OE create-session timeout error code", () => {
                expect(
                    testConnectionManager.isServerlessWakeRetryableTimeout({
                        errorCode: Constants.oeCreateSessionTimeoutErrorCode,
                    }),
                ).to.be.true;
            });

            test("returns true for the SqlClient connection-timeout error number", () => {
                expect(
                    testConnectionManager.isServerlessWakeRetryableTimeout({
                        errorNumber: Constants.errorConnectionTimeout,
                    }),
                ).to.be.true;
            });

            test("returns false for unrelated error codes/numbers", () => {
                expect(
                    testConnectionManager.isServerlessWakeRetryableTimeout({
                        errorCode: "SOME_OTHER_CODE",
                        errorNumber: 18456,
                        errorMessage: "Login failed",
                    }),
                ).to.be.false;
            });
        });

        suite("shouldRetryForPausedServerlessDatabase", () => {
            test("returns false once the retry budget is exhausted", async () => {
                const result = await testConnectionManager.shouldRetryForPausedServerlessDatabase(
                    azureMfaUserDbConnection(),
                    serverlessWakeMaxRetryAttempts + 1, // exceeds the allowed number of attempts
                    Promise.resolve("Paused"),
                );
                expect(result).to.be.false;
            });

            test("returns false when the connection is not eligible for a pause check", async () => {
                const notAzure = {
                    server: "localhost",
                    database: "userDb",
                    authenticationType: Constants.azureMfa,
                } as IConnectionInfo;

                const result = await testConnectionManager.shouldRetryForPausedServerlessDatabase(
                    notAzure,
                    1,
                    Promise.resolve("Paused"),
                );
                expect(result).to.be.false;
            });

            test("returns false when the status check reports UnableToCheck", async () => {
                const result = await testConnectionManager.shouldRetryForPausedServerlessDatabase(
                    azureMfaUserDbConnection(),
                    1,
                    Promise.resolve("UnableToCheck"),
                );
                expect(result).to.be.false;
            });

            test("returns false when the database is online (not a waking status)", async () => {
                const result = await testConnectionManager.shouldRetryForPausedServerlessDatabase(
                    azureMfaUserDbConnection(),
                    1,
                    Promise.resolve("Online"),
                );
                expect(result).to.be.false;
            });

            test("returns false immediately when the status check hasn't resolved before the timeout", async () => {
                // A never-resolving promise simulates an ARM check still in flight when the
                // connection attempt has already timed out. The method must not wait for it.
                const neverResolves = new Promise<azureHelpers.AzureSqlDatabaseStatus>(() => {});

                const result = await testConnectionManager.shouldRetryForPausedServerlessDatabase(
                    azureMfaUserDbConnection(),
                    1,
                    neverResolves,
                );
                expect(result).to.be.false;
            });

            test("returns true when eligible, within budget, and the database reports a status", async () => {
                const result = await testConnectionManager.shouldRetryForPausedServerlessDatabase(
                    azureMfaUserDbConnection(),
                    1,
                    Promise.resolve("Resuming"),
                );
                expect(result).to.be.true;
            });

            test("honors the databaseName override for eligibility", async () => {
                // Connection targets master (not checkable), but the override targets a user db.
                const connectionOnMaster = {
                    server: "test.database.windows.net",
                    database: "master",
                    authenticationType: Constants.azureMfa,
                    accountId: "account-1",
                } as IConnectionInfo;

                const result = await testConnectionManager.shouldRetryForPausedServerlessDatabase(
                    connectionOnMaster,
                    1,
                    Promise.resolve("Pausing"),
                    "userDb",
                );
                expect(result).to.be.true;
            });
        });
    });
});
