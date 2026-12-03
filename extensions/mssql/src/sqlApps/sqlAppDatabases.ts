/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { execFile } from "child_process";
import * as crypto from "crypto";
import * as path from "path";
import * as vscode from "vscode";
import {
    LOCAL_SQL_CONTAINER_NAME,
    LocalSqlCredentials,
    readActiveRayfinDeployment,
    readSqlAppConfig,
    SqlAppConfig,
    writeSqlAppConfig,
} from "sql-apps";

import { VsCodeAzureHelper } from "../connectionconfig/azureHelpers";
import { Fabric as FabricLoc, SqlApps as Loc } from "../constants/locConstants";
import { FabricHelper } from "../fabric/fabricHelper";
import { ConnectionProfile } from "../models/connectionProfile";
import { IConnectionProfile } from "../models/interfaces";
import { AuthenticationType } from "../sharedInterfaces/connectionDialog";
import { ISqlDbArtifact } from "../sharedInterfaces/fabric";

/*
 * Connection profiles for an app's databases, so Object Explorer can show them in the Apps tree.
 * The profiles are never saved: they do not show in the Connections view.
 */

export type SqlAppDatabaseKind = "local" | "cloud";

export function sqlAppProfileId(appDir: string, kind: SqlAppDatabaseKind): string {
    const resolved = path.resolve(appDir);
    const key = process.platform === "win32" ? resolved.toLowerCase() : resolved;
    const hash = crypto.createHash("sha256").update(key).digest("hex").slice(0, 16);
    return `sqlapps-${kind}-${hash}`;
}

/** Fabric apps have no local database: their local run uses a Fabric development backend. */
export function hasLocalDatabase(config: Pick<SqlAppConfig, "stack">): boolean {
    return config.stack !== "fabric-rayfin";
}

/**
 * The app's database in the local SQL container. Undefined for Fabric apps, and before the
 * container was ever set up. The container name makes Object Explorer start the container when
 * the database is opened.
 */
export function localDatabaseProfile(
    appDir: string,
    config: SqlAppConfig,
    creds: LocalSqlCredentials | undefined,
): ConnectionProfile | undefined {
    if (!hasLocalDatabase(config) || !creds) {
        return undefined;
    }
    const profile = new ConnectionProfile();
    Object.assign(profile, {
        id: sqlAppProfileId(appDir, "local"),
        profileName: config.name,
        server: `localhost,${creds.port}`,
        database: config.databaseName,
        authenticationType: AuthenticationType.SqlLogin,
        user: "sa",
        password: creds.saPassword,
        savePassword: false,
        emptyPasswordInput: false,
        trustServerCertificate: true,
        containerName: LOCAL_SQL_CONTAINER_NAME,
    } satisfies Partial<ConnectionProfile>);
    return profile;
}

/** Where the online database is, without signing in. Undefined when the app is not online. */
export interface SqlAppCloudDatabaseRef {
    kind: "azure" | "fabric";
    /** Changes when the database changes, e.g. after a delete and a new deploy. */
    key: string;
}

export function cloudDatabaseRef(
    appDir: string,
    config: SqlAppConfig,
): SqlAppCloudDatabaseRef | undefined {
    const online = config.online;
    if (!online) {
        return undefined;
    }
    if (online.host === "fabric-rayfin") {
        const workspaceId =
            online.fabricWorkspaceId ?? readActiveRayfinDeployment(appDir)?.fabricWorkspaceId;
        return workspaceId
            ? { kind: "fabric", key: `${workspaceId}/${online.fabricItemId}` }
            : undefined;
    }
    return online.sqlServerFqdn
        ? { kind: "azure", key: `${online.sqlServerFqdn}/${config.databaseName}` }
        : undefined;
}

/**
 * The online database: Azure SQL for Azure hosts, the SQL database child item for Fabric.
 * Signs in with the user's VS Code account (Microsoft Entra ID).
 */
export async function cloudDatabaseProfile(
    appDir: string,
    config: SqlAppConfig,
): Promise<ConnectionProfile | undefined> {
    const ref = cloudDatabaseRef(appDir, config);
    if (!ref) {
        return undefined;
    }
    return ref.kind === "fabric"
        ? fabricDatabaseProfile(appDir, config)
        : azureDatabaseProfile(appDir, config);
}

async function azureDatabaseProfile(
    appDir: string,
    config: SqlAppConfig,
): Promise<ConnectionProfile> {
    const online = config.online!;
    // The deploy made its Azure CLI user the server's Entra admin; older deploys did not record
    // who that was, so ask the Azure CLI.
    const admin =
        online.sqlAdminUpn && online.tenantId
            ? { upn: online.sqlAdminUpn, tenantId: online.tenantId }
            : await azureCliUser();
    const account = await pickEntraAccount(admin?.upn, admin?.tenantId);
    return entraProfile(appDir, config, {
        server: online.sqlServerFqdn!,
        database: config.databaseName,
        tenantId: admin?.tenantId,
        account,
        fallbackLabel: admin?.upn,
    });
}

