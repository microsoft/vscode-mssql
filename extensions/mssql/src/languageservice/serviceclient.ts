/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as vscode from "vscode";
import { LanguageClient, ServerOptions, TransportKind } from "vscode-languageclient/node";
import { getStsDiagEnvironment } from "../diagnostics/stsDiagListener";
import {
    type CloseHandlerResult,
    LanguageClientOptions,
    RequestType,
    NotificationType,
    NotificationHandler,
    type RequestHandler,
    type RequestParam,
    ErrorAction,
    type ErrorHandlerResult,
    CloseAction,
    type Message,
} from "vscode-languageclient";
import * as Utils from "../models/utils";
import { Perf } from "../perf/perfTelemetry";
import { diagnosticErrorClass } from "../diagnostics/diagnosticsCore";
import { getLogger } from "../models/logger";
import * as Constants from "../constants/constants";
import ServerProvider from "./server";
import ServiceDownloadProvider from "./serviceDownloadProvider";
import DecompressProvider from "./decompressProvider";
import DownloadHelper from "./downloadHelper";
import ExtConfig from "../configurations/extConfig";
import DotnetRuntimeProvider from "./dotnetRuntimeProvider";
import { PlatformInformation, Runtime } from "../models/platform";
import { Common, Formatter, ServiceClient } from "../constants/locConstants";
import { ServerStatusView } from "./serverStatus";
import StatusView from "../views/statusView";
import * as LanguageServiceContracts from "../models/contracts/languageService";
import { getErrorMessage } from "../utils/utils";
import {
    getAppDataPath,
    getEnableConnectionPoolingConfig,
    getUseMsalEntraMfaAuthConfig,
} from "../azure/utils";
import { serviceName } from "../azure/constants";
import { sendActionEvent, sendErrorEvent } from "extension-toolkit/vscode";
import { TelemetryActions, TelemetryViews } from "../sharedInterfaces/telemetry";
import { PrivatePreviewFeature, previewService } from "../previews/previewService";
import { getRuntimeConfigPath, ServiceExecutable } from "./serviceExecutablePaths";
import { config } from "../configurations/config";

const STS_OVERRIDE_ENV_VAR = "MSSQL_SQLTOOLSSERVICE";
const SERVICE_LAUNCH_TELEMETRY_VIEW = TelemetryViews.ServiceClient;
const logger = getLogger("SqlToolsServiceClient");

type ServiceLaunchType =
    | "override"
    | "platformInstalled"
    | "portableInstalled"
    | "portableDownloaded"
    | "platformDownloaded";

/** First SQL Tools Service build that accepts `--enable-sts2`. */
export const MINIMUM_STS2_SERVICE_VERSION = "6.0.20260825.2";

/** Numeric dotted-version comparison for the generated STS release versions. */
export function supportsSqlDataPlaneLaunch(serviceVersion: string): boolean {
    const current = serviceVersion.split(".").map(Number);
    const required = MINIMUM_STS2_SERVICE_VERSION.split(".").map(Number);
    if (current.some((part) => !Number.isSafeInteger(part) || part < 0)) {
        return false;
    }
    for (let i = 0; i < Math.max(current.length, required.length); i++) {
        const delta = (current[i] ?? 0) - (required[i] ?? 0);
        if (delta !== 0) {
            return delta > 0;
        }
    }
    return true;
}

/** Add the STS v2 lane flag only when the bundled service understands it. */
export function configureSqlDataPlaneLaunchArgs(
    args: string[],
    enabled: boolean,
    serviceVersion = config.service.version,
): void {
    if (enabled && supportsSqlDataPlaneLaunch(serviceVersion)) {
        args.push("--enable-sts2");
    }
}

/**
 * Handle Language Service client errors
 * @class LanguageClientErrorHandler
 */
export class LanguageClientErrorHandler {
    /**
     * Creates an instance of LanguageClientErrorHandler.
     * @memberOf LanguageClientErrorHandler
     */
    constructor(private _name: string) {}

