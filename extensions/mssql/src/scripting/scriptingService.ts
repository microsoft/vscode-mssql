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
import { IScriptingObject, IServerInfo } from "vscode-mssql";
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

/** The user stopped the script. */
const canceled = Symbol("canceled");

/** What SQL Tools Service answers to a request. */
interface ScriptingAnswer {
    readonly script?: string;
    readonly hasError?: boolean;
    readonly errorMessage?: string;
    readonly errorDetails?: string;
    readonly isCanceled?: boolean;
}

/** An error that the user has seen already. */
export class ReportedError extends Error {}

export class ScriptingService {
    private _client: SqlToolsServiceClient;
    private _onGoingScriptingOperations: Map<
        string, // Key is operationId returned from STS for each scripting request
        Deferred<ScriptingAnswer>
    > = new Map();
    /** The last script on the shared connection of each node. */
    private readonly _connectionQueues = new Map<string, Promise<unknown>>();
    private _logger: ILogger;

    constructor(
        private _context: vscode.ExtensionContext,
        private _connectionManager: ConnectionManager,
        private _sqlDocumentService: SqlDocumentService,
        private _sqlOutputContentProvider: SqlOutputContentProvider,
        private _statusview: StatusView,
        private _objectExplorerTree: vscode.TreeView<TreeNodeInfo>,
    ) {
        this._client = this._connectionManager.client;
        this._logger = logger.withPrefix("ScriptingService");

        this.initialize();
    }

