/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as path from "path";
import { Readable } from "stream";
import type { ReadableStream as NodeReadableStream } from "stream/web";
import * as tar from "tar";
import { DockerCommandParams } from "../sharedInterfaces/localContainers";
import { LocalContainers } from "../constants/locConstants";
import { getErrorMessage } from "../utils/utils";
import { Dab } from "../sharedInterfaces/dab";
import type Dockerode from "dockerode";
import { getDockerodeClient } from "../docker/dockerodeClient";
import {
    dockerLogger,
    getContainerByName,
    findAvailablePortWithoutDocker,
    isHostPortAvailable,
    pullContainerImage,
    sanitizeContainerInput,
    startContainerLogMonitor,
} from "../docker/dockerUtils";

const dabContainerLogTail = 200;
const dabLaunchFailureText = "Unable to launch the Data API builder engine.";
const dabContainerMaxLogBufferChars = 256_000;
const failLogLinePrefix = "fail:";
const structuredLogLinePattern = /^(trce|dbug|info|warn|fail|crit):/;

/**
 * Logs from Docker containers can sometimes include non-printable characters that can cause issues when displayed in VS Code or copied to clipboard.
 * This function removes common non-printable characters while preserving the readability of the logs.
 * It specifically targets null characters and other control characters that are not typically useful in log output.
 * @param text The raw log text from the Docker container
 * @returns The sanitized log text with non-printable characters removed
 */
