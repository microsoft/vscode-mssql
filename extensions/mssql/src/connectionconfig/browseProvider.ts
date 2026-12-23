/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as LocalizedConstants from "../constants/locConstants";
import * as vscode from "vscode";
import { AzureSubscription } from "@microsoft/vscode-azext-azureauth";
import {
    configSelectedAzureSubscriptions,
    configSelectedFabricWorkspaces,
} from "../constants/constants";
import {
    BrowseCollection,
    BrowseCollectionContentsResult,
    BrowseCollectionsResult,
    BrowseMode,
    ConnectionInputMode,
} from "../sharedInterfaces/connectionDialog";
import { SqlArtifactTypes, SqlDbInfo } from "../sharedInterfaces/fabric";
import { ActivityStatus, TelemetryActions, TelemetryViews } from "../sharedInterfaces/telemetry";

import { FabricHelper } from "../fabric/fabricHelper";
import { VsCodeAzureHelper } from "./azureHelpers";
import { ILogger } from "../sharedInterfaces/logger";
import { getCloudId } from "../azure/providerSettings";
import { startActivity } from "extension-toolkit/vscode";
import { getErrorMessage } from "../utils/utils";

/**
 * Common abstraction over Azure Browse and Fabric Browse. Providers hold API caches only; the
 * webview owns the selection and the loaded data.
 */
export abstract class BrowseProvider {
    public abstract readonly inputMode: BrowseMode;
    public abstract readonly favoritesConfigKey: string;

    constructor(protected readonly logger: ILogger) {}

    /** Loads the top-level collections (Azure subscriptions or Fabric workspaces). */
    public abstract loadCollections(
        accountId: string,
        tenantId: string,
    ): Promise<BrowseCollectionsResult>;

    /** Loads the servers or databases in one collection. */
    public abstract loadCollectionContents(
        collection: BrowseCollection,
    ): Promise<BrowseCollectionContentsResult>;

    /** Invalidates any upstream API caches held by this provider. */
    public abstract invalidateCache(): void;

    // #region Favorites

    /**
     * Parses a single config entry into the bare collection ID. Override to handle legacy
     * composite formats.
     */
    protected parseFavoriteEntry(entry: string): string {
        return entry;
    }

    public readFavoritesFromConfig(): string[] {
        const raw = vscode.workspace.getConfiguration().get<string[]>(this.favoritesConfigKey, []);
        return raw.map((e) => this.parseFavoriteEntry(e));
    }

    /** Adds or removes a favorite and returns the new list. */
    public async toggleFavorite(collectionId: string): Promise<string[]> {
        const config = vscode.workspace.getConfiguration();
        const raw = config.get<string[]>(this.favoritesConfigKey, []);
        // Migrate any legacy composite entries to the bare-ID format on write.
        const normalized = raw.map((e) => this.parseFavoriteEntry(e));
        const next = normalized.includes(collectionId)
            ? normalized.filter((id) => id !== collectionId)
            : [...normalized, collectionId];
        await config.update(this.favoritesConfigKey, next, vscode.ConfigurationTarget.Global);
        return next;
    }

    // #endregion
}

// #region Azure

export class AzureBrowseProvider extends BrowseProvider {
    public readonly inputMode = ConnectionInputMode.AzureBrowse as const;
    public readonly favoritesConfigKey = configSelectedAzureSubscriptions;

    /** Cached `AzureSubscription` instances, keyed by subscription ID. */
    private _subscriptionCache: Map<string, AzureSubscription> = new Map();
    /** Subscription IDs per `accountId|tenantId` that has been loaded. */
    private _loadedTenants: Map<string, string[]> = new Map();
    /** The account the latest subscriptions were loaded for; used to reload a missing one. */
    private _lastAccountId: string | undefined;

    public invalidateCache(): void {
        this._subscriptionCache.clear();
        this._loadedTenants.clear();
    }

    /**
     * Strips any legacy `tenantId/` prefix from a favorites entry, returning the bare
     * subscription ID. New entries are written in bare-ID form; existing settings are
     * migrated on read and rewritten the next time the user toggles a favorite.
     */
    protected parseFavoriteEntry(entry: string): string {
        const idx = entry.lastIndexOf("/");
        return idx >= 0 ? entry.substring(idx + 1) : entry;
    }

    public async loadCollections(
        accountId: string,
        tenantId: string,
    ): Promise<BrowseCollectionsResult> {
        const telemActivity = startActivity(
            TelemetryViews.ConnectionDialog,
            TelemetryActions.LoadAzureSubscriptions,
        );

        try {
            const subsForTenant = await this.getTenantSubscriptions(accountId, tenantId);

            this.logger.trace(
                `Loaded ${subsForTenant.length} Azure subscriptions for tenant ${tenantId}`,
            );
            telemActivity.end(ActivityStatus.Succeeded, {
                additionalMeasurements: {
                    subscriptionCount: subsForTenant.length,
                },
            });

            return {
                collections: subsForTenant.map((s) => ({
                    id: s.subscriptionId,
                    displayName: s.name,
                    tenantId: s.tenantId,
                })),
                favoriteIds: this.readFavoritesFromConfig(),
                emptyMessage:
                    subsForTenant.length === 0
                        ? LocalizedConstants.ConnectionDialog.noSubscriptionsFound
                        : undefined,
            };
        } catch (error) {
            this.logger.error(
                `${LocalizedConstants.errorLoadingAzureSubscriptions}: ${getErrorMessage(error)}`,
            );
            telemActivity.endFailed(
                error,
                false, // includeErrorMessage
            );
            return {
                collections: [],
                favoriteIds: this.readFavoritesFromConfig(),
                errorMessage: getErrorMessage(error),
            };
        }
    }

