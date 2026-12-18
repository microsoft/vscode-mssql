/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// Per-function lodash import: importing from "lodash" bundles the whole library into the
// activation bundle. CommonJS import form, as lodash/throttle uses in sqlOutputContentProvider.
import isEqual = require("lodash/isEqual");
import * as vscode from "vscode";
import * as Constants from "../constants/constants";
import * as LocalizedConstants from "../constants/locConstants";
import * as Utils from "../models/utils";
import { getErrorMessage, uuid } from "../utils/utils";
import { orderItemsParentFirst } from "../utils/hierarchyUtils";
import { createServiceIdentifier } from "extension-toolkit/base";
import { IConnectionGroup, IConnectionProfile } from "../models/interfaces";
import { ConnectionProfile } from "../models/connectionProfile";
import { getConnectionDisplayName } from "../models/connectionInfo";
import { Deferred } from "../protocol";
import { ILogger } from "../sharedInterfaces/logger";
import { logger } from "../models/logger";
import { ConfigurationTarget } from "vscode";

type ConfigLocation =
    | {
          configSource: ConfigurationTarget.Global | ConfigurationTarget.Workspace;
          workspaceFolderUri?: never;
      }
    | {
          configSource: ConfigurationTarget.WorkspaceFolder;
          workspaceFolderUri: string;
      };

/**
 * Interface for a configuration file that stores connection profiles
 *
 * @export
 * @interface IConnectionConfig
 */
export const IConnectionConfig = createServiceIdentifier<IConnectionConfig>("connectionConfig");

export interface IConnectionConfig {
    readonly _serviceBrand: undefined;

    /**
     * Resolves once the connection config has finished loading connections and groups
     * from settings and any required migration/initialization has completed.
     */
    readonly initialized: Deferred<void>;

    getConnections(): Promise<IConnectionProfile[]>;
    getConnectionById(id: string): Promise<IConnectionProfile | undefined>;
    addConnection(profile: IConnectionProfile): Promise<void>;
    removeConnection(profile: IConnectionProfile): Promise<boolean>;
    updateConnection(updatedProfile: IConnectionProfile): Promise<boolean>;

    /**
     * Populates any missing metadata (group, ID, config source) on the given profile.
     * @returns true if the profile was modified.
     */
    populateMissingConnectionMetadata(profile: IConnectionProfile): boolean;

    getRootGroup(): IConnectionGroup | undefined;
    getGroups(): Promise<IConnectionGroup[]>;
    getGroupById(id: string): IConnectionGroup | undefined;
    addGroup(group: IConnectionGroup): Promise<void>;
    addGroups(groups: IConnectionGroup[]): Promise<void>;
    removeGroup(id: string, contentAction?: "delete" | "move"): Promise<boolean>;
    updateGroup(updatedGroup: IConnectionGroup): Promise<boolean>;
}

/**
 * Implements connection profile file storage.
 */
export class ConnectionConfig implements IConnectionConfig {
    declare readonly _serviceBrand: undefined;

    protected _logger: ILogger;
    public initialized: Deferred<void> = new Deferred<void>();

    /** Root group ID and name */
    static readonly ROOT_GROUP_ID: string = "ROOT";
    private _hasDisplayedGroupParentWarning: boolean = false;
    private _hasDisplayedOrphanedConnectionWarning: boolean = false;
    private _hasDisplayedDefaultConnectionIdWarning: boolean = false;
    private _settingsMutation: Promise<void> = Promise.resolve();

    /**
     * Constructor
     */
    public constructor(loggerOverride?: ILogger) {
        this._logger = loggerOverride ?? logger.withPrefix("ConnectionConfig");
        void this.initialize();
    }

    private async initialize(): Promise<void> {
        try {
            await this.withSettingsMutation(async () => {
                const groups = this.getRawGroupsFromSettings();
                let connections = this.getRawConnectionsFromSettings();

                let { groupsChanged, connectionsChanged } = this.addOrUpdateRootGroup(
                    groups,
                    connections,
                );
                groupsChanged = this.assignConnectionGroupMissingIds(groups) || groupsChanged;
                connectionsChanged =
                    this.assignConnectionMissingIds(connections) || connectionsChanged;

                const connectionStringCleanup =
                    this.removeConnectionStringsFromProfiles(connections);
                connections = connectionStringCleanup.profiles;
                connectionsChanged = connectionStringCleanup.changed || connectionsChanged;

                if (connectionsChanged) {
                    this._logger.info(
                        `Updates made to connection profiles. Writing all ${connections.length} profile(s) to settings.`,
                    );
                    await this.writeConnectionsToSettings(connections);
                }

                if (groupsChanged) {
                    this._logger.info(
                        `Updates made to connection groups. Writing all ${groups.length} group(s) to settings.`,
                    );
                    await this.writeRepairedGroupsToSettings(groups);
                }
            });
        } catch (err) {
            // Resolve anyway so callers waiting on initialization don't hang when settings can't be written
            this._logger.error(
                `Failed to update connection settings during initialization: ${getErrorMessage(err)}`,
            );
        } finally {
            this.initialized.resolve();
        }

        // Must come after `initialized` is resolved because it calls methods that await `initialized`.
        // Since this is only meant to show a warning if the default connection ID is misconfigured, and not a data consistency check,
        // this can run asynchronously and doesn't need to block initialization.
        void this.validateDefaultConnectionId();
    }

    /**
     * Validates the defaultConnectionId setting if newEditorConnectionBehavior is 'defaultConnection'.
     * When the configuration is invalid (ID missing or not found), prompts the user to either select
     * a saved connection or change the behavior setting.
     */
    private async validateDefaultConnectionId(): Promise<void> {
        const behavior = vscode.workspace
            .getConfiguration()
            .get<string>(Constants.configNewEditorConnectionBehavior);

        if (behavior !== Constants.NewEditorConnectionBehavior.DefaultConnection) {
            return;
        }

        const defaultId = vscode.workspace
            .getConfiguration()
            .get<string>(Constants.configDefaultConnectionId);

        let warningMessage: string;

        if (!defaultId) {
            warningMessage = LocalizedConstants.Connection.defaultConnectionIdNotSetWarning;
        } else {
            const match = await this.getConnectionById(defaultId);
            if (match) {
                return; // valid — nothing to do
            }
            warningMessage =
                LocalizedConstants.Connection.defaultConnectionIdNotFoundWarning(defaultId);
        }

        if (this._hasDisplayedDefaultConnectionIdWarning) {
            return;
        }
        this._hasDisplayedDefaultConnectionIdWarning = true;

        const choice = await vscode.window.showWarningMessage(
            warningMessage,
            {},
            LocalizedConstants.Connection.defaultConnectionSelectConnection,
            LocalizedConstants.Connection.defaultConnectionChangeSetting,
        );

        if (choice === LocalizedConstants.Connection.defaultConnectionSelectConnection) {
            await this.promptSelectDefaultConnection();
        } else if (choice === LocalizedConstants.Connection.defaultConnectionChangeSetting) {
            await this.promptChangeEditorConnectionBehavior();
        }
    }

