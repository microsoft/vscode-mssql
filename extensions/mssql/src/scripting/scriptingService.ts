/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import SqlToolsServiceClient from "../languageservice/serviceclient";
import ConnectionManager from "../controllers/connectionManager";
import { getConnectionTelemetryInfo } from "../utils/telemetryUtils";
import {
    ScriptingRequest,
    IScriptingParams,
    IScriptOptions,
    ScriptingProgressNotification,
    ScriptOperation,
    ScriptingCompleteNotification,
    ScriptingCancelRequest,
} from "../models/contracts/scripting/scriptingRequest";
import { TreeNodeInfo } from "../objectExplorer/nodes/treeNodeInfo";
import * as vscode from "vscode";
import { IConnectionInfo, IScriptingObject, IServerInfo } from "vscode-mssql";
import SqlDocumentService, { ConnectionStrategy } from "../controllers/sqlDocumentService";
import { ObjectExplorerUtils } from "../objectExplorer/objectExplorerUtils";
import { ActivityStatus, TelemetryActions, TelemetryViews } from "../sharedInterfaces/telemetry";
import { startActivity } from "extension-toolkit/vscode";
import * as LocalizedConstants from "../constants/locConstants";
import * as Constants from "../constants/constants";
import { getErrorMessage, getUriKey } from "../utils/utils";
import { Deferred } from "../protocol";
import { SqlOutputContentProvider } from "../models/sqlOutputContentProvider";
import { IConnectionProfile } from "../models/interfaces";
import StatusView from "../views/statusView";
import { ILogger } from "../sharedInterfaces/logger";
import { logger } from "../models/logger";
import { UserSurvey } from "../nps/userSurvey";
import type { OeV2Scripts } from "../objectExplorer/v2/commands/oeV2Scripts";
import type { OeV2Node } from "../objectExplorer/v2/tree/oeV2Node";
import { DataPlaneScript, DataPlaneScripter, engineOperations } from "./dataPlaneScripter";
import {
    hasOeV2Script,
    oeV2ScriptType,
    scriptCommands,
    scriptMenu,
    serverDatabase,
    serverTypes,
} from "./scriptMenu";
import { isScriptingV2Enabled } from "./scriptingPreview";
import { ScriptTarget, copyScript, saveScript } from "./scriptTarget";

/** The user stopped the script. */
const canceled = Symbol("canceled");
type Script = string | typeof canceled | undefined;

/** What SQL Tools Service answers to a request. */
interface ServiceAnswer {
    readonly script?: string;
    readonly hasError?: boolean;
    readonly errorMessage?: string;
    readonly errorDetails?: string;
    readonly isCanceled?: boolean;
}

/** An error that the user has seen already. */
export class ReportedError extends Error {}

/** SQL Tools Service takes these requests, but always answers with an empty script. */
const emptyInService: ReadonlySet<ScriptOperation> = new Set([
    ScriptOperation.Insert,
    ScriptOperation.Update,
]);

/** SQL Tools Service does not know these. */
const unknownInService: ReadonlySet<ScriptOperation> = new Set([
    ScriptOperation.DeleteRows,
    ScriptOperation.DropAndCreate,
    ScriptOperation.CreateOrAlter,
    ScriptOperation.Data,
    ScriptOperation.Merge,
    ScriptOperation.CrudProcedures,
    ScriptOperation.Refresh,
]);

export interface ScriptNodeOptions {
    /** An editor by default. */
    readonly target?: ScriptTarget;
    /** Runs the script in the editor, if the user allows that. */
    readonly run?: boolean;
}

/** The commands that ask which script to write. */
const targetCommands: readonly [string, ScriptTarget][] = [
    [Constants.cmdScriptToClipboard, "clipboard"],
    [Constants.cmdScriptToFile, "file"],
];

