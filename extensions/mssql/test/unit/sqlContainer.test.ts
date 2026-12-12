/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { expect } from "chai";
import * as chai from "chai";
import sinonChai from "sinon-chai";
import * as sinon from "sinon";
import * as os from "os";
import * as sqlServerContainer from "../../src/deployment/sqlServerContainer";
import { LocalContainers } from "../../src/constants/locConstants";
import * as childProcess from "child_process";
import { Platform } from "../../src/constants/constants";
import { stubTelemetry } from "./utils";
import { ConnectionNode } from "../../src/objectExplorer/nodes/connectionNode";
import { ObjectExplorerService } from "../../src/objectExplorer/objectExplorerService";
import * as dockerodeClient from "../../src/docker/dockerodeClient";
import { PassThrough } from "stream";
import * as vscode from "vscode";
import * as containerEngine from "../../src/docker/containerEngine";
import { ContainerEngine } from "../../src/sharedInterfaces/azureSqlDatabase";
import { ContainerHostAdapter } from "../../src/docker/containerHostAdapter";
import { DockerStepOrder } from "../../src/sharedInterfaces/localContainers";

chai.use(sinonChai);

suite("SQL Server Container", () => {
    let sandbox: sinon.SinonSandbox;
    let node: ConnectionNode;
    let mockObjectExplorerService: ObjectExplorerService;
    let setLoadingUiForNodeStub: sinon.SinonStub;

    const createDockerClientMock = (
        overrides: Partial<{
            listContainers: sinon.SinonStub;
            createContainer: sinon.SinonStub;
            pull: sinon.SinonStub;
            getContainer: sinon.SinonStub;
            followProgress: sinon.SinonStub;
            demuxStream: sinon.SinonStub;
        }> = {},
    ) => ({
        listContainers: overrides.listContainers ?? sandbox.stub().resolves([]),
        createContainer: overrides.createContainer ?? sandbox.stub(),
        pull: overrides.pull ?? sandbox.stub(),
        getContainer: overrides.getContainer ?? sandbox.stub(),
        modem: {
            followProgress: overrides.followProgress ?? sandbox.stub(),
            demuxStream:
                overrides.demuxStream ??
                sandbox
                    .stub()
                    .callsFake(
                        (
                            _stream: NodeJS.ReadableStream,
                            stdout: NodeJS.WritableStream,
                            _stderr: NodeJS.WritableStream,
                        ) => {
                            const output = stdout as PassThrough;
                            queueMicrotask(() => output.end());
                        },
                    ),
        },
    });

    type SpawnProcessOptions = {
        stdoutOutput?: string;
        stderrOutput?: string;
        closeCode?: number;
        emitError?: Error;
        includePipe?: boolean;
        includeStdin?: boolean;
        dataDelayMs?: number;
        closeDelayMs?: number;
    };

    const createSpawnProcess = (options: SpawnProcessOptions = {}) => {
        const {
            stdoutOutput = "",
            stderrOutput = "",
            closeCode,
            emitError,
            includePipe = false,
            includeStdin = false,
            dataDelayMs = 0,
            closeDelayMs = 5,
        } = options;

        const stdout = {
            on: sinon.stub().callsFake((event, callback) => {
                if (event === "data") {
                    setTimeout(() => callback(stdoutOutput), dataDelayMs);
                }
            }),
            ...(includePipe ? { pipe: sinon.stub() } : {}),
        };

        const stderr = {
            on: sinon.stub().callsFake((event, callback) => {
                if (event === "data") {
                    setTimeout(() => callback(stderrOutput), dataDelayMs);
                }
            }),
        };

        return {
            stdout,
            stderr,
            ...(includeStdin ? { stdin: { end: sinon.stub() } } : {}),
            on: sinon.stub().callsFake((event, callback) => {
                if (event === "close" && closeCode !== undefined) {
                    setTimeout(() => callback(closeCode), closeDelayMs);
                }
                if (event === "error" && emitError) {
                    setTimeout(() => callback(emitError), dataDelayMs);
                }
            }),
        } as unknown as ReturnType<typeof childProcess.spawn>;
    };

    const createSpawnSuccessProcess = (
        stdoutOutput: string = "",
        options: Omit<SpawnProcessOptions, "stdoutOutput" | "closeCode" | "emitError"> = {},
    ) => createSpawnProcess({ stdoutOutput, closeCode: 0, ...options });

    setup(async () => {
        sandbox = sinon.createSandbox();
        node = {
            connectionProfile: {
                containerName: "testContainer",
                savePassword: true,
            },
            loadingLabel: "",
        } as unknown as ConnectionNode;

        setLoadingUiForNodeStub = sandbox.stub();
        mockObjectExplorerService = {
            _refreshCallback: sandbox.stub(),
            setLoadingUiForNode: setLoadingUiForNodeStub,
            removeNode: sandbox.stub(),
        } as unknown as ObjectExplorerService;
    });

    teardown(() => {
        sandbox.restore();
    });

    for (const [engine, executable] of [
        [ContainerEngine.Podman, "podman"],
        [ContainerEngine.Containerd, "nerdctl"],
        [ContainerEngine.AppleContainer, "container"],
        [ContainerEngine.WslContainer, "wslc"],
    ] as const) {
        test(`provisions a SQL Server container with ${engine} without Docker`, async () => {
            const execute = sandbox
                .stub(containerEngine, "executeContainerEngineCommand")
                .resolves({ stdout: "SQL Server is now ready for client connections", stderr: "" });
            const docker = sandbox.stub(dockerodeClient, "getDockerodeClient").throws();
            const steps = sqlServerContainer.initializeDockerSteps(engine);
            const password = "TestOnly!123";
            const image = "mcr.microsoft.com/mssql/server:2022-latest";

            expect(await steps[DockerStepOrder.pullImage].stepAction("2022")).to.deep.equal({
                success: true,
            });
            expect(
                await steps[DockerStepOrder.startContainer].stepAction(
                    "sql-test",
                    password,
                    "2022",
                    "sql-host",
                    1450,
                ),
            ).to.deep.equal({ success: true, port: 1450 });
            expect(
                await steps[DockerStepOrder.checkContainer].stepAction("sql-test"),
            ).to.deep.equal({
                success: true,
            });

            expect(execute).to.have.been.calledWith(
                {
                    executable,
                    args: [
                        ...(engine === ContainerEngine.AppleContainer
                            ? ["image", "pull"]
                            : ["pull"]),
                        ...(engine === ContainerEngine.WslContainer
                            ? []
                            : ["--platform", "linux/amd64"]),
                        image,
                    ],
                },
                600_000,
            );
            expect(execute).to.have.been.calledWith(
                {
                    executable,
                    args: [
                        "run",
                        engine === ContainerEngine.AppleContainer ? "--detach" : "-d",
                        "--name",
                        "sql-test",
                        "-e",
                        "ACCEPT_EULA=Y",
                        "-e",
                        "MSSQL_SA_PASSWORD",
                        "-p",
                        "1450:1433",
                        "--hostname",
                        "sql-host",
                        ...(engine === ContainerEngine.WslContainer
                            ? []
                            : ["--platform", "linux/amd64"]),
                        ...(engine === ContainerEngine.AppleContainer ? ["--memory", "4g"] : []),
                        image,
                    ],
                    env: { MSSQL_SA_PASSWORD: password },
                },
                120_000,
            );
            expect(execute).to.have.been.calledWith(
                {
                    executable,
                    args: [
                        ...(engine === ContainerEngine.WslContainer ? ["container"] : []),
                        "logs",
                        "sql-test",
                    ],
                },
                sinon.match.number,
            );
            expect(docker).not.to.have.been.called;
        });
    }

    test("reports an engine pull failure without falling back to Docker", async () => {
        sandbox
            .stub(containerEngine, "executeContainerEngineCommand")
            .rejects(new Error("Engine unavailable"));
        const docker = sandbox.stub(dockerodeClient, "getDockerodeClient").throws();

        expect(
            await sqlServerContainer.pullSqlServerContainerImage("2025", ContainerEngine.Podman),
        ).to.deep.equal({
            success: false,
            error: LocalContainers.pullSqlServerContainerImageError,
            fullErrorText: "Engine unavailable",
        });
        expect(docker).not.to.have.been.called;
    });

    test("redacts passwords from engine creation failures", async () => {
        const password = "TestOnly!123";
        sandbox
            .stub(containerEngine, "executeContainerEngineCommand")
            .rejects(new Error(`Failed with ${password}`));
        expect(
            await sqlServerContainer.startSqlServerDockerContainer(
                "sql-test",
                password,
                "2025",
                "",
                1433,
                ContainerEngine.Podman,
            ),
        ).to.deep.equal({
            success: false,
            error: LocalContainers.startSqlServerContainerError,
            port: undefined,
            fullErrorText: "Failed with ******",
        });
    });

    test("waits for the selected engine's SQL Server readiness message", async () => {
        const clock = sandbox.useFakeTimers();
        const execute = sandbox.stub(containerEngine, "executeContainerEngineCommand");
        execute.onFirstCall().resolves({ stdout: "Starting SQL Server", stderr: "" });
        execute
            .onSecondCall()
            .resolves({ stdout: "", stderr: "SQL Server is now ready for client connections" });
        const pending = sqlServerContainer.checkIfSqlServerContainerIsReadyForConnections(
            "sql-test",
            undefined,
            ContainerEngine.Containerd,
        );
        await clock.tickAsync(2_000);
        expect(await pending).to.deep.equal({ success: true });
    });

    test("reports selected engine readiness failures with their details", async () => {
        sandbox
            .stub(containerEngine, "executeContainerEngineCommand")
            .rejects(new Error("Container not found"));
        expect(
            await sqlServerContainer.checkIfSqlServerContainerIsReadyForConnections(
                "sql-test",
                undefined,
                ContainerEngine.Podman,
            ),
        ).to.deep.equal({
            success: false,
            error: LocalContainers.containerFailedToStartWithinTimeout,
            fullErrorText: "Container not found",
        });
    });

    test("reconnect starts the saved engine rather than invoking Docker", async () => {
        node.connectionProfile.containerEngine = ContainerEngine.WslContainer;
        const start = sandbox.stub(containerEngine, "startContainer").resolves();
        const docker = sandbox.stub(dockerodeClient, "getDockerodeClient");

        expect(
            await sqlServerContainer.restartSqlServerContainer(
                "testContainer",
                node,
                mockObjectExplorerService,
            ),
        ).to.be.true;
        expect(start).to.have.been.calledWith(
            ContainerEngine.WslContainer,
            "testContainer",
            sinon.match.instanceOf(AbortSignal),
        );
        expect(docker).not.to.have.been.called;
    });

    test("adapter startup uses its saved engine and reports progress without Docker discovery", async () => {
        const host: ContainerHostAdapter = {
            containerEngine: ContainerEngine.Podman,
            setStatus: sandbox.stub().resolves(),
            showError: sandbox.stub(),
            onContainerMissing: sandbox.stub().resolves(),
        };
        const start = sandbox.stub(containerEngine, "startContainer").resolves();
        const docker = sandbox.stub(dockerodeClient, "getDockerodeClient");

        expect(await sqlServerContainer.restartSqlServerContainer("testContainer", host)).to.be
            .true;
        expect(start).to.have.been.calledWith(
            ContainerEngine.Podman,
            "testContainer",
            sinon.match.instanceOf(AbortSignal),
        );
        expect(host.setStatus).to.have.been.calledWith(
            LocalContainers.startingContainerLoadingLabel,
        );
        expect(host.showError).not.to.have.been.called;
        expect(docker).not.to.have.been.called;
    });

    test("adapter cancellation aborts the saved-engine startup and ignores a late success", async () => {
        const host: ContainerHostAdapter = {
            containerEngine: ContainerEngine.Podman,
            setStatus: sandbox.stub().resolves(),
            showError: sandbox.stub(),
            onContainerMissing: sandbox.stub().resolves(),
        };
        const cancellation = new vscode.CancellationTokenSource();
        const entered = Promise.withResolvers<AbortSignal>();
        const completed = Promise.withResolvers<void>();
        sandbox
            .stub(containerEngine, "startContainer")
            .callsFake(async (_engine, _name, signal) => {
                entered.resolve(signal!);
                await completed.promise;
            });
        const docker = sandbox.stub(dockerodeClient, "getDockerodeClient");
        try {
            const result = sqlServerContainer.restartSqlServerContainer(
                "testContainer",
                host,
                undefined,
                cancellation.token,
            );
            const signal = await entered.promise;
            cancellation.cancel();
            expect(signal.aborted).to.be.true;
            completed.resolve();
            expect(await result).to.equal(undefined);
            expect(host.showError).not.to.have.been.called;
            expect(docker).not.to.have.been.called;
        } finally {
            completed.resolve();
            cancellation.dispose();
        }
    });

    test("initializeDockerSteps: should return correct Docker deployment steps", async () => {
        const steps = sqlServerContainer.initializeDockerSteps();

        expect(steps.length, "Should return 7 steps").to.equal(7);

        expect(steps[0].headerText).to.equal(LocalContainers.dockerInstallHeader);
        expect(steps[0].bodyText).to.equal(LocalContainers.dockerInstallBody);
        expect(steps[0].errorLink).to.equal("https://www.docker.com/products/docker-desktop/");
        expect(steps[0].errorLinkText).to.equal(LocalContainers.installDocker);
        expect(typeof steps[0].stepAction, "stepAction should be a function").to.equal("function");

        expect(steps[1].headerText).to.equal(LocalContainers.startDockerHeader);
        expect(steps[1].bodyText).to.equal(LocalContainers.startDockerBody);
        expect(typeof steps[1].stepAction).to.equal("function");

        expect(steps[2].headerText).to.equal(LocalContainers.startDockerEngineHeader);
        expect(steps[2].bodyText).to.equal(LocalContainers.startDockerEngineBody);
        expect(typeof steps[2].stepAction).to.equal("function");

        expect(steps[3].headerText).to.equal(LocalContainers.pullImageHeader);
        expect(steps[3].bodyText).to.equal(LocalContainers.pullImageBody);
        expect(steps[3].argNames).to.deep.equal(["version"]);
        expect(typeof steps[3].stepAction).to.equal("function");

        expect(steps[4].headerText).to.equal(LocalContainers.creatingContainerHeader);
        expect(steps[4].bodyText).to.equal(LocalContainers.creatingContainerBody);
        expect(steps[4].argNames).to.deep.equal([
            "containerName",
            "password",
            "version",
            "hostname",
            "port",
        ]);
        expect(typeof steps[4].stepAction).to.equal("function");

        expect(steps[5].headerText).to.equal(LocalContainers.settingUpContainerHeader);
        expect(steps[5].bodyText).to.equal(LocalContainers.settingUpContainerBody);
        expect(steps[5].argNames).to.deep.equal(["containerName"]);
        expect(typeof steps[5].stepAction).to.equal("function");

        expect(steps[6].headerText).to.equal(LocalContainers.connectingToContainerHeader);
        expect(steps[6].bodyText).to.equal(LocalContainers.connectingToContainerBody);
        expect(steps[6].stepAction).to.equal(undefined);
    });

    test("validateSqlServerPassword: should validate password complexity and length", () => {
        // Too short
        const shortResult = sqlServerContainer.validateSqlServerPassword("<0>");
        expect(shortResult, "Should return length error").to.equal(
            LocalContainers.passwordLengthError,
        );

        // Too long
        const longResult = sqlServerContainer.validateSqlServerPassword("<0>".repeat(129));
        expect(longResult, "Should return length error").to.equal(
            LocalContainers.passwordLengthError,
        );

        // Valid length but not enough complexity (only lowercase)
        const lowComplexityResult = sqlServerContainer.validateSqlServerPassword("<placeholder>");
        expect(lowComplexityResult, "Should return complexity error").to.equal(
            LocalContainers.passwordComplexityError,
        );

        // Valid: meets 3 categories (uppercase, lowercase, number)
        const result1 = sqlServerContainer.validateSqlServerPassword("Placeholder1");
        expect(result1, "Should return empty string for valid password").to.equal("");

        // Valid: meets 4 categories (uppercase, lowercase, number, special char)
        const result2 = sqlServerContainer.validateSqlServerPassword("<Placeholder1>");
        expect(result2, "Should return empty string for valid password").to.equal("");

        // Only 2 categories (lowercase and digit)
        const invalidCategoryResult = sqlServerContainer.validateSqlServerPassword("<hidden>");
        expect(invalidCategoryResult, "Should return complexity error").to.equal(
            LocalContainers.passwordComplexityError,
        );
    });

    test("startSqlServerDockerContainer: success and failure cases", async () => {
        const containerName = "testContainer";
        const version = "2019";
        const hostname = "localhost";
        const port = 1433;
        const startStub = sandbox.stub().resolves();
        const createContainerStub = sandbox.stub().resolves({ start: startStub });
        const dockerClientMock = createDockerClientMock({
            createContainer: createContainerStub,
        });
        sandbox
            .stub(dockerodeClient, "getDockerodeClient")
            .returns(
                dockerClientMock as unknown as ReturnType<
                    typeof dockerodeClient.getDockerodeClient
                >,
            );

        const resultSuccess = await sqlServerContainer.startSqlServerDockerContainer(
            containerName,
            "Xf9!uDq7@LmB2#cV",
            version,
            hostname,
            port,
        );

        expect(createContainerStub).to.have.been.calledOnce;
        expect(startStub).to.have.been.calledOnce;
        expect(resultSuccess).to.deep.equal({
            success: true,
            port,
        });

        // Failure case: spawn returns failing process
        createContainerStub.resetHistory();
        createContainerStub.rejects(new Error(LocalContainers.startSqlServerContainerError));

        const resultFailure = await sqlServerContainer.startSqlServerDockerContainer(
            containerName,
            "Xf9!uDq7@LmB2#cV",
            version,
            hostname,
            port,
        );

        expect(createContainerStub).to.have.been.calledOnce;
        expect(resultFailure.success).to.equal(false);
        expect(resultFailure.error).to.equal(LocalContainers.startSqlServerContainerError);
        expect(resultFailure.fullErrorText).to.equal(LocalContainers.startSqlServerContainerError);
        expect(resultFailure.port).to.equal(undefined);
    });

    test("restartContainer: should restart the container and return success or error", async () => {
        // Stub platform and dependent modules
        sandbox.stub(os, "platform").returns(Platform.Linux);
        const spawnStub = sandbox.stub(childProcess, "spawn");
        // Stub telemetry method
        const { sendActionEvent } = stubTelemetry(sandbox);
        const containerName = "testContainer";

        const listContainersStub = sandbox.stub();
        const inspectStub = sandbox.stub();
        const startStub = sandbox.stub().resolves();
        const logsStub = sandbox.stub();

        const rawLogsStream = new PassThrough();
        logsStub.resolves(rawLogsStream);
        const containerStub = {
            inspect: inspectStub,
            start: startStub,
            logs: logsStub,
        };
        const getContainerStub = sandbox.stub().returns(containerStub);

        const demuxStreamStub = sandbox
            .stub()
            .callsFake(
                (
                    _stream: NodeJS.ReadableStream,
                    stdout: NodeJS.WritableStream,
                    _stderr: NodeJS.WritableStream,
                ) => {
                    const output = stdout as PassThrough;
                    queueMicrotask(() => {
                        output.write("SQL Server is now ready ");
                        output.end("for client connections");
                    });
                },
            );

        const dockerClientMock = createDockerClientMock({
            listContainers: listContainersStub,
            getContainer: getContainerStub,
            demuxStream: demuxStreamStub,
        });
        sandbox
            .stub(dockerodeClient, "getDockerodeClient")
            .returns(
                dockerClientMock as unknown as ReturnType<
                    typeof dockerodeClient.getDockerodeClient
                >,
            );

        spawnStub.callsFake((command: string, args?: ReadonlyArray<string>) => {
            if (command === "docker" && args?.[0] === "info") {
                return createSpawnSuccessProcess("Docker is running");
            }

            return createSpawnSuccessProcess("");
        });

        // Case 1: Container is already running, should return success
        listContainersStub
            .onCall(0)
            .resolves([{ Id: "container-id", Names: [`/${containerName}`] }]); // checkContainerExists
        listContainersStub
            .onCall(1)
            .resolves([{ Id: "container-id", Names: [`/${containerName}`] }]); // isDockerContainerRunning
        inspectStub.onFirstCall().resolves({
            State: { Running: true, StartedAt: new Date().toISOString() },
        });

        let result = await sqlServerContainer.restartSqlServerContainer(
            containerName,
            node,
            mockObjectExplorerService,
        );
        expect(result, "Should return success when container is already running").to.be.true;
        listContainersStub.resetHistory();
        inspectStub.resetHistory();

        // Case 2: Container is not running, should restart, send telemetry, and return success
        listContainersStub
            .onCall(0)
            .resolves([{ Id: "container-id", Names: [`/${containerName}`] }]); // checkContainerExists
        listContainersStub
            .onCall(1)
            .resolves([{ Id: "container-id", Names: [`/${containerName}`] }]); // isDockerContainerRunning
        listContainersStub
            .onCall(2)
            .resolves([{ Id: "container-id", Names: [`/${containerName}`] }]); // restart
        listContainersStub
            .onCall(3)
            .resolves([{ Id: "container-id", Names: [`/${containerName}`] }]); // readiness
        inspectStub.onFirstCall().resolves({ State: { Running: false } });
        inspectStub.onSecondCall().resolves({ State: { StartedAt: new Date().toISOString() } });

        result = await sqlServerContainer.restartSqlServerContainer(
            containerName,
            node,
            mockObjectExplorerService,
        );
        expect(result, "Should return success when container is restarted successfully").to.be.true;
        expect(sendActionEvent).to.have.been.calledThrice;
        expect(startStub).to.have.been.calledOnce;
        expect(logsStub).to.have.been.calledOnce;
    });

    test("restartContainer: cancels while waiting for the container to start", async () => {
        sandbox.stub(os, "platform").returns(Platform.Linux);
        sandbox.stub(childProcess, "spawn").returns(createSpawnSuccessProcess("Docker is running"));
        stubTelemetry(sandbox);
        const containerName = "testContainer";
        const listContainersStub = sandbox.stub();
        listContainersStub
            .onCall(0)
            .resolves([{ Id: "container-id", Names: [`/${containerName}`] }]);
        listContainersStub
            .onCall(1)
            .resolves([{ Id: "container-id", Names: [`/${containerName}`] }]);
        listContainersStub
            .onCall(2)
            .resolves([{ Id: "container-id", Names: [`/${containerName}`] }]);
        const startStub = sandbox.stub().returns(new Promise<void>(() => undefined));
        const getContainerStub = sandbox.stub().returns({
            inspect: sandbox.stub().resolves({ State: { Running: false } }),
            start: startStub,
        });
        const dockerClientMock = createDockerClientMock({
            listContainers: listContainersStub,
            getContainer: getContainerStub,
        });
        sandbox
            .stub(dockerodeClient, "getDockerodeClient")
            .returns(
                dockerClientMock as unknown as ReturnType<
                    typeof dockerodeClient.getDockerodeClient
                >,
            );
        const clock = sandbox.useFakeTimers({ shouldClearNativeTimers: true });

        const restartPromise = sqlServerContainer.restartSqlServerContainer(
            containerName,
            node,
            mockObjectExplorerService,
        );
        await clock.tickAsync(10);
        const cancellationTokenSource = setLoadingUiForNodeStub.lastCall
            .args[1] as vscode.CancellationTokenSource;
        expect(cancellationTokenSource).to.not.equal(undefined);
        cancellationTokenSource.cancel();

        expect(await restartPromise).to.equal(undefined);
        expect(startStub).to.have.been.calledOnce;
    });

    test("checkIfContainerIsReadyForConnections: should return true if container is ready, false otherwise", async () => {
        const rawLogsStream = new PassThrough();
        const logsStub = sandbox.stub().resolves(rawLogsStream);
        const listContainersStub = sandbox.stub().resolves([{ Id: "container-id" }]);
        const inspectStub = sandbox
            .stub()
            .resolves({ State: { StartedAt: new Date().toISOString() } });
        const getContainerStub = sandbox.stub().returns({
            inspect: inspectStub,
            logs: logsStub,
        });
        const demuxStreamStub = sandbox
            .stub()
            .callsFake(
                (
                    _stream: NodeJS.ReadableStream,
                    stdout: NodeJS.WritableStream,
                    _stderr: NodeJS.WritableStream,
                ) => {
                    const output = stdout as PassThrough;
                    queueMicrotask(() => {
                        output.write("SQL Server is now ready ");
                        output.end("for client connections");
                    });
                },
            );

        const dockerClientMock = createDockerClientMock({
            listContainers: listContainersStub,
            getContainer: getContainerStub,
            demuxStream: demuxStreamStub,
        });
        sandbox
            .stub(dockerodeClient, "getDockerodeClient")
            .returns(
                dockerClientMock as unknown as ReturnType<
                    typeof dockerodeClient.getDockerodeClient
                >,
            );

        let result =
            await sqlServerContainer.checkIfSqlServerContainerIsReadyForConnections(
                "testContainer",
            );
        expect(result.success, "Should return success when container is ready for connections").to
            .be.true;
        expect(inspectStub).to.have.been.calledOnce;
        expect(logsStub).to.have.been.calledOnce;
    });

    test("checkIfContainerIsReadyForConnections: cancels an in-flight readiness check", async () => {
        const rawLogsStream = new PassThrough();
        const logsStub = sandbox.stub().resolves(rawLogsStream);
        const listContainersStub = sandbox.stub().resolves([{ Id: "container-id" }]);
        const inspectStub = sandbox
            .stub()
            .resolves({ State: { StartedAt: new Date().toISOString() } });
        const getContainerStub = sandbox.stub().returns({
            inspect: inspectStub,
            logs: logsStub,
        });
        const dockerClientMock = createDockerClientMock({
            listContainers: listContainersStub,
            getContainer: getContainerStub,
            demuxStream: sandbox.stub(),
        });
        sandbox
            .stub(dockerodeClient, "getDockerodeClient")
            .returns(
                dockerClientMock as unknown as ReturnType<
                    typeof dockerodeClient.getDockerodeClient
                >,
            );
        const cancellationTokenSource = new vscode.CancellationTokenSource();

        const readinessPromise = sqlServerContainer.checkIfSqlServerContainerIsReadyForConnections(
            "testContainer",
            cancellationTokenSource.token,
        );
        await new Promise<void>((resolve) => setImmediate(resolve));
        cancellationTokenSource.cancel();

        expect(await readinessPromise).to.deep.equal({ success: false, canceled: true });
        expect(rawLogsStream.destroyed).to.be.true;
        cancellationTokenSource.dispose();
    });

    test("pullSqlServerContainerImage: should pull the container image from the docker registry", async () => {
        const followProgressStub = sandbox
            .stub()
            .callsFake(
                (
                    _stream: NodeJS.ReadableStream,
                    callback: (error: Error | null, result: unknown[]) => void,
                ) => callback(undefined, []),
            );
        const pullStub = sandbox.stub().resolves(new PassThrough());
        const dockerClientMock = createDockerClientMock({
            pull: pullStub,
            followProgress: followProgressStub,
        });
        sandbox
            .stub(dockerodeClient, "getDockerodeClient")
            .returns(
                dockerClientMock as unknown as ReturnType<
                    typeof dockerodeClient.getDockerodeClient
                >,
            );

        let result = await sqlServerContainer.pullSqlServerContainerImage("2025");
        expect(pullStub).to.have.been.calledOnce;

        expect(result.success).to.be.true;
    });
});