    /**
     * Show an error message prompt with a link to known issues wiki page
     * @memberOf LanguageClientErrorHandler
     */
    showOnErrorPrompt(message: string): void {
        vscode.window
            .showErrorMessage(
                ServiceClient.serviceCrashed(this._name, message),
                ServiceClient.viewKnownIssues,
            )
            .then((action) => {
                if (action === ServiceClient.viewKnownIssues) {
                    void vscode.env.openExternal(
                        vscode.Uri.parse(Constants.sqlToolsServiceCrashLink),
                    );
                }
            });
    }

    /**
     * Callback for language service client error
     *
     * @param error
     * @param message
     * @param count
     * @returns
     *
     * @memberOf LanguageClientErrorHandler
     */
    error(
        error: Error,
        _message: Message | undefined,
        _count: number | undefined,
    ): ErrorHandlerResult {
        this.showOnErrorPrompt(getErrorMessage(error));

        // we don't retry running the service since crashes leave the extension
        // in a bad, unrecovered state
        return { action: ErrorAction.Shutdown, handled: true };
    }

    /**
     * Callback for language service client closed
     *
     * @returns
     *
     * @memberOf LanguageClientErrorHandler
     */
    closed(): CloseHandlerResult {
        this.showOnErrorPrompt("The service process was unexpectedly closed.");

        // we don't retry running the service since crashes leave the extension
        // in a bad, unrecovered state
        return { action: CloseAction.DoNotRestart, handled: true };
    }
}

// The Service Client class handles communication with the VS Code LanguageClient
export default class SqlToolsServiceClient {
    private _sqlToolsServicePath: string | undefined = undefined;
    /**
     * Path to the root of the SQL Tools Service folder
     */
    public get sqlToolsServicePath(): string | undefined {
        return this._sqlToolsServicePath;
    }

    private _logPath: string;

    // singleton instance
    private static _instance: SqlToolsServiceClient = undefined;

    // VS Code Language Client
    private _client: LanguageClient = undefined;
    private _resourceClient: LanguageClient = undefined;
    private _formattingFailurePromptOpen = false;
    private _initializePromise: Promise<void> | undefined = undefined;
    private _isReady = false;
    /**
     * Every live onNotification/onRequest registration. Kept for the client's whole lifetime so
     * that when a failed launch is replaced by a fallback launch, each handler is moved to the
     * new client, including handlers registered while the failed client was starting.
     */
    private readonly _handlerRegistrations = new Set<HandlerRegistration>();

    /**
     * Resolves once SQL Tools Service and the resource provider have finished starting.
     */
    public get ready(): Promise<void> {
        return this._initializePromise ?? Promise.resolve();
    }

    // getter method for the Language Client
    private get client(): LanguageClient {
        return this._client;
    }

    private set client(client: LanguageClient) {
        this._client = client;
        for (const registration of this._handlerRegistrations) {
            registration.attached?.dispose();
            registration.attached = client ? registration.attach(client) : undefined;
        }
    }

    // getter method for language client diagnostic collection
    public get diagnosticCollection(): vscode.DiagnosticCollection | undefined {
        return this._client?.diagnostics;
    }

    constructor(
        private _server: ServerProvider,
        private _statusView: StatusView,
        private _dotnetRuntimeProvider: DotnetRuntimeProvider,
    ) {}

    // gets or creates the singleton SQL Tools service client instance
    public static get instance(): SqlToolsServiceClient {
        if (SqlToolsServiceClient._instance === undefined) {
            let config = new ExtConfig();

            let serviceLogger = getLogger("SQL Tools Service");

            let serverStatusView = new ServerStatusView();
            let downloadHelper = new DownloadHelper();
            let decompressProvider = new DecompressProvider();
            let downloadProvider = new ServiceDownloadProvider(
                config,
                serviceLogger,
                serverStatusView,
                downloadHelper,
                decompressProvider,
            );
            let serviceProvider = new ServerProvider(downloadProvider, serverStatusView);
            let statusView = new StatusView();
            let dotnetRuntimeProvider = new DotnetRuntimeProvider(serviceLogger);
            SqlToolsServiceClient._instance = new SqlToolsServiceClient(
                serviceProvider,
                statusView,
                dotnetRuntimeProvider,
            );
        }
        return SqlToolsServiceClient._instance;
    }

