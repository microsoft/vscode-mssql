/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { PlatformInfo } from "../common/platform";

/** What the statements of a script may use on the server that they are written for. */
export interface Dialect {
    /** Columns of the option lists of rowstore indexes. */
    readonly indexOptions: "full" | "azure" | "none";
    readonly filegroups: boolean;
    /** Keys are `NOT ENFORCED` and nonclustered. */
    readonly keysNotEnforced: boolean;
    /** Tables have a distribution and their own form of partitions. */
    readonly distribution: boolean;
    readonly lockEscalation: boolean;
    /** `sp_addrolemember` in place of `ALTER ROLE … ADD MEMBER`. */
    readonly roleProcedures: boolean;
    /** `SET ANSI_NULLS` and `SET QUOTED_IDENTIFIER` before each object. */
    readonly sessionSettings: boolean;
    readonly createOrAlter: boolean;
    readonly dropIfExists: boolean;
    /** A server of its own, not a shared one: its logins have a default database and password rules. */
    readonly ownServer: boolean;
    readonly crossDatabaseNames: boolean;
    /** `VALUES (…), (…)`. */
    readonly rowConstructors: boolean;
    /** SET LOCK_TIMEOUT and SET XACT_ABORT. */
    readonly lockSettings: boolean;
    /** False for the endpoints that show tables of a lake: something else creates those tables. */
    readonly createsTables: boolean;
}

export function dialectOf(info: PlatformInfo, productVersion?: string): Dialect {
    const [major = 0, , build = 0] = (productVersion ?? "").split(".").map(Number);
    const version = info.majorVersion ?? 13;
    // SQL Server 2016 has CREATE OR ALTER from Service Pack 1.
    const old2016 = info.platform === "sqlServer" && major === 13 && build < 4001;
    const base: Dialect = {
        indexOptions: "full",
        filegroups: true,
        keysNotEnforced: false,
        distribution: false,
        lockEscalation: true,
        roleProcedures: false,
        sessionSettings: true,
        createOrAlter: version >= 13 && !old2016,
        dropIfExists: version >= 13,
        ownServer: true,
        crossDatabaseNames: true,
        rowConstructors: true,
        lockSettings: true,
        createsTables: true,
    };
    switch (info.platform) {
        case "azureSqlDatabase":
        case "fabricSqlDatabase":
            return {
                ...base,
                indexOptions: "azure",
                filegroups: false,
                ownServer: false,
                crossDatabaseNames: false,
            };
        case "synapseDedicated":
        case "synapseServerless":
        case "fabricWarehouse":
        case "fabricSqlAnalyticsEndpoint": {
            const dedicated = info.platform === "synapseDedicated";
            return {
                ...base,
                indexOptions: "none",
                filegroups: false,
                keysNotEnforced: true,
                distribution: dedicated,
                lockEscalation: false,
                roleProcedures: dedicated,
                ownServer: false,
                createOrAlter: !dedicated,
                dropIfExists: !dedicated,
                rowConstructors: !dedicated,
                lockSettings: false,
                createsTables:
                    info.platform !== "synapseServerless" &&
                    info.platform !== "fabricSqlAnalyticsEndpoint",
            };
        }
        default:
            return base;
    }
}
