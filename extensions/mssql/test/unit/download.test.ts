/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as sinon from "sinon";
import sinonChai from "sinon-chai";
import * as chai from "chai";
import { IStatusView } from "../../src/languageservice/interfaces";
import ServiceDownloadProvider from "../../src/languageservice/serviceDownloadProvider";
import DownloadHelper from "../../src/languageservice/downloadHelper";
import DecompressProvider from "../../src/languageservice/decompressProvider";
import ConfigUtils from "../../src/configurations/configUtils";
import { Runtime } from "../../src/models/platform";
import * as path from "path";
import { ILogger } from "../../src/sharedInterfaces/logger";
import fs = require("fs/promises");
import { expect } from "chai";
import { ServerStatusView } from "../../src/languageservice/serverStatus";
import { createStubLogger } from "./utils";

chai.use(sinonChai);

interface IFixture {
    downloadUrl?: string;
    downloadProvider?: ServiceDownloadProvider;
    downloadResult: Promise<void>;
    decompressResult: Promise<void>;
}

async function writeRequiredServiceFiles(
    installDirectory: string,
    runtime: Runtime,
): Promise<void> {
    const fileExtension =
        runtime === Runtime.Portable
            ? ".dll"
            : runtime === Runtime.Windows_64 || runtime === Runtime.Windows_ARM64
              ? ".exe"
              : "";

    await fs.writeFile(
        path.join(installDirectory, `MicrosoftSqlToolsServiceLayer${fileExtension}`),
        "",
    );
    await fs.writeFile(
        path.join(installDirectory, `SqlToolsResourceProviderService${fileExtension}`),
        "",
    );
}

async function pathExists(filePath: string): Promise<boolean> {
    return fs.access(filePath).then(
        () => true,
        () => false,
    );
}

async function listStagingDirectories(installDirectory: string): Promise<string[]> {
    const prefix = `${path.basename(installDirectory)}.installing-`;
    const entries = await fs.readdir(path.dirname(installDirectory)).catch((): string[] => []);
    return entries.filter((entry) => entry.startsWith(prefix));
}

async function removeStagingDirectories(installDirectory: string): Promise<void> {
    for (const entry of await listStagingDirectories(installDirectory)) {
        await fs.rm(path.join(path.dirname(installDirectory), entry), {
            recursive: true,
            force: true,
        });
    }
}