/** The Fabric data app's SQL database: a child item with the app item's name. */
async function findFabricSqlDatabase(
    appDir: string,
    config: SqlAppConfig,
): Promise<{ id: string; serverFqdn: string; databaseName: string }> {
    const online = config.online!;
    const deployment = readActiveRayfinDeployment(appDir);
    const workspaceId = online.fabricWorkspaceId ?? deployment?.fabricWorkspaceId;
    const tenantId = online.fabricTenantId ?? deployment?.fabricTenantId;
    const itemName = deployment?.itemName ?? config.name;
    const response = await FabricHelper.fetchFromFabric<{ value: ISqlDbArtifact[] }>(
        `workspaces/${workspaceId}/sqlDatabases`,
        FabricLoc.listingSqlDatabasesForWorkspace(workspaceId!),
        tenantId,
    );
    const database = response.value.find(
        (db) => db.displayName.toLowerCase() === itemName.toLowerCase(),
    );
    if (!database) {
        throw new Error(Loc.fabricDatabaseNotFound(itemName));
    }
    return {
        id: database.id,
        serverFqdn: database.properties.serverFqdn,
        databaseName: database.properties.databaseName,
    };
}

/**
 * After a Fabric deploy: saves the SQL database's identity in sqlapp.json, so the Apps tree opens
 * it without asking Fabric each time.
 */
export async function rememberFabricSqlDatabase(appDir: string): Promise<void> {
    const config = readSqlAppConfig(appDir);
    if (config.online?.host !== "fabric-rayfin" || config.online.fabricSqlServerFqdn) {
        return;
    }
    const database = await findFabricSqlDatabase(appDir, config);
    const latest = readSqlAppConfig(appDir);
    if (latest.online) {
        latest.online = {
            ...latest.online,
            fabricSqlDatabaseId: database.id,
            fabricSqlServerFqdn: database.serverFqdn,
            fabricSqlDatabaseName: database.databaseName,
        };
        writeSqlAppConfig(appDir, latest);
    }
}

async function fabricDatabaseProfile(
    appDir: string,
    config: SqlAppConfig,
): Promise<ConnectionProfile> {
    const online = config.online!;
    const tenantId = online.fabricTenantId ?? readActiveRayfinDeployment(appDir)?.fabricTenantId;
    // Saved at deploy; apps deployed before that are looked up.
    const database =
        online.fabricSqlServerFqdn && online.fabricSqlDatabaseName
            ? {
                  id: online.fabricSqlDatabaseId,
                  serverFqdn: online.fabricSqlServerFqdn,
                  databaseName: online.fabricSqlDatabaseName,
              }
            : await findFabricSqlDatabase(appDir, config);
    const account = await pickEntraAccount(undefined, tenantId);
    const profile = entraProfile(appDir, config, {
        server: database.serverFqdn,
        database: database.databaseName,
        tenantId,
        account,
    });
    if (database.id) {
        (profile as IConnectionProfile).resourceId = database.id;
    }
    return profile;
}

function entraProfile(
    appDir: string,
    config: SqlAppConfig,
    target: {
        server: string;
        database: string;
        tenantId?: string;
        account?: vscode.AuthenticationSessionAccountInformation;
        /** Used to find the account when it is not signed in to VS Code yet. */
        fallbackLabel?: string;
    },
): ConnectionProfile {
    const label = target.account?.label ?? target.fallbackLabel;
    const profile = new ConnectionProfile();
    Object.assign(profile, {
        id: sqlAppProfileId(appDir, "cloud"),
        profileName: config.name,
        server: target.server,
        database: target.database,
        authenticationType: AuthenticationType.AzureMFA,
        accountId: target.account?.id,
        tenantId: target.tenantId,
        user: label,
        email: label,
        password: "",
        savePassword: false,
        emptyPasswordInput: true,
        encrypt: "Mandatory",
        trustServerCertificate: false,
    } satisfies Partial<ConnectionProfile>);
    return profile;
}

/**
 * The VS Code Microsoft account to sign in with: the one named, else one in the tenant, else the
 * only one. Undefined when none fits; connecting then asks the user to sign in.
 */
async function pickEntraAccount(
    label: string | undefined,
    tenantId: string | undefined,
): Promise<vscode.AuthenticationSessionAccountInformation | undefined> {
    let accounts: vscode.AuthenticationSessionAccountInformation[];
    try {
        accounts = await VsCodeAzureHelper.getAccounts(false);
    } catch {
        return undefined;
    }
    if (label) {
        const named = accounts.find((a) => a.label.toLowerCase() === label.toLowerCase());
        if (named) {
            return named;
        }
    }
    if (tenantId) {
        for (const account of accounts) {
            const tenants = await VsCodeAzureHelper.getTenantsForAccount(account);
            if (tenants.some((t) => t.tenantId === tenantId)) {
                return account;
            }
        }
    }
    return accounts.length === 1 ? accounts[0] : undefined;
}

/** The Azure CLI's signed-in user, which is who sql-apps deployed as. */
function azureCliUser(): Promise<{ upn: string; tenantId: string } | undefined> {
    return new Promise((resolve) => {
        execFile(
            "az",
            ["account", "show", "-o", "json"],
            { timeout: 20_000, windowsHide: true, shell: process.platform === "win32" },
            (err, stdout) => {
                if (err) {
                    resolve(undefined);
                    return;
                }
                try {
                    const account = JSON.parse(stdout) as {
                        tenantId?: string;
                        user?: { name?: string; type?: string };
                    };
                    resolve(
                        account.user?.type === "user" && account.user.name && account.tenantId
                            ? { upn: account.user.name, tenantId: account.tenantId }
                            : undefined,
                    );
                } catch {
                    resolve(undefined);
                }
            },
        );
    });
}