    // initialize the SQL Tools Service Client instance by launching
    // out-of-proc server through the LanguageClient
    public initialize(context: vscode.ExtensionContext): Promise<void> {
        logger.debug("Initializing SQL Tools Service Client for mssql extension");
        this._logPath = context.logUri.fsPath;
        this._isReady = false;
        const promise = PlatformInformation.getCurrent().then((platformInfo) =>
            this.initializeForPlatform(platformInfo, context),
        );
        this._initializePromise = promise;
        return promise;
    }

    public async initializeForPlatform(
        platformInfo: PlatformInformation,
        context: vscode.ExtensionContext,
    ): Promise<void> {
        if (!platformInfo.isValidRuntime) {
            const unsupportedPlatformMessage = `Unsupported platform: ${platformInfo.platform} and architecture: ${platformInfo.architecture}`;
            logger.error(unsupportedPlatformMessage);
            throw new Error(unsupportedPlatformMessage);
        }

        logger.debug(`Detected runtime: ${platformInfo.platform} ${platformInfo.architecture}`);

        const launchServer = async (serverInstallFolder: string, runtime: Runtime) => {
            this._sqlToolsServicePath = serverInstallFolder;
            await this.initializeLanguageClient(serverInstallFolder, runtime, context);
            this._isReady = true;
        };

        /**
         * Attempt to launch the service from a path specified by an environment variable.
         * This is used for debugging and allows for launching a locally built version of the service without
         * having to replace the service in the extension installation folder.
         */
        const stsFolderOverride = process.env[STS_OVERRIDE_ENV_VAR];
        if (stsFolderOverride) {
            try {
                await launchServer(stsFolderOverride, Runtime.Portable);
                this.sendServiceLaunchTelemetry("override", Runtime.Portable, platformInfo);
                vscode.window.showInformationMessage(
                    `Launched SQL Tools Service from overridden path: ${stsFolderOverride}`,
                );
                return;
            } catch (err) {
                const errorMessage = `Failed to launch SQL Tools Service with overridden path: ${stsFolderOverride} ${getErrorMessage(err)}`;
                logger.error(errorMessage);
                vscode.window.showErrorMessage(errorMessage);
                /**
                 * We shouldn't fall back to other launch attempts if the override env variable is set,
                 * since the user explicitly requested to launch from that location.
                 * Show an error message and don't attempt other launch options in this case.
                 */
                throw err;
            }
        }

        /**
         * Attempt to launch offline OS-specific version of service first.
         */
        try {
            const osSpecificServerPath = await this._server.tryGetServerInstallFolder(
                platformInfo.runtimeId,
            );
            if (osSpecificServerPath) {
                logger.debug(
                    `Found OS-specific SQL Tools Service install folder: ${osSpecificServerPath}`,
                );
                await launchServer(osSpecificServerPath, platformInfo.runtimeId);
                this.sendServiceLaunchTelemetry(
                    "platformInstalled",
                    platformInfo.runtimeId,
                    platformInfo,
                );
                return;
            }
        } catch (err) {
            logger.error(
                `Failed to launch SQL Tools Service with OS-specific runtime: ${getErrorMessage(err)}`,
            );
        }

        /**
         * Attempt to launch portable version of service next, if not present then download and launch it.
         */
        try {
            let portableServerPath = await this._server.tryGetServerInstallFolder(Runtime.Portable);
            const launchType: ServiceLaunchType = portableServerPath
                ? "portableInstalled"
                : "portableDownloaded";
            if (!portableServerPath) {
                this.showOutputChannelPreservingFocus();
                logger.debug(`Could not find portable SQL Tools Service executable.`);
                portableServerPath = await this._server.downloadAndGetServerInstallFolder(
                    Runtime.Portable,
                );
            }
            logger.debug(`Found portable SQL Tools Service install folder: ${portableServerPath}`);
            await launchServer(portableServerPath, Runtime.Portable);
            this.sendServiceLaunchTelemetry(launchType, Runtime.Portable, platformInfo);
            return;
        } catch (err) {
            logger.error(
                `Failed to launch SQL Tools Service with portable runtime: ${getErrorMessage(err)}`,
            );
        }

        /**
         * Finally, attempt to download and launch the service for detected runtime. This is a temporary
         * fallback and should be removed once we have confidence in the reliability of our portable service.
         */
        try {
            this.showOutputChannelPreservingFocus();
            const downloadedServerPath = await this._server.downloadAndGetServerInstallFolder(
                platformInfo.runtimeId,
            );
            await launchServer(downloadedServerPath, platformInfo.runtimeId);
            this.sendServiceLaunchTelemetry(
                "platformDownloaded",
                platformInfo.runtimeId,
                platformInfo,
            );
            return;
        } catch (err) {
            logger.error(
                `Failed to download and launch SQL Tools Service: ${getErrorMessage(err)}`,
            );
            sendErrorEvent(SERVICE_LAUNCH_TELEMETRY_VIEW, TelemetryActions.ServiceStartFailed, {
                error: err instanceof Error ? err : new Error(getErrorMessage(err)),
                includeErrorMessage: false,
                additionalProps: {
                    launchType: "allLaunchStrategiesFailed",
                    detectedRuntime: platformInfo.runtimeId,
                    platform: platformInfo.platform,
                    architecture: platformInfo.architecture,
                },
            });
            this.showOutputChannelPreservingFocus();
            const displayError = ServiceClient.unableToStartService(getErrorMessage(err));
            // Not awaited: requests sent during startup wait for initialization, so it must fail
            // now rather than when the user gets around to answering the notification.
            void this.promptForOfflineVsix(displayError);
            throw new Error(displayError);
        }
    }

