/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as vscode from "vscode";
import * as Constants from "../constants/constants";
import ConnectionManager from "../controllers/connectionManager";
import { QueryEditor } from "../constants/locConstants";
import { generateDatabaseDisplayName, generateServerDisplayName } from "../models/connectionInfo";
import * as LocalizedConstants from "../constants/locConstants";
import { uriOwnershipCoordinator } from "../extension";
import { IConnectionProfile } from "../models/interfaces";
import { IConnectionInfo } from "vscode-mssql";
import StatusView from "../views/statusView";

export const connectionCodeLensRange = new vscode.Range(0, 0, 0, 0);

/** Provides independently configurable connection and SQLCMD controls for SQL documents. */
export class SqlCodeLensProvider implements vscode.CodeLensProvider, vscode.Disposable {
    private _disposables: vscode.Disposable[] = [];
    private _codeLensChangedEmitter = new vscode.EventEmitter<void>();
    public readonly onDidChangeCodeLenses?: vscode.Event<void> = this._codeLensChangedEmitter.event;

    constructor(
        private _connectionManager: ConnectionManager,
        private _statusView: StatusView,
    ) {
        this._disposables.push(
            this._codeLensChangedEmitter,
            this._connectionManager.onConnectionsChanged(() => {
                this._codeLensChangedEmitter.fire();
            }),
            this._statusView.onDidChangeSqlCmdMode(() => {
                this._codeLensChangedEmitter.fire();
            }),
            vscode.workspace.onDidChangeConfiguration((event) => {
                if (
                    event.affectsConfiguration(Constants.configQueryCodeLensShowActiveConnection) ||
                    event.affectsConfiguration(
                        Constants.configShowActiveConnectionAsCodeLensSuggestion,
                    ) ||
                    event.affectsConfiguration(Constants.configQueryCodeLensShowSqlCmdMode) ||
                    event.affectsConfiguration(
                        `${Constants.extensionConfigSectionName}.${Constants.configDefaultSqlCmdMode}`,
                    )
                ) {
                    this._codeLensChangedEmitter.fire();
                }
            }),
        );

        if (uriOwnershipCoordinator) {
            this._disposables.push(
                uriOwnershipCoordinator.onCoordinatingOwnershipChanged(() => {
                    this._codeLensChangedEmitter.fire();
                }),
            );
        }
    }

    /** Gets controls for the requested document, excluding notebook and externally owned editors. */
    public async provideCodeLenses(
        document: vscode.TextDocument,
        _token: vscode.CancellationToken,
    ): Promise<vscode.CodeLens[]> {
        // Defer to notebook-specific code lens provider for notebook cells
        if (
            document.uri.scheme === "vscode-notebook-cell" ||
            uriOwnershipCoordinator?.isOwnedByCoordinatingExtension(document.uri)
        ) {
            return [];
        }

        const config = vscode.workspace.getConfiguration(undefined, document);
        const lenses = this.shouldShowActiveConnection(config)
            ? await this.provideConnectionCodeLenses(document)
            : [];
        if (config.get<boolean>(Constants.configQueryCodeLensShowSqlCmdMode, true)) {
            const mode = this._statusView.getSqlCmdMode(document.uri.toString());
            const label =
                mode === Constants.SqlCmdMode.Auto
                    ? LocalizedConstants.StatusBar.sqlCmdModeAutoLabel
                    : mode === Constants.SqlCmdMode.On
                      ? LocalizedConstants.StatusBar.sqlCmdModeOnLabel
                      : LocalizedConstants.StatusBar.sqlCmdModeOffLabel;
            lenses.push(
                new vscode.CodeLens(connectionCodeLensRange, {
                    title: `$(symbol-variable) ${label}`,
                    tooltip:
                        mode === Constants.SqlCmdMode.Auto
                            ? LocalizedConstants.StatusBar.sqlCmdModeAutoTooltip
                            : undefined,
                    command: Constants.cmdToggleSqlCmd,
                    arguments: [document.uri],
                }),
            );
        }
        return lenses;
    }

