/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as sinon from "sinon";
import * as telemetry from "extension-toolkit/vscode/telemetry";
import * as vscode from "vscode";
import path = require("path");
import SqlToolsServerClient from "../../src/languageservice/serviceclient";
import * as jsonRpc from "vscode-jsonrpc/node";
import { ProfilerService } from "../../src/services/profilerService";
import { UserSurvey } from "../../src/nps/userSurvey";
import { IPrompter } from "../../src/prompts/question";
import CodeAdapter from "../../src/prompts/adapter";
import { buildCapabilitiesResult } from "./mocks";
import { GetCapabilitiesRequest } from "../../src/models/contracts/connection";
import { ILogger } from "../../src/sharedInterfaces/logger";
import { logger as baseLogger } from "../../src/models/logger";
import { PreviewFeature, previewService } from "../../src/previews/previewService";
import { IInstantiationService, InstantiationService } from "extension-toolkit/base";
import * as AzureUtils from "../../src/azure/utils";

// Stubs the telemetry code
export function stubTelemetry(sandbox?: sinon.SinonSandbox): {
    sendActionEvent: sinon.SinonStub;
    sendErrorEvent: sinon.SinonStub;
} {
    const stubber = sandbox || sinon;
    return {
        sendActionEvent: stubber.stub(telemetry, "sendActionEvent").callsFake(() => {}),
        sendErrorEvent: stubber.stub(telemetry, "sendErrorEvent").callsFake(() => {}),
    };
}

/**
 * Creates the small TextDocument surface needed by text-processing unit tests.
 */
export function createTestDocument(text: string, uri: string): vscode.TextDocument {
    const lines = text.split(/\r?\n/);
    const lineOffsets: number[] = [0];
    const lineBreakPattern = /\r?\n/g;
    let lineBreak: RegExpExecArray | null;
    while ((lineBreak = lineBreakPattern.exec(text)) !== null) {
        lineOffsets.push(lineBreak.index + lineBreak[0].length);
    }

    function offsetAt(position: vscode.Position): number {
        return (lineOffsets[position.line] ?? text.length) + position.character;
    }

    return {
        uri: vscode.Uri.parse(uri),
        languageId: "sql",
        version: 1,
        eol: text.includes("\r\n") ? vscode.EndOfLine.CRLF : vscode.EndOfLine.LF,
        lineCount: lines.length,
        offsetAt,
        lineAt: (line: number) => ({
            text: lines[line] ?? "",
            range: new vscode.Range(
                new vscode.Position(line, 0),
                new vscode.Position(line, (lines[line] ?? "").length),
            ),
        }),
        getText: (range?: vscode.Range) => {
            if (!range) {
                return text;
            }
            return text.slice(offsetAt(range.start), offsetAt(range.end));
        },
    } as unknown as vscode.TextDocument;
}

/**
 * Stubs the `vscode.workspace.fs` methods used by file-relocation tests and
 * installs them via `sandbox.stub(vscode.workspace, "fs").value(...)`.
 */
export function stubWorkspaceFileSystem(sandbox: sinon.SinonSandbox): {
    stat: sinon.SinonStub;
    writeFile: sinon.SinonStub;
    delete: sinon.SinonStub;
    createDirectory: sinon.SinonStub;
    rename: sinon.SinonStub;
} {
    const stubs = {
        stat: sandbox.stub().rejects(vscode.FileSystemError.FileNotFound()),
        writeFile: sandbox.stub().resolves(),
        delete: sandbox.stub().resolves(),
        createDirectory: sandbox.stub().resolves(),
        rename: sandbox.stub().resolves(),
    };
    sandbox.stub(vscode.workspace, "fs").value(stubs);
    return stubs;
}

/**
 * Stubs the `vscode.window` message-box functions (`showErrorMessage`,
 * `showInformationMessage`, `showWarningMessage`) and returns the created stubs
 * so tests can configure return values and assert on calls.
 */
export function stubMessageBoxes(sandbox: sinon.SinonSandbox): {
    showErrorMessage: sinon.SinonStub;
    showInformationMessage: sinon.SinonStub;
    showWarningMessage: sinon.SinonStub;
} {
    return {
        showErrorMessage: sandbox.stub(vscode.window, "showErrorMessage"),
        showInformationMessage: sandbox.stub(vscode.window, "showInformationMessage"),
        showWarningMessage: sandbox.stub(vscode.window, "showWarningMessage"),
    };
}

/**
 * Stubs common `vscode.window` functions and returns the created stubs so tests
 * can configure return values and assert on calls.
 */
