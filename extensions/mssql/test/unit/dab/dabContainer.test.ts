/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { expect } from "chai";
import * as chai from "chai";
import sinonChai from "sinon-chai";
import * as sinon from "sinon";
import * as os from "os";
import * as dabContainer from "../../../src/dab/dabContainer";
import * as dockerodeClient from "../../../src/docker/dockerodeClient";
import { Dab } from "../../../src/sharedInterfaces/dab";
import { PassThrough, Readable } from "stream";
import * as tar from "tar";
import * as fs from "fs";
import * as path from "path";
import Dockerode = require("dockerode");

chai.use(sinonChai);

suite("DAB Container", () => {
    let sandbox: sinon.SinonSandbox;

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

    setup(async () => {
        sandbox = sinon.createSandbox();
    });

    teardown(() => {
        sandbox.restore();
    });

    test("pullDabContainerImage: should pull the DAB container image from the docker registry", async () => {
        const followProgressStub = sandbox
            .stub()
            .callsFake(
                (
                    _stream: NodeJS.ReadableStream,
                    callback: (error: Error | null, result: unknown[]) => void,
                ) => callback(null, []),
            );
        const pullStub = sandbox.stub().resolves(new PassThrough());
        const dockerClientMock = createDockerClientMock({
            pull: pullStub,
            followProgress: followProgressStub,
        });
        sandbox.stub(dockerodeClient, "getDockerodeClient").returns(dockerClientMock as any);

        const result = await dabContainer.pullDabContainerImage();
        expect(pullStub).to.have.been.calledOnce;
        expect(result.success).to.be.true;

        // Verify platform is passed to pull for cross-platform compatibility (DAB only publishes linux/amd64)
        const pullArgs = pullStub.firstCall.args;
        expect(pullArgs[1]).to.have.property("platform", Dab.DAB_CONTAINER_PLATFORM);
    });

    test("pullDabContainerImage: should return error when pull fails", async () => {
        const pullStub = sandbox.stub().rejects(new Error("Network error"));
        const dockerClientMock = createDockerClientMock({
            pull: pullStub,
        });
        sandbox.stub(dockerodeClient, "getDockerodeClient").returns(dockerClientMock as any);

        const result = await dabContainer.pullDabContainerImage();
        expect(result.success).to.be.false;
        expect(result.error).to.include("Failed to pull DAB container image");
        expect(result.fullErrorText).to.include("Network error");
    });

    test("startDabDockerContainer: should start a DAB container successfully", async () => {
        const startStub = sandbox.stub().resolves();
        const archivedFiles = new Map<string, string>();
        const putArchiveStub = sandbox.stub().callsFake(async (stream: Readable) => {
            expect(stream).to.be.instanceOf(Readable);
            await tar.list({
                input: stream,
                onEntry: async (entry) => {
                    archivedFiles.set(entry.path, await entry.text());
                },
            });
        });
        const createContainerStub = sandbox.stub().resolves({
            start: startStub,
            putArchive: putArchiveStub,
        });
        const dockerClientMock = createDockerClientMock({
            createContainer: createContainerStub,
        });
        sandbox.stub(dockerodeClient, "getDockerodeClient").returns(dockerClientMock as any);

        // Create a real temp file since tar.create is non-configurable and can't be stubbed
        const { configFilePath, tempDir } = createTempFile();

        try {
            const result = await dabContainer.startDabDockerContainer(
                "test-dab-container",
                5000,
                configFilePath,
            );

            expect(createContainerStub).to.have.been.calledOnce;
            expect(putArchiveStub).to.have.been.calledOnce;
            expect(startStub).to.have.been.calledOnce;
            expect(result.success).to.be.true;
            expect(result.port).to.equal(5000);
            expect([...archivedFiles]).to.deep.equal([
                ["dab-config.json", JSON.stringify({ test: true })],
            ]);
            expect(putArchiveStub).to.have.been.calledWith(sinon.match.instanceOf(Readable), {
                path: "/App",
            });

            // Verify the container creation options
            const createOptions = createContainerStub.firstCall.args[0];
            expect(createOptions.name).to.equal("test-dab-container");
            expect(createOptions.Cmd).to.deep.equal(["--ConfigFileName", "/App/dab-config.json"]);
            expect(createOptions.HostConfig.PortBindings).to.deep.equal({
                "5000/tcp": [{ HostIp: "127.0.0.1", HostPort: "5000" }],
            });
        } finally {
            // Cleanup temp files
            fs.unlinkSync(configFilePath);
            fs.rmdirSync(tempDir);
        }
    });

    test("startDabDockerContainer: should return error when container creation fails", async () => {
        const createContainerStub = sandbox.stub().rejects(new Error("Container creation failed"));
        const dockerClientMock = createDockerClientMock({
            createContainer: createContainerStub,
        });
        sandbox.stub(dockerodeClient, "getDockerodeClient").returns(dockerClientMock as any);

        // Create a real temp file since tar.create is non-configurable and can't be stubbed
        const { configFilePath, tempDir } = createTempFile();

        try {
            const result = await dabContainer.startDabDockerContainer(
                "test-dab-container",
                5000,
                configFilePath,
            );

            expect(result.success).to.be.false;
            expect(result.error).to.include("Failed to start DAB container");
            expect(result.fullErrorText).to.include("Container creation failed");
        } finally {
            // Cleanup temp files
            fs.unlinkSync(configFilePath);
            fs.rmdirSync(tempDir);
        }
    });

    test("startDabDockerContainer: should not start when the config cannot be archived", async () => {
        const client = sandbox.createStubInstance(Dockerode);
        const container = new Dockerode().getContainer("test-dab-container");
        const startStub = sandbox.stub(container, "start").resolves();
        const removeStub = sandbox.stub(container, "remove").resolves();
        client.createContainer.resolves(container);
        sandbox.stub(container, "putArchive").callsFake(async (stream: Readable) => {
            await tar.list({ input: stream });
            return new PassThrough();
        });
        sandbox.stub(dockerodeClient, "getDockerodeClient").returns(client);
        const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "dab-missing-config-"));

        try {
            const result = await dabContainer.startDabDockerContainer(
                "test-dab-container",
                5000,
                path.join(tempDir, "dab-config.json"),
            );

            expect(result.success).to.be.false;
            expect(result.fullErrorText).to.include("ENOENT");
            expect(startStub).not.to.have.been.called;
            expect(removeStub).to.have.been.calledOnceWith({ force: true });
        } finally {
            fs.rmdirSync(tempDir);
        }
    });

    test("startDabDockerContainer: should return full error text when start fails", async () => {
        const startStub = sandbox.stub().rejects(new Error("Container exited immediately"));
        const putArchiveStub = sandbox.stub().callsFake((stream: NodeJS.ReadableStream) => {
            return new Promise<void>((resolve) => {
                stream.on("end", resolve);
                stream.on("error", resolve);
                stream.resume();
            });
        });
        const removeStub = sandbox.stub().resolves();
        const createContainerStub = sandbox.stub().resolves({
            start: startStub,
            putArchive: putArchiveStub,
            remove: removeStub,
        });
        const dockerClientMock = createDockerClientMock({
            createContainer: createContainerStub,
        });
        sandbox.stub(dockerodeClient, "getDockerodeClient").returns(dockerClientMock as any);

        const { configFilePath, tempDir } = createTempFile();

        try {
            const result = await dabContainer.startDabDockerContainer(
                "test-dab-container",
                5000,
                configFilePath,
            );

            expect(result.success).to.be.false;
            expect(result.error).to.include("Failed to start DAB container");
            expect(result.fullErrorText).to.equal("Container exited immediately");
            expect(removeStub).to.have.been.calledOnceWith({ force: true });
        } finally {
            fs.unlinkSync(configFilePath);
            fs.rmdirSync(tempDir);
        }
    });

    test("checkIfDabContainerIsReady: should return success when container responds", async () => {
        // Mock fetch to return successful response
        const originalFetch = global.fetch;
        global.fetch = sandbox.stub().resolves({
            status: 200,
        } as Response);

        const result = await dabContainer.checkIfDabContainerIsReady("test-dab-container", 5000);

        expect(result.success).to.be.true;
        expect(result.port).to.equal(5000);

        // Restore original fetch
        global.fetch = originalFetch;
    });

    test("checkIfDabContainerIsReady: should handle various HTTP status codes", async () => {
        // Mock fetch to return 404 (which is still considered "running")
        const originalFetch = global.fetch;
        global.fetch = sandbox.stub().resolves({
            status: 404,
        } as Response);

        const result = await dabContainer.checkIfDabContainerIsReady("test-dab-container", 5000);

        expect(result.success).to.be.true;

        // Restore original fetch
        global.fetch = originalFetch;
    });

    test("checkIfDabContainerIsReady: should succeed while buffering streamed logs internally", async () => {
        const originalFetch = global.fetch;
        global.fetch = sandbox.stub().resolves({
            status: 200,
        } as Response);

        const rawLogsStream = new PassThrough();
        const logsStub = sandbox.stub().resolves(rawLogsStream);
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
                        output.write("startup log");
                        output.end();
                    });
                },
            );
        const dockerClientMock = createDockerClientMock({
            listContainers: sandbox.stub().resolves([{ Id: "container-id" }]),
            getContainer: sandbox.stub().returns({
                logs: logsStub,
            }),
            demuxStream: demuxStreamStub,
        });
        sandbox.stub(dockerodeClient, "getDockerodeClient").returns(dockerClientMock as any);

        const result = await dabContainer.checkIfDabContainerIsReady("test-dab-container", 5000);

        expect(result.success).to.be.true;
        expect(result.containerLogs).to.be.undefined;

        global.fetch = originalFetch;
    });

    test("checkIfDabContainerIsReady: should wait as long as the caller asks", async () => {
        const clock = sandbox.useFakeTimers();
        const originalFetch = global.fetch;
        global.fetch = sandbox.stub().rejects(new Error("Connection refused"));
        const dockerClientMock = createDockerClientMock({
            listContainers: sandbox.stub().resolves([]),
        });
        sandbox.stub(dockerodeClient, "getDockerodeClient").returns(dockerClientMock as any);

        let settled = false;
        const resultPromise = dabContainer
            .checkIfDabContainerIsReady("test-dab-container", 5000, 3 * 60_000)
            .finally(() => (settled = true));

        // A large config takes longer to load than the default minute.
        await clock.tickAsync(61_000);
        expect(settled, "still waiting after the default minute").to.be.false;

        await clock.tickAsync(2 * 60_000);
        const result = await resultPromise;

        expect(result.success).to.be.false;
        expect(result.error).to.include("timeout period");

        global.fetch = originalFetch;
    });

    test("checkIfDabContainerIsReady: should return timeout with buffered logs", async () => {
        const clock = sandbox.useFakeTimers();
        const originalFetch = global.fetch;
        global.fetch = sandbox.stub().rejects(new Error("Connection refused"));

        const rawLogsStream = new PassThrough();
        const logsStub = sandbox.stub().resolves(rawLogsStream);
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
                        output.write("still starting");
                    });
                },
            );
        const dockerClientMock = createDockerClientMock({
            listContainers: sandbox.stub().resolves([{ Id: "container-id" }]),
            getContainer: sandbox.stub().returns({
                logs: logsStub,
            }),
            demuxStream: demuxStreamStub,
        });
        sandbox.stub(dockerodeClient, "getDockerodeClient").returns(dockerClientMock as any);

        const resultPromise = dabContainer.checkIfDabContainerIsReady("test-dab-container", 5000);

        await clock.tickAsync(61_000);
        const result = await resultPromise;

        expect(result.success).to.be.false;
        expect(result.error).to.include("timeout period");
        expect(result.containerLogs).to.equal("still starting");

        global.fetch = originalFetch;
    });

    test("stopAndRemoveDabContainer: should stop and remove a DAB container successfully", async () => {
        const stopStub = sandbox.stub().resolves();
        const removeStub = sandbox.stub().resolves();
        const listContainersStub = sandbox.stub().resolves([{ Id: "container-id" }]);
        const dockerClientMock = createDockerClientMock({
            listContainers: listContainersStub,
            getContainer: sandbox.stub().returns({
                stop: stopStub,
                remove: removeStub,
            }),
        });
        sandbox.stub(dockerodeClient, "getDockerodeClient").returns(dockerClientMock as any);

        const result = await dabContainer.stopAndRemoveDabContainer("test-dab-container");

        expect(stopStub).to.have.been.calledOnce;
        expect(removeStub).to.have.been.calledOnce;
        expect(result.success).to.be.true;
    });

    test("stopAndRemoveDabContainer: should return success if container does not exist", async () => {
        const listContainersStub = sandbox.stub().resolves([]);
        const dockerClientMock = createDockerClientMock({
            listContainers: listContainersStub,
        });
        sandbox.stub(dockerodeClient, "getDockerodeClient").returns(dockerClientMock as any);

        const result = await dabContainer.stopAndRemoveDabContainer("nonexistent-container");

        expect(result.success).to.be.true;
    });

    test("stopAndRemoveDabContainer: should handle already stopped container", async () => {
        const stopStub = sandbox.stub().rejects(new Error("Container already stopped"));
        const removeStub = sandbox.stub().resolves();
        const listContainersStub = sandbox.stub().resolves([{ Id: "container-id" }]);
        const dockerClientMock = createDockerClientMock({
            listContainers: listContainersStub,
            getContainer: sandbox.stub().returns({
                stop: stopStub,
                remove: removeStub,
            }),
        });
        sandbox.stub(dockerodeClient, "getDockerodeClient").returns(dockerClientMock as any);

        const result = await dabContainer.stopAndRemoveDabContainer("test-dab-container");

        // Should succeed even if stop fails (container already stopped)
        expect(removeStub).to.have.been.calledOnce;
        expect(result.success).to.be.true;
    });

    test("stopAndRemoveDabContainer: should return error when remove fails", async () => {
        const stopStub = sandbox.stub().resolves();
        const removeStub = sandbox.stub().rejects(new Error("Remove failed"));
        const listContainersStub = sandbox.stub().resolves([{ Id: "container-id" }]);
        const dockerClientMock = createDockerClientMock({
            listContainers: listContainersStub,
            getContainer: sandbox.stub().returns({
                stop: stopStub,
                remove: removeStub,
            }),
        });
        sandbox.stub(dockerodeClient, "getDockerodeClient").returns(dockerClientMock as any);

        const result = await dabContainer.stopAndRemoveDabContainer("test-dab-container");

        expect(result.success).to.be.false;
        expect(result.error).to.include("Failed to stop and remove DAB container");
    });

    /** Port availability comes from the test, not from the host running it. */
    const allHostPortsFree = async () => true;

    test("findAvailableDabPort: should return default DAB port when available", async () => {
        const listContainersStub = sandbox.stub();
        const dockerClientMock = createDockerClientMock({
            listContainers: listContainersStub,
        });
        sandbox.stub(dockerodeClient, "getDockerodeClient").returns(dockerClientMock as any);

        listContainersStub.resolves([]);
        const result = await dabContainer.findAvailableDabPort(undefined, allHostPortsFree);
        expect(result).to.equal(5000); // Dab.DAB_DEFAULT_PORT
    });

    test("findAvailableDabPort: should find next available port when default is taken", async () => {
        const listContainersStub = sandbox.stub();
        const inspectStub = sandbox.stub();
        const dockerClientMock = createDockerClientMock({
            listContainers: listContainersStub,
            getContainer: sandbox.stub().returns({
                inspect: inspectStub,
            }),
        });
        sandbox.stub(dockerodeClient, "getDockerodeClient").returns(dockerClientMock as any);

        listContainersStub.resolves([{ Id: "container-id" }]);
        inspectStub.resolves({
            NetworkSettings: {
                Ports: {
                    "5000/tcp": null,
                },
            },
            HostConfig: {
                PortBindings: {
                    "5000/tcp": [{ HostPort: "5000" }],
                },
            },
        });

        const result = await dabContainer.findAvailableDabPort(undefined, allHostPortsFree);
        expect(result).to.equal(5001);
    });

    test("findAvailableDabPort: should accept custom preferred port", async () => {
        const listContainersStub = sandbox.stub();
        const dockerClientMock = createDockerClientMock({
            listContainers: listContainersStub,
        });
        sandbox.stub(dockerodeClient, "getDockerodeClient").returns(dockerClientMock as any);

        listContainersStub.resolves([]);
        const result = await dabContainer.findAvailableDabPort(8080, allHostPortsFree);
        expect(result).to.equal(8080);
    });

    test("findAvailableDabPort: should skip ports other deployments own even while free", async () => {
        const dockerClientMock = createDockerClientMock({
            listContainers: sandbox.stub().rejects(new Error("Docker is not running")),
        });
        sandbox.stub(dockerodeClient, "getDockerodeClient").returns(dockerClientMock as any);

        const result = await dabContainer.findAvailableDabPort(
            5000,
            allHostPortsFree,
            new Set([5000, 5001]),
        );
        expect(result).to.equal(5002);
    });

    test("findAvailableDabPort: should accept a free port when Docker is unreachable", async () => {
        const dockerClientMock = createDockerClientMock({
            listContainers: sandbox.stub().rejects(new Error("Docker is not running")),
        });
        sandbox.stub(dockerodeClient, "getDockerodeClient").returns(dockerClientMock as any);

        const result = await dabContainer.findAvailableDabPort(5500, allHostPortsFree);
        expect(result).to.equal(5500);
    });

    test("findAvailableDabPort: should still skip a busy port when Docker is unreachable", async () => {
        const dockerClientMock = createDockerClientMock({
            listContainers: sandbox.stub().rejects(new Error("Docker is not running")),
        });
        sandbox.stub(dockerodeClient, "getDockerodeClient").returns(dockerClientMock as any);

        const result = await dabContainer.findAvailableDabPort(5500, async (port) => port !== 5500);
        expect(result).to.equal(5501);
    });
});

function createTempFile() {
    const tempDir = path.join(os.tmpdir(), `dab-test-${Date.now()}`);
    fs.mkdirSync(tempDir, { recursive: true });
    const configFilePath = path.join(tempDir, "dab-config.json");
    fs.writeFileSync(configFilePath, JSON.stringify({ test: true }));
    return { configFilePath, tempDir };
}
