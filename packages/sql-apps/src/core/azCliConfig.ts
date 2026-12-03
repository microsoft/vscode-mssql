/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The Azure CLI sign-in SQL Apps uses. When set, every `az` call runs with this AZURE_CONFIG_DIR,
 * so signing in for an app does not change the user's own `az` account. Editors set it with
 * setAzureCliConfigDir; a CLI or MCP server process gets it from SQLAPPS_AZURE_CONFIG_DIR.
 */

export const AZURE_CONFIG_DIR_ENV = "SQLAPPS_AZURE_CONFIG_DIR";

let configDir: string | undefined = process.env[AZURE_CONFIG_DIR_ENV] || undefined;

export function setAzureCliConfigDir(dir: string | undefined): void {
    configDir = dir || undefined;
}

export function getAzureCliConfigDir(): string | undefined {
    return configDir;
}

/** The environment for an `az` call: the given one with SQL Apps' AZURE_CONFIG_DIR, if any. */
export function azureCliEnv(base: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
    return configDir ? { ...base, AZURE_CONFIG_DIR: configDir } : base;
}