export function stubVscodeWindow(sandbox: sinon.SinonSandbox): {
    showErrorMessage: sinon.SinonStub;
    showInformationMessage: sinon.SinonStub;
    showWarningMessage: sinon.SinonStub;
    showSaveDialog: sinon.SinonStub;
    showInputBox: sinon.SinonStub;
    showQuickPick: sinon.SinonStub;
    showTextDocument: sinon.SinonStub;
    createQuickPick: sinon.SinonStub;
} {
    return {
        ...stubMessageBoxes(sandbox),
        showSaveDialog: sandbox.stub(vscode.window, "showSaveDialog"),
        showInputBox: sandbox.stub(vscode.window, "showInputBox"),
        showQuickPick: sandbox.stub(vscode.window, "showQuickPick"),
        showTextDocument: sandbox.stub(vscode.window, "showTextDocument"),
        createQuickPick: sandbox.stub(vscode.window, "createQuickPick"),
    };
}

/**
 * Stubs common `vscode.env` functions and returns the created stubs so tests
 * can configure return values and assert on calls.
 */
export function stubVscodeEnv(sandbox: sinon.SinonSandbox): {
    openExternal: sinon.SinonStub;
} {
    return {
        openExternal: sandbox.stub(vscode.env, "openExternal"),
    };
}

/**
 * Stubs common `vscode.workspace` event functions and returns the created stubs
 * so tests can configure handlers and assert on subscriptions.
 */
export function stubVscodeWorkspace(sandbox: sinon.SinonSandbox): {
    onDidCloseTextDocument: sinon.SinonStub;
    onDidOpenTextDocument: sinon.SinonStub;
    onDidSaveTextDocument: sinon.SinonStub;
    onDidChangeTextDocument: sinon.SinonStub;
    onDidChangeConfiguration: sinon.SinonStub;
    openTextDocument: sinon.SinonStub;
} {
    const disposable = new vscode.Disposable(() => undefined);

    return {
        openTextDocument: sandbox.stub(vscode.workspace, "openTextDocument"),
        onDidCloseTextDocument: sandbox
            .stub(vscode.workspace, "onDidCloseTextDocument")
            .returns(disposable),
        onDidOpenTextDocument: sandbox
            .stub(vscode.workspace, "onDidOpenTextDocument")
            .returns(disposable),
        onDidSaveTextDocument: sandbox
            .stub(vscode.workspace, "onDidSaveTextDocument")
            .returns(disposable),
        onDidChangeTextDocument: sandbox
            .stub(vscode.workspace, "onDidChangeTextDocument")
            .returns(disposable),
        onDidChangeConfiguration: sandbox
            .stub(vscode.workspace, "onDidChangeConfiguration")
            .returns(disposable),
    };
}

export function stubGetCapabilitiesRequest(
    sandbox?: sinon.SinonSandbox,
): sinon.SinonStubbedInstance<SqlToolsServerClient> {
    const stubber = sandbox || sinon;
    const serviceClientMock = stubber.createStubInstance(SqlToolsServerClient);
    serviceClientMock.sendRequest
        .withArgs(GetCapabilitiesRequest.type)
        .resolves(buildCapabilitiesResult());
    return serviceClientMock;
}

/**
 * Stubs a vscode.WebviewPanel
 * @param sandbox The sinon sandbox to use
 * @returns A stubbed vscode.WebviewPanel
 */
export function stubWebviewPanel(sandbox: sinon.SinonSandbox): vscode.WebviewPanel {
    const webviewStub = {
        postMessage: sandbox.stub().resolves(true),
        onDidReceiveMessage: sandbox.stub().callsFake(() => {
            return { dispose: sandbox.stub() } as vscode.Disposable;
        }),
        asWebviewUri: sandbox.stub().returns(vscode.Uri.parse("file:///webview")),
        html: "",
    } as unknown as vscode.Webview;

    return {
        webview: webviewStub,
        visible: true,
        reveal: sandbox.stub(),
        dispose: sandbox.stub(),
        onDidDispose: sandbox.stub().callsFake(() => {
            return { dispose: sandbox.stub() } as vscode.Disposable;
        }),
        onDidChangeViewState: sandbox.stub().callsFake(() => {
            return { dispose: sandbox.stub() } as vscode.Disposable;
        }),
    } as unknown as vscode.WebviewPanel;
}

/**
 * Stubs a webview connection RPC
 * @param sandbox The sinon sandbox to use
 * @returns An object containing request and notification handlers and the connection stub
 */
