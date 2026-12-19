/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { DockerCommandParams, DockerStep } from "../sharedInterfaces/localContainers";
import * as vscode from "vscode";
import { ApiStatus } from "../sharedInterfaces/webview";
import {
    defaultPortNumber,
    sqlServerDockerRegistry,
    sqlServerDockerRepository,
} from "../constants/constants";
import { LocalContainers, ObjectExplorer } from "../constants/locConstants";
import { TelemetryActions, TelemetryViews } from "../sharedInterfaces/telemetry";
import { sendActionEvent, sendErrorEvent } from "extension-toolkit/vscode";
import { FormItemOptions } from "../sharedInterfaces/form";
import { getErrorMessage } from "../utils/utils";
import { ConnectionNode } from "../objectExplorer/nodes/connectionNode";
import { ObjectExplorerService } from "../objectExplorer/objectExplorerService";
import { diag, diagnosticErrorClass } from "../diagnostics/diagnosticsCore";
import { ContainerHostAdapter } from "../docker/containerHostAdapter";
import type Dockerode from "dockerode";
import { getDockerodeClient } from "../docker/dockerodeClient";
import {
    executeContainerEngineCommand,
    getContainerEngineExecutable,
    getContainerImagePullCommand,
    getSqlContainerRunCommand,
    startContainer,
} from "../docker/containerEngine";
import { ContainerEngine } from "../sharedInterfaces/azureSqlDatabase";
import { setTimeout } from "node:timers/promises";
import { getSqlPasswordValidationError, SqlPasswordValidationError } from "../utils/sqlStringUtils";
import {
    DockerCommand,
    checkDockerInstallation,
    checkEngine,
    dockerInstallErrorLink,
    dockerLogger,
    execDockerCommand,
    getContainerByName,
    getEngineErrorLink,
    getEngineErrorLinkText,
    isContainerHostAdapter,
    isDockerContainerRunning,
    prepareForDockerContainerCommand,
    pullContainerImage,
    sanitizeContainerInput,
    startContainerLogMonitor,
    startDocker,
} from "../docker/dockerUtils";

/**
 * The length of the year string in the version number
 */
const yearStringLength = 4;

/**
 * SQL Server-specific commands.
 */
export const SQL_SERVER_COMMANDS = {
    CHECK_CONTAINER_READY: `SQL Server is now ready for client connections`,
    GET_SQL_SERVER_CONTAINER_VERSIONS: (): DockerCommand => ({
        command: "curl",
        args: ["-s", "https://mcr.microsoft.com/v2/mssql/server/tags/list"],
    }),
};

const sqlServerLogMonitorBufferLength = 32 * 1024;

/**
 * The steps for the Docker container deployment process.
 */
export function initializeDockerSteps(engine?: ContainerEngine): DockerStep[] {
    return [
        {
            loadState: ApiStatus.NotStarted,
            argNames: [],
            headerText: LocalContainers.dockerInstallHeader,
            bodyText: LocalContainers.dockerInstallBody,
            errorLink: dockerInstallErrorLink,
            errorLinkText: LocalContainers.installDocker,
            stepAction: checkDockerInstallation,
        },
        {
            loadState: ApiStatus.NotStarted,
            argNames: [],
            headerText: LocalContainers.startDockerHeader,
            bodyText: LocalContainers.startDockerBody,
            stepAction: startDocker,
        },
        {
            loadState: ApiStatus.NotStarted,
            argNames: [],
            headerText: LocalContainers.startDockerEngineHeader,
            bodyText: LocalContainers.startDockerEngineBody,
            errorLink: getEngineErrorLink(),
            errorLinkText: getEngineErrorLinkText(),
            stepAction: checkEngine,
        },
        {
            loadState: ApiStatus.NotStarted,
            argNames: ["version"],
            headerText: LocalContainers.pullImageHeader,
            bodyText: LocalContainers.pullImageBody,
            stepAction: (version: string) => pullSqlServerContainerImage(version, engine),
        },
        {
            loadState: ApiStatus.NotStarted,
            argNames: ["containerName", "password", "version", "hostname", "port"],
            headerText: LocalContainers.creatingContainerHeader,
            bodyText: LocalContainers.creatingContainerBody,
            stepAction: (
                containerName: string,
                password: string,
                version: string,
                hostname: string,
                port: number,
            ) =>
                startSqlServerDockerContainer(
                    containerName,
                    password,
                    version,
                    hostname,
                    port,
                    engine,
                ),
        },
        {
            loadState: ApiStatus.NotStarted,
            argNames: ["containerName"],
            headerText: LocalContainers.settingUpContainerHeader,
            bodyText: LocalContainers.settingUpContainerBody,
            stepAction: (containerName: string) =>
                checkIfSqlServerContainerIsReadyForConnections(containerName, undefined, engine),
        },
        {
            loadState: ApiStatus.NotStarted,
            argNames: [],
            headerText: LocalContainers.connectingToContainerHeader,
            bodyText: LocalContainers.connectingToContainerBody,
            stepAction: undefined,
        },
    ];
}