    private async promptForOfflineVsix(displayError: string): Promise<void> {
        try {
            const action = await vscode.window.showErrorMessage(
                displayError,
                ServiceClient.downloadOfflineVsix,
                ServiceClient.copyLinkToClipboard,
            );
            if (action === ServiceClient.downloadOfflineVsix) {
                void vscode.env.openExternal(vscode.Uri.parse(Constants.offlineVsixUrl));
            } else if (action === ServiceClient.copyLinkToClipboard) {
                await vscode.env.clipboard.writeText(Constants.offlineVsixUrl);
                void vscode.window.showInformationMessage(ServiceClient.linkCopiedToClipboard);
            }
        } catch (error) {
            logger.error(`Failed to show the offline VSIX prompt: ${getErrorMessage(error)}`);
        }
    }

    private showOutputChannelPreservingFocus(): void {
        logger.show(true);
    }

    private async initializeLanguageClient(
        serverFolder: string,
        runtime: Runtime,
        context: vscode.ExtensionContext,
    ): Promise<void> {
        if (serverFolder === undefined) {
            logger.error("Service folder path is undefined.");
            throw new Error("Service path is undefined.");
        }

        logger.debug(
            `Attempting to launch SQL Tools Service from install folder: ${serverFolder} for runtime: ${runtime}`,
        );

        const [sqlToolsServicePath, resourceProviderServicePath] = await Promise.all([
            this._server.tryGetExecutablePathInFolder(
                serverFolder,
                runtime,
                ServiceExecutable.MicrosoftSqlToolsServiceLayer,
            ),
            this._server.tryGetExecutablePathInFolder(
                serverFolder,
                runtime,
                ServiceExecutable.SqlToolsResourceProviderService,
            ),
        ]);
        if (!sqlToolsServicePath) {
            logger.debug("Sql Tools Service executable was not found in expected location.");
            throw new Error("Sql Tools Service executable was not found in expected location.");
        }
        if (!resourceProviderServicePath) {
            logger.debug(
                "Resource Provider Service executable was not found in expected location.",
            );
            throw new Error(
                "Resource Provider Service executable was not found in expected location.",
            );
        }

        [this.client, this._resourceClient] = await Promise.all([
            this.createLanguageClient(sqlToolsServicePath),
            this.createResourceClient(resourceProviderServicePath),
        ]);

        if (context !== undefined) {
            // Wait for both starts to settle so a late success cannot leak into a fallback launch.
            const starts = await Promise.allSettled([
                this.startLanguageClient(),
                this._resourceClient.start(),
            ]);
            const failure = starts.find((start) => start.status === "rejected");
            if (failure) {
                for (const client of [this.client, this._resourceClient]) {
                    if (client.isRunning()) {
                        await client.stop().catch((error) => {
                            logger.error(
                                `Failed to stop ${client.name}: ${getErrorMessage(error)}`,
                            );
                        });
                    }
                }
                throw failure.reason;
            }

            context.subscriptions.push(this.client, this._resourceClient);
        }
    }