    public async loadCollectionContents(
        subscription: BrowseCollection,
    ): Promise<BrowseCollectionContentsResult> {
        const telemActivity = startActivity(
            TelemetryViews.ConnectionDialog,
            TelemetryActions.LoadAzureDatabases,
        );

        // The cache can be cleared by a sign-in while the webview still shows its subscriptions.
        if (!this._subscriptionCache.has(subscription.id) && this._lastAccountId) {
            try {
                await this.getTenantSubscriptions(this._lastAccountId, subscription.tenantId);
            } catch (error) {
                this.logger.error(`Error loading Azure subscriptions: ${getErrorMessage(error)}`);
            }
        }

        const azSub = this._subscriptionCache.get(subscription.id);
        if (!azSub) {
            telemActivity.endFailed(new Error("Subscription not found in cache"), true);
            return {
                databases: [],
                errorMessage: LocalizedConstants.azureSubscriptionNotFoundInCache,
            };
        }

        try {
            const servers = await VsCodeAzureHelper.fetchServersFromAzure(azSub);
            const databases: SqlDbInfo[] = servers.map((s) => ({
                ...s,
                collectionId: subscription.id,
                collectionName: subscription.displayName,
                tenantId: subscription.tenantId,
            }));
            databases.sort((a, b) =>
                (a.displayName ?? a.server ?? "").localeCompare(b.displayName ?? b.server ?? ""),
            );

            this.logger.trace(
                `Loaded ${servers.length} servers for subscription ${azSub.name} (${azSub.subscriptionId})`,
            );
            telemActivity.end(ActivityStatus.Succeeded, {
                additionalMeasurements: {
                    serverCount: servers.length,
                },
            });

            return { databases };
        } catch (error) {
            const errorMessage = getErrorMessage(error);
            this.logger.error(
                `Error loading servers for Azure subscription ${azSub.name} (${azSub.subscriptionId}): ${errorMessage}`,
            );
            telemActivity.endFailed(
                error,
                true, // includeErrorMessage
                undefined, // errorCode
                undefined, // errorType
                {
                    cloudType: getCloudId(),
                },
            );

            return { databases: [], errorMessage };
        }
    }

    /**
     * Gets the subscriptions of one tenant. Asking for one tenant matters: listing all
     * subscriptions walks every tenant of every account one after another.
     */
    private async getTenantSubscriptions(
        accountId: string,
        tenantId: string,
    ): Promise<AzureSubscription[]> {
        this._lastAccountId = accountId;
        const key = `${accountId}|${tenantId}`;
        const cachedIds = this._loadedTenants.get(key);
        if (cachedIds) {
            return cachedIds.map((id) => this._subscriptionCache.get(id)!).filter(Boolean);
        }

        const account = await VsCodeAzureHelper.getAccountById(accountId);
        if (!account) {
            throw new Error(LocalizedConstants.Azure.accountNotFound(accountId));
        }

        const subscriptions = (
            await VsCodeAzureHelper.getProvider().getSubscriptions({ account, tenantId })
        ).filter((s) => s.tenantId === tenantId);

        for (const subscription of subscriptions) {
            this._subscriptionCache.set(subscription.subscriptionId, subscription);
        }
        this._loadedTenants.set(
            key,
            subscriptions.map((s) => s.subscriptionId),
        );
        return subscriptions;
    }
}

// #endregion

// #region Fabric

export class FabricBrowseProvider extends BrowseProvider {
    public readonly inputMode = ConnectionInputMode.FabricBrowse as const;
    public readonly favoritesConfigKey = configSelectedFabricWorkspaces;

    /** Cached workspace lists keyed by `accountId|tenantId`. */
    private _workspaceCache: Map<string, BrowseCollection[]> = new Map();

    public invalidateCache(): void {
        this._workspaceCache.clear();
    }