/**
 * Temp fix for the SQL Server 2025 version issue on Mac.
 * Returns the last working version of SQL Server 2025 for Mac.
 */
export function constructVersionTag(version: string): string {
    let versionYear = version.substring(0, yearStringLength);
    return `${versionYear}-latest`;
}

function getSqlServerImageName(versionTag: string): string {
    return `${sqlServerDockerRegistry}/${sqlServerDockerRepository}:${versionTag}`;
}

function getContainerStartTimestampSeconds(
    containerInspectInfo: Dockerode.ContainerInspectInfo,
): number {
    const startedAt = containerInspectInfo.State?.StartedAt;
    const startedAtMilliseconds = startedAt ? Date.parse(startedAt) : NaN;

    if (Number.isNaN(startedAtMilliseconds)) {
        return 0;
    }

    return Math.floor(startedAtMilliseconds / 1000);
}

/**
 * Checks if the SQL Server password meets the complexity requirements.
 * If the password is valid, it returns the validation message, which is an empty string.
 * If the password is invalid, it returns an error message.
 */
export function validateSqlServerPassword(password: string): string {
    switch (getSqlPasswordValidationError(password)) {
        case SqlPasswordValidationError.Length:
            return LocalContainers.passwordLengthError;
        case SqlPasswordValidationError.Complexity:
            return LocalContainers.passwordComplexityError;
        default:
            return "";
    }
}

/**
 * Pulls the SQL Server container image for the specified version.
 */
export async function pullSqlServerContainerImage(
    version: string,
    engine?: ContainerEngine,
): Promise<DockerCommandParams> {
    const imageTag = constructVersionTag(version);
    const imageName = getSqlServerImageName(imageTag);
    if (engine && engine !== ContainerEngine.Docker) {
        try {
            await executeContainerEngineCommand(
                getContainerImagePullCommand(engine, imageName, "linux/amd64"),
                600_000,
            );
            return { success: true };
        } catch (error) {
            return {
                success: false,
                error: LocalContainers.pullSqlServerContainerImageError,
                fullErrorText: getErrorMessage(error),
            };
        }
    }
    return pullContainerImage(imageName, LocalContainers.pullSqlServerContainerImageError);
}

/**
 * Starts a SQL Server Docker container with the specified parameters.
 */