    private async startLanguageClient(): Promise<void> {
        Perf.marker("mssql.sts.spawn.begin", "begin");
        try {
            await this.client.start();
        } catch (error) {
            Perf.marker("mssql.sts.spawn.end", "end", {
                error: true,
                errorClass: diagnosticErrorClass(error),
            });
            throw error;
        }
        const stsPid = this.client.serverProcess?.pid;
        Perf.setStsPid(stsPid);
        Perf.marker("mssql.sts.spawn.end", "end", { pid: stsPid ?? null });
        Perf.marker("mssql.sts.ready", "instant", { pid: stsPid ?? null });
    }

    private async createLanguageClient(executablePath: string): Promise<LanguageClient> {
        let serverOptions: ServerOptions =
            await this.generateSqlToolsServiceServerOptions(executablePath);
        // Options to control the language client
        let clientOptions: LanguageClientOptions = {
            documentSelector: ["sql"],
            diagnosticCollectionName: "mssql",
            synchronize: {
                configurationSection: [
                    Constants.extensionConfigSectionName,
                    Constants.telemetryConfigSectionName,
                ],
            },
            errorHandler: new LanguageClientErrorHandler(Constants.sqlToolsServiceName),
            middleware: {
                provideCompletionItem: async (document, position, context, token, next) => {
                    const result = await next(document, position, context, token);
                    const count = Array.isArray(result)
                        ? result.length
                        : (result?.items?.length ?? 0);
                    const scheme = document.uri.scheme;
                    // Gate logging: only log when STS returned no completions, or
                    // when the request came from a notebook cell. This keeps log
                    // volume manageable while preserving the diagnostic signal
                    // for the notebook IntelliSense issue.
                    if (count === 0 || scheme === "vscode-notebook-cell") {
                        logger.debug(
                            `Completion count=${count} scheme=${scheme} triggerKind=${context.triggerKind} uri=${document.uri.toString()}`,
                        );
                    }
                    return result;
                },
            },
        };

        // cache the client instance for later use
        let client = new LanguageClient(
            Constants.sqlToolsServiceName,
            serverOptions,
            clientOptions,
        );
        client.onNotification(
            LanguageServiceContracts.StatusChangedNotification.type,
            this.handleLanguageServiceStatusNotification(),
        );
        client.onNotification(
            LanguageServiceContracts.SqlToolsServiceTelemetryNotification.type,
            this.handleSqlToolsServiceTelemetryNotification(),
        );
        client.onNotification(
            LanguageServiceContracts.FormattingFailedNotification.type,
            this.handleFormattingFailedNotification(),
        );

        return client;
    }

    private async createResourceClient(executablePath: string): Promise<LanguageClient> {
        // add resource provider path here
        let serverOptions = await this.generateResourceServiceServerOptions(executablePath);
        const clientOptions: LanguageClientOptions = {
            errorHandler: new LanguageClientErrorHandler(Constants.resourceServiceName),
        };
        let client = new LanguageClient(
            Constants.resourceServiceName,
            serverOptions,
            clientOptions,
        );
        return client;
    }