/** Undefined when the user does not choose a script. */
async function pickOperation(type: string, name: string): Promise<ScriptOperation | undefined> {
    const operations = scriptMenu[type];
    if (!operations) {
        void vscode.window.showInformationMessage(LocalizedConstants.Scripting.notSupported);
        return undefined;
    }
    const choices = operations.map((operation) => ({
        label: LocalizedConstants.Scripting.operationNames[ScriptOperation[operation]],
        operation,
    }));
    const placeHolder = LocalizedConstants.Scripting.pickOperation(name);
    return (await vscode.window.showQuickPick(choices, { placeHolder }))?.operation;
}

const isOeV2Node = (node: TreeNodeInfo | OeV2Node | undefined): node is OeV2Node =>
    node !== undefined && "readiness" in node;

const fullName = (object: { readonly schema?: string; readonly name: string }): string =>
    object.schema ? `${object.schema}.${object.name}` : object.name;

const isServerType = (type: string): boolean => Object.hasOwn(serverTypes, type);

export interface ScriptingServiceDependencies {
    readonly dataPlane?: DataPlaneScripter;
    /** Only when Object Explorer v2 is on. */
    readonly oeV2Scripts?: OeV2Scripts;
}

export class ScriptingService {
    private _client: SqlToolsServiceClient;
    private _onGoingScriptingOperations: Map<
        string, // Key is operationId returned from STS for each scripting request
        Deferred<ServiceAnswer>
    > = new Map();
    /** The last script on the shared connection of each node. */
    private readonly _connectionQueues = new Map<string, Promise<unknown>>();
    private _logger: ILogger;
    private readonly _dataPlane: DataPlaneScripter;
    private readonly _oeV2Scripts: OeV2Scripts | undefined;

    constructor(
        private _context: vscode.ExtensionContext,
        private _connectionManager: ConnectionManager,
        private _sqlDocumentService: SqlDocumentService,
        private _sqlOutputContentProvider: SqlOutputContentProvider,
        private _statusview: StatusView,
        private _objectExplorerTree: vscode.TreeView<TreeNodeInfo>,
        { dataPlane, oeV2Scripts }: ScriptingServiceDependencies = {},
    ) {
        this._client = this._connectionManager.client;
        this._logger = logger.withPrefix("ScriptingService");
        this._oeV2Scripts = oeV2Scripts;
        this._dataPlane =
            dataPlane ??
            new DataPlaneScripter({
                lookupPassword: (connection) =>
                    this._connectionManager.connectionStore.lookupPassword(connection),
                logger: this._logger,
            });

        this.initialize();
    }

    private initialize() {
        const pushDisposable = (disposable: vscode.Disposable): void => {
            if (this._context?.subscriptions) {
                this._context.subscriptions.push(disposable);
            }
        };

        for (const [command, operation, options] of scriptCommands) {
            pushDisposable(
                vscode.commands.registerCommand(command, (node?: TreeNodeInfo | OeV2Node) =>
                    this.runScriptingCommand(node, async () => operation, options),
                ),
            );
        }
        for (const [command, target] of targetCommands) {
            pushDisposable(
                vscode.commands.registerCommand(command, (node?: TreeNodeInfo | OeV2Node) =>
                    this.runScriptingCommand(node, pickOperation, { target }),
                ),
            );
        }
        // Handle scripting progress notifications
        pushDisposable(
            this._client.onNotification(ScriptingProgressNotification.type, (params) => {
                /**
                 * Sometimes a progress notification reports an error, but the final completion
                 * event still returns an empty or partial script without any error.
                 * To ensure correctness, we treat any progress error as fatal and stop the operation,
                 * since it's better to show an error than an invalid script.
                 */
                if (params.errorMessage) {
                    this.answer(params.operationId, {
                        hasError: true,
                        errorMessage: params.errorMessage,
                        errorDetails: params.errorDetails,
                    });
                }
            }),
        );

        // Handle scripting complete notifications
        pushDisposable(
            this._client.onNotification(ScriptingCompleteNotification.type, (params) => {
                this.answer(params.operationId, {
                    script: params.script,
                    hasError: params.hasError || !!params.errorMessage,
                    errorMessage: params.errorMessage,
                    errorDetails: params.errorDetails,
                    isCanceled: params.canceled,
                });
            }),
        );
    }

