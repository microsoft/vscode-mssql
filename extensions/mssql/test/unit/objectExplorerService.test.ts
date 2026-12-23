/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as vscode from "vscode";
import { SqlStartupRetry } from "../../src/services/sqlStartupRetry";
import * as sinon from "sinon";
import { Perf } from "../../src/perf/perfTelemetry";
import sinonChai from "sinon-chai";
import * as chai from "chai";
import {
    CreateSessionResult,
    ObjectExplorerService,
} from "../../src/objectExplorer/objectExplorerService";
import { expect } from "chai";
import ConnectionManager, { SqlConnectionErrorType } from "../../src/controllers/connectionManager";
import SqlToolsServiceClient from "../../src/languageservice/serviceclient";
import { ILogger } from "../../src/sharedInterfaces/logger";
import { ConnectionStore } from "../../src/models/connectionStore";
import {
    IConnectionProfile,
    IConnectionProfileWithSource,
    IConnectionGroup,
} from "../../src/models/interfaces";
import { ConnectionNode } from "../../src/objectExplorer/nodes/connectionNode";
import { TreeNodeInfo } from "../../src/objectExplorer/nodes/treeNodeInfo";
import { CloseSessionRequest } from "../../src/models/contracts/objectExplorer/closeSessionRequest";
import { Deferred } from "../../src/protocol";
import {
    ExpandRequest,
    ExpandResponse,
} from "../../src/models/contracts/objectExplorer/expandNodeRequest";
import {
    ActivityObject,
    ActivityStatus,
    TelemetryActions,
    TelemetryViews,
} from "../../src/sharedInterfaces/telemetry";
import * as telemetry from "extension-toolkit/vscode/telemetry";
import { RefreshRequest } from "../../src/models/contracts/objectExplorer/refreshSessionRequest";
import { ExpandErrorNode } from "../../src/objectExplorer/nodes/expandErrorNode";
import * as LocalizedConstants from "../../src/constants/locConstants";
import { IConnectionInfo, IServerInfo } from "vscode-mssql";
import { ConnectionUI } from "../../src/views/connectionUI";
import * as Constants from "../../src/constants/constants";
import { AccountStore } from "../../src/azure/accountStore";
import { AzureController } from "../../src/azure/azureController";
import {
    CreateSessionRequest,
    CreateSessionResponse,
    SessionCreatedParameters,
} from "../../src/models/contracts/objectExplorer/createSessionRequest";
import { FirewallService } from "../../src/firewall/firewallService";
import { ConnectionCredentials } from "../../src/models/connectionCredentials";
import {
    GetSessionIdRequest,
    GetSessionIdResponse,
} from "../../src/models/contracts/objectExplorer/getSessionIdRequest";
import { uuid } from "../e2e/baseFixtures";
import { ConnectionGroupNode } from "../../src/objectExplorer/nodes/connectionGroupNode";
import { ConnectionConfig } from "../../src/connectionconfig/connectionconfig";
import {
    createInMemoryMemento,
    createStubLogger,
    initializeIconUtils,
    stubLogger,
    stubMessageBoxes,
    stubUseMsalEntraMfaAuthConfig,
} from "./utils";
import { ConnectionGroupExpansionStateStore } from "../../src/objectExplorer/connectionGroupExpansionStateStore";
import { ObjectExplorerUtils } from "../../src/objectExplorer/objectExplorerUtils";
import { OverviewTreeNode } from "../../src/objectExplorer/nodes/overviewTreeNode";
import * as vscodeEntraMfaUtils from "../../src/azure/vscodeEntraMfaUtils";
import * as azureHelpers from "../../src/connectionconfig/azureHelpers";
const { MissingEntraAuthAccountError } = vscodeEntraMfaUtils;

chai.use(sinonChai);

