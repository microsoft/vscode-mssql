/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as sinon from "sinon";
import * as chai from "chai";
import sinonChai from "sinon-chai";

import * as vscode from "vscode";

import { IPrompter } from "../../src/prompts/question";
import SqlToolsServiceClient from "../../src/languageservice/serviceclient";

import { IConnectionInfo, IServerInfo } from "vscode-mssql";
import * as LocalizedConstants from "../../src/constants/locConstants";
import ConnectionManager from "../../src/controllers/connectionManager";
import MainController from "../../src/controllers/mainController";
import { languageId } from "../../src/constants/constants";
import { ConnectionStore } from "../../src/models/connectionStore";
import { Deferred } from "../../src/protocol";
import { CredentialStore } from "../../src/credentialstore/credentialstore";
import * as ConnectionContracts from "../../src/models/contracts/connection";
import * as LanguageServiceContracts from "../../src/models/contracts/languageService";
import * as Interfaces from "../../src/models/interfaces";
import * as Utils from "../../src/models/utils";
import { AuthenticationTypes } from "../../src/models/interfaces";
import { ConnectionUI } from "../../src/views/connectionUI";
import { AccountStore } from "../../src/azure/accountStore";
import { AzureController } from "../../src/azure/azureController";
import StatusView from "../../src/views/statusView";
import { uuid } from "../../src/utils/utils";
import { stubExtensionContext, stubInstantiationService, stubPrompter } from "./utils";

const expect = chai.expect;

chai.use(sinonChai);

let sandbox: sinon.SinonSandbox;
let extensionContext: vscode.ExtensionContext;

function createQueryTextEditor(uri: string, text: string): vscode.TextEditor {
    const selection = new vscode.Selection(0, 0, 0, 0);
    return {
        document: {
            uri: vscode.Uri.parse(uri),
            fileName: uri,
            languageId,
            getText: () => text,
        },
        selection,
        selections: [selection],
    } as unknown as vscode.TextEditor;
}