    public async loadCollections(
        accountId: string,
        tenantId: string,
    ): Promise<BrowseCollectionsResult> {
        const telemActivity = startActivity(
            TelemetryViews.ConnectionDialog,
            TelemetryActions.LoadFabricWorkspaces,
        );
        const cacheKey = `${accountId}|${tenantId}`;
        const failed = (errorMessage: string): BrowseCollectionsResult => ({
            collections: [],
            favoriteIds: this.readFavoritesFromConfig(),
            errorMessage,
        });

        try {
            let cachedWorkspaces = this._workspaceCache.get(cacheKey);
            if (!cachedWorkspaces) {
                const vscodeAccount = await VsCodeAzureHelper.getAccountById(accountId);
                const tenant = await VsCodeAzureHelper.getTenant(vscodeAccount, tenantId);

                if (!tenant) {
                    this.logger.error(
                        `Failed to get tenant '${tenantId}' for account '${vscodeAccount.label}'.`,
                    );
                    telemActivity.endFailed(
                        new Error(
                            "Failed to get tenant info from VS Code; may have been user-canceled.",
                        ),
                        true, // includeErrorMessage
                    );
                    return failed(
                        LocalizedConstants.Azure.failedToGetTenantForAccount(
                            tenantId,
                            vscodeAccount.label,
                        ),
                    );
                }

                try {
                    const workspaces = await FabricHelper.getFabricWorkspaces(tenant.tenantId);
                    cachedWorkspaces = workspaces.map((w) => ({
                        id: w.id,
                        displayName: w.displayName,
                        tenantId: tenant.tenantId,
                    }));
                    this._workspaceCache.set(cacheKey, cachedWorkspaces);
                } catch (err) {
                    this.logger.error(
                        `Failed to get Fabric workspaces for tenant '${tenant.displayName} (${tenant.tenantId})': ${getErrorMessage(err)}`,
                    );
                    telemActivity.endFailed(
                        new Error("Failed to fetch Fabric workspaces"),
                        true, // includeErrorMessage
                    );
                    return failed(
                        LocalizedConstants.Fabric.failedToGetWorkspacesForTenant(
                            tenant.displayName,
                            tenant.tenantId,
                            getErrorMessage(err),
                        ),
                    );
                }
            }

            this.logger.trace(
                `Loaded ${cachedWorkspaces.length} Fabric workspaces for tenant ${tenantId}`,
            );
            telemActivity.end(ActivityStatus.Succeeded, {
                additionalMeasurements: {
                    workspaceCount: cachedWorkspaces.length,
                },
            });

            return {
                collections: cachedWorkspaces,
                favoriteIds: this.readFavoritesFromConfig(),
                emptyMessage:
                    cachedWorkspaces.length === 0
                        ? LocalizedConstants.ConnectionDialog.noWorkspacesFound
                        : undefined,
            };
        } catch (err) {
            telemActivity.endFailed(
                new Error("Failure while getting Fabric workspaces"),
                true, // includeErrorMessage
            );
            return failed(getErrorMessage(err));
        }
    }

    public async loadCollectionContents(
        workspace: BrowseCollection,
    ): Promise<BrowseCollectionContentsResult> {
        const telemActivity = startActivity(
            TelemetryViews.ConnectionDialog,
            TelemetryActions.LoadFabricDatabases,
        );

        const loaded: SqlDbInfo[][] = [];
        const errorMessages: string[] = [];
        const errored: boolean[] = [];

        const sources: [string, () => Promise<SqlDbInfo[]>][] = [
            ["databases", () => FabricHelper.getFabricDatabases(workspace.id, workspace.tenantId)],
            [
                "SQL endpoints",
                () => FabricHelper.getFabricSqlEndpoints(workspace.id, workspace.tenantId),
            ],
            [
                "warehouses",
                () => FabricHelper.getFabricWarehouses(workspace.id, workspace.tenantId),
            ],
        ];

        // Sequential on purpose: the Fabric API rate limit is per user.
        for (const [label, load] of sources) {
            try {
                loaded.push(await load());
                errored.push(false);
            } catch (error) {
                const errorMessage = getErrorMessage(error);
                this.logger.error(
                    `Error loading Fabric ${label} for workspace ${workspace.id}: ${errorMessage}`,
                );
                errorMessages.push(errorMessage);
                loaded.push([]);
                errored.push(true);
            }
        }

        const [sqlDbs, sqlEndpoints, warehouses] = loaded;
        const databases: SqlDbInfo[] = [...sqlDbs, ...sqlEndpoints, ...warehouses].map((db) => ({
            id: db.id,
            databases: db.databases,
            displayName: db.displayName,
            server: db.server,
            type: db.type,
            collectionId: workspace.id,
            collectionName: workspace.displayName,
            tenantId: workspace.tenantId,
        }));
        databases.sort((a, b) => a.displayName.localeCompare(b.displayName));

        this.logger.trace(
            `Loaded ${sqlDbs.length} Fabric databases, ${sqlEndpoints.length} SQL endpoints, and ${warehouses.length} warehouses for workspace ${workspace.id}`,
        );
        telemActivity.end(ActivityStatus.Succeeded, {
            additionalProps: {
                sqlDbErrored: String(errored[0]),
                sqlAnalyticsEndpointErrored: String(errored[1]),
                // Historically a count rather than a boolean; kept for telemetry continuity.
                warehouseErrored: String(errored[2] ? 1 : 0),
            },
            additionalMeasurements: {
                sqlDbCount: sqlDbs.length,
                sqlAnalyticsEndpointCount: sqlEndpoints.length,
                warehouseCount: warehouses.length,
            },
        });

        return {
            databases,
            errorMessage: errorMessages.length > 0 ? errorMessages.join("\n") : undefined,
        };
    }
}

// #endregion

// Re-export so callers don't need to also import from the fabric shared types module.
export { SqlArtifactTypes };