    private answer(operationId: string, answer: ServiceAnswer): void {
        this._onGoingScriptingOperations.get(operationId)?.resolve(answer);
        this._onGoingScriptingOperations.delete(operationId);
    }

    /**
     * Helper to get and validate a node for scripting operations
     */
    private getNodeForScripting(node: TreeNodeInfo | undefined): TreeNodeInfo | undefined {
        // Get the node from the tree selection if not passed as parameter
        if (!node) {
            const selection = this._objectExplorerTree.selection;
            if (!selection || selection.length === 0) {
                vscode.window.showInformationMessage(LocalizedConstants.msgSelectNodeToScript);
                return undefined;
            }
            if (selection.length > 1) {
                vscode.window.showInformationMessage(
                    LocalizedConstants.msgSelectSingleNodeToScript,
                );
                return undefined;
            }
            node = selection[0];
        }
        return node;
    }

    /**
     * Runs a script command on a node of either Object Explorer
     * @param node Optional node to script. If not provided, will use the selected node in the Object Explorer
     * @param operationOf The operation, or undefined when the user does not choose one
     */
    private async runScriptingCommand(
        node: TreeNodeInfo | OeV2Node | undefined,
        operationOf: (type: string, name: string) => Promise<ScriptOperation | undefined>,
        options?: ScriptNodeOptions,
    ): Promise<void> {
        if (isOeV2Node(node)) {
            if (hasOeV2Script(node.path)) {
                const operation = await operationOf(oeV2ScriptType(node)!, fullName(node.path));
                if (operation !== undefined) {
                    await this.scriptOeV2Node(node, operation, options);
                }
            }
            return;
        }
        const selected = this.getNodeForScripting(node);
        if (!selected) {
            return;
        }
        const { label } = selected;
        const name = typeof label === "string" ? label : (label?.label ?? "");
        const operation = await operationOf(selected.nodeType, name);
        if (operation !== undefined) {
            await this.scriptNode(selected, operation, options);
        }
    }

