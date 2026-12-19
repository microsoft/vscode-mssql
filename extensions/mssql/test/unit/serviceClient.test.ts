/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as sinon from "sinon";
import sinonChai from "sinon-chai";
import * as chai from "chai";
import { expect } from "chai";
import * as vscode from "vscode";
import { LanguageClient } from "vscode-languageclient/node";
import { NotificationType, RequestType } from "vscode-languageclient";
import * as Constants from "../../src/constants/constants";
import * as providerSettings from "../../src/azure/providerSettings";
import * as utils from "../../src/models/utils";
import {
    Common as CommonLoc,
    Formatter as FormatterLoc,
    ServiceClient as ServiceClientLoc,
} from "../../src/constants/locConstants";
import ServerProvider from "../../src/languageservice/server";
import SqlToolsServiceClient, {
    configureSqlDataPlaneLaunchArgs,
    MINIMUM_STS2_SERVICE_VERSION,
    supportsSqlDataPlaneLaunch,
} from "../../src/languageservice/serviceclient";
import DotnetRuntimeProvider from "../../src/languageservice/dotnetRuntimeProvider";
import { PlatformInformation, Runtime } from "../../src/models/platform";
import StatusView from "../../src/views/statusView";
import * as LanguageServiceContracts from "../../src/models/contracts/languageService";
import { Logger } from "../../src/models/logger";
import { TelemetryActions, TelemetryViews } from "../../src/sharedInterfaces/telemetry";
import { stubMessageBoxes, stubTelemetry, stubVscodeEnv } from "./utils";

chai.use(sinonChai);

interface IFixture {
    platformInfo: PlatformInformation;
    platformServerPath?: string;
    portableServerPath?: string;
    downloadedPortableServerPath?: string;
    downloadedPlatformServerPath?: string;
}

interface ILaunchAttempt {
    serverFolder: string;
    runtime: Runtime;
    context: vscode.ExtensionContext | undefined;
}