export async function startSqlServerDockerContainer(
    containerName: string,
    password: string,
    version: string,
    hostname: string,
    port: number,
    engine?: ContainerEngine,
): Promise<DockerCommandParams> {
    try {
        const safeContainerName = sanitizeContainerInput(containerName);
        const safeHostname = hostname ? sanitizeContainerInput(hostname) : undefined;
        const imageTag = constructVersionTag(version);
        const imageName = getSqlServerImageName(imageTag);
        if (engine && engine !== ContainerEngine.Docker) {
            await executeContainerEngineCommand(
                getSqlContainerRunCommand(
                    engine,
                    imageName,
                    {
                        containerName: safeContainerName,
                        password,
                        port,
                        hostname: safeHostname ?? "",
                    },
                    {
                        platform: "linux/amd64",
                        // Apple runs a separate VM per container; SQL Server needs at least 2 GB.
                        ...(engine === ContainerEngine.AppleContainer ? { memory: "4g" } : {}),
                    },
                ),
                120_000,
            );
            return { success: true, port };
        }
        const dockerClient = getDockerodeClient();
        const sqlContainerPort = `${defaultPortNumber}/tcp`;
        const hostPort = `${port}`;
        const containerEnvironment = ["ACCEPT_EULA=Y", `SA_PASSWORD=${password}`];
        const createContainerOptions: Dockerode.ContainerCreateOptions = {
            Image: imageName,
            name: safeContainerName,
            Env: containerEnvironment,
            ExposedPorts: {
                [sqlContainerPort]: {},
            },
            HostConfig: {
                PortBindings: {
                    [sqlContainerPort]: [{ HostPort: hostPort }],
                },
            },
        };
        if (safeHostname) {
            createContainerOptions.Hostname = safeHostname;
        }

        const container = await dockerClient.createContainer(createContainerOptions);
        await container.start();
        dockerLogger.trace(`SQL Server container ${containerName} started on port ${port}.`);
        return {
            success: true,
            port,
        };
    } catch (e) {
        return {
            success: false,
            error: LocalContainers.startSqlServerContainerError,
            port: undefined,
            fullErrorText: password
                ? getErrorMessage(e).replaceAll(password, "******")
                : getErrorMessage(e),
        };
    }
}

/**
 * Restarts a Docker container with the specified name.
 * If the container is already running, it returns true without restarting.
 */
