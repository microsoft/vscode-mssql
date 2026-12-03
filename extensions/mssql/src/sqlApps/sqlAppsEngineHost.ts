/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as fs from "fs";
import * as vscode from "vscode";
import { createDefaultRegistry, setAzureCliConfigDir, SqlAppsEngine } from "sql-apps";

import { sqlAppsAzureConfigDir } from "./sqlAppCloudSignIn";

/**
 * Where the SQL Apps files are at run time. The build copies the templates and the skill into
 * dist/sqlApps and bundles the CLI as dist/sqlAppsCli.js; a dev build without that copy falls
 * back to the linked package.
 */
export interface SqlAppsRuntimePaths {
    templatesDir: string;
    /** The bundled `sqlapps` CLI (also the MCP server: `sqlapps mcp`). */
    cliPath: string;
    /** The sql-apps agent skill, given to the agent with the build instructions. */
    skillPath: string;
}

function firstExisting(context: vscode.ExtensionContext, ...relPaths: string[]): string {
    const paths = relPaths.map((p) => context.asAbsolutePath(p));
    return paths.find((p) => fs.existsSync(p)) ?? paths[0];
}

export function sqlAppsRuntimePaths(context: vscode.ExtensionContext): SqlAppsRuntimePaths {
    return {
        templatesDir: firstExisting(
            context,
            "dist/sqlApps/templates",
            "node_modules/sql-apps/templates",
        ),
        cliPath: context.asAbsolutePath("dist/sqlAppsCli.js"),
        skillPath: firstExisting(
            context,
            "dist/sqlApps/skills/sql-apps/SKILL.md",
            "node_modules/sql-apps/skills/sql-apps/SKILL.md",
        ),
    };
}

let engine: SqlAppsEngine | undefined;

/** One engine per extension host. Its tools run in this process (create, status, run, deploy). */
export function getSqlAppsEngine(context: vscode.ExtensionContext): SqlAppsEngine {
    if (!engine) {
        // Deploys sign in with SQL Apps' own Azure CLI profile, not the user's `az` account.
        setAzureCliConfigDir(sqlAppsAzureConfigDir());
        engine = new SqlAppsEngine(
            createDefaultRegistry(sqlAppsRuntimePaths(context).templatesDir),
        );
    }
    return engine;
}