    /**
     * Helper to script a node based on the script operation
     */
    public async scriptNode(
        node: TreeNodeInfo,
        operation: ScriptOperation,
        { target = "editor", run = operation === ScriptOperation.Select }: ScriptNodeOptions = {},
    ): Promise<void> {
        const scriptTelemetryActivity = startActivity(
            TelemetryViews.ObjectExplorer,
            TelemetryActions.ScriptNode,
            {
                additionalProps: {
                    operation: this.stringifyScriptOperation(operation),
                    nodeType: node.nodeType,
                    subType: node.nodeSubType,
                    target,
                },
            },
        );

        let isScriptOpen = false;
        try {
            const nodeUri = ObjectExplorerUtils.getNodeUri(node);
            const isOnServer = isServerType(node.nodeType);
            const connectionCreds = {
                ...node.connectionProfile,
                database: isOnServer ? serverDatabase : ObjectExplorerUtils.getDatabaseName(node),
            };

            // Get scripting object first to validate it exists
            const metadata = this.getScriptingObjectFromNode(node);
            // A role of the server and a role of a database have the same type in their metadata.
            const scriptingObject =
                metadata && isOnServer ? { ...metadata, type: node.nodeType } : metadata;
            if (!scriptingObject) {
                throw new Error(
                    LocalizedConstants.msgScriptingObjectNotFound(
                        node.nodeType,
                        node.label as string,
                    ),
                );
            }

            const generatedScript = await this.writeScript(
                connectionCreds,
                scriptingObject,
                operation,
                () =>
                    this.oneAtATime(nodeUri, async () => {
                        await this.connectNode(node, nodeUri, connectionCreds);
                        scriptTelemetryActivity.update(
                            getConnectionTelemetryInfo(this._connectionManager, nodeUri),
                        );
                        return this.scriptTreeNode(node, nodeUri, operation);
                    }),
            );
            if (generatedScript === canceled) {
                scriptTelemetryActivity.end(ActivityStatus.Canceled);
                return;
            }
            if (!generatedScript) {
                throw this.showError(LocalizedConstants.msgScriptingFailed);
            }

            if (target !== "editor") {
                const isDone = await this.sendTo(target, generatedScript, scriptingObject).catch(
                    (error) => {
                        throw this.showError(
                            LocalizedConstants.msgScriptingOperationFailed(getErrorMessage(error)),
                        );
                    },
                );
                scriptTelemetryActivity.end(
                    isDone ? ActivityStatus.Succeeded : ActivityStatus.Canceled,
                );
                return;
            }

            const title = fullName(scriptingObject);
            const editor = await this._sqlDocumentService.newQuery({
                content: generatedScript,
                connectionStrategy: ConnectionStrategy.CopyConnectionFromInfo,
                connectionInfo: connectionCreds,
            });

            if (!editor) {
                throw new Error(LocalizedConstants.msgScriptingEditorFailed);
            }
            isScriptOpen = true;

            node.updateEntraTokenInfo(connectionCreds); // newQuery calls connect() internally, so may be updated Entra token

            if (run && (await this.shouldAutoExecuteScript())) {
                const uri = getUriKey(editor.document.uri);
                const queryPromise = new Deferred<boolean>();
                await this._sqlOutputContentProvider.runQuery(
                    this._statusview,
                    uri,
                    undefined,
                    title,
                    undefined,
                    queryPromise,
                );
                await queryPromise;
                await this._connectionManager.connectionStore.removeRecentlyUsed(
                    <IConnectionProfile>connectionCreds,
                );
            }

            scriptTelemetryActivity.end(ActivityStatus.Succeeded);
        } catch (error) {
            this._logger.error("Scripting failed: ", getErrorMessage(error));
            scriptTelemetryActivity.endFailed(error, false /* do not include error message */);
            // A query that fails afterwards shows its own error.
            if (!isScriptOpen && !(error instanceof ReportedError)) {
                this.showError(
                    LocalizedConstants.msgScriptingOperationFailed(getErrorMessage(error)),
                );
            }
        }

        UserSurvey.getInstance()?.promptUserForNPSFeedback("scriptAs");
    }

    /** False when the user does not choose a file. */
    private async sendTo(
        target: Exclude<ScriptTarget, "editor">,
        script: string,
        object: { readonly schema?: string; readonly name: string },
    ): Promise<boolean> {
        if (target === "file") {
            return saveScript(script, fullName(object));
        }
        await copyScript(script, fullName(object));
        return true;
    }

    /** Scripts a node of Object Explorer v2. Its scripts have no path through SQL Tools Service. */
    private async scriptOeV2Node(
        node: OeV2Node,
        operation: ScriptOperation,
        { target = "editor", run = false }: ScriptNodeOptions = {},
    ): Promise<void> {
        const scripts = this._oeV2Scripts;
        if (!scripts || !isScriptingV2Enabled()) {
            this.showError(LocalizedConstants.Scripting.needsPreview);
            return;
        }
        const activity = startActivity(TelemetryViews.ObjectExplorer, TelemetryActions.ScriptNode, {
            additionalProps: {
                operation: this.stringifyScriptOperation(operation),
                nodeType: oeV2ScriptType(node),
                objectExplorer: "v2",
                target,
            },
        });
        try {
            const script = await this.withScriptProgress((signal) =>
                scripts.script(node, engineOperations[operation], signal),
            );
            if (script === canceled) {
                activity.end(ActivityStatus.Canceled);
                return;
            }
            let isDone = true;
            if (target === "editor") {
                await scripts.open(node, script, run);
            } else {
                isDone = await this.sendTo(target, script, {
                    schema: node.schema,
                    name: node.objectName ?? node.label,
                });
            }
            activity.end(isDone ? ActivityStatus.Succeeded : ActivityStatus.Canceled);
        } catch (error) {
            this._logger.error("Scripting failed: ", getErrorMessage(error));
            activity.endFailed(error, false /* do not include error message */);
            this.showError(LocalizedConstants.msgScriptingOperationFailed(getErrorMessage(error)));
        }
    }

