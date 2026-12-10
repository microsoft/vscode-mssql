/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as path from "path";
import * as tmp from "tmp";
import { randomUUID } from "crypto";
import { Runtime, getRuntimeDisplayName } from "../models/platform";
import {
    IConfigUtils,
    IStatusView,
    IPackage,
    PackageError,
    IDecompressProvider,
} from "./interfaces";
import * as Constants from "../constants/constants";
import * as fs from "fs/promises";
import { ILogger } from "../sharedInterfaces/logger";
import DownloadHelper from "./downloadHelper";
import { getServiceExecutablePath, ServiceExecutable } from "./serviceExecutablePaths";

const stagingDirectorySuffix = ".installing-";
const installsInProgress = new Map<string, Promise<void>>();

function isProcessRunning(pid: number): boolean {
    try {
        process.kill(pid, 0);
        return true;
    } catch (err) {
        return (err as NodeJS.ErrnoException).code === "EPERM";
    }
}

/*
 * Service Download Provider class which handles downloading the SQL tools service.
 */
export default class ServiceDownloadProvider {
    constructor(
        private _config: IConfigUtils,
        private _logger: ILogger,
        private _statusView: IStatusView,
        private _downloadHelper: DownloadHelper,
        private _decompressProvider: IDecompressProvider,
    ) {
        // Ensure our temp files get cleaned up in case of error.
        tmp.setGracefulCleanup();
    }

    /**
     * Returns the download url for given platform
     */
    public getRuntimeDownloadPackageFileName(platform: Runtime): string {
        let fileNamesJson = this._config.getSqlToolsConfigValue("downloadFileNames") as Record<
            string,
            string | undefined
        >;

        let fileName = fileNamesJson[platform.toString()];

        if (fileName === undefined) {
            if (process.platform === "linux") {
                throw new Error("Unsupported linux distribution");
            } else {
                throw new Error(`Unsupported platform: ${process.platform}`);
            }
        }

        return fileName;
    }

    private async getInstallDirectoryPathForRuntime(runtime: Runtime): Promise<string> {
        let basePath = this.getInstallDirectoryRootPath();
        let versionFromConfig: string = this._config.getSqlToolsPackageVersion();
        basePath = basePath.replace("{#version#}", versionFromConfig);
        basePath = basePath.replace("{#platform#}", getRuntimeDisplayName(runtime));
        return basePath;
    }

    private async hasExpectedServiceFiles(
        installDirectory: string,
        runtime: Runtime,
    ): Promise<boolean> {
        for (const filePrefix of Object.values(ServiceExecutable)) {
            const filePath = getServiceExecutablePath(installDirectory, runtime, filePrefix);
            const stats = await fs.stat(filePath).catch(() => undefined);
            if (!stats?.isFile()) {
                return false;
            }
        }

        return true;
    }

    /**
     * Checks if the service is present and return the path of the installed service and if not present, returns undefined.
     * @param runtime
     */
    public async tryGetInstallDirectory(runtime: Runtime): Promise<string | undefined> {
        let basePath = await this.getInstallDirectoryPathForRuntime(runtime);
        try {
            await fs.access(basePath);
            if (!(await this.hasExpectedServiceFiles(basePath, runtime))) {
                return undefined;
            }
            return basePath;
        } catch {
            return undefined;
        }
    }

    /**
     * Returns SQL tools service installed folder, creating it if it doesn't exist.
     */
    public async getOrCreateInstallDirectory(platform: Runtime): Promise<string> {
        let basePath = await this.getInstallDirectoryPathForRuntime(platform);
        if (await this.tryGetInstallDirectory(platform)) {
            return basePath;
        }
        this._logger.debug(
            `Creating install directory for platform ${platform} at path ${basePath}`,
        );
        try {
            await fs.mkdir(basePath, { recursive: true });
        } catch {
            // Best effort to make the folder, if it already exists (expected scenario) or something else happens
            // then just carry on
        }
        return basePath;
    }

