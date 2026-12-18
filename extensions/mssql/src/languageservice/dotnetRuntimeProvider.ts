/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as vscode from "vscode";
import * as fs from "fs/promises";
import { ILogger } from "../sharedInterfaces/logger";
import * as Constants from "../constants/constants";
import { ServiceClient } from "../constants/locConstants";
import { getErrorMessage } from "../utils/utils";

/**
 * Resolves a .NET runtime path for running framework-dependent SQL Tools Service binaries.
 *
 * Priority:
 * 1. ms-dotnettools.vscode-dotnet-runtime extension (`dotnet.acquire` command)
 * 2. Error with guidance to install the offline VSIX
 */
export default class DotnetRuntimeProvider {
    private _runtimeCache = new Map<string, Promise<string>>();

    constructor(private _logger: ILogger) {}

    /**
     * Acquires a path to a `dotnet` executable suitable for running service assemblies.
     * @returns The resolved dotnet executable path.
     * @throws If no runtime can be resolved.
     */
    public async acquireDotnetRuntime(runtimeConfigPath: string): Promise<string> {
        // Perf-harness escape hatch: fresh perf profiles have no runtime
        // acquisition extension, so the orchestrator supplies a dotnet path
        // directly. Inert unless PERF_MODE=1 (set only by the perf harness).
        if (process.env.PERF_MODE === "1" && process.env.PERF_DOTNET_PATH) {
            try {
                await fs.access(process.env.PERF_DOTNET_PATH);
                this._logger.debug(
                    "Using PERF_DOTNET_PATH runtime: " + process.env.PERF_DOTNET_PATH,
                );
                return process.env.PERF_DOTNET_PATH;
            } catch (err) {
                this._logger.error("PERF_DOTNET_PATH is not accessible", getErrorMessage(err));
            }
        }
        try {
            const runtimeRequirement = await this.getRuntimeRequirement(runtimeConfigPath);
            const cacheKey = `${runtimeRequirement.mode}:${runtimeRequirement.version}`;
            const cached = this._runtimeCache.get(cacheKey);
            if (cached) {
                return await cached;
            }

            const acquisition = this.acquireRuntimeFromExtension(runtimeRequirement).catch(
                (err) => {
                    this._runtimeCache.delete(cacheKey);
                    throw err;
                },
            );
            this._runtimeCache.set(cacheKey, acquisition);
            return await acquisition;
        } catch (err) {
            this._logger.error("Error acquiring .NET runtime", getErrorMessage(err));
        }
        this._logger.error("No .NET runtime found");
        throw new Error(ServiceClient.runtimeNotFoundError);
    }

    private async acquireRuntimeFromExtension(
        runtimeRequirement: DotnetRuntimeRequirement,
    ): Promise<string> {
        const extension = vscode.extensions.getExtension(Constants.dotnetRuntimeExtensionId);
        if (!extension) {
            this._logger.error("The .NET runtime extension is not installed");
            throw new Error(ServiceClient.runtimeNotFoundError);
        }
        await extension.activate();
        const result = await vscode.commands.executeCommand<{ dotnetPath: string }>(
            Constants.dotnetAcquireCommand,
            {
                version: runtimeRequirement.version,
                requestingExtensionId: Constants.extensionId,
                mode: runtimeRequirement.mode,
                forceUpdate: true,
            },
        );
        if (result?.dotnetPath) {
            await fs.access(result.dotnetPath);
            this._logger.debug("Acquired .NET runtime via command: " + result.dotnetPath);
            return result.dotnetPath;
        }
        throw new Error(ServiceClient.runtimeNotFoundError);
    }

    private async getRuntimeRequirement(
        runtimeConfigPath: string,
    ): Promise<DotnetRuntimeRequirement> {
        try {
            const runtimeConfig = JSON.parse(await fs.readFile(runtimeConfigPath, "utf-8")) as {
                runtimeOptions?: {
                    framework?: DotnetFrameworkRequirement;
                    frameworks?: DotnetFrameworkRequirement[];
                };
            };

            const frameworks = [
                ...(runtimeConfig.runtimeOptions?.framework
                    ? [runtimeConfig.runtimeOptions.framework]
                    : []),
                ...(runtimeConfig.runtimeOptions?.frameworks ?? []),
            ];
            const aspNetCoreFramework = frameworks.find(
                (framework) => framework.name === "Microsoft.AspNetCore.App" && framework.version,
            );
            if (aspNetCoreFramework?.version) {
                return {
                    mode: "aspnetcore",
                    version: aspNetCoreFramework.version,
                };
            }

            const netCoreFramework = frameworks.find(
                (framework) => framework.name === "Microsoft.NETCore.App" && framework.version,
            );
            if (netCoreFramework?.version) {
                return {
                    mode: "runtime",
                    version: netCoreFramework.version,
                };
            }
        } catch (err) {
            this._logger.error(
                `Unable to read .NET runtime version from ${runtimeConfigPath}`,
                getErrorMessage(err),
            );
            throw err;
        }

        throw new Error(
            `Unable to find supported .NET runtime framework in runtime config: ${runtimeConfigPath}`,
        );
    }
}

interface DotnetFrameworkRequirement {
    name?: string;
    version?: string;
}

interface DotnetRuntimeRequirement {
    mode: "runtime" | "aspnetcore";
    version: string;
}