suite("Per File Connection Tests", () => {
    let manager: ConnectionManager;
    let prompterStub: sinon.SinonStubbedInstance<IPrompter>;

    setup(async () => {
        sandbox = sinon.createSandbox();
        extensionContext = stubExtensionContext(sandbox);
        manager = createTestConnectionManager();
        await manager.initialized;
    });

    teardown(() => {
        sandbox.restore();
    });

    test("Can create two separate connections for two files", async () => {
        const testFile1 = "file:///my/test/file.sql";
        const testFile2 = "file:///my/test/file2.sql";

        const serviceClientStub = sandbox.createStubInstance(SqlToolsServiceClient);
        serviceClientStub.sendRequest.callsFake(
            (_type: unknown, params: ConnectionContracts.ConnectParams) => {
                manager
                    .handleConnectionCompleteNotification()
                    .call(manager, createTestConnectionResult(params.ownerUri));
                return Promise.resolve(true);
            },
        );

        manager.client = serviceClientStub;

        // Create two different connections using the connection manager
        let connectionCreds = createTestCredentials();
        let connectionCreds2 = createTestCredentials();
        connectionCreds2.database = "my_other_db";

        const result1 = await manager.connect(testFile1, connectionCreds);
        expect(result1).to.equal(true);
        const result2 = await manager.connect(testFile2, connectionCreds);
        expect(result2).to.equal(true);

        // Check that two connections were established
        expect(manager.connectionCount).to.equal(2);
        expect(manager.isConnected(testFile1)).to.equal(true);
        expect(manager.isConnected(testFile2)).to.equal(true);
    });

    test("Can disconnect one file while another file stays connected", async () => {
        const testFile1 = "file:///my/test/file.sql";
        const testFile2 = "file:///my/test/file2.sql";

        const serviceClientStub = sandbox.createStubInstance(SqlToolsServiceClient);
        serviceClientStub.sendRequest
            .withArgs(ConnectionContracts.ConnectionRequest.type, sinon.match.any)
            .callsFake((_, params: ConnectionContracts.ConnectParams) => {
                manager
                    .handleConnectionCompleteNotification()
                    .call(manager, createTestConnectionResult(params.ownerUri));
                return Promise.resolve(true);
            });
        serviceClientStub.sendRequest
            .withArgs(ConnectionContracts.DisconnectRequest.type, sinon.match.any)
            .resolves(true);

        manager.client = serviceClientStub;

        const connectionCreds = createTestCredentials();
        const connectionCreds2 = createTestCredentials();
        connectionCreds2.database = "my_other_db";

        const result1 = await manager.connect(testFile1, connectionCreds);
        expect(result1).to.equal(true);
        const result2 = await manager.connect(testFile2, connectionCreds);
        expect(result2).to.equal(true);

        expect(manager.connectionCount).to.equal(2);
        expect(manager.isConnected(testFile1)).to.equal(true);
        expect(manager.isConnected(testFile2)).to.equal(true);

        const disconnectResult = await manager.disconnect(testFile2);
        expect(disconnectResult).to.equal(true);

        expect(manager.connectionCount).to.equal(1);
        expect(manager.isConnected(testFile1)).to.equal(true);
        expect(manager.isConnected(testFile2)).to.equal(false);
    });

    test("Can disconnect and reconnect one file while another file stays connected", async () => {
        const testFile1 = "file:///my/test/file.sql";
        const testFile2 = "file:///my/test/file2.sql";

        const serviceClientStub = sandbox.createStubInstance(SqlToolsServiceClient);
        serviceClientStub.sendRequest
            .withArgs(ConnectionContracts.ConnectionRequest.type, sinon.match.any)
            .callsFake((_, params: ConnectionContracts.ConnectParams) => {
                manager
                    .handleConnectionCompleteNotification()
                    .call(manager, createTestConnectionResult(params.ownerUri));
                return Promise.resolve(true);
            });
        serviceClientStub.sendRequest
            .withArgs(ConnectionContracts.DisconnectRequest.type, sinon.match.any)
            .resolves(true);

        manager.client = serviceClientStub;

        const connectionCreds = createTestCredentials();
        const connectionCreds2 = createTestCredentials();
        connectionCreds2.database = "my_other_db";

        const result1 = await manager.connect(testFile1, connectionCreds);
        expect(result1).to.equal(true);
        const result2 = await manager.connect(testFile2, connectionCreds);
        expect(result2).to.equal(true);

        expect(manager.connectionCount).to.equal(2);
        expect(manager.isConnected(testFile1)).to.equal(true);
        expect(manager.isConnected(testFile2)).to.equal(true);

        const disconnectResult = await manager.disconnect(testFile2);
        expect(disconnectResult).to.equal(true);

        expect(manager.connectionCount).to.equal(1);
        expect(manager.isConnected(testFile1)).to.equal(true);
        expect(manager.isConnected(testFile2)).to.equal(false);

        const reconnectResult = await manager.connect(testFile2, connectionCreds2);
        expect(reconnectResult).to.equal(true);

        expect(manager.connectionCount).to.equal(2);
        expect(manager.isConnected(testFile1)).to.equal(true);
        expect(manager.isConnected(testFile2)).to.equal(true);
    });

    test("Can list databases on server used by current connection and switch databases", async () => {
        const testFile = "file:///my/test/file.sql";

        const serviceClientStub = sandbox.createStubInstance(SqlToolsServiceClient);
        serviceClientStub.sendRequest
            .withArgs(ConnectionContracts.ConnectionRequest.type, sinon.match.any)
            .callsFake((_, params: ConnectionContracts.ConnectParams) => {
                manager
                    .handleConnectionCompleteNotification()
                    .call(manager, createTestConnectionResult(params.ownerUri));
                return Promise.resolve(true);
            });
        serviceClientStub.sendRequest
            .withArgs(ConnectionContracts.DisconnectRequest.type, sinon.match.any)
            .resolves(true);
        serviceClientStub.sendRequest
            .withArgs(ConnectionContracts.ListDatabasesRequest.type, sinon.match.any)
            .resolves(createTestListDatabasesResult());

        const newDatabaseCredentials = createTestCredentials();
        newDatabaseCredentials.database = "master";

        const newDatabaseChoice = <Interfaces.IConnectionCredentialsQuickPickItem>{
            label: "master",
            description: "",
            detail: "",
            connectionCreds: newDatabaseCredentials,
            quickPickItemType: Interfaces.CredentialsQuickPickItemType.Mru,
        };
        const showQuickPickStub = sandbox
            .stub(vscode.window, "showQuickPick")
            .resolves(newDatabaseChoice);
        sandbox.stub(vscode.window, "activeTextEditor").value({
            document: {
                uri: vscode.Uri.parse(testFile),
            },
        } as vscode.TextEditor);

        manager.client = serviceClientStub;
        const connectionCreds = createTestCredentials();

        const connectResult = await manager.connect(testFile, connectionCreds);
        expect(connectResult).to.equal(true);

        expect(manager.isConnected(testFile)).to.equal(true);
        expect(manager.getConnectionInfo(testFile).credentials.database).to.equal(
            connectionCreds.database,
        );

        const chooseResult = await manager.onChooseDatabase();
        expect(chooseResult).to.equal(true);

        const listDbCalls = serviceClientStub.sendRequest
            .getCalls()
            .filter((call) => call.args[0] === ConnectionContracts.ListDatabasesRequest.type);
        expect(listDbCalls).to.have.lengthOf(1);
        expect(showQuickPickStub).to.have.been.calledOnce;

        expect(manager.isConnected(testFile)).to.equal(true);
        expect(manager.getConnectionInfo(testFile).credentials.database).to.equal("master");
    });

    test("Can disconnect instead of switching databases", async () => {
        const testFile = "file:///my/test/file.sql";

        const serviceClientStub = sandbox.createStubInstance(SqlToolsServiceClient);
        serviceClientStub.sendRequest
            .withArgs(ConnectionContracts.ConnectionRequest.type, sinon.match.any)
            .callsFake((_, params: ConnectionContracts.ConnectParams) => {
                manager
                    .handleConnectionCompleteNotification()
                    .call(manager, createTestConnectionResult(params.ownerUri));
                return Promise.resolve(true);
            });
        serviceClientStub.sendRequest
            .withArgs(ConnectionContracts.DisconnectRequest.type, sinon.match.any)
            .resolves(true);
        serviceClientStub.sendRequest
            .withArgs(ConnectionContracts.ListDatabasesRequest.type, sinon.match.any)
            .resolves(createTestListDatabasesResult());
        sandbox
            .stub(vscode.window, "showQuickPick")
            .callsFake(async (options: Interfaces.IConnectionCredentialsQuickPickItem[]) => {
                return options.find(
                    (option) => option.label === LocalizedConstants.disconnectOptionLabel,
                );
            });
        sandbox.stub(vscode.window, "activeTextEditor").value({
            document: {
                uri: vscode.Uri.parse(testFile),
            },
        } as vscode.TextEditor);

        manager.client = serviceClientStub;
        prompterStub.promptSingle.resolves(true);

        const connectionCreds = createTestCredentials();

        const connectResult = await manager.connect(testFile, connectionCreds);
        expect(connectResult).to.equal(true);
        expect(manager.isConnected(testFile)).to.equal(true);
        expect(manager.getConnectionInfo(testFile).credentials.database).to.equal(
            connectionCreds.database,
        );

        const chooseResult = await manager.onChooseDatabase();
        expect(chooseResult).to.equal(false);

        const listDbCalls = serviceClientStub.sendRequest
            .getCalls()
            .filter((call) => call.args[0] === ConnectionContracts.ListDatabasesRequest.type);
        expect(listDbCalls).to.have.lengthOf(1);

        expect(manager.isConnected(testFile)).to.equal(false);
    });

    test("Prompts for new connection before running query if disconnected", async () => {
        const testFile = "file://my/test/file.sql";
        sandbox.stub(Utils, "getActiveTextEditorUri").returns(testFile);
        sandbox.stub(Utils, "isEditingSqlFile").returns(true);
        sandbox
            .stub(vscode.window, "activeTextEditor")
            .get(() => createQueryTextEditor(testFile, "SELECT 1"));

        const connectionManagerStub = sandbox.createStubInstance(ConnectionManager);
        connectionManagerStub.isConnected.returns(false);
        connectionManagerStub.promptToConnect.resolves();

        const controller = new MainController(
            extensionContext,
            stubInstantiationService(sandbox),
            connectionManagerStub,
        );

        await controller.onRunQuery();

        expect(connectionManagerStub.promptToConnect).to.have.been.calledOnce;
    });

    test("Change connection notification changes database context", async () => {
        const testFile = "file:///my/test/file.sql";

        let connectionManager: ConnectionManager = createTestConnectionManager();
        await connectionManager.initialized;

        const serviceClientStub = sandbox.createStubInstance(SqlToolsServiceClient);
        serviceClientStub.sendRequest
            .withArgs(ConnectionContracts.ConnectionRequest.type, sinon.match.any)
            .callsFake((_, params: ConnectionContracts.ConnectParams) => {
                connectionManager
                    .handleConnectionCompleteNotification()
                    .call(connectionManager, createTestConnectionResult(params.ownerUri));
                return Promise.resolve(true);
            });

        connectionManager.client = serviceClientStub;

        const connectionCreds = createTestCredentials();

        const connectResult = await connectionManager.connect(testFile, connectionCreds);
        expect(connectResult).to.equal(true);
        expect(connectionManager.isConnected(testFile)).to.equal(true);
        expect(connectionManager.getConnectionInfo(testFile).credentials.database).to.equal(
            connectionCreds.database,
        );

        const parameters = new ConnectionContracts.ConnectionChangedParams();
        parameters.ownerUri = testFile;
        parameters.connection = new ConnectionContracts.ConnectionSummary();
        parameters.connection.serverName = connectionCreds.server;
        parameters.connection.databaseName = "myOtherDatabase";
        parameters.connection.userName = connectionCreds.user;

        const databaseContextChanges: string[] = [];
        connectionManager.onDidChangeDatabaseContext((uri) => databaseContextChanges.push(uri));

        const notificationObject = connectionManager.handleConnectionChangedNotification();
        notificationObject.call(connectionManager, parameters);

        expect(connectionManager.getConnectionInfo(testFile).credentials.database).to.equal(
            "myOtherDatabase",
        );
        expect(databaseContextChanges).to.deep.equal([testFile]);
    });

    test("Should use actual database name instead of <default>", async () => {
        const testFile = "file:///my/test/file.sql";
        const expectedDbName = "master";

        // Given a connection to default database
        let connectionCreds = createTestCredentials();
        connectionCreds.database = "";

        // When the result will return 'master' as the database connected to
        let myResult = createConnectionResultForCreds(connectionCreds, expectedDbName);
        myResult.ownerUri = testFile;

        const serviceClientStub = sandbox.createStubInstance(SqlToolsServiceClient);
        serviceClientStub.sendRequest.callsFake(
            (_type: unknown, _params: ConnectionContracts.ConnectParams) => {
                manager.handleConnectionCompleteNotification().call(manager, myResult);
                return Promise.resolve(true);
            },
        );

        const statusViewStub = sandbox.createStubInstance(StatusView);
        let actualDbName: string | undefined;
        statusViewStub.connectSuccess.callsFake(
            (_fileUri: string, creds: IConnectionInfo, _server: IServerInfo) => {
                actualDbName = creds.database;
                return undefined;
            },
        );

        manager.client = serviceClientStub;
        manager.statusView = statusViewStub;

        const result = await manager.connect(testFile, connectionCreds);
        expect(result).to.equal(true);
        expect(manager.getConnectionInfo(testFile).credentials.database).to.equal(expectedDbName);
        expect(actualDbName).to.equal(expectedDbName);
    });

    test("Should show the connection's SPID in the status bar", async () => {
        const testFile = "file:///my/test/file.sql";
        const connectionCreds = createTestCredentials();
        const myResult = createConnectionResultForCreds(connectionCreds);
        myResult.ownerUri = testFile;
        myResult.serverConnectionId = "57";

        const serviceClientStub = sandbox.createStubInstance(SqlToolsServiceClient);
        serviceClientStub.sendRequest.callsFake(() => {
            manager.handleConnectionCompleteNotification().call(manager, myResult);
            return Promise.resolve(true);
        });
        const statusViewStub = sandbox.createStubInstance(StatusView);

        manager.client = serviceClientStub;
        manager.statusView = statusViewStub;

        const result = await manager.connect(testFile, connectionCreds);

        expect(result).to.equal(true);
        expect(statusViewStub.setServerProcessId).to.have.been.calledWith(testFile, "57");
    });

    function createConnectionResultForCreds(
        connectionCreds: IConnectionInfo,
        dbName?: string,
    ): ConnectionContracts.ConnectionCompleteParams {
        let myResult = new ConnectionContracts.ConnectionCompleteParams();
        if (!dbName) {
            dbName = connectionCreds.database;
        }
        myResult.connectionId = uuid();
        myResult.messages = "";
        myResult.connectionSummary = {
            serverName: connectionCreds.server,
            databaseName: dbName,
            userName: connectionCreds.user,
        };
        const serverInfo: IServerInfo = {
            engineEditionId: 0,
            serverMajorVersion: 0,
            isCloud: false,
            serverMinorVersion: 0,
            serverReleaseVersion: 0,
            serverVersion: "",
            serverLevel: "",
            serverEdition: "",
            azureVersion: 0,
            osVersion: "",
        };
        myResult.serverInfo = serverInfo;
        return myResult;
    }

    test("Should save new connections to recently used list", async () => {
        const testFile = "file:///my/test/file.sql";
        const expectedDbName = "master";

        // Given a connection to default database
        let connectionCreds = createTestCredentials();
        connectionCreds.database = "";

        // When the result will return 'master' as the database connected to
        let myResult = createConnectionResultForCreds(connectionCreds, expectedDbName);
        myResult.ownerUri = testFile;

        const serviceClientStub = sandbox.createStubInstance(SqlToolsServiceClient);
        serviceClientStub.sendRequest.callsFake(
            (_type: unknown, _params: ConnectionContracts.ConnectParams) => {
                manager.handleConnectionCompleteNotification().call(manager, myResult);
                return Promise.resolve(true);
            },
        );

        const statusViewStub = sandbox.createStubInstance(StatusView);
        statusViewStub.connectSuccess.callsFake(() => undefined);

        let savedConnection: IConnectionInfo | undefined;
        const connectionStoreStub = sandbox.createStubInstance(ConnectionStore);
        connectionStoreStub.addRecentlyUsed.callsFake(async (conn: IConnectionInfo) => {
            savedConnection = conn;
            return;
        });

        manager = createTestConnectionManager(
            serviceClientStub,
            statusViewStub,
            connectionStoreStub,
        );

        const result = await manager.connect(testFile, connectionCreds);
        expect(result).to.equal(true);
        expect(connectionStoreStub.addRecentlyUsed).to.have.been.calledOnce;
        expect(
            savedConnection?.database,
            "Expect actual DB name returned from connection to be saved",
        ).to.equal(expectedDbName);
        expect(savedConnection?.password, "Expect password to be saved").to.equal(
            connectionCreds.password,
        );
    });

    test("Status view shows updating intellisense after connecting and disappears after intellisense is updated", async () => {
        const testFile = "file:///my/test/file.sql";

        const statusViewStub = sandbox.createStubInstance(StatusView);
        const languageStatusStub = statusViewStub.languageServiceStatusChanged;
        const serviceClientStub = sandbox.createStubInstance(SqlToolsServiceClient);
        serviceClientStub.sendRequest.callsFake(
            (_type: unknown, params: ConnectionContracts.ConnectParams) => {
                manager
                    .handleConnectionCompleteNotification()
                    .call(manager, createTestConnectionResult(params.ownerUri));
                return Promise.resolve(true);
            },
        );

        manager.statusView = statusViewStub;
        manager.client = serviceClientStub;

        const result = await manager.connect(testFile, createTestCredentials());
        expect(result).to.equal(true);
        expect(languageStatusStub).to.have.been.calledWith(
            sinon.match.any,
            LocalizedConstants.updatingIntelliSenseStatus,
        );
        const updatedCalls = languageStatusStub
            .getCalls()
            .filter((call) => call.args[1] === LocalizedConstants.intelliSenseUpdatedStatus);
        expect(updatedCalls).to.have.lengthOf(0);

        const langResult = new LanguageServiceContracts.IntelliSenseReadyParams();
        langResult.ownerUri = testFile;
        manager.handleLanguageServiceUpdateNotification().call(manager, langResult);

        const updatedAfterNotification = languageStatusStub
            .getCalls()
            .filter((call) => call.args[1] === LocalizedConstants.intelliSenseUpdatedStatus);
        expect(updatedAfterNotification).to.have.lengthOf(1);
    });

    suite("IntelliSense readiness", () => {
        const fileUri = "file:///peek.sql";
        let clock: sinon.SinonFakeTimers;

        setup(async () => {
            const serviceClient = sandbox.createStubInstance(SqlToolsServiceClient);
            serviceClient.sendRequest.callsFake(
                (_type: unknown, params: ConnectionContracts.ConnectParams) => {
                    if (_type === ConnectionContracts.ConnectionRequest.type) {
                        void manager.handleConnectionCompleteNotification()(
                            createTestConnectionResult(params.ownerUri),
                        );
                    }
                    return Promise.resolve(true);
                },
            );
            manager.client = serviceClient;
            await manager.connect(fileUri, createTestCredentials());
            clock = sandbox.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
        });

        test("waits for this document's metadata, not another connection's notification", async () => {
            let settled = false;
            const ready = manager.waitForIntelliSenseReady(fileUri, 1_000).then((result) => {
                settled = true;
                return result;
            });

            void manager.handleLanguageServiceUpdateNotification()({
                ownerUri: "file:///other.sql",
            });
            await clock.tickAsync(1);
            expect(settled).to.equal(false);

            void manager.handleLanguageServiceUpdateNotification()({ ownerUri: fileUri });
            expect(await ready).to.equal(true);
        });

        test("does not miss readiness delivered before the wait starts", async () => {
            void manager.handleLanguageServiceUpdateNotification()({ ownerUri: fileUri });
            expect(await manager.waitForIntelliSenseReady(fileUri, 1_000)).to.equal(true);
        });

        test("times out when the service never becomes ready", async () => {
            const ready = manager.waitForIntelliSenseReady(fileUri, 1_000);
            await clock.tickAsync(1_000);
            expect(await ready).to.equal(false);
            void manager.handleLanguageServiceUpdateNotification()({ ownerUri: fileUri });
            expect(await manager.waitForIntelliSenseReady(fileUri, 1_000)).to.equal(true);
        });

        test("disconnect cancels a pending wait", async () => {
            const ready = manager.waitForIntelliSenseReady(fileUri, 1_000);
            await manager.disconnect(fileUri);
            expect(await ready).to.equal(false);
            expect(await manager.waitForIntelliSenseReady(fileUri, 1_000)).to.equal(false);
        });

        test("a reconnect must load its own metadata", async () => {
            void manager.handleLanguageServiceUpdateNotification()({ ownerUri: fileUri });
            expect(await manager.waitForIntelliSenseReady(fileUri, 1_000)).to.equal(true);
            await manager.connect(fileUri, createTestCredentials());
            let settled = false;
            const ready = manager.waitForIntelliSenseReady(fileUri, 1_000).then((result) => {
                settled = true;
                return result;
            });
            await clock.tickAsync(1);
            expect(settled).to.equal(false);
            void manager.handleLanguageServiceUpdateNotification()({ ownerUri: fileUri });
            expect(await ready).to.equal(true);
        });
    });

    function createTestConnectionManager(
        serviceClient?: SqlToolsServiceClient,
        statusView?: StatusView,
        connectionStore?: sinon.SinonStubbedInstance<ConnectionStore>,
        connectionUI?: ConnectionUI,
    ): ConnectionManager {
        prompterStub = stubPrompter(sandbox);
        const statusViewInstance = statusView ?? sandbox.createStubInstance(StatusView);
        const connectionStoreInstance =
            connectionStore ?? sandbox.createStubInstance(ConnectionStore);
        if (!connectionStore) {
            connectionStoreInstance.addRecentlyUsed.resolves();
        }
        const initializedDeferred = new Deferred<void>();
        initializedDeferred.resolve();
        sandbox.stub(connectionStoreInstance, "initialized").get(() => initializedDeferred);
        connectionStoreInstance.readAllConnections.resolves([]);
        connectionStoreInstance.readAllConnectionGroups.resolves([]);
        const serviceClientInstance =
            serviceClient ?? sandbox.createStubInstance(SqlToolsServiceClient);

        let manager: ConnectionManager;
        const connectionUIInstance =
            connectionUI ??
            new ConnectionUI(
                sandbox.createStubInstance(AzureController),
                prompterStub,
                () => manager.onDisconnect(),
                connectionStoreInstance,
                sandbox.createStubInstance(AccountStore),
            );

        manager = new ConnectionManager(
            extensionContext,
            statusViewInstance,
            prompterStub,
            connectionStoreInstance,
            sandbox.createStubInstance(CredentialStore),
            sandbox.createStubInstance(AccountStore),
            stubInstantiationService(sandbox),
            undefined, // logger
            serviceClientInstance,
            connectionUIInstance,
        );
        return manager;
    }
});