    /** Shows a QuickPick of saved connections (not MRU) and saves the chosen ID as defaultConnectionId. */
    private async promptSelectDefaultConnection(): Promise<void> {
        const connections = await this.getConnections();

        if (connections.length === 0) {
            return;
        }

        interface ConnectionQuickPickItem extends vscode.QuickPickItem {
            profile: IConnectionProfile;
        }

        const items: ConnectionQuickPickItem[] = connections.map((profile) => ({
            label: profile.profileName || profile.server,
            description: profile.profileName ? profile.server : undefined,
            profile,
        }));

        const selected = await vscode.window.showQuickPick<ConnectionQuickPickItem>(items, {
            placeHolder: LocalizedConstants.Connection.defaultConnectionSelectConnectionPlaceholder,
        });

        if (selected) {
            await vscode.workspace
                .getConfiguration(Constants.extensionName)
                .update(
                    "defaultConnectionId",
                    selected.profile.id,
                    vscode.ConfigurationTarget.Global,
                );
        }
    }

    /** Shows a QuickPick to switch newEditorConnectionBehavior away from 'defaultConnection'. */
    private async promptChangeEditorConnectionBehavior(): Promise<void> {
        interface BehaviorQuickPickItem extends vscode.QuickPickItem {
            value: string;
        }

        const items: BehaviorQuickPickItem[] = [
            {
                label: LocalizedConstants.Connection.defaultConnectionBehaviorTransferActive,
                value: Constants.NewEditorConnectionBehavior.TransferActive,
            },
            {
                label: LocalizedConstants.Connection.defaultConnectionBehaviorNone,
                value: Constants.NewEditorConnectionBehavior.None,
            },
        ];

        const selected = await vscode.window.showQuickPick<BehaviorQuickPickItem>(items, {
            placeHolder: LocalizedConstants.Connection.defaultConnectionChangeSettingPlaceholder,
        });

        if (selected) {
            await vscode.workspace
                .getConfiguration(Constants.extensionName)
                .update(
                    "newEditorConnectionBehavior",
                    selected.value,
                    vscode.ConfigurationTarget.Global,
                );
        }
    }

    //#region Connection Profiles

    /**
     * Get a list of all connections in the connection config. Connections returned
     * are sorted first by whether they were found in the user/workspace settings,
     * and next alphabetically by profile/server name.
     */
    public async getConnections(): Promise<IConnectionProfile[]> {
        await this.initialized;

        let profiles: IConnectionProfile[] = this.getConnectionsFromSettings();
        profiles.sort(this.compareConnectionProfile);

        if (profiles.length > 0) {
            profiles = profiles.filter((conn) => {
                // filter out any connection missing a connection string and server name or the sample that's shown by default
                if (!conn.server || conn.server === LocalizedConstants.SampleServerName) {
                    vscode.window.showErrorMessage(
                        LocalizedConstants.Connection.missingConnectionInformation(conn.id),
                    );

                    return false;
                }
                return true;
            });
        }

        // filter out any connection with a group that isn't defined
        const groupIds = new Set<string>((await this.getGroups()).map((g) => g.id));
        profiles = profiles.filter((p) => {
            if (!groupIds.has(p.groupId)) {
                this._logger.warn(
                    `Connection '${getConnectionDisplayName(p)}' with ID '${p.id}' has a group ID that does not exist (${p.groupId}) so it is being ignored.  Correct its group ID to keep using this connection.`,
                );
                return false;
            } else {
                return true;
            }
        });

        return profiles;
    }

    public async getConnectionById(id: string): Promise<IConnectionProfile | undefined> {
        await this.initialized;

        const profiles = await this.getConnections();
        return profiles.find((profile) => profile.id === id);
    }

    /**
     * Adds or replaces a single connection in the appropriate config target.
     * The config source is inferred when not explicitly provided.
     */
    public async addConnection(profile: IConnectionProfile): Promise<void> {
        return this.withSettingsMutation(async () => {
            this.populateMissingConnectionMetadata(profile);
            const location = this.resolveConnectionConfigLocation(profile);

            let profiles = this.getRawConnectionsFromSettings().filter((conn) =>
                this.isSameConfigLocation(conn, location),
            );

            // Remove the profile if already set
            profiles = profiles.filter((value) => !Utils.isSameProfile(value, profile));
            profiles.push(profile);

            return await this.writeConnectionsToSettings(profiles, location);
        });
    }

    /**
     * Remove an existing connection from the connection config if it exists.
     * @returns true if the connection was removed, false if the connection wasn't found.
     */
    public async removeConnection(profile: IConnectionProfile): Promise<boolean> {
        return this.withSettingsMutation(async () => {
            const allProfiles = this.getRawConnectionsFromSettings();
            const location = this.resolveConnectionConfigLocation(profile, allProfiles);
            let profiles = allProfiles.filter((conn) => this.isSameConfigLocation(conn, location));

            const found = this.removeConnectionHelper(profile, profiles);
            if (found) {
                await this.writeConnectionsToSettings(profiles, location);
            }
            return found;
        });
    }

    /** Updates only the requested connection changes against the latest saved settings. */
    public async updateConnection(updatedProfile: IConnectionProfile): Promise<boolean> {
        return this.updateItem(
            updatedProfile,
            getConnectionDisplayName(updatedProfile),
            () => this.getRawConnectionsFromSettings(),
            (profile) => profile.groupId,
            (profiles) => this.writeConnectionsToSettings(profiles),
            (profile) =>
                this.validateParentHierarchy(profile.groupId, this.getRawGroupsFromSettings()),
        );
    }

    //#endregion

    //#region Connection Groups

    public getRootGroup(): IConnectionGroup | undefined {
        const groups: IConnectionGroup[] = this.getGroupsFromSettings();
        const rootGroupsById = groups.filter(
            (group) => group.id === ConnectionConfig.ROOT_GROUP_ID,
        );

        if (rootGroupsById.length === 0) {
            this._logger.error(
                `Root group not found in getRootGroup().  This should have been created during initialization.`,
            );
            return undefined;
        } else if (rootGroupsById.length === 1) {
            return rootGroupsById[0];
        } else if (rootGroupsById.length > 1) {
            this._logger.error(
                `Multiple connection groups with ID "${ConnectionConfig.ROOT_GROUP_ID}" found.  Delete or rename all of them, except one in User/Global settings.json, then restart the extension.`,
            );
            vscode.window.showErrorMessage(
                LocalizedConstants.Connection.multipleRootGroupsFoundError(
                    ConnectionConfig.ROOT_GROUP_ID,
                ),
            );
            return rootGroupsById[0];
        }
    }