    /**
     * Public for testing purposes only.
     */
    public handleLanguageServiceStatusNotification(): NotificationHandler<LanguageServiceContracts.StatusChangeParams> {
        return (event: LanguageServiceContracts.StatusChangeParams): void => {
            const scheme = (() => {
                try {
                    return vscode.Uri.parse(event.ownerUri).scheme;
                } catch {
                    return "unknown";
                }
            })();
            if (scheme === "vscode-notebook-cell" || scheme === "unknown") {
                logger.debug(
                    `LanguageServiceStatus scheme=${scheme} status=${event.status} ownerUri=${event.ownerUri}`,
                );
            }
            this._statusView.languageServiceStatusChanged(event.ownerUri, event.status);
        };
    }

    /**
     * Public for testing purposes only.
     */
    public handleSqlToolsServiceTelemetryNotification(): NotificationHandler<LanguageServiceContracts.SqlToolsServiceTelemetryParams> {
        return (event: LanguageServiceContracts.SqlToolsServiceTelemetryParams): void => {
            sendActionEvent(TelemetryViews.QueryEditor, event.params.eventName, {
                additionalProps: event.params.properties ?? {},
                additionalMeasurements: event.params.measures ?? {},
            });
        };
    }

    /**
     * Public for testing purposes only.
     */
    public handleFormattingFailedNotification(): NotificationHandler<LanguageServiceContracts.FormattingFailedParams> {
        return (event: LanguageServiceContracts.FormattingFailedParams): void => {
            void this.showFormattingFailedNotification(event).catch((error) => {
                logger.error(
                    "Failed to handle formatting failure notification.",
                    getErrorMessage(error),
                );
            });
        };
    }

    /**
     * Public for testing purposes only.
     */
    public async showFormattingFailedNotification(
        event: LanguageServiceContracts.FormattingFailedParams,
    ): Promise<void> {
        const configuration = vscode.workspace.getConfiguration(
            Constants.extensionConfigSectionName,
        );
        if (
            event.reason !== "ParseError" ||
            this._formattingFailurePromptOpen ||
            !configuration.get<boolean>("format.showParseErrorNotification", true)
        ) {
            return;
        }

        this._formattingFailurePromptOpen = true;
        try {
            const action = await vscode.window.showWarningMessage(
                Formatter.parseError,
                Formatter.sendFeedback,
                Common.dontShowAgain,
            );

            if (action === Formatter.sendFeedback) {
                sendActionEvent(
                    TelemetryViews.QueryEditor,
                    TelemetryActions.FormatterParseErrorSendFeedback,
                );
                await vscode.env.openExternal(vscode.Uri.parse(Constants.feedbackUrl));
            } else if (action === Common.dontShowAgain) {
                sendActionEvent(
                    TelemetryViews.QueryEditor,
                    TelemetryActions.FormatterParseErrorDontShowAgain,
                );
                await configuration.update(
                    "format.showParseErrorNotification",
                    false,
                    vscode.ConfigurationTarget.Global,
                );
            }
        } finally {
            this._formattingFailurePromptOpen = false;
        }
    }

    private sendServiceLaunchTelemetry(
        launchType: ServiceLaunchType,
        serviceRuntime: Runtime,
        platformInfo: PlatformInformation,
    ): void {
        logger.debug(
            `Sending service launch telemetry: launchType=${launchType}, serviceRuntime=${serviceRuntime}, detectedRuntime=${platformInfo?.runtimeId}, platform=${platformInfo?.platform}, architecture=${platformInfo?.architecture}`,
        );
        sendActionEvent(SERVICE_LAUNCH_TELEMETRY_VIEW, TelemetryActions.ServiceStarted, {
            additionalProps: {
                launchType,
                serviceRuntime,
                detectedRuntime: platformInfo?.runtimeId,
                platform: platformInfo?.platform,
                architecture: platformInfo?.architecture,
            },
        });
    }

