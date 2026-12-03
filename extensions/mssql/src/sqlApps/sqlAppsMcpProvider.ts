/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as vscode from "vscode";
import { AZURE_CONFIG_DIR_ENV, SQLAPPS_PACKAGE_VERSION } from "sql-apps";

import { SqlApps as Loc } from "../constants/locConstants";
import { sqlAppsEnabledSetting, sqlAppsMcpProviderId } from "./sqlAppsConstants";
import { sqlAppsAzureConfigDir } from "./sqlAppCloudSignIn";
import { sqlAppsRuntimePaths } from "./sqlAppsEngineHost";

/**
 * Offers the SQL Apps MCP server (`sqlapps mcp`) to agents in VS Code while SQL Apps is on, so
 * Copilot can call the sqlapps_* tools. The server runs on VS Code's own Node runtime.
 */
export function registerSqlAppsMcpProvider(
    context: vscode.ExtensionContext,
): vscode.Disposable | undefined {
    if (
        typeof vscode.lm?.registerMcpServerDefinitionProvider !== "function" ||
        typeof vscode.McpStdioServerDefinition !== "function"
    ) {
        return undefined;
    }
    const changed = new vscode.EventEmitter<void>();
    const provider: vscode.McpServerDefinitionProvider<vscode.McpStdioServerDefinition> = {
        onDidChangeMcpServerDefinitions: changed.event,
        provideMcpServerDefinitions: () => {
            if (!vscode.workspace.getConfiguration().get<boolean>(sqlAppsEnabledSetting)) {
                return [];
            }
            const { cliPath } = sqlAppsRuntimePaths(context);
            return [
                new vscode.McpStdioServerDefinition(
                    Loc.mcpServerLabel,
                    process.execPath,
                    [cliPath, "mcp"],
                    {
                        ELECTRON_RUN_AS_NODE: "1",
                        // The same Azure CLI sign-in the build page uses.
                        [AZURE_CONFIG_DIR_ENV]: sqlAppsAzureConfigDir(),
                    },
                    SQLAPPS_PACKAGE_VERSION,
                ),
            ];
        },
    };
    return vscode.Disposable.from(
        changed,
        vscode.workspace.onDidChangeConfiguration((e) => {
            if (e.affectsConfiguration(sqlAppsEnabledSetting)) {
                changed.fire();
            }
        }),
        vscode.lm.registerMcpServerDefinitionProvider(sqlAppsMcpProviderId, provider),
    );
}
