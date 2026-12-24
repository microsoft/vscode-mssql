/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as child_process from "child_process";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import * as semver from "semver";
import * as vscode from "vscode";
import { microsoftBuildSqlVersionKey } from "../common/constants";
import * as utils from "../common/utils";
import { ShellCommandOptions, ShellExecutionHelper } from "./shellExecutionHelper";
import { SqlProjects } from "../../constants/locConstants";
import { dotnetRuntimeExtensionId, extensionId } from "../../constants/constants";

export const DBProjectConfigurationKey = "sqlDatabaseProjects";
export const DotnetInstallLocationKey = "dotnetSDK Location";
export const NetCoreDoNotAskAgainKey = "netCoreDoNotAsk";
export const NetCoreMacDefaultPath = "/usr/local/share";
export const NetCoreLinuxDefaultPath = "/usr/share";
export const winPlatform = "win32";
export const macPlatform = "darwin";
export const linuxPlatform = "linux";
export const minSupportedNetCoreVersionForBuild = "8.0.0";

/**
 * Fallback version for Microsoft.Build.Sql when the setting is not configured or invalid.
 * NOTE: Keep this in sync with the default value in package.json:
 * sqlDatabaseProjects.microsoftBuildSqlVersion.default
 */
export const FALLBACK_MICROSOFT_BUILD_SQL_VERSION = "2.3.0";

export const enum netCoreInstallState {
    netCoreNotPresent,
    netCoreVersionNotSupported,
    netCoreVersionSupported,
}

const dotnet = os.platform() === "win32" ? "dotnet.exe" : "dotnet";

/**
 * Returns the configured Microsoft.Build.Sql version.
 *
 * Resolution order:
 * 1. User's configured value (global or workspace settings.json) — if it is a valid semver.
 * 2. Package.json default value — returned by config.get() when the user has not overridden the setting.
 * 3. FALLBACK_MICROSOFT_BUILD_SQL_VERSION — used only when both of the above are unavailable or
 *    not a valid semver (e.g. the extension package.json default is missing or the user typed an
 *    invalid version string).
 */
export function getMicrosoftBuildSqlVersion(): string {
    const config = vscode.workspace.getConfiguration(DBProjectConfigurationKey);
    const configured = config.get<string>(microsoftBuildSqlVersionKey)?.trim();
    if (configured && semver.valid(configured)) {
        return configured;
    }

    // Fall back to the hardcoded constant if config value is unavailable or invalid
    return FALLBACK_MICROSOFT_BUILD_SQL_VERSION;
}

export class NetCoreTool extends ShellExecutionHelper {
    private osPlatform: string = os.platform();
    private netCoreSdkInstalledVersion: string | undefined;
    private netCoreInstallState: netCoreInstallState = netCoreInstallState.netCoreVersionSupported;

    /**
     * This method presents the installation dialog for .NET Core, if not already present/supported
     * @param skipVersionSupportedCheck If true then skip the check to determine whether the .NET version is supported (for commands that work on all versions)
     * @returns True if .NET version was found and is supported
     * 			False if .NET version isn't present or present but not supported
     */
    public async findOrInstallNetCore(skipVersionSupportedCheck = false): Promise<boolean> {
        if (
            !this.isNetCoreInstallationPresent ||
            (this.isNetCoreInstallationPresent && !skipVersionSupportedCheck)
        ) {
            if (
                !this.isNetCoreInstallationPresent ||
                !(await this.isNetCoreVersionSupportedForBuild())
            ) {
                if (
                    vscode.workspace.getConfiguration(DBProjectConfigurationKey)[
                        NetCoreDoNotAskAgainKey
                    ] !== true
                ) {
                    void this.showInstallDialog(); // Removing await so that Build and extension load process doesn't wait on user input
                }
                return false;
            }
        }

        this.netCoreInstallState = netCoreInstallState.netCoreVersionSupported;
        return true;
    }

    constructor(_outputChannel: vscode.OutputChannel) {
        super(_outputChannel);
    }