export async function restartSqlServerContainer(
    containerName: string,
    hostOrNode: ContainerHostAdapter | ConnectionNode,
    objectExplorerService?: ObjectExplorerService,
    cancellationToken?: vscode.CancellationToken,
): Promise<boolean | undefined> {
    const cancellationTokenSource = new vscode.CancellationTokenSource();
    const cancellationSubscription = cancellationToken?.onCancellationRequested(() =>
        cancellationTokenSource.cancel(),
    );
    if (cancellationToken?.isCancellationRequested) cancellationTokenSource.cancel();
    let host: ContainerHostAdapter | undefined;
    let containerNode: ConnectionNode | undefined;
    if (isContainerHostAdapter(hostOrNode)) {
        host = hostOrNode;
    } else {
        containerNode = hostOrNode;
    }
    const span = diag.startSpan({
        feature: "deployment",
        kind: "span",
        type: "docker.container.start",
        fields: {},
    });
    const setStatus = async (label: string, cancelable: boolean = true): Promise<void> => {
        if (host !== undefined) {
            await host.setStatus(label);
        } else if (containerNode !== undefined && objectExplorerService !== undefined) {
            containerNode.loadingLabel = label;
            await objectExplorerService.setLoadingUiForNode(
                containerNode,
                cancelable ? cancellationTokenSource : undefined,
            );
        }
    };
    try {
        if (cancellationTokenSource.token.isCancellationRequested) {
            span.end("info", { result: { raw: "canceled", cls: "diagnostic.metadata" } });
            return undefined;
        }
        const engine = host?.containerEngine ?? containerNode?.connectionProfile.containerEngine;
        if (engine) {
            const abortController = new AbortController();
            const cancellationListener = cancellationTokenSource.token.onCancellationRequested(() =>
                abortController.abort(),
            );
            try {
                await setStatus(LocalContainers.startingContainerLoadingLabel);
                if (cancellationTokenSource.token.isCancellationRequested) abortController.abort();
                await startContainer(engine, containerName, abortController.signal);
                if (abortController.signal.aborted) {
                    span.end("info", { result: { raw: "canceled", cls: "diagnostic.metadata" } });
                    return undefined;
                }
                await setStatus(ObjectExplorer.LoadingNodeLabel, false);
                span.end("ok");
                return true;
            } catch (error) {
                if (abortController.signal.aborted) {
                    span.end("info", { result: { raw: "canceled", cls: "diagnostic.metadata" } });
                    return undefined;
                }
                const errorMessage = getErrorMessage(error);
                dockerLogger.error(errorMessage);
                if (host) host.showError(errorMessage);
                else void vscode.window.showErrorMessage(errorMessage);
                sendErrorEvent(TelemetryViews.LocalContainers, TelemetryActions.RestartContainer, {
                    error,
                    includeErrorMessage: false,
                });
                span.end("error", {
                    errorClass: { raw: diagnosticErrorClass(error), cls: "diagnostic.metadata" },
                });
                return false;
            } finally {
                cancellationListener.dispose();
            }
        }
        const dockerPreparedResult = await prepareForDockerContainerCommand(
            containerName,
            hostOrNode,
            objectExplorerService,
            cancellationTokenSource,
        );
        if (!dockerPreparedResult.success) {
            if (dockerPreparedResult.canceled) {
                span.end("info", {
                    result: { raw: "canceled", cls: "diagnostic.metadata" },
                });
                return undefined;
            }
            sendErrorEvent(TelemetryViews.LocalContainers, TelemetryActions.RestartContainer, {
                connectionInfo: containerNode?.connectionProfile,
                error: new Error(dockerPreparedResult.error),
                includeErrorMessage: false,
            });
            span.end("error", {
                errorClass: { raw: "preflightFailed", cls: "diagnostic.metadata" },
            });
            return false;
        }
        const isContainerRunning = await isDockerContainerRunning(containerName);

        if (cancellationTokenSource.token.isCancellationRequested) {
            span.end("info", { result: { raw: "canceled", cls: "diagnostic.metadata" } });
            return undefined;
        }
        if (isContainerRunning) {
            span.end("info", {
                result: { raw: "alreadyRunning", cls: "diagnostic.metadata" },
            });
            return true; // Container is already running
        }
        await setStatus(LocalContainers.startingContainerLoadingLabel);
        dockerLogger.info(`Restarting container: ${containerName}`);
        const container = await getContainerByName(containerName);
        if (!container) {
            throw new Error(`Container ${containerName} does not exist.`);
        }
        if (cancellationTokenSource.token.isCancellationRequested) {
            span.end("info", { result: { raw: "canceled", cls: "diagnostic.metadata" } });
            return undefined;
        }
        const containerStarted = await Promise.race([
            container.start().then(() => true),
            new Promise<boolean>((resolve) =>
                cancellationTokenSource.token.onCancellationRequested(() => resolve(false)),
            ),
        ]);
        if (!containerStarted) {
            dockerLogger.info(`Container start canceled for ${containerName}.`);
            span.end("info", {
                result: { raw: "canceled", cls: "diagnostic.metadata" },
            });
            return undefined;
        }

        dockerLogger.info(`Container ${containerName} restarted successfully.`);
        await setStatus(LocalContainers.readyingContainerLoadingLabel);

        const containerReadyResult: DockerCommandParams =
            await checkIfSqlServerContainerIsReadyForConnections(
                containerName,
                cancellationTokenSource.token,
            );

        if (containerReadyResult.canceled) {
            span.end("info", {
                result: { raw: "canceled", cls: "diagnostic.metadata" },
            });
            return undefined;
        }

        await setStatus(ObjectExplorer.LoadingNodeLabel, false);

        if (!containerReadyResult.success) {
            sendErrorEvent(TelemetryViews.LocalContainers, TelemetryActions.RestartContainer, {
                connectionInfo: containerNode?.connectionProfile,
                error: new Error(containerReadyResult.error),
                includeErrorMessage: false,
            });
            span.end("error", {
                errorClass: { raw: "readinessTimeout", cls: "diagnostic.metadata" },
            });
            return false;
        }
        sendActionEvent(TelemetryViews.LocalContainers, TelemetryActions.RestartContainer, {
            connectionInfo: containerNode?.connectionProfile,
        });
        span.end("ok");
        return true;
    } catch (error) {
        span.end("error", {
            errorClass: {
                raw: diagnosticErrorClass(error),
                cls: "diagnostic.metadata",
            },
        });
        throw error;
    } finally {
        cancellationSubscription?.dispose();
        cancellationTokenSource.dispose();
    }
}

/**
 * Checks if the provided container is ready for connections by checking the logs.
 * It waits up to 5 minutes while streaming log chunks.
 */