export function stubWebviewConnectionRpc(sandbox: sinon.SinonSandbox): {
    requestHandlers: Map<string, (password: string) => Promise<unknown>>;
    notificationHandlers: Map<string, () => void>;
    connection: jsonRpc.MessageConnection;
} {
    const requestHandlers = new Map();
    const notificationHandlers = new Map();
    const connection = {
        onRequest: sandbox.stub().callsFake((type, handler) => {
            requestHandlers.set(type.method, handler as (password: string) => Promise<unknown>);
        }),
        onNotification: sandbox.stub().callsFake((type, handler) => {
            notificationHandlers.set(type.method, handler as () => void);
        }),
        sendNotification: sandbox.stub(),
        sendRequest: sandbox.stub(),
        listen: sandbox.stub(),
        dispose: sandbox.stub(),
    } as unknown as jsonRpc.MessageConnection;
    return { requestHandlers, notificationHandlers, connection };
}

export function stubUserSurvey(
    sandbox?: sinon.SinonSandbox,
): sinon.SinonStubbedInstance<UserSurvey> {
    const stubber = sandbox || sinon;

    const userSurvey = stubber.createStubInstance(UserSurvey);
    userSurvey.promptUserForNPSFeedback.resolves();

    stubber.stub(UserSurvey, "getInstance").returns(userSurvey);

    return userSurvey;
}

export function stubExtensionContext(
    sandbox?: sinon.SinonSandbox,
    packageJson?: unknown,
): vscode.ExtensionContext {
    const stubber = sandbox || sinon;

    let globalState = {
        get: stubber.stub(),
        update: stubber.stub(),
    };

    const context = {
        globalState: globalState,
        extension: {
            packageJSON: packageJson || {},
        },
        extensionUri: vscode.Uri.parse("file://testExtensionPath"),
        extensionPath: "testExtensionPath",
        globalStorageUri: vscode.Uri.file("globalStorage"),
        subscriptions: [],
        logUri: vscode.Uri.parse("file://testLogPath"),
    } as unknown as vscode.ExtensionContext;

    return context;
}

/**
 * Creates a minimal in-memory `vscode.Memento` for tests that need real storage round-trips.
 */
export function createInMemoryMemento(): vscode.Memento {
    const values = new Map<string, unknown>();
    return {
        keys: () => Array.from(values.keys()),
        get: <T>(key: string, defaultValue?: T): T | undefined =>
            values.has(key) ? (values.get(key) as T) : defaultValue,
        update: async (key: string, value: unknown): Promise<void> => {
            if (value === undefined) {
                values.delete(key);
            } else {
                values.set(key, value);
            }
        },
    } as vscode.Memento;
}

export function createStubLogger(
    sandbox?: sinon.SinonSandbox,
): sinon.SinonStubbedInstance<ILogger> {
    const stubber = sandbox || sinon;
    const logger = {
        trace: stubber.stub(),
        debug: stubber.stub(),
        info: stubber.stub(),
        warn: stubber.stub(),
        error: stubber.stub(),
        piiSanitized: stubber.stub(),
        show: stubber.stub(),
        withPrefix: stubber.stub(),
        dispose: stubber.stub(),
    } as sinon.SinonStubbedInstance<ILogger>;
    logger.withPrefix.returns(logger);
    return logger;
}

export function stubLogger(sandbox?: sinon.SinonSandbox): sinon.SinonStubbedInstance<ILogger> {
    const stubber = sandbox || sinon;
    const logger = createStubLogger(sandbox);
    const withPrefix = baseLogger.withPrefix as unknown as sinon.SinonStub;
    if (typeof withPrefix.restore === "function") {
        withPrefix.returns(logger);
    } else {
        stubber.stub(baseLogger, "withPrefix").returns(logger);
    }
    return logger;
}

export function stubILogger(sandbox?: sinon.SinonSandbox): sinon.SinonStubbedInstance<ILogger> {
    return createStubLogger(sandbox);
}

export function stubLoggerGetter<T extends { logger: ILogger }>(
    sandbox: sinon.SinonSandbox,
    target: T,
    logger: sinon.SinonStubbedInstance<ILogger> = createStubLogger(sandbox),
): sinon.SinonStubbedInstance<ILogger> {
    sandbox.stub(target, "logger").get(() => logger);
    return logger;
}

export function stubPrompter(sandbox?: sinon.SinonSandbox): sinon.SinonStubbedInstance<IPrompter> {
    const stubber = sandbox || sinon;

    const prompter = stubber.createStubInstance(CodeAdapter); // CodeAdapter is an implementation of IPrompter

    return prompter;
}

