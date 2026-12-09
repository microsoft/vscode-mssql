/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { execFile, spawn } from "child_process";
import { promises as fs } from "fs";
import * as os from "os";
import * as path from "path";
import * as vscode from "vscode";
import type { AzureSubscription } from "@microsoft/vscode-azext-azureauth";

import { VsCodeAzureHelper } from "../connectionconfig/azureHelpers";
import { SqlApps as Loc } from "../constants/locConstants";
import { FabricHelper } from "../fabric/fabricHelper";
import type { SqlAppDeploySettings, SqlAppPickOption } from "../sharedInterfaces/sqlAppBuild";

/*
 * Where an app deploys, and the command-line sign-ins the deploy needs. The user picks a VS Code
 * account, tenant, and subscription (Azure) or workspace (Fabric); the Azure CLI and the Rayfin
 * CLI must then be signed in to the same tenant. The Azure CLI uses its own profile folder, so
 * signing in for an app does not change the user's own `az` account.
 */

/** SQL Apps' Azure CLI profile (AZURE_CONFIG_DIR). */
export function sqlAppsAzureConfigDir(): string {
    return path.join(os.homedir(), ".sqlapps", "azure-cli");
}

/** Regions offered for Container Apps; App Service Builder runs in one region in preview. */
export const CONTAINER_APPS_REGIONS = [
    "westus2",
    "westus3",
    "eastus",
    "eastus2",
    "centralus",
    "northeurope",
    "westeurope",
    "uksouth",
    "swedencentral",
    "australiaeast",
    "southeastasia",
    "japaneast",
];
export const DEFAULT_REGION = "westus2";

export async function listAccounts(): Promise<SqlAppPickOption[]> {
    const accounts = await VsCodeAzureHelper.getAccounts(false);
    return accounts.map((a) => ({ id: a.id, label: a.label }));
}

/** Signs in another Microsoft account; returns its id. */
export async function addAccount(): Promise<string | undefined> {
    const { newAccountId } = await VsCodeAzureHelper.signIn(true);
    return newAccountId;
}

export async function listTenants(accountId: string): Promise<SqlAppPickOption[]> {
    const tenants = await VsCodeAzureHelper.getTenantsForAccount(accountId);
    return tenants.map((t) => ({ id: t.tenantId, label: t.displayName || t.tenantId }));
}

/** The account's home tenant, used when it has more than one. */
export function homeTenantOf(accountId: string): string | undefined {
    return VsCodeAzureHelper.getHomeTenantIdForAccount(accountId);
}

/**
 * The tenant's subscriptions. Each says whether the user can create a resource group in it: a
 * deploy creates one, and both failed deploys of 2026-12-01 picked a subscription without it.
 */
export async function listSubscriptions(
    accountId: string,
    tenantId: string,
): Promise<SqlAppPickOption[]> {
    const tenant = await VsCodeAzureHelper.getTenant(accountId, tenantId);
    if (!tenant) {
        return [];
    }
    // The provider lists the subscriptions of every signed-in account: keep this one's.
    const subscriptions = (await VsCodeAzureHelper.getSubscriptionsForTenant(tenant)).filter(
        (s) => !s.account || s.account.id === accountId,
    );
    const options = await Promise.all(
        subscriptions.map(async (s) => ({
            id: s.subscriptionId,
            label: s.name,
            disabledReason: (await canCreateResourceGroup(s))
                ? undefined
                : ("noResourceGroupWrite" as const),
        })),
    );
    return options.sort((a, b) => a.label.localeCompare(b.label));
}