    public async getGroups(): Promise<IConnectionGroup[]> {
        await this.initialized;
        return this.getGroupsFromSettings();
    }

    /**
     * Retrieves a connection group by its ID.
     * @param id The ID of the connection group to retrieve.
     * @returns The connection group with the specified ID, or `undefined` if not found.
     */
    public getGroupById(id: string): IConnectionGroup | undefined {
        const connGroups = this.getGroupsFromSettings();
        return connGroups.find((g) => g.id === id);
    }

    /**
     * Saves a connection group to the requested configuration scope.
     */
    public addGroup(group: IConnectionGroup): Promise<void> {
        return this.addGroups([group]);
    }

    /**
     * Saves connection groups in parent-first order and persists all changes together.
     */
    public async addGroups(groupsToAdd: IConnectionGroup[]): Promise<void> {
        return this.withSettingsMutation(async () => {
            if (groupsToAdd.length === 0) {
                return;
            }

            for (const group of groupsToAdd) {
                group.id ||= uuid();
                group.parentId ||= ConnectionConfig.ROOT_GROUP_ID;
            }

            const existingGroups = this.getRawGroupsFromSettings();
            const knownGroupIds = new Set([
                ConnectionConfig.ROOT_GROUP_ID,
                ...existingGroups.map((group) => group.id),
                ...groupsToAdd.map((group) => group.id),
            ]);
            const groupWithMissingParent = groupsToAdd.find(
                (group) => !knownGroupIds.has(group.parentId),
            );
            if (groupWithMissingParent) {
                throw new Error(
                    LocalizedConstants.ConnectionConfig.parentGroupNotFound(
                        groupWithMissingParent.parentId,
                    ),
                );
            }

            const { orderedItems, unresolvedItems } = orderItemsParentFirst(
                groupsToAdd,
                (group) => group.id,
                (group) => group.parentId,
                new Set([
                    ConnectionConfig.ROOT_GROUP_ID,
                    ...existingGroups.map((group) => group.id),
                ]),
            );
            if (unresolvedItems.length > 0) {
                throw new Error(LocalizedConstants.ConnectionConfig.groupHierarchyContainsCycle);
            }

            for (const group of orderedItems) {
                if (group.parentId !== ConnectionConfig.ROOT_GROUP_ID) {
                    const parentGroup = this.getParentGroupOrThrow(group.parentId, existingGroups);
                    this.applyConfigLocation(
                        group,
                        this.resolveGroupConfigLocation(parentGroup, existingGroups),
                    );
                }
                existingGroups.push(group);
            }

            await this.writeConnectionGroupsToSettings(existingGroups);
        });
    }

    /**
     * Remove a connection group and handle its contents.
     * @param id The ID of the group to remove
     * @param deleteContents If true, delete all connections and subgroups in this group.
     *                      If false, move immediate child connections and groups to root, preserving their hierarchies.
     * @returns true if the group was removed, false if the group wasn't found.
     */
    public async removeGroup(
        id: string,
        contentAction: "delete" | "move" = "delete",
    ): Promise<boolean> {
        return this.withSettingsMutation(async () => {
            const connections = this.getRawConnectionsFromSettings();
            const groups = this.getRawGroupsFromSettings();
            const rootGroup = this.getRootGroup();

            if (!rootGroup) {
                throw new Error("Root group not found when removing group");
            }

            // Find all subgroup IDs recursively for the delete case
            const getAllSubgroupIds = (groupId: string): Set<string> => {
                const subgroupIds = new Set<string>();
                subgroupIds.add(groupId);
                for (const group of groups) {
                    if (group.parentId === groupId) {
                        const childSubgroups = getAllSubgroupIds(group.id);
                        childSubgroups.forEach((id) => subgroupIds.add(id));
                    }
                }
                return subgroupIds;
            };

            let connectionModified = false;
            let remainingConnections: IConnectionProfile[];
            let remainingGroups: IConnectionGroup[];

            if (contentAction === "delete") {
                // Get all nested subgroups to remove
                const groupsToRemove = getAllSubgroupIds(id);

                // Remove all connections in the groups being removed
                remainingConnections = connections.filter((conn) => {
                    if (groupsToRemove.has(conn.groupId)) {
                        this._logger.debug(
                            `Removing connection '${conn.id}' because its group '${conn.groupId}' was removed`,
                        );
                        connectionModified = true;
                        return false;
                    }
                    return true;
                });

                // Remove all groups that were marked for removal
                remainingGroups = groups.filter((g) => !groupsToRemove.has(g.id));
            } else {
                // Move immediate child connections to root
                remainingConnections = connections.map((conn) => {
                    if (conn.groupId === id) {
                        this._logger.debug(
                            `Moving connection '${conn.id}' to root group because its immediate parent group '${id}' was removed`,
                        );
                        connectionModified = true;
                        return { ...conn, groupId: rootGroup.id };
                    }
                    return conn;
                });

                // First remove the target group
                remainingGroups = groups.filter((g) => g.id !== id);

                // Then reparent immediate children to root
                remainingGroups = remainingGroups.map((g) => {
                    if (g.parentId === id) {
                        this._logger.debug(
                            `Moving group '${g.id}' to root group because its immediate parent group '${id}' was removed`,
                        );
                        return { ...g, parentId: rootGroup.id };
                    }
                    return g;
                });
            }

            if (remainingGroups.length === groups.length) {
                this._logger.error(`Connection group with ID '${id}' not found when removing.`);
                return false;
            }

            if (connectionModified) {
                await this.writeConnectionsToSettings(remainingConnections);
            }

            await this.writeConnectionGroupsToSettings(remainingGroups);
            return true;
        });
    }

    /** Updates a group after revalidating its latest parent hierarchy and storage location. */
    public async updateGroup(updatedGroup: IConnectionGroup): Promise<boolean> {
        return this.updateItem(
            updatedGroup,
            updatedGroup.name,
            () => this.getRawGroupsFromSettings(),
            (group) => group.parentId,
            (groups) => this.writeConnectionGroupsToSettings(groups),
            (group, groups) => this.validateGroupParent(group, groups),
        );
    }

    //#endregion

    //#region Shared/Helpers

    private withSettingsMutation<T>(work: () => Promise<T>): Promise<T> {
        const pending = this._settingsMutation.then(work);
        // Keep the queue usable after a failed write; the caller still receives the rejection.
        this._settingsMutation = pending.then(
            () => undefined,
            () => undefined,
        );
        return pending;
    }

