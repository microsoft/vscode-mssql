/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { expect } from "chai";
import * as chai from "chai";
import sinonChai from "sinon-chai";
import * as sinon from "sinon";
import * as vscode from "vscode";
import { ApiStatus } from "../../src/sharedInterfaces/webview";
import {
    containerConnectionMaxAttempts,
    containerConnectionRetryDelayMs,
    sa,
    sqlAuthentication,
} from "../../src/constants/constants";
import { FormItemType } from "../../src/sharedInterfaces/form";
import * as dockerUtils from "../../src/docker/dockerUtils";
import * as sqlServerContainer from "../../src/deployment/sqlServerContainer";
import * as localContainersHelpers from "../../src/deployment/localContainersHelpers";
import {
    classicContainerConnectAdapter,
    oeV2ContainerConnectAdapter,
} from "../../src/deployment/containerConnectAdapter";
import * as lc from "../../src/sharedInterfaces/localContainers";
import { DeploymentWebviewController } from "../../src/deployment/deploymentWebviewController";
import MainController from "../../src/controllers/mainController";
import ConnectionManager from "../../src/controllers/connectionManager";
import { ConnectionUI } from "../../src/views/connectionUI";
import { IConnectionProfile } from "../../src/models/interfaces";
import { stubTelemetry, stubUserSurvey } from "./utils";
import { uuid } from "../e2e/baseFixtures";
import {
    BackgroundTaskHandle,
    BackgroundTaskState,
    BackgroundTasksService,
} from "../../src/backgroundTasks/backgroundTasksService";
import { ContainerEngine } from "../../src/sharedInterfaces/azureSqlDatabase";
import { DeploymentWebviewState } from "../../src/sharedInterfaces/deployment";

chai.use(sinonChai);

