/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as vscode from "vscode";
import * as sinon from "sinon";
import sinonChai from "sinon-chai";
import * as chai from "chai";
import { expect } from "chai";
import * as jsonRpc from "vscode-jsonrpc/node";

import { ConnectionDialogWebviewController } from "../../src/connectionconfig/connectionDialogWebviewController";
import {
    Common as CommonLoc,
    ConnectionDialog as Loc,
    Connection as ConnectionLoc,
} from "../../src/constants/locConstants";
import MainController from "../../src/controllers/mainController";
import { ObjectExplorerProvider } from "../../src/objectExplorer/objectExplorerProvider";
import {
    AddFirewallRuleRequest,
    AuthenticationType,
    BrowseCollectionsResult,
    ConnectionDialogInitialData,
    ConnectionDialogMessageButtons,
    ConnectionInputMode,
    ConnectionLists,
    ConnectionSubmitAction,
    DatabaseListErrorReason,
    DatabaseListResult,
    DeleteSavedConnectionRequest,
    GetBrowseCollectionsRequest,
    GetBrowseTenantsRequest,
    GetBrowseTenantSignInStatusRequest,
    GetConnectionDialogInitialDataRequest,
    GetConnectionListsRequest,
    GetDatabaseListRequest,
    IConnectionDialogProfile,
    LoadConnectionRequest,
    LoadedConnection,
    MessageButtonClickedNotification,
    SetAzureDataStudioImportVisibleNotification,
    ParseConnectionStringRequest,
    ParseConnectionStringResult,
    RemoveRecentConnectionRequest,
    SignIntoBrowseTenantRequest,
    SignIntoEntraAccountRequest,
    SubmitConnectionParams,
    SubmitConnectionRequest,
    SubmitConnectionResult,
    ToggleBrowseFavoriteRequest,
    BrowseTenantsResult,
    EntraSignInResult,
    BrowseTenantSignInResult,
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
import { ConnectionDetails, IAccount } from "vscode-mssql";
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
    stubWebviewConnectionRpc,
    stubWebviewPanel,
} from "./utils";
import { mockAccounts, mockServerName, mockUserName, mockTenants } from "./azureHelperStubs";
import * as AzureHelpers from "../../src/connectionconfig/azureHelpers";
import { CreateSessionResponse } from "../../src/models/contracts/objectExplorer/createSessionRequest";
import { TreeNodeInfo } from "../../src/objectExplorer/nodes/treeNodeInfo";
import { ConnectionConfig } from "../../src/connectionconfig/connectionconfig";
import { multiple_matching_tokens_error } from "../../src/azure/constants";
import { MsalAzureController } from "../../src/azure/msal/msalAzureController";
import { errorPasswordExpired, Links } from "../../src/constants/constants";
import { FirewallRuleSpec } from "../../src/sharedInterfaces/firewallRule";
import { FirewallService } from "../../src/firewall/firewallService";

chai.use(sinonChai);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Handler = (params?: any) => Promise<any>;