    private async updateItem<T extends IConnectionProfile | IConnectionGroup>(
        updatedItem: T,
        itemName: string,
        readItems: () => T[],
        getParentId: (item: T) => string | undefined,
        writeItems: (items: T[]) => Promise<void>,
        validateParent?: (item: T, items: T[]) => void,
    ): Promise<boolean> {
        let changes: Partial<T> | undefined;
        const deletedKeys = new Set<keyof T>();
        const readUpdate = () => {
            const items = readItems();
            const index = items.findIndex((item) => item.id === updatedItem.id);
            if (index === -1) {
                throw new Error(LocalizedConstants.ConnectionConfig.itemNotFound(updatedItem.id));
            }

            const existing = items[index];
            if (!changes) {
                changes = {};
                const keys = new Set([
                    ...Object.keys(existing),
                    ...Object.keys(updatedItem),
                ] as (keyof T)[]);
                for (const key of keys) {
                    if (key === "configSource" || key === "workspaceFolderUri") {
                        continue;
                    }
                    if (!Object.hasOwn(updatedItem, key)) {
                        deletedKeys.add(key);
                    } else if (!isEqual(updatedItem[key], existing[key])) {
                        changes[key] = updatedItem[key];
                    }
                }
            }

            const item = { ...existing, ...changes };
            for (const key of deletedKeys) {
                delete item[key];
            }
            const parentId = getParentId(item);
            const parent =
                parentId && parentId !== ConnectionConfig.ROOT_GROUP_ID
                    ? this.getParentGroupOrThrow(parentId, this.getRawGroupsFromSettings())
                    : undefined;
            validateParent?.(item, items);
            const context = {
                currentLocation: this.createConfigLocation(
                    existing.configSource,
                    existing.workspaceFolderUri,
                ),
                currentParentId: getParentId(existing),
                updatedParentId: parentId,
                parent,
            };
            return { items, index, item, context };
        };

        for (;;) {
            const beforePrompt = await this.withSettingsMutation(async () => readUpdate());
            const { currentLocation, currentParentId, updatedParentId } = beforePrompt.context;
            // Modal input must not hold the mutation queue and block unrelated saves.
            const location = await this.resolveLocationAfterParentChange(
                itemName,
                currentLocation,
                currentParentId,
                updatedParentId,
            );
            if (!location) {
                return false;
            }

            const saved = await this.withSettingsMutation(async () => {
                const latest = readUpdate();
                if (!isEqual(latest.context, beforePrompt.context)) {
                    return false; // Ask again if the locations shown to the user changed.
                }
                this.applyConfigLocation(latest.item, location);
                latest.items[latest.index] = latest.item;
                const itemsToSave = latest.items.filter(
                    (item, index) => item.id !== latest.item.id || index === latest.index,
                );
                await writeItems(itemsToSave);
                for (const key of Object.keys(updatedItem) as (keyof T)[]) {
                    if (!Object.hasOwn(latest.item, key)) {
                        delete updatedItem[key];
                    }
                }
                Object.assign(updatedItem, latest.item);
                return true;
            });
            if (saved) {
                return true;
            }
        }
    }

    private removeConnectionHelper(
        toRemove: IConnectionProfile,
        profiles: IConnectionProfile[],
    ): boolean {
        let found = false;
        for (let i = profiles.length - 1; i >= 0; i--) {
            if (Utils.isSameProfile(profiles[i], toRemove)) {
                profiles.splice(i, 1);
                found = true;
            }
        }
        return found;
    }

    /** Compare function for sorting by profile name if available, otherwise fall back to server name. */
    private compareConnectionProfile(connA: IConnectionProfile, connB: IConnectionProfile): number {
        const nameA = connA.profileName || connA.server;
        const nameB = connB.profileName || connB.server;

        return nameA.localeCompare(nameB);
    }

    /**
     * Populate missing connection ID and group ID for a connection profile.
     * @returns true if the profile was modified, false otherwise.
     */
    public populateMissingConnectionMetadata(profile: IConnectionProfile): boolean {
        return this.populateMissingConnectionMetadataWithRoot(profile, this.getRootGroup()?.id);
    }

    private populateMissingConnectionMetadataWithRoot(
        profile: IConnectionProfile,
        rootGroupId: string | undefined,
    ): boolean {
        let modified = false;

        // ensure each profile is in a group
        if (profile.groupId === undefined && rootGroupId) {
            profile.groupId = rootGroupId;
            modified = true;
        }

        // ensure each profile has an ID
        if (profile.id === undefined) {
            ConnectionProfile.addIdIfMissing(profile);
            modified = true;
        }

        const location = this.resolveConnectionConfigLocation(profile);
        if (
            profile.configSource !== location.configSource ||
            profile.workspaceFolderUri !== location.workspaceFolderUri
        ) {
            this.applyConfigLocation(profile, location);
            modified = true;
        }

        return modified;
    }

    //#endregion

    //#region Initialization

    private addOrUpdateRootGroup(
        rawGroups: IConnectionGroup[],
        rawConnections: IConnectionProfile[],
    ): { groupsChanged: boolean; connectionsChanged: boolean } {
        let madeGroupChanges = false;
        let madeConnectionChanges = false;

        let rootGroup =
            rawGroups.find((group) => group.id === ConnectionConfig.ROOT_GROUP_ID) ?? // Modern root group should have expected ID "ROOT"
            rawGroups.find((group) => group.name === ConnectionConfig.ROOT_GROUP_ID); // Legacy root group had name "ROOT" but not ID "ROOT"; this gets upgraded below

        if (!rootGroup) {
            // Root node entirely missing; create it
            rootGroup = {
                name: ConnectionConfig.ROOT_GROUP_ID,
                id: ConnectionConfig.ROOT_GROUP_ID,
                configSource: ConfigurationTarget.Global,
            };

            this._logger.info(`Adding missing ROOT group to connection groups`);
            madeGroupChanges = true;
            rawGroups.push(rootGroup);
        } else if (rootGroup.id !== ConnectionConfig.ROOT_GROUP_ID) {
            // Migrate legacy root group to have the correct ID
            const legacyRootId = rootGroup.id;
            rootGroup.id = ConnectionConfig.ROOT_GROUP_ID;
            madeGroupChanges = true;
            this._logger.info(
                `Updating ROOT group ID from '${legacyRootId}' to '${ConnectionConfig.ROOT_GROUP_ID}'`,
            );

            // Update all groups that referenced the legacy root ID
            for (const group of rawGroups) {
                if (group.id === legacyRootId) {
                    continue;
                }

                if (group.parentId === legacyRootId) {
                    group.parentId = ConnectionConfig.ROOT_GROUP_ID;
                    madeGroupChanges = true;
                    this._logger.debug(
                        `Updating parentId for group '${group.name}' (${group.id}) to '${ConnectionConfig.ROOT_GROUP_ID}'`,
                    );
                }
            }

            // Update all connections that referenced the legacy root ID
            for (const profile of rawConnections) {
                if (profile.groupId === legacyRootId) {
                    profile.groupId = ConnectionConfig.ROOT_GROUP_ID;
                    madeConnectionChanges = true;
                    this._logger.debug(
                        `Updating groupId for connection '${getConnectionDisplayName(profile)}' to '${ConnectionConfig.ROOT_GROUP_ID}'`,
                    );
                }
            }
        }

        return { groupsChanged: madeGroupChanges, connectionsChanged: madeConnectionChanges };
    }