    /**
     * Migrates the effective legacy preference at read time without rewriting user settings.
     * Explicit replacement values at any scope win; defaults must not hide a legacy false.
     */
    private shouldShowActiveConnection(config: vscode.WorkspaceConfiguration): boolean {
        const replacement = config.inspect<boolean>(
            Constants.configQueryCodeLensShowActiveConnection,
        );
        const hasExplicitReplacement =
            replacement &&
            [
                replacement.globalValue,
                replacement.workspaceValue,
                replacement.workspaceFolderValue,
                replacement.globalLanguageValue,
                replacement.workspaceLanguageValue,
                replacement.workspaceFolderLanguageValue,
            ].some((value) => value !== undefined);
        return hasExplicitReplacement
            ? config.get<boolean>(Constants.configQueryCodeLensShowActiveConnection, true)
            : config.get<boolean>(Constants.configShowActiveConnectionAsCodeLensSuggestion, true);
    }

    /** Gets the existing connection controls without affecting other query lenses. */
    private async provideConnectionCodeLenses(
        document: vscode.TextDocument,
    ): Promise<vscode.CodeLens[]> {
        const connection = this._connectionManager.getConnectionInfo(document.uri.toString());
        if (!connection) {
            // On no connection, show a single "Connect" CodeLens
            return [
                new vscode.CodeLens(connectionCodeLensRange, {
                    title: QueryEditor.codeLensConnect,
                    command: Constants.cmdConnect,
                }),
            ];
        } else if (connection.connecting) {
            // While connecting, show a single "Connecting" CodeLens.
            return [
                new vscode.CodeLens(connectionCodeLensRange, {
                    title: `$(loading~spin) ${LocalizedConstants.StatusBar.connectingLabel}`,
                    command: Constants.cmdDisconnect,
                }),
            ];
        } else if (connection.connectionId) {
            // If connected, show [profile name] | server | database
            const codeLenses: vscode.CodeLens[] = [];

            const profileName = await this.getMatchingProfileName(connection.credentials);
            if (profileName) {
                codeLenses.push(
                    new vscode.CodeLens(connectionCodeLensRange, {
                        title: `$(star-full) ${profileName}`,
                        command: Constants.cmdConnect,
                    }),
                );
            }

            codeLenses.push(
                new vscode.CodeLens(connectionCodeLensRange, {
                    title: `$(server-environment) ${generateServerDisplayName(connection.credentials)}`,
                    command: Constants.cmdConnect,
                }),
                new vscode.CodeLens(connectionCodeLensRange, {
                    title: generateDatabaseDisplayName(connection.credentials),
                    command: Constants.cmdChooseDatabase,
                }),
            );

            return codeLenses;
        } else if (connection?.errorNumber || connection?.errorMessage) {
            // If there was an error, show a single "Connection Error" CodeLens with the error message in the tooltip
            const tooltipText = connection.errorNumber
                ? `${connection.errorNumber}: ${connection.errorMessage}`
                : connection.errorMessage;
            return [
                new vscode.CodeLens(connectionCodeLensRange, {
                    title: `$(error) ${LocalizedConstants.StatusBar.connectErrorLabel}`,
                    tooltip: tooltipText,
                    command: Constants.cmdConnect,
                }),
            ];
        }
        return [];
    }

    /**
     * Returns the profile name for the current connection if unchanged from the profile's
     * saved configuration (server + database) or if the profile does not specify a database.
     */
    private async getMatchingProfileName(
        credentials: IConnectionInfo,
    ): Promise<string | undefined> {
        const id = (credentials as IConnectionProfile).id;
        if (!id) {
            return undefined;
        }

        let profile: IConnectionProfile | undefined;
        try {
            profile =
                await this._connectionManager.connectionStore.connectionConfig.getConnectionById(
                    id,
                );
        } catch {
            return undefined;
        }

        if (
            profile &&
            profile.server === credentials.server &&
            (!profile.database || profile.database === credentials.database)
        ) {
            return profile.profileName;
        }

        return undefined;
    }

    /** Connection lenses are resolved eagerly. */
    public resolveCodeLens?(
        _codeLens: vscode.CodeLens,
        _token: vscode.CancellationToken,
    ): vscode.CodeLens | Thenable<vscode.CodeLens> {
        return undefined;
    }

    /** Releases refresh subscriptions and the provider's event emitter. */
    public dispose(): void {
        this._disposables.forEach((d) => d.dispose());
        this._disposables = [];
    }
}