suite("localContainers logic", () => {
    let sandbox: sinon.SinonSandbox;
    let sendActionEvent: sinon.SinonStub;
    let sendErrorEvent: sinon.SinonStub;
    let deploymentController: DeploymentWebviewController;
    let updateStateStub: sinon.SinonStub;
    let backgroundTasksService: sinon.SinonStubbedInstance<BackgroundTasksService>;
    let updateTaskStub: sinon.SinonStub;
    let completeTaskStub: sinon.SinonStub;

    setup(() => {
        sandbox = sinon.createSandbox();
        ({ sendActionEvent, sendErrorEvent } = stubTelemetry(sandbox));
        stubUserSurvey(sandbox);
        updateStateStub = sandbox.stub();
        updateTaskStub = sandbox.stub();
        completeTaskStub = sandbox.stub();
        const taskHandle: BackgroundTaskHandle = {
            id: "provisioning-task",
            update: updateTaskStub,
            complete: completeTaskStub,
            remove: sandbox.stub(),
        };
        backgroundTasksService = sandbox.createStubInstance(BackgroundTasksService);
        backgroundTasksService.registerTask.returns(taskHandle);

        deploymentController = {
            state: {},
            isDisposed: false,
            workflowCorrelationId: "workflow-id",
            recordDeploymentStarted: sandbox.stub(),
            recordDeploymentCompleted: sandbox.stub(),
            mainController: {
                backgroundTasksService,
                connectionManager: {
                    connect: sandbox.stub().resolves(true),
                    disconnect: sandbox.stub().resolves(),
                    connectionUI: {
                        saveProfile: sandbox.stub().resolves({}),
                    },
                    createConnectionDetails: sandbox.stub().returns({}),
                    getConnectionString: sandbox.stub().resolves("Server=127.0.0.1,1433"),
                },
                createObjectExplorerSession: sandbox.stub().resolves({}),
            },
            updateState: updateStateStub,
            registerReducer: sandbox.stub().callsFake((name, fn) => {
                (deploymentController as any)[name] = fn;
            }),
        } as any;
    });

    teardown(() => {
        sandbox.restore();
    });

    for (const engine of Object.values(ContainerEngine)) {
        test(`selecting ${engine} resets provisioning and persists the engine in saved connections`, async () => {
            const controller = sandbox.createStubInstance(DeploymentWebviewController);
            localContainersHelpers.registerLocalContainersReducers(controller);
            const selectEngine =
                controller.registerReducer.withArgs("selectContainerEngine").firstCall.args[1];
            const localState = new lc.LocalContainersState({
                formState: {
                    containerName: "sql-test",
                    port: 1433,
                    password: "TestOnly!123",
                } as lc.DockerConnectionProfile,
                currentDockerStep: lc.DockerStepOrder.connectToContainer,
                isDockerProfileValid: true,
            });
            const state = new DeploymentWebviewState();
            state.deploymentTypeState = localState;

            await selectEngine(state, { engine });

            expect(localState.formState.containerEngine).to.equal(engine);
            expect(localState.currentDockerStep).to.equal(lc.DockerStepOrder.pullImage);
            expect(localState.isDockerProfileValid).to.be.false;
            expect(localState.dockerSteps[lc.DockerStepOrder.pullImage].loadState).to.equal(
                ApiStatus.NotStarted,
            );
            const saveAndConnect = sandbox.stub().resolves("Server=127.0.0.1,1433");
            expect(
                (
                    await localContainersHelpers.addContainerConnection(localState.formState, {
                        saveAndConnect,
                    })
                ).success,
            ).to.be.true;
            expect(saveAndConnect).to.have.been.calledWithMatch({
                containerName: "sql-test",
                containerEngine: engine,
                server: "127.0.0.1,1433",
            });
        });
    }

    for (const engine of [
        ContainerEngine.Podman,
        ContainerEngine.Containerd,
        ContainerEngine.AppleContainer,
        ContainerEngine.WslContainer,
    ]) {
        test(`validates ${engine} names and ports without requiring Docker`, async () => {
            const dockerName = sandbox.stub(dockerUtils, "validateContainerName").throws();
            const dockerPort = sandbox.stub(dockerUtils, "findAvailablePort").throws();
            const hostPort = sandbox
                .stub(dockerUtils, "findAvailablePortWithoutDocker")
                .resolves(1450);
            const state = new lc.LocalContainersState({
                formState: {
                    containerEngine: engine,
                    containerName: "sql-test",
                    port: 1450,
                    password: "TestOnly!123",
                    acceptEula: true,
                } as lc.DockerConnectionProfile,
                formComponents: localContainersHelpers.setLocalContainersFormComponents([], []),
            });

            await localContainersHelpers.validateDockerConnectionProfile(state);
            expect(state.formErrors).to.deep.equal([]);
            expect(hostPort).to.have.been.calledWith(1450);

            state.formState.containerName = "invalid name";
            hostPort.resolves(1451);
            await localContainersHelpers.validateDockerConnectionProfile(state);
            expect(state.formErrors).to.have.members(["containerName", "port"]);
            expect(dockerName).not.to.have.been.called;
            expect(dockerPort).not.to.have.been.called;
        });

        test(`generates defaults for ${engine} without requiring Docker`, async () => {
            const controller = sandbox.createStubInstance(DeploymentWebviewController);
            sandbox.stub(controller, "workflowCorrelationId").get(() => "container-workflow");
            const dockerName = sandbox.stub(dockerUtils, "validateContainerName").throws();
            const dockerPort = sandbox.stub(dockerUtils, "findAvailablePort").throws();
            sandbox.stub(dockerUtils, "findAvailablePortWithoutDocker").resolves(1450);
            localContainersHelpers.registerLocalContainersReducers(controller);
            const checkProfile =
                controller.registerReducer.withArgs("checkDockerProfile").firstCall.args[1];
            const localState = new lc.LocalContainersState({
                formState: {
                    containerEngine: engine,
                    containerName: "",
                    password: "TestOnly!123",
                    acceptEula: true,
                } as lc.DockerConnectionProfile,
                formComponents: localContainersHelpers.setLocalContainersFormComponents([], []),
            });
            const state = new DeploymentWebviewState();
            state.deploymentTypeState = localState;
            controller.state = state;

            await checkProfile(state, {});

            expect(localState.isDockerProfileValid).to.be.true;
            expect(localState.formState.containerName).to.match(/^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/);
            expect(localState.formState.port).to.equal(1450);
            expect(dockerName).not.to.have.been.called;
            expect(dockerPort).not.to.have.been.called;
        });
    }

    test("does not submit a profile when port generation fails", async () => {
        const controller = sandbox.createStubInstance(DeploymentWebviewController);
        sandbox.stub(dockerUtils, "findAvailablePortWithoutDocker").resolves(-1);
        localContainersHelpers.registerLocalContainersReducers(controller);
        const checkProfile =
            controller.registerReducer.withArgs("checkDockerProfile").firstCall.args[1];
        const localState = new lc.LocalContainersState({
            formState: {
                containerEngine: ContainerEngine.Podman,
                containerName: "sql-test",
                password: "TestOnly!123",
                acceptEula: true,
            } as lc.DockerConnectionProfile,
            formComponents: localContainersHelpers.setLocalContainersFormComponents([], []),
        });
        const state = new DeploymentWebviewState();
        state.deploymentTypeState = localState;
        controller.state = state;

        await checkProfile(state, {});

        expect(localState.isDockerProfileValid).to.be.false;
        expect(localState.formErrors).to.include("port");
        expect(localState.formComponents.port.validation.isValid).to.be.false;
        expect(localState.formState.port).not.to.equal(-1);
    });

    test("initializeLocalContainersState sets defaults", async () => {
        sandbox
            .stub(sqlServerContainer, "getSqlServerContainerVersions")
            .resolves([{ displayName: "Latest", value: "latest" }]);
        sandbox
            .stub(sqlServerContainer, "initializeDockerSteps")
            .returns([{ loadState: ApiStatus.NotStarted }] as any);

        const groupOptions = [{ displayName: "Default Group", value: "default" }];
        const state = await localContainersHelpers.initializeLocalContainersState(
            groupOptions,
            undefined,
        );

        expect(state.loadState).to.equal(ApiStatus.Loaded);
        expect(state.formState.version).to.equal("latest");
        expect(state.connectionString).to.equal("");
        expect(state.formComponents.password).to.be.ok;
        expect(state.dockerSteps).to.have.lengthOf(1);
    });

    test("initializeLocalContainersState sets connection group", async () => {
        sandbox
            .stub(sqlServerContainer, "getSqlServerContainerVersions")
            .resolves([{ displayName: "Latest", value: "latest" }]);
        sandbox
            .stub(sqlServerContainer, "initializeDockerSteps")
            .returns([{ loadState: ApiStatus.NotStarted }] as any);

        const groupOptions = [{ displayName: "Default Group", value: "default" }];
        const state = await localContainersHelpers.initializeLocalContainersState(
            groupOptions,
            "testGroup",
        );

        expect(state.loadState).to.equal(ApiStatus.Loaded);
        expect(state.formState.version).to.equal("latest");
        expect(state.formComponents.password).to.be.ok;
        expect(state.dockerSteps).to.have.lengthOf(1);
        expect(state.formState.groupId).to.equal("testGroup");
    });

    test("setLocalContainersFormComponents builds expected keys", () => {
        const versions = [{ displayName: "Latest", value: "latest" }];
        const groups = [{ displayName: "Default Group", value: "default" }];
        const components = localContainersHelpers.setLocalContainersFormComponents(
            versions,
            groups,
        );

        const expectedKeys = [
            "version",
            "password",
            "savePassword",
            "profileName",
            "groupId",
            "containerName",
            "port",
            "hostname",
            "acceptEula",
        ];

        expect(Object.keys(components)).to.deep.equal(expectedKeys);
        expect(components.password.type).to.equal(FormItemType.Password);
        expect(components.version.options.length > 0).to.be.true;
    });

    test("validatePort works for valid and invalid ports", async () => {
        sandbox
            .stub(dockerUtils, "findAvailablePort")
            .withArgs(1433)
            .resolves(1433)
            .withArgs(1)
            .resolves(-1);

        expect(await localContainersHelpers.validatePort("1433")).to.be.true;
        expect(await localContainersHelpers.validatePort("1")).to.be.false;
        expect(await localContainersHelpers.validatePort("NaN")).to.be.false;
        expect(await localContainersHelpers.validatePort("")).to.be.true;
    });

    test("rejects malformed port numbers before checking availability", async () => {
        const findAvailablePort = sandbox.stub(dockerUtils, "findAvailablePort");
        for (const port of ["0", "65536", "-1", "1.5", "1e3", "NaN", "Infinity", " ", " 1433"]) {
            expect(localContainersHelpers.isValidPortNumber(port)).to.be.false;
            expect(await localContainersHelpers.validatePort(port)).to.be.false;
        }
        expect(localContainersHelpers.isValidPortNumber("")).to.be.false;
        expect(await localContainersHelpers.validatePort("")).to.be.true;
        expect(findAvailablePort).not.to.have.been.called;
    });

    test("accepts available ports at both boundaries", async () => {
        sandbox.stub(dockerUtils, "findAvailablePort").callsFake(async (port) => port);
        for (const port of ["1", "65535"]) {
            expect(localContainersHelpers.isValidPortNumber(port)).to.be.true;
            expect(await localContainersHelpers.validatePort(port)).to.be.true;
        }
    });

    test("validateDockerConnectionProfile validates containerName and port", async () => {
        sandbox
            .stub(dockerUtils, "validateContainerName")
            .withArgs("goodName")
            .resolves("goodName")
            .withArgs("badName")
            .resolves("");
        sandbox
            .stub(dockerUtils, "invalidContainerNameValidationResult")
            .value({ isValid: false, validationMessage: "Bad name" });
        sandbox
            .stub(dockerUtils, "invalidPortNumberValidationResult")
            .value({ isValid: false, validationMessage: "Bad port" });
        sandbox.stub(dockerUtils, "findAvailablePort").resolves(1433);

        const state = {
            formComponents: localContainersHelpers.setLocalContainersFormComponents(
                [{ displayName: "Latest", value: "latest" }],
                [{ displayName: "Group", value: "g" }],
            ),
            formState: {
                containerName: "goodName",
                port: 1433,
                password: "Test" + uuid(),
                acceptEula: true,
            } as any,
            formErrors: [] as string[],
        } as lc.LocalContainersState;

        const validResult = await localContainersHelpers.validateDockerConnectionProfile(state);
        expect(validResult.formErrors).to.deep.equal([]);

        state.formState.containerName = "badName";
        state.formState.port = 1;
        const invalidResult = await localContainersHelpers.validateDockerConnectionProfile(state);
        expect(invalidResult.formErrors).to.include("containerName");
        expect(invalidResult.formErrors).to.include("port");
    });

    test("completeDockerStep does not start a provisioning task for prerequisite steps", async () => {
        const state: any = {
            deploymentTypeState: {
                currentDockerStep: lc.DockerStepOrder.dockerInstallation,
                dockerSteps: [
                    {
                        loadState: ApiStatus.NotStarted,
                        argNames: [],
                        headerText: "Checking Docker",
                        stepAction: sandbox.stub().resolves({ success: true }),
                    },
                ],
                formState: { version: "1.0", containerName: "" },
            },
        };

        localContainersHelpers.registerLocalContainersReducers(deploymentController);
        await (deploymentController as any).completeDockerStep(state, {
            dockerStep: lc.DockerStepOrder.dockerInstallation,
        });

        expect(backgroundTasksService.registerTask).not.to.have.been.called;
    });

    test("completeDockerStep completes the task after controller disposal", async () => {
        const pullImageStub = sandbox.stub().resolves({ success: true });
        const startContainerStub = sandbox.stub().resolves({ success: true });
        const checkContainerStub = sandbox.stub().resolves({ success: true });
        const deploymentCompleted = new Promise<void>((resolve) => {
            completeTaskStub.callsFake(() => resolve());
        });
        (deploymentController as any).isDisposed = true;
        updateStateStub.throws(new Error("Cannot send notification on disposed controller"));
        const state: any = {
            deploymentTypeState: {
                currentDockerStep: lc.DockerStepOrder.pullImage,
                dockerSteps: [
                    { loadState: ApiStatus.Loaded },
                    { loadState: ApiStatus.Loaded },
                    { loadState: ApiStatus.Loaded },
                    {
                        loadState: ApiStatus.NotStarted,
                        argNames: [],
                        headerText: "Pulling image",
                        stepAction: pullImageStub,
                    },
                    {
                        loadState: ApiStatus.NotStarted,
                        argNames: [],
                        headerText: "Starting container",
                        stepAction: startContainerStub,
                    },
                    {
                        loadState: ApiStatus.NotStarted,
                        argNames: [],
                        headerText: "Checking container",
                        stepAction: checkContainerStub,
                    },
                    {
                        loadState: ApiStatus.NotStarted,
                        argNames: [],
                        headerText: "Connecting to container",
                        stepAction: sandbox.stub(),
                    },
                ],
                formState: {
                    version: "1.0",
                    containerName: "test-container",
                    port: 1433,
                    profileName: "",
                    savePassword: false,
                },
            },
        };

        localContainersHelpers.registerLocalContainersReducers(deploymentController);
        const newState = await (deploymentController as any).completeDockerStep(state, {
            dockerStep: lc.DockerStepOrder.pullImage,
        });
        await deploymentCompleted;

        expect(
            newState.deploymentTypeState.dockerSteps[lc.DockerStepOrder.pullImage].loadState,
        ).to.equal(ApiStatus.Loaded);
        expect(
            newState.deploymentTypeState.dockerSteps[lc.DockerStepOrder.connectToContainer]
                .loadState,
        ).to.equal(ApiStatus.Loaded);
        expect(newState.deploymentTypeState.currentDockerStep).to.equal(7);
        expect(backgroundTasksService.registerTask).to.have.been.calledWithMatch({
            displayText: "Provisioning test-container",
            target: "test-container",
            state: BackgroundTaskState.InProgress,
        });
        expect(updateTaskStub).to.have.been.calledWithMatch({ message: "Pulling image" });
        expect(updateTaskStub).to.have.been.calledWithMatch({ message: "Starting container" });
        expect(updateTaskStub).to.have.been.calledWithMatch({ message: "Checking container" });
        expect(updateTaskStub).to.have.been.calledWithMatch({
            message: "Connecting to container",
        });
        expect(completeTaskStub).to.have.been.calledWith(
            BackgroundTaskState.Succeeded,
            sinon.match({ message: sinon.match.string }),
        );
        expect(pullImageStub).to.have.been.called;
        expect(startContainerStub).to.have.been.called;
        expect(checkContainerStub).to.have.been.called;
        expect(updateStateStub).not.to.have.been.called;
        expect(sendActionEvent).to.have.been.called;
    });

    test("completeDockerStep updates state and completes the task on failure", async () => {
        const stepActionStub = sandbox
            .stub()
            .resolves({ success: false, error: "fail", fullErrorText: "full fail" });
        const deploymentCompleted = new Promise<void>((resolve) => {
            completeTaskStub.callsFake(() => resolve());
        });
        const state: any = {
            deploymentTypeState: {
                currentDockerStep: lc.DockerStepOrder.pullImage,
                dockerSteps: [
                    { loadState: ApiStatus.Loaded },
                    { loadState: ApiStatus.Loaded },
                    { loadState: ApiStatus.Loaded },
                    {
                        loadState: ApiStatus.NotStarted,
                        argNames: [],
                        headerText: "Creating container",
                        stepAction: stepActionStub,
                    },
                ],
                formState: { version: "1.0", containerName: "failed-container" },
            },
        };

        localContainersHelpers.registerLocalContainersReducers(deploymentController);
        const newState = await (deploymentController as any).completeDockerStep(state, {
            dockerStep: lc.DockerStepOrder.pullImage,
        });
        await deploymentCompleted;

        expect(
            newState.deploymentTypeState.dockerSteps[lc.DockerStepOrder.pullImage].loadState,
        ).to.equal(ApiStatus.Error);
        expect(newState.deploymentTypeState.currentDockerStep).to.equal(
            lc.DockerStepOrder.pullImage,
        );
        expect(backgroundTasksService.registerTask).to.have.been.calledWithMatch({
            target: "failed-container",
        });
        expect(completeTaskStub).to.have.been.calledWith(
            BackgroundTaskState.Failed,
            sinon.match({ message: sinon.match("fail") }),
        );
        expect(sendErrorEvent).to.have.been.called;
    });

    test("resetDockerStepState resets current step", async () => {
        const state: any = {
            deploymentTypeState: {
                currentDockerStep: 0,
                dockerSteps: [{ loadState: ApiStatus.Loaded }],
            },
        };

        localContainersHelpers.registerLocalContainersReducers(deploymentController);
        const newState = await (deploymentController as any).resetDockerStepState(state, {});

        expect(newState.deploymentTypeState.dockerSteps[0].loadState).to.equal(
            ApiStatus.NotStarted,
        );
        expect(sendActionEvent).to.have.been.called;
    });

    test("checkDockerProfile validates form and sends telemetry", async () => {
        sandbox.stub(dockerUtils, "validateContainerName").resolves("validName");
        sandbox.stub(dockerUtils, "findAvailablePort").resolves(1433);
        sandbox.stub(localContainersHelpers, "validateDockerConnectionProfile").resolves({
            formState: {
                containerName: "validName",
                port: 1433,
                hostname: "localhost",
                version: "1.0",
                password: "pass",
                savePassword: true,
                profileName: "profile1",
                groupId: "default",
                acceptEula: true,
            },
            formComponents: {},
            formErrors: [],
        } as any);

        // Complete formState with all expected keys
        const state: any = {
            deploymentTypeState: {
                formState: {
                    containerName: "",
                    port: undefined,
                    hostname: "",
                    version: "1.0",
                    password: "",
                    savePassword: false,
                    profileName: "",
                    groupId: "",
                    acceptEula: false,
                },
                formErrors: [],
                formComponents: {},
                formValidationLoadState: ApiStatus.NotStarted,
                dockerSteps: [
                    {
                        loadState: ApiStatus.NotStarted,
                        argNames: [],
                        stepAction: sandbox.stub().resolves({ success: true }),
                    },
                ],
                currentDockerStep: 0,
                isDockerProfileValid: false,
            },
        };

        // Register reducers
        localContainersHelpers.registerLocalContainersReducers(deploymentController);

        // Call the reducer
        const newState = await (deploymentController as any).checkDockerProfile(state, {});

        // Assertions
        expect(newState.deploymentTypeState.formValidationLoadState).to.equal(ApiStatus.NotStarted);
        expect(sendActionEvent).to.have.been.called;
    });

    for (const disconnectFails of [false, true]) {
        test(`addContainerConnection succeeds when probe disconnect ${disconnectFails ? "fails" : "succeeds"}`, async () => {
            const dockerProfile = {
                containerName: "c",
                port: 1433,
                profileName: "p",
                savePassword: true,
            } as any;

            const savedProfile = { id: "container-profile" };
            const connectionDetails = { options: {} };
            const saveProfileStub = sandbox.stub().resolves(savedProfile);
            const createSessionStub = sandbox.stub().resolves();
            const connectStub = sandbox.stub().resolves(true);
            const disconnectStub = sandbox.stub().resolves();
            const warnStub = sandbox.stub(dockerUtils.dockerLogger, "warn");
            if (disconnectFails) {
                disconnectStub.rejects(new Error("Probe disconnect failed"));
            }
            const createConnectionDetailsStub = sandbox.stub().returns(connectionDetails);
            const getConnectionStringStub = sandbox
                .stub()
                .withArgs(connectionDetails, false, false)
                .resolves("Server=127.0.0.1,1433;User ID=sa;Trust Server Certificate=True");

            const mainController = {
                connectionManager: {
                    connect: connectStub,
                    disconnect: disconnectStub,
                    connectionUI: { saveProfile: saveProfileStub },
                    createConnectionDetails: createConnectionDetailsStub,
                    getConnectionString: getConnectionStringStub,
                },
                createObjectExplorerSession: createSessionStub,
            } as unknown as MainController;

            const result = await localContainersHelpers.addContainerConnection(
                dockerProfile,
                mainController,
            );
            expect(result).to.deep.equal({
                success: true,
                connectionString: "Server=127.0.0.1,1433;User ID=sa;Trust Server Certificate=True",
            });
            expect(connectStub).to.have.been.calledWithMatch(
                "127.0.0.1,1433/c/deployment",
                { server: "127.0.0.1,1433" },
                {
                    shouldHandleErrors: false,
                },
            );
            expect(disconnectStub).to.have.been.called;
            expect(connectStub).to.have.been.calledOnce;
            if (disconnectFails) {
                expect(warnStub).to.have.been.calledWith(
                    "Failed to disconnect container readiness probe: Probe disconnect failed",
                );
            }
            expect(saveProfileStub).to.have.been.calledWithMatch({
                server: "127.0.0.1,1433",
                user: "SA",
            });
            expect(createSessionStub).to.have.been.calledWith(savedProfile);
        });
    }

    test("addContainerConnection retries while container authentication initializes", async () => {
        const clock = sandbox.useFakeTimers();
        const dockerProfile = {
            containerName: "c",
            port: 1433,
            profileName: "p",
            savePassword: true,
        } as any;

        const savedProfile = { id: "container-profile" };
        const connectionDetails = { options: {} };
        const saveProfileStub = sandbox.stub().resolves(savedProfile);
        const createSessionStub = sandbox.stub().resolves();
        const connectStub = sandbox.stub();
        connectStub.onFirstCall().resolves(false);
        connectStub.onSecondCall().resolves(true);
        const disconnectStub = sandbox.stub().resolves();
        const createConnectionDetailsStub = sandbox.stub().returns(connectionDetails);
        const getConnectionStringStub = sandbox.stub().resolves("Server=127.0.0.1,1433");

        const mainController = {
            connectionManager: {
                connect: connectStub,
                disconnect: disconnectStub,
                connectionUI: { saveProfile: saveProfileStub },
                createConnectionDetails: createConnectionDetailsStub,
                getConnectionString: getConnectionStringStub,
            },
            createObjectExplorerSession: createSessionStub,
        } as unknown as MainController;

        const resultPromise = localContainersHelpers.addContainerConnection(
            dockerProfile,
            mainController,
            classicContainerConnectAdapter(mainController),
        );
        await clock.tickAsync(3000);

        expect(await resultPromise).to.deep.equal({
            success: true,
            connectionString: "Server=127.0.0.1,1433",
        });
        expect(connectStub).to.have.been.calledTwice;
        expect(disconnectStub).to.have.been.called;
        expect(saveProfileStub).to.have.been.calledWithMatch({
            server: "127.0.0.1,1433",
        });
        expect(createSessionStub).to.have.been.calledWith(savedProfile);
    });

    test("OE v2 container adapter returns the safe connection string and uses the v2 tree", async () => {
        const savedProfile = { id: "container-profile" };
        const connectionDetails = { options: {} };
        const saveProfileStub = sandbox.stub().callsFake(async (profile) => {
            profile.password = "";
            return savedProfile;
        });
        const createConnectionDetailsStub = sandbox.stub().returns(connectionDetails);
        const getConnectionStringStub = sandbox
            .stub()
            .withArgs(connectionDetails, false, false)
            .resolves("Server=127.0.0.1,1433;User ID=sa;Trust Server Certificate=True");
        const executeCommandStub = sandbox.stub(vscode.commands, "executeCommand");
        executeCommandStub
            .withArgs("mssql.objectExplorerV2.connectProfileById", "container-profile")
            .resolves(true);

        const mainController = {
            connectionManager: {
                connectionUI: { saveProfile: saveProfileStub },
                createConnectionDetails: createConnectionDetailsStub,
                getConnectionString: getConnectionStringStub,
            },
            createObjectExplorerSession: sandbox.stub(),
        } as unknown as MainController;

        const connectionString = await oeV2ContainerConnectAdapter(mainController).saveAndConnect({
            server: "127.0.0.1,1433",
            authenticationType: sqlAuthentication,
            user: sa,
            password: "test-only-password",
            savePassword: false,
        } as any);

        expect(connectionString).to.equal(
            "Server=127.0.0.1,1433;User ID=sa;Trust Server Certificate=True",
        );
        expect(executeCommandStub).to.have.been.calledWith(
            "mssql.objectExplorerV2.connectProfileById",
            "container-profile",
            { password: "test-only-password", freshContainer: true },
        );
        expect(executeCommandStub).to.have.been.calledWith("mssql.objectExplorerV2.focus");
        expect(mainController.createObjectExplorerSession).not.to.have.been.called;
    });

    test("addContainerConnection is honest about adapter failure and profile shape", async () => {
        const dockerProfile = {
            containerName: "c",
            port: 1450,
            profileName: "",
            savePassword: false,
        } as any;

        let seen: any;
        const okAdapter = {
            saveAndConnect: async (profile: unknown) => {
                seen = profile;
                return "Server=127.0.0.1,1450;User ID=sa;Trust Server Certificate=True";
            },
        };
        expect(
            await localContainersHelpers.addContainerConnection(dockerProfile, okAdapter),
        ).to.deep.equal({
            success: true,
            connectionString: "Server=127.0.0.1,1450;User ID=sa;Trust Server Certificate=True",
        });
        // The profile the seam receives is the container connection contract:
        // IPv4 loopback,<port> / sa / SqlLogin / trusted cert / container marker.
        expect(seen.server).to.equal("127.0.0.1,1450");
        expect(seen.user).to.equal(sa);
        expect(seen.authenticationType).to.equal(sqlAuthentication);
        expect(seen.trustServerCertificate).to.equal(true);
        expect(seen.containerName).to.equal("c");
        expect(seen.profileName, "empty profile name falls back to container name").to.equal("c");

        const failingAdapter = {
            saveAndConnect: async () => {
                throw new Error("connect failed");
            },
        };
        expect(
            await localContainersHelpers.addContainerConnection(dockerProfile, failingAdapter),
        ).to.deep.equal({
            success: false,
            fullErrorText: "connect failed",
        });
    });

    for (const [name, factory] of [
        ["classic", classicContainerConnectAdapter],
        ["OE v2", oeV2ContainerConnectAdapter],
    ] as const) {
        test(`${name} wizard retries reuse the profile saved before a failed connect`, async () => {
            const savedIds = new Set<string>();
            const saveProfile = sandbox.stub().callsFake(async (profile) => {
                const saved = { ...profile, id: profile.id ?? uuid() };
                savedIds.add(saved.id);
                return saved;
            });
            const classicConnect = sandbox.stub();
            classicConnect.onFirstCall().rejects(new Error("connect failed"));
            classicConnect.onSecondCall().resolves();
            const commands = sandbox.stub(vscode.commands, "executeCommand");
            commands
                .withArgs("mssql.objectExplorerV2.connectProfileById")
                .onFirstCall()
                .resolves(false);
            commands
                .withArgs("mssql.objectExplorerV2.connectProfileById")
                .onSecondCall()
                .resolves(true);
            const owner = {
                connectionManager: {
                    connectionUI: { saveProfile },
                    createConnectionDetails: sandbox.stub().returns({ options: {} }),
                    getConnectionString: sandbox.stub().resolves("Server=127.0.0.1,1450"),
                },
                createObjectExplorerSession: classicConnect,
            } as unknown as MainController;
            const profile = {
                containerName: "retry-container",
                port: 1450,
                profileName: "retry",
                savePassword: false,
            } as lc.DockerConnectionProfile;
            const adapter = factory(owner);
            expect(
                (await localContainersHelpers.addContainerConnection(profile, adapter)).success,
            ).to.equal(false);
            expect(profile.id).to.be.a("string");
            const savedId = profile.id;
            expect(
                (await localContainersHelpers.addContainerConnection(profile, adapter)).success,
            ).to.equal(true);
            expect(saveProfile.secondCall.args[0].id).to.equal(savedId);
            expect(saveProfile.firstCall.args[0].server).to.equal("127.0.0.1,1450");
            expect(saveProfile.secondCall.args[0].server).to.equal("127.0.0.1,1450");
            expect(savedIds.size).to.equal(1);
            expect(profile.id).to.equal(savedId);
        });
    }

    test("addContainerConnection reports the final login error without exposing the password", async () => {
        const clock = sandbox.useFakeTimers();
        const mainController = sandbox.createStubInstance(MainController);
        const connectionManager = sandbox.createStubInstance(ConnectionManager);
        const connectionUI = sandbox.createStubInstance(ConnectionUI);
        sandbox.stub(mainController, "connectionManager").get(() => connectionManager);
        sandbox.stub(connectionManager, "connectionUI").get(() => connectionUI);
        const dockerProfile = {
            containerName: "container",
            port: 1433,
            password: "Example123!",
            profileName: "",
            savePassword: false,
        } as lc.DockerConnectionProfile;
        connectionManager.connect.rejects(
            new Error(`Login failed with password ${dockerProfile.password}`),
        );

        const pending = localContainersHelpers.addContainerConnection(
            dockerProfile,
            mainController,
        );
        await clock.tickAsync(
            containerConnectionRetryDelayMs * (Math.pow(2, containerConnectionMaxAttempts - 1) - 1),
        );

        expect(await pending).to.deep.equal({
            success: false,
            fullErrorText: "Login failed with password ******",
        });
        expect(connectionUI.saveProfile).not.to.have.been.called;
        expect(mainController.createObjectExplorerSession).not.to.have.been.called;
    });

    test("addContainerConnection redacts adapter errors and retains the saved profile for retry", async () => {
        const dockerProfile = {
            containerName: "container",
            port: 1433,
            password: "Example123!",
            profileName: "",
            savePassword: false,
        } as lc.DockerConnectionProfile;
        const adapter = {
            usesDataPlane: true,
            saveAndConnect: async (profile: IConnectionProfile) => {
                profile.id = "saved-container-profile";
                profile.password = "";
                throw new Error(`Login failed with password ${dockerProfile.password}`);
            },
        };

        expect(
            await localContainersHelpers.addContainerConnection(dockerProfile, adapter),
        ).to.deep.equal({
            success: false,
            fullErrorText: "Login failed with password ******",
        });
        expect(dockerProfile.id).to.equal("saved-container-profile");
    });

    test("sendLocalContainersCloseEventTelemetry sends telemetry event", async () => {
        const state = {
            currentDockerStep: 0,
            dockerSteps: [{ loadState: ApiStatus.Loaded }],
        } as lc.LocalContainersState;

        await localContainersHelpers.sendLocalContainersCloseEventTelemetry(state);

        expect(sendActionEvent).to.have.been.called;
    });

    test("updateLocalContainersState updates state", async () => {
        await localContainersHelpers.updateLocalContainersState(deploymentController, {} as any);

        expect(updateStateStub).to.have.been.calledOnce;
    });
});