export async function checkIfSqlServerContainerIsReadyForConnections(
    containerName: string,
    cancellationToken?: vscode.CancellationToken,
    engine?: ContainerEngine,
): Promise<DockerCommandParams> {
    const timeoutMs = 300_000; // 5 minutes
    const readyMessage = SQL_SERVER_COMMANDS.CHECK_CONTAINER_READY;

    dockerLogger.info(`Checking if container ${containerName} is ready for connections...`);

    try {
        if (engine && engine !== ContainerEngine.Docker) {
            const deadline = Date.now() + timeoutMs;
            while (Date.now() < deadline && !cancellationToken?.isCancellationRequested) {
                const result = await executeContainerEngineCommand(
                    {
                        executable: getContainerEngineExecutable(engine),
                        args: [
                            ...(engine === ContainerEngine.WslContainer ? ["container"] : []),
                            "logs",
                            containerName,
                        ],
                    },
                    Math.max(1, Math.min(15_000, deadline - Date.now())),
                );
                if (`${result.stdout}\n${result.stderr}`.includes(readyMessage)) {
                    return { success: true };
                }
                await setTimeout(Math.min(2_000, Math.max(0, deadline - Date.now())));
            }
            return {
                success: false,
                canceled: cancellationToken?.isCancellationRequested,
                error: LocalContainers.containerFailedToStartWithinTimeout,
            };
        }
        const container = await getContainerByName(containerName);
        if (!container) {
            return {
                success: false,
                error: LocalContainers.containerFailedToStartWithinTimeout,
            };
        }

        const containerInspectInfo = await container.inspect();
        const startTimestampSeconds = getContainerStartTimestampSeconds(containerInspectInfo);

        const logMonitor = await startContainerLogMonitor(container, {
            since: startTimestampSeconds,
            maxBufferLength: sqlServerLogMonitorBufferLength,
        });
        let isReady = false;
        try {
            isReady = await logMonitor.waitForMatch(readyMessage, timeoutMs, cancellationToken);
        } finally {
            logMonitor.dispose();
        }
        if (isReady) {
            dockerLogger.info(`${containerName} is ready for connections!`);
            return { success: true };
        }
        if (cancellationToken?.isCancellationRequested) {
            dockerLogger.info(`Container readiness check canceled for ${containerName}.`);
            return { success: false, canceled: true };
        }
    } catch (e) {
        dockerLogger.info(
            `Error while checking readiness for ${containerName}: ${getErrorMessage(e)}`,
        );
        return {
            success: false,
            error: LocalContainers.containerFailedToStartWithinTimeout,
            fullErrorText: getErrorMessage(e),
        };
    }

    return {
        success: false,
        error: LocalContainers.containerFailedToStartWithinTimeout,
    };
}

/**
 * Retrieves all raw SQL Server container tags from the Microsoft Container Registry.
 * @returns the complete list of available tags without filtering or processing.
 */
export async function getAllSqlServerContainerTags(): Promise<string[]> {
    try {
        const stdout = await execDockerCommand(
            SQL_SERVER_COMMANDS.GET_SQL_SERVER_CONTAINER_VERSIONS(),
        );
        const parsed = JSON.parse(stdout);
        return (parsed.tags ?? []).filter((tag: string) => tag);
    } catch (e) {
        dockerLogger.error(`Error fetching SQL Server container tags: ${getErrorMessage(e)}`);
        return [];
    }
}

/**
 * Retrieves the SQL Server container versions from the Microsoft Container Registry.
 * Returns a simplified year-based list (2025, 2022, 2019, 2017) for the deployment UI.
 */
export async function getSqlServerContainerVersions(): Promise<FormItemOptions[]> {
    try {
        const tags = await getAllSqlServerContainerTags();

        const yearSet = new Set<string>();

        for (const tag of tags) {
            if (!tag) continue;

            const year = tag.slice(0, 4);
            if (/^\d{4}$/.test(year)) {
                yearSet.add(year);
            }
        }

        return Array.from(yearSet)
            .sort((left, right) => Number(right) - Number(left))
            .map((year) => ({
                displayName: LocalContainers.sqlServerVersionImage(year),
                value: year,
            }));
    } catch (e) {
        dockerLogger.error(`Error parsing SQL Server container versions: ${getErrorMessage(e)}`);
        return [];
    }
}