    /**
     * Common logic to determine executable launch args based on whether the service is a .dll or an executable file.
     * @param executablePath The path to the service executable
     * @returns The command and args to launch the service with
     */
    private async launchCommandAndArgs(
        executablePath: string,
    ): Promise<{ command: string; args: string[] }> {
        if (executablePath.endsWith(".dll")) {
            try {
                return {
                    command: await this._dotnetRuntimeProvider.acquireDotnetRuntime(
                        getRuntimeConfigPath(executablePath),
                    ),
                    args: [executablePath],
                };
            } catch (err) {
                const runtimeError =
                    err instanceof Error ? err : new Error(ServiceClient.runtimeNotFoundError);
                sendErrorEvent(
                    SERVICE_LAUNCH_TELEMETRY_VIEW,
                    TelemetryActions.AcquireDotnetRuntimeFailed,
                    { error: runtimeError, includeErrorMessage: true },
                );
                logger.error(
                    `Failed to acquire .NET runtime for launching service: ${getErrorMessage(runtimeError)}`,
                );
                throw runtimeError;
            }
        } else {
            return {
                command: executablePath,
                args: [],
            };
        }
    }

    /**
     * Generate launch commands and args for sts
     * @param servicePath The path to the service executable
     * @returns The server options to launch the service with
     */
    private async generateSqlToolsServiceServerOptions(
        servicePath: string,
    ): Promise<ServerOptions> {
        let { command, args } = await this.launchCommandAndArgs(servicePath);
        // Get the extenion's configuration

        // Populate common args
        args = args.concat(
            Utils.getCommonLaunchArgsAndCleanupOldLogFiles(
                servicePath,
                this._logPath,
                "sqltools.log",
                logger,
            ),
        );

        // Send application name and path to determine MSAL cache location
        args.push("--application-name", serviceName);
        args.push("--data-path", getAppDataPath());

        /**
         * Adds a dummy argument to sts to indicate that the server is launched
         * from the VS Code debug panel. This helps distinguish the sts process
         * in the process list (for .NET Core attach), especially when multiple
         * instances of the extension are running. This is particularly useful on
         * macOS, where the process path is not visible in the process list.
         */
        if (process.env[STS_OVERRIDE_ENV_VAR]) {
            args.push("--vscode-debug-launch");
        }

        if (getUseMsalEntraMfaAuthConfig()) {
            args.push("--enable-sql-authentication-provider");
        } else {
            args.push("--request-mfa-token-from-client");
        }

        // Enable Connection pooling to improve connection performance
        const enableConnectionPooling = getEnableConnectionPoolingConfig();
        if (enableConnectionPooling) {
            args.push("--enable-connection-pooling");
        }

        let locale = vscode.env.language;
        args.push("--locale");
        args.push(locale);

        // Enable parallel message processing to improve performance
        args.push("--parallel-message-processing");
        // STS v2 shares the existing stdio transport and stays completely
        // disabled unless the experimental SQL Data Plane is enabled, or
        // performance monitoring, which reads through it, is on.
        configureSqlDataPlaneLaunchArgs(
            args,
            previewService.isPrivatePreviewEnabled(PrivatePreviewFeature.SqlDataPlane) ||
                previewService.performanceMonitoringEnabled,
        );
        args.push("--parallel-message-processing-limit");
        args.push(String(100));

        // run the service host using dotnet.exe from the path
        return {
            command,
            args,
            transport: TransportKind.stdio,
            options: { env: { ...process.env, ...getStsDiagEnvironment() } },
        };
    }

    /**
     * Generate launch commands and args for resource provider service
     * @param executablePath The path to the resource provider service executable
     * @returns The server options to launch the service with
     */
    private async generateResourceServiceServerOptions(
        executablePath: string,
    ): Promise<ServerOptions> {
        let { command, args } = await this.launchCommandAndArgs(executablePath);
        args = [
            ...args,
            ...Utils.getCommonLaunchArgsAndCleanupOldLogFiles(
                executablePath,
                this._logPath,
                "resourceprovider.log",
                logger,
            ),
        ];
        return {
            command,
            args,
            transport: TransportKind.stdio,
        };
    }

