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
    CLEAR_TOKEN_CACHE,
    ConnectionDialogWebviewController,
    OPEN_KERBEROS_HELP,
} from "../../src/connectionconfig/connectionDialogWebviewController";
import {
    Common as CommonLoc,
    ConnectionDialog as Loc,
    Connection as ConnectionLoc,
} from "../../src/constants/locConstants";
import MainController from "../../src/controllers/mainController";
import { ObjectExplorerProvider } from "../../src/objectExplorer/objectExplorerProvider";
import {
    AddFirewallRuleDialogProps,
    AuthenticationType,
    ConnectionInputMode,
    ConnectionStringDialogProps,
    IConnectionDialogProfile,
} from "../../src/sharedInterfaces/connectionDialog";
import { ApiStatus } from "../../src/sharedInterfaces/webview";
import ConnectionManager, {
    ConnectionInfo,
    SqlConnectionErrorType,
} from "../../src/controllers/connectionManager";
import * as ConnectionManagerModule from "../../src/controllers/connectionManager";
import { ConnectionStore } from "../../src/models/connectionStore";
import { ConnectionUI } from "../../src/views/connectionUI";
import {
    CredentialsQuickPickItemType,
    IConnectionGroup,
    IConnectionProfileWithSource,
} from "../../src/models/interfaces";
import { AzureAccountService } from "../../src/services/azureAccountService";
import { ConnectionDetails, IAccount, IConnectionInfo } from "vscode-mssql";
import SqlToolsServerClient from "../../src/languageservice/serviceclient";
import { VSCodeAzureSubscriptionProvider } from "@microsoft/vscode-azext-azureauth";
import {
    initializeIconUtils,
    observeWebviewReady,
    stubGetCapabilitiesRequest,
    stubInstantiationService,
    stubMessageBoxes,
    stubTelemetry,
    stubUseMsalEntraMfaAuthConfig,
    stubUserSurvey,
} from "./utils";
import {
    stubVscodeAzureSignIn,
    mockAccounts,
    stubVscodeAzureHelperGetAccounts,
    stubVscodeAzureTenantsForAccount,
    mockServerName,
    mockUserName,
    mockTenants,
} from "./azureHelperStubs";
import * as AzureHelpers from "../../src/connectionconfig/azureHelpers";
import { CreateSessionResponse } from "../../src/models/contracts/objectExplorer/createSessionRequest";
import { TreeNodeInfo } from "../../src/objectExplorer/nodes/treeNodeInfo";
import { ConnectionConfig } from "../../src/connectionconfig/connectionconfig";
import { multiple_matching_tokens_error } from "../../src/azure/constants";
import { MsalAzureController } from "../../src/azure/msal/msalAzureController";
import { errorPasswordExpired, Links } from "../../src/constants/constants";
import { FirewallRuleSpec } from "../../src/sharedInterfaces/firewallRule";
import { FirewallService } from "../../src/firewall/firewallService";
import { AddFirewallRuleState } from "../../src/sharedInterfaces/addFirewallRule";
import { deepClone } from "../../src/models/utils";
import { Deferred } from "../../src/protocol";
import * as AzureUtils from "../../src/azure/utils";

chai.use(sinonChai);