    public async acquireNetCoreSdk(): Promise<string> {
        const candidates = new Set([
            ...[
                this.configuredDotnetLocation,
                process.env.DOTNET_ROOT,
                this.defaultLocalInstallLocationByDistribution,
            ]
                .filter((location): location is string => !!location)
                .map((location) => path.join(location, dotnet)),
            dotnet,
        ]);
        for (const executable of candidates) {
            if (await this.hasSupportedSdk(executable)) {
                return executable;
            }
        }

        const extension = vscode.extensions.getExtension(dotnetRuntimeExtensionId);
        if (!extension) {
            throw new DotNetError(SqlProjects.DotnetSdkAcquisitionUnavailable);
        }
        await extension.activate();

        const existingPath = await vscode.commands.executeCommand<string>("dotnet.findPath", {
            acquireContext: {
                version: `${semver.major(minSupportedNetCoreVersionForBuild)}.${semver.minor(minSupportedNetCoreVersionForBuild)}`,
                requestingExtensionId: extensionId,
                mode: "sdk",
            },
            versionSpecRequirement: "greater_than_or_equal",
            rejectPreviews: true,
        });
        if (existingPath) {
            await fs.promises.access(existingPath);
            return existingPath;
        }

        this._outputChannel.appendLine(SqlProjects.AcquiringDotnetSdk);
        const result = await vscode.commands.executeCommand<{ dotnetPath: string }>(
            "dotnet.acquireGlobalSDK",
            { version: "10.0", requestingExtensionId: extensionId, mode: "sdk" },
        );
        if (!result?.dotnetPath) {
            throw new DotNetError(SqlProjects.DotnetSdkAcquisitionFailed);
        }
        await fs.promises.access(result.dotnetPath);
        return result.dotnetPath;
    }

    private async hasSupportedSdk(executable: string): Promise<boolean> {
        return new Promise((resolve, reject) => {
            child_process.execFile(
                executable,
                ["--list-sdks"],
                { windowsHide: true, timeout: 15_000, encoding: "utf8" },
                (error, stdout) => {
                    if (error) {
                        if (error.code === "ENOENT" || error.code === "ENOTDIR") {
                            resolve(false);
                        } else {
                            reject(error);
                        }
                        return;
                    }
                    resolve(
                        stdout.split(/\r?\n/).some((line) => {
                            const version = line.trim().match(/^(\S+)\s+\[.+\]$/)?.[1];
                            return (
                                !!version &&
                                !!semver.valid(version) &&
                                !semver.prerelease(version) &&
                                semver.gte(version, minSupportedNetCoreVersionForBuild)
                            );
                        }),
                    );
                },
            );
        });
    }

    public async showInstallDialog(): Promise<void> {
        let result;
        if (this.netCoreInstallState === netCoreInstallState.netCoreNotPresent) {
            result = await vscode.window.showErrorMessage(
                SqlProjects.DotnetInstallationConfirmation,
                SqlProjects.UpdateDotnetLocation,
                SqlProjects.Install,
                SqlProjects.DoNotAskAgain,
            );
        } else {
            result = await vscode.window.showErrorMessage(
                SqlProjects.NetCoreSupportedVersionInstallationConfirmation(
                    this.netCoreSdkInstalledVersion!,
                ),
                SqlProjects.UpdateDotnetLocation,
                SqlProjects.Install,
                SqlProjects.DoNotAskAgain,
            );
        }

        if (result === SqlProjects.UpdateDotnetLocation) {
            //open settings
            await vscode.commands.executeCommand("workbench.action.openGlobalSettings");
        } else if (result === SqlProjects.Install) {
            //open install link
            const dotnetSdkUrl = "https://aka.ms/sqlprojects-dotnet";
            await vscode.env.openExternal(vscode.Uri.parse(dotnetSdkUrl));
        } else if (result === SqlProjects.DoNotAskAgain) {
            const config = vscode.workspace.getConfiguration(DBProjectConfigurationKey);
            await config.update(NetCoreDoNotAskAgainKey, true, vscode.ConfigurationTarget.Global);
        }
    }

    private get isNetCoreInstallationPresent(): boolean {
        const location = this.netcoreInstallLocation;
        const netCoreInstallationPresent = !!location && fs.existsSync(location);
        if (!netCoreInstallationPresent) {
            this.netCoreInstallState = netCoreInstallState.netCoreNotPresent;
        }
        return netCoreInstallationPresent;
    }

    private get configuredDotnetLocation(): string | undefined {
        if (!vscode.workspace.isTrusted) {
            return undefined;
        }
        const config = vscode.workspace.getConfiguration(DBProjectConfigurationKey);
        return config.inspect<string>(DotnetInstallLocationKey)?.globalValue;
    }

    public get netcoreInstallLocation(): string | undefined {
        return this.configuredDotnetLocation || this.defaultLocalInstallLocationByDistribution;
    }

    private get defaultLocalInstallLocationByDistribution(): string | undefined {
        switch (this.osPlatform) {
            case winPlatform:
                return this.defaultWindowsLocation;
            case macPlatform:
                return this.defaultMacLocation;
            case linuxPlatform:
                return this.defaultLinuxLocation;
            default:
                return undefined;
        }
    }

    private get defaultMacLocation(): string | undefined {
        return (
            this.getDotnetPathIfPresent(NetCoreMacDefaultPath) || //default folder for net core sdk on Mac
            this.getDotnetPathIfPresent(os.homedir()) ||
            undefined
        );
    }

