/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { expect } from "chai";
import * as chai from "chai";
import sinonChai from "sinon-chai";
import * as sinon from "sinon";

import StatusView from "../../src/views/statusView";
import * as Constants from "../../src/constants/constants";
import * as LocalizedConstants from "../../src/constants/locConstants";
import { IConnectionInfo, IServerInfo } from "vscode-mssql";
import { IConnectionGroup, IConnectionProfile } from "../../src/models/interfaces";
import { ConnectionStore } from "../../src/models/connectionStore";
import * as vscode from "vscode";
import { ConfigurationTarget } from "vscode";
import * as Utils from "../../src/models/utils";

chai.use(sinonChai);

suite("Status View Tests", () => {
    let sandbox: sinon.SinonSandbox;

    setup(() => {
        sandbox = sinon.createSandbox();
    });

    teardown(() => {
        sandbox.restore();
    });

    function createMockStatusBarItem(): vscode.StatusBarItem {
        return {
            show: sandbox.stub(),
            hide: sandbox.stub(),
            dispose: sandbox.stub(),
        } as unknown as vscode.StatusBarItem;
    }

    test("updateStatusMessage should not immediately update status message for definition request", async () => {
        let statusView = new StatusView();
        let newStatus = LocalizedConstants.definitionRequestedStatus;
        let currentStatus = "";
        let getCurrentStatus = () => {
            return currentStatus;
        };
        let actualStatusMessage = "";
        let expectedStatusMessage = LocalizedConstants.gettingDefinitionMessage;
        let updateMessage = (message: string) => {
            actualStatusMessage = message;
        };
        statusView.updateStatusMessage(newStatus, getCurrentStatus, updateMessage);
        expect(actualStatusMessage).to.equal("");

        await new Promise((resolve) => {
            setTimeout(() => {
                expect(actualStatusMessage).to.equal(expectedStatusMessage);
                resolve(undefined);
            }, 600);
        });

        statusView.dispose();
    });

    test("updateStatusMessage should not update status message for definition request if already completed", async () => {
        let statusView = new StatusView();
        let newStatus = LocalizedConstants.definitionRequestedStatus;
        let currentStatus = LocalizedConstants.definitionRequestCompletedStatus;
        let getCurrentStatus = () => {
            return currentStatus;
        };
        let actualStatusMessage = "";
        let expectedStatusMessage = "";
        let updateMessage = (message: string) => {
            actualStatusMessage = message;
        };
        statusView.updateStatusMessage(newStatus, getCurrentStatus, updateMessage);
        expect(actualStatusMessage).to.equal("");

        await new Promise((resolve) => {
            setTimeout(() => {
                expect(actualStatusMessage).to.equal(expectedStatusMessage);
                resolve(undefined);
            }, 600);
        });

        statusView.dispose();
    });

    test("updateStatusMessage should update status message for definition request completed", () => {
        let statusView = new StatusView();
        let newStatus = LocalizedConstants.definitionRequestCompletedStatus;
        let currentStatus = LocalizedConstants.definitionRequestCompletedStatus;
        let getCurrentStatus = () => {
            return currentStatus;
        };
        let actualStatusMessage = "";
        let expectedStatusMessage = "";
        let updateMessage = (message: string) => {
            actualStatusMessage = message;
        };
        statusView.updateStatusMessage(newStatus, getCurrentStatus, updateMessage);
        expect(actualStatusMessage).to.equal(expectedStatusMessage);
        statusView.dispose();
    });

    test("updateStatusMessage should update status message for updating intelliSense", () => {
        let statusView = new StatusView();
        let newStatus = LocalizedConstants.updatingIntelliSenseStatus;
        let currentStatus = "";
        let getCurrentStatus = () => {
            return currentStatus;
        };
        let actualStatusMessage = "";
        let expectedStatusMessage = LocalizedConstants.updatingIntelliSenseLabel;
        let updateMessage = (message: string) => {
            actualStatusMessage = message;
        };
        statusView.updateStatusMessage(newStatus, getCurrentStatus, updateMessage);
        expect(actualStatusMessage).to.equal(expectedStatusMessage);
        statusView.dispose();
    });

    test("updateStatusMessage should update status message for intelliSense updated status", () => {
        let statusView = new StatusView();
        let newStatus = LocalizedConstants.intelliSenseUpdatedStatus;
        let currentStatus = "";
        let getCurrentStatus = () => {
            return currentStatus;
        };
        let actualStatusMessage = "";
        let expectedStatusMessage = "";
        let updateMessage = (message: string) => {
            actualStatusMessage = message;
        };
        statusView.updateStatusMessage(newStatus, getCurrentStatus, updateMessage);
        expect(actualStatusMessage).to.equal(expectedStatusMessage);
        statusView.dispose();
    });

    suite("SQLCMD mode status bar tests", () => {
        const fileUri = "file:///test.sql";
        let defaultSqlCmdMode: string | undefined;

        setup(() => {
            defaultSqlCmdMode = undefined;
            sandbox.stub(vscode.window, "createStatusBarItem").callsFake(() => {
                return createMockStatusBarItem();
            });
            sandbox.stub(Utils, "getActiveTextEditorUri").returns(fileUri);
            sandbox.stub(vscode.workspace, "getConfiguration").returns({
                get: (key: string, defaultValue?: unknown) =>
                    key === Constants.configDefaultSqlCmdMode && defaultSqlCmdMode !== undefined
                        ? defaultSqlCmdMode
                        : defaultValue,
            } as unknown as vscode.WorkspaceConfiguration);
        });

        const sqlCmdModeLabels = {
            [Constants.SqlCmdMode.Off]: LocalizedConstants.StatusBar.sqlCmdModeOffLabel,
            [Constants.SqlCmdMode.On]: LocalizedConstants.StatusBar.sqlCmdModeOnLabel,
            [Constants.SqlCmdMode.Auto]: LocalizedConstants.StatusBar.sqlCmdModeAutoLabel,
        };

        function expectSqlCmdMode(statusView: StatusView, expected: Constants.SqlCmdMode): void {
            expect(statusView.getSqlCmdMode(fileUri)).to.equal(expected);
            expect(statusView["getStatusBar"](fileUri).sqlCmdMode.text).to.equal(
                `$(symbol-variable) ${sqlCmdModeLabels[expected]}`,
            );
        }

        function expectInitialSqlCmdMode(expected: Constants.SqlCmdMode): void {
            const statusView = new StatusView();

            statusView.sqlCmdModeChanged(fileUri);

            expectSqlCmdMode(statusView, expected);
            statusView.dispose();
        }

        test("editors start with SQLCMD mode on when defaultSqlCmdMode is enabled", () => {
            defaultSqlCmdMode = Constants.DefaultSqlCmdMode.Enabled;
            expectInitialSqlCmdMode(Constants.SqlCmdMode.On);
        });

        test("SQLCMD mode initializes when the file URI cannot be parsed", () => {
            const typicalConnectionUri = "invalid@scheme:query_sql_username";
            defaultSqlCmdMode = Constants.DefaultSqlCmdMode.Enabled;
            const statusView = new StatusView();

            try {
                statusView.sqlCmdModeChanged(typicalConnectionUri);

                expect(statusView.getSqlCmdMode(typicalConnectionUri)).to.equal(
                    Constants.SqlCmdMode.On,
                );
                expect(statusView["getStatusBar"](typicalConnectionUri).sqlCmdMode.text).to.equal(
                    `$(symbol-variable) ${LocalizedConstants.StatusBar.sqlCmdModeOnLabel}`,
                );
            } finally {
                statusView.dispose();
            }
        });

        test("editors start with SQLCMD mode off when defaultSqlCmdMode is disabled", () => {
            defaultSqlCmdMode = Constants.DefaultSqlCmdMode.Disabled;
            expectInitialSqlCmdMode(Constants.SqlCmdMode.Off);
        });

        test("editors start with SQLCMD mode off when defaultSqlCmdMode is not set", () => {
            expectInitialSqlCmdMode(Constants.SqlCmdMode.Off);
        });

        test("editors start with SQLCMD mode off when defaultSqlCmdMode is unrecognized", () => {
            defaultSqlCmdMode = "detect";
            expectInitialSqlCmdMode(Constants.SqlCmdMode.Off);
        });

        test("editors start with SQLCMD mode auto when defaultSqlCmdMode is auto", () => {
            defaultSqlCmdMode = Constants.DefaultSqlCmdMode.Auto;
            expectInitialSqlCmdMode(Constants.SqlCmdMode.Auto);
        });

        test("SQLCMD mode auto shows its tooltip", () => {
            const statusView = new StatusView();

            statusView.sqlCmdModeChanged(fileUri, Constants.SqlCmdMode.Auto);

            expect(statusView["getStatusBar"](fileUri).sqlCmdMode.tooltip).to.equal(
                LocalizedConstants.StatusBar.sqlCmdModeAutoTooltip,
            );
            statusView.dispose();
        });

        test("SQLCMD mode can change from auto to an explicit mode", () => {
            defaultSqlCmdMode = Constants.DefaultSqlCmdMode.Auto;
            const statusView = new StatusView();

            statusView.sqlCmdModeChanged(fileUri, Constants.SqlCmdMode.Off);

            expectSqlCmdMode(statusView, Constants.SqlCmdMode.Off);
            expect(statusView["getStatusBar"](fileUri).sqlCmdMode.tooltip).to.be.undefined;
            statusView.dispose();
        });

        for (const sqlCmdMode of Object.values(Constants.SqlCmdMode)) {
            test(`connection state changes preserve SQLCMD mode ${sqlCmdMode}`, () => {
                const statusView = new StatusView();
                statusView.sqlCmdModeChanged(fileUri, sqlCmdMode);

                statusView.setNotConnected(fileUri);

                expectSqlCmdMode(statusView, sqlCmdMode);
                statusView.dispose();
            });
        }

        test("notifies lenses of per-document mode changes but not status-only refreshes", () => {
            const statusView = new StatusView();
            const changed = sandbox.spy();
            statusView.onDidChangeSqlCmdMode(changed);

            statusView.sqlCmdModeChanged(fileUri);
            expect(changed).not.to.have.been.called;
            statusView.sqlCmdModeChanged(fileUri, Constants.SqlCmdMode.Auto);
            expect(changed).to.have.been.calledWith(fileUri);
            changed.resetHistory();
            statusView.setNotConnected(fileUri);
            expect(changed).not.to.have.been.called;
            statusView.sqlCmdModeChanged("file:///other.sql", Constants.SqlCmdMode.On);
            expect(changed).to.have.been.calledWith("file:///other.sql");
            expect(statusView.getSqlCmdMode(fileUri)).to.equal(Constants.SqlCmdMode.Auto);
            statusView.dispose();
        });

        test("keeps a single SQLCMD icon through mode updates and status refreshes", () => {
            const statusView = new StatusView();
            try {
                for (const mode of Object.values(Constants.SqlCmdMode)) {
                    statusView.sqlCmdModeChanged(fileUri, mode);
                    statusView.sqlCmdModeChanged(fileUri);

                    const item = statusView["getStatusBar"](fileUri).sqlCmdMode;
                    expect(item.text).to.equal(`$(symbol-variable) ${sqlCmdModeLabels[mode]}`);
                    expect(item.command).to.equal(Constants.cmdToggleSqlCmd);
                }
            } finally {
                statusView.dispose();
            }
        });
    });

    suite("Connection status icons", () => {
        const fileUri = "file:///test.sql";
        const credentials = { server: "testServer", database: "testDatabase" } as IConnectionInfo;
        let statusView: StatusView;

        setup(() => {
            sandbox.stub(vscode.window, "createStatusBarItem").callsFake(createMockStatusBarItem);
            sandbox.stub(vscode.workspace, "getConfiguration").returns({
                get: (_key: string, defaultValue?: unknown) => defaultValue,
            } as vscode.WorkspaceConfiguration);
            statusView = new StatusView();
        });

        teardown(() => statusView.dispose());

        test("uses the server icon after connecting without changing the database entry", async () => {
            await statusView.connectSuccess(fileUri, credentials, {} as IServerInfo);
            await statusView.connectSuccess(fileUri, credentials, {} as IServerInfo);

            const bar = statusView["getStatusBar"](fileUri);
            expect(bar.statusConnection.text).to.equal("$(server-environment) testServer");
            expect(bar.statusConnection.command).to.equal(Constants.cmdConnect);
            expect(bar.statusChangeDatabase.text).to.equal("$(database) testDatabase");
            expect(bar.statusChangeDatabase.command).to.equal(Constants.cmdChangeDatabase);
        });

        test("uses distinct icons for disconnected, connecting and error states", () => {
            statusView.setNotConnected(fileUri);
            const bar = statusView["getStatusBar"](fileUri);
            expect(bar.statusConnection.text).to.equal(
                `$(plug) ${LocalizedConstants.StatusBar.disconnectedLabel}`,
            );
            expect(bar.statusConnection.command).to.equal(Constants.cmdConnect);

            statusView.setConnecting(fileUri, credentials);
            expect(bar.statusConnection.text).to.equal(
                `$(loading~spin) ${LocalizedConstants.StatusBar.connectingLabel}`,
            );
            expect(bar.statusConnection.command).to.equal(Constants.cmdDisconnect);

            statusView.setConnectionError(fileUri, credentials, {
                errorNumber: 1,
                errorMessage: "test",
                messages: "test",
            });
            expect(bar.statusConnection.text).to.equal(
                `$(error) ${LocalizedConstants.StatusBar.connectErrorLabel}`,
            );
            expect(bar.statusConnection.command).to.equal(Constants.cmdConnect);
        });
    });

    suite("Query execution status bar tests", () => {
        const fileUri = "test_uri";

        setup(() => {
            sandbox.stub(vscode.window, "createStatusBarItem").callsFake(() => {
                return createMockStatusBarItem();
            });
            sandbox.stub(Utils, "getActiveTextEditorUri").returns(fileUri);
        });

        test("executingQuery shows statusQuery when showQueryExecutionStatus is enabled (default)", () => {
            sandbox.stub(vscode.workspace, "getConfiguration").returns({
                get: sandbox.stub().callsFake((section: string, defaultValue: unknown) => {
                    if (section === "editor") {
                        return "off";
                    }
                    return defaultValue;
                }),
            } as unknown as vscode.WorkspaceConfiguration);

            const statusView = new StatusView();
            const statusQuery = statusView["getStatusBar"](fileUri).statusQuery;

            statusView.executingQuery(fileUri);

            expect(statusQuery.show).to.have.been.called;
            expect(statusQuery.text).to.equal(LocalizedConstants.executeQueryLabel);
            statusView.dispose();
        });

        test("executingQuery hides statusQuery when showQueryExecutionStatus is false", () => {
            sandbox.stub(vscode.workspace, "getConfiguration").returns({
                get: sandbox.stub().callsFake((section: string) => {
                    if (section === Constants.configStatusBarShowQueryExecutionStatus) {
                        return false;
                    }
                    return undefined;
                }),
            } as unknown as vscode.WorkspaceConfiguration);

            const statusView = new StatusView();
            const statusQuery = statusView["getStatusBar"](fileUri).statusQuery;

            statusView.executingQuery(fileUri);

            expect(statusQuery.hide).to.have.been.called;
            expect(statusQuery.show).to.not.have.been.called;
            statusView.dispose();
        });

        test("cancelingQuery shows statusQuery when showQueryExecutionStatus is enabled", () => {
            sandbox.stub(vscode.workspace, "getConfiguration").returns({
                get: sandbox.stub().callsFake((section: string, defaultValue: unknown) => {
                    if (section === "editor") {
                        return "off";
                    }
                    return defaultValue;
                }),
            } as unknown as vscode.WorkspaceConfiguration);

            const statusView = new StatusView();
            const statusQuery = statusView["getStatusBar"](fileUri).statusQuery;

            statusView.cancelingQuery(fileUri);

            expect(statusQuery.show).to.have.been.called;
            expect(statusQuery.text).to.equal(LocalizedConstants.cancelingQueryLabel);
            statusView.dispose();
        });

        test("cancelingQuery hides statusQuery when showQueryExecutionStatus is false", () => {
            sandbox.stub(vscode.workspace, "getConfiguration").returns({
                get: sandbox.stub().callsFake((section: string) => {
                    if (section === Constants.configStatusBarShowQueryExecutionStatus) {
                        return false;
                    }
                    return undefined;
                }),
            } as unknown as vscode.WorkspaceConfiguration);

            const statusView = new StatusView();
            const statusQuery = statusView["getStatusBar"](fileUri).statusQuery;

            statusView.cancelingQuery(fileUri);

            expect(statusQuery.hide).to.have.been.called;
            statusView.dispose();
        });

        test("executedQuery sets statusQuery text and hides when showQueryExecutionStatus is enabled", () => {
            const clock = sandbox.useFakeTimers();
            sandbox.stub(vscode.workspace, "getConfiguration").returns({
                get: sandbox.stub().callsFake((section: string, defaultValue: unknown) => {
                    if (section === "editor") {
                        return "off";
                    }
                    return defaultValue;
                }),
            } as unknown as vscode.WorkspaceConfiguration);

            const statusView = new StatusView();
            const statusQuery = statusView["getStatusBar"](fileUri).statusQuery;

            statusView.executedQuery(fileUri);

            expect(statusQuery.text).to.equal(LocalizedConstants.QueryExecutedLabel);
            expect(statusQuery.hide).to.not.have.been.called;

            clock.tick(200);

            expect(statusQuery.hide).to.have.been.calledOnce;
            statusView.dispose();
        });

        test("executedQuery hides statusQuery when showQueryExecutionStatus is false", () => {
            sandbox.stub(vscode.workspace, "getConfiguration").returns({
                get: sandbox.stub().callsFake((section: string) => {
                    if (section === Constants.configStatusBarShowQueryExecutionStatus) {
                        return false;
                    }
                    return undefined;
                }),
            } as unknown as vscode.WorkspaceConfiguration);

            const statusView = new StatusView();
            const statusQuery = statusView["getStatusBar"](fileUri).statusQuery;

            statusView.executedQuery(fileUri);

            expect(statusQuery.hide).to.have.been.called;
            statusView.dispose();
        });

        test("executedQuery stops the running query timer", () => {
            const clock = sandbox.useFakeTimers();
            sandbox.stub(vscode.workspace, "getConfiguration").returns({
                get: sandbox
                    .stub()
                    .callsFake((_section: string, defaultValue: unknown) => defaultValue),
            } as unknown as vscode.WorkspaceConfiguration);

            const statusView = new StatusView();
            const statusQuery = statusView["getStatusBar"](fileUri).statusQuery;

            statusView.executingQuery(fileUri);
            clock.tick(1000);
            expect(statusQuery.text).to.equal(`${LocalizedConstants.executeQueryLabel} 0:01`);

            statusView.executedQuery(fileUri);
            clock.tick(200);
            expect(statusQuery.hide).to.have.been.called;
            (statusQuery.show as sinon.SinonStub).resetHistory();

            clock.tick(5000);

            expect(statusQuery.text).to.equal(LocalizedConstants.QueryExecutedLabel);
            expect(statusQuery.show).to.not.have.been.called;
            statusView.dispose();
        });
    });

    suite("Server process ID status bar tests", () => {
        const fileUri = "test_uri";
        let showServerProcessId: boolean | undefined;

        setup(() => {
            showServerProcessId = undefined;
            sandbox.stub(vscode.window, "createStatusBarItem").callsFake(() => {
                return createMockStatusBarItem();
            });
            sandbox.stub(Utils, "getActiveTextEditorUri").returns(fileUri);
            sandbox.stub(vscode.workspace, "getConfiguration").returns({
                get: sandbox.stub().callsFake((section: string, defaultValue: unknown) => {
                    if (section === Constants.configStatusBarShowServerProcessId) {
                        return showServerProcessId ?? defaultValue;
                    }
                    return defaultValue;
                }),
            } as unknown as vscode.WorkspaceConfiguration);
        });

        test("setServerProcessId hides the SPID by default", () => {
            const statusView = new StatusView();
            const statusServerProcessId = statusView["getStatusBar"](fileUri).statusServerProcessId;

            statusView.setServerProcessId(fileUri, "57");

            expect(statusServerProcessId.text).to.equal(
                LocalizedConstants.StatusBar.serverProcessIdLabel("57"),
            );
            expect(statusServerProcessId.hide).to.have.been.called;
            expect(statusServerProcessId.show).to.not.have.been.called;
            statusView.dispose();
        });

        test("setServerProcessId shows the SPID when showServerProcessId is enabled", () => {
            showServerProcessId = true;
            const statusView = new StatusView();
            const statusServerProcessId = statusView["getStatusBar"](fileUri).statusServerProcessId;

            statusView.setServerProcessId(fileUri, "57");

            expect(statusServerProcessId.text).to.equal(
                LocalizedConstants.StatusBar.serverProcessIdLabel("57"),
            );
            expect(statusServerProcessId.show).to.have.been.called;
            statusView.dispose();
        });

        test("setNotConnected clears the SPID", () => {
            showServerProcessId = true;
            const statusView = new StatusView();
            const statusServerProcessId = statusView["getStatusBar"](fileUri).statusServerProcessId;
            statusView.setServerProcessId(fileUri, "57");

            statusView.setNotConnected(fileUri);

            expect(statusServerProcessId.text).to.equal("");
            expect(statusServerProcessId.hide).to.have.been.called;
            statusView.dispose();
        });

        test("enabling showServerProcessId shows the SPID without reconnecting", () => {
            let onDidChangeConfigurationHandler: (e: vscode.ConfigurationChangeEvent) => void;
            sandbox
                .stub(vscode.workspace, "onDidChangeConfiguration")
                .callsFake((handler: (e: vscode.ConfigurationChangeEvent) => void) => {
                    onDidChangeConfigurationHandler = handler;
                    return new vscode.Disposable(() => undefined);
                });
            const statusView = new StatusView();
            const statusServerProcessId = statusView["getStatusBar"](fileUri).statusServerProcessId;
            statusView.setServerProcessId(fileUri, "57");
            expect(statusServerProcessId.show).to.not.have.been.called;

            showServerProcessId = true;
            onDidChangeConfigurationHandler({
                affectsConfiguration: (section: string) =>
                    section ===
                    `${Constants.extensionConfigSectionName}.${Constants.configStatusBarShowServerProcessId}`,
            } as vscode.ConfigurationChangeEvent);

            expect(statusServerProcessId.show).to.have.been.called;
            statusView.dispose();
        });
    });

    suite("Colorization tests", () => {
        let getConfigurationStub: sinon.SinonStub;

        const testFileUri = "untitledFile";

        const testGroup: IConnectionGroup = {
            name: "Test Group",
            id: "test-group-id",
            color: "#FF0000",
            configSource: ConfigurationTarget.Global,
        };

        const testConn = {
            server: "testServer",
            database: "testDatabase",
            user: "testUser",
            id: "test-connection-id",
            groupId: testGroup.id,
        } as IConnectionProfile;

        const testServerInfo = {} as IServerInfo;

        setup(() => {
            getConfigurationStub = sandbox.stub(vscode.workspace, "getConfiguration");
        });

        function setColorizationConfig(enabled: boolean): void {
            getConfigurationStub.returns({
                get: () => enabled,
            } as unknown as vscode.WorkspaceConfiguration);
        }

        test("should not colorize if no connection store", async () => {
            setColorizationConfig(false);

            const statusView = new StatusView();
            await statusView.connectSuccess(testFileUri, testConn, testServerInfo);

            expect(statusView["getStatusBar"](testFileUri).connectionId).to.equal(testConn.id);
            expect(statusView["getStatusBar"](testFileUri).statusConnection.color).to.equal(
                undefined,
            );
        });

        test("should not colorize if flag is disabled", async () => {
            setColorizationConfig(false);

            let mockConnectionStore: sinon.SinonStubbedInstance<ConnectionStore>;
            mockConnectionStore = sandbox.createStubInstance(ConnectionStore);
            mockConnectionStore.getGroupForConnectionId.resolves(testGroup);

            let statusView = new StatusView();
            statusView.setConnectionStore(mockConnectionStore);

            await statusView.connectSuccess(testFileUri, testConn, testServerInfo);

            expect(statusView["getStatusBar"](testFileUri).connectionId).to.equal(testConn.id);
            expect(statusView["getStatusBar"](testFileUri).statusConnection.color).to.equal(
                undefined,
            );
        });

        test("should colorize when connection store is accessible and flag is enabled", async () => {
            setColorizationConfig(true);

            let mockConnectionStore: sinon.SinonStubbedInstance<ConnectionStore>;
            mockConnectionStore = sandbox.createStubInstance(ConnectionStore);
            mockConnectionStore.getGroupForConnectionId.resolves(testGroup);

            const statusView = new StatusView();
            statusView.setConnectionStore(mockConnectionStore);

            await statusView.connectSuccess(testFileUri, testConn, testServerInfo);
            expect(statusView["getStatusBar"](testFileUri).connectionId).to.equal(testConn.id);
            expect(statusView["getStatusBar"](testFileUri).statusConnection.color).to.equal(
                testGroup.color,
            );
        });
    });
});