/** True when the user's role allows Microsoft.Resources/subscriptions/resourceGroups/write. */
async function canCreateResourceGroup(subscription: AzureSubscription): Promise<boolean> {
    try {
        const token = await subscription.credential.getToken(
            `${subscription.environment.resourceManagerEndpointUrl.replace(/\/$/, "")}/.default`,
        );
        if (!token) {
            return true;
        }
        const url = `${subscription.environment.resourceManagerEndpointUrl.replace(/\/$/, "")}/subscriptions/${subscription.subscriptionId}/providers/Microsoft.Authorization/permissions?api-version=2022-04-01`;
        const res = await fetch(url, { headers: { Authorization: `Bearer ${token.token}` } });
        if (!res.ok) {
            // Unknown: do not block the choice.
            return true;
        }
        const body = (await res.json()) as {
            value?: { actions?: string[]; notActions?: string[] }[];
        };
        return allows(body.value ?? [], "Microsoft.Resources/subscriptions/resourceGroups/write");
    } catch {
        return true;
    }
}

/** Whether role permissions grant an action (wildcards allowed, notActions subtract). */
export function allows(
    permissions: { actions?: string[]; notActions?: string[] }[],
    action: string,
): boolean {
    const matches = (pattern: string) =>
        new RegExp(
            `^${pattern
                .split("*")
                .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
                .join(".*")}$`,
            "i",
        ).test(action);
    return permissions.some(
        (p) => (p.actions ?? []).some(matches) && !(p.notActions ?? []).some(matches),
    );
}

/** Fabric workspaces that can hold the app: shared ones on a capacity. */
export async function listWorkspaces(tenantId: string): Promise<SqlAppPickOption[]> {
    const workspaces = await FabricHelper.getFabricWorkspaces(tenantId);
    return workspaces
        .filter((w) => w.type !== "Personal")
        .map((w) => ({
            id: w.id,
            label: w.displayName,
            disabledReason: w.capacityId ? undefined : ("noCapacity" as const),
        }))
        .sort((a, b) => a.label.localeCompare(b.label));
}

// ---- Command-line sign-ins ---------------------------------------------------------------------

function run(
    command: string,
    args: string[],
    env: NodeJS.ProcessEnv,
    timeoutMs: number,
): Promise<string> {
    return new Promise((resolve, reject) => {
        execFile(
            command,
            args,
            {
                env,
                timeout: timeoutMs,
                windowsHide: true,
                maxBuffer: 10 * 1024 * 1024,
                // az and rayfin are .cmd shims on Windows.
                shell: process.platform === "win32",
            },
            (err, stdout, stderr) =>
                err ? reject(new Error((stderr || err.message).trim())) : resolve(stdout),
        );
    });
}

function azEnv(): NodeJS.ProcessEnv {
    return { ...process.env, AZURE_CONFIG_DIR: sqlAppsAzureConfigDir() };
}

/** Who the SQL Apps Azure CLI profile is signed in as, in the subscription; undefined if not. */
export async function azureCliUserFor(subscriptionId: string): Promise<string | undefined> {
    try {
        const out = await run("az", ["account", "list", "--all", "-o", "json"], azEnv(), 60_000);
        const accounts = JSON.parse(out || "[]") as {
            id: string;
            user?: { name?: string };
        }[];
        return accounts.find((a) => a.id === subscriptionId)?.user?.name;
    } catch {
        return undefined;
    }
}

/**
 * On Windows, `az login` signs in through the Windows account broker by default, which can pick
 * the account signed in to Windows without asking. SQL Apps' profile turns the broker off, so
 * `az login` opens the browser and the user picks the account. The setting stays in the profile,
 * so later az calls read tokens from the same place.
 */
async function useBrowserSignIn(): Promise<void> {
    if (process.platform !== "win32") {
        return;
    }
    // Written directly: `az config set` takes about 3 s before the browser opens.
    const file = path.join(sqlAppsAzureConfigDir(), "config");
    try {
        let text = "";
        try {
            text = await fs.readFile(file, "utf8");
        } catch {
            // No config yet.
        }
        await fs.mkdir(path.dirname(file), { recursive: true });
        await fs.writeFile(file, withBrokerOff(text));
    } catch {
        // Unwritable profile: az signs in with its default.
    }
}