    /** Shows the progress. The user can cancel, and then an error of the work does not matter. */
    private async withScriptProgress<T>(
        work: (signal: AbortSignal) => Promise<T>,
    ): Promise<T | typeof canceled> {
        const stop = new AbortController();
        try {
            const result = await vscode.window.withProgress(
                {
                    location: vscode.ProgressLocation.Notification,
                    title: LocalizedConstants.ObjectExplorer.GeneratingScript,
                    cancellable: true,
                },
                async (_progress, token) => {
                    const listener = token.onCancellationRequested(() => stop.abort());
                    try {
                        return await work(stop.signal);
                    } finally {
                        listener.dispose();
                    }
                },
            );
            return stop.signal.aborted ? canceled : result;
        } catch (error) {
            if (stop.signal.aborted) {
                return canceled;
            }
            throw error;
        }
    }

    /**
     * Writes a script on the data plane, or with SQL Tools Service when the data plane cannot do it and
     * the service can. The data plane has its own session, so only the service needs a connection.
     */
    private async writeScript(
        connection: IConnectionInfo,
        object: IScriptingObject,
        operation: ScriptOperation,
        writeWithService: () => Promise<Script>,
    ): Promise<Script> {
        let refusal = this._dataPlane.refusal(connection, object, operation);
        if (!refusal) {
            const written = await this.scriptOnDataPlane(connection, object, operation);
            if (written === canceled) {
                return canceled;
            }
            if ("text" in written) {
                return written.text;
            }
            refusal = written.refusal;
        }
        // With the setting off, the service gets every request that it knows, as it always did.
        const isForService =
            !unknownInService.has(operation) &&
            !isServerType(object.type) &&
            (refusal.reason === "disabled" || !emptyInService.has(operation));
        if (!isForService) {
            throw this.showError(refusal.message);
        }
        return writeWithService();
    }

    private async scriptOnDataPlane(
        connection: IConnectionInfo,
        object: IScriptingObject,
        operation: ScriptOperation,
    ): Promise<DataPlaneScript | typeof canceled> {
        const activity = startActivity(TelemetryViews.ScriptingService, TelemetryActions.Script, {
            connectionInfo: connection,
            additionalProps: {
                operation: this.stringifyScriptOperation(operation),
                writer: "dataPlane",
            },
        });
        try {
            const written = await this.withScriptProgress((signal) =>
                this._dataPlane.script(connection, object, operation, signal),
            );
            if (written === canceled) {
                activity.end(ActivityStatus.Canceled);
                return canceled;
            }
            if ("refusal" in written) {
                activity.endFailed(undefined, false, written.refusal.reason);
            } else {
                activity.end(ActivityStatus.Succeeded);
            }
            return written;
        } catch (error) {
            activity.endFailed(error, false /* do not include error message */);
            throw this.showError(
                LocalizedConstants.msgScriptingOperationFailed(getErrorMessage(error)),
            );
        }
    }

    /**
     * All databases of a server share one connection for the scripts of SQL Tools Service. So a script
     * waits for the one before it, which could be connected to a different database.
     */
    private async oneAtATime<T>(nodeUri: string, run: () => Promise<T>): Promise<T> {
        const previous = this._connectionQueues.get(nodeUri) ?? Promise.resolve();
        const current = previous.then(run, run);
        this._connectionQueues.set(nodeUri, current);
        try {
            return await current;
        } finally {
            if (this._connectionQueues.get(nodeUri) === current) {
                this._connectionQueues.delete(nodeUri);
            }
        }
    }

