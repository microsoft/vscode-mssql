/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The app's tables on this machine and online, for showing which tables are not online yet.
 *
 * - On this machine: the local database when its container runs (so tables changed with SQL
 *   outside apply_schema show too), else the schema snapshot. Fabric apps: the entity classes.
 * - Online: the schema saved at the last deploy. Deploys from before that use the migrations.
 */

import * as fs from "node:fs";
import * as path from "node:path";
import type { SqlAppConfig } from "../types";
import {
    isLocalSqlContainerRunning,
    readLocalDatabaseColumns,
    readLocalSqlCredentials,
} from "./localSql";
import { readRayfinSchema } from "./rayfinSchemaGenerator";
import { compareSchemas, formatSqlType, type SchemaTableChange } from "./schemaDiff";
import {
    readSchemaSnapshot,
    type SchemaSnapshotColumn,
    type SchemaSnapshotEntity,
} from "./schemaSnapshot";

export const DEPLOYED_SCHEMA_REL_PATH = path.join(".sqlapps", "deployed-schema.json");

/** How long reading the local database may take before the snapshot is used instead. */
const LOCAL_READ_TIMEOUT_MS = 15_000;

export type LocalSchemaSource = "database" | "snapshot" | "rayfin";

export interface SchemaState {
    /** Where the tables on this machine were read from. */
    localSource: LocalSchemaSource;
    /** The app is online, so the tables are compared with it. */
    deployed: boolean;
    /** The tables on this machine, then the online tables deleted here. */
    tables: SchemaTableChange[];
}

/** The tables of the app's schema as the deploy sends them: what is online after a deploy. */
function deployableSchema(appDir: string, config: SqlAppConfig): SchemaSnapshotEntity[] {
    return config.stack === "fabric-rayfin"
        ? readRayfinSchema(appDir)
        : readSchemaSnapshot(appDir).entities;
}

/** Saves the schema the deploy sent, after a deploy that finished. */
export function saveDeployedSchema(appDir: string, config: SqlAppConfig): void {
    const filePath = path.join(appDir, DEPLOYED_SCHEMA_REL_PATH);
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const content = {
        savedAt: new Date().toISOString(),
        entities: deployableSchema(appDir, config),
    };
    fs.writeFileSync(filePath, `${JSON.stringify(content, undefined, 2)}\n`, "utf8");
}

/** After the app is deleted online. */
export function forgetDeployedSchema(appDir: string): void {
    fs.rmSync(path.join(appDir, DEPLOYED_SCHEMA_REL_PATH), { force: true });
}

/** The tables online; undefined when the app is not online. */
export function readDeployedSchema(
    appDir: string,
    config: SqlAppConfig,
): SchemaSnapshotEntity[] | undefined {
    const online = config.online;
    if (!online?.url) {
        return undefined;
    }
    try {
        const saved = JSON.parse(
            fs.readFileSync(path.join(appDir, DEPLOYED_SCHEMA_REL_PATH), "utf8"),
        ) as { entities?: SchemaSnapshotEntity[] };
        if (Array.isArray(saved.entities)) {
            return saved.entities;
        }
    } catch {
        // Deployed before the schema was saved at deploy.
    }
    // Tables changed since are counted as online as they are now: older deploys did not record
    // their columns.
    if (config.stack === "fabric-rayfin") {
        const deployedAt = online.lastDeployedAt ? Date.parse(online.lastDeployedAt) : 0;
        return readRayfinSchema(appDir).filter((e) => Date.parse(e.updatedAt) <= deployedAt);
    }
    const last = online.lastDeployedMigration ?? 0;
    return readSchemaSnapshot(appDir).entities.filter((e) => (e.migration ?? 0) <= last);
}

/** The app's tables in the local database; undefined when it can't be read now. */
async function readLocalDatabaseSchema(
    appDir: string,
    config: SqlAppConfig,
): Promise<SchemaSnapshotEntity[] | undefined> {
    const creds = readLocalSqlCredentials();
    if (!creds || !(await isLocalSqlContainerRunning())) {
        return undefined;
    }
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<undefined>((resolve) => {
        timer = setTimeout(() => resolve(undefined), LOCAL_READ_TIMEOUT_MS);
    });
    try {
        const rows = await Promise.race([
            readLocalDatabaseColumns(config.databaseName, creds),
            timeout,
        ]);
        if (!rows) {
            return undefined;
        }
        // Entity names come from the snapshot; tables made outside apply_schema use their name.
        const known = readSchemaSnapshot(appDir).entities;
        const entities = new Map<string, SchemaSnapshotEntity>();
        for (const row of rows) {
            const key = `${row.schema}.${row.table}`.toLowerCase();
            let entity = entities.get(key);
            if (!entity) {
                const match = known.find(
                    (e) => `${e.schema ?? "dbo"}.${e.tableName ?? e.name}`.toLowerCase() === key,
                );
                entity = {
                    name: match?.name ?? row.table,
                    columns: [],
                    ...(match && match.name !== row.table ? { tableName: row.table } : {}),
                    ...(row.schema.toLowerCase() !== "dbo" ? { schema: row.schema } : {}),
                    ...(match?.internal ? { internal: true } : {}),
                    updatedAt: match?.updatedAt ?? new Date(0).toISOString(),
                };
                entities.set(key, entity);
            }
            const column: SchemaSnapshotColumn = {
                name: row.column,
                type: formatSqlType(row.typeName, row.maxLength, row.precision, row.scale),
                ...(row.primaryKey ? { primaryKey: true } : {}),
                ...(row.referencesTable
                    ? { references: row.referencesTable, referencesColumn: row.referencesColumn }
                    : {}),
                ...(row.nullable && !row.primaryKey ? { nullable: true } : {}),
                ...(row.identity ? { identity: true } : {}),
                ...(row.hasDefault ? { hasDefault: true } : {}),
            };
            entity.columns.push(column);
        }
        return [...entities.values()];
    } catch {
        return undefined;
    } finally {
        clearTimeout(timer);
    }
}

/** The app's tables on this machine, compared with the tables online. */
export async function getSchemaState(appDir: string, config: SqlAppConfig): Promise<SchemaState> {
    let localSource: LocalSchemaSource;
    let local: SchemaSnapshotEntity[];
    if (config.stack === "fabric-rayfin") {
        localSource = "rayfin";
        local = readRayfinSchema(appDir);
    } else {
        const fromDatabase = await readLocalDatabaseSchema(appDir, config);
        localSource = fromDatabase ? "database" : "snapshot";
        local = fromDatabase ?? readSchemaSnapshot(appDir).entities;
    }
    const online = readDeployedSchema(appDir, config);
    if (!online) {
        // Nothing to compare with before the first deploy: no marks.
        return {
            localSource,
            deployed: false,
            tables: local.map((e) => ({ name: e.name, columns: e.columns, columnChanges: [] })),
        };
    }
    return { localSource, deployed: true, tables: compareSchemas(local, online) };
}