suite("OE Service Tests", () => {
    suite("rootNodeConnections", () => {
        let mockConnectionManager: sinon.SinonStubbedInstance<ConnectionManager>;
        let mockConnectionStore: sinon.SinonStubbedInstance<ConnectionStore>;
        let mockClient: sinon.SinonStubbedInstance<SqlToolsServiceClient>;
        let objectExplorerService: ObjectExplorerService;
        let sandbox: sinon.SinonSandbox;

        setup(() => {
            initializeIconUtils();
            sandbox = sinon.createSandbox();
            mockConnectionManager = sandbox.createStubInstance(ConnectionManager);
            mockConnectionStore = sandbox.createStubInstance(ConnectionStore);
            mockConnectionStore.readAllConnections.resolves([]);
            mockConnectionStore.readAllConnectionGroups.resolves([createMockRootConnectionGroup()]);
            mockClient = sandbox.createStubInstance(SqlToolsServiceClient);
            stubLogger(sandbox);

            sandbox.stub(mockConnectionManager, "connectionStore").get(() => mockConnectionStore);
            mockConnectionManager.client = mockClient;

            objectExplorerService = new ObjectExplorerService(mockConnectionManager, () => {});
            objectExplorerService.initialized.resolve();
        });

        teardown(() => {
            sandbox.restore();
        });

        test("rootNodeConnections should return empty array when no root nodes exist", () => {
            // Set up root with no children
            setUpOETreeRoot(objectExplorerService, []);

            // Call the getter
            const result = objectExplorerService.connections;

            // Verify the result is an empty array
            expect(result, "Result should be an empty array").to.be.an("array").that.is.empty;
        });

        test("rootNodeConnections should return connection profiles from root nodes", () => {
            // Create mock connection profiles
            const mockProfiles: IConnectionProfileWithSource[] = [
                {
                    id: "conn1",
                    server: "server1",
                    database: "db1",
                    authenticationType: "Integrated",
                    user: "",
                    password: "",
                    savePassword: false,
                    groupId: ConnectionConfig.ROOT_GROUP_ID,
                } as IConnectionProfileWithSource,
                {
                    id: "conn2",
                    server: "server2",
                    database: "db1",
                    authenticationType: "Integrated",
                    user: "",
                    password: "",
                    savePassword: false,
                    groupId: ConnectionConfig.ROOT_GROUP_ID,
                } as IConnectionProfileWithSource,
            ];

            setUpOETreeRoot(objectExplorerService, mockProfiles);

            // Call the getter
            const result = objectExplorerService.connections;

            // Verify the result
            expect(result, "Result should be an array with length 2")
                .to.be.an("array")
                .with.lengthOf(2);
            expect(result[0], "First result should match mock profile 0").to.deep.equal(
                mockProfiles[0],
            );
            expect(result[1], "Second result should match mock profile 1").to.deep.equal(
                mockProfiles[1],
            );
        });

        test("_rootTreeNodeArray should contain correct hierarchy of groups and connections", () => {
            const topLevelGroups = createMockConnectionGroups(2); // two top-level groups under root
            const subGroups = createMockConnectionGroups(2, topLevelGroups[0].id); // two subgroups under the first top-level group

            const allGroups = [...topLevelGroups, ...subGroups];

            const rootConnections = createMockConnectionProfiles(1);

            // Create mock connections:
            const connections = [
                ...rootConnections, // 1 directly under root
                ...createMockConnectionProfiles(2, topLevelGroups[0].id), // 2 under group0
                ...createMockConnectionProfiles(1, topLevelGroups[1].id), // 1 under group1
                ...createMockConnectionProfiles(2, subGroups[0].id), // 2 under subgroup0
            ];

            setUpOETreeRoot(objectExplorerService, connections, allGroups);

            const rootTreeNodeArray: Array<ConnectionNode | ConnectionGroupNode> = (
                objectExplorerService as any
            )._rootTreeNodeArray;

            expect(
                rootTreeNodeArray.length,
                "Root tree node array should only contain the root nodes",
            ).to.equal(3);

            const rootLevelNodes = {
                groups: rootTreeNodeArray.filter((node) => node instanceof ConnectionGroupNode),
                connections: rootTreeNodeArray.filter((node) => node instanceof ConnectionNode),
            };

            // Verify the root level groups are the ones we created
            const rootGroupIds = rootLevelNodes.groups.map(
                (node) => (node as ConnectionGroupNode).connectionGroup.id,
            );
            expect(rootGroupIds).to.have.members([topLevelGroups[0].id, topLevelGroups[1].id]);

            // Verify the root level connection is the one we created
            const rootConnection = rootLevelNodes.connections[0] as ConnectionNode;
            expect(rootConnection.connectionProfile.id).to.equal(rootConnections[0].id);
        });
    });

    suite("expandNode", () => {
        let messageBoxes: ReturnType<typeof stubMessageBoxes>;
        let mockConnectionManager: sinon.SinonStubbedInstance<ConnectionManager>;
        let mockConnectionStore: sinon.SinonStubbedInstance<ConnectionStore>;
        let mockClient: sinon.SinonStubbedInstance<SqlToolsServiceClient>;
        let objectExplorerService: ObjectExplorerService;
        let sandbox: sinon.SinonSandbox;
        let endStub: sinon.SinonStub;
        let endFailedStub: sinon.SinonStub;
        let updateStub: sinon.SinonStub;
        let startActivityStub: sinon.SinonStub;

        setup(() => {
            sandbox = sinon.createSandbox();
            messageBoxes = stubMessageBoxes(sandbox);
            mockConnectionManager = sandbox.createStubInstance(ConnectionManager);
            mockConnectionStore = sandbox.createStubInstance(ConnectionStore);
            mockClient = sandbox.createStubInstance(SqlToolsServiceClient);
            sandbox.stub(mockConnectionManager, "connectionStore").get(() => mockConnectionStore);
            mockConnectionManager.client = mockClient;
            mockConnectionStore.readAllConnections.resolves([]);
            mockConnectionStore.readAllConnectionGroups.resolves([createMockRootConnectionGroup()]);
            endStub = sandbox.stub();
            endFailedStub = sandbox.stub();
            updateStub = sandbox.stub();
            startActivityStub = sandbox.stub(telemetry, "startActivity").returns({
                end: endStub,
                endFailed: endFailedStub,
                correlationId: "",
                startTime: 0,
                update: updateStub,
            });
            objectExplorerService = new ObjectExplorerService(mockConnectionManager, () => {});
            objectExplorerService.initialized.resolve();
        });

        teardown(() => {
            sandbox.restore();
        });

        test("expandNode should handle standard node expansion successfully", async () => {
            const marker = sandbox.stub(Perf, "marker");
            sandbox.stub(ObjectExplorerUtils, "iconPath").callsFake((_: string) => undefined);
            // Mock node and session ID
            const mockNode = new TreeNodeInfo(
                "testNode",
                {
                    type: "server",
                    filterable: false,
                    hasFilters: false,
                    subType: "",
                },
                vscode.TreeItemCollapsibleState.Collapsed,
                undefined,
                undefined,
                undefined,
                undefined,
                undefined,
                undefined,
                undefined,
                undefined,
                undefined,
                undefined,
            );

            const mockSessionId = "session123";

            // Setup child nodes that will be returned
            const mockChildNodes = [
                {
                    nodePath: "server/testNode/child1",
                    nodeType: "table",
                    nodeSubType: "",
                    label: "child1",
                },
                {
                    nodePath: "server/testNode/child2",
                    nodeType: "table",
                    nodeSubType: "",
                    label: "child2",
                },
            ];

            // Mock the expected expand response
            const mockExpandResponse = {
                sessionId: mockSessionId,
                nodes: mockChildNodes,
                errorMessage: "",
            };

            // Setup client to return true for the expand request
            mockClient.sendRequest.withArgs(ExpandRequest.type, sinon.match.any).resolves(true);

            // Call the method to test
            const expandPromise = objectExplorerService.expandNode(mockNode, mockSessionId);

            // Wait a bit and then resolve the pending expand with our mock response
            await new Promise((resolve) => setTimeout(resolve, 10));

            // Get and resolve the deferred object from _pendingExpands
            const pendingExpandKey = `${mockSessionId}${mockNode.nodePath}`;
            const pendingExpand = (objectExplorerService as any)._pendingExpands.get(
                pendingExpandKey,
            );
            expect(pendingExpand, "Pending expand should exist").to.exist;
            pendingExpand.resolve(mockExpandResponse);

            // Wait for the expandNode promise to resolve
            const result = await expandPromise;

            // Verify the result
            expect(result, "Expand node should return children").to.be.not.undefined;
            expect(result!.length, "Expand node should return 2 children").to.equal(2);
            expect(marker).to.have.been.calledWithMatch("mssql.oe.expand.end", "end", {
                childCount: 2,
                error: false,
            });

            // Verify telemetry was started correctly; constructor initialization may emit additional telemetry.
            expect(
                startActivityStub,
                "Telemetry should include ExpandNode",
            ).to.have.been.calledWithMatch(
                TelemetryViews.ObjectExplorer,
                TelemetryActions.ExpandNode,
            );

            // Verify the request was sent correctly
            expect(mockClient.sendRequest.calledOnce, "Send request should be called once").to.be
                .true;
            expect(
                mockClient.sendRequest.args[0][0],
                "Request type should be ExpandRequest",
            ).to.equal(ExpandRequest.type);
            expect(mockClient.sendRequest.args[0][1], "Request payload should match").to.deep.equal(
                {
                    sessionId: mockSessionId,
                    nodePath: mockNode.nodePath,
                    filters: mockNode.filters,
                },
            );

            // Verify the children were mapped correctly
            const mappedChildren = (objectExplorerService as any)._treeNodeToChildrenMap.get(
                mockNode,
            );
            expect(mappedChildren, "Mapped children should exist").to.exist;
            expect(mappedChildren.length, "Mapped children length should be 2").to.equal(2);
            expect(mappedChildren[0].label, "First mapped child label should be child1").to.equal(
                "child1",
            );
            expect(mappedChildren[1].label, "Second mapped child label should be child2").to.equal(
                "child2",
            );

            // Verify telemetry was ended correctly.
            expect(
                endStub,
                "Telemetry should end successfully with the child count",
            ).to.have.been.calledWithMatch(ActivityStatus.Succeeded, {
                additionalMeasurements: sinon.match({ childrenCount: 2 }),
            });

            // Verify the result matches the mapped children
            expect(result, "Result should match mapped children").to.equal(mappedChildren);

            // Verify shouldRefresh was reset
            expect(mockNode.shouldRefresh, "Node shouldRefresh should be false").to.be.false;
        });

        test("expandNode should use RefreshRequest if node.shouldRefresh is true", async () => {
            // Mock node with shouldRefresh = true and session ID
            const mockNode = new TreeNodeInfo(
                "testNode",
                {
                    type: "server",
                    filterable: false,
                    hasFilters: false,
                    subType: "",
                },
                vscode.TreeItemCollapsibleState.Collapsed,
                undefined,
                undefined,
                undefined,
                undefined,
                undefined,
                undefined,
                undefined,
                undefined,
                undefined,
                undefined,
            );
            mockNode.shouldRefresh = true;
            const mockSessionId = "session123";

            // Setup child nodes that will be returned
            const mockChildNodes = [
                {
                    nodePath: "server/testNode/child1",
                    nodeType: "table",
                    nodeSubType: "",
                    label: "child1",
                },
            ];

            // Mock the expected refresh response
            const mockRefreshResponse = {
                sessionId: mockSessionId,
                nodes: mockChildNodes,
                errorMessage: "",
            };

            // Setup client to return true for the refresh request
            mockClient.sendRequest.withArgs(RefreshRequest.type, sinon.match.any).resolves(true);

            // Call the method to test
            const expandPromise = objectExplorerService.expandNode(mockNode, mockSessionId);

            // Wait a bit and then resolve the pending expand with our mock response
            await new Promise((resolve) => setTimeout(resolve, 10));

            // Get and resolve the deferred object from _pendingExpands
            const pendingExpandKey = `${mockSessionId}${mockNode.nodePath}`;
            const pendingExpand = (objectExplorerService as any)._pendingExpands.get(
                pendingExpandKey,
            );
            expect(pendingExpand, "Pending expand should exist").to.exist;
            pendingExpand.resolve(mockRefreshResponse);

            // Wait for the expandNode promise to resolve
            const result = await expandPromise;

            // Verify the result
            expect(result, "Expand node should return children").to.be.not.undefined;
            expect(result!.length, "Expand node should return 1 child").to.equal(1);

            // Verify the RefreshRequest was used instead of ExpandRequest
            expect(mockClient.sendRequest.calledOnce, "Send request should be called once").to.be
                .true;
            expect(
                mockClient.sendRequest.args[0][0],
                "Request type should be RefreshRequest",
            ).to.equal(RefreshRequest.type);

            // Verify shouldRefresh was reset to false
            expect(mockNode.shouldRefresh, "Node shouldRefresh should be false").to.be.false;
        });

        const makeExpandNode = (): TreeNodeInfo =>
            new TreeNodeInfo(
                "testNode",
                { type: "server", filterable: false, hasFilters: false, subType: "" },
                vscode.TreeItemCollapsibleState.Collapsed,
                undefined,
                undefined,
                undefined,
                undefined,
                undefined,
                undefined,
                undefined,
                undefined,
                undefined,
                undefined,
            );

        for (const database of ["database-b", LocalizedConstants.defaultDatabaseLabel]) {
            test(`expandNode scopes telemetry to ${database}`, async () => {
                sandbox.stub(ObjectExplorerUtils, "iconPath").returns(undefined);
                const node = makeExpandNode();
                const profile = {
                    id: "shared-profile",
                    server: "localhost",
                    database: "database-a",
                } as IConnectionProfile;
                sandbox.stub(node, "connectionProfile").get(() => profile);
                sandbox.stub(ObjectExplorerUtils, "getDatabaseName").returns(database);
                const targetDatabase =
                    database === LocalizedConstants.defaultDatabaseLabel ? "" : database;
                const serverInfo = { engineEditionId: 5 } as IServerInfo;
                mockConnectionManager.getServerInfo
                    .withArgs(profile, targetDatabase)
                    .returns(serverInfo);
                mockClient.sendRequest
                    .withArgs(ExpandRequest.type, sinon.match.any)
                    .callsFake(async () => {
                        objectExplorerService.handleExpandNodeNotification({
                            sessionId: "session123",
                            nodePath: node.nodePath,
                            nodes: [],
                            errorMessage: "",
                        });
                        return true;
                    });

                await objectExplorerService.expandNode(node, "session123");

                expect(startActivityStub).to.have.been.calledWithMatch(
                    TelemetryViews.ObjectExplorer,
                    TelemetryActions.ExpandNode,
                    { connectionInfo: profile, serverInfo },
                );
                expect(mockConnectionManager.getServerInfo).to.have.been.calledWith(
                    profile,
                    targetDatabase,
                );
            });
        }

        test("expandNode retries with a refresh and succeeds when a paused serverless database resumes", async () => {
            sandbox.stub(ObjectExplorerUtils, "iconPath").callsFake(() => undefined);
            const mockNode = makeExpandNode();
            const mockSessionId = "session123";
            const key = `${mockSessionId}${mockNode.nodePath}`;

            mockClient.sendRequest.withArgs(ExpandRequest.type, sinon.match.any).resolves(true);
            mockClient.sendRequest.withArgs(RefreshRequest.type, sinon.match.any).resolves(true);

            // The first expand times out; the pause check approves a single retry.
            mockConnectionManager.isServerlessWakeRetryableTimeout.returns(true);
            mockConnectionManager.shouldRetryForPausedServerlessDatabase
                .onFirstCall()
                .resolves(true);

            const expandPromise = objectExplorerService.expandNode(mockNode, mockSessionId);

            // First attempt: resolve with a serverless expand-timeout error.
            await new Promise((resolve) => setTimeout(resolve, 10));
            const firstPending = (objectExplorerService as any)._pendingExpands.get(
                key,
            ) as Deferred<any>;
            expect(firstPending, "First pending expand should exist").to.exist;
            firstPending.resolve({
                sessionId: mockSessionId,
                nodes: undefined,
                errorMessage: "Object Explorer task didn't complete within 45 seconds.",
                errorCode: Constants.oeExpandTimeoutErrorCode,
            });

            // Second (retry) attempt: a fresh pending is created; resolve it with children.
            await new Promise((resolve) => setTimeout(resolve, 10));
            const secondPending = (objectExplorerService as any)._pendingExpands.get(
                key,
            ) as Deferred<any>;
            expect(secondPending, "Retry pending expand should exist").to.exist;
            expect(secondPending, "Retry should use a fresh pending expand").to.not.equal(
                firstPending,
            );
            secondPending.resolve({
                sessionId: mockSessionId,
                nodes: [
                    {
                        nodePath: "server/testNode/child1",
                        nodeType: "table",
                        nodeSubType: "",
                        label: "child1",
                    },
                ],
                errorMessage: "",
            });

            const result = await expandPromise;

            expect(result, "Expand should return children after the retry").to.not.be.undefined;
            expect(result!.length, "Expand should return 1 child").to.equal(1);

            // First attempt uses ExpandRequest, retry uses RefreshRequest (to bypass the stale cached error).
            expect(mockClient.sendRequest.callCount, "Two requests should be sent").to.equal(2);
            expect(mockClient.sendRequest.args[0][0], "First request is an expand").to.equal(
                ExpandRequest.type,
            );
            expect(mockClient.sendRequest.args[1][0], "Retry request is a refresh").to.equal(
                RefreshRequest.type,
            );
            expect(
                updateStub,
                "Telemetry should record that the retry uses a refresh",
            ).to.have.been.calledOnceWithExactly({
                additionalProps: { isRefresh: "true" },
            });

            expect(
                mockConnectionManager.shouldRetryForPausedServerlessDatabase.calledOnce,
                "Retry decision should be consulted once",
            ).to.be.true;
        });

        test("expandNode surfaces the error when the serverless retry is not approved", async () => {
            sandbox.stub(ObjectExplorerUtils, "iconPath").callsFake(() => undefined);
            const mockNode = makeExpandNode();
            const mockSessionId = "session123";
            const key = `${mockSessionId}${mockNode.nodePath}`;

            mockClient.sendRequest.withArgs(ExpandRequest.type, sinon.match.any).resolves(true);

            // The failure looks retryable, but the pause check declines to retry (e.g. already online).
            mockConnectionManager.isServerlessWakeRetryableTimeout.returns(true);
            mockConnectionManager.shouldRetryForPausedServerlessDatabase.resolves(false);

            const expandPromise = objectExplorerService.expandNode(mockNode, mockSessionId);

            await new Promise((resolve) => setTimeout(resolve, 10));
            const pending = (objectExplorerService as any)._pendingExpands.get(
                key,
            ) as Deferred<any>;
            expect(pending, "Pending expand should exist").to.exist;
            pending.resolve({
                sessionId: mockSessionId,
                nodes: undefined,
                errorMessage: "The operation was canceled.",
                errorCode: Constants.oeExpandTimeoutErrorCode,
            });

            const result = await expandPromise;

            expect(result, "An error node should be returned").to.have.lengthOf(1);
            expect(result![0], "The returned node should be an ExpandErrorNode").to.be.instanceOf(
                ExpandErrorNode,
            );
            // Only the initial attempt is made; no refresh retry.
            expect(mockClient.sendRequest.callCount, "Only one request should be sent").to.equal(1);
            expect(messageBoxes.showErrorMessage.called, "The error should be shown to the user").to
                .be.true;
        });

        suite("showResumingDatabaseLabelWhenWaking", () => {
            setup(() => {
                // TreeNodeInfo's constructor resolves an icon path; stub it so makeExpandNode()
                // works even when this suite is run in isolation.
                sandbox.stub(ObjectExplorerUtils, "iconPath").callsFake(() => undefined);
            });

            const callHelper = (
                node: TreeNodeInfo | undefined,
                statusPromise: Promise<string | undefined> | undefined,
                isStillLoading: () => boolean = () => true,
            ) =>
                (objectExplorerService as any).showResumingDatabaseLabelWhenWaking(
                    () => node,
                    statusPromise,
                    isStillLoading,
                );

            test("sets the 'Resuming database' label when the database is waking", async () => {
                const node = makeExpandNode();

                callHelper(node, Promise.resolve("Resuming"));
                await new Promise((resolve) => setTimeout(resolve, 10));

                expect(node.loadingLabel).to.equal(
                    LocalizedConstants.ObjectExplorer.ResumingDatabase,
                );
            });

            test("does nothing when the database is already online", async () => {
                const node = makeExpandNode();

                callHelper(node, Promise.resolve("Online"));
                await new Promise((resolve) => setTimeout(resolve, 10));

                expect(node.loadingLabel).to.be.undefined;
            });

            test("does nothing when the node is no longer loading", async () => {
                const node = makeExpandNode();

                callHelper(node, Promise.resolve("Paused"), () => false);
                await new Promise((resolve) => setTimeout(resolve, 10));

                expect(node.loadingLabel).to.be.undefined;
            });

            test("is a no-op when there is no status check in flight", async () => {
                const node = makeExpandNode();

                callHelper(node, undefined);
                await new Promise((resolve) => setTimeout(resolve, 10));

                expect(node.loadingLabel).to.be.undefined;
            });
        });

        test("getNodeChildren should reuse the in-flight fetch when re-entered", async () => {
            const connectionProfile = createMockConnectionProfile({ id: "conn1" });
            setUpOETreeRoot(objectExplorerService, [connectionProfile]);

            const connectionNode = (objectExplorerService as any)._connectionNodes.get(
                connectionProfile.id,
            ) as ConnectionNode;
            connectionNode.sessionId = "session123";

            const loadingNode = new vscode.TreeItem(
                "Loading",
                vscode.TreeItemCollapsibleState.None,
            );
            sandbox
                .stub(objectExplorerService as any, "setLoadingUiForNode")
                .callsFake(async () => [loadingNode]);

            mockClient.sendRequest.withArgs(ExpandRequest.type, sinon.match.any).resolves(true);

            const firstChildrenPromise = (objectExplorerService as any).getNodeChildren(
                connectionNode,
            );
            await new Promise((resolve) => setTimeout(resolve, 0));

            const inFlightPromise = (objectExplorerService as any)._inFlightChildrenFetches.get(
                connectionNode,
            );
            expect(inFlightPromise, "First fetch should be tracked as in flight").to.exist;

            const pendingExpandKey = `${connectionNode.sessionId}${connectionNode.nodePath}`;
            const pendingExpand = (objectExplorerService as any)._pendingExpands.get(
                pendingExpandKey,
            );
            expect(pendingExpand, "Pending expand should exist").to.exist;

            const secondChildrenPromise = (objectExplorerService as any).getNodeChildren(
                connectionNode,
            );

            pendingExpand.resolve({
                sessionId: connectionNode.sessionId,
                nodes: [
                    {
                        nodePath: `${connectionNode.nodePath}/child1`,
                        nodeType: "table",
                        nodeSubType: "",
                        label: "child1",
                    },
                ],
                errorMessage: "",
            });

            await inFlightPromise;

            const [firstChildren, secondChildren] = await Promise.all([
                firstChildrenPromise,
                secondChildrenPromise,
            ]);

            expect(
                mockClient.sendRequest,
                "Only one expand request should be sent while the first fetch is in flight",
            ).to.have.been.calledOnceWithExactly(ExpandRequest.type, sinon.match.any);
            expect(firstChildren, "First call should return the loading node").to.deep.equal([
                loadingNode,
            ]);
            expect(secondChildren, "Second call should also return the loading node").to.deep.equal(
                [loadingNode],
            );
            expect(
                (objectExplorerService as any)._inFlightChildrenFetches.has(connectionNode),
                "In-flight fetch should be cleared after the expand completes",
            ).to.be.false;
        });

        test("getNodeChildren should send RefreshRequest when node is marked for refresh", async () => {
            const connectionProfile = createMockConnectionProfile({ id: "conn1" });
            setUpOETreeRoot(objectExplorerService, [connectionProfile]);

            const connectionNode = (objectExplorerService as any)._connectionNodes.get(
                connectionProfile.id,
            ) as ConnectionNode;
            connectionNode.sessionId = "session123";
            connectionNode.filters = [
                { name: "Name", operator: 8, value: "cdwi" },
            ] as import("vscode-mssql").NodeFilter[];
            connectionNode.shouldRefresh = true;

            mockClient.sendRequest.withArgs(RefreshRequest.type, sinon.match.any).resolves(true);

            await (objectExplorerService as any).getNodeChildren(connectionNode);
            await new Promise((resolve) => setTimeout(resolve, 0));

            expect(mockClient.sendRequest, "Refresh request should be sent").to.have.been
                .calledOnce;
            expect(
                mockClient.sendRequest.args[0][0],
                "Request type should be RefreshRequest",
            ).to.equal(RefreshRequest.type);
            expect(
                mockClient.sendRequest.args[0][1],
                "Refresh payload should include filters",
            ).to.deep.equal({
                sessionId: connectionNode.sessionId,
                nodePath: connectionNode.nodePath,
                filters: connectionNode.filters,
            });

            const pendingExpandKey = `${connectionNode.sessionId}${connectionNode.nodePath}`;
            const pendingExpand = (objectExplorerService as any)._pendingExpands.get(
                pendingExpandKey,
            ) as Deferred<any>;
            const inFlightPromise = (objectExplorerService as any)._inFlightChildrenFetches.get(
                connectionNode,
            );

            pendingExpand.resolve({
                sessionId: connectionNode.sessionId,
                nodes: [],
                errorMessage: "",
            });
            await inFlightPromise;

            expect(connectionNode.shouldRefresh, "Refresh flag should be cleared after refresh").to
                .be.false;
        });

        test("getNodeChildren should queue a filtered refresh when refresh is requested during an in-flight load", async () => {
            const connectionProfile = createMockConnectionProfile({ id: "conn1" });
            setUpOETreeRoot(objectExplorerService, [connectionProfile]);

            const connectionNode = (objectExplorerService as any)._connectionNodes.get(
                connectionProfile.id,
            ) as ConnectionNode;
            connectionNode.sessionId = "session123";

            mockClient.sendRequest.withArgs(ExpandRequest.type, sinon.match.any).resolves(true);
            mockClient.sendRequest.withArgs(RefreshRequest.type, sinon.match.any).resolves(true);

            await (objectExplorerService as any).getNodeChildren(connectionNode);
            await new Promise((resolve) => setTimeout(resolve, 0));

            const pendingExpandKey = `${connectionNode.sessionId}${connectionNode.nodePath}`;
            const firstPending = (objectExplorerService as any)._pendingExpands.get(
                pendingExpandKey,
            ) as Deferred<any>;
            const firstInFlight = (objectExplorerService as any)._inFlightChildrenFetches.get(
                connectionNode,
            );

            connectionNode.filters = [
                { name: "Name", operator: 8, value: "cdwi" },
            ] as import("vscode-mssql").NodeFilter[];
            connectionNode.shouldRefresh = true;
            await (objectExplorerService as any).getNodeChildren(connectionNode);

            expect(
                mockClient.sendRequest,
                "Refresh should wait for the current load to finish",
            ).to.have.been.calledOnceWithExactly(ExpandRequest.type, sinon.match.any);

            firstPending.resolve({
                sessionId: connectionNode.sessionId,
                nodes: [
                    {
                        nodePath: `${connectionNode.nodePath}/oldChild`,
                        nodeType: "table",
                        nodeSubType: "",
                        label: "oldChild",
                    },
                ],
                errorMessage: "",
            });
            await firstInFlight;
            await new Promise((resolve) => setTimeout(resolve, 10));

            expect(
                mockClient.sendRequest.callCount,
                "Queued refresh should send a second request",
            ).to.equal(2);
            expect(
                mockClient.sendRequest.args[1][0],
                "Queued request should be RefreshRequest",
            ).to.equal(RefreshRequest.type);
            expect(
                mockClient.sendRequest.args[1][1],
                "Queued refresh should use latest filters",
            ).to.deep.equal({
                sessionId: connectionNode.sessionId,
                nodePath: connectionNode.nodePath,
                filters: connectionNode.filters,
            });

            const secondPending = (objectExplorerService as any)._pendingExpands.get(
                pendingExpandKey,
            ) as Deferred<any>;
            const secondInFlight = (objectExplorerService as any)._inFlightChildrenFetches.get(
                connectionNode,
            );

            secondPending.resolve({
                sessionId: connectionNode.sessionId,
                nodes: [],
                errorMessage: "",
            });
            await secondInFlight;

            expect(
                (objectExplorerService as any)._refreshQueuedAfterInFlight.has(connectionNode),
                "Queued refresh marker should be cleared",
            ).to.be.false;
        });

        test("a filtered refresh settles even when the expand outlasts the tree refresh debounce", async () => {
            // Loading updates make VS Code request the node's children again. Simulate a slow
            // filtered refresh and verify those callbacks do not keep queuing more refreshes.
            const TREE_REFRESH_DELAY_MS = 5;
            const EXPAND_LATENCY_MS = 40;
            const MAX_SIMULATED_TREE_FETCHES = 100;
            const clock = sandbox.useFakeTimers();
            sandbox.stub(ObjectExplorerUtils, "iconPath").callsFake(() => undefined);

            const connectionProfile = createMockConnectionProfile({ id: "conn1" });
            let simulatedTreeFetches = 0;

            // Stands in for ObjectExplorerProvider.refresh(), which fires onDidChangeTreeData and
            // makes VS Code re-fetch the node's children after a short debounce.
            const loopingService = new ObjectExplorerService(mockConnectionManager, (node) => {
                if (simulatedTreeFetches >= MAX_SIMULATED_TREE_FETCHES) {
                    return;
                }
                simulatedTreeFetches++;
                setTimeout(() => void loopingService.getChildren(node), TREE_REFRESH_DELAY_MS);
            });
            loopingService.initialized.resolve();
            setUpOETreeRoot(loopingService, [connectionProfile]);

            const connectionNode = (loopingService as any)._connectionNodes.get(
                connectionProfile.id,
            ) as ConnectionNode;
            connectionNode.sessionId = "session123";

            const respondAfterLatency = () => {
                setTimeout(
                    () =>
                        loopingService.handleExpandNodeNotification({
                            sessionId: connectionNode.sessionId,
                            nodePath: connectionNode.nodePath,
                            nodes: [],
                            errorMessage: "",
                        } as ExpandResponse),
                    EXPAND_LATENCY_MS,
                );
                return Promise.resolve(true);
            };
            mockClient.sendRequest
                .withArgs(RefreshRequest.type, sinon.match.any)
                .callsFake(respondAfterLatency);
            mockClient.sendRequest
                .withArgs(ExpandRequest.type, sinon.match.any)
                .callsFake(respondAfterLatency);

            // Applying a filter sets the filters, then refreshes the node.
            connectionNode.filters = [
                { name: "Name", operator: 9, value: "cdwi" },
            ] as import("vscode-mssql").NodeFilter[];
            connectionNode.shouldRefresh = true;
            void loopingService.getChildren(connectionNode);

            await clock.tickAsync(400);

            expect(
                mockClient.sendRequest,
                "One filter apply should send exactly one refresh, not a self-sustaining loop",
            ).to.have.been.calledOnceWithExactly(RefreshRequest.type, sinon.match.any);
            expect(
                connectionNode.shouldRefresh,
                "Refresh flag should be cleared once the refresh has been dispatched",
            ).to.be.false;
            expect(
                (loopingService as any)._refreshQueuedAfterInFlight.has(connectionNode),
                "No refresh should remain queued after the load settles",
            ).to.be.false;
        });

        test("expandNode should handle error response from SQL Tools Service", async () => {
            // Mock node and session ID
            const mockNode = new TreeNodeInfo(
                "testNode",
                {
                    type: "server",
                    filterable: false,
                    hasFilters: false,
                    subType: "",
                },
                vscode.TreeItemCollapsibleState.Collapsed,
                undefined,
                undefined,
                undefined,
                undefined,
                undefined,
                undefined,
                undefined,
                undefined,
                undefined,
                undefined,
            );
            const mockSessionId = "session123";

            // Mock the error response
            const mockErrorMessage = "Test error from SQL Tools Service";
            const mockExpandResponse = {
                sessionId: mockSessionId,
                nodes: [],
                errorMessage: mockErrorMessage,
            };

            // Setup client to return true for the expand request
            mockClient.sendRequest.withArgs(ExpandRequest.type, sinon.match.any).resolves(true);

            // Call the method to test
            const expandPromise = objectExplorerService.expandNode(mockNode, mockSessionId);

            // Wait a bit and then resolve the pending expand with our error response
            await new Promise((resolve) => setTimeout(resolve, 10));

            // Get and resolve the deferred object from _pendingExpands
            const pendingExpandKey = `${mockSessionId}${mockNode.nodePath}`;
            const pendingExpand = (objectExplorerService as any)._pendingExpands.get(
                pendingExpandKey,
            );
            expect(pendingExpand, "Pending expand should exist").to.exist;
            pendingExpand.resolve(mockExpandResponse);

            // Wait for the expandNode promise to resolve
            const result = await expandPromise;

            // Verify the result (should be an error node)
            expect(result, "Expand node should return error node").to.be.not.undefined;
            expect(result!.length, "Expand node should return 1 error node").to.equal(1);

            // Verify error message was shown to user
            expect(
                messageBoxes.showErrorMessage.calledOnce,
                "Error message should be shown to user",
            ).to.be.true;
            expect(
                messageBoxes.showErrorMessage.args[0][0],
                "Error message should be mock error message",
            ).to.equal(mockErrorMessage);

            // Verify an error node was created and set as the only child
            const mappedChildren = (objectExplorerService as any)._treeNodeToChildrenMap.get(
                mockNode,
            );
            expect(mappedChildren, "Mapped children should exist").to.exist;
            expect(mappedChildren.length, "Mapped children length should be 1").to.equal(1);
            expect(
                mappedChildren[0],
                "First mapped child should be an ExpandErrorNode",
            ).to.be.instanceOf(ExpandErrorNode);
            expect(
                (mappedChildren[0] as ExpandErrorNode).tooltip,
                "First mapped child tooltip should be mock error message",
            ).to.equal(mockErrorMessage);

            // Verify telemetry was ended with failure.
            expect(
                endFailedStub,
                "Telemetry should include the mock error message",
            ).to.have.been.calledWithMatch(sinon.match({ message: mockErrorMessage }));

            // Verify the result contains the error node
            expect(result![0], "Result child should be an ExpandErrorNode").to.be.instanceOf(
                ExpandErrorNode,
            );
            expect(
                (result![0] as ExpandErrorNode).tooltip,
                "Result child tooltip should be mock error message",
            ).to.equal(mockErrorMessage);
        });

        test("expandNode should handle null response from SQL Tools Service", async () => {
            // Mock node and session ID
            const mockNode = new TreeNodeInfo(
                "testNode",
                {
                    type: "server",
                    filterable: false,
                    hasFilters: false,
                    subType: "",
                },
                vscode.TreeItemCollapsibleState.Collapsed,
                undefined,
                undefined,
                undefined,
                undefined,
                undefined,
                undefined,
                undefined,
                undefined,
                undefined,
                undefined,
            );
            const mockSessionId = "session123";

            // Setup client to return true for the expand request
            mockClient.sendRequest.withArgs(ExpandRequest.type, sinon.match.any).resolves(true);

            // Call the method to test
            const expandPromise = objectExplorerService.expandNode(mockNode, mockSessionId);

            // Wait a bit and then resolve the pending expand with null
            await new Promise((resolve) => setTimeout(resolve, 10));

            // Get and resolve the deferred object from _pendingExpands
            const pendingExpandKey = `${mockSessionId}${mockNode.nodePath}`;
            const pendingExpand = (objectExplorerService as any)._pendingExpands.get(
                pendingExpandKey,
            );
            expect(pendingExpand, "Pending expand should exist").to.exist;
            pendingExpand.resolve(undefined);

            // Wait for the expandNode promise to resolve
            const result = await expandPromise;

            // Verify the result (should be undefined)
            expect(result, "Result should be undefined").to.be.undefined;
        });

        test("expandNode should handle false response from SQL Tools client", async () => {
            // Mock node and session ID
            const mockNode = new TreeNodeInfo(
                "testNode",
                {
                    type: "server",
                    filterable: false,
                    hasFilters: false,
                    subType: "",
                },
                vscode.TreeItemCollapsibleState.Collapsed,
                undefined,
                undefined,
                undefined,
                undefined,
                undefined,
                undefined,
                undefined,
                undefined,
                undefined,
                undefined,
            );
            const mockSessionId = "session123";

            // Setup client to return false for the expand request (indicates failure)
            mockClient.sendRequest.withArgs(ExpandRequest.type, sinon.match.any).resolves(false);

            // Call the method to test
            const result = await objectExplorerService.expandNode(mockNode, mockSessionId);

            // Verify the result (should be undefined)
            expect(result, "Result should be undefined").to.be.undefined;

            // Verify error message was shown to user
            expect(
                messageBoxes.showErrorMessage.calledOnce,
                "Error message should be shown to user",
            ).to.be.true;
            expect(
                messageBoxes.showErrorMessage.args[0][0],
                "Error message should be mock error message",
            ).to.equal(LocalizedConstants.msgUnableToExpand);
        });

        test("expandNode should handle exception from SQL Tools client", async () => {
            // Mock node and session ID
            const mockNode = new TreeNodeInfo(
                "testNode",
                {
                    type: "server",
                    filterable: false,
                    hasFilters: false,
                    subType: "",
                },
                vscode.TreeItemCollapsibleState.Collapsed,
                undefined,
                undefined,
                undefined,
                undefined,
                undefined,
                undefined,
                undefined,
                undefined,
                undefined,
                undefined,
            );
            const mockSessionId = "session123";

            // Setup client to throw an error
            const testError = new Error("Test client error");
            mockClient.sendRequest.withArgs(ExpandRequest.type, sinon.match.any).rejects(testError);
            0;

            try {
                // Call the method to test
                await objectExplorerService.expandNode(mockNode, mockSessionId);
            } catch (e) {
                expect(e, "Error should be test error").to.equal(testError);
            }
        });
    });

    suite("handleSessionCreationFailure", () => {
        let sandbox: sinon.SinonSandbox;
        let mockLogger: sinon.SinonStubbedInstance<ILogger>;
        let mockConnectionManager: sinon.SinonStubbedInstance<ConnectionManager>;
        let mockConnectionUI: sinon.SinonStubbedInstance<ConnectionUI>;
        let mockFirewallService: sinon.SinonStubbedInstance<FirewallService>;
        let mockClient: sinon.SinonStubbedInstance<SqlToolsServiceClient>;
        let objectExplorerService: ObjectExplorerService;
        let mockActivityObject: ActivityObject;
        let mockAccountStore: sinon.SinonStubbedInstance<AccountStore>;

        setup(() => {
            sandbox = sinon.createSandbox();
            mockLogger = createStubLogger(sandbox);
            mockConnectionManager = sandbox.createStubInstance(ConnectionManager);
            mockConnectionManager.handleConnectionErrors.resolves({
                isHandled: false,
                updatedCredentials: undefined,
            });
            stubMessageBoxes(sandbox);
            mockConnectionUI = sandbox.createStubInstance(ConnectionUI);
            mockFirewallService = sandbox.createStubInstance(FirewallService);
            mockClient = sandbox.createStubInstance(SqlToolsServiceClient);
            mockAccountStore = sandbox.createStubInstance(AccountStore);

            const mockConnectionStore = sandbox.createStubInstance(ConnectionStore);
            mockConnectionStore.readAllConnectionGroups.resolves([createMockRootConnectionGroup()]);
            mockConnectionStore.readAllConnections.resolves([]);
            sandbox.stub(mockConnectionManager, "connectionStore").get(() => mockConnectionStore);

            mockConnectionManager.client = mockClient;
            (mockConnectionManager as any)._connectionUI = mockConnectionUI;
            (mockConnectionManager as any)._firewallService = mockFirewallService;
            (mockConnectionManager as any)._accountStore = mockAccountStore;
            mockActivityObject = {
                correlationId: "test-correlation-id",
                end: sandbox.stub(),
                update: sandbox.stub(),
                endFailed: sandbox.stub(),
                startTime: performance.now(),
            };
            mockLogger = stubLogger(sandbox);

            objectExplorerService = new ObjectExplorerService(mockConnectionManager, () => {});
            objectExplorerService.initialized.resolve();
            (objectExplorerService as any).logger = mockLogger;
            (objectExplorerService as any).connectionUI = mockConnectionUI;
            (objectExplorerService as any).firewallService = mockFirewallService;
        });
        teardown(() => {
            sandbox.restore();
        });

        test("handleSessionCreationFailure should handle basic error without error number", async () => {
            // Create a failure response with just an error message
            const failureResponse = createMockFailureResponse({
                errorMessage: "Connection failed",
            });

            const connectionProfile = createMockConnectionProfile();

            // Call the method
            const result = await (objectExplorerService as any).handleSessionCreationFailure(
                failureResponse,
                connectionProfile,
                mockActivityObject,
            );

            // Verify the result is false (no retry)
            expect(result, "Result should be false").to.be.false;

            // Verify telemetry captured the failure state
            const updateStub = mockActivityObject.update as sinon.SinonStub;
            expect(updateStub.calledOnce, "Telemetry should be updated once").to.be.true;
            expect(
                updateStub.args[0][0].additionalProps.connectionType,
                "Connection type should be captured",
            ).to.equal(connectionProfile.authenticationType);
            expect(
                updateStub.args[0][0].additionalProps.isFixed,
                "Is fixed should be false",
            ).to.equal("false");
            expect(
                updateStub.args[0][0].additionalProps.errorHandled,
                "Error handled should be undefined",
            ).to.be.undefined;
        });

        test("handleSessionCreationFailure should update telemetry when error number is present", async () => {
            // Create a failure response with error number and message
            const failureResponse = createMockFailureResponse({
                errorNumber: 12345,
                errorMessage: "Connection failed",
            });

            const connectionProfile = createMockConnectionProfile({
                authenticationType: "SqlLogin",
            });

            // Call the method
            const result = await (objectExplorerService as any).handleSessionCreationFailure(
                failureResponse,
                connectionProfile,
                mockActivityObject,
            );

            // Verify the result is false (no retry)
            expect(result, "Result should be false").to.be.false;

            const updateStub = mockActivityObject.update as sinon.SinonStub;

            // Verify telemetry was updated with error number
            expect(updateStub.calledTwice, "Telemetry should be updated twice").to.be.true;
            expect(
                updateStub.args[0][0].additionalProps.connectionType,
                "Connection type should match",
            ).to.equal("SqlLogin");
            expect(
                updateStub.args[0][0].additionalMeasurements.errorNumber,
                "Error number should match",
            ).to.equal(12345);
        });

        test("handleSessionCreationFailure delegates to ConnectionManager.handleConnectionErrors", async () => {
            mockConnectionManager.handleConnectionErrors.reset();
            const failureResponse = createMockFailureResponse({
                errorNumber: 98765,
                errorMessage: "Delegation error",
            });

            const connectionProfile = createMockConnectionProfile();

            mockConnectionManager.handleConnectionErrors.resolves({
                isHandled: false,
                updatedCredentials: connectionProfile,
                errorHandled: SqlConnectionErrorType.Generic,
            });

            await (objectExplorerService as any).handleSessionCreationFailure(
                failureResponse,
                connectionProfile,
                mockActivityObject,
            );

            expect(
                mockConnectionManager.handleConnectionErrors.calledOnceWithExactly(
                    failureResponse,
                    connectionProfile,
                ),
                "handleConnectionErrors should be invoked with failure details",
            ).to.be.true;
        });

        test("handleSessionCreationFailure returns true and updates connection when error is handled", async () => {
            mockConnectionManager.handleConnectionErrors.reset();
            const failureResponse = createMockFailureResponse({
                errorNumber: Constants.errorSSLCertificateValidationFailed,
                errorMessage: "SSL certificate validation failed",
            });

            const connectionProfile = createMockConnectionProfile();
            const updatedProfile = createMockConnectionProfile();
            updatedProfile.trustServerCertificate = true;
            const updateStub = mockActivityObject.update as sinon.SinonStub;

            mockConnectionManager.handleConnectionErrors.resolves({
                isHandled: true,
                updatedCredentials: updatedProfile,
                errorHandled: SqlConnectionErrorType.TrustServerCertificateNotEnabled,
            });

            const connectionNode = {
                updateConnectionProfile: sandbox.stub(),
            };

            sandbox
                .stub(objectExplorerService as any, "getConnectionNodeFromProfile")
                .returns(connectionNode);

            const result = await (objectExplorerService as any).handleSessionCreationFailure(
                failureResponse,
                connectionProfile,
                mockActivityObject,
            );

            expect(result, "Result should be true").to.be.true;
            expect(
                connectionNode.updateConnectionProfile.calledOnceWithExactly(updatedProfile),
                "Connection node should be updated with refreshed credentials",
            ).to.be.true;
            expect(updateStub.calledTwice, "Telemetry should be updated twice").to.be.true;
            expect(
                updateStub.args[1][0].additionalProps.errorHandled,
                "Telemetry should record handled error type",
            ).to.equal("trustServerCertificate");
            expect(
                updateStub.args[1][0].additionalProps.isFixed,
                "Telemetry should record issue as fixed",
            ).to.equal("true");
        });

        test("handleSessionCreationFailure returns false when error is not handled", async () => {
            mockConnectionManager.handleConnectionErrors.reset();
            const failureResponse = createMockFailureResponse({
                errorNumber: Constants.errorFirewallRule,
                errorMessage: "Firewall rule error",
            });

            const connectionProfile = createMockConnectionProfile();
            const updateStub = mockActivityObject.update as sinon.SinonStub;

            mockConnectionManager.handleConnectionErrors.resolves({
                isHandled: false,
                updatedCredentials: connectionProfile,
                errorHandled: SqlConnectionErrorType.FirewallRuleError,
            });

            const getNodeStub = sandbox
                .stub(objectExplorerService as any, "getConnectionNodeFromProfile")
                .returns({
                    updateConnectionProfile: sandbox.stub(),
                });

            const result = await (objectExplorerService as any).handleSessionCreationFailure(
                failureResponse,
                connectionProfile,
                mockActivityObject,
            );

            expect(result, "Result should be false").to.be.false;
            expect(
                getNodeStub.called,
                "Connection node lookup should not be performed for unhandled errors",
            ).to.be.false;
            expect(updateStub.calledTwice, "Telemetry should be updated twice").to.be.true;
            expect(
                updateStub.args[1][0].additionalProps.isFixed,
                "Telemetry should indicate the issue is unresolved",
            ).to.equal("true");
        });
    });

    suite("handleSessionCreationSuccess", () => {
        let sandbox: sinon.SinonSandbox;
        let mockLogger: sinon.SinonStubbedInstance<ILogger>;
        let mockConnectionManager: sinon.SinonStubbedInstance<ConnectionManager>;
        let mockConnectionUI: sinon.SinonStubbedInstance<ConnectionUI>;
        let mockClient: sinon.SinonStubbedInstance<SqlToolsServiceClient>;
        let objectExplorerService: ObjectExplorerService;
        let mockConnectionStore: sinon.SinonStubbedInstance<ConnectionStore>;

        setup(() => {
            sandbox = sinon.createSandbox();
            mockLogger = stubLogger(sandbox);
            mockConnectionManager = sandbox.createStubInstance(ConnectionManager);
            mockConnectionUI = sandbox.createStubInstance(ConnectionUI);
            mockClient = sandbox.createStubInstance(SqlToolsServiceClient);
            mockConnectionStore = sandbox.createStubInstance(ConnectionStore);
            mockConnectionStore.readAllConnections.resolves([]);
            mockConnectionStore.readAllConnectionGroups.resolves([createMockRootConnectionGroup()]);

            sandbox.stub(mockConnectionManager, "connectionStore").get(() => mockConnectionStore);
            mockConnectionManager.client = mockClient;
            (mockConnectionManager as any)._connectionUI = mockConnectionUI;

            objectExplorerService = new ObjectExplorerService(mockConnectionManager, () => {});
            objectExplorerService.initialized.resolve();
            (objectExplorerService as any).logger = mockLogger;
        });

        teardown(() => {
            sandbox.restore();
        });

        test("handleSessionCreationSuccess should return undefined when success is false", async () => {
            setUpOETreeRoot(objectExplorerService, []);

            // Create a failed success response
            const failedResponse = createMockSuccessResponse(false);
            const connectionProfile = createMockConnectionProfile();

            // Call the method
            const result = await (objectExplorerService as any).handleSessionCreationSuccess(
                failedResponse,
                connectionProfile,
            );

            // Verify the result is undefined
            expect(result, "Result should be undefined").to.be.undefined;

            // Verify the root tree node array is still empty
            expect(
                (objectExplorerService as any)._rootTreeNodeArray,
                "Root tree node array should be empty",
            ).to.be.an("array").that.is.empty;
        });

        test("handleSessionCreationSuccess should create a new connection node when none exists", async () => {
            mockConnectionManager.connect = sandbox.stub();
            sandbox.spy(objectExplorerService as any, "addConnectionNode");
            setUpOETreeRoot(objectExplorerService, []);
            // Create a successful response
            const successResponse = createMockSuccessResponse();
            const connectionProfile = createMockConnectionProfile();

            // Stub getConnectionNodeFromProfile to return undefined (no existing node)
            sandbox
                .stub(objectExplorerService as any, "getConnectionNodeFromProfile")
                .onFirstCall()
                .returns(undefined)
                .onSecondCall()
                .callsFake((profile) => {
                    // Return the newly created node on second call
                    return (objectExplorerService as any)._rootTreeNodeArray.find(
                        (n: ConnectionNode) => n.connectionProfile.id === profile.id,
                    );
                });

            // Call the method
            const result = await (objectExplorerService as any).handleSessionCreationSuccess(
                successResponse,
                connectionProfile,
            );

            // Verify the result
            expect(result, "Result should exist").to.exist;
            expect(result.sessionId, "Session ID should be test-session-id").to.equal(
                "test-session-id",
            );
            expect(result.connectionNode, "Connection node should exist").to.exist;

            // Verify a new connection node was created and added to the root tree node array
            expect(
                (objectExplorerService as any)._rootTreeNodeArray.length,
                "Root tree node array should have length 1",
            ).to.equal(1);
            const newNode: ConnectionNode = (objectExplorerService as any)._rootTreeNodeArray[0];
            expect(newNode, "New node should be an instance of ConnectionNode").to.be.instanceOf(
                ConnectionNode,
            );
            expect(newNode.connectionProfile, "Connection profile should match").to.deep.equal(
                connectionProfile,
            );

            // Verify updateToConnectedState was called on the new node
            expect(newNode.nodeStatus, "New node status should be Connected").to.be.equal(
                "Connected",
            );

            // Verify connect was called
            expect(mockConnectionManager.connect.calledOnce, "Connect should be called once").to.be
                .true;
            expect(
                mockConnectionManager.connect.args[0][0],
                "Session ID should be test-session-id",
            ).to.equal(`test-session-id`);
            expect(
                mockConnectionManager.connect.args[0][1],
                "Connection profile should match",
            ).to.deep.equal(connectionProfile);

            // Verify addConnectionNode was called
            expect(
                (objectExplorerService as any).addConnectionNode.calledOnce,
                "Add connection node at right position should be called once",
            ).to.be.true;
            expect(
                (objectExplorerService as any).addConnectionNode.args[0][0],
                "New node should be added to the root tree node array",
            ).to.equal(newNode);
        });

        test("handleSessionCreationSuccess should update existing connection node", async () => {
            sandbox.spy(objectExplorerService as any, "addConnectionNode");

            // Create a successful response
            const successResponse = createMockSuccessResponse();
            const connectionProfile = createMockConnectionProfile();

            // Create an existing node
            setUpOETreeRoot(objectExplorerService, [connectionProfile]);
            const existingNode = (objectExplorerService as any)._rootTreeNodeArray[0];

            // Spy on the node's methods
            const updateProfileSpy = sandbox.stub();
            existingNode.updateConnectionProfile = updateProfileSpy;
            const updateStateSpy = sandbox.stub();
            existingNode.updateToConnectedState = updateStateSpy;

            // Stub getConnectionNodeFromProfile to return the existing node
            sandbox
                .stub(objectExplorerService as any, "getConnectionNodeFromProfile")
                .returns(existingNode);

            // Call the method
            const result = await (objectExplorerService as any).handleSessionCreationSuccess(
                successResponse,
                connectionProfile,
            );

            // Verify the result
            expect(result, "Result should exist").to.exist;
            expect(result.sessionId, "Session ID should be test-session-id").to.equal(
                "test-session-id",
            );
            expect(result.connectionNode, "Connection node should exist").to.equal(existingNode);

            // Verify no new node was created - array still has only one node
            expect(
                (objectExplorerService as any)._rootTreeNodeArray.length,
                "Root tree node array should have length 1",
            ).to.equal(1);

            // Verify updateConnectionProfile was called on the existing node
            expect(updateProfileSpy.calledOnce, "Update connection profile should be called once")
                .to.be.true;
            expect(updateProfileSpy.args[0][0], "Connection profile should match").to.equal(
                connectionProfile,
            );

            // Verify updateToConnectedState was called
            expect(updateStateSpy.calledOnce, "Update to connected state should be called once").to
                .be.true;
            expect(updateStateSpy.args[0][0].nodeInfo, "Node info should match").to.equal(
                successResponse.rootNode,
            );
            expect(updateStateSpy.args[0][0].sessionId, "Session ID should match").to.equal(
                successResponse.sessionId,
            );
            expect(
                updateStateSpy.args[0][0].connectionProfile,
                "Connection profile should match",
            ).to.equal(connectionProfile);

            // Verify addConnectionNode was NOT called (not a new connection)
            expect(
                (objectExplorerService as any).addConnectionNode.called,
                "Add connection node should NOT be called",
            ).to.be.false;
        });
    });

    suite("getNodeIdentifier", () => {
        let sandbox: sinon.SinonSandbox;
        let objectExplorerService: ObjectExplorerService;

        setup(() => {
            sandbox = sinon.createSandbox();
            const mockConnectionManager = sandbox.createStubInstance(ConnectionManager);
            const mockClient = sandbox.createStubInstance(SqlToolsServiceClient);
            stubLogger(sandbox);
            mockConnectionManager.client = mockClient;

            const mockConnectionStore = sandbox.createStubInstance(ConnectionStore);
            mockConnectionStore.readAllConnectionGroups.resolves([createMockRootConnectionGroup()]);
            mockConnectionStore.readAllConnections.resolves([]);

            sandbox.stub(mockConnectionManager, "connectionStore").get(() => mockConnectionStore);

            objectExplorerService = new ObjectExplorerService(mockConnectionManager, () => {});
            objectExplorerService.initialized.resolve();
        });

        teardown(() => {
            sandbox.restore();
        });

        test("getNodeIdentifier should return the correct identifier for a given node with session", () => {
            // Create a mock node
            const mockNode = new ConnectionNode({
                id: "conn1",
                server: "server1",
                database: "db1",
                authenticationType: "Integrated",
                user: "",
                password: "",
                savePassword: false,
                groupId: "",
                profileName: "profile1",
            } as IConnectionProfile);

            // Call the method
            const result = (objectExplorerService as any).getNodeIdentifier(mockNode);

            // Verify the result
            expect(result, "Node identifier should match").to.equal("server1_db1_profile1");
        });

        test("getNodeIdentifier should return the correct identifier for a node with a session", () => {
            // Create a mock node without a connection profile
            const mockNode = {
                id: "node1",
                connectionProfile: undefined,
                sessionId: "session1",
            } as TreeNodeInfo;

            // Call the method
            const result = (objectExplorerService as any).getNodeIdentifier(mockNode);

            // Verify the result
            expect(result, "Node identifier should match").to.equal("session1");
        });
    });

    suite("ObjectExplorerService - createSession Tests", () => {
        let sandbox: sinon.SinonSandbox;
        let objectExplorerService: ObjectExplorerService;
        let endStub: sinon.SinonStub;
        let endFailedStub: sinon.SinonStub;
        let startActivityStub: sinon.SinonStub;
        let mockActivity: ActivityObject;
        let mockClient: sinon.SinonStubbedInstance<SqlToolsServiceClient>;
        let mockConnectionStore: sinon.SinonStubbedInstance<ConnectionStore>;

        setup(() => {
            sandbox = sinon.createSandbox();
            mockClient = sandbox.createStubInstance(SqlToolsServiceClient);

            mockConnectionStore = sandbox.createStubInstance(ConnectionStore);
            mockConnectionStore.readAllConnections.resolves([]);
            mockConnectionStore.readAllConnectionGroups.resolves([createMockRootConnectionGroup()]);

            const mockConnectionManager = sandbox.createStubInstance(ConnectionManager);
            mockConnectionManager.client = mockClient;
            sandbox.stub(mockConnectionManager, "connectionStore").get(() => mockConnectionStore);

            endStub = sandbox.stub();
            endFailedStub = sandbox.stub();
            mockActivity = {
                end: endStub,
                endFailed: endFailedStub,
                correlationId: "",
                startTime: 0,
                update: sandbox.stub(),
            };
            startActivityStub = sandbox.stub(telemetry, "startActivity").returns(mockActivity);
            objectExplorerService = new ObjectExplorerService(mockConnectionManager, () => {});
            objectExplorerService.initialized.resolve();
        });

        teardown(() => {
            sandbox.restore();
        });

        test("createSession should return undefined if prepareConnectionProfile returns undefined", async () => {
            // Setup prepareConnectionProfile to return undefined (user cancelled)
            (objectExplorerService as any).prepareConnectionProfile = sandbox.stub();
            (objectExplorerService as any).prepareConnectionProfile.resolves(undefined);

            const connectionInfo: IConnectionInfo = {
                server: "TestServer",
                database: "TestDB",
                authenticationType: "SqlLogin",
                user: "testUser",
                password: uuid(),
            } as IConnectionInfo;

            // Preemptively set maps to insulate from getRootNodes() byproducts
            objectExplorerService["_connectionGroupNodes"] = new Map();
            objectExplorerService["_connectionNodes"] = new Map();

            // Call the method
            const result = await objectExplorerService.createSession(connectionInfo);

            // Verify the result is undefined
            expect(result, "Result should be undefined").to.be.undefined;

            // Verify prepareConnectionProfile was called with the connection info
            expect(
                (objectExplorerService as any).prepareConnectionProfile.calledOnce,
                "Prepare connection profile should be called once",
            ).to.be.true;
            expect(
                (objectExplorerService as any).prepareConnectionProfile.args[0][0],
                "Prepare connection profile should be called with connection info",
            ).to.equal(connectionInfo);

            // Verify telemetry was started; initialization may emit additional telemetry.
            expect(
                startActivityStub,
                "Telemetry should include CreateSession for SqlLogin",
            ).to.have.been.calledWithMatch(
                TelemetryViews.ObjectExplorer,
                TelemetryActions.CreateSession,
                { additionalProps: sinon.match({ connectionType: "SqlLogin" }) },
            );
        });

        test("createSession should call client to get session ID and create session", async () => {
            // Setup prepareConnectionProfile to return a profile
            (objectExplorerService as any).prepareConnectionProfile = sandbox.stub();
            const connectionProfile = createMockConnectionProfile();
            (objectExplorerService as any).prepareConnectionProfile.resolves(connectionProfile);

            // Setup client to return session ID and create session
            const sessionIdResponse: GetSessionIdResponse = { sessionId: "test-session-id" };
            mockClient.sendRequest
                .withArgs(GetSessionIdRequest.type, sinon.match.any)
                .resolves(sessionIdResponse);

            const createSessionResponse: CreateSessionResponse = {
                sessionId: "test-session-id",
            };
            mockClient.sendRequest
                .withArgs(CreateSessionRequest.type, sinon.match.any)
                .resolves(createSessionResponse);

            (objectExplorerService as any).handleSessionCreationSuccess = sandbox.stub();
            const sessionCreationSuccessResponse = {
                sessionId: "test-session-id",
                connectionNode: { label: "TestServer" } as any,
            };
            (objectExplorerService as any).handleSessionCreationSuccess.resolves(
                sessionCreationSuccessResponse,
            );

            const createConnectionStub = sandbox.stub(
                ConnectionCredentials,
                "createConnectionDetails",
            );

            // Preemptively set maps to insulate from getRootNodes() byproducts
            objectExplorerService["_connectionGroupNodes"] = new Map();
            objectExplorerService["_connectionNodes"] = new Map();

            // Call the method
            const resultPromise = objectExplorerService.createSession();
            await new Promise((resolve) => setTimeout(resolve, 10));
            const promise = (objectExplorerService as any)._pendingSessionCreations.get(
                "test-session-id",
            );
            const sessionCreatedParameters: SessionCreatedParameters = {
                sessionId: "test-session-id",
                success: true,
                errorMessage: "",
                errorNumber: undefined,
                rootNode: { label: "TestServer" } as any,
            };
            if (promise) {
                promise.resolve(sessionCreatedParameters);
            }

            const result = await resultPromise;

            // Verify the result
            expect(result, "Result should match session creation success response").to.equal(
                sessionCreationSuccessResponse,
            );

            // Verify telemetry was started and ended with success; initialization may emit additional telemetry.
            expect(
                startActivityStub,
                "Telemetry should include CreateSession",
            ).to.have.been.calledWithMatch(
                TelemetryViews.ObjectExplorer,
                TelemetryActions.CreateSession,
                { additionalProps: sinon.match({ connectionType: "newConnection" }) },
            );
            expect(
                endStub,
                "Telemetry should end successfully with the connection type",
            ).to.have.been.calledWithMatch(ActivityStatus.Succeeded, {
                additionalProps: sinon.match({
                    connectionType: connectionProfile.authenticationType,
                }),
            });

            // Verify client requests were sent
            expect(mockClient.sendRequest.calledTwice, "Client should send two requests").to.be
                .true;
            expect(
                mockClient.sendRequest.firstCall.args[0],
                "First request type should match",
            ).to.equal(GetSessionIdRequest.type);
            expect(
                mockClient.sendRequest.secondCall.args[0],
                "Second request type should match",
            ).to.equal(CreateSessionRequest.type);

            // Verify connection details were created and passed to the requests
            expect(createConnectionStub.calledOnce, "Connection details should be created once").to
                .be.true;
            expect(createConnectionStub.args[0][0], "Connection profile should match").to.equal(
                connectionProfile,
            );

            // Verify pending session creation was set up and cleaned up
            expect(
                (objectExplorerService as any)._pendingSessionCreations.size,
                "Pending session creations should be empty",
            ).to.equal(0);
        });

        test("createSession should handle successful session creation", async () => {
            // Setup prepareConnectionProfile to return a profile
            const connectionProfile = createMockConnectionProfile();
            (objectExplorerService as any).prepareConnectionProfile = sandbox.stub();
            (objectExplorerService as any).prepareConnectionProfile.resolves(connectionProfile);

            // Setup client to return session ID and create session
            const sessionIdResponse: GetSessionIdResponse = { sessionId: "test-session-id" };
            mockClient.sendRequest
                .withArgs(GetSessionIdRequest.type, sinon.match.any)
                .resolves(sessionIdResponse);

            const createSessionResponse: CreateSessionResponse = {
                sessionId: "test-session-id",
            };
            mockClient.sendRequest
                .withArgs(CreateSessionRequest.type, sinon.match.any)
                .resolves(createSessionResponse);

            // Setup successful session creation result
            const successResult: CreateSessionResult = {
                sessionId: "test-session-id",
                connectionNode: { label: "TestServer" } as any,
            };
            (objectExplorerService as any).handleSessionCreationSuccess = sandbox.stub();
            (objectExplorerService as any).handleSessionCreationSuccess.resolves(successResult);

            // Call the method
            const resultPromise = objectExplorerService.createSession();

            // Simulate session created notification
            const sessionCreatedResponse = {
                sessionId: "test-session-id",
                success: true,
                errorMessage: "",
                errorNumber: undefined,
                rootNode: { label: "TestServer" } as any,
            };

            // Wait a bit for the promise to be set up
            await new Promise((resolve) => setTimeout(resolve, 10));

            // Get the deferred object and resolve it
            const pendingSession = (objectExplorerService as any)._pendingSessionCreations.get(
                "test-session-id",
            );
            expect(pendingSession, "Pending session should exist").to.exist;
            pendingSession.resolve(sessionCreatedResponse);

            // Wait for the result
            const result = await resultPromise;

            // Verify the result
            expect(result, "Result should match session creation success response").to.equal(
                successResult,
            );

            // Verify handleSessionCreationSuccess was called with the correct parameters
            expect(
                (objectExplorerService as any).handleSessionCreationSuccess.calledOnce,
                "handleSessionCreationSuccess should be called once",
            ).to.be.true;
            expect(
                (objectExplorerService as any).handleSessionCreationSuccess.args[0][0],
                "Session created response should match",
            ).to.equal(sessionCreatedResponse);
            expect(
                (objectExplorerService as any).handleSessionCreationSuccess.args[0][1],
                "Connection profile should match",
            ).to.equal(connectionProfile);
        });

        test("createSession should handle session creation failure", async () => {
            // Setup prepareConnectionProfile to return a profile
            const connectionProfile = createMockConnectionProfile();
            (objectExplorerService as any).prepareConnectionProfile = sandbox.stub();
            (objectExplorerService as any).prepareConnectionProfile.resolves(connectionProfile);

            // Setup client to return session ID and create session
            const sessionIdResponse: GetSessionIdResponse = { sessionId: "test-session-id" };
            mockClient.sendRequest
                .withArgs(GetSessionIdRequest.type, sinon.match.any)
                .resolves(sessionIdResponse);

            const createSessionResponse: CreateSessionResponse = {
                sessionId: "test-session-id",
            };
            mockClient.sendRequest
                .withArgs(CreateSessionRequest.type, sinon.match.any)
                .resolves(createSessionResponse);

            // Setup handleSessionCreationFailure to return true (should retry)
            (objectExplorerService as any).handleSessionCreationFailure = sandbox.stub();
            (objectExplorerService as any).handleSessionCreationFailure.resolves(true);

            // Call the method
            const resultPromise = objectExplorerService.createSession();

            // Simulate session created notification with failure
            const failureResponse = {
                sessionId: "test-session-id",
                success: false,
                errorMessage: "Authentication failed",
                errorNumber: 12345,
                rootNode: { label: "TestServer" } as any,
            };

            // Wait a bit for the promise to be set up
            await new Promise((resolve) => setTimeout(resolve, 10));

            // Get the deferred object and resolve it with failure
            const pendingSession = (objectExplorerService as any)._pendingSessionCreations.get(
                "test-session-id",
            );
            expect(pendingSession, "Pending session should exist").to.exist;
            pendingSession.resolve(failureResponse);

            // Wait for the result
            const result = await resultPromise;

            // Verify the result includes retry flag
            expect(result, "Result should include retry flag").to.deep.equal({
                sessionId: undefined,
                connectionNode: undefined,
                shouldRetryOnFailure: true,
            });

            // Verify handleSessionCreationFailure was called with the correct parameters
            expect(
                (objectExplorerService as any).handleSessionCreationFailure.calledOnce,
                "handleSessionCreationFailure should be called once",
            ).to.be.true;
            expect(
                (objectExplorerService as any).handleSessionCreationFailure.args[0][0],
                "Session creation failure response should match",
            ).to.equal(failureResponse);
            expect(
                (objectExplorerService as any).handleSessionCreationFailure.args[0][1],
                "Connection profile should match",
            ).to.equal(connectionProfile);
            expect(
                (objectExplorerService as any).handleSessionCreationFailure.args[0][2],
                "Activity should match",
            ).to.equal(mockActivity);

            // Verify telemetry recorded failure.
            expect(endFailedStub.called, "Telemetry should record session creation failure").to.be
                .true;
        });

        test("createSession retries while a local SQL Server starts", async () => {
            const service = objectExplorerService as any;
            const profile = { ...createMockConnectionProfile(), server: "localhost" };
            service.prepareConnectionProfile = sandbox.stub().resolves(profile);
            service.handleSessionCreationFailure = sandbox.stub().resolves(false);
            const wait = sandbox.stub(SqlStartupRetry.prototype, "wait").resolves();
            mockClient.sendRequest
                .withArgs(GetSessionIdRequest.type, sinon.match.any)
                .resolves({ sessionId: "s" });
            const errors = [
                ...Array(5).fill("An error occurred during the pre-login handshake."),
                "Login failed for user 'sa'.",
            ];
            mockClient.sendRequest
                .withArgs(CreateSessionRequest.type, sinon.match.any)
                .callsFake(async () => {
                    service._pendingSessionCreations
                        .get("s")
                        .resolve({ sessionId: "s", success: false, errorMessage: errors.shift() });
                    return { sessionId: "s" };
                });

            await objectExplorerService.createSession();

            expect(wait).to.have.callCount(5);
            expect(service.handleSessionCreationFailure).to.have.been.calledOnce;
            expect(service.handleSessionCreationFailure.args[0][0].errorMessage).to.equal(
                "Login failed for user 'sa'.",
            );
        });

        test("createSession should handle session creation failure without retry", async () => {
            // Setup prepareConnectionProfile to return a profile
            const connectionProfile = createMockConnectionProfile();
            (objectExplorerService as any).prepareConnectionProfile = sandbox.stub();
            (objectExplorerService as any).prepareConnectionProfile.resolves(connectionProfile);

            // Setup client to return session ID and create session
            const sessionIdResponse: GetSessionIdResponse = { sessionId: "test-session-id" };
            mockClient.sendRequest
                .withArgs(GetSessionIdRequest.type, sinon.match.any)
                .resolves(sessionIdResponse);

            const createSessionResponse: CreateSessionResponse = {
                sessionId: "test-session-id",
            };
            mockClient.sendRequest
                .withArgs(CreateSessionRequest.type, sinon.match.any)
                .resolves(createSessionResponse);

            // Setup handleSessionCreationFailure to return false (should not retry)
            (objectExplorerService as any).handleSessionCreationFailure = sandbox.stub();
            (objectExplorerService as any).handleSessionCreationFailure.resolves(false);

            // Call the method
            const resultPromise = objectExplorerService.createSession();

            // Simulate session created notification with failure
            const failureResponse = {
                sessionId: "test-session-id",
                success: false,
                errorMessage: "Authentication failed",
                errorNumber: 12345,
                rootNode: { label: "TestServer" } as any,
            };

            // Wait a bit for the promise to be set up
            await new Promise((resolve) => setTimeout(resolve, 10));

            // Get the deferred object and resolve it with failure
            const pendingSession = (objectExplorerService as any)._pendingSessionCreations.get(
                "test-session-id",
            );
            expect(pendingSession, "Pending session should exist").to.exist;
            pendingSession.resolve(failureResponse);

            // Wait for the result
            const result = await resultPromise;

            // Verify the result includes retry flag as false
            expect(result, "Result should include retry flag").to.deep.equal({
                sessionId: undefined,
                connectionNode: undefined,
                shouldRetryOnFailure: false,
            });
        });

        test("createSession should return undefined if CreateSessionResponse is false", async () => {
            // Setup prepareConnectionProfile to return a profile
            const connectionProfile = createMockConnectionProfile();
            (objectExplorerService as any).prepareConnectionProfile = sandbox.stub();
            (objectExplorerService as any).prepareConnectionProfile.resolves(connectionProfile);

            // Setup client to return session ID but fail to create session
            const sessionIdResponse: GetSessionIdResponse = { sessionId: "test-session-id" };
            mockClient.sendRequest
                .withArgs(GetSessionIdRequest.type, sinon.match.any)
                .resolves(sessionIdResponse);

            const createSessionResponse: CreateSessionResponse = undefined;
            mockClient.sendRequest
                .withArgs(CreateSessionRequest.type, sinon.match.any)
                .resolves(createSessionResponse);

            (objectExplorerService as any).handleSessionCreationSuccess = sandbox.stub();
            (objectExplorerService as any).handleSessionCreationFailure = sandbox.stub();

            // Call the method
            const result = await objectExplorerService.createSession();

            // Verify the result is undefined
            expect(result, "Result should be undefined").to.be.undefined;

            // Verify client requests were sent
            expect(mockClient.sendRequest.calledTwice, "Client requests should be sent twice").to.be
                .true;

            // Verify session creation handlers were not called
            expect(
                (objectExplorerService as any).handleSessionCreationSuccess.called,
                "handleSessionCreationSuccess should not be called",
            ).to.be.false;
            expect(
                (objectExplorerService as any).handleSessionCreationFailure.called,
                "handleSessionCreationFailure should not be called",
            ).to.be.false;
        });

        test("createSession should generate telemetry with correct connection type", async () => {
            // Test with provided connection info
            const connectionInfo: IConnectionInfo = {
                server: "TestServer",
                database: "TestDB",
                authenticationType: "AzureMFA",
                user: "testUser",
                password: uuid(),
            } as IConnectionInfo;

            // Setup to return undefined to end the test early
            (objectExplorerService as any).prepareConnectionProfile = sandbox.stub();
            (objectExplorerService as any).prepareConnectionProfile.resolves(undefined);

            // Preemptively set maps to insulate from getRootNodes() byproducts
            objectExplorerService["_connectionGroupNodes"] = new Map();
            objectExplorerService["_connectionNodes"] = new Map();

            // Call the method
            await objectExplorerService.createSession(connectionInfo);

            // Verify telemetry was started with correct connection type.
            expect(
                startActivityStub,
                "Telemetry should include CreateSession for AzureMFA",
            ).to.have.been.calledWithMatch(
                TelemetryViews.ObjectExplorer,
                TelemetryActions.CreateSession,
                { additionalProps: sinon.match({ connectionType: "AzureMFA" }) },
            );

            // Reset stubs
            startActivityStub.resetHistory();
            (objectExplorerService as any).prepareConnectionProfile.resetHistory();

            // Test with undefined connection info (new connection)
            await objectExplorerService.createSession(undefined);

            // Verify telemetry was started with 'newConnection'.
            expect(
                startActivityStub,
                "Telemetry should include CreateSession for new connections",
            ).to.have.been.calledWithMatch(
                TelemetryViews.ObjectExplorer,
                TelemetryActions.CreateSession,
                { additionalProps: sinon.match({ connectionType: "newConnection" }) },
            );
        });

        test("createSession should handle client request errors gracefully", async () => {
            // Setup prepareConnectionProfile to return a profile
            const connectionProfile = createMockConnectionProfile();
            (objectExplorerService as any).prepareConnectionProfile = sandbox.stub();
            (objectExplorerService as any).prepareConnectionProfile.resolves(connectionProfile);

            // Setup client to throw an error on sendRequest
            const testError = new Error("Client request failed");
            mockClient.sendRequest
                .withArgs(GetSessionIdRequest.type, sinon.match.any)
                .rejects(testError);

            // Call the method and expect it to throw
            try {
                await objectExplorerService.createSession();
                // If we get here, the test failed
                expect.fail("Method should have thrown an error");
            } catch (error) {
                // Verify the error was propagated
                expect(error, "Error should match test error").to.equal(testError);
            }
        });

        test("createSession should handle unexpected session creation notification", async () => {
            // Setup prepareConnectionProfile to return a profile
            const connectionProfile = createMockConnectionProfile();
            (objectExplorerService as any).prepareConnectionProfile = sandbox.stub();
            (objectExplorerService as any).prepareConnectionProfile.resolves(connectionProfile);

            // Setup client to return session ID and create session
            const sessionIdResponse: GetSessionIdResponse = { sessionId: "test-session-id" };
            mockClient.sendRequest
                .withArgs(GetSessionIdRequest.type, sinon.match.any)
                .resolves(sessionIdResponse);

            const createSessionResponse: CreateSessionResponse = {
                sessionId: "test-session-id",
            };
            mockClient.sendRequest
                .withArgs(CreateSessionRequest.type, sinon.match.any)
                .resolves(createSessionResponse);
            (objectExplorerService as any).handleSessionCreationSuccess = sandbox.stub();
            (objectExplorerService as any).handleSessionCreationFailure = sandbox.stub();
            // Call the method
            const resultPromise = objectExplorerService.createSession();

            // Simulate session created notification with wrong session ID
            const wrongSessionResponse = {
                sessionId: "wrong-session-id",
                success: true,
                errorMessage: "",
                errorNumber: undefined,
                rootNode: { label: "TestServer" } as any,
            };

            // Wait a bit for the promise to be set up
            await new Promise((resolve) => setTimeout(resolve, 10));

            // Get the deferred object for the correct session ID
            const pendingSession = (objectExplorerService as any)._pendingSessionCreations.get(
                "test-session-id",
            );
            expect(pendingSession, "Pending session should exist").to.exist;

            // Create and resolve a deferred for the wrong session ID
            const wrongPendingSession = new Deferred<SessionCreatedParameters>();
            (objectExplorerService as any)._pendingSessionCreations.set(
                "wrong-session-id",
                wrongPendingSession,
            );
            wrongPendingSession.resolve(wrongSessionResponse);

            // Resolve the correct session
            const correctSessionResponse = {
                sessionId: "test-session-id",
                success: true,
                errorMessage: "",
                errorNumber: undefined,
                rootNode: { label: "TestServer" } as any,
            };
            pendingSession.resolve(correctSessionResponse);

            // Setup handleSessionCreationSuccess to return a result
            const successResult: CreateSessionResult = {
                sessionId: "test-session-id",
                connectionNode: { label: "TestServer" } as any,
            };
            (objectExplorerService as any).handleSessionCreationSuccess.resolves(successResult);

            // Wait for the result
            const result = await resultPromise;

            // Verify the result
            expect(result, "Result should match success result").to.equal(successResult);

            // Verify only the correct session was cleaned up
            expect(
                (objectExplorerService as any)._pendingSessionCreations.has("test-session-id"),
                "Pending session for test-session-id should be cleaned up",
            ).to.be.false;
            expect(
                (objectExplorerService as any)._pendingSessionCreations.has("wrong-session-id"),
                "Pending session for wrong-session-id should exist",
            ).to.be.true;
        });

        test("createSession should use new connection profile when none is provided", async () => {
            // Setup prepareConnectionProfile to create and return a new profile
            const newConnectionProfile = createMockConnectionProfile({
                id: "new-profile-id",
                authenticationType: "SqlLogin",
            });
            (objectExplorerService as any).prepareConnectionProfile = sandbox.stub();
            (objectExplorerService as any).prepareConnectionProfile.resolves(newConnectionProfile);

            // Setup client to return session ID and create session
            const sessionIdResponse: GetSessionIdResponse = { sessionId: "test-session-id" };
            mockClient.sendRequest
                .withArgs(GetSessionIdRequest.type, sinon.match.any)
                .resolves(sessionIdResponse);

            const createSessionResponse: CreateSessionResponse = {
                sessionId: "test-session-id",
            };
            mockClient.sendRequest
                .withArgs(CreateSessionRequest.type, sinon.match.any)
                .resolves(createSessionResponse);

            // Setup successful session creation
            const successResult: CreateSessionResult = {
                sessionId: "test-session-id",
                connectionNode: { label: "TestServer" } as any,
            };
            (objectExplorerService as any).handleSessionCreationSuccess = sandbox.stub();
            (objectExplorerService as any).handleSessionCreationSuccess.resolves(successResult);

            const createConnectionDetails = sandbox.stub(
                ConnectionCredentials,
                "createConnectionDetails",
            );

            // Preemptively set maps to insulate from getRootNodes() byproducts
            objectExplorerService["_connectionGroupNodes"] = new Map();
            objectExplorerService["_connectionNodes"] = new Map();

            // Call the method without connection info
            const resultPromise = objectExplorerService.createSession();

            // Simulate session created notification
            const sessionCreatedResponse = {
                sessionId: "test-session-id",
                success: true,
                errorMessage: "",
                errorNumber: undefined,
                rootNode: { label: "TestServer" } as any,
            };

            // Wait a bit for the promise to be set up
            await new Promise((resolve) => setTimeout(resolve, 10));

            // Get the deferred object and resolve it
            const pendingSession = (objectExplorerService as any)._pendingSessionCreations.get(
                "test-session-id",
            );
            expect(pendingSession, "Pending session should exist").to.exist;
            pendingSession.resolve(sessionCreatedResponse);

            // Wait for the result
            const result = await resultPromise;

            // Verify the result
            expect(result).to.equal(successResult);

            // Verify prepareConnectionProfile was called with undefined
            expect(
                (objectExplorerService as any).prepareConnectionProfile.calledOnce,
                "prepareConnectionProfile should be called once",
            ).to.be.true;
            expect(
                (objectExplorerService as any).prepareConnectionProfile.args[0][0],
                "Connection profile should be undefined",
            ).to.be.undefined;

            // Verify connection details were created with the new profile
            expect(createConnectionDetails.calledOnce, "Connection details should be created once")
                .to.be.true;
            expect(
                createConnectionDetails.args[0][0],
                "Connection details should match new profile",
            ).to.equal(newConnectionProfile);

            // Verify telemetry was updated with the new authentication type.
            expect(
                endStub,
                "Telemetry should end with the updated connection type",
            ).to.have.been.calledWithMatch(ActivityStatus.Succeeded, {
                additionalProps: sinon.match({ connectionType: "SqlLogin" }),
            });
        });
    });

    suite("getRootNodes test", () => {
        let sandbox: sinon.SinonSandbox;
        let mockConnectionManager: sinon.SinonStubbedInstance<ConnectionManager>;
        let mockClient: sinon.SinonStubbedInstance<SqlToolsServiceClient>;
        let mockConnectionStore: sinon.SinonStubbedInstance<ConnectionStore>;
        let endStub: sinon.SinonStub;
        let endFailedStub: sinon.SinonStub;
        let startActivityStub: sinon.SinonStub;
        let objectExplorerService: ObjectExplorerService;

        setup(async () => {
            initializeIconUtils();
            sandbox = sinon.createSandbox();
            mockConnectionManager = sandbox.createStubInstance(ConnectionManager);
            mockClient = sandbox.createStubInstance(SqlToolsServiceClient);
            mockConnectionStore = sandbox.createStubInstance(ConnectionStore);
            mockConnectionStore.readAllConnections.resolves([]);
            mockConnectionStore.readAllConnectionGroups.resolves([createMockRootConnectionGroup()]);
            sandbox.stub(mockConnectionManager, "connectionStore").get(() => mockConnectionStore);
            mockConnectionManager.client = mockClient;

            endStub = sandbox.stub();
            endFailedStub = sandbox.stub();
            startActivityStub = sandbox.stub(telemetry, "startActivity").returns({
                end: endStub,
                endFailed: endFailedStub,
                correlationId: "",
                startTime: 0,
                update: sandbox.stub(),
            });
            stubLogger(sandbox);
            objectExplorerService = new ObjectExplorerService(mockConnectionManager, () => {});
            // Wait for the constructor's fire-and-forget initialize() (which calls
            // getRootNodes) to settle before tests override the connection store stubs.
            await objectExplorerService.initialized;
            // Clear telemetry call history recorded by the setup-time initialize() so
            // tests observe only the calls they make themselves.
            startActivityStub.resetHistory();
            endStub.resetHistory();
            endFailedStub.resetHistory();
        });

        teardown(() => {
            sandbox.restore();
        });

        test("getRootNodes should return Overview before add actions when no connections exist", async () => {
            // Setup connection store to return empty array
            mockConnectionStore.readAllConnections.resolves([]);
            mockConnectionStore.readAllConnectionGroups.resolves([createMockRootConnectionGroup()]);

            // recreate service to reset any cached nodes
            objectExplorerService = new ObjectExplorerService(mockConnectionManager, () => {});

            // Setup getAddConnectionNodes to return a mock nodes
            const mockAddConnectionNodes = [
                { label: "Add Connection" },
                { label: "Create Local Container Connection" },
            ];
            (objectExplorerService as any).getAddConnectionNodes = sandbox.stub();
            (objectExplorerService as any).getAddConnectionNodes.returns(mockAddConnectionNodes);

            // Call the method
            const result = await (objectExplorerService as any).getRootNodes();

            // Verify the result
            expect(result).to.have.lengthOf(3);
            expect(result[0]).to.be.instanceOf(OverviewTreeNode);
            expect(result.slice(1), "Result should include the add connection nodes").to.deep.equal(
                mockAddConnectionNodes,
            );

            // Verify connection store was called
            expect(
                mockConnectionStore.readAllConnections.calledThrice,
                "Connection store should be called 3 times",
            ).to.be.true;

            // Verify getAddConnectionNodes was called
            expect(
                (objectExplorerService as any).getAddConnectionNodes.calledTwice,
                "getAddConnectionNodes should be called twice",
            ).to.be.true;

            // Verify telemetry was tracked; setup may emit additional calls.
            expect(
                startActivityStub,
                "Telemetry should include ExpandNode for the root node",
            ).to.have.been.calledWithMatch(
                TelemetryViews.ObjectExplorer,
                TelemetryActions.ExpandNode,
                { additionalProps: sinon.match({ nodeType: "root" }) },
            );

            // Verify activity ended with success.
            expect(
                endStub,
                "Telemetry should end successfully with zero children",
            ).to.have.been.calledWithMatch(ActivityStatus.Succeeded, {
                additionalMeasurements: sinon.match({ childrenCount: 0 }),
            });
        });

        test("getRootNodes should create connection nodes from saved profiles", async () => {
            // Setup connection store to return connections (not empty)
            const mockConnections = createMockConnectionProfiles(2);
            mockConnectionStore.readAllConnections.resolves(mockConnections);
            mockConnectionStore.readAllConnectionGroups.resolves([createMockRootConnectionGroup()]);

            // Call the method
            const result = await (objectExplorerService as any).getRootNodes();

            // Verify the result
            expect(result, "Result should include Overview and saved nodes").to.have.length(3);
            expect(result[0]).to.be.instanceOf(OverviewTreeNode);
            expect(result[1].label, "First connection label should match").to.equal(
                mockConnections[0].profileName,
            );
            expect(result[2].label, "Second connection label should match").to.equal(
                mockConnections[1].profileName,
            );

            // Verify connection store was called (twice because of initial getRootNodes call in constructor initialization)
            expect(
                mockConnectionStore.readAllConnections.calledTwice,
                "Connection store should be called twice",
            ).to.be.true;

            // Verify telemetry ended with correct node count.
            expect(endStub, "Telemetry should include the node count").to.have.been.calledWithMatch(
                ActivityStatus.Succeeded,
                { additionalMeasurements: sinon.match({ nodeCount: 3 }) },
            );
        });

        test("getRootNodes should always put Overview first", async () => {
            const mockConnections = createMockConnectionProfiles(1);
            mockConnectionStore.readAllConnections.resolves(mockConnections);
            mockConnectionStore.readAllConnectionGroups.resolves([createMockRootConnectionGroup()]);

            const result = await (objectExplorerService as any).getRootNodes();

            expect(result).to.have.lengthOf(2);
            expect(result[0]).to.be.instanceOf(OverviewTreeNode);
            expect(result[0].label).to.equal(LocalizedConstants.Overview.OverviewTreeNodeLabel);
            expect(result[0].description).to.equal(
                LocalizedConstants.Overview.OverviewTreeNodeDescription,
            );
            expect(result[1]).to.be.instanceOf(ConnectionNode);
        });

        test("getRootNodes should omit Overview when it is hidden", async () => {
            const mockConnections = createMockConnectionProfiles(1);
            mockConnectionStore.readAllConnections.resolves(mockConnections);
            mockConnectionStore.readAllConnectionGroups.resolves([createMockRootConnectionGroup()]);
            objectExplorerService.setOverviewVisibility(false);

            const result = await (objectExplorerService as any).getRootNodes();

            expect(result).to.have.lengthOf(1);
            expect(result[0]).to.be.instanceOf(ConnectionNode);
        });

        test("getRootNodes should handle error in connection store", async () => {
            // Setup connection store to throw error
            const testError = new Error("Failed to read connections");
            mockConnectionStore.readAllConnections.rejects(testError);

            // Call the method and expect it to throw
            try {
                await (objectExplorerService as any).getRootNodes();
                // If we get here, the test failed
                expect.fail("Method should have thrown an error");
            } catch (error) {
                // Verify the error is passed through
                expect(error, "Error should be passed through").to.equal(testError);

                // Verify telemetry was started but not ended.
                expect(
                    startActivityStub,
                    "Telemetry should include ExpandNode for the root node",
                ).to.have.been.calledWithMatch(
                    TelemetryViews.ObjectExplorer,
                    TelemetryActions.ExpandNode,
                    { additionalProps: sinon.match({ nodeType: "root" }) },
                );
                expect(endStub.called, "Telemetry end should not be called").to.be.false;
                expect(endFailedStub.called, "Telemetry end failed should not be called").to.be
                    .false; // We're letting the error propagate
            }
        });

        test("getRootNodes should return Overview when no groups or connections exist", async () => {
            // Setup connection store to return empty arrays for both connections and groups
            mockConnectionStore.readAllConnections.resolves([]);
            mockConnectionStore.readAllConnectionGroups.resolves([]);

            // Call the method
            const result = await (objectExplorerService as any).getRootNodes();

            expect(result).to.have.lengthOf(1);
            expect(result[0]).to.be.instanceOf(OverviewTreeNode);
        });

        test("getRootNodes should return groups and connections in correct order", async () => {
            // Create two root-level groups and one root-level connection
            const rootGroups = createMockConnectionGroups(2);
            const rootConnections = createMockConnectionProfiles(1);

            // Setup connection store to return the mock data
            mockConnectionStore.readAllConnectionGroups.resolves([
                createMockRootConnectionGroup(),
                ...rootGroups,
            ]);
            mockConnectionStore.readAllConnections.resolves(rootConnections);

            // Call the method
            const result = await (objectExplorerService as any).getRootNodes();

            // Verify we have all expected nodes
            expect(result.length, "Should have Overview, 2 groups, and 1 connection").to.equal(4);
            expect(result[0]).to.be.instanceOf(OverviewTreeNode);

            // Verify groups come before connections
            const firstTwoAreGroups = result
                .slice(1, 3)
                .every((node) => node instanceof ConnectionGroupNode);
            const lastIsConnection = result[3] instanceof ConnectionNode;
            expect(firstTwoAreGroups, "First two nodes should be groups").to.be.true;
            expect(lastIsConnection, "Last node should be a connection").to.be.true;

            // Verify the specific groups and connection
            const resultGroupIds = result
                .filter((node) => node instanceof ConnectionGroupNode)
                .map((node) => (node as ConnectionGroupNode).connectionGroup.id);
            expect(resultGroupIds).to.have.members([rootGroups[0].id, rootGroups[1].id]);

            const resultConnection = result[3] as ConnectionNode;
            expect(resultConnection.connectionProfile.id).to.equal(rootConnections[0].id);
        });

        test("getRootNodes should handle nested group hierarchy correctly", async () => {
            // Set up mock data:
            // ROOT
            // ├── topLevelGroup
            // │   ├── connection
            // │   └── childGroup
            // └── rootConnection

            const topLevelGroups = createMockConnectionGroups(1);
            const topLevelGroup = topLevelGroups[0];

            const groupConnections = createMockConnectionProfiles(1, topLevelGroup.id);
            const childGroups = createMockConnectionGroups(1, topLevelGroup.id);
            const rootConnections = createMockConnectionProfiles(1); // at root level

            mockConnectionStore.readAllConnectionGroups.resolves([
                createMockRootConnectionGroup(),
                ...topLevelGroups,
                ...childGroups,
            ]);
            mockConnectionStore.readAllConnections.resolves([
                ...groupConnections,
                ...rootConnections,
            ]);

            await (objectExplorerService as any).getRootNodes();

            // Verify the result:
            const connectionGroupNodes = (objectExplorerService as any)
                ._connectionGroupNodes as Map<string, ConnectionGroupNode>;
            const connectionNodes = (objectExplorerService as any)._connectionNodes as Map<
                string,
                ConnectionNode
            >;

            // Verify top-level connection group
            const topLevelGroupNode = connectionGroupNodes.get(topLevelGroup.id);
            expect(topLevelGroupNode, "Top-level group node should exist").to.exist;
            expect(
                topLevelGroupNode.connectionGroup.id,
                "Top-level group ID should match",
            ).to.equal(topLevelGroup.id);
            expect(topLevelGroupNode.connectionGroup.parentId, "Parent ID should match").to.equal(
                topLevelGroup.parentId,
            );
            expect(topLevelGroupNode.parentNode, "parent of a top-level node should be undefined")
                .to.be.undefined;
            expect(
                topLevelGroupNode.children.length,
                "Top-level group should have 2 children",
            ).to.equal(2);

            // Verify root's children
            const rootNode = connectionGroupNodes.get(ConnectionConfig.ROOT_GROUP_ID);
            expect(rootNode.children.length, "Root should have 2 children").to.equal(2);
            expect(rootNode.children).to.include(topLevelGroupNode);

            // Verify connection under root group
            const groupConnection = connectionNodes.get(groupConnections[0].id);
            expect(groupConnection, "Group connection should exist").to.exist;
            expect(
                (groupConnection.parentNode as ConnectionGroupNode)?.connectionGroup.id,
            ).to.equal(topLevelGroup.id);

            // Verify child group under root group
            const childGroup = connectionGroupNodes.get(childGroups[0].id);
            expect(childGroup, "Child group should exist").to.exist;
            expect((childGroup.parentNode as ConnectionGroupNode)?.connectionGroup.id).to.equal(
                topLevelGroup.id,
            );

            // Verify root-level connection
            const topLevelConnection = connectionNodes.get(rootConnections[0].id);
            expect(topLevelConnection, "Top-level connection should exist").to.exist;

            expect(
                topLevelConnection.connectionProfile.id,
                "Top-level connection ID should match",
            ).to.equal(rootConnections[0].id);
            expect(topLevelConnection.connectionProfile.groupId, "Group ID should match").to.equal(
                ConnectionConfig.ROOT_GROUP_ID,
            );

            expect(topLevelConnection.parentNode).to.be.undefined;
            expect(rootNode.children).to.include(topLevelConnection);
        });

        suite("default group expansion", () => {
            let groups: IConnectionGroup[];
            let groupExpansionStateStore: ConnectionGroupExpansionStateStore;

            async function getGroupStates(
                defaultGroupExpansion: Constants.DefaultGroupExpansion,
            ): Promise<vscode.TreeItemCollapsibleState[]> {
                sandbox.stub(vscode.workspace, "getConfiguration").returns({
                    get: <T>(section: string, defaultValue?: T) =>
                        section === Constants.configObjectExplorerDefaultGroupExpansion
                            ? defaultGroupExpansion
                            : defaultValue,
                } as vscode.WorkspaceConfiguration);

                const service = new ObjectExplorerService(
                    mockConnectionManager,
                    () => {},
                    groupExpansionStateStore,
                );
                await service.initialized;
                await (service as any).getRootNodes();

                const groupNodes = (service as any)._connectionGroupNodes as Map<
                    string,
                    ConnectionGroupNode
                >;
                return groups.map((group) => groupNodes.get(group.id).collapsibleState);
            }

            setup(async () => {
                groups = createMockConnectionGroups(2);
                mockConnectionStore.readAllConnectionGroups.resolves([
                    createMockRootConnectionGroup(),
                    ...groups,
                ]);
                mockConnectionStore.readAllConnections.resolves(createMockConnectionProfiles(1));

                groupExpansionStateStore = new ConnectionGroupExpansionStateStore(
                    createInMemoryMemento(),
                );
            });

            test("preserved restores saved collapsed state and expands groups without saved state", async () => {
                await groupExpansionStateStore.setExpanded(groups[0].id, false);

                const states = await getGroupStates(Constants.DefaultGroupExpansion.Preserved);

                expect(states).to.deep.equal([
                    vscode.TreeItemCollapsibleState.Collapsed,
                    vscode.TreeItemCollapsibleState.Expanded,
                ]);
            });

            test("collapsed collapses groups regardless of saved state", async () => {
                await groupExpansionStateStore.setExpanded(groups[0].id, true);

                const states = await getGroupStates(Constants.DefaultGroupExpansion.Collapsed);

                expect(states).to.deep.equal([
                    vscode.TreeItemCollapsibleState.Collapsed,
                    vscode.TreeItemCollapsibleState.Collapsed,
                ]);
            });

            test("expanded expands groups regardless of saved state", async () => {
                await groupExpansionStateStore.setExpanded(groups[0].id, false);

                const states = await getGroupStates(Constants.DefaultGroupExpansion.Expanded);

                expect(states).to.deep.equal([
                    vscode.TreeItemCollapsibleState.Expanded,
                    vscode.TreeItemCollapsibleState.Expanded,
                ]);
            });
        });
    });

    suite("Miscellaneous", () => {
        let objectExplorerService: ObjectExplorerService;

        let sandbox: sinon.SinonSandbox;
        let messageBoxes: ReturnType<typeof stubMessageBoxes>;
        let mockConnectionManager: sinon.SinonStubbedInstance<ConnectionManager>;
        let mockConnectionStore: sinon.SinonStubbedInstance<ConnectionStore>;
        let mockConnectionUI: sinon.SinonStubbedInstance<ConnectionUI>;
        let mockClient: sinon.SinonStubbedInstance<SqlToolsServiceClient>;
        let mockAccountStore: sinon.SinonStubbedInstance<AccountStore>;
        let mockAzureController: sinon.SinonStubbedInstance<AzureController>;
        let mockFirewallService: sinon.SinonStubbedInstance<FirewallService>;
        let mockWithProgress: sinon.SinonStub;

        let mockLogger: sinon.SinonStubbedInstance<ILogger>;
        let startActivityStub: sinon.SinonStub;
        let mockRefreshCallback: sinon.SinonStub;
        let endStub: sinon.SinonStub;
        let endFailedStub: sinon.SinonStub;

        setup(() => {
            initializeIconUtils();
            sandbox = sinon.createSandbox();
            // Create stubs for dependencies
            messageBoxes = stubMessageBoxes(sandbox);
            messageBoxes.showErrorMessage.resolves();
            mockClient = sandbox.createStubInstance(SqlToolsServiceClient);
            mockConnectionManager = sandbox.createStubInstance(ConnectionManager);
            mockConnectionStore = sandbox.createStubInstance(ConnectionStore);
            mockConnectionStore.readAllConnections.resolves([]);
            mockConnectionStore.readAllConnectionGroups.resolves([createMockRootConnectionGroup()]);

            mockConnectionManager.client = mockClient;
            sandbox.stub(mockConnectionManager, "connectionStore").get(() => mockConnectionStore);
            mockConnectionUI = sandbox.createStubInstance(ConnectionUI);
            sandbox.stub(mockConnectionManager, "connectionUI").get(() => mockConnectionUI);
            mockAccountStore = sandbox.createStubInstance(AccountStore);
            sandbox.stub(mockConnectionManager, "accountStore").get(() => mockAccountStore);
            mockAzureController = sandbox.createStubInstance(AzureController);
            mockAzureController.isAccountInCache = sandbox.stub();
            mockAzureController.refreshAccessToken = sandbox.stub();
            mockAzureController.populateAccountProperties = sandbox.stub();
            mockConnectionManager.azureController = mockAzureController;
            mockFirewallService = sandbox.createStubInstance(FirewallService);
            (mockConnectionManager as any)._firewallService = mockFirewallService;

            mockWithProgress = sandbox.stub(vscode.window, "withProgress");
            mockWithProgress.callsFake((options, task) => {
                const mockProgress = {
                    report: sandbox.stub(),
                };
                const mockToken = {
                    onCancellationRequested: sandbox.stub(),
                };

                return task(mockProgress, mockToken);
            });

            // Mock Telemetry
            endStub = sandbox.stub();
            endFailedStub = sandbox.stub();
            startActivityStub = sandbox.stub(telemetry, "startActivity").returns({
                end: endStub,
                endFailed: endFailedStub,
                correlationId: "",
                startTime: 0,
                update: sandbox.stub(),
            });
            mockRefreshCallback = sandbox.stub();

            mockLogger = stubLogger(sandbox);
            mockLogger.error = sandbox.stub();

            objectExplorerService = new ObjectExplorerService(
                mockConnectionManager,
                mockRefreshCallback,
            );
            objectExplorerService.initialized.resolve();
        });

        teardown(() => {
            sandbox.restore();
        });

        test("getConnectionNodeFromProfile should return the correct node for a given profile", () => {
            // Create mock connection profiles
            const mockProfiles: IConnectionProfileWithSource[] = [
                {
                    id: "conn1",
                    server: "server1",
                    database: "db1",
                    authenticationType: "Integrated",
                    user: "",
                    password: "",
                    savePassword: false,
                    groupId: ConnectionConfig.ROOT_GROUP_ID,
                } as IConnectionProfileWithSource,
                {
                    id: "conn2",
                    server: "server2",
                    database: "db1",
                    authenticationType: "Integrated",
                    user: "",
                    password: "",
                    savePassword: false,
                    groupId: ConnectionConfig.ROOT_GROUP_ID,
                } as IConnectionProfileWithSource,
            ];

            setUpOETreeRoot(objectExplorerService, mockProfiles);

            // Call the method with the first profile
            const result = (objectExplorerService as any).getConnectionNodeFromProfile(
                mockProfiles[0],
            );

            // Verify the result
            expect(result, "Result should be a ConnectionNode").to.be.instanceOf(ConnectionNode);
            expect(result.connectionProfile, "Connection profile should match").to.deep.equal(
                mockProfiles[0],
            );

            // Call the method with a non-existent profile
            const nonExistentProfile = {
                id: "conn3",
                server: "server3",
                database: "db1",
                authenticationType: "Integrated",
                user: "",
                password: "",
                savePassword: false,
                groupId: ConnectionConfig.ROOT_GROUP_ID,
            } as IConnectionProfileWithSource;
            const resultNonExistent = (objectExplorerService as any).getConnectionNodeFromProfile(
                nonExistentProfile,
            );

            // Verify the result is undefined
            expect(resultNonExistent, "Result should be undefined").to.be.undefined;
        });

        test("closeSession should call closeSession on client, disconnectNode and cleanNodeChildren", async () => {
            const mockProfile = {
                id: "conn1",
                server: "server1",
                database: "db1",
                authenticationType: "Integrated",
                groupId: ConnectionConfig.ROOT_GROUP_ID,
            } as IConnectionProfile;
            setUpOETreeRoot(objectExplorerService, [mockProfile]);

            const nodeChildren = [
                {
                    id: "child1",
                    connectionProfile: mockProfile,
                    sessionId: "session1",
                } as TreeNodeInfo,
            ];

            const mockNode = (objectExplorerService as any)._connectionNodes.get(mockProfile.id);
            mockNode.sessionId = "session1";

            (objectExplorerService as any)._treeNodeToChildrenMap = new Map();
            (objectExplorerService as any)._treeNodeToChildrenMap.set(mockNode, nodeChildren);

            // Set up the mock client to resolve
            mockClient.sendRequest.resolves({
                success: true,
                sessionId: "session1",
            });

            // Call the method
            await objectExplorerService.closeSession(mockNode);

            // Verify that the client closeSession method was called
            expect(mockClient.sendRequest.calledOnce, "Client closeSession should be called once")
                .to.be.true;
            expect(
                mockClient.sendRequest.firstCall.args[0],
                "First argument should be CloseSessionRequest.type",
            ).to.equal(CloseSessionRequest.type);
            expect(
                (mockClient.sendRequest.firstCall.args[1] as ConnectionNode).sessionId,
                "Session ID should match",
            ).to.equal("session1");

            // Verify that disconnectNode was called
            expect(
                mockConnectionManager.disconnect.calledOnce,
                "disconnectNode should be called once",
            ).to.be.true;
            expect(
                mockConnectionManager.disconnect.firstCall.args[0],
                "Session ID should match",
            ).to.equal("session1");

            // Verify that node and its children were removed from the map
            expect(
                (objectExplorerService as any)._treeNodeToChildrenMap.has(mockNode),
                "Node should be removed from map",
            ).to.be.false;
            expect(
                (objectExplorerService as any)._treeNodeToChildrenMap.has(nodeChildren[0]),
                "Child node should be removed from map",
            ).to.be.false;

            // Root tree node array should still contain the node
            expect(
                (objectExplorerService as any)._rootTreeNodeArray,
                "Root tree node array should still contain the node",
            ).to.include(mockNode);
        });

        test("createSession should return undefined if prepareConnectionProfile returns undefined", async () => {
            // Setup prepareConnectionProfile to return undefined (user cancelled)
            (objectExplorerService as any).prepareConnectionProfile = sandbox.stub();
            (objectExplorerService as any).prepareConnectionProfile.resolves(undefined);

            // Preemptively set maps to insulate from getRootNodes() byproducts
            objectExplorerService["_connectionGroupNodes"] = new Map();
            objectExplorerService["_connectionNodes"] = new Map();

            const connectionInfo: IConnectionInfo = {
                server: "TestServer",
                database: "TestDB",
                authenticationType: "SqlLogin",
                user: "testUser",
                password: uuid(),
            } as IConnectionInfo;

            // Call the method
            const result = await objectExplorerService.createSession(connectionInfo);

            // Verify the result is undefined
            expect(result, "Result should be undefined").to.be.undefined;

            // Verify prepareConnectionProfile was called with the connection info
            expect(
                (objectExplorerService as any).prepareConnectionProfile.calledOnce,
                "prepareConnectionProfile should be called once",
            ).to.be.true;
            expect(
                (objectExplorerService as any).prepareConnectionProfile.args[0][0],
                "Connection info should match",
            ).to.equal(connectionInfo);

            // Verify telemetry was started; setup may emit additional calls.
            expect(
                startActivityStub,
                "Telemetry should include CreateSession for SqlLogin",
            ).to.have.been.calledWithMatch(
                TelemetryViews.ObjectExplorer,
                TelemetryActions.CreateSession,
                { additionalProps: sinon.match({ connectionType: "SqlLogin" }) },
            );
        });
    });

    suite(
        "ObjectExplorerService - prepareConnectionProfile MissingVsCodeEntraAuthError Tests",
        () => {
            let sandbox: sinon.SinonSandbox;
            let objectExplorerService: ObjectExplorerService;
            let messageBoxes: ReturnType<typeof stubMessageBoxes>;
            let mockConnectionManager: sinon.SinonStubbedInstance<ConnectionManager>;
            let signInStub: sinon.SinonStub;
            let executeCommandStub: sinon.SinonStub;

            setup(() => {
                initializeIconUtils();
                sandbox = sinon.createSandbox();
                messageBoxes = stubMessageBoxes(sandbox);
                mockConnectionManager = sandbox.createStubInstance(ConnectionManager);
                const entraMockConnectionStore = sandbox.createStubInstance(ConnectionStore);
                entraMockConnectionStore.readAllConnections.resolves([]);
                entraMockConnectionStore.readAllConnectionGroups.resolves([
                    createMockRootConnectionGroup(),
                ]);
                sandbox
                    .stub(mockConnectionManager, "connectionStore")
                    .get(() => entraMockConnectionStore);
                mockConnectionManager.client = sandbox.createStubInstance(SqlToolsServiceClient);

                stubLogger(sandbox);

                sandbox.stub(telemetry, "startActivity").returns({
                    end: sandbox.stub(),
                    endFailed: sandbox.stub(),
                    correlationId: "",
                    startTime: 0,
                    update: sandbox.stub(),
                });

                // Stub VsCodeAzureHelper.signIn used by the "Sign In and Retry" path
                signInStub = sandbox
                    .stub(azureHelpers.VsCodeAzureHelper, "signIn")
                    .resolves(undefined as any);

                // Stub vscode.commands.executeCommand for the "Edit Connection Profile" path
                executeCommandStub = sandbox.stub(vscode.commands, "executeCommand").resolves();

                objectExplorerService = new ObjectExplorerService(mockConnectionManager, () => {});
                objectExplorerService.initialized.resolve();
            });

            teardown(() => {
                sandbox.restore();
            });

            test("should prompt with Sign In and Edit options when MissingVsCodeEntraAuthError is thrown", async () => {
                stubUseMsalEntraMfaAuthConfig(sandbox, false);
                const authError = new MissingEntraAuthAccountError("Account not available");
                mockConnectionManager.prepareConnectionInfo.rejects(authError);
                // User dismisses the dialog
                messageBoxes.showErrorMessage.resolves(undefined);

                const connectionProfile = createMockConnectionProfile({
                    authenticationType: "AzureMFA",
                });
                const result = await (objectExplorerService as any).prepareConnectionProfile(
                    connectionProfile,
                );

                expect(result, "Result should be undefined when user dismisses dialog").to.be
                    .undefined;
                expect(
                    messageBoxes.showErrorMessage.calledOnce,
                    "showErrorMessage should be called once",
                ).to.be.true;

                const [, signInButton, editButton] = messageBoxes.showErrorMessage.args[0];
                expect(signInButton, "First button should be Sign In and Retry").to.equal(
                    LocalizedConstants.ObjectExplorer.FailedOEConnectionErrorSignIn,
                );
                expect(editButton, "Second button should be Edit Connection Profile").to.equal(
                    LocalizedConstants.ObjectExplorer.FailedOEConnectionErrorUpdate,
                );
            });

            test("should call signIn and retry prepareConnectionInfo when user chooses Sign In and Retry", async () => {
                stubUseMsalEntraMfaAuthConfig(sandbox, false);
                const authError = new MissingEntraAuthAccountError("Account not available");
                const connectionProfile = createMockConnectionProfile({
                    authenticationType: "AzureMFA",
                });
                const preparedProfile = createMockConnectionProfile({
                    id: "prepared-id",
                    authenticationType: "AzureMFA",
                });

                // First call throws, second call (after sign-in) succeeds
                mockConnectionManager.prepareConnectionInfo
                    .onFirstCall()
                    .rejects(authError)
                    .onSecondCall()
                    .resolves(preparedProfile);

                messageBoxes.showErrorMessage.resolves(
                    LocalizedConstants.ObjectExplorer.FailedOEConnectionErrorSignIn,
                );

                const result = await (objectExplorerService as any).prepareConnectionProfile(
                    connectionProfile,
                );

                expect(signInStub.calledOnce, "signIn should be called once").to.be.true;
                expect(
                    mockConnectionManager.prepareConnectionInfo.calledTwice,
                    "prepareConnectionInfo should be called twice (initial + retry)",
                ).to.be.true;
                expect(result, "Result should be the prepared profile from retry").to.equal(
                    preparedProfile,
                );
            });

            test("should return undefined if retry after sign-in also fails", async () => {
                stubUseMsalEntraMfaAuthConfig(sandbox, false);
                const authError = new MissingEntraAuthAccountError("Account not available");
                const connectionProfile = createMockConnectionProfile({
                    authenticationType: "AzureMFA",
                });

                // Both the initial call and the retry fail
                mockConnectionManager.prepareConnectionInfo.rejects(authError);

                messageBoxes.showErrorMessage.resolves(
                    LocalizedConstants.ObjectExplorer.FailedOEConnectionErrorSignIn,
                );

                const result = await (objectExplorerService as any).prepareConnectionProfile(
                    connectionProfile,
                );

                expect(signInStub.calledOnce, "signIn should be called once").to.be.true;
                expect(
                    mockConnectionManager.prepareConnectionInfo.calledTwice,
                    "prepareConnectionInfo should be called twice (initial + retry)",
                ).to.be.true;
                expect(result, "Result should be undefined when retry also fails").to.be.undefined;
            });

            test("should open connection dialog when user chooses Edit Connection Profile", async () => {
                stubUseMsalEntraMfaAuthConfig(sandbox, false);
                const authError = new MissingEntraAuthAccountError("Account not available");
                mockConnectionManager.prepareConnectionInfo.rejects(authError);

                messageBoxes.showErrorMessage.resolves(
                    LocalizedConstants.ObjectExplorer.FailedOEConnectionErrorUpdate,
                );

                const connectionProfile = createMockConnectionProfile({
                    authenticationType: "AzureMFA",
                });
                const result = await (objectExplorerService as any).prepareConnectionProfile(
                    connectionProfile,
                );

                expect(result, "Result should be undefined after opening edit dialog").to.be
                    .undefined;
                expect(signInStub.called, "signIn should not be called").to.be.false;
                expect(executeCommandStub.calledOnce, "executeCommand should be called once").to.be
                    .true;
                expect(
                    executeCommandStub.calledWith(
                        Constants.cmdAddObjectExplorer,
                        connectionProfile,
                    ),
                    "executeCommand should open the connection dialog with the profile",
                ).to.be.true;
            });

            test("should return undefined without prompting when user dismisses the error dialog", async () => {
                stubUseMsalEntraMfaAuthConfig(sandbox, false);
                const authError = new MissingEntraAuthAccountError("Account not available");
                mockConnectionManager.prepareConnectionInfo.rejects(authError);
                messageBoxes.showErrorMessage.resolves(undefined);

                const connectionProfile = createMockConnectionProfile({
                    authenticationType: "AzureMFA",
                });
                const result = await (objectExplorerService as any).prepareConnectionProfile(
                    connectionProfile,
                );

                expect(result, "Result should be undefined when dialog is dismissed").to.be
                    .undefined;
                expect(signInStub.called, "signIn should not be called").to.be.false;
                expect(executeCommandStub.called, "executeCommand should not be called").to.be
                    .false;
            });

            test("should return undefined for non-MissingVsCodeEntraAuthError errors when Entra MFA is enabled", async () => {
                stubUseMsalEntraMfaAuthConfig(sandbox, false);
                const genericError = new Error("Some unexpected error");
                mockConnectionManager.prepareConnectionInfo.rejects(genericError);

                const connectionProfile = createMockConnectionProfile();
                const result = await (objectExplorerService as any).prepareConnectionProfile(
                    connectionProfile,
                );

                expect(result, "Result should be undefined for generic errors").to.be.undefined;
                expect(
                    messageBoxes.showErrorMessage.called,
                    "showErrorMessage should not be called for generic errors",
                ).to.be.false;
            });

            test("should prompt with Sign In and Edit options and use addAccount when MSAL Entra MFA authentication is enabled", async () => {
                stubUseMsalEntraMfaAuthConfig(sandbox, true);

                const authError = new MissingEntraAuthAccountError("Account not available");
                mockConnectionManager.prepareConnectionInfo.rejects(authError);
                messageBoxes.showErrorMessage.resolves(undefined);

                const connectionProfile = createMockConnectionProfile({
                    authenticationType: "AzureMFA",
                });
                const result = await (objectExplorerService as any).prepareConnectionProfile(
                    connectionProfile,
                );

                expect(result, "Result should be undefined when user dismisses dialog").to.be
                    .undefined;
                expect(
                    messageBoxes.showErrorMessage.calledOnce,
                    "showErrorMessage should be called even when feature is disabled",
                ).to.be.true;
                expect(
                    signInStub.called,
                    "VSCode signIn should not be called when feature is disabled",
                ).to.be.false;
            });

            test("should call addAccount and retry when MSAL Entra MFA authentication is enabled and user chooses Sign In", async () => {
                stubUseMsalEntraMfaAuthConfig(sandbox, true);

                const authError = new MissingEntraAuthAccountError("Account not available");
                const connectionProfile = createMockConnectionProfile({
                    authenticationType: "AzureMFA",
                });
                const preparedProfile = createMockConnectionProfile({
                    id: "prepared-id",
                    authenticationType: "AzureMFA",
                });

                mockConnectionManager.prepareConnectionInfo
                    .onFirstCall()
                    .rejects(authError)
                    .onSecondCall()
                    .resolves(preparedProfile);

                mockConnectionManager.addAccount.resolves();
                messageBoxes.showErrorMessage.resolves(
                    LocalizedConstants.ObjectExplorer.FailedOEConnectionErrorSignIn,
                );

                const result = await (objectExplorerService as any).prepareConnectionProfile(
                    connectionProfile,
                );

                expect(
                    mockConnectionManager.addAccount.calledOnce,
                    "addAccount should be called when feature is disabled",
                ).to.be.true;
                expect(
                    signInStub.called,
                    "VSCode signIn should not be called when feature is disabled",
                ).to.be.false;
                expect(result, "Result should be the prepared profile after retry").to.deep.equal(
                    preparedProfile,
                );
            });
        },
    );
});

