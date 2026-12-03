/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { execFile } from "node:child_process";
import { promisify } from "node:util";

import { getAzureCliConfigDir } from "./azCliConfig";

const execFileAsync = promisify(execFile);

/**
 * Optional Azure CLI config directory for a second sign-in. Set it when the Fabric tenant differs
 * from the tenant your default `az login` uses, for example:
 *   AZURE_CONFIG_DIR=~/.azure-fabric az login --tenant <fabric tenant>
 *   SQLAPPS_FABRIC_AZURE_CONFIG_DIR=~/.azure-fabric
 */
const FABRIC_CONFIG_DIR_ENV = "SQLAPPS_FABRIC_AZURE_CONFIG_DIR";

const cache = new Map<string, { value: string; expiresAt: number }>();

async function tryAzToken(
    resource: string,
    tenantId: string | undefined,
    configDir: string | undefined,
): Promise<{ value: string; expiresAt: number }> {
    const args = ["account", "get-access-token", "--resource", resource, "-o", "json"];
    if (tenantId) {
        args.push("--tenant", tenantId);
    }
    const env = configDir ? { ...process.env, AZURE_CONFIG_DIR: configDir } : process.env;
    // `az` is a .cmd shim on Windows; run it through cmd.exe with fixed, non-user arguments.
    const { stdout } =
        process.platform === "win32"
            ? await execFileAsync("cmd.exe", ["/d", "/s", "/c", "az", ...args], {
                  env,
                  timeout: 60000,
              })
            : await execFileAsync("az", args, { env, timeout: 60000 });
    const parsed = JSON.parse(stdout) as { accessToken: string; expires_on?: number };
    return {
        value: parsed.accessToken,
        expiresAt: parsed.expires_on ? parsed.expires_on * 1000 : Date.now() + 5 * 60000,
    };
}

/**
 * Gets an access token from the Azure CLI for `resource`, in `tenantId` when given.
 * Tries the default `az` sign-in first, then the optional Fabric config directory.
 */
export async function getAzAccessToken(resource: string, tenantId?: string): Promise<string> {
    const key = `${resource}|${tenantId ?? ""}`;
    const hit = cache.get(key);
    if (hit && hit.expiresAt > Date.now() + 60000) {
        return hit.value;
    }
    // SQL Apps' own sign-in first (when set), then the user's own `az`, then the Fabric one.
    const ownDir = getAzureCliConfigDir();
    const configDirs: (string | undefined)[] = [
        ...(ownDir ? [ownDir] : []),
        undefined,
        ...(process.env[FABRIC_CONFIG_DIR_ENV] ? [process.env[FABRIC_CONFIG_DIR_ENV]] : []),
    ];
    let lastErr: unknown;
    for (const dir of configDirs) {
        try {
            const token = await tryAzToken(resource, tenantId, dir);
            cache.set(key, token);
            return token.value;
        } catch (err) {
            lastErr = err;
        }
    }
    const detail =
        lastErr instanceof Error ? lastErr.message.split(/\r?\n/).slice(-3).join(" ") : "";
    const message = [
        `Could not get an Azure CLI token for ${resource}${tenantId ? ` in tenant ${tenantId}` : ""}.`,
        `Run \`az login${tenantId ? ` --tenant ${tenantId}` : ""}\`, or sign in under a separate AZURE_CONFIG_DIR and set ${FABRIC_CONFIG_DIR_ENV} to it.`,
        detail ? `Azure CLI said: ${detail}` : "",
    ];
    throw new Error(message.filter(Boolean).join(" "));
}