suite("ConnectionDialogWebviewController Tests", () => {
    let sandbox: sinon.SinonSandbox;

    let controller: ConnectionDialogWebviewController;
    let mockContext: vscode.ExtensionContext;
    let mainController: MainController;
    let connectionManager: sinon.SinonStubbedInstance<ConnectionManager>;
    let connectionStore: sinon.SinonStubbedInstance<ConnectionStore>;
    let connectionConfig: sinon.SinonStubbedInstance<ConnectionConfig>;
    let connectionUi: sinon.SinonStubbedInstance<ConnectionUI>;
    let mockObjectExplorerProvider: sinon.SinonStubbedInstance<ObjectExplorerProvider>;
    let azureAccountService: sinon.SinonStubbedInstance<AzureAccountService>;
    let serviceClientMock: sinon.SinonStubbedInstance<SqlToolsServerClient>;
    let requestHandlers: Map<string, Handler>;
    let notificationHandlers: Map<string, Handler>;
    let panel: vscode.WebviewPanel;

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

    /** Calls the request handler that the controller registered for this request type. */
    function request<P, R>(type: jsonRpc.RequestType<P, R, void>, params?: P): Promise<R> {
        const handler = requestHandlers.get(type.method);
        expect(handler, `no handler registered for ${type.method}`).to.not.be.undefined;
        return handler!(params) as Promise<R>;
    }

    async function createController(
        connectionToEdit?: IConnectionDialogProfile,
        initialConnectionGroup?: IConnectionGroup,
        openAsNewDraft?: boolean,
    ): Promise<ConnectionDialogWebviewController> {
        const rpc = stubWebviewConnectionRpc(sandbox);
        requestHandlers = rpc.requestHandlers as unknown as Map<string, Handler>;
        notificationHandlers = rpc.notificationHandlers as unknown as Map<string, Handler>;
        (jsonRpc.createMessageConnection as sinon.SinonStub).returns(rpc.connection);

        controller = new ConnectionDialogWebviewController(
            mockContext,
            mainController,
            mockObjectExplorerProvider,
            connectionToEdit,
            initialConnectionGroup,
            openAsNewDraft,
        );
        observeWebviewReady(controller);
        await controller.initialized;
        return controller;
    }

    setup(async () => {
        sandbox = sinon.createSandbox();
        initializeIconUtils();
        stubTelemetry(sandbox);
        stubUserSurvey(sandbox);

        const globalState = {
            get: sandbox.stub().callsFake((_key, defaultValue) => defaultValue),
        } as unknown as vscode.Memento;

        mockContext = {
            extensionUri: vscode.Uri.parse("file://fakePath"),
            extensionPath: "fakePath",
            subscriptions: [],
            globalState,
        } as unknown as vscode.ExtensionContext;
        stubMessageBoxes(sandbox);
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

        connectionConfig.getGroupById.returns({
            id: ConnectionConfig.ROOT_GROUP_ID,
            name: ConnectionConfig.ROOT_GROUP_ID,
            configSource: vscode.ConfigurationTarget.Global,
        } as IConnectionGroup);
        connectionUi.getConnectionGroupOptions.resolves([]);

        connectionStore.getMaxRecentConnectionsCount.returns(5);
        connectionStore.readAllConnections.resolves([testMruConnection, testSavedConnection]);
        connectionStore.lookupPassword.resolves(undefined);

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

        panel = stubWebviewPanel(sandbox);
        sandbox.stub(vscode.window, "createWebviewPanel").returns(panel);
        sandbox.stub(jsonRpc, "createMessageConnection");

        await createController();
    });

    teardown(() => {
        sandbox.restore();
    });

    suite("Initialization", () => {
        test("keeps no webview state", () => {
            expect(controller.state).to.deep.equal({});
        });

        test("returns the form and a default profile for a new connection", async () => {
            const data = await request<void, ConnectionDialogInitialData>(
                GetConnectionDialogInitialDataRequest.type,
            );

            expect(data.connection).to.deep.equal({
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
            });
            expect(data.defaultConnection).to.deep.include({
                connectTimeout: 30,
                applicationName: "vscode-mssql",
            });
            expect(data.formMessage).to.be.undefined;
            expect(data.isEditingConnection).to.be.false;
            expect(data.editingConnectionDisplayName).to.be.undefined;
            expect(data.formComponents).to.contain.all.keys([
                "server",
                "user",
                "profileName",
                "savePassword",
                "accountId",
                "tenantId",
                "connectionString",
            ]);
            expect(data.connectionComponents.mainOptions).to.deep.equal([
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
        });

        test("form specs carry no functions, so they survive serialization", async () => {
            const data = await request<void, ConnectionDialogInitialData>(
                GetConnectionDialogInitialDataRequest.type,
            );

            const functionPaths: string[] = [];
            const visit = (value: unknown, path: string) => {
                if (typeof value === "function") {
                    functionPaths.push(path);
                } else if (value && typeof value === "object") {
                    for (const [key, child] of Object.entries(value)) {
                        visit(child, `${path}.${key}`);
                    }
                }
            };
            visit(data.formComponents, "formComponents");

            expect(functionPaths).to.be.empty;
        });

        test("loads the connection to edit", async () => {
            const editedConnection = {
                profileName: "Test Server to Edit",
                server: "SavedServer,1500",
                database: "SavedDatabase",
                authenticationType: AuthenticationType.SqlLogin,
                user: "testUser",
                password: "testPassword",
                groupId: "test-group-id",
            } as IConnectionDialogProfile;

            await createController(editedConnection);
            const data = await request<void, ConnectionDialogInitialData>(
                GetConnectionDialogInitialDataRequest.type,
            );

            expect(data.connection.server).to.equal("SavedServer");
            expect(data.connection.port).to.equal(1500);
            expect(data.connection.groupId).to.equal("test-group-id");
            expect(data.isEditingConnection).to.be.true;
            expect(data.editingConnectionDisplayName).to.not.be.undefined;
            expect(controller["_connectionBeingEdited"]).to.deep.include({
                profileName: "Test Server to Edit",
                server: "SavedServer",
                password: "testPassword",
            });
        });

        test("prefills an initial draft without editing the saved connection", async () => {
            await createController(
                {
                    id: "existing-id",
                    profileName: "Existing",
                    server: "server",
                    groupId: "some-group",
                } as IConnectionDialogProfile,
                undefined,
                true /* openAsNewDraft */,
            );
            const data = await request<void, ConnectionDialogInitialData>(
                GetConnectionDialogInitialDataRequest.type,
            );

            expect(data.isEditingConnection).to.be.false;
            expect(data.connection.id).to.be.undefined;
            expect(data.connection.profileName).to.equal("Existing");
            expect(data.connection.groupId).to.equal(ConnectionConfig.ROOT_GROUP_ID);
            expect(controller["_connectionBeingEdited"]).to.be.undefined;
        });

        test("uses the initial connection group when one is given", async () => {
            await createController(undefined, {
                id: "group-1",
                name: "Group 1",
            } as IConnectionGroup);
            const data = await request<void, ConnectionDialogInitialData>(
                GetConnectionDialogInitialDataRequest.type,
            );

            expect(data.connection.groupId).to.equal("group-1");
        });

        test("normalizes a compatible Entra account ID", async () => {
            stubUseMsalEntraMfaAuthConfig(sandbox, true);
            await createController({
                server: "server",
                authenticationType: AuthenticationType.AzureMFA,
                accountId: "testuserid.some-tenant",
            } as IConnectionDialogProfile);
            const data = await request<void, ConnectionDialogInitialData>(
                GetConnectionDialogInitialDataRequest.type,
            );

            expect(data.connection.accountId).to.equal("TestUserId");
            expect(data.formMessage).to.be.undefined;
        });

        test("offers sign-in when the Entra account is not found", async () => {
            stubUseMsalEntraMfaAuthConfig(sandbox, true);
            await createController({
                server: "server",
                authenticationType: AuthenticationType.AzureMFA,
                accountId: "missing-account",
                tenantId: "tenant",
            } as IConnectionDialogProfile);
            const data = await request<void, ConnectionDialogInitialData>(
                GetConnectionDialogInitialDataRequest.type,
            );

            expect(data.connection.accountId).to.be.undefined;
            expect(data.connection.tenantId).to.be.undefined;
            expect(data.formMessage?.buttons).to.deep.equal([
                { id: ConnectionDialogMessageButtons.signInToAzure, label: Loc.signIn },
            ]);
        });

        suite("Configuration location", () => {
            test("new connection inherits its workspace parent location", () => {
                connectionConfig.getGroupById.returns({
                    id: "workspace-parent",
                    name: "Workspace Parent",
                    parentId: ConnectionConfig.ROOT_GROUP_ID,
                    configSource: vscode.ConfigurationTarget.Workspace,
                });

                const preparedConnection = controller["prepareConnectionForSave"]({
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

            test("new connection inherits its workspace folder parent location", () => {
                const workspaceFolderUri = vscode.Uri.file("/workspace/folder").toString();
                connectionConfig.getGroupById.returns({
                    id: "folder-parent",
                    name: "Folder Parent",
                    parentId: ConnectionConfig.ROOT_GROUP_ID,
                    configSource: vscode.ConfigurationTarget.WorkspaceFolder,
                    workspaceFolderUri,
                });

                const preparedConnection = controller["prepareConnectionForSave"]({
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
    });

    suite("Connection lists", () => {
        test("returns saved and recent connections using the configured MRU limit", async () => {
            const lists = await request<void, ConnectionLists>(GetConnectionListsRequest.type);

            expect(connectionStore.readAllConnections).to.have.been.calledWith(true, 5);
            expect(lists.savedConnections).to.have.lengthOf(1);
            expect(lists.savedConnections[0].connection).to.deep.include(testSavedConnection);
            expect(lists.savedConnections[0].displayName).to.contain("SavedServer");
            expect(lists.recentConnections).to.have.lengthOf(1);
            expect(lists.recentConnections[0].connection).to.deep.include(testMruConnection);
        });

        test("hides the recent profile name when the saved profile database differs", async () => {
            connectionStore.readAllConnections.resolves([
                {
                    id: "shared-profile-id",
                    profileName: "Shared Profile",
                    profileSource: CredentialsQuickPickItemType.Mru,
                    server: "SharedServer",
                    database: "RecentDatabase",
                } as IConnectionProfileWithSource,
                {
                    id: "shared-profile-id",
                    profileName: "Shared Profile",
                    profileSource: CredentialsQuickPickItemType.Profile,
                    server: "SharedServer",
                    database: "SavedDatabase",
                } as IConnectionProfileWithSource,
            ]);

            const lists = await request<void, ConnectionLists>(GetConnectionListsRequest.type);

            expect(lists.recentConnections[0].connection.profileName).to.be.undefined;
            expect(lists.savedConnections[0].connection.profileName).to.equal("Shared Profile");
        });

        test("keeps the recent profile name when one database is empty and the other is master", async () => {
            connectionStore.readAllConnections.resolves([
                {
                    id: "shared-profile-id",
                    profileName: "Shared Profile",
                    profileSource: CredentialsQuickPickItemType.Mru,
                    server: "SharedServer",
                    database: "",
                } as IConnectionProfileWithSource,
                {
                    id: "shared-profile-id",
                    profileName: "Shared Profile",
                    profileSource: CredentialsQuickPickItemType.Profile,
                    server: "SharedServer",
                    database: "master",
                } as IConnectionProfileWithSource,
            ]);

            const lists = await request<void, ConnectionLists>(GetConnectionListsRequest.type);

            expect(lists.recentConnections[0].connection.profileName).to.equal("Shared Profile");
        });

        test("removing a recent connection clears only the MRU entry", async () => {
            let current: IConnectionProfileWithSource[] = [testSavedConnection, testMruConnection];
            connectionStore.readAllConnections.callsFake(async () => current);
            connectionStore.removeRecentlyUsed.callsFake(async () => {
                current = [testSavedConnection];
            });

            const lists = await request(RemoveRecentConnectionRequest.type, testMruConnection);

            expect(connectionStore.removeRecentlyUsed).to.have.been.calledWith(testMruConnection);
            expect(lists.recentConnections).to.be.empty;
            expect(lists.savedConnections).to.have.lengthOf(1);
        });

        test("deleting a saved connection returns undefined when the user cancels", async () => {
            sandbox.stub(vscode.window, "showQuickPick").resolves(CommonLoc.cancel as never);

            const lists = await request(DeleteSavedConnectionRequest.type, testSavedConnection);

            expect(lists).to.be.undefined;
            expect(connectionStore.removeProfile).to.not.have.been.called;
        });

        test("deleting a saved connection returns the new lists when confirmed", async () => {
            sandbox.stub(vscode.window, "showQuickPick").resolves(CommonLoc.delete as never);

            const lists = await request(DeleteSavedConnectionRequest.type, testSavedConnection);

            expect(connectionStore.removeProfile).to.have.been.calledOnce;
            expect(lists).to.not.be.undefined;
        });
    });

    suite("LoadConnection", () => {
        const savedConnection = {
            id: "saved-id",
            profileName: "Saved",
            server: "server",
            authenticationType: AuthenticationType.Integrated,
            groupId: "group",
        } as IConnectionDialogProfile;

        test("edits a saved connection", async () => {
            const loaded = await request<unknown, LoadedConnection>(LoadConnectionRequest.type, {
                connection: savedConnection,
                asNewDraft: false,
            });

            expect(loaded.isEditingConnection).to.be.true;
            expect(loaded.connection.id).to.equal("saved-id");
            expect(controller["_connectionBeingEdited"]?.id).to.equal("saved-id");
        });

        test("copies a connection into a new draft", async () => {
            await request(LoadConnectionRequest.type, {
                connection: savedConnection,
                asNewDraft: false,
            });
            const loaded = await request<unknown, LoadedConnection>(LoadConnectionRequest.type, {
                connection: savedConnection,
                asNewDraft: true,
            });

            expect(loaded.isEditingConnection).to.be.false;
            expect(loaded.connection.id).to.be.undefined;
            expect(loaded.connection.profileName).to.be.undefined;
            expect(loaded.connection.groupId).to.equal("group");
            expect(controller["_connectionBeingEdited"]).to.be.undefined;
        });
    });

    suite("Submit", () => {
        let mockConnectionNode: TreeNodeInfo;
        const testConnection = {
            server: "localhost",
            user: "testUser",
            password: "testPassword",
            authenticationType: AuthenticationType.SqlLogin,
            groupId: ConnectionConfig.ROOT_GROUP_ID,
        } as IConnectionDialogProfile;

        function submit(
            action: ConnectionSubmitAction,
            connection: IConnectionDialogProfile = testConnection,
        ): Promise<SubmitConnectionResult> {
            return request<SubmitConnectionParams, SubmitConnectionResult>(
                SubmitConnectionRequest.type,
                { connection, action, inputMode: ConnectionInputMode.Parameters },
            );
        }

        function stubConnectionFailure(errorType: SqlConnectionErrorType, errorMessage: string) {
            connectionManager.connect.resolves(false);
            connectionManager.getConnectionInfo.returns({
                errorNumber:
                    errorType === SqlConnectionErrorType.PasswordExpired ? errorPasswordExpired : 0,
                errorMessage,
                messages: errorMessage,
                credentials: { server: mockServerName, user: mockUserName },
            } as ConnectionInfo);
            sandbox.stub(ConnectionManagerModule, "getSqlConnectionErrorType").resolves(errorType);
        }

        setup(() => {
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
            mockObjectExplorerProvider.createSession.resolves({
                sessionId: "testSessionId",
                rootNode: mockConnectionNode,
                success: true,
            } as CreateSessionResponse);
            mainController.objectExplorerTree = {
                reveal: sandbox.stub().resolves(),
            } as unknown as vscode.TreeView<TreeNodeInfo>;
        });

        test("connect tests, saves, opens a session, and closes the dialog", async () => {
            connectionManager.connect.resolves(true);

            const result = await submit(ConnectionSubmitAction.Connect);

            expect(result.status).to.equal(ApiStatus.Loaded);
            expect(connectionManager.connect).to.have.been.calledOnce;
            expect(connectionStore.saveProfile).to.have.been.calledOnce;
            expect(mockObjectExplorerProvider.createSession).to.have.been.calledOnce;
            expect(panel.dispose).to.have.been.called;
        });

        test("connect combines server and port", async () => {
            connectionManager.connect.resolves(true);

            await submit(ConnectionSubmitAction.Connect, { ...testConnection, port: 1500 });

            expect(connectionStore.saveProfile).to.have.been.calledWith(
                sinon.match({ server: "localhost,1500" }),
            );
        });

        test("connect updates an edited connection with the final saved fields", async () => {
            connectionManager.connect.resolves(true);
            connectionStore.updateProfile.callsFake(async (profile) => {
                profile.server = "latest-server";
                profile.database = "latest-database";
                delete profile.containerName;
                return true;
            });
            await request(LoadConnectionRequest.type, {
                connection: { ...testConnection, id: "editing-profile", containerName: "old" },
                asNewDraft: false,
            });

            await submit(ConnectionSubmitAction.Connect, {
                ...testConnection,
                id: "editing-profile",
            });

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

        test("test connection only checks connectivity", async () => {
            connectionManager.connect.resolves(true);

            const result = await submit(ConnectionSubmitAction.TestConnection);

            expect(result.status).to.equal(ApiStatus.Loaded);
            expect(connectionManager.connect).to.have.been.calledOnce;
            expect(connectionStore.saveProfile).to.not.have.been.called;
            expect(mockObjectExplorerProvider.createSession).to.not.have.been.called;
            expect(panel.dispose).to.not.have.been.called;
        });

        test("save without connecting only saves", async () => {
            const result = await submit(ConnectionSubmitAction.SaveWithoutConnecting);

            expect(result.status).to.equal(ApiStatus.Loaded);
            expect(connectionManager.connect).to.not.have.been.called;
            expect(connectionStore.saveProfile).to.have.been.calledOnce;
            expect(panel.dispose).to.have.been.called;
        });

        test("keeps an edited connection open when updating is canceled", async () => {
            connectionStore.updateProfile.resolves(false);
            await request(LoadConnectionRequest.type, {
                connection: { ...testConnection, id: "editing-profile" },
                asNewDraft: false,
            });

            const result = await submit(ConnectionSubmitAction.SaveWithoutConnecting);

            expect(result.status).to.equal(ApiStatus.NotStarted);
            expect(panel.dispose).to.not.have.been.called;
        });

        test("asks to trust the server certificate", async () => {
            stubConnectionFailure(
                SqlConnectionErrorType.TrustServerCertificateNotEnabled,
                "Trust server certificate required",
            );

            const result = await submit(ConnectionSubmitAction.TestConnection);

            expect(result.status).to.equal(ApiStatus.Error);
            expect(result.dialog?.type).to.equal("trustServerCert");
            expect(result.formMessage).to.be.undefined;
        });

        test("offers to clear the token cache for multiple_matching_tokens_error", async () => {
            const errorMessage = `Error: Connection failed due to ${multiple_matching_tokens_error}`;
            connectionManager.connect.rejects(new Error(errorMessage));

            const result = await submit(ConnectionSubmitAction.Connect);

            expect(result.status).to.equal(ApiStatus.Error);
            expect(result.formMessage?.message).to.equal(errorMessage);
            expect(result.formMessage?.buttons).to.deep.equal([
                {
                    id: ConnectionDialogMessageButtons.clearTokenCache,
                    label: Loc.clearTokenCache,
                },
            ]);
        });

        test("reports an Object Explorer session failure", async () => {
            const errorMessage = "Test createSession error";
            mockObjectExplorerProvider.createSession.rejects(new Error(errorMessage));
            connectionManager.connect.resolves(true);

            const result = await submit(ConnectionSubmitAction.Connect);

            expect(result.status).to.equal(ApiStatus.Error);
            expect(result.formMessage?.message).to.equal(errorMessage);
            expect(panel.dispose).to.not.have.been.called;
        });

        test("adds Kerberos guidance to an unhandled Kerberos error", async () => {
            const errorMessage = "Cannot authenticate using Kerberos";
            stubConnectionFailure(SqlConnectionErrorType.KerberosNonWindows, errorMessage);

            const result = await submit(ConnectionSubmitAction.Connect);

            expect(result.dialog).to.be.undefined;
            expect(result.formMessage).to.deep.equal({
                message: errorMessage,
                buttons: [
                    {
                        id: ConnectionDialogMessageButtons.openKerberosHelp,
                        label: CommonLoc.learnMore,
                    },
                ],
            });
        });

        test("asks to change an expired password", async () => {
            const errorMessage = "Your password has expired and needs to be changed.";
            stubConnectionFailure(SqlConnectionErrorType.PasswordExpired, errorMessage);

            const result = await submit(ConnectionSubmitAction.Connect);

            expect(result.dialog?.type).to.equal("changePassword");
            expect(result.formMessage?.message)
                .to.contain(errorMessage)
                .and.to.contain(errorPasswordExpired);
        });
    });

    suite("Azure Data Studio import button", () => {
        test("is shown by default", async () => {
            const data = await request<void, ConnectionDialogInitialData>(
                GetConnectionDialogInitialDataRequest.type,
            );

            expect(data.showAzureDataStudioImport).to.be.true;
        });

        test("saves the choice to the user settings", async () => {
            const update = sandbox.stub().resolves();
            sandbox
                .stub(vscode.workspace, "getConfiguration")
                .returns({ update } as unknown as vscode.WorkspaceConfiguration);

            await notificationHandlers.get(
                SetAzureDataStudioImportVisibleNotification.type.method,
            )!({ visible: false });

            expect(update).to.have.been.calledOnceWith(
                "mssql.connectionDialog.showAzureDataStudioImport",
                false,
                vscode.ConfigurationTarget.Global,
            );
        });
    });

    suite("Message buttons", () => {
        test("clears the token cache", async () => {
            const azureControllerStub = sandbox.createStubInstance(MsalAzureController);
            connectionManager.azureController = azureControllerStub;

            await notificationHandlers.get(MessageButtonClickedNotification.type.method)!({
                buttonId: ConnectionDialogMessageButtons.clearTokenCache,
            });

            expect(azureControllerStub.clearTokenCache).to.have.been.calledOnce;
        });

        test("opens the Kerberos help", async () => {
            const openExternalStub = sandbox.stub(vscode.env, "openExternal").resolves(true);

            await notificationHandlers.get(MessageButtonClickedNotification.type.method)!({
                buttonId: ConnectionDialogMessageButtons.openKerberosHelp,
            });

            expect(openExternalStub).to.have.been.calledOnceWith(
                vscode.Uri.parse(Links.authKerberosHelp),
            );
        });
    });

    test("returns the error when adding a firewall rule fails", async () => {
        const errorMessage = "Test create firewall rule error";
        const mockFirewallService = sandbox.createStubInstance(FirewallService);
        mockFirewallService.createFirewallRuleWithVscodeAccount.throws(new Error(errorMessage));
        sandbox.stub(connectionManager, "firewallService").get(() => mockFirewallService);

        const result = await request(AddFirewallRuleRequest.type, {
            firewallRuleSpec: {} as FirewallRuleSpec,
            server: "server",
        });

        expect(result.errorMessage).to.equal(errorMessage);
    });

    suite("Connection strings", () => {
        function parse(details?: ConnectionDetails, errorMessage?: string) {
            if (errorMessage) {
                connectionManager.parseConnectionString.throws(new Error(errorMessage));
            } else {
                connectionManager.parseConnectionString.resolves(details);
            }
            return request<unknown, ParseConnectionStringResult>(
                ParseConnectionStringRequest.type,
                {
                    connectionString: "doesn't matter",
                    currentConnection: {
                        profileName: "Current",
                        groupId: "group",
                    } as IConnectionDialogProfile,
                },
            );
        }

        test("parses a SQL login connection string and keeps the profile name and group", async () => {
            const result = await parse({
                options: {
                    server: "myServer",
                    database: "myDB",
                    user: "myUser",
                    password: "myPassword",
                    authenticationType: AuthenticationType.SqlLogin,
                },
            } as ConnectionDetails);

            expect(result.errorMessage).to.be.undefined;
            expect(result.connection).to.deep.include({
                server: "myServer",
                database: "myDB",
                user: "myUser",
                authenticationType: AuthenticationType.SqlLogin,
                profileName: "Current",
                groupId: "group",
                savePassword: true,
            });
        });

        test("parses an Entra MFA connection string", async () => {
            stubUseMsalEntraMfaAuthConfig(sandbox, true);

            const result = await parse({
                options: {
                    server: "myServer",
                    database: "myDB",
                    authenticationType: AuthenticationType.AzureMFA,
                },
            } as ConnectionDetails);

            expect(result.connection?.authenticationType).to.equal(AuthenticationType.AzureMFA);
        });

        test("rejects an unsupported authentication type", async () => {
            const result = await parse({
                options: {
                    server: "myServer",
                    authenticationType: "UnknownAuthType",
                },
            } as ConnectionDetails);

            expect(result.connection).to.be.undefined;
            expect(result.errorMessage).to.contain("UnknownAuthType");
        });

        test("returns the parse error", async () => {
            const result = await parse(undefined, "Parse error");

            expect(result.errorMessage).to.contain("Parse error");
        });
    });

    suite("Database list", () => {
        const sqlLoginProfile = {
            server: "localhost",
            port: 1500,
            authenticationType: AuthenticationType.SqlLogin,
            user: "sa",
            password: "Password1!",
        } as IConnectionDialogProfile;

        function getDatabaseList() {
            return request<IConnectionDialogProfile, DatabaseListResult>(
                GetDatabaseListRequest.type,
                sqlLoginProfile,
            );
        }

        setup(() => {
            connectionManager.connect.resolves(true);
            connectionManager.listDatabases.resolves(["master", "tempdb", "mydb"]);
            connectionManager.disconnect.resolves();
        });

        test("returns user databases first, then system databases", async () => {
            const result = await getDatabaseList();

            expect(result.options?.map((o) => o.value)).to.deep.equal(["mydb", "master", "tempdb"]);
            expect(result.options?.map((o) => o.groupName)).to.deep.equal([
                Loc.userDatabasesGroup,
                Loc.systemDatabasesGroup,
                Loc.systemDatabasesGroup,
            ]);
            expect(connectionManager.connect).to.have.been.calledWith(
                sinon.match.string,
                sinon.match({ server: "localhost,1500", database: "" }),
            );
            expect(connectionManager.disconnect).to.have.been.calledOnce;
        });

        test("returns a failed sign-in", async () => {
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

            const result = await getDatabaseList();

            expect(result.options).to.be.undefined;
            expect(result.error).to.deep.equal({
                reason: DatabaseListErrorReason.SignIn,
                message: errorMessage,
            });
            expect(connectionManager.disconnect).to.have.been.calledOnce;
        });

        test("explains a trust server certificate error", async () => {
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

            const result = await getDatabaseList();

            expect(result.error).to.deep.equal({
                reason: DatabaseListErrorReason.Certificate,
                message: ConnectionLoc.trustServerCertificateMustBeEnabledMessage,
            });
        });

        test("tells a failed listing from a failed connection", async () => {
            connectionManager.listDatabases.rejects(new Error("no permission"));

            const result = await getDatabaseList();

            expect(result.error?.reason).to.equal(DatabaseListErrorReason.List);
            expect(result.error?.message).to.include("no permission");
        });

        test("returns an exception as an error", async () => {
            connectionManager.connect.rejects(new Error("network timeout"));

            const result = await getDatabaseList();

            expect(result.error?.reason).to.equal(DatabaseListErrorReason.Connection);
            expect(result.error?.message).to.include("network timeout");
            expect(connectionManager.disconnect).to.have.been.calledOnce;
        });
    });

    suite("Entra sign-in for the form", () => {
        test("returns the new account in VS Code accounts mode", async () => {
            stubUseMsalEntraMfaAuthConfig(sandbox, false);
            const getAccounts = sandbox.stub(AzureHelpers.VsCodeAzureHelper, "getAccounts");
            getAccounts.onFirstCall().resolves([]);
            getAccounts.resolves([mockAccounts.signedInAccount]);
            const signIn = sandbox.stub().resolves(true);
            sandbox.stub(AzureHelpers.VsCodeAzureHelper, "getProvider").returns({
                signIn,
            } as unknown as VSCodeAzureSubscriptionProvider);

            const result = await request<void, EntraSignInResult>(SignIntoEntraAccountRequest.type);

            expect(signIn).to.have.been.calledOnce;
            expect(result.newAccountId).to.equal(mockAccounts.signedInAccount.id);
            expect(result.accounts?.map((a) => a.value)).to.deep.equal([
                mockAccounts.signedInAccount.id,
            ]);
        });

        test("returns nothing when the user cancels", async () => {
            stubUseMsalEntraMfaAuthConfig(sandbox, false);
            sandbox.stub(AzureHelpers.VsCodeAzureHelper, "getAccounts").resolves([]);
            sandbox.stub(AzureHelpers.VsCodeAzureHelper, "getProvider").returns({
                signIn: sandbox.stub().resolves(false),
            } as unknown as VSCodeAzureSubscriptionProvider);

            const result = await request<void, EntraSignInResult>(SignIntoEntraAccountRequest.type);

            expect(result.accounts).to.be.undefined;
        });
    });

    suite("Browse", () => {
        function stubTenants(signedIn: boolean[]) {
            sandbox
                .stub(AzureHelpers.VsCodeAzureHelper, "getAccountById")
                .resolves(mockAccounts.signedInAccount);
            sandbox
                .stub(AzureHelpers.VsCodeAzureHelper, "getTenantsForAccount")
                .resolves(mockTenants.slice(0, 2));
            sandbox
                .stub(AzureHelpers.VsCodeAzureHelper, "getHomeTenantIdForAccount")
                .returns(mockTenants[1].tenantId);
            const provider = sandbox.createStubInstance(VSCodeAzureSubscriptionProvider);
            provider.isSignedIn.callsFake(
                async (tenantId) =>
                    signedIn[mockTenants.findIndex((t) => t.tenantId === tenantId)] ?? false,
            );
            provider.signIn.resolves(true);
            sandbox.stub(AzureHelpers.VsCodeAzureHelper, "getProvider").returns(provider);
            return provider;
        }

        test("lists tenants and checks sign-in only for the home tenant", async () => {
            const provider = stubTenants([true, false]);

            const result = await request<unknown, BrowseTenantsResult>(
                GetBrowseTenantsRequest.type,
                { accountId: mockAccounts.signedInAccount.id },
            );

            expect(result.defaultTenantId).to.equal(mockTenants[1].tenantId);
            expect(result.tenants.map((t) => t.isSignedIn)).to.deep.equal([undefined, false]);
            expect(provider.isSignedIn).to.have.been.calledOnceWith(
                mockTenants[1].tenantId,
                mockAccounts.signedInAccount,
            );
        });

        test("checks the sign-in state of the requested tenants", async () => {
            stubTenants([true, false]);

            const statuses = await request(GetBrowseTenantSignInStatusRequest.type, {
                accountId: mockAccounts.signedInAccount.id,
                tenantIds: [mockTenants[0].tenantId, mockTenants[1].tenantId],
            });

            expect(statuses).to.deep.equal({
                [mockTenants[0].tenantId]: true,
                [mockTenants[1].tenantId]: false,
            });
        });

        test("signs in to the home tenant without a tenant ID and reloads all tenants", async () => {
            const provider = stubTenants([true, true]);

            const result = await request<unknown, BrowseTenantSignInResult>(
                SignIntoBrowseTenantRequest.type,
                {
                    accountId: mockAccounts.signedInAccount.id,
                    tenantId: mockTenants[1].tenantId,
                },
            );

            expect(provider.signIn).to.have.been.calledWith(
                undefined,
                mockAccounts.signedInAccount,
            );
            expect(result.signedIn).to.be.true;
            expect(result.tenants.map((t) => t.id)).to.deep.equal(
                mockTenants.slice(0, 2).map((t) => t.tenantId),
            );
        });

        test("fails a browse step that does not finish in time", async () => {
            const never = new Promise<never>(() => undefined);

            let message: string | undefined;
            try {
                await controller["timed"]("hung step", () => never, 10);
            } catch (error) {
                message = (error as Error).message;
            }

            expect(message).to.equal(Loc.browseRequestTimedOut(0.01));
        });

        test("loads collections from the provider for the mode", async () => {
            const fabricResult: BrowseCollectionsResult = { collections: [], favoriteIds: [] };
            const azureLoad = sandbox.stub(controller["_azureBrowseProvider"], "loadCollections");
            const fabricLoad = sandbox
                .stub(controller["_fabricBrowseProvider"], "loadCollections")
                .resolves(fabricResult);

            const result = await request(GetBrowseCollectionsRequest.type, {
                mode: ConnectionInputMode.FabricBrowse,
                accountId: "account",
                tenantId: "tenant",
            });

            expect(result).to.equal(fabricResult);
            expect(fabricLoad).to.have.been.calledOnceWith("account", "tenant");
            expect(azureLoad).to.not.have.been.called;
        });

        test("toggles a favorite through the provider for the mode", async () => {
            const toggle = sandbox
                .stub(controller["_azureBrowseProvider"], "toggleFavorite")
                .resolves(["sub-1"]);

            const favorites = await request(ToggleBrowseFavoriteRequest.type, {
                mode: ConnectionInputMode.AzureBrowse,
                collectionId: "sub-1",
            });

            expect(toggle).to.have.been.calledOnceWith("sub-1");
            expect(favorites).to.deep.equal(["sub-1"]);
        });
    });

    suite("Server and port handling", () => {
        test("splits a combined 'server,port' into separate server and port fields on load", async () => {
            const result = await controller["initializeConnectionForDialog"]({
                server: "localhost,1433",
                database: "master",
                password: "pw",
            } as IConnectionDialogProfile);

            expect(result.server).to.equal("localhost");
            expect(result.port).to.equal(1433);
        });

        test("leaves the server untouched on load when it has no port", async () => {
            const result = await controller["initializeConnectionForDialog"]({
                server: "localhost",
                password: "pw",
            } as IConnectionDialogProfile);

            expect(result.server).to.equal("localhost");
            expect(result.port).to.be.undefined;
        });

        test("leaves the server untouched on load when the port is not a number", async () => {
            const result = await controller["initializeConnectionForDialog"]({
                server: "localhost,namedInstance",
                password: "pw",
            } as IConnectionDialogProfile);

            expect(result.server).to.equal("localhost,namedInstance");
            expect(result.port).to.be.undefined;
        });

        test("does not append a comma when the port is blank", () => {
            const connection = { server: "localhost" } as IConnectionDialogProfile;
            Object.assign(connection, { port: "" });

            controller["combineServerAndPort"](connection);

            expect(connection.server).to.equal("localhost");
            expect(connection.port).to.be.undefined;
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
    });
});