function sanitizeContainerLogText(text: string): string {
    return text
        .replace(/\u0000/g, "")
        .replace(/[\u0001-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "");
}

export function filterDabContainerLogsForDisplay(logs?: string): string | undefined {
    if (!logs) {
        return undefined;
    }

    const lines = logs.split(/\r?\n/);
    const failureSections: string[] = [];

    for (let index = 0; index < lines.length; index++) {
        const line = lines[index];
        const trimmedLine = line.trim();

        if (line.startsWith(failLogLinePrefix)) {
            const blockLines = [line];
            let nextIndex = index + 1;

            while (nextIndex < lines.length) {
                const nextLine = lines[nextIndex];
                const nextTrimmedLine = nextLine.trim();

                if (
                    nextTrimmedLine === dabLaunchFailureText ||
                    (structuredLogLinePattern.test(nextLine) &&
                        !nextLine.startsWith(failLogLinePrefix))
                ) {
                    break;
                }

                if (nextLine.startsWith(failLogLinePrefix) && blockLines.length > 0) {
                    break;
                }

                blockLines.push(nextLine);
                nextIndex++;
            }

            failureSections.push(blockLines.join("\n").trimEnd());
            index = nextIndex - 1;
            continue;
        }

        if (trimmedLine === dabLaunchFailureText) {
            failureSections.push(trimmedLine);
        }
    }

    if (failureSections.length === 0) {
        return logs.trim();
    }

    return failureSections.join("\n").trim();
}

interface ContainerLogStream {
    dispose: () => void;
    getLogs: () => string | undefined;
    hasLaunchFailure: () => boolean;
}

async function startContainerLogStream(
    containerName: string,
): Promise<ContainerLogStream | undefined> {
    const container = await getContainerByName(containerName);
    if (!container) {
        return undefined;
    }

    const logMonitor = await startContainerLogMonitor(container, {
        tail: dabContainerLogTail,
        maxBufferLength: dabContainerMaxLogBufferChars,
        transformChunk: sanitizeContainerLogText,
    });

    return {
        dispose: logMonitor.dispose,
        getLogs: logMonitor.getLogs,
        hasLaunchFailure: () => logMonitor.includes(dabLaunchFailureText),
    };
}

/**
 * Pulls the DAB container image from MCR
 */
export async function pullDabContainerImage(): Promise<DockerCommandParams> {
    return pullContainerImage(
        Dab.DAB_CONTAINER_IMAGE,
        LocalContainers.dabPullImageError,
        Dab.DAB_CONTAINER_PLATFORM,
    );
}

/**
 * Starts a DAB Docker container with the specified parameters.
 * The config file is copied into the container (not bind-mounted) so the
 * temp file on the host can be deleted immediately after container creation.
 * @param containerName Name for the container
 * @param port Port to expose the DAB API on
 * @param configFilePath Path to the DAB config file
 */
export async function startDabDockerContainer(
    containerName: string,
    port: number,
    configFilePath: string,
): Promise<DockerCommandParams> {
    let container: Dockerode.Container | undefined;
    try {
        dockerLogger.info(
            `Starting DAB container: ${containerName} on port ${port} with config ${configFilePath}`,
        );

        const dockerClient = getDockerodeClient();
        const safeContainerName = sanitizeContainerInput(containerName);
        const dabContainerPort = `${Dab.DAB_DEFAULT_PORT}/tcp`;
        const hostPort = `${port}`;

        const createContainerOptions: Dockerode.ContainerCreateOptions = {
            Image: Dab.DAB_CONTAINER_IMAGE,
            name: safeContainerName,
            Cmd: ["--ConfigFileName", "/App/dab-config.json"],
            ExposedPorts: {
                [dabContainerPort]: {},
            },
            HostConfig: {
                PortBindings: {
                    [dabContainerPort]: [{ HostIp: "127.0.0.1", HostPort: hostPort }],
                },
                ExtraHosts: ["host.docker.internal:host-gateway"],
            },
        };

        container = await dockerClient.createContainer(createContainerOptions);

        // Copy config file into the container instead of bind-mounting
        // This allows the temp file to be deleted after container creation
        // The file must be named 'dab-config.json' for proper extraction
        const configDir = path.dirname(configFilePath);
        // tar uses DOM stream types; fromWeb expects Node's equivalent stream types.
        const tarStream = Readable.fromWeb(
            tar.create(
                {
                    gzip: false,
                    cwd: configDir,
                    portable: true,
                    strict: true,
                },
                ["dab-config.json"],
            ) as NodeReadableStream<Uint8Array>,
        );

        await container.putArchive(tarStream, {
            path: "/App",
        });

        await container.start();

        dockerLogger.info(`DAB container ${containerName} started successfully.`);
        return {
            success: true,
            port,
        };
    } catch (e) {
        dockerLogger.error(`Failed to start DAB container: ${getErrorMessage(e)}`);
        // Remove a container that was created but never started so a retry can reuse the name.
        await container?.remove({ force: true }).catch((removeError: unknown) => {
            dockerLogger.error(
                `Failed to remove DAB container ${containerName} after a failed start: ${getErrorMessage(removeError)}`,
            );
        });
        return {
            success: false,
            error: LocalContainers.dabStartContainerError,
            fullErrorText: getErrorMessage(e),
        };
    }
}

/**
 * Checks if the DAB container is ready to accept connections
 * Polls the health endpoint until it responds or times out.
 * Uses setTimeout loop to avoid overlapping requests (fetch timeout is 5s, poll interval is 1s).
 * @param containerName Name of the container (for logging)
 * @param port Port the DAB API is exposed on
 * @param timeoutMs How long to wait. The engine loads every entity before it
 * answers, so callers that know the entity count pass a longer wait.
 */
export async function checkIfDabContainerIsReady(
    containerName: string,
    port: number,
    timeoutMs: number = 60_000,
): Promise<DockerCommandParams & { containerLogs?: string }> {
    const intervalMs = 1000;
    const start = Date.now();

    dockerLogger.info(`Checking if DAB container ${containerName} is ready on port ${port}...`);

    const logStream = await startContainerLogStream(containerName).catch(() => undefined);

    const poll = async (): Promise<DockerCommandParams & { containerLogs?: string }> => {
        const logs = logStream?.getLogs();
        const filteredLogs = filterDabContainerLogsForDisplay(logs);

        if (logStream?.hasLaunchFailure()) {
            dockerLogger.debug(`DAB container logs:\n${logs}`);
            return {
                success: false,
                error: dabLaunchFailureText,
                fullErrorText: filteredLogs,
                containerLogs: filteredLogs,
            };
        }

        // Check timeout before polling
        if (Date.now() - start > timeoutMs) {
            if (logs) {
                dockerLogger.debug(`DAB container logs:\n${logs}`);
            }
            return {
                success: false,
                error: LocalContainers.dabContainerReadyTimeout,
                fullErrorText: filteredLogs,
                containerLogs: filteredLogs,
            };
        }

        try {
            // Use native fetch to check health endpoint
            const response = await fetch(`http://localhost:${port}/`, {
                method: "GET",
                signal: AbortSignal.timeout(5000),
            });

            // DAB returns various status codes, but any response means it's running
            if (response.status >= 200 && response.status < 500) {
                dockerLogger.info(
                    `DAB container ${containerName} is ready! (HTTP ${response.status})`,
                );
                return { success: true, port };
            }
        } catch {
            // Ignore errors and retry - container may not be ready yet
        }

        // Schedule next poll after current attempt finishes
        await new Promise((resolve) => setTimeout(resolve, intervalMs));
        return poll();
    };

    try {
        return await poll();
    } finally {
        logStream?.dispose();
    }
}

/**
 * Stops and removes a DAB container
 * @param containerName Name of the container to stop and remove
 */
export async function stopAndRemoveDabContainer(
    containerName: string,
): Promise<DockerCommandParams> {
    try {
        const container = await getContainerByName(containerName);
        if (!container) {
            dockerLogger.debug(`DAB container ${containerName} does not exist.`);
            return { success: true }; // Container doesn't exist, consider it removed
        }

        dockerLogger.debug(`Stopping DAB container: ${containerName}`);
        try {
            await container.stop();
        } catch {
            // Container might already be stopped
        }

        dockerLogger.debug(`Removing DAB container: ${containerName}`);
        await container.remove();

        dockerLogger.debug(`DAB container ${containerName} stopped and removed.`);
        return { success: true };
    } catch (e) {
        dockerLogger.error(`Failed to stop/remove DAB container: ${getErrorMessage(e)}`);
        return {
            success: false,
            error: LocalContainers.dabStopContainerError,
            fullErrorText: getErrorMessage(e),
        };
    }
}

/**
 * Finds an available port for a DAB deployment. The CLI target runs without
 * Docker, and the Docker target has already passed its prerequisites by the time
 * a port is chosen, so Docker being unreachable must not make every port look taken.
 * @param preferredPort The preferred port to use if available
 * @param isPortFree Overridable so tests decide port availability instead of
 * depending on what happens to be listening on the machine running them
 * @param reservedPorts Ports other DAB deployments own, skipped even while free
 */
export async function findAvailableDabPort(
    preferredPort: number = Dab.DAB_DEFAULT_PORT,
    isPortFree: (port: number) => Promise<boolean> = isHostPortAvailable,
    reservedPorts: Iterable<number> = [],
): Promise<number> {
    return findAvailablePortWithoutDocker(preferredPort, isPortFree, reservedPorts);
}

/**
 * Reports the live state of a previously deployed DAB container.
 * A container that no longer exists is reported as missing rather than as an
 * error, since that is the expected state after someone removes it by hand.
 */
export async function getDabContainerStatus(
    containerName: string,
): Promise<Dab.DabDeploymentContainerStatus> {
    try {
        const container = await getContainerByName(containerName);
        if (!container) {
            return Dab.DabDeploymentContainerStatus.Missing;
        }

        const inspectInfo = await container.inspect();
        return inspectInfo.State?.Running
            ? Dab.DabDeploymentContainerStatus.Running
            : Dab.DabDeploymentContainerStatus.Stopped;
    } catch (e) {
        dockerLogger.warn(
            `Failed to inspect DAB container ${containerName}: ${getErrorMessage(e)}`,
        );
        return Dab.DabDeploymentContainerStatus.Unknown;
    }
}

/**
 * Starts an existing DAB container without recreating it. The container keeps
 * the config it was deployed with.
 */
export async function startDabContainer(containerName: string): Promise<DockerCommandParams> {
    try {
        const container = await getContainerByName(containerName);
        if (!container) {
            return {
                success: false,
                error: LocalContainers.dabContainerNotFound(containerName),
            };
        }

        await container.start();
        dockerLogger.info(`DAB container ${containerName} started.`);
        return { success: true };
    } catch (e) {
        dockerLogger.error(`Failed to start DAB container: ${getErrorMessage(e)}`);
        return {
            success: false,
            error: LocalContainers.dabStartExistingContainerError,
            fullErrorText: getErrorMessage(e),
        };
    }
}

/**
 * Stops a running DAB container, leaving it in place so it can be started again.
 */
export async function stopDabContainer(containerName: string): Promise<DockerCommandParams> {
    try {
        const container = await getContainerByName(containerName);
        if (!container) {
            return {
                success: false,
                error: LocalContainers.dabContainerNotFound(containerName),
            };
        }

        await container.stop();
        dockerLogger.info(`DAB container ${containerName} stopped.`);
        return { success: true };
    } catch (e) {
        dockerLogger.error(`Failed to stop DAB container: ${getErrorMessage(e)}`);
        return {
            success: false,
            error: LocalContainers.dabStopExistingContainerError,
            fullErrorText: getErrorMessage(e),
        };
    }
}

/**
 * Reports whether a host port is still free for a DAB container to publish.
 */
export async function isDabPortAvailable(port: number): Promise<boolean> {
    return isHostPortAvailable(port);
}

/**
 * Generates a deployment name of the form `DAB_<database>_<n>`.
 *
 * The discriminator is the lowest number not already taken by a Docker
 * container or by a deployment this extension tracks, so a name is never
 * reused by a deployment the user can still see.
 *
 * @param databaseName Database the deployment serves
 * @param trackedNames Names of deployments already tracked for this database
 */
export async function generateDabDeploymentName(
    databaseName: string,
    trackedNames: string[] = [],
): Promise<string> {
    const taken = new Set(trackedNames);

    try {
        const dockerClient = getDockerodeClient();
        const containerInfos = await dockerClient.listContainers({ all: true });
        for (const containerInfo of containerInfos) {
            for (const name of containerInfo.Names ?? []) {
                taken.add(name.replace(/^\//, ""));
            }
        }
    } catch (e) {
        // Docker being unavailable only matters for the Docker target, and the
        // prerequisite steps report that; a CLI deployment still needs a name.
        dockerLogger.debug(`Could not list containers while naming: ${getErrorMessage(e)}`);
    }

    for (let index = 1; ; index++) {
        const candidate = Dab.buildDabDeploymentName(databaseName, index);
        if (!taken.has(candidate)) {
            return candidate;
        }
    }
}