    private assignConnectionGroupMissingIds(groups: IConnectionGroup[]): boolean {
        let madeGroupChanges = false;

        // Clean up connection groups
        for (const group of groups) {
            if (group.id === ConnectionConfig.ROOT_GROUP_ID) {
                continue;
            }

            // ensure each group has an ID
            if (!group.id) {
                group.id = uuid();
                madeGroupChanges = true;
                this._logger.debug(`Adding missing ID to connection group '${group.name}'`);
            }

            // ensure each group is in a group
            if (!group.parentId) {
                group.parentId = ConnectionConfig.ROOT_GROUP_ID;
                madeGroupChanges = true;
                this._logger.debug(`Adding missing parentId to connection '${group.name}'`);
            }
        }

        return madeGroupChanges;
    }

    private assignConnectionMissingIds(profiles: IConnectionProfile[]): boolean {
        let madeChanges = false;

        for (const profile of profiles) {
            if (
                this.populateMissingConnectionMetadataWithRoot(
                    profile,
                    ConnectionConfig.ROOT_GROUP_ID,
                )
            ) {
                madeChanges = true;
                this._logger.debug(
                    `Adding missing group ID or connection ID to connection '${getConnectionDisplayName(profile)}' from ${ConfigurationTarget[profile.configSource]}`,
                );
            }
        }

        return madeChanges;
    }

    private removeConnectionStringsFromProfiles(profiles: IConnectionProfile[]): {
        profiles: IConnectionProfile[];
        changed: boolean;
    } {
        const cleanedProfiles: IConnectionProfile[] = [];
        let madeChanges = false;

        for (const profile of profiles) {
            const rawProfile = profile as unknown as Record<string, unknown>;
            if (!Object.prototype.hasOwnProperty.call(rawProfile, "connectionString")) {
                cleanedProfiles.push(profile);
                continue;
            }

            madeChanges = true;
            const connectionDisplayName = getConnectionDisplayName(profile);
            const connectionString = String(rawProfile["connectionString"] ?? "");
            const loggerConnectionString = ["password", "pwd", "access token"].some(
                (sensitiveKey) =>
                    connectionString.toLowerCase().includes(sensitiveKey.toLowerCase()),
            )
                ? LocalizedConstants.Connection.ConnectionStringContainsSecrets
                : connectionString;

            let displayMessage: string;
            let logMessage: string;

            if (profile.server) {
                delete rawProfile["connectionString"];
                cleanedProfiles.push(profile);

                displayMessage = LocalizedConstants.Connection.connectionStringPropertyRemoved(
                    connectionDisplayName,
                    connectionString,
                );

                logMessage = LocalizedConstants.Connection.connectionStringPropertyRemoved(
                    connectionDisplayName,
                    loggerConnectionString,
                );
            } else {
                displayMessage =
                    LocalizedConstants.Connection.connectionDeletedAfterConnectionStringRemoval(
                        connectionDisplayName,
                        connectionString,
                    );

                logMessage =
                    LocalizedConstants.Connection.connectionDeletedAfterConnectionStringRemoval(
                        connectionDisplayName,
                        loggerConnectionString,
                    );
            }

            this._logger.warn(logMessage);
            void vscode.window.showInformationMessage(displayMessage);
        }

        return {
            profiles: madeChanges ? cleanedProfiles : profiles,
            changed: madeChanges,
        };
    }

    //#endregion

    //#region Config Read/Write

    /**
     * Get all profiles from the settings.
     * This is public for testing only.
     * @param target When set, only connections from that target are returned; otherwise all stored connections are returned.
     */
    /**
     * Returns connection profiles stored across all config locations, excluding malformed entries.
     */
    public getConnectionsFromSettings(target?: ConfigurationTarget): IConnectionProfile[] {
        const orderedConnections = this.getRawConnectionsFromSettings();
        const uniqueConnections = this.removeDuplicateConnectionIds(orderedConnections);

        const validGroupIds = new Set<string>(
            this.getGroupsFromSettings().map((group) => group.id),
        );

        const validConnections = this.removeConnectionsWithUnknownGroups(
            uniqueConnections,
            validGroupIds,
        );

        return target
            ? validConnections.filter((connection) => connection.configSource === target)
            : validConnections;
    }

    /**
     * Gets all connections from global, workspace, and every workspace-folder setting.
     * No processing is done to remove duplicates or invalid entries.

     */
    private getRawConnectionsFromSettings(): IConnectionProfile[] {
        const globalConnections = this.getArrayFromSettings<IConnectionProfile>(
            Constants.connectionsArrayName,
            { configSource: ConfigurationTarget.Global },
        ).map((profile) => {
            return { ...profile, configSource: ConfigurationTarget.Global };
        });

        const workspaceConnections = this.getArrayFromSettings<IConnectionProfile>(
            Constants.connectionsArrayName,
            { configSource: ConfigurationTarget.Workspace },
        ).map((profile) => {
            return { ...profile, configSource: ConfigurationTarget.Workspace };
        });

        const workspaceFolderConnections = this.getWorkspaceFolderLocations().flatMap((location) =>
            this.getArrayFromSettings<IConnectionProfile>(
                Constants.connectionsArrayName,
                location,
            ).map((profile) => ({
                ...profile,
                configSource: ConfigurationTarget.WorkspaceFolder,
                workspaceFolderUri: location.workspaceFolderUri,
            })),
        );

        return [...globalConnections, ...workspaceConnections, ...workspaceFolderConnections];
    }

    /**
     * Returns connection groups stored across all config locations, excluding malformed entries.
     */
    public getGroupsFromSettings(target?: ConfigurationTarget): IConnectionGroup[] {
        let allGroups = this.getRawGroupsFromSettings();
        allGroups = this.filterInvalidGroups(allGroups);

        return target ? allGroups.filter((group) => group.configSource === target) : allGroups;
    }

