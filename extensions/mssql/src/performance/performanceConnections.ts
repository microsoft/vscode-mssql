/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { IConnectionInfo } from "vscode-mssql";
import ConnectionManager from "../controllers/connectionManager";
import {
    PreparedConnection,
    ProfileSecretSource,
    ProfileTokenSource,
    StoredConnectionProfile,
    prepareConnection,
} from "../services/metadata/profileAuthAdapter";
import { vscodeSqlTokenSource } from "../services/sqlDataPlane/vscodeSqlTokenSource";
import { PerformanceUnavailable } from "../sharedInterfaces/performanceDashboard";
import { unavailable, unavailableFromError } from "./performanceSessionPool";

export interface ResolvedPerformanceConnection {
    readonly connection: PreparedConnection;
    /** The connection's database, or an empty string for the login's default database. */
    readonly database: string;
}

/** Finds the saved connection profile that a dashboard names. */
export interface PerformanceConnectionResolver {
    resolve(profileId: string): Promise<ResolvedPerformanceConnection | PerformanceUnavailable>;
}

/**
 * Resolves saved profile IDs through the connection manager. The data plane opens its own
 * sessions with the same credentials: the secret from the credential store, or a token from the
 * Microsoft Entra account.
 */
export class ConnectionManagerPerformanceResolver implements PerformanceConnectionResolver {
    private readonly _secrets: ProfileSecretSource;

    constructor(
        private readonly _connectionManager: ConnectionManager,
        private readonly _tokens: ProfileTokenSource = vscodeSqlTokenSource,
    ) {
        this._secrets = {
            lookupPassword: async (credentials) => {
                const info = credentials as IConnectionInfo;
                return info.password
                    ? info.password
                    : this._connectionManager.connectionStore.lookupPassword(info);
            },
        };
    }

    async resolve(
        profileId: string,
    ): Promise<ResolvedPerformanceConnection | PerformanceUnavailable> {
        const profile =
            await this._connectionManager.connectionStore.connectionConfig.getConnectionById(
                profileId,
            );
        if (!profile) {
            return unavailable("connectionNotFound");
        }
        let connection: PreparedConnection;
        try {
            connection = prepareConnection(
                profile as StoredConnectionProfile,
                this._secrets,
                this._tokens,
            );
        } catch (error) {
            return unavailableFromError(error);
        }
        return { connection, database: profile.database ?? "" };
    }
}