// Stubs an IInstantiationService for tests that require the decorated dependency but don't
// exercise real DI resolution behavior. Use InstantiationServiceBuilder instead when a test
// needs createInstance to actually resolve registered services.
export function stubInstantiationService(
    sandbox?: sinon.SinonSandbox,
): sinon.SinonStubbedInstance<IInstantiationService> {
    const stubber = sandbox || sinon;

    return stubber.createStubInstance(InstantiationService);
}

export function initializeIconUtils(): void {
    const { IconUtils } = require("../../src/utils/iconUtils");
    IconUtils.initialize(vscode.Uri.file(path.join(__dirname, "..", "..")));
}

export function stubWithProgress(
    sandbox: sinon.SinonSandbox,
    onInvoke: (
        options: vscode.ProgressOptions,
        task: (
            progress: vscode.Progress<{
                message?: string;
                increment?: number;
            }>,
            token: vscode.CancellationToken,
        ) => Thenable<unknown>,
    ) => Thenable<unknown>,
): sinon.SinonStub {
    return sandbox.stub(vscode.window, "withProgress").callsFake(onInvoke);
}

/**
 * Creates a stubbed ProfilerService instance using sandbox.createStubInstance.
 * @param sandbox The sinon sandbox to use
 * @returns A stubbed ProfilerService with default return values configured
 */
export function stubProfilerService(
    sandbox: sinon.SinonSandbox,
): sinon.SinonStubbedInstance<ProfilerService> {
    const profilerService = sandbox.createStubInstance(ProfilerService);

    profilerService.startProfiling.resolves({
        uniqueSessionId: "test-unique-id",
        canPause: false,
    });
    profilerService.stopProfiling.resolves({});
    profilerService.pauseProfiling.resolves({ isPaused: false });
    profilerService.disconnectSession.resolves({});
    profilerService.getXEventSessions.resolves({ sessions: [] });
    profilerService.createXEventSession.resolves({});
    profilerService.onEventsAvailable.returns(new vscode.Disposable(() => {}));
    profilerService.onSessionStopped.returns(new vscode.Disposable(() => {}));
    profilerService.onSessionCreated.returns(new vscode.Disposable(() => {}));

    return profilerService;
}

export function stubPathAsPlatform(sandbox: sinon.SinonSandbox, platform: path.PlatformPath): void {
    if (
        (process.platform === "win32" && platform === path.win32) ||
        (process.platform !== "win32" && platform === path.posix)
    ) {
        // stubbing the path module to the same platform results in infinite recursion when calling the stubbed methods.
        return;
    }

    sandbox.stub(path, "dirname").callsFake(platform.dirname);
    sandbox.stub(path, "join").callsFake(platform.join);
    sandbox.stub(path, "basename").callsFake(platform.basename);
    sandbox.stub(path, "extname").callsFake(platform.extname);
    sandbox.stub(path, "isAbsolute").callsFake(platform.isAbsolute);
    sandbox.stub(path, "normalize").callsFake(platform.normalize);
}

export const TestFeature = "testFeature" as PreviewFeature;
export const TestFeatureTwo = "testFeatureTwo" as PreviewFeature;

export function stubPreviewService(
    sandbox: sinon.SinonSandbox,
    previews: Record<string, boolean>,
    experimentalFeaturesEnabled: boolean = false,
): void {
    sandbox
        .stub(previewService, "experimentalFeaturesEnabled")
        .get(() => experimentalFeaturesEnabled);

    sandbox.stub(previewService, "getNonDefaultOverrides").returns(previews);

    sandbox
        .stub(previewService, "isFeatureEnabled")
        .callsFake((feature: PreviewFeature) => previews[feature] ?? experimentalFeaturesEnabled);
}

export function stubUseMsalEntraMfaAuthConfig(sandbox: sinon.SinonSandbox, enabled: boolean): void {
    sandbox.stub(AzureUtils, "getUseMsalEntraMfaAuthConfig").returns(enabled);
}

/**
 * Observes a webview controller's internal "webview ready" promise so the rejection produced
 * when the controller is disposed before its webview becomes ready (see
 * WebviewBaseController.dispose) is handled instead of surfacing as an unhandled promise
 * rejection during unit tests. Safe to call on any controller; it is a no-op if the promise
 * is already settled or absent.
 */
export function observeWebviewReady(controller: unknown): void {
    const ready = (controller as { _webviewReady?: { promise?: Promise<void> } })?._webviewReady;
    void ready?.promise?.catch(() => {
        /* Swallow the disposed-before-ready rejection in tests. */
    });
}