    /** Connects a node to its database, for a script that SQL Tools Service writes. */
    private async connectNode(
        node: TreeNodeInfo,
        nodeUri: string,
        connectionCreds: IConnectionProfile,
    ): Promise<void> {
        const { database, port, id, accountId } = connectionCreds;
        const current = this._connectionManager.getConnectionInfoFromUri(nodeUri) as
            | IConnectionProfile
            | undefined;
        // Two profiles can have the same URI: it has no port, and no Entra account.
        const isSame =
            current?.database === database &&
            current.id === id &&
            (!accountId || current.accountId === accountId) &&
            (current.port || undefined) === (port || undefined);
        if (
            isSame &&
            node.connectionProfile.database === database &&
            this._connectionManager.isConnected(nodeUri)
        ) {
            return;
        }
        const isConnected = await this._connectionManager.connect(nodeUri, connectionCreds, {
            connectionSource: "scriptNode",
        });
        if (!isConnected) {
            /**
             * The connection wasn't successful. Stopping scripting operation.
             * Not showing an error because the user is already notified of
             * the connection failure in the connection manager.
             */
            throw new ReportedError("Connection failed");
        }
        node.updateEntraTokenInfo(connectionCreds); // may be updated Entra token after connect() call
    }

    private showError(message: string): ReportedError {
        void vscode.window.showErrorMessage(message);
        return new ReportedError(message);
    }

    public static getScriptCompatibility(serverMajorVersion: number, serverMinorVersion: number) {
        switch (serverMajorVersion) {
            case 8:
                return "Script80Compat";
            case 9:
                return "Script90Compat";
            case 10:
                if (serverMinorVersion === 50) {
                    return "Script105Compat";
                }
                return "Script100Compat";
            case 11:
                return "Script110Compat";
            case 12:
                return "Script120Compat";
            case 13:
                return "Script130Compat";
            case 14:
                return "Script140Compat";
            case 15:
                return "Script150Compat";
            case 16:
                return "Script160Compat";
            case 17:
                return "Script170Compat";
            default:
                return "Script140Compat";
        }
    }

    // map for the target database engine edition (default is Enterprise)
    readonly targetDatabaseEngineEditionMap = {
        0: "SqlServerEnterpriseEdition",
        1: "SqlServerPersonalEdition",
        2: "SqlServerStandardEdition",
        3: "SqlServerEnterpriseEdition",
        4: "SqlServerExpressEdition",
        5: "SqlAzureDatabaseEdition",
        6: "SqlDatawarehouseEdition",
        7: "SqlServerStretchEdition",
        8: "SqlManagedInstanceEdition",
        9: "SqlDatabaseEdgeEdition",
        11: "SqlOnDemandEdition",
    };

    /**
     * Helper to get scripting object from a tree node
     * @param node Tree node
     * @returns Scripting object or undefined if not found
     */
    private getScriptingObjectFromNode(node: TreeNodeInfo): IScriptingObject | undefined {
        let metadata = node.metadata;
        if (!metadata) {
            return undefined;
        }
        let scriptingObject: IScriptingObject = {
            type: metadata.metadataTypeName,
            schema: metadata.schema,
            name: metadata.name,
            parentName: metadata.parentName,
            parentTypeName: metadata.parentTypeName,
        };
        return scriptingObject;
    }