suite("ServiceDownloadProvider Tests", () => {
    let sandbox: sinon.SinonSandbox;
    let config: sinon.SinonStubbedInstance<ConfigUtils>;
    let statusView: sinon.SinonStubbedInstance<IStatusView>;
    let testDownloadHelper: sinon.SinonStubbedInstance<DownloadHelper>;
    let testDecompressProvider: sinon.SinonStubbedInstance<DecompressProvider>;
    let testLogger: sinon.SinonStubbedInstance<ILogger>;

    setup(() => {
        sandbox = sinon.createSandbox();
        config = sandbox.createStubInstance(ConfigUtils);
        statusView = sandbox.createStubInstance(ServerStatusView);
        testDownloadHelper = sandbox.createStubInstance(DownloadHelper);
        testDecompressProvider = sandbox.createStubInstance(DecompressProvider);
        testLogger = createStubLogger(sandbox);
    });

    teardown(() => {
        sandbox.restore();
    });

    test("getInstallDirectory should return the exact value from config if the path is absolute", async () => {
        const expectedPathFromConfig = __dirname;
        const expectedVersionFromConfig = "0.0.4";
        const expected = expectedPathFromConfig;
        config.getSqlToolsInstallDirectory.returns(expectedPathFromConfig);
        config.getSqlToolsPackageVersion.returns(expectedVersionFromConfig);
        const downloadProvider = new ServiceDownloadProvider(
            config,
            testLogger,
            statusView,
            testDownloadHelper,
            testDecompressProvider,
        );
        const actual = await downloadProvider.getOrCreateInstallDirectory(Runtime.OSX);
        expect(actual).to.equal(expected);
    });

    test("getInstallDirectory should add the version to the path given the path with the version template key", async () => {
        const expectedPathFromConfig = `${__dirname}/{#version#}`;
        const expectedVersionFromConfig = "0.0.4";
        const expected = `${__dirname}/0.0.4`;
        config.getSqlToolsInstallDirectory.returns(expectedPathFromConfig);
        config.getSqlToolsPackageVersion.returns(expectedVersionFromConfig);
        const downloadProvider = new ServiceDownloadProvider(
            config,
            testLogger,
            statusView,
            testDownloadHelper,
            testDecompressProvider,
        );
        const actual = await downloadProvider.getOrCreateInstallDirectory(Runtime.OSX);
        expect(actual).to.equal(expected);
    });

    test("getInstallDirectory should add the platform to the path given the path with the platform template key", async () => {
        const rootPath = path.resolve(__dirname);
        const expectedPathFromConfig = path.join(rootPath, "{#version#}", "{#platform#}");
        const expectedVersionFromConfig = "0.0.4";
        const expected = path.join(rootPath, "0.0.4", "OSX");
        config.getSqlToolsInstallDirectory.returns(expectedPathFromConfig);
        config.getSqlToolsPackageVersion.returns(expectedVersionFromConfig);
        const downloadProvider = new ServiceDownloadProvider(
            config,
            testLogger,
            statusView,
            testDownloadHelper,
            testDecompressProvider,
        );
        const actual = await downloadProvider.getOrCreateInstallDirectory(Runtime.OSX);
        expect(actual).to.equal(expected);
    });

    test("getRuntimeDownloadPackageFileName returns the configured platform archive", () => {
        config.getSqlToolsConfigValue
            .withArgs("downloadFileNames")
            .returns({ Windows_64: "win-x64.zip" });
        const downloadProvider = new ServiceDownloadProvider(
            config,
            testLogger,
            statusView,
            testDownloadHelper,
            testDecompressProvider,
        );

        expect(downloadProvider.getRuntimeDownloadPackageFileName(Runtime.Windows_64)).to.equal(
            "win-x64.zip",
        );
    });

    test("installServiceFromPackage copies and extracts a predownloaded package without HTTP", async () => {
        const testRoot = path.join(__dirname, "testPredownloadedService");
        const packagePath = path.join(testRoot, "Microsoft.SqlTools.ServiceLayer-win-x64.zip");
        const installDirectory = path.join(testRoot, "install");

        await fs.rm(testRoot, { recursive: true, force: true });
        try {
            await fs.mkdir(testRoot, { recursive: true });
            await fs.writeFile(packagePath, "package contents");
            config.getSqlToolsInstallDirectory.returns(installDirectory);
            config.getSqlToolsPackageVersion.returns("1.0.0");
            testDecompressProvider.decompress.resolves();

            const downloadProvider = new ServiceDownloadProvider(
                config,
                testLogger,
                statusView,
                testDownloadHelper,
                testDecompressProvider,
            );

            await downloadProvider.installServiceFromPackage(Runtime.Windows_64, packagePath);

            expect(testDownloadHelper.downloadFile).to.not.have.been.called;
            expect(testDecompressProvider.decompress).to.have.been.calledOnce;
            expect(testDecompressProvider.decompress.firstCall.args[0].isZipFile).to.be.true;
            expect(statusView.serviceInstalled).to.have.been.calledOnce;
        } finally {
            await fs.rm(testRoot, { recursive: true, force: true });
        }
    });

    test("installServiceFromPackage rejects a missing predownloaded package", async () => {
        const packagePath = path.join(__dirname, "missing-service-package.zip");
        const downloadProvider = new ServiceDownloadProvider(
            config,
            testLogger,
            statusView,
            testDownloadHelper,
            testDecompressProvider,
        );

        let error: Error | undefined;
        try {
            await downloadProvider.installServiceFromPackage(Runtime.Windows_64, packagePath);
        } catch (err) {
            if (!(err instanceof Error)) {
                throw err;
            }
            error = err;
        }

        expect(error?.message).to.equal(`SQL Tools Service package not found: ${packagePath}`);
        expect(testDownloadHelper.downloadFile).to.not.have.been.called;
        expect(testDecompressProvider.decompress).to.not.have.been.called;
    });

    test("tryGetInstallDirectory returns undefined when portable install folder exists but required files are missing", async () => {
        const installRoot = path.join(__dirname, "testServicePortableMissing");
        const installDirectory = path.join(installRoot, "1.0.0", "Portable");

        await fs.rm(installRoot, { recursive: true, force: true });
        try {
            await fs.mkdir(installDirectory, { recursive: true });

            config.getSqlToolsInstallDirectory.returns(
                path.join(installRoot, "{#version#}", "{#platform#}"),
            );
            config.getSqlToolsPackageVersion.returns("1.0.0");

            const downloadProvider = new ServiceDownloadProvider(
                config,
                testLogger,
                statusView,
                testDownloadHelper,
                testDecompressProvider,
            );

            const actual = await downloadProvider.tryGetInstallDirectory(Runtime.Portable);

            expect(actual).to.be.undefined;
        } finally {
            await fs.rm(installRoot, { recursive: true, force: true });
        }
    });

    test("tryGetInstallDirectory returns the folder when portable required files are present", async () => {
        const installRoot = path.join(__dirname, "testServicePortablePresent");
        const installDirectory = path.join(installRoot, "1.0.0", "Portable");

        await fs.rm(installRoot, { recursive: true, force: true });
        try {
            await fs.mkdir(installDirectory, { recursive: true });
            await writeRequiredServiceFiles(installDirectory, Runtime.Portable);

            config.getSqlToolsInstallDirectory.returns(
                path.join(installRoot, "{#version#}", "{#platform#}"),
            );
            config.getSqlToolsPackageVersion.returns("1.0.0");

            const downloadProvider = new ServiceDownloadProvider(
                config,
                testLogger,
                statusView,
                testDownloadHelper,
                testDecompressProvider,
            );

            const actual = await downloadProvider.tryGetInstallDirectory(Runtime.Portable);

            expect(actual).to.equal(installDirectory);
        } finally {
            await fs.rm(installRoot, { recursive: true, force: true });
        }
    });

    test("tryGetInstallDirectory returns the folder when Windows required files are present", async () => {
        const installRoot = path.join(__dirname, "testServiceWindowsPresent");
        const installDirectory = path.join(installRoot, "1.0.0", "Windows");

        await fs.rm(installRoot, { recursive: true, force: true });
        try {
            await fs.mkdir(installDirectory, { recursive: true });
            await writeRequiredServiceFiles(installDirectory, Runtime.Windows_64);

            config.getSqlToolsInstallDirectory.returns(
                path.join(installRoot, "{#version#}", "{#platform#}"),
            );
            config.getSqlToolsPackageVersion.returns("1.0.0");

            const downloadProvider = new ServiceDownloadProvider(
                config,
                testLogger,
                statusView,
                testDownloadHelper,
                testDecompressProvider,
            );

            const actual = await downloadProvider.tryGetInstallDirectory(Runtime.Windows_64);

            expect(actual).to.equal(installDirectory);
        } finally {
            await fs.rm(installRoot, { recursive: true, force: true });
        }
    });

    async function createDownloadProvider(fixture: IFixture): Promise<IFixture> {
        const fileName = "fileName";
        const baseDownloadUrl = "baseDownloadUrl/{#version#}/{#fileName#}";
        const version = "1.0.0";
        const installFolder = path.join(__dirname, "testService");
        const fileNamesJson = { Windows_64: fileName };
        const downloadUrl = "baseDownloadUrl/1.0.0/fileName";
        await fs.rm(installFolder, { recursive: true, force: true });

        config.getSqlToolsInstallDirectory.returns(installFolder);
        config.getSqlToolsConfigValue.withArgs("downloadFileNames").returns(fileNamesJson);
        config.getSqlToolsServiceDownloadUrl.returns(baseDownloadUrl);
        config.getSqlToolsPackageVersion.returns(version);
        testLogger.trace.returns();
        testLogger.info.returns();

        testDecompressProvider.decompress.callsFake(() => {
            return fixture.decompressResult;
        });
        testDownloadHelper.downloadFile.callsFake(() => {
            return fixture.downloadResult;
        });
        const downloadProvider = new ServiceDownloadProvider(
            config,
            testLogger,
            statusView,
            testDownloadHelper,
            testDecompressProvider,
        );
        fixture.downloadUrl = downloadUrl;
        fixture.downloadProvider = downloadProvider;
        return fixture;
    }

    test("installSQLToolsService should download and decompress the service and update the status", async () => {
        let fixture: IFixture = {
            downloadUrl: undefined,
            downloadProvider: undefined,
            downloadResult: Promise.resolve(),
            decompressResult: Promise.resolve(),
        };

        fixture = await createDownloadProvider(fixture);
        await fixture.downloadProvider!.downloadAndInstallService(Runtime.Windows_64);

        expect(testDownloadHelper.downloadFile).to.have.been.calledWith(fixture.downloadUrl);
        expect(testDecompressProvider.decompress).to.have.been.called;
    });

    test("downloadAndInstallService replaces a partial install only after extraction succeeds", async () => {
        const installDirectory = path.join(__dirname, "testServiceAtomicInstall");
        await fs.rm(installDirectory, { recursive: true, force: true });
        try {
            await fs.mkdir(installDirectory, { recursive: true });
            await fs.writeFile(path.join(installDirectory, "stale.dll"), "");
            config.getSqlToolsInstallDirectory.returns(installDirectory);
            config.getSqlToolsConfigValue
                .withArgs("downloadFileNames")
                .returns({ Windows_64: "fileName" });
            config.getSqlToolsServiceDownloadUrl.returns("baseDownloadUrl/{#fileName#}");
            config.getSqlToolsPackageVersion.returns("1.0.0");
            testDownloadHelper.downloadFile.resolves();
            testDecompressProvider.decompress.callsFake(async (pkg) => {
                expect(pkg.installPath).to.not.equal(installDirectory);
                await writeRequiredServiceFiles(pkg.installPath!, Runtime.Windows_64);
            });
            const downloadProvider = new ServiceDownloadProvider(
                config,
                testLogger,
                statusView,
                testDownloadHelper,
                testDecompressProvider,
            );

            await downloadProvider.downloadAndInstallService(Runtime.Windows_64);

            expect(await fs.readdir(installDirectory)).to.have.members([
                "MicrosoftSqlToolsServiceLayer.exe",
                "SqlToolsResourceProviderService.exe",
            ]);
            expect(await listStagingDirectories(installDirectory)).to.be.empty;
        } finally {
            await fs.rm(installDirectory, { recursive: true, force: true });
            await removeStagingDirectories(installDirectory);
        }
    });

    test("downloadAndInstallService restores the previous install when the new one cannot be moved into place", async () => {
        const installRoot = path.join(__dirname, "testServiceRestoreInstall");
        const installDirectory = path.join(installRoot, "Windows");
        await fs.rm(installRoot, { recursive: true, force: true });
        try {
            await fs.mkdir(installDirectory, { recursive: true });
            await fs.writeFile(path.join(installDirectory, "previous.dll"), "");
            config.getSqlToolsInstallDirectory.returns(installDirectory);
            config.getSqlToolsConfigValue
                .withArgs("downloadFileNames")
                .returns({ Windows_64: "fileName" });
            config.getSqlToolsServiceDownloadUrl.returns("baseDownloadUrl/{#fileName#}");
            config.getSqlToolsPackageVersion.returns("1.0.0");
            testDownloadHelper.downloadFile.resolves();
            testDecompressProvider.decompress.callsFake(async (pkg) => {
                await writeRequiredServiceFiles(pkg.installPath!, Runtime.Windows_64);
            });
            const lockedError = new Error("locked");
            const realRename = fs.rename;
            sandbox.stub(fs, "rename").callsFake(async (source, destination) => {
                if (String(source).startsWith(`${installDirectory}.installing-`)) {
                    throw lockedError;
                }
                return realRename(source, destination);
            });
            const downloadProvider = new ServiceDownloadProvider(
                config,
                testLogger,
                statusView,
                testDownloadHelper,
                testDecompressProvider,
            );

            let installError: unknown;
            try {
                await downloadProvider.downloadAndInstallService(Runtime.Windows_64);
            } catch (err) {
                installError = err;
            }

            expect(installError).to.equal(lockedError);
            expect(await fs.readdir(installDirectory)).to.deep.equal(["previous.dll"]);
            expect(await fs.readdir(installRoot)).to.deep.equal(["Windows"]);
        } finally {
            await fs.rm(installRoot, { recursive: true, force: true });
        }
    });

    function configureWindowsInstall(installDirectory: string): ServiceDownloadProvider {
        config.getSqlToolsInstallDirectory.returns(installDirectory);
        config.getSqlToolsConfigValue
            .withArgs("downloadFileNames")
            .returns({ Windows_64: "fileName" });
        config.getSqlToolsServiceDownloadUrl.returns("baseDownloadUrl/{#fileName#}");
        config.getSqlToolsPackageVersion.returns("1.0.0");
        testDownloadHelper.downloadFile.resolves();
        return new ServiceDownloadProvider(
            config,
            testLogger,
            statusView,
            testDownloadHelper,
            testDecompressProvider,
        );
    }

    test("downloadAndInstallService serializes overlapping installs into the same directory", async () => {
        const installDirectory = path.join(__dirname, "testServiceSerializedInstall");
        await fs.rm(installDirectory, { recursive: true, force: true });
        try {
            const downloadProvider = configureWindowsInstall(installDirectory);
            let activeExtractions = 0;
            let maxActiveExtractions = 0;
            testDecompressProvider.decompress.callsFake(async (pkg) => {
                activeExtractions++;
                maxActiveExtractions = Math.max(maxActiveExtractions, activeExtractions);
                await new Promise((resolve) => setImmediate(resolve));
                await writeRequiredServiceFiles(pkg.installPath!, Runtime.Windows_64);
                activeExtractions--;
            });

            await Promise.all([
                downloadProvider.downloadAndInstallService(Runtime.Windows_64),
                downloadProvider.downloadAndInstallService(Runtime.Windows_64),
            ]);

            expect(testDecompressProvider.decompress).to.have.been.calledTwice;
            expect(maxActiveExtractions).to.equal(1);
            expect(await downloadProvider.tryGetInstallDirectory(Runtime.Windows_64)).to.equal(
                installDirectory,
            );
            expect(await listStagingDirectories(installDirectory)).to.be.empty;
        } finally {
            await fs.rm(installDirectory, { recursive: true, force: true });
            await removeStagingDirectories(installDirectory);
        }
    });

    test("downloadAndInstallService removes staging directories abandoned by exited processes", async () => {
        const installRoot = path.join(__dirname, "testServiceAbandonedStaging");
        const installDirectory = path.join(installRoot, "Windows");
        const abandonedStaging = `${installDirectory}.installing-2147483646-abandoned`;
        const activeStaging = `${installDirectory}.installing-${process.pid}-active`;
        await fs.rm(installRoot, { recursive: true, force: true });
        try {
            await fs.mkdir(abandonedStaging, { recursive: true });
            await fs.mkdir(activeStaging, { recursive: true });
            const downloadProvider = configureWindowsInstall(installDirectory);
            testDecompressProvider.decompress.callsFake(async (pkg) => {
                await writeRequiredServiceFiles(pkg.installPath!, Runtime.Windows_64);
            });

            await downloadProvider.downloadAndInstallService(Runtime.Windows_64);

            expect(await pathExists(abandonedStaging)).to.be.false;
            expect(await pathExists(activeStaging)).to.be.true;
        } finally {
            await fs.rm(installRoot, { recursive: true, force: true });
        }
    });

    test("downloadAndInstallService keeps an install completed concurrently by another process", async () => {
        const installRoot = path.join(__dirname, "testServiceConcurrentCommit");
        const installDirectory = path.join(installRoot, "Windows");
        await fs.rm(installRoot, { recursive: true, force: true });
        try {
            const downloadProvider = configureWindowsInstall(installDirectory);
            testDecompressProvider.decompress.callsFake(async (pkg) => {
                await writeRequiredServiceFiles(pkg.installPath!, Runtime.Windows_64);
                // Another process moves the empty install directory aside for its own commit.
                await fs.rm(installDirectory, { recursive: true, force: true });
            });
            const realRename = fs.rename;
            sandbox.stub(fs, "rename").callsFake(async (source, destination) => {
                if (String(source).startsWith(`${installDirectory}.installing-`)) {
                    await fs.mkdir(installDirectory, { recursive: true });
                    await writeRequiredServiceFiles(installDirectory, Runtime.Windows_64);
                    await fs.writeFile(path.join(installDirectory, "other-installer.txt"), "");
                    throw Object.assign(new Error("directory not empty"), { code: "ENOTEMPTY" });
                }
                return realRename(source, destination);
            });

            await downloadProvider.downloadAndInstallService(Runtime.Windows_64);

            expect(await fs.readdir(installDirectory)).to.include("other-installer.txt");
            expect(await fs.readdir(installRoot)).to.deep.equal(["Windows"]);
            expect(statusView.serviceInstalled).to.have.been.calledOnce;
        } finally {
            await fs.rm(installRoot, { recursive: true, force: true });
        }
    });

    test("downloadAndInstallService keeps a concurrent install and discards its backup of the previous install", async () => {
        const installRoot = path.join(__dirname, "testServiceConcurrentCommitWithBackup");
        const installDirectory = path.join(installRoot, "Windows");
        await fs.rm(installRoot, { recursive: true, force: true });
        try {
            await fs.mkdir(installDirectory, { recursive: true });
            await fs.writeFile(path.join(installDirectory, "previous.dll"), "");
            const downloadProvider = configureWindowsInstall(installDirectory);
            testDecompressProvider.decompress.callsFake(async (pkg) => {
                await writeRequiredServiceFiles(pkg.installPath!, Runtime.Windows_64);
            });
            const realRename = fs.rename;
            sandbox.stub(fs, "rename").callsFake(async (source, destination) => {
                if (String(source).startsWith(`${installDirectory}.installing-`)) {
                    await fs.mkdir(installDirectory, { recursive: true });
                    await writeRequiredServiceFiles(installDirectory, Runtime.Windows_64);
                    await fs.writeFile(path.join(installDirectory, "other-installer.txt"), "");
                    throw Object.assign(new Error("directory not empty"), { code: "ENOTEMPTY" });
                }
                return realRename(source, destination);
            });

            await downloadProvider.downloadAndInstallService(Runtime.Windows_64);

            expect(await fs.readdir(installDirectory)).to.include("other-installer.txt");
            expect(await fs.readdir(installDirectory)).to.not.include("previous.dll");
            expect(await fs.readdir(installRoot)).to.deep.equal(["Windows"]);
            expect(statusView.serviceInstalled).to.have.been.calledOnce;
        } finally {
            await fs.rm(installRoot, { recursive: true, force: true });
        }
    });

    test("downloadAndInstallService leaves no usable install when extraction fails partway", async () => {
        const installDirectory = path.join(__dirname, "testServiceFailedInstall");
        await fs.rm(installDirectory, { recursive: true, force: true });
        try {
            config.getSqlToolsInstallDirectory.returns(installDirectory);
            config.getSqlToolsConfigValue
                .withArgs("downloadFileNames")
                .returns({ Windows_64: "fileName" });
            config.getSqlToolsServiceDownloadUrl.returns("baseDownloadUrl/{#fileName#}");
            config.getSqlToolsPackageVersion.returns("1.0.0");
            testDownloadHelper.downloadFile.resolves();
            const extractionError = new Error("extraction interrupted");
            testDecompressProvider.decompress.callsFake(async (pkg) => {
                await writeRequiredServiceFiles(pkg.installPath!, Runtime.Windows_64);
                throw extractionError;
            });
            const downloadProvider = new ServiceDownloadProvider(
                config,
                testLogger,
                statusView,
                testDownloadHelper,
                testDecompressProvider,
            );

            let installError: unknown;
            try {
                await downloadProvider.downloadAndInstallService(Runtime.Windows_64);
            } catch (err) {
                installError = err;
            }

            expect(installError).to.equal(extractionError);

            expect(await downloadProvider.tryGetInstallDirectory(Runtime.Windows_64)).to.be
                .undefined;
            expect(await listStagingDirectories(installDirectory)).to.be.empty;
            expect(statusView.serviceInstalled).to.not.have.been.called;
        } finally {
            await fs.rm(installDirectory, { recursive: true, force: true });
            await removeStagingDirectories(installDirectory);
        }
    });

    // @cssuh 10/22 - commented this test because it was throwing some random undefined errors
    test.skip("installSQLToolsService should not call decompress if download fails", async () => {
        let fixture: IFixture = {
            downloadUrl: undefined,
            downloadProvider: undefined,
            downloadResult: Promise.reject("download failed"),
            decompressResult: Promise.resolve(),
        };

        fixture = await createDownloadProvider(fixture);
        return fixture
            .downloadProvider!.downloadAndInstallService(Runtime.Windows_64)
            .catch((_) => {
                expect(testDownloadHelper.downloadFile).to.have.been.calledWith(
                    fixture.downloadUrl,
                );
                expect(testDecompressProvider.decompress).to.not.have.been.called;
            });
    });

    test.skip("installSQLToolsService should not update status to installed decompress fails", async () => {
        let fixture: IFixture = {
            downloadUrl: undefined,
            downloadProvider: undefined,
            downloadResult: Promise.resolve(),
            decompressResult: Promise.reject("download failed"),
        };

        fixture = await createDownloadProvider(fixture);
        return fixture
            .downloadProvider!.downloadAndInstallService(Runtime.Windows_64)
            .catch((_) => {
                expect(testDownloadHelper.downloadFile).to.have.been.calledWith(
                    fixture.downloadUrl,
                );
                expect(testDecompressProvider.decompress).to.have.been.called;
            });
    });
});
