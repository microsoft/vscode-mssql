/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as vscode from "vscode";
import { randomUUID } from "crypto";
import type MainController from "../controllers/mainController";
import { ConnectionProfile } from "../models/connectionProfile";
import { IConnectionProfile } from "../models/interfaces";
import { AuthenticationType } from "../sharedInterfaces/connectionDialog";
import { ConnectionChoice } from "../sharedInterfaces/sqlApp/sqlApp";
import { getConnectionDisplayName } from "../models/connectionInfo";
import { ExistingDatabaseInfo } from "./sqlAppModel";
import { TreeNodeInfo } from "../objectExplorer/nodes/treeNodeInfo";
import { SqlApp as Loc } from "../constants/locConstants";

/** The connection group that holds every SQL app's connection. */
export const sqlAppsGroupName = "SQL apps";

/** Saved connections and the "SQL apps" group, through the extension's connection store. */
export class SqlAppConnections {
    constructor(private readonly _main: MainController) {}

    private get store() {
        return this._main.connectionManager.connectionStore;
    }

    public async listProfiles(): Promise<IConnectionProfile[]> {
        return this.store.connectionConfig.getConnections();
    }

    public async listChoices(): Promise<ConnectionChoice[]> {
        const profiles = await this.listProfiles();
        return profiles.map((p) => ({
            id: p.id,
            label: getConnectionDisplayName(p),
            detail: [p.server, p.database].filter(Boolean).join(" · "),
        }));
    }

    public async getProfile(id: string): Promise<IConnectionProfile | undefined> {
        return this.store.connectionConfig.getConnectionById(id);
    }

    /** The id of the "SQL apps" group under the root, created when missing. */
    public async ensureGroup(): Promise<string> {
        const config = this.store.connectionConfig;
        const rootId = config.getRootGroup()?.id;
        const groups = await config.getGroups();
        const existing = groups.find(
            (g) => g.name === sqlAppsGroupName && (!g.parentId || g.parentId === rootId),
        );
        if (existing) {
            return existing.id;
        }
        const group = {
            id: randomUUID(),
            name: sqlAppsGroupName,
            parentId: rootId,
            description: Loc.groupDescription,
            configSource: vscode.ConfigurationTarget.Global,
        };
        await config.addGroup(group);
        return group.id;
    }

    /**
     * Saves the profile for a project's container in the "SQL apps" group. It signs in as the
     * app user to appdb, the same login the app uses; the password goes to the credential store.
     */
    public async saveContainerProfile(info: {
        profileName: string;
        containerName: string;
        engine: IConnectionProfile["containerEngine"];
        port: number;
        database: string;
        user: string;
        password: string;
    }): Promise<string> {
        const groupId = await this.ensureGroup();
        const connection = new ConnectionProfile();
        Object.assign(connection, {
            server: `localhost,${info.port}`,
            database: info.database,
            profileName: info.profileName,
            containerName: info.containerName,
            containerEngine: info.engine,
            groupId,
            trustServerCertificate: true,
            encrypt: "Mandatory",
            authenticationType: AuthenticationType.SqlLogin,
            user: info.user,
            password: info.password,
            savePassword: true,
            emptyPasswordInput: false,
            configSource: vscode.ConfigurationTarget.Global,
        } satisfies Partial<ConnectionProfile>);
        const saved = await this.store.saveProfile(connection);
        return saved.id;
    }

    /** What .env needs from a saved connection. The password only for SQL logins that saved one. */
    public async readForEnv(id: string): Promise<ExistingDatabaseInfo | undefined> {
        const profile = await this.getProfile(id);
        if (!profile) {
            return undefined;
        }
        const entra = profile.authenticationType !== AuthenticationType.SqlLogin;
        let password: string | undefined;
        if (!entra && profile.savePassword) {
            try {
                password = (await this.store.lookupPassword(profile)) || undefined;
            } catch {
                password = undefined;
            }
        }
        return {
            server: profile.server,
            databaseName: profile.database ?? "",
            user: entra ? "" : (profile.user ?? ""),
            password,
            entra,
        };
    }

    /** Connects the profile in the Connections view and reveals it. */
    public async reveal(id: string): Promise<TreeNodeInfo | undefined> {
        const profile = await this.getProfile(id);
        if (!profile) {
            return undefined;
        }
        const node = await this._main.createObjectExplorerSession(profile);
        if (node) {
            await this._main.objectExplorerTree?.reveal(node, {
                focus: true,
                select: true,
                expand: true,
            });
        }
        return node;
    }

    public async remove(id: string): Promise<boolean> {
        const profile = await this.getProfile(id);
        return profile ? this.store.removeProfile(profile) : false;
    }
}