/** The az config file text (INI) with `[core] enable_broker_on_windows = false`. */
export function withBrokerOff(text: string): string {
    const setting = "enable_broker_on_windows = false";
    const existing = /^[ \t]*enable_broker_on_windows[ \t]*[=:].*$/im;
    if (existing.test(text)) {
        return text.replace(existing, setting);
    }
    const core = /^\[core\][ \t]*$/im;
    if (core.test(text)) {
        return text.replace(core, (header) => `${header}\n${setting}`);
    }
    const prefix = text.length === 0 || text.endsWith("\n") ? text : `${text}\n`;
    return `${prefix}${prefix ? "\n" : ""}[core]\n${setting}\n`;
}

/**
 * True when the extension runs on another machine than the user's browser (Codespaces, a dev
 * container, SSH, a tunnel). There `az login` cannot get the browser's answer, so it signs in with
 * a device code instead. WSL is left out: its browser sign-in works.
 */
export function useDeviceCodeSignIn(remoteName: string | undefined): boolean {
    return remoteName !== undefined && remoteName !== "wsl";
}

/** The page and code from `az login --use-device-code`, once it has printed them. */
export function deviceCodePrompt(text: string): { url: string; code: string } | undefined {
    const match = /open the page (\S+) and enter the code (\S+)/i.exec(text);
    return match ? { url: match[1], code: match[2] } : undefined;
}

/** Shows the device code, with a button that copies it and opens the sign-in page. */
async function showDeviceCode(prompt: { url: string; code: string }): Promise<void> {
    const choice = await vscode.window.showInformationMessage(
        Loc.azureCliDeviceCode(prompt.code),
        Loc.azureCliCopyCodeAndOpen,
    );
    if (choice === Loc.azureCliCopyCodeAndOpen) {
        await vscode.env.clipboard.writeText(prompt.code);
        await vscode.env.openExternal(vscode.Uri.parse(prompt.url));
    }
}

/**
 * Signs the SQL Apps Azure CLI profile in to the tenant. `az login` opens the account picker in
 * the browser (or shows a device code, see useDeviceCodeSignIn) and returns when the user
 * finishes; cancel stops it.
 */
export async function signInAzureCli(
    tenantId: string | undefined,
    token: vscode.CancellationToken,
): Promise<void> {
    await useBrowserSignIn();
    if (token.isCancellationRequested) {
        throw new vscode.CancellationError();
    }
    const deviceCode = useDeviceCodeSignIn(vscode.env.remoteName);
    return new Promise((resolve, reject) => {
        const proc = spawn(
            "az",
            [
                "login",
                ...(tenantId ? ["--tenant", tenantId] : []),
                ...(deviceCode ? ["--use-device-code"] : []),
                "--only-show-errors",
                "-o",
                "none",
            ],
            {
                env: azEnv(),
                shell: process.platform === "win32",
                windowsHide: true,
            },
        );
        let stderr = "";
        let codeShown = false;
        proc.stderr?.on("data", (d: Buffer) => {
            stderr += d.toString();
            const prompt = deviceCode && !codeShown ? deviceCodePrompt(stderr) : undefined;
            if (prompt) {
                codeShown = true;
                void showDeviceCode(prompt);
            }
        });
        const cancel = token.onCancellationRequested(() => proc.kill());
        proc.on("error", (err) => {
            cancel.dispose();
            reject(err);
        });
        proc.on("close", (code) => {
            cancel.dispose();
            if (token.isCancellationRequested) {
                reject(new vscode.CancellationError());
            } else if (code === 0) {
                resolve();
            } else {
                reject(new Error(stderr.trim() || `az login exited with code ${code}.`));
            }
        });
    });
}

/**
 * Before an online action (delete, stop, start): checks that SQL Apps' Azure CLI profile can reach
 * the app's subscription, and offers to sign it in. Returns false when the user does not.
 */