    /**
     * Gets all connection groups from global, workspace, and every workspace-folder setting.
     * No processing is done to remove duplicates or invalid entries.
     */
    private getRawGroupsFromSettings(): IConnectionGroup[] {
        const globalGroups = this.getArrayFromSettings<IConnectionGroup>(
            Constants.connectionGroupsArrayName,
            { configSource: ConfigurationTarget.Global },
        ).map((group) => {
            return { ...group, configSource: ConfigurationTarget.Global };
        });

        const workspaceGroups = this.getArrayFromSettings<IConnectionGroup>(
            Constants.connectionGroupsArrayName,
            { configSource: ConfigurationTarget.Workspace },
        ).map((group) => {
            return { ...group, configSource: ConfigurationTarget.Workspace };
        });

        const workspaceFolderGroups = this.getWorkspaceFolderLocations().flatMap((location) =>
            this.getArrayFromSettings<IConnectionGroup>(
                Constants.connectionGroupsArrayName,
                location,
            ).map((group) => ({
                ...group,
                configSource: ConfigurationTarget.WorkspaceFolder,
                workspaceFolderUri: location.workspaceFolderUri,
            })),
        );

        return [...globalGroups, ...workspaceGroups, ...workspaceFolderGroups];
    }

    /**
     * Persists the provided profiles. When `location` is undefined, this method automatically
     * splits the profiles by physical storage location.
     */
    private async writeConnectionsToSettings(
        profiles: IConnectionProfile[],
        location?: ConfigLocation,
    ): Promise<void> {
        const groupedProfiles = new Map<string, IConnectionProfile[]>();
        const locationsToUpdate = new Map<string, ConfigLocation>();
        const existingProfiles = this.getRawConnectionsFromSettings();
        for (const profile of existingProfiles) {
            const existingLocation = this.resolveConnectionConfigLocation(profile);
            locationsToUpdate.set(this.getConfigLocationKey(existingLocation), existingLocation);
        }

        // Group profiles for writing by their config source
        for (const profile of profiles) {
            const resolvedLocation = this.resolveConnectionConfigLocation(profile, profiles);
            this.applyConfigLocation(profile, resolvedLocation);
            const locationKey = this.getConfigLocationKey(resolvedLocation);
            if (!groupedProfiles.has(locationKey)) {
                groupedProfiles.set(locationKey, []);
            }

            groupedProfiles.get(locationKey).push(profile);
            locationsToUpdate.set(locationKey, resolvedLocation);
        }

        // Write to the specified location, or to all locations if none specified
        if (location !== undefined) {
            const locationKey = this.getConfigLocationKey(location);
            const targetProfiles = groupedProfiles.get(locationKey) ?? [];
            await this.persistConnectionsForLocation(targetProfiles, location);
        } else {
            await this.persistItemsAcrossLocations(
                existingProfiles,
                groupedProfiles,
                locationsToUpdate,
                (items, target) => this.persistConnectionsForLocation(items, target),
            );
        }
    }

    private async persistConnectionsForLocation(
        profiles: IConnectionProfile[],
        location: ConfigLocation,
    ): Promise<void> {
        const cleanedProfiles = profiles.map((profile) => {
            const cleanedProfile = { ...profile };
            delete cleanedProfile.configSource;
            delete cleanedProfile.workspaceFolderUri;

            return cleanedProfile;
        });

        const existingProfiles = this.getArrayFromSettings<IConnectionProfile>(
            Constants.connectionsArrayName,
            location,
        );
        if (isEqual(existingProfiles, cleanedProfiles)) {
            return;
        }

        await this.getConfigurationForLocation(location).update(
            Constants.connectionsArrayName,
            cleanedProfiles,
            location.configSource,
        );
    }

    /**
     * Persists the provided groups. Works similarly to {@link writeConnectionsToSettings}.
     */
    private async writeConnectionGroupsToSettings(
        connGroups: IConnectionGroup[],
        location?: ConfigLocation,
    ): Promise<void> {
        const groupedGroups = new Map<string, IConnectionGroup[]>();
        const locationsToUpdate = new Map<string, ConfigLocation>();
        const existingGroups = this.getRawGroupsFromSettings();
        for (const group of existingGroups) {
            const existingLocation = this.resolveGroupConfigLocation(group);
            locationsToUpdate.set(this.getConfigLocationKey(existingLocation), existingLocation);
        }

        const lookup = connGroups;
        for (const group of connGroups) {
            const resolvedLocation = this.resolveGroupConfigLocation(group, lookup);
            this.applyConfigLocation(group, resolvedLocation);
            const locationKey = this.getConfigLocationKey(resolvedLocation);
            if (!groupedGroups.has(locationKey)) {
                groupedGroups.set(locationKey, []);
            }
            groupedGroups.get(locationKey).push(group);
            locationsToUpdate.set(locationKey, resolvedLocation);
        }

        if (location !== undefined) {
            const locationKey = this.getConfigLocationKey(location);
            const targetGroups = groupedGroups.get(locationKey) ?? [];
            await this.persistGroupsForLocation(targetGroups, location);
        } else {
            await this.persistItemsAcrossLocations(
                existingGroups,
                groupedGroups,
                locationsToUpdate,
                (items, target) => this.persistGroupsForLocation(items, target),
            );
        }
    }

    private async persistItemsAcrossLocations<T extends IConnectionProfile | IConnectionGroup>(
        existingItems: T[],
        groupedItems: Map<string, T[]>,
        locations: Map<string, ConfigLocation>,
        persist: (items: T[], location: ConfigLocation) => Promise<void>,
    ): Promise<void> {
        const destinationKeys = new Map(
            [...groupedItems].flatMap(([key, items]) =>
                items.map((item) => [item.id, key] as const),
            ),
        );
        const plans = [...locations].map(([key, location]) => {
            const desired = groupedItems.get(key) ?? [];
            const existing = existingItems.filter((item) =>
                this.isSameConfigLocation(item, location),
            );
            const movingOut = existing.filter(
                (item) => destinationKeys.has(item.id) && destinationKeys.get(item.id) !== key,
            );
            const movingIds = new Set(movingOut.map((item) => item.id));
            const staged = [...desired];
            for (const [index, item] of existing.entries()) {
                if (movingIds.has(item.id)) {
                    staged.splice(index, 0, item);
                }
            }
            return { location, desired, staged, movingOut };
        });

        const write = async (items: T[], location: ConfigLocation) => {
            try {
                await persist(items, location);
            } catch (error) {
                const message = LocalizedConstants.ConnectionConfig.settingsWriteFailed(
                    this.getConfigLocationDisplayName(location),
                    getErrorMessage(error),
                );
                this._logger.error(message);
                throw new Error(message);
            }
        };

        // Keep every source copy until all destinations have accepted their new contents.
        // A cleanup failure deliberately leaves recoverable duplicates rather than losing data.
        for (const plan of plans) {
            await write(plan.staged, plan.location);
        }
        for (const plan of plans) {
            if (plan.movingOut.length > 0) {
                await write(plan.desired, plan.location);
            }
        }
    }