function createMockConnectionProfiles(
    count: number,
    groupId: string = ConnectionConfig.ROOT_GROUP_ID,
): IConnectionProfileWithSource[] {
    const profiles: IConnectionProfileWithSource[] = [];
    for (let i = 0; i < count; i++) {
        profiles.push({
            profileName: `profile${i}`,
            id: `${groupId}_conn${i}`,
            server: `server${i}`,
            database: `db${i}`,
            authenticationType: "SqlLogin",
            user: "",
            password: "",
            savePassword: false,
            groupId: groupId,
        } as IConnectionProfileWithSource);
    }
    return profiles;
}

function createMockRootConnectionGroup(): IConnectionGroup {
    return {
        id: ConnectionConfig.ROOT_GROUP_ID,
        name: ConnectionConfig.ROOT_GROUP_ID,
        configSource: vscode.ConfigurationTarget.Global,
    };
}

function createMockConnectionGroups(
    count: number,
    parentId: string = ConnectionConfig.ROOT_GROUP_ID,
): IConnectionGroup[] {
    const groups: IConnectionGroup[] = [];
    for (let i = 0; i < count; i++) {
        groups.push({
            id: `${parentId}_group${i}`,
            name: `Group ${i}`,
            parentId: parentId,
            description: `Test group ${i}`,
            configSource: vscode.ConfigurationTarget.Global,
        });
    }
    return groups;
}