export async function ensureAzureCliFor(
    online: { tenantId?: string; subscriptionId?: string },
    prompt: string,
    signInLabel: string,
    progressTitle: string,
): Promise<boolean> {
    const signedIn = async () => {
        if (online.subscriptionId) {
            return (await azureCliUserFor(online.subscriptionId)) !== undefined;
        }
        try {
            await run("az", ["account", "show", "-o", "none"], azEnv(), 60_000);
            return true;
        } catch {
            return false;
        }
    };
    if (!(await signedIn())) {
        const choice = await vscode.window.showInformationMessage(
            prompt,
            { modal: true },
            signInLabel,
        );
        if (choice !== signInLabel) {
            return false;
        }
        try {
            await vscode.window.withProgress(
                {
                    location: vscode.ProgressLocation.Notification,
                    title: progressTitle,
                    cancellable: true,
                },
                (_, token) => signInAzureCli(online.tenantId, token),
            );
        } catch (err) {
            if (!(err instanceof vscode.CancellationError)) {
                void vscode.window.showErrorMessage(
                    err instanceof Error ? err.message : String(err),
                );
            }
            return false;
        }
    }
    if (online.subscriptionId) {
        await selectAzureCliSubscription(online.subscriptionId);
    }
    return true;
}

/** Makes the subscription the profile's current one, which deploys use. */
export async function selectAzureCliSubscription(subscriptionId: string): Promise<void> {
    await run("az", ["account", "set", "--subscription", subscriptionId], azEnv(), 60_000);
}

/** The tenant the Rayfin CLI is signed in to, or undefined. */
export async function rayfinTenant(cwd: string): Promise<string | undefined> {
    try {
        const out = await new Promise<string>((resolve, reject) =>
            execFile(
                "rayfin",
                ["login", "status", "--json"],
                { cwd, timeout: 60_000, windowsHide: true, shell: process.platform === "win32" },
                (err, stdout) => (err ? reject(err) : resolve(stdout)),
            ),
        );
        const line = out
            .split(/\r?\n/)
            .reverse()
            .find((l) => l.trim().startsWith("{"));
        const status = JSON.parse(line ?? "{}") as { status?: string; tenant?: string };
        return status.status === "ok" ? status.tenant : undefined;
    } catch {
        return undefined;
    }
}

/**
 * Signs the Rayfin CLI in to the tenant (its account picker opens in the browser). Codespaces and
 * dev containers have no OS keychain, so on Linux Rayfin may keep its tokens in a file when the
 * keychain is missing.
 */
export function signInRayfin(
    tenantId: string,
    cwd: string,
    token: vscode.CancellationToken,
): Promise<void> {
    const args = ["login", "--tenant", tenantId];
    if (process.platform === "linux") {
        args.push("--encryption-fallback-enabled");
    }
    return new Promise((resolve, reject) => {
        const proc = spawn("rayfin", args, {
            cwd,
            shell: process.platform === "win32",
            windowsHide: true,
        });
        let output = "";
        proc.stdout?.on("data", (d: Buffer) => (output += d.toString()));
        proc.stderr?.on("data", (d: Buffer) => (output += d.toString()));
        const cancel = token.onCancellationRequested(() => proc.kill());
        proc.on("error", (err) => {
            cancel.dispose();
            reject(err);
        });
        proc.on("close", (code) => {
            cancel.dispose();
            if (token.isCancellationRequested) {
                reject(new vscode.CancellationError());
            } else if (code === 0) {
                resolve();
            } else {
                reject(
                    new Error(
                        output.trim().slice(-500) || `rayfin login exited with code ${code}.`,
                    ),
                );
            }
        });
    });
}

/** A resource group name for a new deploy, like sql-apps makes: rg-sqlapps-<app>-<suffix>. */
export function newResourceGroupName(appName: string): string {
    const workload = appName
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "")
        .slice(0, 8);
    const suffix = Math.random().toString(16).slice(2, 8);
    return `rg-sqlapps-${workload || "app"}-${suffix}`;
}

/** The settings are complete enough to deploy. */
export function deploySettingsComplete(
    settings: Partial<SqlAppDeploySettings> | undefined,
    fabric: boolean,
): settings is SqlAppDeploySettings {
    if (!settings?.accountId || !settings.tenantId) {
        return false;
    }
    return fabric ? true : Boolean(settings.subscriptionId && settings.resourceGroup);
}