    private get defaultLinuxLocation(): string | undefined {
        return (
            this.getDotnetPathIfPresent(NetCoreLinuxDefaultPath) || //default folder for net core sdk on Linux
            this.getDotnetPathIfPresent(os.homedir()) ||
            undefined
        );
    }

    private get defaultWindowsLocation(): string | undefined {
        return (
            this.getDotnetPathIfPresent(process.env["ProgramW6432"]) ||
            this.getDotnetPathIfPresent(process.env["ProgramFiles(x86)"]) ||
            this.getDotnetPathIfPresent(process.env["ProgramFiles"])
        );
    }

    private getDotnetPathIfPresent(folderPath: string | undefined): string | undefined {
        if (folderPath && fs.existsSync(path.join(folderPath, "dotnet"))) {
            return path.join(folderPath, "dotnet");
        }
        return undefined;
    }

    /**
     * This function checks if the installed dotnet version is at least minSupportedNetCoreVersionForBuild.
     * Versions lower than minSupportedNetCoreVersionForBuild aren't supported for building projects.
     * Returns: True if installed dotnet version is supported, false otherwise.
     * 			Undefined if dotnet isn't installed.
     */
    private async isNetCoreVersionSupportedForBuild(): Promise<boolean | undefined> {
        try {
            const spawn = child_process.spawn;
            let child: child_process.ChildProcessWithoutNullStreams;
            let isSupported = false;
            const stdoutBuffers: Buffer[] = [];

            child = spawn("dotnet", ["--version"]);

            child.stdout.on("data", (b: Buffer) => stdoutBuffers.push(b));

            await new Promise((resolve, reject) => {
                child.on("exit", () => {
                    this.netCoreSdkInstalledVersion = Buffer.concat(stdoutBuffers)
                        .toString("utf8")
                        .trim();

                    try {
                        if (
                            semver.gte(
                                this.netCoreSdkInstalledVersion,
                                minSupportedNetCoreVersionForBuild,
                            )
                        ) {
                            // Net core version greater than or equal to minSupportedNetCoreVersion are supported for Build
                            isSupported = true;
                        } else {
                            isSupported = false;
                        }
                        resolve({ stdout: this.netCoreSdkInstalledVersion });
                    } catch (err) {
                        console.log(err);
                        reject(err);
                    }
                });
                child.on("error", (err) => {
                    console.log(err);
                    this.netCoreInstallState = netCoreInstallState.netCoreNotPresent;
                    reject(err);
                });
            });

            if (isSupported) {
                this.netCoreInstallState = netCoreInstallState.netCoreVersionSupported;
            } else {
                this.netCoreInstallState = netCoreInstallState.netCoreVersionNotSupported;
            }

            return isSupported;
        } catch (err) {
            console.log(err);
            this.netCoreInstallState = netCoreInstallState.netCoreNotPresent;
            return undefined;
        }
    }

    /**
     * Runs the specified dotnet command
     * @param options The options to use when launching the process
     * @param skipVersionSupportedCheck If true then skip the check to determine whether the .NET version is supported (for commands that work on all versions)
     * @returns
     */
    public async runDotnetCommand(
        options: ShellCommandOptions,
        skipVersionSupportedCheck = false,
    ): Promise<string> {
        if (options && options.commandTitle !== undefined && options.commandTitle !== null) {
            this._outputChannel.appendLine(`\t[ ${options.commandTitle} ]`);
        }

        await this.verifyNetCoreInstallation(skipVersionSupportedCheck);

        const location = this.netcoreInstallLocation;
        if (!location) {
            throw new DotNetError(SqlProjects.DotnetInstallationConfirmation);
        }
        const dotnetPath = path.join(location, dotnet);
        const args = options.argument ? options.argument.split(/\s+/) : [];

        try {
            return await this.runStreamedCommand(dotnetPath, args, options);
        } catch (error) {
            this._outputChannel.append(
                SqlProjects.loc0ErroredOut1(
                    [dotnetPath, ...args].join(" "),
                    utils.getErrorMessage(error),
                ),
            ); //errors are localized in our code where emitted, other errors are pass through from external components that are not easily localized
            throw error;
        }
    }

    /**
     * Assesses whether the .NET Core installation is present and supported.
     * If not, it will prompt the user to install or update .NET Core.
     * @param skipVersionSupportedCheck
     */
    public async verifyNetCoreInstallation(skipVersionSupportedCheck = false): Promise<void> {
        if (!(await this.findOrInstallNetCore(skipVersionSupportedCheck))) {
            if (this.netCoreInstallState === netCoreInstallState.netCoreNotPresent) {
                throw new DotNetError(SqlProjects.DotnetInstallationConfirmation);
            } else {
                throw new DotNetError(
                    SqlProjects.NetCoreSupportedVersionInstallationConfirmation(
                        this.netCoreSdkInstalledVersion!,
                    ),
                );
            }
        }
    }
}

export class DotNetError extends Error {}