    /**
     * Returns SQL tools service installed folder root.
     */
    public getInstallDirectoryRootPath(): string {
        let installDirFromConfig: string = this._config.getSqlToolsInstallDirectory();

        let basePath: string;
        if (path.isAbsolute(installDirFromConfig)) {
            basePath = installDirFromConfig;
        } else {
            // The path from config is relative to the out folder
            basePath = path.join(__dirname, "../" + installDirFromConfig);
        }
        return basePath;
    }

    /**
     * Downloads the SQL tools service and decompresses it in the install folder.
     */
    public async downloadAndInstallService(platform: Runtime): Promise<boolean> {
        const fileName = this.getRuntimeDownloadPackageFileName(platform);
        const installDirectory = await this.getOrCreateInstallDirectory(platform);

        this._logger.info(`${Constants.serviceInstallingTo} ${installDirectory}.`);
        const urlString = this.buildDownloadUrl(fileName);

        const isZipFile: boolean = path.extname(fileName) === ".zip";

        this._logger.info(`${Constants.serviceDownloading} ${urlString}`);
        let pkg: IPackage = {
            installPath: installDirectory,
            url: urlString,
            tmpFile: undefined,
            isZipFile: isZipFile,
        };
        const tmpResult = await this.createTempPackageFile(pkg);
        pkg.tmpFile = tmpResult;

        try {
            await this._downloadHelper.downloadFile(pkg.url, pkg, this._logger, this._statusView);
            this._logger.debug(`Downloaded to ${pkg.tmpFile.name}...`);
            this._logger.info(" Done!");
            await this.decompressAndInstallPackage(pkg, platform);
        } catch (err) {
            this._logger.info(`[ERROR] ${err}`);
            throw err;
        }
        return true;
    }

    /**
     * Installs SQL Tools Service from a package that has already been downloaded.
     */
    public async installServiceFromPackage(
        platform: Runtime,
        packagePath: string,
    ): Promise<boolean> {
        const packageStats = await fs.stat(packagePath).catch(() => undefined);
        if (!packageStats?.isFile()) {
            throw new Error(`SQL Tools Service package not found: ${packagePath}`);
        }

        const installDirectory = await this.getOrCreateInstallDirectory(platform);
        this._logger.info(`${Constants.serviceInstallingTo} ${installDirectory}.`);

        const pkg: IPackage = {
            installPath: installDirectory,
            url: packagePath,
            tmpFile: undefined,
            isZipFile: path.extname(packagePath) === ".zip",
        };
        pkg.tmpFile = await this.createTempPackageFile(pkg);

        try {
            await fs.copyFile(packagePath, pkg.tmpFile.name);
            this._logger.debug(`Copied package to ${pkg.tmpFile.name}...`);
            await this.decompressAndInstallPackage(pkg, platform);
        } catch (err) {
            this._logger.info(`[ERROR] ${err}`);
            throw err;
        }

        return true;
    }

    private buildDownloadUrl(fileName: string): string {
        let baseDownloadUrl: string = this._config.getSqlToolsServiceDownloadUrl();
        let version: string = this._config.getSqlToolsPackageVersion();

        baseDownloadUrl = baseDownloadUrl.replace("{#version#}", version);
        baseDownloadUrl = baseDownloadUrl.replace("{#fileName#}", fileName);
        return baseDownloadUrl;
    }

    private createTempPackageFile(pkg: IPackage): Promise<tmp.SynchrounousResult> {
        return new Promise<tmp.SynchrounousResult>((resolve, reject) => {
            tmp.file({ prefix: "package-" }, (err, filePath, fd, cleanupCallback) => {
                if (err) {
                    return reject(new PackageError("Error from tmp.file", pkg, err));
                }

                resolve(<tmp.SynchrounousResult>{
                    name: filePath,
                    fd: fd,
                    removeCallback: cleanupCallback,
                });
            });
        });
    }