function setUpOETreeRoot(
    objectExplorerService: ObjectExplorerService,
    profiles: IConnectionProfile[],
    groups: IConnectionGroup[] = [],
) {
    const rootNode = new ConnectionGroupNode({
        id: ConnectionConfig.ROOT_GROUP_ID,
        name: ConnectionConfig.ROOT_GROUP_ID,
        configSource: vscode.ConfigurationTarget.Global,
    });

    (objectExplorerService as any)._connectionGroupNodes = new Map<string, ConnectionGroupNode>([
        [rootNode.connectionGroup.id, rootNode],
    ]);
    (objectExplorerService as any)._connectionNodes = new Map<string, ConnectionNode>();

    // First set up all connection group nodes
    for (const group of groups) {
        const parentNode = (objectExplorerService as any)._connectionGroupNodes.get(group.parentId);
        if (parentNode) {
            const groupNode = new ConnectionGroupNode(group);
            (objectExplorerService as any)._connectionGroupNodes.set(group.id, groupNode);
            parentNode.addChild(groupNode);
        }
    }

    // Then set up all connection nodes
    for (const profile of profiles) {
        const parentNode = (objectExplorerService as any)._connectionGroupNodes.get(
            profile.groupId,
        );

        const connectionNode = new ConnectionNode(profile, parentNode);
        (objectExplorerService as any)._connectionNodes.set(profile.id, connectionNode);
        parentNode.addChild(connectionNode);
    }
}