    private async writeRepairedGroupsToSettings(groups: IConnectionGroup[]): Promise<void> {
        const root = groups.find((group) => group.id === ConnectionConfig.ROOT_GROUP_ID);
        const rootLocation = this.resolveGroupConfigLocation(root, groups);
        const rootLocationKey = this.getConfigLocationKey(rootLocation);
        const locations = new Map(
            [...this.getRawGroupsFromSettings(), ...groups].map((group) => {
                const location = this.resolveGroupConfigLocation(group, groups);
                return [this.getConfigLocationKey(location), location];
            }),
        );

        // Retain the legacy root ID until every profile and child group reference is repaired.
        // If any earlier write fails, the next startup can still discover and retry the mapping.
        for (const [key, location] of locations) {
            if (key !== rootLocationKey) {
                await this.writeConnectionGroupsToSettings(groups, location);
            }
        }
        await this.writeConnectionGroupsToSettings(groups, rootLocation);
    }

    private async persistGroupsForLocation(
        groups: IConnectionGroup[],
        location: ConfigLocation,
    ): Promise<void> {
        const cleanedGroups = groups.map((group) => {
            const cleanedGroup = { ...group };
            delete cleanedGroup.configSource;
            delete cleanedGroup.workspaceFolderUri;
            return cleanedGroup;
        });

        const existingGroups = this.getArrayFromSettings<IConnectionGroup>(
            Constants.connectionGroupsArrayName,
            location,
        );
        if (isEqual(existingGroups, cleanedGroups)) {
            return;
        }

        await this.getConfigurationForLocation(location).update(
            Constants.connectionGroupsArrayName,
            cleanedGroups,
            location.configSource,
        );
    }

    /** Resolves the configuration location for a connection. */
    private resolveConnectionConfigLocation(
        profile: IConnectionProfile,
        profilesForLookup?: IConnectionProfile[],
    ): ConfigLocation {
        const lookup = profilesForLookup ?? this.getRawConnectionsFromSettings();
        const existing = profile.id
            ? lookup.find((candidate) => candidate.id === profile.id)
            : undefined;
        const configSource =
            profile.configSource ?? existing?.configSource ?? ConfigurationTarget.Global;
        const workspaceFolderUri =
            configSource === ConfigurationTarget.WorkspaceFolder
                ? (profile.workspaceFolderUri ?? existing?.workspaceFolderUri)
                : undefined;

        return this.createConfigLocation(configSource, workspaceFolderUri);
    }

    /** Resolves the configuration location for a group. */
    private resolveGroupConfigLocation(
        group: IConnectionGroup,
        groupsForLookup?: IConnectionGroup[],
    ): ConfigLocation {
        const lookup = groupsForLookup ?? this.getRawGroupsFromSettings();
        const existing = group.id
            ? lookup.find((candidate) => candidate.id === group.id)
            : undefined;
        const configSource =
            group.configSource ?? existing?.configSource ?? ConfigurationTarget.Global;
        const workspaceFolderUri =
            configSource === ConfigurationTarget.WorkspaceFolder
                ? (group.workspaceFolderUri ?? existing?.workspaceFolderUri)
                : undefined;

        return this.createConfigLocation(configSource, workspaceFolderUri);
    }

    private createConfigLocation(
        configSource: ConfigurationTarget,
        workspaceFolderUri?: string,
    ): ConfigLocation {
        if (configSource === ConfigurationTarget.WorkspaceFolder) {
            if (!workspaceFolderUri) {
                throw new Error("A workspace-folder configuration target requires a folder URI.");
            }
            return { configSource, workspaceFolderUri };
        }

        return { configSource };
    }

    private async resolveLocationAfterParentChange(
        itemName: string,
        currentLocation: ConfigLocation,
        currentParentId: string | undefined,
        updatedParentId: string | undefined,
    ): Promise<ConfigLocation | undefined> {
        if (
            !updatedParentId ||
            updatedParentId === ConnectionConfig.ROOT_GROUP_ID ||
            updatedParentId === currentParentId
        ) {
            return currentLocation;
        }

        const parentGroup = this.getParentGroupOrThrow(
            updatedParentId,
            this.getRawGroupsFromSettings(),
        );

        const parentLocation = this.resolveGroupConfigLocation(parentGroup);
        if (
            this.getConfigLocationKey(parentLocation) === this.getConfigLocationKey(currentLocation)
        ) {
            return currentLocation;
        }

        const currentLocationName = this.getConfigLocationDisplayName(currentLocation);
        const parentLocationName = this.getConfigLocationDisplayName(parentLocation);
        const updateSaveLocation =
            LocalizedConstants.ConnectionConfig.updateSaveLocation(parentLocationName);
        const leaveSaveLocation =
            LocalizedConstants.ConnectionConfig.leaveSaveLocation(currentLocationName);
        const choice = await vscode.window.showInformationMessage(
            LocalizedConstants.ConnectionConfig.moveToDifferentSaveLocation(
                itemName,
                currentLocationName,
                parentGroup.name,
                parentLocationName,
            ),
            { modal: true },
            updateSaveLocation,
            leaveSaveLocation,
        );

        switch (choice) {
            case updateSaveLocation:
                return parentLocation;
            case leaveSaveLocation:
                return currentLocation;
            default:
                return undefined;
        }
    }

    private getConfigLocationDisplayName(location: ConfigLocation): string {
        switch (location.configSource) {
            case ConfigurationTarget.Global:
                return LocalizedConstants.ConnectionConfig.globalConfig;
            case ConfigurationTarget.Workspace:
                return LocalizedConstants.ConnectionConfig.workspaceConfig;
            case ConfigurationTarget.WorkspaceFolder: {
                const folderName = vscode.workspace.workspaceFolders?.find(
                    (folder) => folder.uri.toString() === location.workspaceFolderUri,
                )?.name;
                if (!folderName) {
                    throw new Error(
                        `Workspace folder for configuration location '${location.workspaceFolderUri}' not found`,
                    );
                }
                return LocalizedConstants.ConnectionConfig.workspaceFolderConfig(folderName);
            }
        }
    }

    private getParentGroupOrThrow(parentId: string, groups: IConnectionGroup[]): IConnectionGroup {
        const parentGroup = groups.find((group) => group.id === parentId);
        if (!parentGroup) {
            throw new Error(LocalizedConstants.ConnectionConfig.parentGroupNotFound(parentId));
        }
        return parentGroup;
    }

    private validateGroupParent(updatedGroup: IConnectionGroup, groups: IConnectionGroup[]): void {
        this.validateParentHierarchy(updatedGroup.parentId, groups, updatedGroup);
    }