    /**
     * Installs a downloaded package. Installs into the same directory are serialized within this
     * process; installs from other processes are isolated by unique staging directories.
     */
    private async decompressAndInstallPackage(pkg: IPackage, platform: Runtime): Promise<void> {
        const installDirectory = pkg.installPath;
        const previousInstall = installsInProgress.get(installDirectory) ?? Promise.resolve();
        const install = previousInstall.then(() => this.stageAndCommitPackage(pkg, platform));
        const queueTail = install.catch(() => undefined);
        installsInProgress.set(installDirectory, queueTail);
        try {
            await install;
        } finally {
            if (installsInProgress.get(installDirectory) === queueTail) {
                installsInProgress.delete(installDirectory);
            }
        }
    }

    /**
     * Extracts the package into a staging directory and moves it into the install directory only
     * after extraction succeeds, so an interrupted or failed extraction is never mistaken for a
     * complete installation.
     */
    private async stageAndCommitPackage(pkg: IPackage, platform: Runtime): Promise<void> {
        this._logger.info("Installing ...");
        this._statusView.installingService();

        const installDirectory = pkg.installPath;
        await this.removeAbandonedStagingDirectories(installDirectory);
        const stagingDirectory = `${installDirectory}${stagingDirectorySuffix}${process.pid}-${randomUUID()}`;
        await fs.mkdir(stagingDirectory, { recursive: true });
        try {
            await this._decompressProvider.decompress(
                { ...pkg, installPath: stagingDirectory },
                this._logger,
            );
            await this.replaceInstallDirectory(stagingDirectory, installDirectory, platform);
        } finally {
            await fs.rm(stagingDirectory, { recursive: true, force: true }).catch(() => undefined);
        }

        this._statusView.serviceInstalled();
    }

    /**
     * Removes staging directories left behind by installs whose process has exited.
     */
    private async removeAbandonedStagingDirectories(installDirectory: string): Promise<void> {
        const parentDirectory = path.dirname(installDirectory);
        const stagingPrefix = `${path.basename(installDirectory)}${stagingDirectorySuffix}`;
        const entries = await fs.readdir(parentDirectory).catch((): string[] => []);
        for (const entry of entries) {
            if (!entry.startsWith(stagingPrefix)) {
                continue;
            }
            const ownerPid = Number.parseInt(entry.slice(stagingPrefix.length), 10);
            if (Number.isInteger(ownerPid) && isProcessRunning(ownerPid)) {
                continue;
            }
            await fs
                .rm(path.join(parentDirectory, entry), { recursive: true, force: true })
                .catch(() => undefined);
        }
    }

    /**
     * Moves a fully extracted staging directory into the install directory, restoring the previous
     * install directory if the move fails. If another process completed an install first, that
     * install is kept.
     */
    private async replaceInstallDirectory(
        stagingDirectory: string,
        installDirectory: string,
        platform: Runtime,
    ): Promise<void> {
        const backupDirectory = `${installDirectory}.old-${randomUUID()}`;
        const hasBackup = await fs.rename(installDirectory, backupDirectory).then(
            () => true,
            (err: NodeJS.ErrnoException) => {
                if (err.code === "ENOENT") {
                    return false;
                }
                throw err;
            },
        );

        try {
            await fs.rename(stagingDirectory, installDirectory);
        } catch (err) {
            // The previous install was moved aside, so an install present now was committed whole
            // by a concurrent installer and is complete.
            if (await this.hasExpectedServiceFiles(installDirectory, platform)) {
                this._logger.debug(
                    `Using SQL Tools Service installed concurrently at ${installDirectory}`,
                );
            } else {
                if (hasBackup) {
                    await fs.rename(backupDirectory, installDirectory).catch(() => undefined);
                }
                throw err;
            }
        }

        if (hasBackup) {
            await fs.rm(backupDirectory, { recursive: true, force: true }).catch(() => undefined);
        }
    }
}