    /**
     * Helper to create scripting params
     * @param serverInfo Server info
     * @param scriptingObject Object to script
     * @param uri Owner URI
     * @param operation Scripting operation
     * @returns Scripting params
     */
    public createScriptingRequestParams(
        serverInfo: IServerInfo,
        scriptingObject: IScriptingObject,
        uri: string,
        operation: ScriptOperation,
    ): IScriptingParams {
        let scriptCreateDropOption: string;
        switch (operation) {
            case ScriptOperation.Select:
                scriptCreateDropOption = "ScriptSelect";
                break;
            case ScriptOperation.Delete:
                scriptCreateDropOption = "ScriptDrop";
                break;
            case ScriptOperation.Create:
                scriptCreateDropOption = "ScriptCreate";
            default:
                scriptCreateDropOption = "ScriptCreate";
        }
        let scriptOptions: IScriptOptions = {
            scriptCreateDrop: scriptCreateDropOption,
            typeOfDataToScript: "SchemaOnly",
            scriptStatistics: "ScriptStatsNone",
            targetDatabaseEngineEdition:
                serverInfo && serverInfo.engineEditionId
                    ? this.targetDatabaseEngineEditionMap[serverInfo.engineEditionId]
                    : "SqlServerEnterpriseEdition",
            targetDatabaseEngineType:
                serverInfo && serverInfo.isCloud ? "SqlAzure" : "SingleInstance",
            scriptCompatibilityOption: ScriptingService.getScriptCompatibility(
                serverInfo?.serverMajorVersion,
                serverInfo?.serverMinorVersion,
            ),
        };
        let scriptingParams: IScriptingParams = {
            filePath: undefined,
            scriptDestination: "ToEditor",
            connectionString: undefined,
            scriptingObjects: [scriptingObject],
            includeObjectCriteria: undefined,
            excludeObjectCriteria: undefined,
            includeSchemas: undefined,
            excludeSchemas: undefined,
            includeTypes: undefined,
            excludeTypes: undefined,
            scriptOptions: scriptOptions,
            connectionDetails: undefined,
            ownerURI: uri,
            selectScript: undefined,
            operation: operation,
            returnScriptAsynchronously: true,
        };
        return scriptingParams;
    }

    /**
     * Helper to create scripting params from a tree node
     * @param node Node to create scripting params from
     * @param uri Owner URI
     * @param operation Scripting operation
     * @returns Scripting params
     */
    private createScriptingRequestParamsFromTreeNode(
        node: TreeNodeInfo,
        uri: string,
        operation: ScriptOperation,
    ): IScriptingParams {
        const serverInfo = this._connectionManager.getServerInfo(node.connectionProfile);
        const scriptingObject = this.getScriptingObjectFromNode(node);
        return this.createScriptingRequestParams(serverInfo, scriptingObject, uri, operation);
    }

    /**
     * Helper to script a tree node
     * @param node Node to script
     * @param uri Owner URI
     * @param operation Scripting operation
     * @returns Generated script as string
     */
    private async scriptTreeNode(
        node: TreeNodeInfo,
        uri: string,
        operation: ScriptOperation,
    ): Promise<Script> {
        const scriptingParams = this.createScriptingRequestParamsFromTreeNode(node, uri, operation);
        return this.scriptWithService(scriptingParams);
    }

    /**
     * Helper to determine whether to auto execute script based on user settings
     * @returns boolean indicating whether to auto execute script
     */
    private async shouldAutoExecuteScript(): Promise<boolean> {
        const preventAutoExecute = vscode.workspace
            .getConfiguration()
            .get<boolean>(Constants.configPreventAutoExecuteScript);
        return !preventAutoExecute;
    }

    private stringifyScriptOperation(operation: ScriptOperation): string {
        return ScriptOperation[operation] ?? "Unknown";
    }

    /**
     * The script for a connection that is open already, such as one of the search or of an extension.
     * Undefined when the user cancels it.
     */
    public async script(scriptingParams: IScriptingParams): Promise<string | undefined> {
        const { ownerURI, operation, scriptingObjects } = scriptingParams;
        const connection = this._connectionManager.getConnectionInfoFromUri(ownerURI);
        const writeWithService = () => this.scriptWithService(scriptingParams);
        const script =
            connection && isPlainRequest(scriptingParams)
                ? await this.writeScript(
                      connection,
                      scriptingObjects[0],
                      operation,
                      writeWithService,
                  )
                : await writeWithService();
        return script === canceled ? undefined : script;
    }