    /**
     * Runs `send` against a client once SQL Tools Service has started. After startup this calls
     * `send` directly, so requests take no extra async step; during startup it waits for the
     * launch, and rejects with the launch error if every launch attempt failed.
     */
    private sendWhenReady<T>(
        getClient: () => LanguageClient | undefined,
        notInitializedMessage: string,
        send: (client: LanguageClient) => Thenable<T>,
    ): Thenable<T> {
        const readyClient = this._isReady ? getClient() : undefined;
        if (readyClient !== undefined) {
            return send(readyClient);
        }
        return (async () => {
            if (!this._isReady && this._initializePromise) {
                await this._initializePromise;
            }
            const client = getClient();
            if (client === undefined) {
                throw new Error(notInitializedMessage);
            }
            return await send(client);
        })();
    }

    /**
     * Send a request to the service client
     * @param type The of the request to make
     * @param params The params to pass with the request
     * @returns A thenable object for when the request receives a response
     */
    public sendRequest<P, R, E>(type: RequestType<P, R, E>, params?: P): Thenable<R> {
        return this.sendWhenReady(
            () => this._client,
            "Cannot send request before the language client is initialized",
            (client) => client.sendRequest(type, params as RequestParam<P>),
        );
    }

    /**
     * Send a request to the service client
     * @param type The of the request to make
     * @param params The params to pass with the request
     * @returns A thenable object for when the request receives a response
     */
    public sendResourceRequest<P, R, E>(type: RequestType<P, R, E>, params?: P): Thenable<R> {
        return this.sendWhenReady(
            () => this._resourceClient,
            "Cannot send resource request before the resource client is initialized",
            (client) => client.sendRequest(type, params as RequestParam<P>),
        );
    }

    /**
     * Send a notification to the service client
     * @param type The notification type to send
     * @param params The params to pass with the notification
     */
    public sendNotification<P>(type: NotificationType<P>, params?: P): Thenable<void> {
        return this.sendWhenReady(
            () => this._client,
            "Cannot send notification before the language client is initialized",
            (client) => client.sendNotification(type, params as RequestParam<P>),
        );
    }

    /**
     * Register a handler for a notification type
     * @param type The notification type to register the handler for
     * @param handler The handler to register
     */
    public onNotification<P>(
        type: NotificationType<P>,
        handler: NotificationHandler<P>,
    ): vscode.Disposable {
        return this.registerHandler((client) => client.onNotification(type, handler));
    }

    /**
     * Register a handler for a request type
     * @param type The request type to register the handler for
     * @param handler The handler to register
     * @returns void
     */
    public onRequest<P, R, E>(
        type: RequestType<P, R, E>,
        handler: (params: P) => Thenable<R> | R,
    ): vscode.Disposable {
        return this.registerHandler((client) =>
            client.onRequest(type, handler as RequestHandler<P, R, E>),
        );
    }

    /**
     * Attaches a handler to the current client, if there is one, and keeps it attached to every
     * client created afterwards until the returned disposable is disposed.
     */
    private registerHandler(
        attach: (client: LanguageClient) => vscode.Disposable,
    ): vscode.Disposable {
        const registration: HandlerRegistration = {
            attach,
            attached: this._client !== undefined ? attach(this._client) : undefined,
        };
        this._handlerRegistrations.add(registration);
        return {
            dispose: () => {
                this._handlerRegistrations.delete(registration);
                registration.attached?.dispose();
                registration.attached = undefined;
            },
        };
    }
}

interface HandlerRegistration {
    attach: (client: LanguageClient) => vscode.Disposable;
    /** The handler's registration on the current client, if a client exists. */
    attached?: vscode.Disposable;
}