    private initialize() {
        const pushDisposable = (disposable: vscode.Disposable): void => {
            if (this._context?.subscriptions) {
                this._context.subscriptions.push(disposable);
            }
        };

        // Script as Select
        pushDisposable(
            vscode.commands.registerCommand(
                Constants.cmdScriptSelect,
                async (node: TreeNodeInfo) => {
                    await this.runScriptingCommand(ScriptOperation.Select, node);
                },
            ),
        );

        // Script as Create
        pushDisposable(
            vscode.commands.registerCommand(
                Constants.cmdScriptCreate,
                async (node: TreeNodeInfo) => {
                    await this.runScriptingCommand(ScriptOperation.Create, node);
                },
            ),
        );

        // Script as Drop
        pushDisposable(
            vscode.commands.registerCommand(
                Constants.cmdScriptDelete,
                async (node: TreeNodeInfo) => {
                    await this.runScriptingCommand(ScriptOperation.Delete, node);
                },
            ),
        );

        // Script as Execute
        pushDisposable(
            vscode.commands.registerCommand(
                Constants.cmdScriptExecute,
                async (node: TreeNodeInfo) => {
                    await this.runScriptingCommand(ScriptOperation.Execute, node);
                },
            ),
        );

        // Script as Alter
        pushDisposable(
            vscode.commands.registerCommand(
                Constants.cmdScriptAlter,
                async (node: TreeNodeInfo) => {
                    await this.runScriptingCommand(ScriptOperation.Alter, node);
                },
            ),
        );

        // Handle scripting progress notifications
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
        });

        // Handle scripting complete notifications
        this._client.onNotification(ScriptingCompleteNotification.type, (params) => {
            this.answer(params.operationId, {
                script: params.script,
                hasError: params.hasError || !!params.errorMessage,
                errorMessage: params.errorMessage,
                errorDetails: params.errorDetails,
                isCanceled: params.canceled,
            });
        });
    }

    private answer(operationId: string, answer: ScriptingAnswer): void {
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
     * Helper to run the scripting command
     * @param operation Type of scripting operation
     * @param node Optional node to script. If not provided, will use the selected node in the Object Explorer
     * @returns void
     */
    private async runScriptingCommand(operation: ScriptOperation, node?: TreeNodeInfo) {
        node = this.getNodeForScripting(node);
        if (!node) {
            return;
        }
        await this.scriptNode(node, operation);
    }

    /**
     * Helper to script a node based on the script operation
     */
    public async scriptNode(node: TreeNodeInfo, operation: ScriptOperation): Promise<void> {
        const scriptTelemetryActivity = startActivity(
            TelemetryViews.ObjectExplorer,
            TelemetryActions.ScriptNode,
            {
                additionalProps: {
                    operation: this.stringifyScriptOperation(operation),
                    nodeType: node.nodeType,
                    subType: node.nodeSubType,
                },
            },
        );

        let isScriptOpen = false;
        try {
            const nodeUri = ObjectExplorerUtils.getNodeUri(node);
            const connectionCreds = {
                ...node.connectionProfile,
                database: ObjectExplorerUtils.getDatabaseName(node),
            };

            // Get scripting object first to validate it exists
            const scriptingObject = this.getScriptingObjectFromNode(node);
            if (!scriptingObject) {
                throw new Error(
                    LocalizedConstants.msgScriptingObjectNotFound(
                        node.nodeType,
                        node.label as string,
                    ),
                );
            }

            const generatedScript = await this.oneAtATime(nodeUri, async () => {
                await this.connectNode(node, nodeUri, connectionCreds);
                scriptTelemetryActivity.update(
                    getConnectionTelemetryInfo(this._connectionManager, nodeUri),
                );
                return this.scriptTreeNode(node, nodeUri, operation);
            });
            if (generatedScript === canceled) {
                scriptTelemetryActivity.end(ActivityStatus.Canceled);
                return;
            }
            if (!generatedScript) {
                void vscode.window.showErrorMessage(LocalizedConstants.msgScriptingFailed);
                throw new ReportedError(LocalizedConstants.msgScriptingFailed);
            }

            const { schema, name } = scriptingObject;
            const title = schema ? `${schema}.${name}` : name;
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

            if (operation === ScriptOperation.Select && (await this.shouldAutoExecuteScript())) {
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
                void vscode.window.showErrorMessage(
                    LocalizedConstants.msgScriptingOperationFailed(getErrorMessage(error)),
                );
            }
        }

        UserSurvey.getInstance()?.promptUserForNPSFeedback("scriptAs");
    }

    /**
     * All databases of a server share one connection for their scripts. So a script waits for the one
     * before it, which could be connected to a different database.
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

    /** Connects a node to its database, unless its connection is there already. */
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
            // The connection manager has told the user about it.
            throw new ReportedError("Connection failed");
        }
        node.updateEntraTokenInfo(connectionCreds); // may be updated Entra token after connect() call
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
    ): Promise<string | typeof canceled | undefined> {
        const scriptingParams = this.createScriptingRequestParamsFromTreeNode(node, uri, operation);
        return this.scriptOrCancel(scriptingParams);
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
        switch (operation) {
            case ScriptOperation.Select:
                return "Select";
            case ScriptOperation.Create:
                return "Create";
            case ScriptOperation.Insert:
                return "Insert";
            case ScriptOperation.Update:
                return "Update";
            case ScriptOperation.Delete:
                return "Delete";
            case ScriptOperation.Execute:
                return "Execute";
            case ScriptOperation.Alter:
                return "Alter";
            default:
                return "Unknown";
        }
    }

    /** Undefined when the user cancels it, or when the service has no script. */
    public async script(scriptingParams: IScriptingParams): Promise<string | undefined> {
        const script = await this.scriptOrCancel(scriptingParams);
        return script === canceled ? undefined : script;
    }

    private async scriptOrCancel(
        scriptingParams: IScriptingParams,
    ): Promise<string | typeof canceled | undefined> {
        const scriptTelemetryActivity = startActivity(
            TelemetryViews.ScriptingService,
            TelemetryActions.Script,
            {
                ...getConnectionTelemetryInfo(this._connectionManager, scriptingParams.ownerURI),
                additionalProps: {
                    operation: this.stringifyScriptOperation(scriptingParams.operation),
                },
            },
        );
        let answer: ScriptingAnswer | undefined;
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
    private askService(scriptingParams: IScriptingParams): Thenable<ScriptingAnswer | undefined> {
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
                    const answer = new Deferred<ScriptingAnswer>();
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
