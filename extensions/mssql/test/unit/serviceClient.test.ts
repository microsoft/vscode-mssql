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
import * as Constants from "../../src/constants/constants";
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
import * as Utils from "../../src/models/utils";
import { TelemetryActions, TelemetryViews } from "../../src/sharedInterfaces/telemetry";
import { stubExtensionContext, stubMessageBoxes, stubTelemetry, stubVscodeEnv } from "./utils";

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

    suite("initializeForPlatform", () => {
        function setupServiceStartup() {
            const context = stubExtensionContext(sandbox);
            const platform = new PlatformInformation("win32", "x86_64");
            testServiceProvider.tryGetServerInstallFolder.resolves("installed");
            testServiceProvider.tryGetExecutablePathInFolder.resolves("service.exe");
            sandbox.stub(Utils, "getCommonLaunchArgsAndCleanupOldLogFiles").returns([]);
            return {
                context,
                start: sandbox.stub(LanguageClient.prototype, "start"),
                initialize: () => createServiceClient().initializeForPlatform(platform, context),
            };
        }

        test("starts both services before either finishes and waits for both", async () => {
            const { start, initialize } = setupServiceStartup();
            let pending = 0;
            let peak = 0;
            start.callsFake(async () => {
                peak = Math.max(peak, ++pending);
                await new Promise<void>((resolve) => setImmediate(resolve));
                pending--;
            });

            await initialize();

            expect(peak).to.equal(2);
            expect(pending).to.equal(0);
        });

        test("stops a late-starting sibling before falling back to another installation", async () => {
            const { context, start, initialize } = setupServiceStartup();
            const running = new Set<LanguageClient>();
            let failed = false;
            start.callsFake(async function (this: LanguageClient) {
                if (!failed && this.name === Constants.sqlToolsServiceName) {
                    failed = true;
                    throw new Error("platform startup failed");
                }
                await new Promise<void>((resolve) => setImmediate(resolve));
                running.add(this);
            });
            sandbox.stub(LanguageClient.prototype, "isRunning").callsFake(function (
                this: LanguageClient,
            ) {
                return running.has(this);
            });
            sandbox.stub(LanguageClient.prototype, "stop").callsFake(async function (
                this: LanguageClient,
            ) {
                running.delete(this);
            });

            await initialize();

            expect([...running].map((client) => client.name)).to.have.members([
                Constants.sqlToolsServiceName,
                Constants.resourceServiceName,
            ]);
            expect([...running]).to.have.members(context.subscriptions);
        });

        test("attaches notifications and requests registered before the language client is created", async () => {
            const { start, initialize } = setupServiceStartup();
            start.resolves();
            const onNotificationStub = sandbox.stub(LanguageClient.prototype, "onNotification");
            const onRequestStub = sandbox.stub(LanguageClient.prototype, "onRequest");
            const notifDisposable = { dispose: sandbox.stub() };
            const reqDisposable = { dispose: sandbox.stub() };
            onNotificationStub.returns(notifDisposable);
            onRequestStub.returns(reqDisposable);

            const serviceClient = createServiceClient();
            const earlyNotif = serviceClient.onNotification(
                LanguageServiceContracts.StatusChangedNotification.type,
                () => {},
            );
            const earlyReq = serviceClient.onRequest(
                LanguageServiceContracts.StatusChangedNotification.type as never,
                () => undefined,
            );

            await initialize();
            // Trigger client assignment on the same serviceClient instance
            const context = stubExtensionContext(sandbox);
            const platform = new PlatformInformation("win32", "x86_64");
            await serviceClient.initializeForPlatform(platform, context);

            expect(onNotificationStub).to.have.been.calledWith(
                LanguageServiceContracts.StatusChangedNotification.type,
            );
            expect(onRequestStub).to.have.been.calledOnce;

            earlyNotif.dispose();
            earlyReq.dispose();
            expect(notifDisposable.dispose).to.have.been.calledOnce;
            expect(reqDisposable.dispose).to.have.been.calledOnce;
        });

        test("moves handlers registered after a client exists onto the client that replaces it", async () => {
            const { context, start } = setupServiceStartup();
            start.resolves();
            // Not one of the notifications the client registers for itself.
            const nonTSqlDetected = LanguageServiceContracts.NonTSqlNotification.type;
            const onNotificationStub = sandbox.stub(LanguageClient.prototype, "onNotification");
            const firstAttachment = { dispose: sandbox.stub() };
            const secondAttachment = { dispose: sandbox.stub() };
            const nonTSqlStub = onNotificationStub.withArgs(sinon.match.same(nonTSqlDetected));
            nonTSqlStub.onFirstCall().returns(firstAttachment);
            nonTSqlStub.onSecondCall().returns(secondAttachment);

            const serviceClient = createServiceClient();
            const platform = new PlatformInformation("win32", "x86_64");
            await serviceClient.initializeForPlatform(platform, context);
            const registration = serviceClient.onNotification(nonTSqlDetected, () => {});
            const firstClient = nonTSqlStub.firstCall.thisValue;

            // A second launch, as a fallback launch would do, creates a new client.
            await serviceClient.initializeForPlatform(platform, context);

            expect(nonTSqlStub).to.have.been.calledTwice;
            expect(nonTSqlStub.secondCall.thisValue).to.not.equal(firstClient);
            expect(firstAttachment.dispose).to.have.been.calledOnce;

            registration.dispose();
            expect(secondAttachment.dispose).to.have.been.calledOnce;
        });

        test("queues sendRequest and sendNotification until background initialization finishes", async () => {
            const { context, start } = setupServiceStartup();
            sandbox
                .stub(PlatformInformation, "getCurrent")
                .resolves(new PlatformInformation("win32", "x86_64"));

            let resolveStart!: () => void;
            start.returns(
                new Promise<void>((resolve) => {
                    resolveStart = resolve;
                }),
            );
            const sendRequestStub = sandbox
                .stub(LanguageClient.prototype, "sendRequest")
                .resolves("ok");
            const sendNotificationStub = sandbox
                .stub(LanguageClient.prototype, "sendNotification")
                .resolves();

            const serviceClient = createServiceClient();
            expect(serviceClient.diagnosticCollection).to.be.undefined;

            const initPromise = serviceClient.initialize(context);
            const reqPromise = serviceClient.sendRequest(
                LanguageServiceContracts.StatusChangedNotification.type as never,
                { ownerUri: "u" } as never,
            );
            const notifPromise = serviceClient.sendNotification(
                LanguageServiceContracts.StatusChangedNotification.type,
                { ownerUri: "u", status: "ready" },
            );

            // Neither RPC should fire before STS start completes.
            await Promise.resolve();
            expect(sendRequestStub).to.not.have.been.called;
            expect(sendNotificationStub).to.not.have.been.called;

            resolveStart();
            await initPromise;

            expect(await reqPromise).to.equal("ok");
            await notifPromise;
            expect(sendRequestStub).to.have.been.calledOnce;
            expect(sendNotificationStub).to.have.been.calledOnce;
        });

        test("rejects queued sendRequest with the initialization error if STS fails to start", async () => {
            const { context } = setupServiceStartup();
            sandbox
                .stub(PlatformInformation, "getCurrent")
                .resolves(new PlatformInformation("invalid", "x86_64"));

            const serviceClient = createServiceClient();
            const initPromise = serviceClient.initialize(context);
            // Prevent unhandled rejection from the background init promise itself
            initPromise.catch(() => {});

            try {
                await serviceClient.sendRequest(
                    LanguageServiceContracts.StatusChangedNotification.type as never,
                );
                expect.fail("Expected queued sendRequest to reject when initialization fails");
            } catch (error) {
                expect((error as Error).message).to.include("Unsupported platform");
            }
        });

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
            // The prompt is not awaited by initialization, so let its response handler run.
            await new Promise<void>((resolve) => setImmediate(resolve));
            expect(openExternalStub).to.have.been.calledWith(
                sinon.match((uri: vscode.Uri) => uri.toString() === Constants.offlineVsixUrl),
            );
            expect(outputChannelShowStub()).to.have.been.calledWith(true);
        });

        test("fails initialization without waiting for the user to answer the offline VSIX prompt", async () => {
            const fixture: IFixture = {
                platformInfo: new PlatformInformation("win32", "x86_64", undefined),
            };
            // A notification the user never answers.
            (sandbox.stub(vscode.window, "showErrorMessage") as sinon.SinonStub).returns(
                new Promise(() => {}),
            );

            setupMocks(fixture);
            const serviceClient = createServiceClient();

            try {
                await serviceClient.initializeForPlatform(fixture.platformInfo, undefined);
                expect.fail("Expected initializeForPlatform to reject");
            } catch (error) {
                expect((error as Error).message).to.contain(
                    "downloadServerFiles should not be called for platform",
                );
            }
        });
    });

    suite("launchCommandAndArgs", () => {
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