function createTestConnectionResult(
    ownerUri?: string,
): ConnectionContracts.ConnectionCompleteParams {
    const result = new ConnectionContracts.ConnectionCompleteParams();

    result.connectionId = uuid();
    result.messages = "";
    result.ownerUri = ownerUri;
    result.serverInfo = {} as IServerInfo;

    return result;
}

function createTestCredentials(): IConnectionInfo {
    const creds: IConnectionInfo = {
        server: "my-server",
        database: "my_db",
        user: "sa",
        password: "12345678",
        email: "test-email",
        accountId: "test-account-id",
        tenantId: "test-tenant-id",
        port: 1234,
        authenticationType: AuthenticationTypes[AuthenticationTypes.SqlLogin],
        azureAccountToken: "",
        expiresOn: 0,
        encrypt: "Optional",
        trustServerCertificate: false,
        hostNameInCertificate: "",
        persistSecurityInfo: false,
        columnEncryptionSetting: "enabled",
        secureEnclaves: "Enabled",
        attestationProtocol: "HGS",
        enclaveAttestationUrl: "https://attestationurl",
        connectTimeout: 15,
        commandTimeout: 30,
        connectRetryCount: 0,
        connectRetryInterval: 0,
        applicationName: "vscode-mssql",
        workstationId: "test",
        applicationIntent: "",
        currentLanguage: "",
        pooling: true,
        maxPoolSize: 15,
        minPoolSize: 0,
        loadBalanceTimeout: 0,
        replication: false,
        attachDbFilename: "",
        failoverPartner: "",
        multiSubnetFailover: false,
        multipleActiveResultSets: false,
        packetSize: 8192,
        typeSystemVersion: "Latest",
        containerName: "",
    };
    return creds;
}

function createTestListDatabasesResult(): ConnectionContracts.ListDatabasesResult {
    let result = new ConnectionContracts.ListDatabasesResult();
    result.databaseNames = ["master", "model", "msdb", "tempdb", "mydatabase"];
    return result;
}
