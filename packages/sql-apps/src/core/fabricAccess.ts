/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Fabric (Rayfin) deployment metadata, item deletion, and who-can-use-the-app.
 *
 * Fabric enforces sign-in on Rayfin apps itself (static assets are "protected"). People get access
 * to a Rayfin app through the workspace: every workspace member can run and interact with its apps.
 * `sqlapps access` therefore manages workspace roles (it adds people as Viewer). A personal
 * "My workspace" has no members, so apps there are shared from the Fabric portal instead.
 */

import * as fs from "node:fs";
import * as path from "node:path";
import { getAzAccessToken } from "./azToken";
import { resolvePrincipal } from "./entraAccess";

const FABRIC_API = "https://api.fabric.microsoft.com/v1";
const FABRIC_RESOURCE = "https://api.fabric.microsoft.com";

export interface RayfinDeploymentRecord {
    fabricItemId?: string;
    itemName?: string;
    fabricApiUrl?: string;
    fabricWorkspaceId?: string;
    fabricTenantId?: string;
    hostingUrl?: string;
    fabricDeepLink?: string;
}

/** Reads the active deployment that `rayfin up` records in rayfin/.deployments.json. */
export function readActiveRayfinDeployment(appDir: string): RayfinDeploymentRecord | undefined {
    const file = path.join(appDir, "rayfin", ".deployments.json");
    if (!fs.existsSync(file)) {
        return undefined;
    }
    const doc = JSON.parse(fs.readFileSync(file, "utf8")) as {
        deployments?: Record<string, RayfinDeploymentRecord>;
        active?: string;
    };
    if (!doc.deployments) {
        return undefined;
    }
    return (doc.active && doc.deployments[doc.active]) || Object.values(doc.deployments)[0];
}

