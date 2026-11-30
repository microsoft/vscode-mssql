/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Entra ID sign-in for deployed SQL apps.
 *
 * Each deployed app gets its own single-tenant app registration. Its service principal has
 * "assignment required" turned on, so Entra itself refuses a sign-in token to anyone who is not
 * assigned. The deploying user is assigned by default. `sqlapps access add/remove` change those
 * assignments (users or groups); people can also manage them in the Entra portal under
 * Enterprise applications > Users and groups.
 *
 * The app registration has no client secret. The hosting platform signs in to Entra with the
 * app's user-assigned managed identity through a federated identity credential.
 */

import { getAzAccessToken } from "./azToken";

const GRAPH = "https://graph.microsoft.com/v1.0";
/** The implicit "Default Access" app role every service principal has. */
const DEFAULT_APP_ROLE_ID = "00000000-0000-0000-0000-000000000000";

export interface EntraAppRegistration {
    appId: string;
    appObjectId: string;
    servicePrincipalId: string;
}

export interface AccessEntry {
    assignmentId: string;
    principalId: string;
    principalType: string;
    displayName: string;
}

async function graph<T>(
    method: string,
    pathAndQuery: string,
    body?: unknown,
    extraHeaders: Record<string, string> = {},
    tenantId?: string,
): Promise<{ status: number; json: T | undefined; text: string }> {
    const token = await getAzAccessToken("https://graph.microsoft.com", tenantId);
    const res = await fetch(`${GRAPH}${pathAndQuery}`, {
        method,
        headers: {
            Authorization: `Bearer ${token}`,
            ...(body === undefined ? {} : { "Content-Type": "application/json" }),
            ...extraHeaders,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    let json: T | undefined;
    try {
        json = text ? (JSON.parse(text) as T) : undefined;
    } catch {
        json = undefined;
    }
    return { status: res.status, json, text };
}

async function graphOk<T>(
    method: string,
    pathAndQuery: string,
    body?: unknown,
    tenantId?: string,
): Promise<T> {
    const res = await graph<T>(method, pathAndQuery, body, {}, tenantId);
    if (res.status >= 400) {
        throw new Error(
            `Microsoft Graph ${method} ${pathAndQuery} failed (${res.status}): ${res.text}`,
        );
    }
    return res.json as T;
}

/** Retries a Graph call through directory replication delays (new objects can 404 for a few seconds). */
async function withReplicationRetry<T>(fn: () => Promise<T>, attempts = 10): Promise<T> {
    let lastErr: unknown;
    for (let i = 0; i < attempts; i++) {
        try {
            return await fn();
        } catch (err) {
            lastErr = err;
            await new Promise((r) => setTimeout(r, 3000));
        }
    }
    throw lastErr;
}

/**
 * Creates the per-app registration, its service principal (assignment required), a federated
 * credential that trusts the managed identity, and assigns the deploying user.
 */
export async function createAppRegistration(options: {
    displayName: string;
    tenantId: string;
    redirectUris: string[];
    managedIdentityPrincipalId: string;
    ownerObjectId: string;
}): Promise<EntraAppRegistration> {
    const app = await graphOk<{ id: string; appId: string }>("POST", "/applications", {
        displayName: options.displayName,
        signInAudience: "AzureADMyOrg",
        notes: "Created by sqlapps for visitor sign-in. Deleted by `sqlapps delete-online`.",
        web: {
            redirectUris: options.redirectUris,
            implicitGrantSettings: { enableIdTokenIssuance: true },
        },
    });

    await withReplicationRetry(() =>
        graphOk("POST", `/applications/${app.id}/federatedIdentityCredentials`, {
            name: "sqlapps-managed-identity",
            issuer: `https://login.microsoftonline.com/${options.tenantId}/v2.0`,
            subject: options.managedIdentityPrincipalId,
            audiences: ["api://AzureADTokenExchange"],
            description: "Lets the app's managed identity sign in as this app (no client secret).",
        }),
    );

    const sp = await withReplicationRetry(() =>
        graphOk<{ id: string }>("POST", "/servicePrincipals", {
            appId: app.appId,
            appRoleAssignmentRequired: true,
            tags: ["WindowsAzureActiveDirectoryIntegratedApp"],
        }),
    );

    await withReplicationRetry(() => assignPrincipal(sp.id, options.ownerObjectId));

    return { appId: app.appId, appObjectId: app.id, servicePrincipalId: sp.id };
}

export async function deleteAppRegistration(appObjectId: string): Promise<void> {
    const res = await graph("DELETE", `/applications/${appObjectId}`);
    if (res.status >= 400 && res.status !== 404) {
        throw new Error(
            `Failed to delete app registration ${appObjectId} (${res.status}): ${res.text}`,
        );
    }
}

async function assignPrincipal(servicePrincipalId: string, principalId: string): Promise<void> {
    const res = await graph("POST", `/servicePrincipals/${servicePrincipalId}/appRoleAssignedTo`, {
        principalId,
        resourceId: servicePrincipalId,
        appRoleId: DEFAULT_APP_ROLE_ID,
    });
    // 400 "Permission being assigned already exists" is fine (idempotent add).
    if (res.status >= 400 && !/already exists/i.test(res.text)) {
        throw new Error(`Failed to grant access (${res.status}): ${res.text}`);
    }
}

/**
 * Resolves a user (UPN, email, or object ID) or a group (`group:<name or object ID>`) in the
 * current tenant (or `tenantId`) to an object ID.
 */
export async function resolvePrincipal(
    who: string,
    tenantId?: string,
): Promise<{ id: string; type: "User" | "Group"; displayName: string }> {
    const value = who.trim();
    const quoted = value.replace(/'/g, "''");
    if (/^group:/i.test(value)) {
        const name = value.slice(6).trim();
        const direct = await graph<{ id: string; displayName: string }>(
            "GET",
            `/groups/${encodeURIComponent(name)}`,
            undefined,
            {},
            tenantId,
        );
        if (direct.status === 200 && direct.json) {
            return { id: direct.json.id, type: "Group", displayName: direct.json.displayName };
        }
        const found = await graphOk<{ value: { id: string; displayName: string }[] }>(
            "GET",
            `/groups?$filter=displayName eq '${name.replace(/'/g, "''")}'&$select=id,displayName`,
            undefined,
            tenantId,
        );
        if (found.value.length !== 1) {
            throw new Error(
                found.value.length === 0
                    ? `No group named "${name}" in this tenant.`
                    : `More than one group is named "${name}"; use its object ID.`,
            );
        }
        return { id: found.value[0].id, type: "Group", displayName: found.value[0].displayName };
    }

    const direct = await graph<{ id: string; displayName: string }>(
        "GET",
        `/users/${encodeURIComponent(value)}?$select=id,displayName`,
        undefined,
        {},
        tenantId,
    );
    if (direct.status === 200 && direct.json) {
        return { id: direct.json.id, type: "User", displayName: direct.json.displayName };
    }
    // Guests (for example personal Microsoft accounts) have a #EXT# UPN; match on mail instead.
    const byMail = await graph<{ value: { id: string; displayName: string }[] }>(
        "GET",
        `/users?$filter=mail eq '${quoted}' or otherMails/any(m:m eq '${quoted}')&$count=true&$select=id,displayName`,
        undefined,
        { ConsistencyLevel: "eventual" },
        tenantId,
    );
    const matches = byMail.json?.value ?? [];
    if (matches.length === 1) {
        return { id: matches[0].id, type: "User", displayName: matches[0].displayName };
    }
    throw new Error(
        matches.length === 0
            ? `No user "${value}" in this tenant. People outside the tenant must be invited as guests first (Entra admin center > Users > Invite external user).`
            : `More than one user matches "${value}"; use their object ID.`,
    );
}

export async function listAccess(servicePrincipalId: string): Promise<AccessEntry[]> {
    const res = await graphOk<{
        value: {
            id: string;
            principalId: string;
            principalType: string;
            principalDisplayName: string;
        }[];
    }>("GET", `/servicePrincipals/${servicePrincipalId}/appRoleAssignedTo`);
    return res.value.map((a) => ({
        assignmentId: a.id,
        principalId: a.principalId,
        principalType: a.principalType,
        displayName: a.principalDisplayName,
    }));
}

export async function grantAccess(servicePrincipalId: string, who: string): Promise<AccessEntry> {
    const principal = await resolvePrincipal(who);
    await assignPrincipal(servicePrincipalId, principal.id);
    const entry = (await listAccess(servicePrincipalId)).find(
        (a) => a.principalId === principal.id,
    );
    return (
        entry ?? {
            assignmentId: "",
            principalId: principal.id,
            principalType: principal.type,
            displayName: principal.displayName,
        }
    );
}

export async function revokeAccess(
    servicePrincipalId: string,
    who: string,
): Promise<AccessEntry | undefined> {
    const principal = await resolvePrincipal(who);
    const entry = (await listAccess(servicePrincipalId)).find(
        (a) => a.principalId === principal.id,
    );
    if (!entry) {
        return undefined;
    }
    await graphOk(
        "DELETE",
        `/servicePrincipals/${servicePrincipalId}/appRoleAssignedTo/${entry.assignmentId}`,
    );
    return entry;
}
