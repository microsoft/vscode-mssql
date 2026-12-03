/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/*
 * Entry point of dist/sqlAppsCli.js: the `sqlapps` CLI and MCP server that ship with the extension.
 * Agents run it (`node .sqlapps/sqlapps.cjs ...` in an app folder) and VS Code starts it as the
 * SQL Apps MCP server. It is a separate bundle: it never loads the vscode module.
 */

import * as os from "os";
import * as path from "path";
import { setAzureCliConfigDir, SQLAPPS_TEMPLATES_DIR_ENV } from "sql-apps";
import { runCli } from "sql-apps/cli";

// The build copies the templates next to this bundle.
process.env[SQLAPPS_TEMPLATES_DIR_ENV] ||= path.join(__dirname, "sqlApps", "templates");
// SQL Apps' own Azure CLI sign-in (the extension's sqlAppsAzureConfigDir), unless one is given.
setAzureCliConfigDir(
    process.env.SQLAPPS_AZURE_CONFIG_DIR || path.join(os.homedir(), ".sqlapps", "azure-cli"),
);

void runCli(process.argv.slice(2)).then((code) => {
    if (code !== 0) {
        process.exitCode = code;
    }
});