async function fabric<T>(
    tenantId: string | undefined,
    method: string,
    pathAndQuery: string,
    body?: unknown,
): Promise<{ status: number; json: T | undefined; text: string }> {
    const token = await getAzAccessToken(FABRIC_RESOURCE, tenantId);
    const res = await fetch(`${FABRIC_API}${pathAndQuery}`, {
        method,
        headers: {
            Authorization: `Bearer ${token}`,
            ...(body === undefined ? {} : { "Content-Type": "application/json" }),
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

async function fabricOk<T>(
    tenantId: string | undefined,
    method: string,
    pathAndQuery: string,
    body?: unknown,
): Promise<T> {
    const res = await fabric<T>(tenantId, method, pathAndQuery, body);
    if (res.status >= 400) {
        throw new Error(`Fabric ${method} ${pathAndQuery} failed (${res.status}): ${res.text}`);
    }
    return res.json as T;
}

export async function deleteFabricItem(
    tenantId: string | undefined,
    workspaceId: string,
    itemId: string,
): Promise<void> {
    const res = await fabric(tenantId, "DELETE", `/workspaces/${workspaceId}/items/${itemId}`);
    if (res.status >= 400 && res.status !== 404) {
        throw new Error(`Failed to delete Fabric item ${itemId} (${res.status}): ${res.text}`);
    }
}

/**
 * Deletes the workspace `rayfin dev` created for this app (named `<app>-<yyyymmdd>-<time>-<hex>`),
 * but only when nothing is left in it. Returns the deleted workspace name, if any.
 */
export async function deleteAutoCreatedWorkspace(
    tenantId: string | undefined,
    workspaceId: string,
    appName: string,
): Promise<string | undefined> {
    const ws = await fabric<{ displayName: string; type: string }>(
        tenantId,
        "GET",
        `/workspaces/${workspaceId}`,
    );
    const name = ws.json?.displayName;
    const escaped = appName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (
        ws.status !== 200 ||
        ws.json?.type !== "Workspace" ||
        !name ||
        !new RegExp(`^${escaped}-\\d{8}-\\d+-[0-9a-f]{8}$`).test(name)
    ) {
        return undefined;
    }
    // Child items (SQL database, endpoint) can take a moment to disappear after the backend.
    for (let i = 0; i < 12; i++) {
        const items = await fabricOk<{ value: unknown[] }>(
            tenantId,
            "GET",
            `/workspaces/${workspaceId}/items`,
        );
        if (items.value.length === 0) {
            await fabricOk(tenantId, "DELETE", `/workspaces/${workspaceId}`);
            return name;
        }
        await new Promise((r) => setTimeout(r, 5000));
    }
    return undefined;
}

export interface FabricAccessEntry {
    assignmentId: string;
    principalId: string;
    principalType: string;
    displayName: string;
    role: string;
}

async function assertSharedWorkspace(
    tenantId: string | undefined,
    workspaceId: string,
    portalUrl?: string,
) {
    // GET /workspaces/{id} returns 404 for a personal "My workspace", so classify via the list.
    const direct = await fabric<{ type: string }>(tenantId, "GET", `/workspaces/${workspaceId}`);
    let type = direct.status === 200 ? direct.json?.type : undefined;
    if (!type) {
        const list = await fabricOk<{ value: { id: string; type: string }[] }>(
            tenantId,
            "GET",
            "/workspaces",
        );
        type = list.value.find((w) => w.id === workspaceId)?.type;
        if (!type) {
            throw new Error(
                `Fabric workspace ${workspaceId} was not found or you have no access to it.`,
            );
        }
    }
    if (type === "Personal") {
        throw new Error(
            `This app is in your personal "My workspace", which cannot have members. ` +
                `Share the app from the Fabric portal${portalUrl ? ` (${portalUrl})` : ""}, or deploy to a shared workspace with \`sqlapps deploy --host fabric-rayfin --workspace <name>\`.`,
        );
    }
}

export async function listFabricAccess(
    tenantId: string | undefined,
    workspaceId: string,
    portalUrl?: string,
): Promise<FabricAccessEntry[]> {
    await assertSharedWorkspace(tenantId, workspaceId, portalUrl);
    const res = await fabricOk<{
        value: {
            id: string;
            role: string;
            principal: { id: string; type: string; displayName: string };
        }[];
    }>(tenantId, "GET", `/workspaces/${workspaceId}/roleAssignments`);
    return res.value.map((a) => ({
        assignmentId: a.id,
        principalId: a.principal.id,
        principalType: a.principal.type,
        displayName: a.principal.displayName,
        role: a.role,
    }));
}

/** Adds a user or group as a workspace Viewer, which lets them run the workspace's apps. */
export async function grantFabricAccess(
    tenantId: string | undefined,
    workspaceId: string,
    who: string,
    portalUrl?: string,
): Promise<FabricAccessEntry> {
    await assertSharedWorkspace(tenantId, workspaceId, portalUrl);
    const principal = await resolvePrincipal(who, tenantId);
    const existing = (await listFabricAccess(tenantId, workspaceId, portalUrl)).find(
        (a) => a.principalId === principal.id,
    );
    if (existing) {
        return existing;
    }
    await fabricOk(tenantId, "POST", `/workspaces/${workspaceId}/roleAssignments`, {
        principal: { id: principal.id, type: principal.type },
        role: "Viewer",
    });
    return {
        assignmentId: principal.id,
        principalId: principal.id,
        principalType: principal.type,
        displayName: principal.displayName,
        role: "Viewer",
    };
}

/** Removes a Viewer. Higher roles (Member, Contributor, Admin) are left alone on purpose. */
export async function revokeFabricAccess(
    tenantId: string | undefined,
    workspaceId: string,
    who: string,
    portalUrl?: string,
): Promise<FabricAccessEntry | undefined> {
    const principal = await resolvePrincipal(who, tenantId);
    const entry = (await listFabricAccess(tenantId, workspaceId, portalUrl)).find(
        (a) => a.principalId === principal.id,
    );
    if (!entry) {
        return undefined;
    }
    if (entry.role !== "Viewer") {
        throw new Error(
            `${entry.displayName} is a workspace ${entry.role}; sqlapps only removes Viewers. Change their role in the Fabric portal.`,
        );
    }
    await fabricOk(
        tenantId,
        "DELETE",
        `/workspaces/${workspaceId}/roleAssignments/${entry.assignmentId}`,
    );
    return entry;
}