    private validateParentHierarchy(
        parentId: string | undefined,
        groups: IConnectionGroup[],
        updatedGroup?: IConnectionGroup,
    ): void {
        if (!parentId || parentId === ConnectionConfig.ROOT_GROUP_ID) {
            return;
        }

        const selectedParent = this.getParentGroupOrThrow(parentId, groups);
        const visitedGroupIds = new Set(updatedGroup ? [updatedGroup.id] : []);
        let ancestor = selectedParent;

        while (ancestor.id !== ConnectionConfig.ROOT_GROUP_ID) {
            if (visitedGroupIds.has(ancestor.id)) {
                throw new Error(
                    updatedGroup
                        ? LocalizedConstants.ConnectionConfig.groupMoveCreatesCycle(
                              updatedGroup.name,
                              selectedParent.name,
                          )
                        : LocalizedConstants.ConnectionConfig.groupHierarchyContainsCycle,
                );
            }

            visitedGroupIds.add(ancestor.id);
            if (!ancestor.parentId || ancestor.parentId === ConnectionConfig.ROOT_GROUP_ID) {
                return;
            }
            ancestor = this.getParentGroupOrThrow(ancestor.parentId, groups);
        }
    }

    private applyConfigLocation(
        item: IConnectionProfile | IConnectionGroup,
        location: ConfigLocation,
    ): void {
        item.configSource = location.configSource;
        if (location.workspaceFolderUri) {
            item.workspaceFolderUri = location.workspaceFolderUri;
        } else {
            delete item.workspaceFolderUri;
        }
    }

    private isSameConfigLocation(
        item: IConnectionProfile | IConnectionGroup,
        location: ConfigLocation,
    ): boolean {
        return (
            item.configSource === location.configSource &&
            item.workspaceFolderUri === location.workspaceFolderUri
        );
    }

    private getConfigLocationKey(location: ConfigLocation): string {
        return `${location.configSource}:${location.workspaceFolderUri ?? ""}`;
    }

    private getWorkspaceFolderLocations(): ConfigLocation[] {
        // Single-folder settings are already exposed as workspaceValue; avoid reading them twice.
        if (!vscode.workspace.workspaceFile) {
            return [];
        }

        return (vscode.workspace.workspaceFolders ?? []).map((folder) => ({
            configSource: ConfigurationTarget.WorkspaceFolder,
            workspaceFolderUri: folder.uri.toString(),
        }));
    }

    private getConfigurationForLocation(location: ConfigLocation): vscode.WorkspaceConfiguration {
        const resource =
            location.configSource === ConfigurationTarget.WorkspaceFolder
                ? vscode.Uri.parse(location.workspaceFolderUri)
                : undefined;
        return vscode.workspace.getConfiguration(Constants.extensionName, resource);
    }

    /**
     * Filters groups whose parent hierarchy is invalid and notifies the user once per session.
     */
    private filterInvalidGroups(groups: IConnectionGroup[]): IConnectionGroup[] {
        const orderedGroups = [
            ...groups.filter((group) => group.configSource === ConfigurationTarget.Global),
            ...groups.filter((group) => group.configSource !== ConfigurationTarget.Global),
        ];

        const uniqueGroups = this.removeDuplicateGroupIds(orderedGroups);

        return this.removeGroupsWithUnknownParents(uniqueGroups);
    }

    /**
     * Removes groups whose parent ID does not refer to another known group.
     * Emits a warning once per session if any invalid parents are found.
     */
    private removeGroupsWithUnknownParents(groups: IConnectionGroup[]): IConnectionGroup[] {
        const knownGroupIds = new Set<string>([ConnectionConfig.ROOT_GROUP_ID]);
        for (const group of groups) {
            knownGroupIds.add(group.id);
        }

        const invalidGroups: IConnectionGroup[] = [];
        const groupsToKeep: IConnectionGroup[] = [];

        for (const group of groups) {
            const parentId =
                group.id === ConnectionConfig.ROOT_GROUP_ID
                    ? ConnectionConfig.ROOT_GROUP_ID
                    : group.parentId;

            if (parentId && knownGroupIds.has(parentId)) {
                groupsToKeep.push(group);
            } else {
                invalidGroups.push(group);
            }
        }

        if (invalidGroups.length > 0 && !this._hasDisplayedGroupParentWarning) {
            this._hasDisplayedGroupParentWarning = true;
            const orphanedGroupsMessage =
                LocalizedConstants.Connection.orphanedConnectionGroupsWarning(
                    invalidGroups.map((group) => group.name).join(", "),
                );

            void vscode.window.showWarningMessage(orphanedGroupsMessage);
        }

        return groupsToKeep;
    }

    /**
     * Removes groups with duplicate IDs, preserving the first occurrence.
     */
    private removeDuplicateGroupIds(groups: IConnectionGroup[]): IConnectionGroup[] {
        const seenIds = new Set<string>();
        const groupsToKeep: IConnectionGroup[] = [];

        for (const group of groups) {
            if (seenIds.has(group.id)) {
                continue;
            }

            seenIds.add(group.id);
            groupsToKeep.push(group);
        }

        return groupsToKeep;
    }

    /**
     * Removes connections whose group IDs aren't known and warns once per session.
     */
    private removeConnectionsWithUnknownGroups(
        connections: IConnectionProfile[],
        knownGroupIds: Set<string>,
    ): IConnectionProfile[] {
        const filteredConnections: IConnectionProfile[] = [];
        const orphanedConnections: IConnectionProfile[] = [];

        for (const connection of connections) {
            if (connection.groupId && knownGroupIds.has(connection.groupId)) {
                filteredConnections.push(connection);
            } else {
                orphanedConnections.push(connection);
            }
        }

        if (orphanedConnections.length > 0 && !this._hasDisplayedOrphanedConnectionWarning) {
            this._hasDisplayedOrphanedConnectionWarning = true;
            const orphanedConnectionsMessage =
                LocalizedConstants.Connection.orphanedConnectionsWarning(
                    orphanedConnections.map((conn) => getConnectionDisplayName(conn)),
                );

            void vscode.window.showWarningMessage(orphanedConnectionsMessage);
        }

        return filteredConnections;
    }

    /**
     * Removes duplicate connection IDs, preserving the first occurrence (preferring user/global entries).
     */
    private removeDuplicateConnectionIds(connections: IConnectionProfile[]): IConnectionProfile[] {
        const seenIds = new Set<string>();
        const connectionsToKeep: IConnectionProfile[] = [];

        for (const connection of connections) {
            if (connection.id) {
                if (seenIds.has(connection.id)) {
                    continue;
                }

                seenIds.add(connection.id);
            }

            connectionsToKeep.push(connection);
        }

        return connectionsToKeep;
    }

    private getArrayFromSettings<T>(
        configSection: string,
        location: ConfigLocation = { configSource: ConfigurationTarget.Global },
    ): T[] {
        const configValue = this.getConfigurationForLocation(location).inspect<T[]>(configSection);
        if (!configValue) {
            return [];
        }
        if (location.configSource === ConfigurationTarget.Global) {
            return configValue.globalValue ?? [];
        }
        if (location.configSource === ConfigurationTarget.WorkspaceFolder) {
            return configValue.workspaceFolderValue ?? [];
        }
        return configValue.workspaceValue ?? [];
    }

    //#endregion
}