suite("ConnectionDialogWebviewController Tests", () => {
    let sandbox: sinon.SinonSandbox;

    let controller: ConnectionDialogWebviewController;
    let mockContext: vscode.ExtensionContext;
    let messageBoxes: ReturnType<typeof stubMessageBoxes>;
    let mainController: MainController;
    let connectionManager: sinon.SinonStubbedInstance<ConnectionManager>;
    let connectionStore: sinon.SinonStubbedInstance<ConnectionStore>;
    let connectionConfig: sinon.SinonStubbedInstance<ConnectionConfig>;
    let connectionUi: sinon.SinonStubbedInstance<ConnectionUI>;
    let mockObjectExplorerProvider: sinon.SinonStubbedInstance<ObjectExplorerProvider>;
    let azureAccountService: sinon.SinonStubbedInstance<AzureAccountService>;
    let serviceClientMock: sinon.SinonStubbedInstance<SqlToolsServerClient>;
    let loadVscodeEntraDataAsyncStub: sinon.SinonStub;

    const testMruConnection = {
        profileSource: CredentialsQuickPickItemType.Mru,
        server: "MruServer",
        database: "MruDatabase",
    } as IConnectionProfileWithSource;

    const testSavedConnection = {
        profileSource: CredentialsQuickPickItemType.Profile,
        server: "SavedServer",
        database: "SavedDatabase",
        groupId: ConnectionConfig.ROOT_GROUP_ID,
    } as IConnectionProfileWithSource;

    setup(async () => {
        sandbox = sinon.createSandbox();
        initializeIconUtils();

        const globalState = {
            get: sandbox.stub().callsFake((_key, defaultValue) => defaultValue),
        } as unknown as vscode.Memento;

        mockContext = {
            extensionUri: vscode.Uri.parse("file://fakePath"),
            extensionPath: "fakePath",
            subscriptions: [],
            globalState,
        } as unknown as vscode.ExtensionContext;
        messageBoxes = stubMessageBoxes(sandbox);
        mockObjectExplorerProvider = sandbox.createStubInstance(ObjectExplorerProvider);

        connectionManager = sandbox.createStubInstance(ConnectionManager);
        connectionStore = sandbox.createStubInstance(ConnectionStore);
        connectionConfig = sandbox.createStubInstance(ConnectionConfig);
        connectionUi = sandbox.createStubInstance(ConnectionUI);
        azureAccountService = sandbox.createStubInstance(AzureAccountService);
        serviceClientMock = stubGetCapabilitiesRequest(sandbox);

        sandbox.stub(connectionStore, "connectionConfig").get(() => connectionConfig);
        sandbox.stub(connectionManager, "connectionStore").get(() => connectionStore);
        sandbox.stub(connectionManager, "connectionUI").get(() => connectionUi);
        sandbox.stub(connectionManager, "client").get(() => serviceClientMock);

        connectionConfig.getGroupById.resolves({
            id: ConnectionConfig.ROOT_GROUP_ID,
            name: ConnectionConfig.ROOT_GROUP_ID,
            configSource: vscode.ConfigurationTarget.Global,
        } as IConnectionGroup);

        connectionStore.getMaxRecentConnectionsCount.returns(5);
        connectionStore.readAllConnections.resolves([testMruConnection, testSavedConnection]);
        connectionStore.readAllConnectionGroups.resolves([
            {
                id: ConnectionConfig.ROOT_GROUP_ID,
                name: ConnectionConfig.ROOT_GROUP_ID,
                configSource: vscode.ConfigurationTarget.Global,
            },
        ]);

        azureAccountService.getAccounts.resolves([
            {
                displayInfo: {
                    displayName: "Test Display Name",
                    userId: "TestUserId",
                },
                key: {
                    id: "TestUserId",
                },
            } as IAccount,
        ]);

        mainController = new MainController(
            mockContext,
            stubInstantiationService(sandbox),
            connectionManager,
        );

        sandbox.stub(vscode.commands, "registerCommand");
        sandbox.stub(vscode.window, "registerWebviewViewProvider");

        mainController.azureAccountService = azureAccountService;
        await mainController["initializeObjectExplorer"](mockObjectExplorerProvider);

        // Neutralize the constructor's fire-and-forget background VS Code Entra data load so it
        // does not call updateState after the controller is disposed.
        // Tests that use the real method restore this stub first.
        loadVscodeEntraDataAsyncStub = sandbox
            .stub(ConnectionDialogWebviewController.prototype, "loadVscodeEntraDataAsync")
            .resolves();

        controller = new ConnectionDialogWebviewController(
            mockContext,
            mainController,
            mockObjectExplorerProvider,
            undefined /* connection to edit */,
        );

        observeWebviewReady(controller);
        await controller.initialized;
    });

    teardown(() => {
        sandbox.restore();
    });

    suite("Initialization", () => {
        test("should initialize correctly for new connection", async () => {
            const expectedInitialFormState = {
                authenticationType: "SqlLogin",
                connectTimeout: 30,
                commandTimeout: 30,
                applicationName: "vscode-mssql",
                applicationIntent: "ReadWrite",
                database: "",
                encrypt: "Mandatory",
                server: "",
                password: "",
                user: "",
                groupId: ConnectionConfig.ROOT_GROUP_ID,
            };

            expect(controller.state.formState).to.deep.equal(
                expectedInitialFormState,
                "Initial form state is incorrect",
            );

            expect(controller.state.formMessage).to.deep.equal(
                undefined,
                "Should be no error in the initial state",
            );

            expect(controller.state.connectionStatus).to.equal(
                ApiStatus.NotStarted,
                "Connection status should be NotStarted",
            );

            expect(controller.state.azureAccounts).to.be.empty;

            expect(controller.state.loadingAzureAccountsStatus).to.equal(
                ApiStatus.NotStarted,
                "Azure account load status should be NotStarted",
            );

            expect(controller.state.azureSubscriptionsLoadStatus.status).to.equal(
                ApiStatus.NotStarted,
                "Azure subscription load status should be NotStarted",
            );

            expect(controller.state.formComponents).to.contains.all.keys(["server", "user"]);

            expect(controller.state.formComponents).to.contains.all.keys([
                "profileName",
                "savePassword",
                "accountId",
                "tenantId",
                "connectionString",
            ]);

            expect(controller.state.connectionComponents.mainOptions).to.deep.equal([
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
            ]);

            expect(controller.state.selectedInputMode).to.equal(ConnectionInputMode.Parameters);
            expect(controller.state.isEditingConnection).to.be.false;
            expect(controller.state.editingConnectionDisplayName).to.be.undefined;
            expect(controller.state.savedConnections).to.have.lengthOf(1);
            expect(controller.state.savedConnections[0]).to.deep.include(testSavedConnection);

            expect(controller.state.recentConnections).to.have.lengthOf(1);
            expect(controller.state.recentConnections).to.deep.include(testMruConnection);
            expect(connectionStore.readAllConnections).to.have.been.calledWith(true, 5);
            expect(
                controller.state.readyToConnect,
                "Incomplete connection dialog should not be ready to connect",
            ).to.be.false;
        });

        suite("Configuration location", () => {
            test("new connection inherits its workspace parent location", async () => {
                connectionConfig.getGroupById.resetBehavior();
                connectionConfig.getGroupById.returns({
                    id: "workspace-parent",
                    name: "Workspace Parent",
                    parentId: ConnectionConfig.ROOT_GROUP_ID,
                    configSource: vscode.ConfigurationTarget.Workspace,
                });

                const preparedConnection = await controller["prepareConnectionForSave"]({
                    server: "test-server",
                    authenticationType: AuthenticationType.Integrated,
                    groupId: "workspace-parent",
                } as IConnectionDialogProfile);

                expect((preparedConnection as IConnectionProfileWithSource).configSource).to.equal(
                    vscode.ConfigurationTarget.Workspace,
                );
                expect((preparedConnection as IConnectionProfileWithSource).workspaceFolderUri).to
                    .be.undefined;
            });

            test("new connection inherits its workspace folder parent location", async () => {
                const workspaceFolderUri = vscode.Uri.file("/workspace/folder").toString();
                connectionConfig.getGroupById.resetBehavior();
                connectionConfig.getGroupById.returns({
                    id: "folder-parent",
                    name: "Folder Parent",
                    parentId: ConnectionConfig.ROOT_GROUP_ID,
                    configSource: vscode.ConfigurationTarget.WorkspaceFolder,
                    workspaceFolderUri,
                });

                const preparedConnection = await controller["prepareConnectionForSave"]({
                    server: "test-server",
                    authenticationType: AuthenticationType.Integrated,
                    groupId: "folder-parent",
                } as IConnectionDialogProfile);

                expect((preparedConnection as IConnectionProfileWithSource).configSource).to.equal(
                    vscode.ConfigurationTarget.WorkspaceFolder,
                );
                expect(
                    (preparedConnection as IConnectionProfileWithSource).workspaceFolderUri,
                ).to.equal(workspaceFolderUri);
            });
        });

        test("should hide the recent profile name when the saved profile database differs", async () => {
            const sharedSavedConnection = {
                id: "shared-profile-id",
                profileName: "Shared Profile",
                profileSource: CredentialsQuickPickItemType.Profile,
                server: "SharedServer",
                database: "SavedDatabase",
                groupId: ConnectionConfig.ROOT_GROUP_ID,
            } as IConnectionProfileWithSource;
            const sharedRecentConnection = {
                id: "shared-profile-id",
                profileName: "Shared Profile",
                profileSource: CredentialsQuickPickItemType.Mru,
                server: "SharedServer",
                database: "RecentDatabase",
            } as IConnectionProfileWithSource;

            connectionStore.readAllConnections.resolves([
                sharedRecentConnection,
                sharedSavedConnection,
            ]);

            controller = new ConnectionDialogWebviewController(
                mockContext,
                mainController,
                mockObjectExplorerProvider,
                undefined,
            );
            observeWebviewReady(controller);
            await controller.initialized;

            expect(controller.state.recentConnections).to.have.lengthOf(1);
            expect(controller.state.recentConnections[0].profileName).to.be.undefined;
            expect(controller.state.savedConnections[0].profileName).to.equal("Shared Profile");
        });

        test("should keep the recent profile name when one database is empty and the other is master", async () => {
            const sharedSavedConnection = {
                id: "shared-profile-id",
                profileName: "Shared Profile",
                profileSource: CredentialsQuickPickItemType.Profile,
                server: "SharedServer",
                database: "master",
                groupId: ConnectionConfig.ROOT_GROUP_ID,
            } as IConnectionProfileWithSource;
            const sharedRecentConnection = {
                id: "shared-profile-id",
                profileName: "Shared Profile",
                profileSource: CredentialsQuickPickItemType.Mru,
                server: "SharedServer",
                database: "",
            } as IConnectionProfileWithSource;

            connectionStore.readAllConnections.resolves([
                sharedRecentConnection,
                sharedSavedConnection,
            ]);

            controller = new ConnectionDialogWebviewController(
                mockContext,
                mainController,
                mockObjectExplorerProvider,
                undefined,
            );
            observeWebviewReady(controller);
            await controller.initialized;

            expect(controller.state.recentConnections).to.have.lengthOf(1);
            expect(controller.state.recentConnections[0].profileName).to.equal("Shared Profile");
        });

        test("should keep the recent profile name when ids are missing and only the profile name matches", async () => {
            const sharedSavedConnection = {
                profileName: "Shared Profile",
                profileSource: CredentialsQuickPickItemType.Profile,
                server: "SavedServer",
                database: "SavedDatabase",
                authenticationType: AuthenticationType.AzureMFA,
                accountId: "saved-account-id",
                groupId: ConnectionConfig.ROOT_GROUP_ID,
            } as IConnectionProfileWithSource;
            const sharedRecentConnection = {
                profileName: "Shared Profile",
                profileSource: CredentialsQuickPickItemType.Mru,
                server: "RecentServer",
                database: "RecentDatabase",
                authenticationType: AuthenticationType.AzureMFA,
                accountId: "recent-account-id",
            } as IConnectionProfileWithSource;

            connectionStore.readAllConnections.resolves([
                sharedRecentConnection,
                sharedSavedConnection,
            ]);

            controller = new ConnectionDialogWebviewController(
                mockContext,
                mainController,
                mockObjectExplorerProvider,
                undefined,
            );
            observeWebviewReady(controller);
            await controller.initialized;

            expect(controller.state.recentConnections).to.have.lengthOf(1);
            expect(controller.state.recentConnections[0].profileName).to.equal("Shared Profile");
        });

        test("should hide the recent profile name when ids are missing and the core identity matches", async () => {
            const sharedSavedConnection = {
                profileName: "Shared Profile",
                profileSource: CredentialsQuickPickItemType.Profile,
                server: "SharedServer",
                database: "SavedDatabase",
                authenticationType: AuthenticationType.AzureMFA,
                accountId: "user@example.com",
                groupId: ConnectionConfig.ROOT_GROUP_ID,
            } as IConnectionProfileWithSource;
            const sharedRecentConnection = {
                profileName: "Shared Profile",
                profileSource: CredentialsQuickPickItemType.Mru,
                server: "SharedServer",
                database: "RecentDatabase",
                authenticationType: AuthenticationType.AzureMFA,
                accountId: "user@example.com.tenant-id",
            } as IConnectionProfileWithSource;

            connectionStore.readAllConnections.resolves([
                sharedRecentConnection,
                sharedSavedConnection,
            ]);

            controller = new ConnectionDialogWebviewController(
                mockContext,
                mainController,
                mockObjectExplorerProvider,
                undefined,
            );
            observeWebviewReady(controller);
            await controller.initialized;

            expect(controller.state.recentConnections).to.have.lengthOf(1);
            expect(controller.state.recentConnections[0].profileName).to.be.undefined;
        });

        test("should initialize correctly when editing connection", async () => {
            const editedConnection = {
                profileName: "Test Server to Edit",
                server: "SavedServer",
                database: "SavedDatabase",
                authenticationType: AuthenticationType.Integrated,
                groupId: "test-group-id",
            } as IConnectionDialogProfile;

            controller = new ConnectionDialogWebviewController(
                mockContext,
                mainController,
                mockObjectExplorerProvider,
                editedConnection,
            );
            observeWebviewReady(controller);
            await controller.initialized;

            expect(controller["_connectionBeingEdited"]).to.deep.equal(
                { ...editedConnection, password: undefined },
                "Form state should be the same as the connection being edited",
            );

            expect(
                controller.state.readyToConnect,
                "should be ready to connect when launched with a profile to edit",
            ).to.be.true;
            expect(controller.state.isEditingConnection).to.be.true;
            expect(controller.state.editingConnectionDisplayName).to.not.be.undefined;
        });

        test("should initialize correctly when editing connection with password", async () => {
            const editedConnection = {
                profileName: "Test Server to Edit",
                server: "SavedServer",
                database: "SavedDatabase",
                authenticationType: AuthenticationType.SqlLogin,
                user: "testUser",
                password: "testPassword",
                groupId: ConnectionConfig.ROOT_GROUP_ID,
            } as IConnectionDialogProfile;

            controller = new ConnectionDialogWebviewController(
                mockContext,
                mainController,
                mockObjectExplorerProvider,
                editedConnection,
            );
            observeWebviewReady(controller);
            await controller.initialized;

            expect(controller["_connectionBeingEdited"]).to.deep.equal(
                editedConnection,
                "Form state should be the same as the connection being edited",
            );

            expect(
                controller.state.readyToConnect,
                "should be ready to connect when launched with a profile to edit",
            ).to.be.true;
            expect(controller.state.isEditingConnection).to.be.true;
            expect(controller.state.editingConnectionDisplayName).to.not.be.undefined;
        });

        test("should show optional user and hide password fields for ActiveDirectoryDefault", async () => {
            controller.state.connectionProfile.authenticationType =
                AuthenticationType.ActiveDirectoryDefault;

            await controller.updateItemVisibility();

            expect(controller.state.formComponents.user.hidden).to.not.be.true;
            expect(controller.state.formComponents.password.hidden).to.be.true;
            expect(controller.state.formComponents.savePassword.hidden).to.be.true;
            expect(controller.state.formComponents.accountId.hidden).to.be.true;
            expect(controller.state.formComponents.tenantId.hidden).to.be.true;
        });
    });

    suite("Reducers", () => {
        test("refreshConnectionsList reloads connections using the configured MRU limit", async () => {
            const refreshedMruConnection = {
                ...testMruConnection,
                server: "RefreshedMruServer",
            };
            const refreshedSavedConnection = {
                ...testSavedConnection,
                server: "RefreshedSavedServer",
            };

            connectionStore.readAllConnections.resetHistory();
            connectionStore.readAllConnections.resolves([
                refreshedMruConnection,
                refreshedSavedConnection,
            ]);

            await controller["_reducerHandlers"].get("refreshConnectionsList")(
                controller.state,
                {},
            );

            expect(connectionStore.readAllConnections).to.have.been.calledWith(true, 5);
            expect(controller.state.recentConnections).to.deep.include(refreshedMruConnection);
            expect(controller.state.savedConnections).to.deep.include(refreshedSavedConnection);
        });

        test("removeRecentConnection clears only the MRU entry and reloads with the configured limit", async () => {
            const sharedSavedConnection = {
                ...testSavedConnection,
                id: "shared-profile-id",
                server: "SharedServer",
                database: "SharedDatabase",
            };
            const sharedRecentConnection = {
                ...testMruConnection,
                id: "shared-profile-id",
                server: "SharedServer",
                database: "SharedDatabase",
            };
            let currentConnections = [sharedSavedConnection, sharedRecentConnection];

            connectionStore.readAllConnections.resetHistory();
            connectionStore.readAllConnections.callsFake(async () => currentConnections);
            connectionStore.removeRecentlyUsed.callsFake(async () => {
                currentConnections = [sharedSavedConnection];
            });

            await controller["_reducerHandlers"].get("removeRecentConnection")(controller.state, {
                connection: sharedRecentConnection,
            });

            expect(connectionStore.removeRecentlyUsed).to.have.been.calledWith(
                sharedRecentConnection,
            );
            expect(connectionStore.readAllConnections).to.have.been.calledWith(true, 5);
            expect(controller.state.savedConnections).to.deep.include(sharedSavedConnection);
            expect(controller.state.recentConnections).to.be.empty;
        });

        suite("setConnectionInputType", () => {
            // Browse-mode reducers delegate to BrowseProvider instances; provider behavior is
            // covered separately in browseProvider.test.ts. Here we stub the providers and
            // assert that the controller wires the reducers to the correct provider methods.
            let azureLoadCollections: sinon.SinonStub;
            let azureAutoLoadContents: sinon.SinonStub;
            let fabricLoadCollections: sinon.SinonStub;
            let fabricAutoLoadContents: sinon.SinonStub;

            setup(() => {
                azureLoadCollections = sandbox
                    .stub(controller["_azureBrowseProvider"], "loadCollections")
                    .resolves();
                azureAutoLoadContents = sandbox
                    .stub(controller["_azureBrowseProvider"], "autoLoadContents")
                    .resolves();
                fabricLoadCollections = sandbox
                    .stub(controller["_fabricBrowseProvider"], "loadCollections")
                    .resolves();
                fabricAutoLoadContents = sandbox
                    .stub(controller["_fabricBrowseProvider"], "autoLoadContents")
                    .resolves();
            });

            test("Should set connection input type correctly for Parameters", async () => {
                expect(controller.state.selectedInputMode).to.equal(
                    ConnectionInputMode.Parameters,
                    "Default input mode should be Parameters",
                );

                await controller["_reducerHandlers"].get("setConnectionInputType")(
                    controller.state,
                    {
                        inputMode: ConnectionInputMode.Parameters,
                    },
                );

                expect(controller.state.selectedInputMode).to.equal(
                    ConnectionInputMode.Parameters,
                    "Should set connection input type to Parameters",
                );
                expect(azureLoadCollections.notCalled).to.be.true;
                expect(fabricLoadCollections.notCalled).to.be.true;
            });

            test("delegates to the Azure provider when switching to AzureBrowse", async () => {
                stubVscodeAzureSignIn(sandbox);
                stubVscodeAzureHelperGetAccounts(sandbox);
                stubVscodeAzureTenantsForAccount(sandbox);

                await controller["_reducerHandlers"].get("setConnectionInputType")(
                    controller.state,
                    {
                        inputMode: ConnectionInputMode.AzureBrowse,
                    },
                );

                expect(controller.state.selectedInputMode).to.equal(
                    ConnectionInputMode.AzureBrowse,
                );
                expect(azureLoadCollections.calledOnce).to.be.true;
                expect(azureAutoLoadContents.calledOnce).to.be.true;
                expect(fabricLoadCollections.notCalled).to.be.true;
            });

            test("delegates to the Fabric provider when switching to FabricBrowse", async () => {
                stubVscodeAzureSignIn(sandbox);
                stubVscodeAzureHelperGetAccounts(sandbox);
                stubVscodeAzureTenantsForAccount(sandbox);

                await controller["_reducerHandlers"].get("setConnectionInputType")(
                    controller.state,
                    {
                        inputMode: ConnectionInputMode.FabricBrowse,
                    },
                );

                expect(controller.state.selectedInputMode).to.equal(
                    ConnectionInputMode.FabricBrowse,
                );
                expect(fabricLoadCollections.calledOnce).to.be.true;
                expect(fabricAutoLoadContents.calledOnce).to.be.true;
                expect(azureLoadCollections.notCalled).to.be.true;
            });

            test("skips the provider load when collections are already loaded", async () => {
                stubVscodeAzureSignIn(sandbox);
                stubVscodeAzureHelperGetAccounts(sandbox);
                stubVscodeAzureTenantsForAccount(sandbox);

                controller.state.azureSubscriptions = [
                    {
                        id: "sub-1",
                        displayName: "Sub 1",
                        tenantId: mockTenants[0].tenantId,
                        databases: [],
                        loadStatus: { status: ApiStatus.Loaded },
                    },
                ];
                controller.state.azureSubscriptionsLoadStatus = { status: ApiStatus.Loaded };

                await controller["_reducerHandlers"].get("setConnectionInputType")(
                    controller.state,
                    {
                        inputMode: ConnectionInputMode.AzureBrowse,
                    },
                );

                expect(azureLoadCollections.notCalled).to.be.true;
                expect(azureAutoLoadContents.notCalled).to.be.true;
            });

            test("clears connection profile fields when switching into a browse mode", async () => {
                stubVscodeAzureSignIn(sandbox);
                stubVscodeAzureHelperGetAccounts(sandbox);
                stubVscodeAzureTenantsForAccount(sandbox);

                controller.state.connectionProfile.server = "old-server";
                controller.state.connectionProfile.database = "old-db";

                await controller["_reducerHandlers"].get("setConnectionInputType")(
                    controller.state,
                    {
                        inputMode: ConnectionInputMode.FabricBrowse,
                    },
                );

                expect(controller.state.connectionProfile.server).to.be.undefined;
                expect(controller.state.connectionProfile.database).to.be.undefined;
            });
        });

        suite("selectAzureAccount", () => {
            test("clears both providers, invalidates caches, and reloads via the active provider", async () => {
                stubVscodeAzureSignIn(sandbox);
                stubVscodeAzureHelperGetAccounts(sandbox);
                stubVscodeAzureTenantsForAccount(sandbox);

                const azureClear = sandbox.spy(
                    controller["_azureBrowseProvider"],
                    "clearCollectionsState",
                );
                const fabricClear = sandbox.spy(
                    controller["_fabricBrowseProvider"],
                    "clearCollectionsState",
                );
                const azureInvalidate = sandbox.spy(
                    controller["_azureBrowseProvider"],
                    "invalidateCache",
                );
                const fabricInvalidate = sandbox.spy(
                    controller["_fabricBrowseProvider"],
                    "invalidateCache",
                );
                const azureLoad = sandbox
                    .stub(controller["_azureBrowseProvider"], "loadCollections")
                    .resolves();
                sandbox.stub(controller["_azureBrowseProvider"], "autoLoadContents").resolves();

                controller.state.selectedAccountId = "old-account-id";
                controller.state.selectedInputMode = ConnectionInputMode.AzureBrowse;

                await controller["_reducerHandlers"].get("selectAzureAccount")(controller.state, {
                    accountId: mockAccounts.signedInAccount.id,
                });

                expect(controller.state.selectedAccountId).to.equal(
                    mockAccounts.signedInAccount.id,
                );
                expect(azureClear.calledOnce).to.be.true;
                expect(fabricClear.calledOnce).to.be.true;
                expect(azureInvalidate.calledOnce).to.be.true;
                expect(fabricInvalidate.calledOnce).to.be.true;
                expect(azureLoad.calledOnce).to.be.true;
            });

            test("is a no-op when the account is already selected and tenants are loaded", async () => {
                const getAccountsStub = stubVscodeAzureHelperGetAccounts(sandbox);
                stubVscodeAzureSignIn(sandbox);
                stubVscodeAzureTenantsForAccount(sandbox);

                controller.state.selectedAccountId = mockAccounts.signedInAccount.id;
                controller.state.azureTenants = [
                    {
                        id: mockTenants[0].tenantId,
                        name: mockTenants[0].displayName,
                        isSignedIn: true,
                    },
                ];

                await controller["_reducerHandlers"].get("selectAzureAccount")(controller.state, {
                    accountId: mockAccounts.signedInAccount.id,
                });

                expect(getAccountsStub.called).to.be.false;
            });
        });

        suite("setSelectedTenantId", () => {
            test("is a no-op when tenant unchanged", async () => {
                const signInStub = stubVscodeAzureSignIn(sandbox);
                const azureLoad = sandbox
                    .stub(controller["_azureBrowseProvider"], "loadCollections")
                    .resolves();

                controller.state.selectedTenantId = mockTenants[0].tenantId;
                controller.state.selectedInputMode = ConnectionInputMode.AzureBrowse;

                await controller["_reducerHandlers"].get("setSelectedTenantId")(controller.state, {
                    tenantId: mockTenants[0].tenantId,
                });

                expect(signInStub.called).to.be.false;
                expect(azureLoad.called).to.be.false;
            });

            test("delegates to the active provider when tenant changes", async () => {
                const azureLoad = sandbox
                    .stub(controller["_azureBrowseProvider"], "loadCollections")
                    .resolves();
                const azureAutoLoad = sandbox
                    .stub(controller["_azureBrowseProvider"], "autoLoadContents")
                    .resolves();
                const fabricLoad = sandbox
                    .stub(controller["_fabricBrowseProvider"], "loadCollections")
                    .resolves();

                controller.state.selectedAccountId = mockAccounts.signedInAccount.id;
                controller.state.selectedTenantId = mockTenants[1].tenantId;
                controller.state.selectedInputMode = ConnectionInputMode.AzureBrowse;

                await controller["_reducerHandlers"].get("setSelectedTenantId")(controller.state, {
                    tenantId: mockTenants[0].tenantId,
                });

                expect(controller.state.selectedTenantId).to.equal(mockTenants[0].tenantId);
                expect(
                    azureLoad.calledOnceWith(
                        controller.state,
                        mockAccounts.signedInAccount.id,
                        mockTenants[0].tenantId,
                    ),
                ).to.be.true;
                expect(azureAutoLoad.calledOnce).to.be.true;
                expect(fabricLoad.notCalled).to.be.true;
            });

            test("reloads all tenants after signing into a signed-out tenant", async () => {
                sandbox
                    .stub(AzureHelpers.VsCodeAzureHelper, "getAccountById")
                    .resolves(mockAccounts.signedInAccount);
                sandbox
                    .stub(AzureHelpers.VsCodeAzureHelper, "getTenantsForAccount")
                    .resolves(mockTenants.slice(0, 2));
                sandbox
                    .stub(AzureHelpers.VsCodeAzureHelper, "getHomeTenantIdForAccount")
                    .returns(mockTenants[0].tenantId);

                const provider = sandbox.createStubInstance(VSCodeAzureSubscriptionProvider);
                provider.signIn.resolves(true);
                provider.isSignedIn.resolves(true);
                sandbox.stub(AzureHelpers.VsCodeAzureHelper, "getProvider").returns(provider);
                sandbox.stub(controller["_azureBrowseProvider"], "loadCollections").resolves();
                sandbox.stub(controller["_azureBrowseProvider"], "autoLoadContents").resolves();

                const selectedTenant = mockTenants[0];
                controller.state.selectedAccountId = mockAccounts.signedInAccount.id;
                controller.state.selectedInputMode = ConnectionInputMode.AzureBrowse;
                controller.state.azureTenants = [
                    {
                        id: selectedTenant.tenantId,
                        name: selectedTenant.tenantId,
                        isSignedIn: false,
                    },
                ];

                await controller["_reducerHandlers"].get("setSelectedTenantId")(controller.state, {
                    tenantId: selectedTenant.tenantId,
                });

                expect(controller.state.azureTenants).to.deep.equal(
                    mockTenants.slice(0, 2).map((tenant) => ({
                        id: tenant.tenantId,
                        name: tenant.displayName,
                        isSignedIn: true,
                    })),
                );
                expect(controller.state.selectedTenantId).to.equal(selectedTenant.tenantId);
                expect(provider.signIn).to.have.been.calledWith(
                    undefined,
                    mockAccounts.signedInAccount,
                );
            });
        });

        suite("signIntoAzureForBrowse", () => {
            setup(() => {
                sandbox.stub(controller["_azureBrowseProvider"], "loadCollections").resolves();
                sandbox.stub(controller["_azureBrowseProvider"], "autoLoadContents").resolves();
                sandbox.stub(controller["_fabricBrowseProvider"], "loadCollections").resolves();
                sandbox.stub(controller["_fabricBrowseProvider"], "autoLoadContents").resolves();
            });

            test("refreshes auth account options and selects the newly added account when VS Code Entra authentication is used", async () => {
                stubUseMsalEntraMfaAuthConfig(sandbox, false);
                stubVscodeAzureSignIn(sandbox);
                sandbox
                    .stub(AzureHelpers.VsCodeAzureHelper, "getAccounts")
                    .resolves([mockAccounts.signedInAccount]);
                stubVscodeAzureTenantsForAccount(sandbox);

                // Restore the constructor-time stub so the reducer's call to the real
                // implementation refreshes the auth form's account/tenant options.
                loadVscodeEntraDataAsyncStub.restore();

                controller.state.azureAccounts = [];
                controller.state.connectionProfile.authenticationType = AuthenticationType.AzureMFA;

                await controller["_reducerHandlers"].get("signIntoAzureForBrowse")(
                    controller.state,
                    { browseTarget: ConnectionInputMode.AzureBrowse },
                );

                const accountComponent = controller.state.formComponents["accountId"];
                expect(
                    accountComponent.options.some(
                        (o) => o.value === mockAccounts.signedInAccount.id,
                    ),
                    "auth account options should include the newly added account",
                ).to.be.true;
                expect(controller.state.connectionProfile.accountId).to.equal(
                    mockAccounts.signedInAccount.id,
                );

                const tenantComponent = controller.state.formComponents["tenantId"];
                expect(
                    tenantComponent.options.length,
                    "tenant options should be populated for the newly selected account",
                ).to.be.greaterThan(0);
                expect(controller.state.connectionProfile.tenantId).to.equal(
                    mockTenants[0].tenantId,
                );
            });

            test("does not alter auth form account options or connectionProfile.accountId when MSAL Entra MFA authentication is used", async () => {
                stubUseMsalEntraMfaAuthConfig(sandbox, true);
                stubVscodeAzureSignIn(sandbox);
                sandbox
                    .stub(AzureHelpers.VsCodeAzureHelper, "getAccounts")
                    .resolves([mockAccounts.signedInAccount]);
                stubVscodeAzureTenantsForAccount(sandbox);

                const accountComponent = controller.state.formComponents["accountId"];
                const originalOptions = [{ displayName: "existing", value: "existing-account-id" }];
                accountComponent.options = originalOptions;
                controller.state.connectionProfile.accountId = "existing-account-id";

                // Reset any calls made during controller construction so we only observe
                // calls triggered by this reducer invocation.
                loadVscodeEntraDataAsyncStub.resetHistory();

                await controller["_reducerHandlers"].get("signIntoAzureForBrowse")(
                    controller.state,
                    { browseTarget: ConnectionInputMode.AzureBrowse },
                );

                // Browse sign-in still succeeds and selects the browsed account...
                expect(controller.state.selectedAccountId).to.equal(
                    mockAccounts.signedInAccount.id,
                );
                // ...but the auth form's account selection/options are untouched.
                expect(controller.state.connectionProfile.accountId).to.equal(
                    "existing-account-id",
                );
                expect(accountComponent.options).to.deep.equal(originalOptions);
                expect(loadVscodeEntraDataAsyncStub.called).to.be.false;
            });

            test("leaves the existing auth selection unchanged when no new account was added", async () => {
                stubUseMsalEntraMfaAuthConfig(sandbox, false);
                stubVscodeAzureSignIn(sandbox);
                sandbox
                    .stub(AzureHelpers.VsCodeAzureHelper, "getAccounts")
                    .resolves([mockAccounts.signedInAccount]);
                stubVscodeAzureTenantsForAccount(sandbox);

                // The account is already known before sign-in, so re-authenticating it should
                // not be treated as a newly added account.
                controller.state.azureAccounts = [
                    {
                        id: mockAccounts.signedInAccount.id,
                        name: mockAccounts.signedInAccount.label,
                    },
                ];

                const accountComponent = controller.state.formComponents["accountId"];
                const originalOptions = [{ displayName: "existing", value: "existing-account-id" }];
                accountComponent.options = originalOptions;
                controller.state.connectionProfile.accountId = "existing-account-id";

                loadVscodeEntraDataAsyncStub.resetHistory();

                await controller["_reducerHandlers"].get("signIntoAzureForBrowse")(
                    controller.state,
                    { browseTarget: ConnectionInputMode.AzureBrowse },
                );

                expect(loadVscodeEntraDataAsyncStub.called).to.be.false;
                expect(controller.state.connectionProfile.accountId).to.equal(
                    "existing-account-id",
                );
                expect(accountComponent.options).to.deep.equal(originalOptions);
            });

            test("applies the same event-scoped auth synchronization for FabricBrowse", async () => {
                stubUseMsalEntraMfaAuthConfig(sandbox, false);
                stubVscodeAzureSignIn(sandbox);
                sandbox
                    .stub(AzureHelpers.VsCodeAzureHelper, "getAccounts")
                    .resolves([mockAccounts.signedInAccount]);
                stubVscodeAzureTenantsForAccount(sandbox);

                loadVscodeEntraDataAsyncStub.restore();

                controller.state.azureAccounts = [];
                controller.state.connectionProfile.authenticationType = AuthenticationType.AzureMFA;

                await controller["_reducerHandlers"].get("signIntoAzureForBrowse")(
                    controller.state,
                    { browseTarget: ConnectionInputMode.FabricBrowse },
                );

                // The event-scoped auth synchronization added by this reducer applies
                // regardless of browseTarget, so FabricBrowse sign-in refreshes the same
                // auth form account options as AzureBrowse sign-in.
                const accountComponent = controller.state.formComponents["accountId"];
                expect(
                    accountComponent.options.some(
                        (o) => o.value === mockAccounts.signedInAccount.id,
                    ),
                    "auth account options should refresh for FabricBrowse sign-in too",
                ).to.be.true;
                expect(controller.state.connectionProfile.accountId).to.equal(
                    mockAccounts.signedInAccount.id,
                );
            });
        });

        suite("toggleFavoriteCollection", () => {
            test("delegates to the Azure provider for AzureBrowse", async () => {
                const azureToggle = sandbox
                    .stub(controller["_azureBrowseProvider"], "toggleFavorite")
                    .resolves();
                const fabricToggle = sandbox
                    .stub(controller["_fabricBrowseProvider"], "toggleFavorite")
                    .resolves();

                await controller["_reducerHandlers"].get("toggleFavoriteCollection")(
                    controller.state,
                    {
                        inputMode: ConnectionInputMode.AzureBrowse,
                        collectionId: "sub-1",
                    },
                );

                expect(azureToggle.calledOnceWith(controller.state, "sub-1")).to.be.true;
                expect(fabricToggle.notCalled).to.be.true;
            });

            test("delegates to the Fabric provider for FabricBrowse", async () => {
                const azureToggle = sandbox
                    .stub(controller["_azureBrowseProvider"], "toggleFavorite")
                    .resolves();
                const fabricToggle = sandbox
                    .stub(controller["_fabricBrowseProvider"], "toggleFavorite")
                    .resolves();

                await controller["_reducerHandlers"].get("toggleFavoriteCollection")(
                    controller.state,
                    {
                        inputMode: ConnectionInputMode.FabricBrowse,
                        collectionId: "ws-1",
                    },
                );

                expect(fabricToggle.calledOnceWith(controller.state, "ws-1")).to.be.true;
                expect(azureToggle.notCalled).to.be.true;
            });
        });

        suite("selectSqlCollection", () => {
            test("loads contents via the active provider for an unloaded collection", async () => {
                const azureLoadContents = sandbox
                    .stub(controller["_azureBrowseProvider"], "loadCollectionContents")
                    .resolves();

                controller.state.selectedInputMode = ConnectionInputMode.AzureBrowse;
                controller.state.azureSubscriptions = [
                    {
                        id: "sub-1",
                        displayName: "Sub 1",
                        tenantId: mockTenants[0].tenantId,
                        databases: [],
                        loadStatus: { status: ApiStatus.NotStarted },
                    },
                ];

                await controller["_reducerHandlers"].get("selectSqlCollection")(controller.state, {
                    collectionId: "sub-1",
                });

                expect(azureLoadContents.calledOnce).to.be.true;
                expect(azureLoadContents.firstCall.args[1].id).to.equal("sub-1");
            });

            test("skips contents load when collection is already Loaded", async () => {
                const azureLoadContents = sandbox
                    .stub(controller["_azureBrowseProvider"], "loadCollectionContents")
                    .resolves();

                controller.state.selectedInputMode = ConnectionInputMode.AzureBrowse;
                controller.state.azureSubscriptions = [
                    {
                        id: "sub-1",
                        displayName: "Sub 1",
                        tenantId: mockTenants[0].tenantId,
                        databases: [],
                        loadStatus: { status: ApiStatus.Loaded },
                    },
                ];

                await controller["_reducerHandlers"].get("selectSqlCollection")(controller.state, {
                    collectionId: "sub-1",
                });

                expect(azureLoadContents.notCalled).to.be.true;
            });
        });

        test("loadConnectionForEdit", async () => {
            controller.state.formMessage = { message: "Sample error" };

            expect(
                controller["_connectionBeingEdited"],
                "should not be a connection being edited at first",
            ).to.be.undefined;

            expect(
                controller.state.readyToConnect,
                "should not be ready to connect before profile has been loaded",
            ).to.be.false;

            const testConnection = {
                profileName: "Test Server to Edit",
                server: "SavedServer",
                database: "SavedDatabase",
                authenticationType: AuthenticationType.Integrated,
            } as IConnectionDialogProfile;

            await controller["_reducerHandlers"].get("loadConnectionForEdit")(controller.state, {
                connection: testConnection,
            });

            expect(
                controller["_connectionBeingEdited"],
                "connection being edited should have the same properties as the one passed to the reducer",
            ).to.deep.include(testConnection);
            expect(
                controller["_connectionBeingEdited"],
                "connection being edited should be a clone of the one passed to the reducer, not the original",
            ).to.not.equal(testConnection);

            expect(
                controller.state.formMessage,
                "Error should be cleared after loading the connection",
            ).to.be.undefined;

            expect(
                controller.state.readyToConnect,
                "should be ready to connect after profile has been loaded",
            ).to.be.true;
            expect(controller.state.isEditingConnection).to.be.true;
            expect(controller.state.editingConnectionDisplayName).to.not.be.undefined;
        });

        test("saveWithoutConnecting updates an edited connection", async () => {
            connectionStore.updateProfile.resolves(true);
            const testConnection = {
                id: "saved-profile-id",
                profileName: "Test Server to Edit",
                server: "SavedServer",
                database: "SavedDatabase",
                authenticationType: AuthenticationType.Integrated,
                groupId: ConnectionConfig.ROOT_GROUP_ID,
            } as IConnectionDialogProfile;
            await controller["_reducerHandlers"].get("loadConnectionForEdit")(controller.state, {
                connection: testConnection,
            });

            await controller["_reducerHandlers"].get("saveWithoutConnecting")(controller.state, {});

            expect(connectionStore.updateProfile).to.have.been.calledOnce;
            expect(connectionStore.updateProfile.firstCall.args[1]).to.deep.include(testConnection);
            expect(connectionStore.saveProfile).to.not.have.been.called;
            expect(connectionStore.removeProfile).to.not.have.been.called;
            expect(mockObjectExplorerProvider.removeConnectionNodes).to.have.been.calledWith(
                [sinon.match(testConnection)],
                { preserveProfiles: true },
            );
            expect(controller["_connectionBeingEdited"]).to.be.undefined;
            expect(controller.state.connectionStatus).to.equal(ApiStatus.Loaded);
        });

        test("saveWithoutConnecting keeps an edited connection open when updating is cancelled", async () => {
            connectionStore.updateProfile.resolves(false);
            const testConnection = {
                id: "saved-profile-id",
                profileName: "Test Server to Edit",
                server: "SavedServer",
                database: "SavedDatabase",
                authenticationType: AuthenticationType.Integrated,
                groupId: ConnectionConfig.ROOT_GROUP_ID,
            } as IConnectionDialogProfile;
            await controller["_reducerHandlers"].get("loadConnectionForEdit")(controller.state, {
                connection: testConnection,
            });

            await controller["_reducerHandlers"].get("saveWithoutConnecting")(controller.state, {});

            expect(connectionStore.updateProfile).to.have.been.calledOnce;
            expect(connectionStore.saveProfile).to.not.have.been.called;
            expect(connectionStore.removeProfile).to.not.have.been.called;
            expect(mockObjectExplorerProvider.removeConnectionNodes).to.not.have.been.called;
            expect(controller["_connectionBeingEdited"]).to.deep.include(testConnection);
            expect(controller.state.connectionStatus).to.equal(ApiStatus.NotStarted);
        });

        test("loadConnectionAsNewDraft", async () => {
            controller.state.formMessage = { message: "Sample error" };
            connectionManager.connect.resolves(true);
            connectionManager.listDatabases.resolves(["SavedDatabase", "OtherDatabase"]);

            const testConnection = {
                id: "existing-profile-id",
                profileName: "Test Profile",
                server: "SavedServer",
                database: "SavedDatabase",
                authenticationType: AuthenticationType.Integrated,
                configSource: vscode.ConfigurationTarget.Workspace,
            } as IConnectionProfileWithSource;

            await controller["_reducerHandlers"].get("loadConnectionAsNewDraft")(controller.state, {
                connection: testConnection,
            });

            expect(
                controller["_connectionBeingEdited"],
                "new draft mode should not track a profile as being edited",
            ).to.be.undefined;
            expect(controller.state.connectionProfile.id).to.be.undefined;
            expect(controller.state.connectionProfile.profileName).to.be.undefined;
            expect(
                (controller.state.connectionProfile as IConnectionProfileWithSource).configSource,
            ).to.be.undefined;
            expect(controller.state.isEditingConnection).to.be.false;
            expect(controller.state.editingConnectionDisplayName).to.be.undefined;
            expect(controller.state.formMessage).to.be.undefined;
            expect(controller.state.readyToConnect).to.be.true;
            expect(controller.state.connectionProfile.database).to.equal("SavedDatabase");
            expect(connectionManager.connect).to.have.been.called;

            // Ensure source object wasn't mutated
            expect(testConnection.id).to.equal("existing-profile-id");
            expect(testConnection.profileName).to.equal("Test Profile");
            expect(testConnection.configSource).to.equal(vscode.ConfigurationTarget.Workspace);
        });

        test("loadConnection normalizes legacy Entra account ids when VS Code account mode is enabled", async () => {
            stubUseMsalEntraMfaAuthConfig(sandbox, false);
            sandbox
                .stub(AzureHelpers.VsCodeAzureHelper, "getAccounts")
                .resolves([mockAccounts.signedInAccount]);
            sandbox
                .stub(AzureHelpers.VsCodeAzureHelper, "getTenantsForAccount")
                .resolves([mockTenants[0], mockTenants[1]]);

            // Pre-populate the Entra account and tenant caches
            loadVscodeEntraDataAsyncStub.restore();
            await controller["loadVscodeEntraDataAsync"]();

            const testConnection = {
                profileName: "Test Entra Connection",
                server: "SavedServer",
                database: "SavedDatabase",
                authenticationType: AuthenticationType.AzureMFA,
                accountId: mockAccounts.signedInAccount.id.split(".")[0],
                tenantId: mockTenants[0].tenantId,
            } as IConnectionDialogProfile;

            await controller["_reducerHandlers"].get("loadConnectionForEdit")(controller.state, {
                connection: testConnection,
            });

            expect(controller.state.connectionProfile.accountId).to.equal(
                mockAccounts.signedInAccount.id,
            );
            expect(controller.state.connectionProfile.tenantId).to.equal(mockTenants[0].tenantId);
        });

        test("does not load tenants for every VS Code account in the background", async () => {
            stubUseMsalEntraMfaAuthConfig(sandbox, false);
            sandbox
                .stub(AzureHelpers.VsCodeAzureHelper, "getAccounts")
                .resolves([mockAccounts.signedInAccount, mockAccounts.notSignedInAccount]);
            const getTenantsForAccount = sandbox.stub(
                AzureHelpers.VsCodeAzureHelper,
                "getTenantsForAccount",
            );

            await controller["loadVscodeEntraDataAsync"]();

            expect(getTenantsForAccount).to.not.have.been.called;
        });

        suite("connect", () => {
            let mockConnectionNode: TreeNodeInfo;
            let testFormState: IConnectionDialogProfile;

            setup(() => {
                stubTelemetry(sandbox);
                stubUserSurvey(sandbox);

                mockConnectionNode = new TreeNodeInfo(
                    "testNode",
                    undefined,
                    undefined,
                    undefined,
                    undefined,
                    "Database",
                    undefined,
                    undefined,
                    undefined,
                    undefined,
                    undefined,
                );

                testFormState = {
                    server: "localhost",
                    user: "testUser",
                    password: "testPassword",
                    authenticationType: AuthenticationType.SqlLogin,
                    groupId: ConnectionConfig.ROOT_GROUP_ID,
                } as IConnectionDialogProfile;
            });

            test("connect happy path", async () => {
                mockObjectExplorerProvider.createSession.resolves({
                    sessionId: "testSessionId",
                    rootNode: mockConnectionNode,
                    success: true,
                } as CreateSessionResponse);

                connectionManager.connect.resolves(true);

                const mockObjectExplorerTree = {
                    reveal: sandbox.stub().resolves(),
                } as unknown as vscode.TreeView<TreeNodeInfo>;

                mainController.objectExplorerTree = mockObjectExplorerTree;

                // Run test
                controller.state.formState = testFormState;

                await controller["_reducerHandlers"].get("connect")(controller.state, {});

                expect(connectionManager.connect.calledOnce).to.be.true;
                expect(connectionStore.saveProfile.calledOnce).to.be.true;
                expect(mockObjectExplorerProvider.createSession.calledOnce).to.be.true;
            });

            test("Connect uses the final saved profile fields and retains in-memory credentials", async () => {
                connectionStore.updateProfile.callsFake(async (profile) => {
                    profile.server = "latest-server";
                    profile.database = "latest-database";
                    delete profile.containerName;
                    return true;
                });
                mockObjectExplorerProvider.createSession.resolves({
                    sessionId: "testSessionId",
                    rootNode: mockConnectionNode,
                    success: true,
                } as CreateSessionResponse);
                connectionManager.connect.resolves(true);
                mainController.objectExplorerTree = {
                    reveal: sandbox.stub().resolves(),
                } as unknown as vscode.TreeView<TreeNodeInfo>;
                const original = {
                    ...testFormState,
                    id: "editing-profile",
                    containerName: "old-container",
                };
                await controller["_reducerHandlers"].get("loadConnectionForEdit")(
                    controller.state,
                    { connection: original },
                );

                await controller["_reducerHandlers"].get("connect")(controller.state, {});

                expect(connectionStore.updateProfile).to.have.been.called;
                expect(mockObjectExplorerProvider.createSession).to.have.been.calledWith(
                    sinon
                        .match({
                            server: "latest-server",
                            database: "latest-database",
                            password: "testPassword",
                        })
                        .and(sinon.match((profile) => !Object.hasOwn(profile, "containerName"))),
                );
            });

            test("testConnection only validates connectivity without saving or creating session", async () => {
                connectionManager.connect.resolves(true);
                controller.state.formState = testFormState;

                await controller["_reducerHandlers"].get("testConnection")(controller.state, {});

                expect(connectionManager.connect.calledOnce).to.be.true;
                expect(connectionStore.saveProfile.notCalled).to.be.true;
                expect(mockObjectExplorerProvider.createSession.notCalled).to.be.true;
                expect(controller.state.connectionStatus).to.equal(ApiStatus.Loaded);
                expect(controller.state.testConnectionSucceeded).to.be.true;
            });

            test("saveWithoutConnecting only saves connection profile", async () => {
                controller.state.formState = testFormState;

                await controller["_reducerHandlers"].get("saveWithoutConnecting")(
                    controller.state,
                    {},
                );

                expect(connectionManager.connect.notCalled).to.be.true;
                expect(connectionStore.saveProfile.calledOnce).to.be.true;
                expect(mockObjectExplorerProvider.createSession.notCalled).to.be.true;
                expect(controller.state.testConnectionSucceeded).to.be.false;
            });

            test("retryLastSubmitAction replays test connection action for trust cert flow", async () => {
                const trustCertErrorMessage = "Trust server certificate required";
                connectionManager.connect.onFirstCall().resolves(false);
                connectionManager.connect.onSecondCall().resolves(true);
                connectionManager.getConnectionInfo.returns({
                    errorNumber: 18456,
                    errorMessage: trustCertErrorMessage,
                    messages: trustCertErrorMessage,
                    credentials: {
                        server: mockServerName,
                        user: mockUserName,
                    },
                } as ConnectionInfo);

                sandbox
                    .stub(ConnectionManagerModule, "getSqlConnectionErrorType")
                    .resolves(SqlConnectionErrorType.TrustServerCertificateNotEnabled);

                controller.state.formState = testFormState;
                await controller["_reducerHandlers"].get("testConnection")(controller.state, {});

                expect(controller.state.dialog?.type).to.equal("trustServerCert");
                expect(connectionManager.connect.calledOnce).to.be.true;

                await controller["_reducerHandlers"].get("retryLastSubmitAction")(
                    controller.state,
                    {},
                );

                expect(connectionManager.connect.calledTwice).to.be.true;
                expect(connectionStore.saveProfile.notCalled).to.be.true;
                expect(mockObjectExplorerProvider.createSession.notCalled).to.be.true;
            });

            test("afterSetFormProperty clears test connection success indicator", async () => {
                controller.state.formState = testFormState;
                connectionManager.connect.resolves(true);

                await controller["_reducerHandlers"].get("testConnection")(controller.state, {});
                expect(controller.state.testConnectionSucceeded).to.be.true;

                await controller["_reducerHandlers"].get("formAction")(controller.state, {
                    event: {
                        propertyName: "server",
                        value: "localhost2",
                        isAction: false,
                    },
                });

                expect(controller.state.testConnectionSucceeded).to.be.false;
            });

            test("afterSetFormProperty keeps success indicator for profileName and groupId", async () => {
                controller.state.formState = testFormState;
                connectionManager.connect.resolves(true);

                await controller["_reducerHandlers"].get("testConnection")(controller.state, {});
                expect(controller.state.testConnectionSucceeded).to.be.true;

                await controller["_reducerHandlers"].get("formAction")(controller.state, {
                    event: {
                        propertyName: "profileName",
                        value: "My profile",
                        isAction: false,
                    },
                });
                expect(controller.state.testConnectionSucceeded).to.be.true;

                await controller["_reducerHandlers"].get("formAction")(controller.state, {
                    event: {
                        propertyName: "groupId",
                        value: ConnectionConfig.ROOT_GROUP_ID,
                        isAction: false,
                    },
                });
                expect(controller.state.testConnectionSucceeded).to.be.true;
            });

            test("displays actionable error message for multiple_matching_tokens_error", async () => {
                mockObjectExplorerProvider.createSession.resolves({
                    sessionId: "testSessionId",
                    rootNode: mockConnectionNode,
                    success: true,
                } as CreateSessionResponse);

                const errorMessage = `Error: Connection failed due to ${multiple_matching_tokens_error}`;

                connectionManager.connect.rejects(new Error(errorMessage));

                // Run test
                controller.state.formState = testFormState;

                await controller["_reducerHandlers"].get("connect")(controller.state, {});

                expect(controller.state.formMessage).to.not.be.undefined;
                expect(controller.state.formMessage.message).to.equal(errorMessage);
                expect(controller.state.formMessage.buttons).to.deep.equal([
                    { id: CLEAR_TOKEN_CACHE, label: "Clear token cache" },
                ]);
            });

            test("displays error when attempting to create OE session fails", async () => {
                const errorMessage = "Test createSession error";
                mockObjectExplorerProvider.createSession.rejects(new Error(errorMessage));

                connectionManager.connect.resolves(true);

                // Run test
                controller.state.formState = testFormState;

                await controller["_reducerHandlers"].get("connect")(controller.state, {});

                expect(controller.state.formMessage).to.not.be.undefined;
                expect(controller.state.connectionStatus).to.equal(ApiStatus.Error);
                expect(controller.state.formMessage.message).to.equal(errorMessage);
            });

            test("displays Kerberos guidance for an unhandled Kerberos connection error", async () => {
                const errorMessage = "Cannot authenticate using Kerberos";
                connectionManager.connect.resolves(false);
                connectionManager.getConnectionInfo.returns({
                    errorNumber: 0,
                    errorMessage,
                    messages: errorMessage,
                    credentials: {
                        server: mockServerName,
                        user: mockUserName,
                    },
                } as ConnectionInfo);
                sandbox
                    .stub(ConnectionManagerModule, "getSqlConnectionErrorType")
                    .resolves(SqlConnectionErrorType.KerberosNonWindows);
                controller.state.formState = testFormState;

                await controller["_reducerHandlers"].get("connect")(controller.state, {});

                expect(controller.state.dialog).to.be.undefined;
                expect(controller.state.formMessage).to.deep.equal({
                    message: errorMessage,
                    buttons: [{ id: OPEN_KERBEROS_HELP, label: CommonLoc.learnMore }],
                });
            });

            test("keeps the specialized error flow when a handled error mentions Kerberos", async () => {
                const errorMessage = "Kerberos connection requires trusting the certificate";
                connectionManager.connect.resolves(false);
                connectionManager.getConnectionInfo.returns({
                    errorNumber: 0,
                    errorMessage,
                    messages: errorMessage,
                    credentials: {
                        server: mockServerName,
                        user: mockUserName,
                    },
                } as ConnectionInfo);
                sandbox
                    .stub(ConnectionManagerModule, "getSqlConnectionErrorType")
                    .resolves(SqlConnectionErrorType.TrustServerCertificateNotEnabled);
                controller.state.formState = testFormState;

                await controller["_reducerHandlers"].get("connect")(controller.state, {});

                expect(controller.state.dialog?.type).to.equal("trustServerCert");
                expect(controller.state.formMessage).to.be.undefined;
            });

            test("displays password changed dialog upon password expired error", async () => {
                mockObjectExplorerProvider.createSession.resolves({
                    sessionId: "testSessionId",
                    rootNode: mockConnectionNode,
                    success: true,
                } as CreateSessionResponse);

                const errorMessage = "Your password has expired and needs to be changed.";

                connectionManager.connect.resolves(false);

                connectionManager.getConnectionInfo.returns({
                    errorNumber: errorPasswordExpired,
                    errorMessage,
                    messages: errorMessage,
                    credentials: {
                        server: mockServerName,
                        user: mockUserName,
                    },
                } as ConnectionInfo);

                // Run test
                controller.state.formState = testFormState;

                await controller["_reducerHandlers"].get("connect")(controller.state, {});

                expect(controller.state.formMessage).to.not.be.undefined;
                expect(controller.state.formMessage.message)
                    .to.contain(errorMessage)
                    .and.to.contain(errorPasswordExpired);
            });
        });

        suite("messageButtonClicked", () => {
            test("clearTokenCache", async () => {
                controller.state.formMessage = {
                    message: "You need to clear your token cache",
                    buttons: [{ id: CLEAR_TOKEN_CACHE, label: "Clear token cache" }],
                };

                const azureControllerStub = sandbox.createStubInstance(MsalAzureController);

                connectionManager.azureController = azureControllerStub;

                await controller["_reducerHandlers"].get("messageButtonClicked")(controller.state, {
                    buttonId: CLEAR_TOKEN_CACHE,
                });

                expect(controller.state.formMessage).to.be.undefined;
                expect(azureControllerStub.clearTokenCache).to.have.been.calledOnce;
            });

            test("openKerberosHelp", async () => {
                const openExternalStub = sandbox.stub(vscode.env, "openExternal").resolves(true);

                await controller["_reducerHandlers"].get("messageButtonClicked")(controller.state, {
                    buttonId: OPEN_KERBEROS_HELP,
                });

                expect(openExternalStub).to.have.been.calledOnceWith(
                    vscode.Uri.parse(Links.authKerberosHelp),
                );
            });

            test("unknown button", async () => {
                const unknownButtonId = "unknownButtonId";

                await controller["_reducerHandlers"].get("messageButtonClicked")(controller.state, {
                    buttonId: unknownButtonId,
                });
            });
        });

        suite("addFirewallRule", () => {
            test("displays error upon failure to create firewall rule", async () => {
                const testFirewallSpec: FirewallRuleSpec = {} as FirewallRuleSpec;
                const errorMessage = "Test create firewall rule error";

                const mockFirewallService = sandbox.createStubInstance(FirewallService);
                mockFirewallService.createFirewallRuleWithVscodeAccount.throws(
                    new Error(errorMessage),
                );

                sandbox.stub(connectionManager, "firewallService").get(() => mockFirewallService);

                controller.state.dialog = {
                    type: "addFirewallRule",
                    props: {
                        addFirewallRuleStatus: { status: ApiStatus.NotStarted },
                    } as unknown as AddFirewallRuleState,
                } as AddFirewallRuleDialogProps;

                await controller["_reducerHandlers"].get("addFirewallRule")(controller.state, {
                    firewallRuleSpec: testFirewallSpec,
                });

                expect(controller.state.formMessage).to.not.be.undefined;
                expect(controller.state.formMessage.message).to.equal(errorMessage);
                expect(controller.state.dialog).to.be.undefined;
            });
        });

        suite("loadFromConnectionString", () => {
            setup(() => {
                // Pin the authentication mode so the Azure MFA
                // path uses the stubbed azureAccountService instead of waiting on the
                // background VS Code Entra data load (`_entraDataLoaded`), which depends
                // on real `vscode.authentication` APIs and hangs in CI.
                stubUseMsalEntraMfaAuthConfig(sandbox, true);
            });

            async function runConnectionStringScenario(
                mockOutput: ConnectionDetails,
                errorMessage?: string,
            ) {
                const connectionString = "doesn't actually matter for this test";

                if (errorMessage) {
                    connectionManager.parseConnectionString.throws(new Error(errorMessage));
                } else {
                    connectionManager.parseConnectionString.resolves(mockOutput);
                }

                controller.state.dialog = {
                    type: "loadFromConnectionString",
                    connectionString: connectionString,
                } as ConnectionStringDialogProps;

                await controller["_reducerHandlers"].get("loadFromConnectionString")(
                    controller.state,
                    {
                        connectionString: connectionString,
                    },
                );
            }

            test("should load connection details from connection string with SQL Auth", async () => {
                const parsedDetails = {
                    options: {
                        server: "myServer",
                        database: "myDB",
                        user: "myUser",
                        password: "myPassword",
                        authenticationType: AuthenticationType.SqlLogin,
                    },
                } as ConnectionDetails;

                await runConnectionStringScenario(parsedDetails);

                expect(controller.state.connectionProfile.server).to.equal("myServer");
                expect(controller.state.connectionProfile.database).to.equal("myDB");
                expect(controller.state.connectionProfile.user).to.equal("myUser");
                expect(controller.state.connectionProfile.authenticationType).to.equal(
                    AuthenticationType.SqlLogin,
                );
                expect(controller.state.dialog, "dialog should be closed").to.be.undefined;
            });

            test("should load connection details from connection string with Azure MFA", async () => {
                const parsedDetails = {
                    options: {
                        server: "myServer",
                        database: "myDB",
                        authenticationType: AuthenticationType.AzureMFA,
                    },
                } as ConnectionDetails;

                await runConnectionStringScenario(parsedDetails);

                expect(controller.state.connectionProfile.server).to.equal("myServer");
                expect(controller.state.connectionProfile.database).to.equal("myDB");
                expect(controller.state.connectionProfile.authenticationType).to.equal(
                    AuthenticationType.AzureMFA,
                );
                expect(controller.state.dialog, "dialog should be closed").to.be.undefined;
            });

            test("should load connection details from connection string with ActiveDirectoryDefault", async () => {
                const parsedDetails = {
                    options: {
                        server: "myServer",
                        database: "myDB",
                        authenticationType: AuthenticationType.ActiveDirectoryDefault,
                    },
                } as ConnectionDetails;

                await runConnectionStringScenario(parsedDetails);

                expect(controller.state.connectionProfile.server).to.equal("myServer");
                expect(controller.state.connectionProfile.database).to.equal("myDB");
                expect(controller.state.connectionProfile.authenticationType).to.equal(
                    AuthenticationType.ActiveDirectoryDefault,
                );
                expect(controller.state.dialog, "dialog should be closed").to.be.undefined;
            });

            test("should display error message if connection string has unsupported authentication type", async () => {
                const parsedDetails = {
                    options: {
                        server: "myServer",
                        database: "myDB",
                        authenticationType: "UnknownAuthType", // unsupported
                    },
                } as ConnectionDetails;

                const blankConnectionProfile = deepClone(controller.state.connectionProfile);

                await runConnectionStringScenario(parsedDetails);

                expect(controller.state.connectionProfile).to.deep.equal(
                    blankConnectionProfile,
                    "Connection profile should not be updated",
                );
                expect(
                    (controller.state.dialog as ConnectionStringDialogProps).connectionStringError,
                ).to.contain("UnknownAuthType");
            });

            test("should display error message if parsing connection string throws", async () => {
                const errorMessage = "Parse error";
                await runConnectionStringScenario(undefined, errorMessage);

                expect(
                    (controller.state.dialog as ConnectionStringDialogProps).connectionStringError,
                ).to.contain(errorMessage);
            });
        });

        test("refreshUnauthenticatedTenants", async () => {
            const unauthenticated = mockTenants[1];

            const fakeAuth = {
                getTenants: sandbox.stub().resolves([mockTenants[0], mockTenants[1]]),
            } as unknown as VSCodeAzureSubscriptionProvider;

            sandbox
                .stub(AzureHelpers.VsCodeAzureAuth, "getUnauthenticatedTenants")
                .resolves([unauthenticated]);

            await controller["refreshUnauthenticatedTenants"](controller.state, fakeAuth);

            expect(controller.state.unauthenticatedAzureTenants).to.have.lengthOf(1);
            expect(controller.state.unauthenticatedAzureTenants[0]).to.include({
                tenantId: unauthenticated.tenantId,
                accountId: unauthenticated.account.id,
            });

            expect(controller.state.azureTenantStatus).to.deep.equal([
                {
                    accountId: mockTenants[0].account.id,
                    accountName: mockTenants[0].account.label,
                    signedInTenants: [mockTenants[0].displayName],
                },
            ]);
        });
    });

    suite("external connection drafts", () => {
        let getTenants: sinon.SinonStub;
        let useMsalAuth: sinon.SinonStub;

        setup(() => {
            useMsalAuth = sandbox.stub(AzureUtils, "getUseMsalEntraMfaAuthConfig").returns(true);
            sandbox
                .stub(AzureHelpers, "getAccounts")
                .resolves([{ displayName: "Test account", value: "test-account" }]);
            getTenants = sandbox.stub(AzureHelpers, "getTenants").resolves([
                { displayName: "Test tenant", value: "test-tenant" },
                { displayName: "Other tenant", value: "other-tenant" },
            ]);
            connectionManager.connect.resolves(true);
            connectionManager.listDatabases.resolves(["master", "test-database"]);
            connectionManager.disconnect.resolves();
        });

        async function openExternalDraft(profile: Partial<IConnectionDialogProfile>) {
            controller = new ConnectionDialogWebviewController(
                mockContext,
                mainController,
                mockObjectExplorerProvider,
                profile as IConnectionInfo,
                undefined,
                true,
            );
            observeWebviewReady(controller);
            await controller.initialized;
            await new Promise<void>((resolve) => setImmediate(resolve));
        }

        const profiles: Partial<IConnectionDialogProfile>[] = [
            { server: "uri-server", authenticationType: AuthenticationType.Integrated },
            { server: "uri-server", authenticationType: AuthenticationType.ActiveDirectoryDefault },
            {
                server: "uri-server",
                authenticationType: AuthenticationType.SqlLogin,
                user: "test-user",
                password: "synthetic-password",
            },
            {
                server: "uri-server",
                authenticationType: AuthenticationType.ActiveDirectoryServicePrincipal,
                user: "test-client",
                password: "synthetic-secret",
            },
            {
                server: "uri-server",
                authenticationType: AuthenticationType.AzureMFA,
                accountId: "test-account",
                tenantId: "test-tenant",
            },
            { server: "uri-server", authenticationType: AuthenticationType.AzureMFA },
        ];

        for (const profile of profiles) {
            test(`does not authenticate while prefilling ${profile.authenticationType} ${profile.accountId ?? ""}`, async () => {
                await openExternalDraft(profile);

                expect(controller.state.connectionProfile).to.include(profile);
                expect(controller.state.connectionProfile.encrypt).to.equal("Mandatory");
                expect(controller.state.isEditingConnection).to.be.false;
                expect(controller.state.readyToConnect).to.be.true;
                expect(connectionManager.connect).to.not.have.been.called;
                expect(connectionManager.listDatabases).to.not.have.been.called;
                expect(connectionStore.lookupPassword).to.not.have.been.calledWith(
                    sinon.match({ server: "uri-server" }),
                );
                expect(azureAccountService.getAccountSecurityToken).to.not.have.been.called;
                expect(getTenants).to.not.have.been.called;
            });
        }

        test("does not authenticate on blur or field edits before connection consent", async () => {
            await openExternalDraft({
                server: "uri-server",
                authenticationType: AuthenticationType.ActiveDirectoryDefault,
            });

            for (const server of ["uri-server", "edited-server"]) {
                await controller["_reducerHandlers"].get("formAction")(controller.state, {
                    event: {
                        propertyName: "server",
                        value: server,
                        isAction: false,
                        updateValidation: true,
                    },
                });
            }
            await new Promise<void>((resolve) => setImmediate(resolve));

            expect(connectionManager.connect).to.not.have.been.called;
            expect(connectionManager.listDatabases).to.not.have.been.called;
        });

        test("delayed VS Code account loading does not select an identity or authenticate", async () => {
            useMsalAuth.returns(false);
            loadVscodeEntraDataAsyncStub.restore();
            const accounts = new Deferred<vscode.AuthenticationSessionAccountInformation[]>();
            sandbox.stub(AzureHelpers.VsCodeAzureHelper, "getAccounts").returns(accounts.promise);
            const getVscodeTenants = sandbox.stub(
                AzureHelpers.VsCodeAzureHelper,
                "getTenantsForAccount",
            );

            await openExternalDraft({
                server: "uri-server",
                authenticationType: AuthenticationType.AzureMFA,
            });
            accounts.resolve([mockAccounts.signedInAccount]);
            await controller["_entraDataLoaded"].promise;
            await new Promise<void>((resolve) => setImmediate(resolve));

            expect(controller.state.formComponents.accountId.options).to.not.be.empty;
            expect(controller.state.connectionProfile.accountId).to.be.undefined;
            expect(controller.state.connectionProfile.tenantId).to.be.undefined;
            expect(getVscodeTenants).to.not.have.been.called;
            expect(connectionManager.connect).to.not.have.been.called;
            expect(connectionStore.lookupPassword).to.not.have.been.calledWith(
                sinon.match({ server: "uri-server" }),
            );
        });

        for (const action of ["connect", "testConnection"] as const) {
            test(`${action} explicitly permits authentication to the prefilled server`, async () => {
                await openExternalDraft({
                    server: "uri-server",
                    authenticationType: AuthenticationType.ActiveDirectoryDefault,
                });
                connectionManager.connect.resolves(false);
                sandbox
                    .stub(ConnectionManagerModule, "getSqlConnectionErrorType")
                    .resolves(SqlConnectionErrorType.Generic);
                connectionManager.getConnectionInfo.returns({
                    credentials: controller.state.connectionProfile,
                    errorMessage: "Synthetic connection failure",
                } as ConnectionInfo);

                await controller["_reducerHandlers"].get(action)(controller.state, {});

                expect(connectionManager.connect).to.have.been.calledWith(
                    sinon.match.string,
                    sinon.match({
                        server: "uri-server",
                        authenticationType: AuthenticationType.ActiveDirectoryDefault,
                        encrypt: "Mandatory",
                    }),
                    sinon.match.object,
                );
            });
        }

        test("explicit Test Connection resolves deferred Entra account and tenant defaults", async () => {
            await openExternalDraft({
                server: "uri-server",
                authenticationType: AuthenticationType.AzureMFA,
            });

            await controller["_reducerHandlers"].get("testConnection")(controller.state, {});

            expect(connectionManager.connect).to.have.been.calledWith(
                sinon.match.string,
                sinon.match({
                    server: "uri-server",
                    authenticationType: AuthenticationType.AzureMFA,
                    accountId: "test-account",
                    tenantId: "test-tenant",
                }),
                sinon.match.object,
            );
            expect(controller.state.testConnectionSucceeded).to.be.true;
        });

        test("saving an external draft does not authenticate", async () => {
            stubTelemetry(sandbox);
            connectionStore.saveProfile.callsFake(async (profile) => profile);
            await openExternalDraft({
                server: "uri-server",
                authenticationType: AuthenticationType.Integrated,
            });

            await controller["_reducerHandlers"].get("saveWithoutConnecting")(controller.state, {});

            expect(connectionStore.saveProfile).to.have.been.calledWith(
                sinon.match({ server: "uri-server" }),
            );
            expect(connectionManager.connect).to.not.have.been.called;
            expect(connectionStore.lookupPassword).to.not.have.been.calledWith(
                sinon.match({ server: "uri-server" }),
            );
        });

        test("saved profile initialization still loads credentials and databases", async () => {
            connectionStore.lookupPassword
                .withArgs(sinon.match({ server: "saved-server" }))
                .resolves("saved-password");
            controller = new ConnectionDialogWebviewController(
                mockContext,
                mainController,
                mockObjectExplorerProvider,
                {
                    server: "saved-server",
                    user: "saved-user",
                    authenticationType: AuthenticationType.SqlLogin,
                } as IConnectionInfo,
            );
            observeWebviewReady(controller);
            await controller.initialized;
            await new Promise<void>((resolve) => setImmediate(resolve));

            expect(controller.state.isEditingConnection).to.be.true;
            expect(connectionManager.connect).to.have.been.calledWith(
                sinon.match.string,
                sinon.match({
                    server: "saved-server",
                    user: "saved-user",
                    password: "saved-password",
                }),
                sinon.match.object,
            );
            expect(connectionManager.listDatabases).to.have.been.called;
        });
    });

    test("getAzureActionButtons", async () => {
        // Tests the MSAL path (non-VS-Code-accounts)
        stubUseMsalEntraMfaAuthConfig(sandbox, true);
        controller.state.connectionProfile.authenticationType = AuthenticationType.AzureMFA;
        controller.state.connectionProfile.accountId = "TestEntraAccountId";

        const actionButtons = await controller["getAzureActionButtons"]();
        expect(actionButtons.length).to.equal(1, "Should always have the Sign In button");
        expect(actionButtons[0].id).to.equal("azureSignIn");

        controller.state.connectionProfile.authenticationType = AuthenticationType.AzureMFA;
        controller.state.connectionProfile.accountId = "TestUserId";

        const buttons = await controller["getAzureActionButtons"]();
        expect(buttons.length).to.equal(1, "Should not surface token refresh for MSAL auth");
        expect(buttons[0].id).to.equal("azureSignIn");
        expect(azureAccountService.getAccountSecurityToken).to.not.have.been.called;
        expect(messageBoxes.showErrorMessage).to.not.have.been.called;
    });

    suite("database loading", () => {
        const sqlLoginProfile: IConnectionDialogProfile = {
            server: "localhost",
            authenticationType: AuthenticationType.SqlLogin,
            user: "sa",
            password: "Password1!",
            groupId: ConnectionConfig.ROOT_GROUP_ID,
        } as IConnectionDialogProfile;

        setup(() => {
            connectionManager.connect.resolves(true);
            connectionManager.listDatabases.resolves(["master", "tempdb", "mydb"]);
            connectionManager.disconnect.resolves();
        });

        test("isConnectionReadyForDatabaseFetch", () => {
            const check = (profile: IConnectionDialogProfile) =>
                controller["isConnectionReadyForDatabaseFetch"](profile);

            // Missing server — always false
            expect(check({ ...sqlLoginProfile, server: "" })).to.be.false;

            // SqlLogin — requires user + password
            expect(check({ ...sqlLoginProfile, user: "" })).to.be.false;
            expect(check({ ...sqlLoginProfile, password: "" })).to.be.false;
            expect(check({ ...sqlLoginProfile })).to.be.true;

            // AzureMFA — requires accountId
            expect(
                check({
                    server: "localhost",
                    authenticationType: AuthenticationType.AzureMFA,
                } as IConnectionDialogProfile),
            ).to.be.false;
            expect(
                check({
                    server: "localhost",
                    authenticationType: AuthenticationType.AzureMFA,
                    accountId: "user@example.com",
                } as IConnectionDialogProfile),
            ).to.be.true;

            // Integrated and ActiveDirectoryDefault — server only
            expect(
                check({
                    server: "localhost",
                    authenticationType: AuthenticationType.Integrated,
                } as IConnectionDialogProfile),
            ).to.be.true;
            expect(
                check({
                    server: "localhost",
                    authenticationType: AuthenticationType.ActiveDirectoryDefault,
                } as IConnectionDialogProfile),
            ).to.be.true;
        });

        test("buildDatabaseFetchKey includes connection fields but excludes password", () => {
            const base = {
                server: "myServer",
                authenticationType: AuthenticationType.SqlLogin,
                user: "sa",
                accountId: "acc1",
                tenantId: "ten1",
            } as IConnectionDialogProfile;

            controller.state.connectionProfile = { ...base, password: "pw1" };
            const key1 = controller["buildDatabaseFetchKey"]();
            controller.state.connectionProfile = { ...base, password: "pw2" };
            const key2 = controller["buildDatabaseFetchKey"]();

            expect(key1)
                .to.include("myServer")
                .and.include("sa")
                .and.include("acc1")
                .and.include("ten1");
            expect(key1).to.not.include("pw1");
            expect(key1).to.equal(key2, "password changes should not bust the cache key");
        });

        suite("loadDatabaseList", () => {
            test("success: populates options and clears loadStatus", async () => {
                controller.state.connectionProfile = { ...sqlLoginProfile };
                await controller["loadDatabaseList"]();

                const dbComponent = controller.state.formComponents["database"];
                expect(dbComponent.options).to.have.lengthOf(3);
                // user DBs first, then system DBs, each group sorted alphabetically
                expect(dbComponent.options.map((o) => o.value)).to.deep.equal([
                    "mydb",
                    "master",
                    "tempdb",
                ]);
                expect(dbComponent.options.map((o) => o.groupName)).to.deep.equal([
                    Loc.userDatabasesGroup,
                    Loc.systemDatabasesGroup,
                    Loc.systemDatabasesGroup,
                ]);
                expect(dbComponent.loadStatus).to.be.undefined;
                expect(connectionManager.disconnect.calledOnce).to.be.true;
            });

            test("success: caches result so second call skips connect", async () => {
                controller.state.connectionProfile = { ...sqlLoginProfile };
                await controller["loadDatabaseList"]();
                expect(connectionManager.connect.calledOnce).to.be.true;

                await controller["loadDatabaseList"]();
                expect(
                    connectionManager.connect.calledOnce,
                    "second call should be served from cache without connecting",
                ).to.be.true;

                const dbComponent = controller.state.formComponents["database"];
                expect(dbComponent.options).to.have.lengthOf(3);
                expect(dbComponent.loadStatus).to.be.undefined;
            });

            test("failed connection: sets error loadStatus with connection error message", async () => {
                const errorMessage = "Login failed for user 'sa'";
                connectionManager.connect.resolves(false);
                connectionManager.getConnectionInfo.returns({
                    errorMessage,
                    errorNumber: 18456,
                    messages: errorMessage,
                    credentials: { server: "localhost", user: "sa" },
                } as ConnectionInfo);
                sandbox
                    .stub(ConnectionManagerModule, "getSqlConnectionErrorType")
                    .resolves(SqlConnectionErrorType.Generic);

                controller.state.connectionProfile = { ...sqlLoginProfile };
                await controller["loadDatabaseList"]();

                const dbComponent = controller.state.formComponents["database"];
                expect(dbComponent.loadStatus?.status).to.equal(ApiStatus.Error);
                expect(dbComponent.loadStatus?.message).to.equal(
                    Loc.unableToLoadDatabaseList(errorMessage),
                );
                expect(connectionManager.disconnect.calledOnce).to.be.true;
            });

            test("TrustServerCertificate error: message contains trust cert guidance", async () => {
                connectionManager.connect.resolves(false);
                connectionManager.getConnectionInfo.returns({
                    errorMessage: "connection failed",
                    errorNumber: 0,
                    messages: "",
                    credentials: { server: "localhost", user: "sa" },
                } as ConnectionInfo);
                sandbox
                    .stub(ConnectionManagerModule, "getSqlConnectionErrorType")
                    .resolves(SqlConnectionErrorType.TrustServerCertificateNotEnabled);

                controller.state.connectionProfile = { ...sqlLoginProfile };
                await controller["loadDatabaseList"]();

                const dbComponent = controller.state.formComponents["database"];
                expect(dbComponent.loadStatus?.status).to.equal(ApiStatus.Error);
                expect(dbComponent.loadStatus?.message).to.equal(
                    Loc.unableToLoadDatabaseList(
                        ConnectionLoc.trustServerCertificateMustBeEnabledMessage,
                    ),
                );
            });

            test("exception during fetch: sets error loadStatus", async () => {
                const errorMessage = "network timeout";
                connectionManager.connect.rejects(new Error(errorMessage));

                controller.state.connectionProfile = { ...sqlLoginProfile };
                await controller["loadDatabaseList"]();

                const dbComponent = controller.state.formComponents["database"];
                expect(dbComponent.loadStatus?.status).to.equal(ApiStatus.Error);
                expect(dbComponent.loadStatus?.message).to.include(errorMessage);
                expect(connectionManager.disconnect.calledOnce).to.be.true;
            });

            test("superseded request does not update state", async () => {
                let resolveConnect: (val: boolean) => void;
                connectionManager.connect.returns(
                    new Promise((res) => {
                        resolveConnect = res;
                    }),
                );

                controller.state.connectionProfile = { ...sqlLoginProfile };

                // Start first fetch (will hang on connect)
                const firstFetch = controller["loadDatabaseList"]();

                // Increment token to supersede it
                controller["_dbFetchCounter"]++;

                // Resolve the connect so the first fetch can continue to completion
                resolveConnect(true);
                await firstFetch;

                // State should not have been updated by the superseded first fetch
                const dbComponent = controller.state.formComponents["database"];
                expect(dbComponent.options).to.deep.equal(
                    [],
                    "superseded fetch should not populate options",
                );
            });
        });

        suite("afterSetFormProperty integration", () => {
            async function setFormProperty(
                propertyName: keyof IConnectionDialogProfile,
                value: string,
                isBlur = false,
            ) {
                await controller["_reducerHandlers"].get("formAction")(controller.state, {
                    event: { propertyName, value, isAction: false, updateValidation: isBlur },
                });
            }

            async function blurFormProperty(
                propertyName: keyof IConnectionDialogProfile,
                value: string,
            ) {
                return setFormProperty(propertyName, value, true);
            }

            async function flushMicrotasks() {
                // Allow fire-and-forget loadDatabaseList to complete
                await new Promise<void>((resolve) => setImmediate(resolve));
            }

            test("triggers fetch on blur when sufficient SqlLogin credentials are set", async () => {
                controller.state.connectionProfile = { ...sqlLoginProfile };

                await blurFormProperty("server", "localhost");
                await flushMicrotasks();

                expect(
                    connectionManager.connect.calledOnce,
                    "should connect when all SqlLogin fields are present and field is blurred",
                ).to.be.true;
            });

            test("does not trigger fetch on change (only on blur)", async () => {
                controller.state.connectionProfile = { ...sqlLoginProfile };

                await setFormProperty("server", "localhost");
                await flushMicrotasks();

                expect(
                    connectionManager.connect.called,
                    "should not connect on keystroke change, only on blur",
                ).to.be.false;
            });

            test("clears database options when auth info becomes insufficient", async () => {
                controller.state.connectionProfile = { ...sqlLoginProfile };

                // First load databases successfully
                await controller["loadDatabaseList"]();
                expect(controller.state.formComponents["database"].options).to.have.lengthOf(3);

                // Now remove the user on blur, making info insufficient
                await blurFormProperty("user", "");

                const dbComponent = controller.state.formComponents["database"];
                expect(dbComponent.options).to.deep.equal(
                    [],
                    "options should be cleared when auth is incomplete",
                );
                expect(dbComponent.loadStatus).to.be.undefined;
            });

            test("does not re-fetch when fetchKey is unchanged", async () => {
                controller.state.connectionProfile = { ...sqlLoginProfile };

                await controller["loadDatabaseList"]();
                expect(connectionManager.connect.calledOnce).to.be.true;

                await blurFormProperty("server", sqlLoginProfile.server);
                await flushMicrotasks();

                expect(
                    connectionManager.connect.calledOnce,
                    "should not re-fetch when fetchKey is unchanged",
                ).to.be.true;
            });
        });
    });

    test("getAzureActionButtons uses VS Code sign-in when VS Code account mode is enabled", async () => {
        loadVscodeEntraDataAsyncStub.restore();
        stubUseMsalEntraMfaAuthConfig(sandbox, false);

        sandbox
            .stub(AzureHelpers.VsCodeAzureHelper, "getAccounts")
            .resolves([mockAccounts.signedInAccount]);
        sandbox
            .stub(AzureHelpers.VsCodeAzureHelper, "getTenantsForAccount")
            .resolves([mockTenants[0], mockTenants[1]]);

        const signInStub = sandbox.stub().callsFake(() => {
            return true;
        });

        sandbox.stub(AzureHelpers.VsCodeAzureHelper, "getProvider").returns({
            signIn: signInStub,
        } as unknown as VSCodeAzureSubscriptionProvider);

        controller.state.connectionProfile.authenticationType = AuthenticationType.AzureMFA;
        controller.state.connectionProfile.accountId = mockAccounts.signedInAccount.id;

        const buttons = await controller["getAzureActionButtons"]();
        expect(buttons).to.have.lengthOf(1);
        expect(buttons[0].id).to.equal("azureSignIn");

        await buttons[0].callback();

        expect(signInStub).to.have.been.calledOnce;
    });

    suite("Server and port handling", () => {
        test("splits a combined 'server,port' into separate server and port fields on load", async () => {
            connectionStore.lookupPassword.resolves("");

            const result = await controller["initializeConnectionForDialog"]({
                server: "localhost,1433",
                database: "master",
                password: "pw",
            } as IConnectionDialogProfile);

            expect(result.server).to.equal("localhost");
            expect(result.port).to.equal(1433);
        });

        test("leaves the server untouched on load when it has no port", async () => {
            connectionStore.lookupPassword.resolves("");

            const result = await controller["initializeConnectionForDialog"]({
                server: "localhost",
                database: "master",
                password: "pw",
            } as IConnectionDialogProfile);

            expect(result.server).to.equal("localhost");
            expect(result.port).to.be.undefined;
        });

        test("leaves the server untouched on load when the port is not a number", async () => {
            connectionStore.lookupPassword.resolves("");

            const result = await controller["initializeConnectionForDialog"]({
                server: "localhost,namedInstance",
                database: "master",
                password: "pw",
            } as IConnectionDialogProfile);

            expect(result.server).to.equal("localhost,namedInstance");
            expect(result.port).to.be.undefined;
        });

        test("combines separate server and port into 'server,port' for serialization", () => {
            const connection = {
                server: "localhost",
                port: 1433,
            } as IConnectionDialogProfile;

            controller["combineServerAndPort"](connection);

            expect(connection.server).to.equal("localhost,1433");
            expect(connection.port).to.be.undefined;
        });

        test("does not append a comma when the port is blank", () => {
            const connection = {
                server: "localhost",
            } as IConnectionDialogProfile;
            Object.assign(connection, { port: "" });

            controller["combineServerAndPort"](connection);

            expect(connection.server).to.equal("localhost");
            expect(connection.port).to.be.undefined;
        });

        test("accepts a blank port", () => {
            const validation = controller.state.formComponents.port.validate(controller.state, "");

            expect(validation.isValid).to.be.true;
            expect(validation.validationMessage).to.equal("");
        });

        test("rejects a nonnumeric port", () => {
            const validation = controller.state.formComponents.port.validate(
                controller.state,
                "not-a-port",
            );

            expect(validation.isValid).to.be.false;
            expect(validation.validationMessage).to.not.equal("");
        });

        test("does not combine when the server already contains a port", () => {
            const connection = {
                server: "localhost,1500",
                port: 1433,
            } as IConnectionDialogProfile;

            controller["combineServerAndPort"](connection);

            expect(connection.server).to.equal("localhost,1500");
            expect(connection.port).to.be.undefined;
        });

        test("leaves the server unchanged when no port is set", () => {
            const connection = {
                server: "localhost",
            } as IConnectionDialogProfile;

            controller["combineServerAndPort"](connection);

            expect(connection.server).to.equal("localhost");
            expect(connection.port).to.be.undefined;
        });
    });
});
