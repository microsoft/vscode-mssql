/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as vscode from "vscode";
import { expect } from "chai";
import * as sinon from "sinon";
import * as chai from "chai";
import sinonChai from "sinon-chai";
import * as Constants from "../../src/constants/constants";
import * as LocalizedConstants from "../../src/constants/locConstants";
import ConnectionManager, { ConnectionInfo } from "../../src/controllers/connectionManager";
import { SqlCodeLensProvider } from "../../src/queryResult/sqlCodeLensProvider";
import StatusView from "../../src/views/statusView";

chai.use(sinonChai);

suite("SqlCodeLensProvider Tests", () => {
    let sandbox: sinon.SinonSandbox;
    let provider: SqlCodeLensProvider;
    let connectionManager: sinon.SinonStubbedInstance<ConnectionManager>;
    let getConnectionById: sinon.SinonStub;
    let document: vscode.TextDocument;
    let statusView: sinon.SinonStubbedInstance<StatusView>;
    let getSetting: sinon.SinonStub;
    let inspectSetting: sinon.SinonStub;
    let getConfiguration: sinon.SinonStub;
    let connectionsChanged: vscode.EventEmitter<void>;
    let modeChanged: vscode.EventEmitter<string>;
    let configurationChanged: vscode.EventEmitter<vscode.ConfigurationChangeEvent>;

    setup(() => {
        sandbox = sinon.createSandbox();

        getSetting = sandbox.stub().callsFake((_key, defaultValue) => defaultValue);
        getSetting.withArgs(Constants.configQueryCodeLensShowSqlCmdMode).returns(false);
        inspectSetting = sandbox.stub();
        getConfiguration = sandbox.stub(vscode.workspace, "getConfiguration").returns({
            get: getSetting,
            inspect: inspectSetting,
        } as unknown as vscode.WorkspaceConfiguration);

        connectionsChanged = new vscode.EventEmitter<void>();
        modeChanged = new vscode.EventEmitter<string>();
        configurationChanged = new vscode.EventEmitter<vscode.ConfigurationChangeEvent>();
        sandbox
            .stub(vscode.workspace, "onDidChangeConfiguration")
            .callsFake(configurationChanged.event);
        connectionManager = sandbox.createStubInstance(ConnectionManager);
        Object.defineProperty(connectionManager, "onConnectionsChanged", {
            value: connectionsChanged.event,
        });
        statusView = sandbox.createStubInstance(StatusView);
        Object.defineProperty(statusView, "onDidChangeSqlCmdMode", { value: modeChanged.event });
        statusView.getSqlCmdMode.returns(Constants.SqlCmdMode.Off);

        getConnectionById = sandbox.stub().resolves(undefined);
        sandbox.stub(connectionManager, "connectionStore").get(() => ({
            connectionConfig: { getConnectionById },
        }));

        document = {
            uri: vscode.Uri.parse("file:///test.sql"),
            languageId: Constants.languageId,
            lineCount: 100,
        } as vscode.TextDocument;

        provider = new SqlCodeLensProvider(connectionManager, statusView);
    });

    teardown(() => {
        provider.dispose();
        connectionsChanged.dispose();
        modeChanged.dispose();
        configurationChanged.dispose();
        sandbox.restore();
    });

    test("shows connect code lens when no connection exists", async () => {
        connectionManager.getConnectionInfo.returns(undefined);

        const lenses = await provider.provideCodeLenses(document, {} as vscode.CancellationToken);

        expect(lenses).to.have.lengthOf(1);
        expect(lenses[0].command?.title).to.equal(LocalizedConstants.QueryEditor.codeLensConnect);
        expect(lenses[0].command?.title).to.match(/^\$\(plug\)/);
        expect(lenses[0].command?.command).to.equal(Constants.cmdConnect);
    });

    test("shows connecting code lens when connection is in progress", async () => {
        connectionManager.getConnectionInfo.returns({
            connecting: true,
            credentials: {
                server: "localhost",
                database: "master",
            },
        } as ConnectionInfo);

        const lenses = await provider.provideCodeLenses(document, {} as vscode.CancellationToken);

        expect(lenses).to.have.lengthOf(1);
        expect(lenses[0].command?.title).to.equal(
            `$(loading~spin) ${LocalizedConstants.StatusBar.connectingLabel}`,
        );
        expect(lenses[0].command?.command).to.equal(Constants.cmdDisconnect);
    });

    test("shows the error icon and connection details when connecting fails", async () => {
        connectionManager.getConnectionInfo.returns({
            errorNumber: 18456,
            errorMessage: "Login failed",
        } as ConnectionInfo);

        const lenses = await provider.provideCodeLenses(document, {} as vscode.CancellationToken);

        expect(lenses).to.have.lengthOf(1);
        expect(lenses[0].command).to.deep.equal({
            title: `$(error) ${LocalizedConstants.StatusBar.connectErrorLabel}`,
            tooltip: "18456: Login failed",
            command: Constants.cmdConnect,
        });
    });

    test("shows server and database code lenses when connected without a matching profile", async () => {
        connectionManager.getConnectionInfo.returns({
            connectionId: "conn-1",
            credentials: {
                server: "localhost",
                database: "master",
            },
        } as ConnectionInfo);

        const lenses = await provider.provideCodeLenses(document, {} as vscode.CancellationToken);

        expect(lenses).to.have.lengthOf(2);
        expect(lenses[0].command?.title).to.equal("$(server-environment) localhost");
        expect(lenses[0].command?.command).to.equal(Constants.cmdConnect);
        expect(lenses[1].command?.command).to.equal(Constants.cmdChooseDatabase);
    });

    test("prepends profile code lens as leftmost item when the connection matches a profile", async () => {
        connectionManager.getConnectionInfo.returns({
            connectionId: "conn-1",
            credentials: {
                id: "profile-1",
                server: "localhost",
                database: "master",
            },
        } as unknown as ConnectionInfo);
        getConnectionById.resolves({
            id: "profile-1",
            profileName: "My Profile",
            server: "localhost",
            database: "master",
        });

        const lenses = await provider.provideCodeLenses(document, {} as vscode.CancellationToken);

        expect(lenses).to.have.lengthOf(3);
        expect(lenses[0].command?.title).to.equal("$(star-full) My Profile");
        expect(lenses[0].command?.command).to.equal(Constants.cmdConnect);
        expect(lenses[1].command?.title).to.equal("$(server-environment) localhost");
        expect(lenses[1].command?.command).to.equal(Constants.cmdConnect);
        expect(lenses[2].command?.command).to.equal(Constants.cmdChooseDatabase);
    });

    test("does not show profile code lens when the credentials have no profile id", async () => {
        connectionManager.getConnectionInfo.returns({
            connectionId: "conn-1",
            credentials: {
                server: "localhost",
                database: "master",
            },
        } as ConnectionInfo);

        const lenses = await provider.provideCodeLenses(document, {} as vscode.CancellationToken);

        expect(lenses).to.have.lengthOf(2);
        expect(getConnectionById).to.not.have.been.called;
    });

    test("does not show profile code lens when no matching profile is found", async () => {
        connectionManager.getConnectionInfo.returns({
            connectionId: "conn-1",
            credentials: {
                id: "profile-1",
                server: "localhost",
                database: "master",
            },
        } as unknown as ConnectionInfo);
        getConnectionById.resolves(undefined);

        const lenses = await provider.provideCodeLenses(document, {} as vscode.CancellationToken);

        expect(lenses).to.have.lengthOf(2);
    });

    test("does not show profile code lens when the server no longer matches the profile", async () => {
        connectionManager.getConnectionInfo.returns({
            connectionId: "conn-1",
            credentials: {
                id: "profile-1",
                server: "otherserver",
                database: "master",
            },
        } as unknown as ConnectionInfo);
        getConnectionById.resolves({
            id: "profile-1",
            profileName: "My Profile",
            server: "localhost",
            database: "master",
        });

        const lenses = await provider.provideCodeLenses(document, {} as vscode.CancellationToken);

        expect(lenses).to.have.lengthOf(2);
    });

    test("does not show profile code lens when the database no longer matches the profile", async () => {
        connectionManager.getConnectionInfo.returns({
            connectionId: "conn-1",
            credentials: {
                id: "profile-1",
                server: "localhost",
                database: "AdventureWorks",
            },
        } as unknown as ConnectionInfo);
        getConnectionById.resolves({
            id: "profile-1",
            profileName: "My Profile",
            server: "localhost",
            database: "master",
        });

        const lenses = await provider.provideCodeLenses(document, {} as vscode.CancellationToken);

        expect(lenses).to.have.lengthOf(2);
    });

    test("shows profile code lens when the profile does not pin a database, regardless of active database", async () => {
        connectionManager.getConnectionInfo.returns({
            connectionId: "conn-1",
            credentials: {
                id: "profile-1",
                server: "localhost",
                database: "AdventureWorks",
            },
        } as unknown as ConnectionInfo);
        getConnectionById.resolves({
            id: "profile-1",
            profileName: "My Profile",
            server: "localhost",
            database: "",
        });

        const lenses = await provider.provideCodeLenses(document, {} as vscode.CancellationToken);

        expect(lenses).to.have.lengthOf(3);
        expect(lenses[0].command?.title).to.equal("$(star-full) My Profile");
        expect(lenses[1].command?.title).to.equal("$(server-environment) localhost");
    });

    test("defaults to both independently enabled lenses", async () => {
        getSetting.withArgs(Constants.configQueryCodeLensShowSqlCmdMode).returns(true);

        const lenses = await provider.provideCodeLenses(document, {} as vscode.CancellationToken);

        expect(lenses.map((lens) => lens.command?.command)).to.deep.equal([
            Constants.cmdConnect,
            Constants.cmdToggleSqlCmd,
        ]);
        expect(getConfiguration).to.have.been.calledWith(undefined, document);
    });

    test("keeps SQLCMD visible when the legacy connection setting is false", async () => {
        getSetting
            .withArgs(Constants.configShowActiveConnectionAsCodeLensSuggestion)
            .returns(false);
        getSetting.withArgs(Constants.configQueryCodeLensShowSqlCmdMode).returns(true);

        const lenses = await provider.provideCodeLenses(document, {} as vscode.CancellationToken);

        expect(lenses.map((lens) => lens.command?.command)).to.deep.equal([
            Constants.cmdToggleSqlCmd,
        ]);
        expect(connectionManager.getConnectionInfo).not.to.have.been.called;
    });

    for (const scope of [
        "globalValue",
        "workspaceValue",
        "workspaceFolderValue",
        "globalLanguageValue",
        "workspaceLanguageValue",
        "workspaceFolderLanguageValue",
    ]) {
        for (const enabled of [false, true]) {
            test(`explicit replacement ${enabled} at ${scope} wins over the legacy preference`, async () => {
                inspectSetting.withArgs(Constants.configQueryCodeLensShowActiveConnection).returns({
                    [scope]: enabled,
                    defaultValue: true,
                });
                getSetting
                    .withArgs(Constants.configQueryCodeLensShowActiveConnection)
                    .returns(enabled);
                getSetting
                    .withArgs(Constants.configShowActiveConnectionAsCodeLensSuggestion)
                    .returns(!enabled);

                const lenses = await provider.provideCodeLenses(
                    document,
                    {} as vscode.CancellationToken,
                );

                expect(lenses.map((lens) => lens.command?.command)).to.deep.equal(
                    enabled ? [Constants.cmdConnect] : [],
                );
            });
        }
    }

    test("the new default does not mask an effective legacy false", async () => {
        inspectSetting.withArgs(Constants.configQueryCodeLensShowActiveConnection).returns({
            defaultValue: true,
        });
        getSetting
            .withArgs(Constants.configShowActiveConnectionAsCodeLensSuggestion)
            .returns(false);

        expect(await provider.provideCodeLenses(document, {} as vscode.CancellationToken)).to.be
            .empty;
    });

    for (const [mode, label] of [
        [Constants.SqlCmdMode.Off, LocalizedConstants.StatusBar.sqlCmdModeOffLabel],
        [Constants.SqlCmdMode.On, LocalizedConstants.StatusBar.sqlCmdModeOnLabel],
        [Constants.SqlCmdMode.Auto, LocalizedConstants.StatusBar.sqlCmdModeAutoLabel],
    ] as const) {
        test(`shows SQLCMD mode ${mode} and targets the requested document URI`, async () => {
            getSetting
                .withArgs(Constants.configShowActiveConnectionAsCodeLensSuggestion)
                .returns(false);
            getSetting.withArgs(Constants.configQueryCodeLensShowSqlCmdMode).returns(true);
            statusView.getSqlCmdMode.withArgs(document.uri.toString()).returns(mode);

            const lenses = await provider.provideCodeLenses(
                document,
                {} as vscode.CancellationToken,
            );

            expect(lenses[0].command).to.deep.equal({
                title: `$(symbol-variable) ${label}`,
                tooltip:
                    mode === Constants.SqlCmdMode.Auto
                        ? LocalizedConstants.StatusBar.sqlCmdModeAutoTooltip
                        : undefined,
                command: Constants.cmdToggleSqlCmd,
                arguments: [document.uri],
            });
            statusView.getSqlCmdMode
                .withArgs(document.uri.toString())
                .returns(Constants.SqlCmdMode.Off);
            const updatedLenses = await provider.provideCodeLenses(
                document,
                {} as vscode.CancellationToken,
            );
            expect(updatedLenses[0].command?.title).to.equal(
                `$(symbol-variable) ${LocalizedConstants.StatusBar.sqlCmdModeOffLabel}`,
            );
        });
    }

    test("does not add either lens to notebook cells", async () => {
        getSetting.withArgs(Constants.configQueryCodeLensShowSqlCmdMode).returns(true);
        const notebookCell = {
            uri: vscode.Uri.parse("vscode-notebook-cell:/test.ipynb#cell"),
        } as vscode.TextDocument;

        expect(await provider.provideCodeLenses(notebookCell, {} as vscode.CancellationToken)).to.be
            .empty;
        expect(statusView.getSqlCmdMode).not.to.have.been.called;
    });

    for (const setting of [
        Constants.configQueryCodeLensShowActiveConnection,
        Constants.configShowActiveConnectionAsCodeLensSuggestion,
        Constants.configQueryCodeLensShowSqlCmdMode,
    ]) {
        test(`refreshes when ${setting} changes`, () => {
            let refreshed = false;
            const subscription = provider.onDidChangeCodeLenses(() => {
                refreshed = true;
            });
            configurationChanged.fire({
                affectsConfiguration: (section) => section === setting,
            });
            expect(refreshed).to.equal(true);
            subscription.dispose();
        });
    }

    test("refreshes on connection and mode changes, but not unrelated settings", () => {
        const refresh = sandbox.spy();
        const subscription = provider.onDidChangeCodeLenses(refresh);
        configurationChanged.fire({ affectsConfiguration: () => false });
        expect(refresh).not.to.have.been.called;
        connectionsChanged.fire();
        expect(refresh).to.have.been.called;
        refresh.resetHistory();
        modeChanged.fire(document.uri.toString());
        expect(refresh).to.have.been.called;
        subscription.dispose();
    });

    test("disposes all refresh subscriptions", () => {
        const refresh = sandbox.spy();
        provider.onDidChangeCodeLenses(refresh);
        provider.dispose();

        connectionsChanged.fire();
        modeChanged.fire(document.uri.toString());
        configurationChanged.fire({ affectsConfiguration: () => true });

        expect(refresh).not.to.have.been.called;
    });
});