    private async scriptWithService(scriptingParams: IScriptingParams): Promise<Script> {
        if (unknownInService.has(scriptingParams.operation)) {
            throw this.showError(LocalizedConstants.Scripting.notSupported);
        }
        const scriptTelemetryActivity = startActivity(
            TelemetryViews.ScriptingService,
            TelemetryActions.Script,
            {
                ...getConnectionTelemetryInfo(this._connectionManager, scriptingParams.ownerURI),
                additionalProps: {
                    operation: this.stringifyScriptOperation(scriptingParams.operation),
                    writer: "service",
                },
            },
        );
        let answer: ServiceAnswer | undefined;
        try {
            answer = await this.askService(scriptingParams);
        } catch (error) {
            scriptTelemetryActivity.endFailed(error, false /* do not include error message */);
            throw error;
        }
        if (!answer) {
            const error = new Error("Missing operation id from scripting response");
            scriptTelemetryActivity.endFailed(error, true /* include error message */);
            return undefined;
        }
        if (answer.isCanceled) {
            scriptTelemetryActivity.end(ActivityStatus.Canceled);
            return canceled;
        }
        if (answer.hasError) {
            const error = new ReportedError(
                answer.errorMessage || LocalizedConstants.msgScriptingFailed,
            );
            scriptTelemetryActivity.endFailed(error, false /* do not include error message */);
            void vscode.window.showErrorMessage(
                answer.errorMessage
                    ? LocalizedConstants.msgScriptingOperationFailed(answer.errorMessage)
                    : LocalizedConstants.msgScriptingFailed,
            );
            this._logger.error(
                "Scripting error details: ",
                answer.errorMessage,
                answer.errorDetails,
            );
            throw error;
        }
        scriptTelemetryActivity.end(ActivityStatus.Succeeded);
        return answer.script;
    }

    /** Undefined when the service does not start the operation. */
    private askService(scriptingParams: IScriptingParams): Thenable<ServiceAnswer | undefined> {
        return vscode.window.withProgress(
            {
                location: vscode.ProgressLocation.Notification,
                title: LocalizedConstants.ObjectExplorer.GeneratingScript,
                cancellable: true,
            },
            async (_progress, token) => {
                let operationId: string | undefined;
                let isCanceled = false;
                // The service can stop an operation only by its ID, which comes with its response.
                const cancel = () => {
                    isCanceled = true;
                    if (operationId && this._onGoingScriptingOperations.has(operationId)) {
                        this.answer(operationId, { isCanceled });
                        this._client
                            .sendRequest(ScriptingCancelRequest.type, { operationId })
                            .then(undefined, (error) =>
                                this._logger.warn("Cancel failed: ", getErrorMessage(error)),
                            );
                    }
                };
                const listener = token.onCancellationRequested(cancel);
                try {
                    const response = await this._client.sendRequest(
                        ScriptingRequest.type,
                        scriptingParams,
                    );
                    operationId = response?.operationId;
                    if (!operationId) {
                        return isCanceled ? { isCanceled } : undefined;
                    }
                    const answer = new Deferred<ServiceAnswer>();
                    this._onGoingScriptingOperations.set(operationId, answer);
                    if (isCanceled) {
                        cancel();
                    }
                    return await answer.promise;
                } catch (error) {
                    if (isCanceled) {
                        return { isCanceled };
                    }
                    throw error;
                } finally {
                    listener.dispose();
                }
            },
        );
    }
}

/** Whether a request has nothing but one object and the default options. */
function isPlainRequest(params: IScriptingParams): boolean {
    const isDefault = (values: object, known: readonly string[]) =>
        Object.entries(values).every(([key, value]) => value === undefined || known.includes(key));
    const { scriptOptions, scriptingObjects, scriptDestination } = params;
    return (
        scriptingObjects?.length === 1 &&
        scriptDestination === "ToEditor" &&
        scriptOptions.typeOfDataToScript === "SchemaOnly" &&
        scriptOptions.scriptStatistics === "ScriptStatsNone" &&
        isDefault(params, [
            "scriptingObjects",
            "scriptDestination",
            "scriptOptions",
            "ownerURI",
            "operation",
            "returnScriptAsynchronously",
        ]) &&
        isDefault(scriptOptions, [
            "scriptCreateDrop",
            "typeOfDataToScript",
            "scriptStatistics",
            "targetDatabaseEngineEdition",
            "targetDatabaseEngineType",
            "scriptCompatibilityOption",
        ])
    );
}