// Helper function to create a mock failure response
function createMockFailureResponse(
    options: {
        errorNumber?: number;
        errorMessage?: string;
    } = {},
): SessionCreatedParameters {
    return {
        success: false,
        sessionId: "",
        rootNode: null, // eslint-disable-line no-restricted-syntax
        errorNumber: options.errorNumber,
        errorMessage: options.errorMessage || "",
    } as SessionCreatedParameters;
}

// Helper function to create a mock connection profile
function createMockConnectionProfile(
    options: {
        id?: string;
        authenticationType?: string;
        accountId?: string;
        user?: string;
        tenantId?: string;
    } = {},
): IConnectionProfile {
    return {
        id: options.id || "test-id",
        server: "TestServer",
        database: "TestDB",
        authenticationType: options.authenticationType || "SqlLogin",
        user: options.user ?? "testUser",
        password: uuid(),
        savePassword: true,
        accountId: options.accountId,
        tenantId: options.tenantId,
        groupId: ConnectionConfig.ROOT_GROUP_ID,
    } as IConnectionProfile;
}

function createMockSuccessResponse(success: boolean = true): SessionCreatedParameters {
    return {
        success: success,
        sessionId: "test-session-id",
        rootNode: {
            nodePath: "/",
            nodeType: "Server",
            nodeSubType: "",
            label: "TestServer",
            isLeaf: false,
            nodeStatus: "Connected",
            errorMessage: "",
            metadata: null, // eslint-disable-line no-restricted-syntax
        },
        errorNumber: undefined,
        errorMessage: "",
    };
}