suite("Service Client tests", () => {
    let sandbox: sinon.SinonSandbox;
    let testServiceProvider: sinon.SinonStubbedInstance<ServerProvider>;
    let testStatusView: sinon.SinonStubbedInstance<StatusView>;
    let loggerShowStub: sinon.SinonStub;
    let loggerErrorStub: sinon.SinonStub;
    let dotnetRuntimeProvider: sinon.SinonStubbedInstance<DotnetRuntimeProvider>;
    let sendActionEvent: sinon.SinonStub;
    let originalStsOverride: string | undefined;

    setup(() => {
        sandbox = sinon.createSandbox();
        testServiceProvider = sandbox.createStubInstance(ServerProvider);
        testStatusView = sandbox.createStubInstance(StatusView);
        loggerShowStub = sandbox.stub(Logger.prototype, "show");
        loggerErrorStub = sandbox.stub(Logger.prototype, "error");
        dotnetRuntimeProvider = sandbox.createStubInstance(DotnetRuntimeProvider);
        ({ sendActionEvent } = stubTelemetry(sandbox));
        originalStsOverride = process.env.MSSQL_SQLTOOLSSERVICE;
        delete process.env.MSSQL_SQLTOOLSSERVICE;
    });

    teardown(() => {
        if (originalStsOverride === undefined) {
            delete process.env.MSSQL_SQLTOOLSSERVICE;
        } else {
            process.env.MSSQL_SQLTOOLSSERVICE = originalStsOverride;
        }
        sandbox.restore();
    });

    function createServiceClient(): SqlToolsServiceClient {
        return new SqlToolsServiceClient(
            testServiceProvider,
            testStatusView,
            dotnetRuntimeProvider,
        );
    }

    function outputChannelShowStub(): sinon.SinonStub {
        return loggerShowStub;
    }

    function setupMocks(fixture: IFixture): void {
        testServiceProvider.tryGetServerInstallFolder.callsFake(async (runtime: Runtime) => {
            switch (runtime) {
                case fixture.platformInfo.runtimeId:
                    return fixture.platformServerPath;
                case Runtime.Portable:
                    return fixture.portableServerPath;
                default:
                    return undefined;
            }
        });

        testServiceProvider.downloadAndGetServerInstallFolder.callsFake(
            async (runtime: Runtime) => {
                switch (runtime) {
                    case Runtime.Portable:
                        if (fixture.downloadedPortableServerPath === undefined) {
                            throw new Error(
                                "downloadServerFiles should not be called for portable",
                            );
                        }
                        return fixture.downloadedPortableServerPath;
                    case fixture.platformInfo.runtimeId:
                        if (fixture.downloadedPlatformServerPath === undefined) {
                            throw new Error(
                                "downloadServerFiles should not be called for platform",
                            );
                        }
                        return fixture.downloadedPlatformServerPath;
                    default:
                        throw new Error(`Unexpected runtime: ${runtime}`);
                }
            },
        );
    }

    test("forwards SQL Tools Service telemetry", () => {
        const serviceClient = createServiceClient();
        const event: LanguageServiceContracts.SqlToolsServiceTelemetryParams = {
            params: {
                eventName: TelemetryActions.FormatCode,
                properties: { FormatterImplementation: "ScriptDom" },
                measures: { FormatterDurationMs: 12.5 },
            },
        };

        serviceClient.handleSqlToolsServiceTelemetryNotification()(event);

        expect(sendActionEvent).to.have.been.calledWithExactly(
            TelemetryViews.QueryEditor,
            TelemetryActions.FormatCode,
            {
                additionalProps: event.params.properties,
                additionalMeasurements: event.params.measures,
            },
        );
    });

    test("forwards SQL Tools Service telemetry without optional data", () => {
        const serviceClient = createServiceClient();

        serviceClient.handleSqlToolsServiceTelemetryNotification()({
            params: { eventName: TelemetryActions.PeekDefinitionRequested },
        });

        expect(sendActionEvent).to.have.been.calledWithExactly(
            TelemetryViews.QueryEditor,
            TelemetryActions.PeekDefinitionRequested,
            { additionalProps: {}, additionalMeasurements: {} },
        );
    });

    function formattingFailedEvent(): LanguageServiceContracts.FormattingFailedParams {
        return {
            ownerUri: "file:///query.sql",
            formatType: "Document",
            reason: "ParseError",
            parseErrorCount: 1,
        };
    }

    function stubFormatterNotificationConfiguration(enabled = true): sinon.SinonStub {
        const update = sandbox.stub().resolves();
        sandbox.stub(vscode.workspace, "getConfiguration").returns({
            get: sandbox.stub().returns(enabled),
            update,
        } as unknown as vscode.WorkspaceConfiguration);
        return update;
    }

    test("opens formatter feedback from a parse-error notification", async () => {
        const serviceClient = createServiceClient();
        stubFormatterNotificationConfiguration();
        const showWarningMessage = stubMessageBoxes(sandbox).showWarningMessage.resolves(
            FormatterLoc.sendFeedback,
        );
        const openExternal = stubVscodeEnv(sandbox).openExternal.resolves(true);

        await serviceClient.showFormattingFailedNotification(formattingFailedEvent());

        expect(showWarningMessage).to.have.been.calledWith(
            FormatterLoc.parseError,
            FormatterLoc.sendFeedback,
            CommonLoc.dontShowAgain,
        );
        expect(openExternal).to.have.been.calledWith(vscode.Uri.parse(Constants.feedbackUrl));
        expect(sendActionEvent).to.have.been.calledWith(
            TelemetryViews.QueryEditor,
            TelemetryActions.FormatterParseErrorSendFeedback,
        );
    });

    test("persists formatter parse-error notification suppression", async () => {
        const serviceClient = createServiceClient();
        const update = stubFormatterNotificationConfiguration();
        stubMessageBoxes(sandbox).showWarningMessage.resolves(CommonLoc.dontShowAgain);

        await serviceClient.showFormattingFailedNotification(formattingFailedEvent());

        expect(update).to.have.been.calledWith(
            "format.showParseErrorNotification",
            false,
            vscode.ConfigurationTarget.Global,
        );
        expect(sendActionEvent).to.have.been.calledWith(
            TelemetryViews.QueryEditor,
            TelemetryActions.FormatterParseErrorDontShowAgain,
        );
    });

    test("logs formatter notification handling failures", async () => {
        const serviceClient = createServiceClient();
        const error = new Error("notification failed");
        sandbox.stub(serviceClient, "showFormattingFailedNotification").rejects(error);

        serviceClient.handleFormattingFailedNotification()(formattingFailedEvent());
        await new Promise((resolve) => setImmediate(resolve));

        expect(loggerErrorStub).to.have.been.calledWith(
            "Failed to handle formatting failure notification.",
            error.message,
        );
    });

    test("does not show a suppressed formatter parse-error notification", async () => {
        const serviceClient = createServiceClient();
        stubFormatterNotificationConfiguration(false);
        const showWarningMessage = stubMessageBoxes(sandbox).showWarningMessage;

        await serviceClient.showFormattingFailedNotification(formattingFailedEvent());

        expect(showWarningMessage).not.to.have.been.called;
    });

    test("allows only one formatter parse-error prompt at a time", async () => {
        const serviceClient = createServiceClient();
        stubFormatterNotificationConfiguration();
        let resolvePrompt: (action: string | undefined) => void;
        const promptResult = new Promise<string | undefined>((resolve) => {
            resolvePrompt = resolve;
        });
        const showWarningMessage =
            stubMessageBoxes(sandbox).showWarningMessage.returns(promptResult);

        const firstPrompt = serviceClient.showFormattingFailedNotification(formattingFailedEvent());
        const secondPrompt =
            serviceClient.showFormattingFailedNotification(formattingFailedEvent());

        expect(showWarningMessage).to.have.been.calledOnce;
        resolvePrompt(undefined);
        await Promise.all([firstPrompt, secondPrompt]);
    });

    function stubLaunches(
        serviceClient: SqlToolsServiceClient,
        launchImpl?: (attempt: ILaunchAttempt) => Promise<void>,
    ): sinon.SinonStub {
        const mockClient = {
            onReady: sandbox.stub().resolves(),
        };

        return sandbox
            .stub(serviceClient as never, "initializeLanguageClient" as never)
            .callsFake(
                async (
                    serverFolder: string,
                    runtime: Runtime,
                    context: vscode.ExtensionContext | undefined,
                ) => {
                    if (launchImpl) {
                        await launchImpl({ serverFolder, runtime, context });
                    }
                    (serviceClient as unknown as { _client: typeof mockClient })._client =
                        mockClient;
                },
            );
    }

    suite("while the service starts", () => {
        const request = new RequestType<string, string, void>("test/request");
        const notification = new NotificationType<string>("test/notification");
        let serviceClient: SqlToolsServiceClient;
        let languageClient: sinon.SinonStubbedInstance<LanguageClient>;
        let finishLaunch: (error?: Error) => void;

        setup(() => {
            serviceClient = createServiceClient();
            languageClient = sandbox.createStubInstance(LanguageClient);
            sandbox
                .stub(PlatformInformation, "getCurrent")
                .resolves(new PlatformInformation("win32", "x86_64", undefined));
            testServiceProvider.tryGetExecutablePathInFolder.resolves("service.dll");
            sandbox
                .stub(serviceClient as never, "createLanguageClient" as never)
                .resolves(languageClient as never);
            sandbox.stub(serviceClient, "initializeForPlatform").callsFake(async () => {
                await serviceClient["initializeLanguageClient"](
                    "folder",
                    Runtime.Portable,
                    undefined as unknown as vscode.ExtensionContext,
                );
                await new Promise<void>((resolve, reject) => {
                    finishLaunch = (error) => (error ? reject(error) : resolve());
                });
            });
        });

        function initialize(): Promise<void> {
            return serviceClient.initialize({
                logUri: vscode.Uri.file("/logs"),
            } as vscode.ExtensionContext);
        }

        const settle = () => new Promise((resolve) => setImmediate(resolve));

        test("holds messages until the service is up, then sends them in order", async () => {
            languageClient.sendRequest.resolves("response");
            const initialized = initialize();
            const response = serviceClient.sendRequest(request, "first");
            const notified = serviceClient.sendNotification(notification, "second");
            await settle();

            expect(languageClient.sendRequest).not.to.have.been.called;
            expect(languageClient.sendNotification).not.to.have.been.called;

            finishLaunch();
            await Promise.all([initialized, notified]);

            expect(await response).to.equal("response");
            expect(languageClient.sendRequest).to.have.been.calledOnceWith(request, "first");
            expect(languageClient.sendNotification).to.have.been.calledAfter(
                languageClient.sendRequest,
            );
        });

        test("rejects held and later requests with the launch error", async () => {
            const initialized = initialize().catch((error) => error);
            const held = Promise.resolve(serviceClient.sendRequest(request, "held")).catch(
                (error) => error,
            );
            await settle();
            const error = new Error("cannot start");
            finishLaunch(error);

            expect(await initialized).to.equal(error);
            expect(await held).to.equal(error);
            const later = Promise.resolve(serviceClient.sendRequest(request, "later")).catch(
                (error) => error,
            );
            expect(await later).to.equal(error);
            expect(languageClient.sendRequest).not.to.have.been.called;
        });

        test("adds handlers that were registered before the client existed", async () => {
            const dispose = sandbox.stub();
            languageClient.onNotification.returns({ dispose });
            languageClient.onRequest.returns({ dispose: sandbox.stub() });
            const onNotification = sandbox.stub();
            const onRequest = sandbox.stub();

            const registration = serviceClient.onNotification(notification, onNotification);
            serviceClient.onRequest(request, onRequest);
            const removed = serviceClient.onNotification(notification, sandbox.stub());
            removed.dispose();
            expect(languageClient.onNotification).not.to.have.been.called;

            const initialized = initialize();
            await settle();
            finishLaunch();
            await initialized;

            expect(languageClient.onNotification).to.have.been.calledOnceWith(
                notification,
                onNotification,
            );
            expect(languageClient.onRequest).to.have.been.calledOnceWith(request, onRequest);
            registration.dispose();
            expect(dispose).to.have.been.calledOnce;
        });

        suite("when the extension is deactivated", () => {
            let subscriptions: vscode.Disposable[];
            let finishStart: (error?: Error) => void;
            let kill: sinon.SinonStub;

            setup(() => {
                subscriptions = [];
                kill = sandbox.stub();
                sandbox.stub(languageClient, "serverProcess").get(() => ({ kill }));
                languageClient.start.returns(
                    new Promise<void>((resolve, reject) => {
                        finishStart = (error) => (error ? reject(error) : resolve());
                    }),
                );
                (serviceClient.initializeForPlatform as sinon.SinonStub).restore();
                testServiceProvider.tryGetServerInstallFolder.resolves("folder");
            });

            function launch(): Promise<void | Error> {
                return serviceClient
                    .initialize({
                        logUri: vscode.Uri.file("/logs"),
                        subscriptions,
                    } as unknown as vscode.ExtensionContext)
                    .catch((error) => error);
            }

            const deactivate = () =>
                subscriptions.forEach((subscription) => subscription.dispose());

            test("ends a service that is still starting and tries no other launch", async () => {
                const showErrorMessageStub = sandbox.stub(vscode.window, "showErrorMessage");
                const launched = launch();
                await settle();
                await settle();
                expect(languageClient.start).to.have.been.calledOnce;

                deactivate();
                expect(kill).to.have.been.calledOnce;
                expect(languageClient.stop).not.to.have.been.called;

                finishStart(new Error("connection closed"));
                expect(await launched).to.be.instanceOf(Error);
                expect(languageClient.start).to.have.been.calledOnce;
                expect(testServiceProvider.downloadAndGetServerInstallFolder).not.to.have.been
                    .called;
                expect(showErrorMessageStub).not.to.have.been.called;
            });

            test("stops a service that has started", async () => {
                languageClient.stop.resolves();
                const launched = launch();
                await settle();
                await settle();
                finishStart();
                expect(await launched).to.equal(undefined);

                deactivate();
                expect(languageClient.stop).to.have.been.calledOnce;
                expect(kill).not.to.have.been.called;
            });
        });
    });

    suite("initializeForPlatform", () => {
        test("throws for unsupported platforms before trying to launch", async () => {
            const fixture: IFixture = {
                platformInfo: new PlatformInformation("invalid platform", "x86_64", undefined),
            };

            setupMocks(fixture);
            const serviceClient = createServiceClient();

            try {
                await serviceClient.initializeForPlatform(fixture.platformInfo, undefined);
                expect.fail("Expected initializeForPlatform to throw for an invalid platform");
            } catch (error) {
                expect((error as Error).message).to.equal(
                    "Unsupported platform: invalid platform and architecture: x86_64",
                );
            }

            expect(testServiceProvider.tryGetServerInstallFolder.notCalled).to.be.true;
            expect(testServiceProvider.downloadAndGetServerInstallFolder.notCalled).to.be.true;
        });

        test("uses the STS override path and skips install lookup", async () => {
            const fixture: IFixture = {
                platformInfo: new PlatformInformation("win32", "x86_64", undefined),
            };
            process.env.MSSQL_SQLTOOLSSERVICE = "/tmp/sqltools-override";

            setupMocks(fixture);
            const serviceClient = createServiceClient();
            const launchStub = stubLaunches(serviceClient);

            await serviceClient.initializeForPlatform(fixture.platformInfo, undefined);

            expect(serviceClient.sqlToolsServicePath).to.equal("/tmp/sqltools-override");
            expect(launchStub).to.have.been.calledWithMatch(
                "/tmp/sqltools-override",
                Runtime.Portable,
                undefined,
            );
            expect(testServiceProvider.tryGetServerInstallFolder.notCalled).to.be.true;
            expect(testServiceProvider.downloadAndGetServerInstallFolder.notCalled).to.be.true;
        });

        test("does not fall back when the STS override path fails", async () => {
            const fixture: IFixture = {
                platformServerPath: "installed-platform-service",
                downloadedPortableServerPath: "downloaded-portable-service",
                downloadedPlatformServerPath: "downloaded-platform-service",
                platformInfo: new PlatformInformation("win32", "x86_64", undefined),
            };
            process.env.MSSQL_SQLTOOLSSERVICE = "/tmp/sqltools-override";

            setupMocks(fixture);
            const serviceClient = createServiceClient();
            stubLaunches(serviceClient, async (attempt) => {
                if (attempt.serverFolder === "/tmp/sqltools-override") {
                    throw new Error("override launch failed");
                }
            });

            try {
                await serviceClient.initializeForPlatform(fixture.platformInfo, undefined);
                expect.fail("Expected initializeForPlatform to rethrow the override failure");
            } catch (error) {
                expect((error as Error).message).to.equal("override launch failed");
            }

            expect(testServiceProvider.tryGetServerInstallFolder.notCalled).to.be.true;
            expect(testServiceProvider.downloadAndGetServerInstallFolder.notCalled).to.be.true;
        });

        test("uses the installed platform service before any portable fallback", async () => {
            const fixture: IFixture = {
                platformServerPath: "installed-platform-service",
                portableServerPath: "installed-portable-service",
                downloadedPortableServerPath: "downloaded-portable-service",
                platformInfo: new PlatformInformation("win32", "x86_64", undefined),
            };

            setupMocks(fixture);
            const serviceClient = createServiceClient();
            const launchStub = stubLaunches(serviceClient);

            await serviceClient.initializeForPlatform(fixture.platformInfo, undefined);

            expect(serviceClient.sqlToolsServicePath).to.equal("installed-platform-service");
            expect(launchStub).to.have.been.calledWithMatch(
                "installed-platform-service",
                Runtime.Windows_64,
                undefined,
            );
            expect(testServiceProvider.tryGetServerInstallFolder.calledWith(Runtime.Windows_64)).to
                .be.true;
            expect(testServiceProvider.downloadAndGetServerInstallFolder.notCalled).to.be.true;
            expect(outputChannelShowStub()).to.not.have.been.called;
        });

        test("falls back to an installed portable service when the platform service is missing", async () => {
            const fixture: IFixture = {
                portableServerPath: "installed-portable-service",
                platformInfo: new PlatformInformation("win32", "x86_64", undefined),
            };

            setupMocks(fixture);
            const serviceClient = createServiceClient();
            const launchStub = stubLaunches(serviceClient);

            await serviceClient.initializeForPlatform(fixture.platformInfo, undefined);

            expect(serviceClient.sqlToolsServicePath).to.equal("installed-portable-service");
            expect(launchStub).to.have.been.calledWithMatch(
                "installed-portable-service",
                Runtime.Portable,
                undefined,
            );
            expect(testServiceProvider.tryGetServerInstallFolder.calledWith(Runtime.Portable)).to.be
                .true;
            expect(testServiceProvider.downloadAndGetServerInstallFolder.notCalled).to.be.true;
        });

        test("downloads the portable service when nothing is already installed", async () => {
            const fixture: IFixture = {
                downloadedPortableServerPath: "downloaded-portable-service",
                platformInfo: new PlatformInformation("win32", "x86_64", undefined),
            };

            setupMocks(fixture);
            const serviceClient = createServiceClient();
            const launchStub = stubLaunches(serviceClient);

            await serviceClient.initializeForPlatform(fixture.platformInfo, undefined);

            expect(serviceClient.sqlToolsServicePath).to.equal("downloaded-portable-service");
            expect(testServiceProvider.downloadAndGetServerInstallFolder).to.have.been.calledWith(
                Runtime.Portable,
            );
            expect(launchStub).to.have.been.calledWithMatch(
                "downloaded-portable-service",
                Runtime.Portable,
                undefined,
            );
            expect(outputChannelShowStub()).to.have.been.calledWith(true);
        });

        test("falls back to downloading the platform service when the portable launch fails", async () => {
            const fixture: IFixture = {
                downloadedPortableServerPath: "downloaded-portable-service",
                downloadedPlatformServerPath: "downloaded-platform-service",
                platformInfo: new PlatformInformation("win32", "x86_64", undefined),
            };

            setupMocks(fixture);
            const serviceClient = createServiceClient();
            const launchStub = stubLaunches(serviceClient, async (attempt) => {
                if (attempt.serverFolder === "downloaded-portable-service") {
                    throw new Error("portable launch failed");
                }
            });

            await serviceClient.initializeForPlatform(fixture.platformInfo, undefined);

            expect(serviceClient.sqlToolsServicePath).to.equal("downloaded-platform-service");
            expect(testServiceProvider.downloadAndGetServerInstallFolder).to.have.been.calledWith(
                Runtime.Portable,
            );
            expect(testServiceProvider.downloadAndGetServerInstallFolder).to.have.been.calledWith(
                Runtime.Windows_64,
            );
            expect(launchStub).to.have.been.calledWithMatch(
                "downloaded-platform-service",
                Runtime.Windows_64,
                undefined,
            );
        });

        test("shows the offline VSIX link prompt and opens the offline download when every launch strategy fails", async () => {
            const fixture: IFixture = {
                platformInfo: new PlatformInformation("win32", "x86_64", undefined),
            };
            const showErrorMessageStub = sandbox.stub(
                vscode.window,
                "showErrorMessage",
            ) as sinon.SinonStub;
            showErrorMessageStub.resolves(ServiceClientLoc.downloadOfflineVsix);
            const openExternalStub = stubVscodeEnv(sandbox).openExternal.resolves(true);

            setupMocks(fixture);
            const serviceClient = createServiceClient();

            try {
                await serviceClient.initializeForPlatform(fixture.platformInfo, undefined);
                expect.fail(
                    "Expected initializeForPlatform to throw when all launch strategies fail",
                );
            } catch (error) {
                expect((error as Error).message).to.contain(
                    "downloadServerFiles should not be called for platform",
                );
            }

            expect(showErrorMessageStub).to.have.been.calledWithMatch(
                sinon.match("downloadServerFiles should not be called for platform"),
                ServiceClientLoc.downloadOfflineVsix,
                ServiceClientLoc.copyLinkToClipboard,
            );
            expect(openExternalStub).to.have.been.calledWith(
                sinon.match((uri: vscode.Uri) => uri.toString() === Constants.offlineVsixUrl),
            );
            expect(outputChannelShowStub()).to.have.been.calledWith(true);
        });
    });

    suite("launchCommandAndArgs", () => {
        test("passes the selected cloud's SQL audience and Dataverse suffix to STS", async () => {
            const cloud = providerSettings.publicAzureProviderSettings;
            sandbox.stub(providerSettings, "getCloudProviderSettings").returns({
                ...cloud,
                settings: {
                    ...cloud.settings,
                    sqlResource: {
                        ...cloud.settings.sqlResource,
                        endpoint: "https://sql.private.example/",
                    },
                },
                dataverse: { dynamicsCrmDnsSuffix: ".crm.private.example" },
            });
            sandbox.stub(utils, "getCommonLaunchArgsAndCleanupOldLogFiles").returns([]);
            const launch =
                await createServiceClient()["generateSqlToolsServiceServerOptions"]("service.exe");
            expect(launch).to.have.nested.property(
                "options.env.MSSQL_ENTRA_SQL_RESOURCE",
                "https://sql.private.example/",
            );
            expect(launch).to.have.nested.property(
                "options.env.MSSQL_ENTRA_DATAVERSE_DNS_SUFFIX",
                ".crm.private.example",
            );
        });

        test("uses the acquired dotnet runtime for dll services", async () => {
            const serviceClient = createServiceClient();
            dotnetRuntimeProvider.acquireDotnetRuntime.resolves("/usr/local/bin/dotnet");

            const launchInfo = await (
                serviceClient as unknown as {
                    launchCommandAndArgs(
                        executablePath: string,
                    ): Promise<{ command: string; args: string[] }>;
                }
            ).launchCommandAndArgs("MicrosoftSqlToolsServiceLayer.dll");

            expect(launchInfo).to.deep.equal({
                command: "/usr/local/bin/dotnet",
                args: ["MicrosoftSqlToolsServiceLayer.dll"],
            });
            expect(dotnetRuntimeProvider.acquireDotnetRuntime).to.have.been.calledWith(
                "MicrosoftSqlToolsServiceLayer.runtimeconfig.json",
            );
        });

        test("uses the executable path directly for self-contained services", async () => {
            const serviceClient = createServiceClient();

            const launchInfo = await (
                serviceClient as unknown as {
                    launchCommandAndArgs(
                        executablePath: string,
                    ): Promise<{ command: string; args: string[] }>;
                }
            ).launchCommandAndArgs("/tmp/MicrosoftSqlToolsServiceLayer");

            expect(launchInfo).to.deep.equal({
                command: "/tmp/MicrosoftSqlToolsServiceLayer",
                args: [],
            });
            expect(dotnetRuntimeProvider.acquireDotnetRuntime.notCalled).to.be.true;
        });

        test("rethrows dotnet runtime acquisition failures without wrapping", async () => {
            const serviceClient = createServiceClient();
            dotnetRuntimeProvider.acquireDotnetRuntime.rejects(new Error("runtime missing"));

            try {
                await (
                    serviceClient as unknown as {
                        launchCommandAndArgs(
                            executablePath: string,
                        ): Promise<{ command: string; args: string[] }>;
                    }
                ).launchCommandAndArgs("MicrosoftSqlToolsServiceLayer.dll");
                expect.fail("Expected launchCommandAndArgs to throw when dotnet acquisition fails");
            } catch (error) {
                expect((error as Error).message).to.equal("runtime missing");
            }
        });
    });

    suite("SQL Data Plane launch arguments", () => {
        test("does not enable STS v2 by default", () => {
            const args = ["--parallel-message-processing"];

            configureSqlDataPlaneLaunchArgs(args, false);

            expect(args).to.deep.equal(["--parallel-message-processing"]);
        });

        test("enables the STS v2 lane when the preview and compatible service are enabled", () => {
            const args = ["--parallel-message-processing"];

            configureSqlDataPlaneLaunchArgs(args, true, MINIMUM_STS2_SERVICE_VERSION);

            expect(args).to.deep.equal(["--parallel-message-processing", "--enable-sts2"]);
        });

        test("does not pass the STS v2 flag to an older service that would reject it", () => {
            const args = ["--parallel-message-processing"];

            configureSqlDataPlaneLaunchArgs(args, true, "6.0.20260810.1");

            expect(args).to.deep.equal(["--parallel-message-processing"]);
        });

        test("compares generated STS versions numerically", () => {
            expect(supportsSqlDataPlaneLaunch("6.0.20260825.2")).to.equal(true);
            expect(supportsSqlDataPlaneLaunch("6.0.20260825.10")).to.equal(true);
            expect(supportsSqlDataPlaneLaunch("6.0.20260825.1")).to.equal(false);
            expect(supportsSqlDataPlaneLaunch("not-a-version")).to.equal(false);
        });
    });

    test("handleLanguageServiceStatusNotification should change the UI status", () => {
        const testFile = "file:///my/test/file.sql";
        const status = "new status";
        const serviceClient = createServiceClient();
        const statusChangeParams = new LanguageServiceContracts.StatusChangeParams();
        statusChangeParams.ownerUri = testFile;
        statusChangeParams.status = status;

        serviceClient.handleLanguageServiceStatusNotification()(statusChangeParams);

        expect(testStatusView.languageServiceStatusChanged).to.have.been.calledWithExactly(
            testFile,
            status,
        );
    });
});
