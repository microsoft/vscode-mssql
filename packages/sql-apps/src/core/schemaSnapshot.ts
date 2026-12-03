/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * A small record of the app's tables, kept up to date by apply_schema. Editors read it to show the
 * schema (for example while an agent builds the app) without connecting to the database or
 * parsing migrations.
 */

import * as fs from "node:fs";
import * as path from "node:path";
import type { ColumnSpec, EntitySpec } from "../types";

export const SCHEMA_SNAPSHOT_REL_PATH = path.join(".sqlapps", "schema.json");

export interface SchemaSnapshotColumn {
    name: string;
    type: string;
    primaryKey?: boolean;
    /** The table this column refers to, when it is a foreign key. */
    references?: string;
    /** The referenced column (with `references`). */
    referencesColumn?: string;
    nullable?: boolean;
    /** The database sets the value (IDENTITY). */
    identity?: boolean;
    /** The column has a DEFAULT, so a new row does not need a value. */
    hasDefault?: boolean;
}

export interface SchemaSnapshotEntity {
    name: string;
    columns: SchemaSnapshotColumn[];
    /** The table, when it differs from the entity name. */
    tableName?: string;
    /** The table's database schema, when it is not dbo. */
    schema?: string;
    /** The API path, e.g. "/Items" (Azure stacks). */
    restPath?: string;
    /** True when the table is not exposed through the API. */
    internal?: boolean;
    /** The migration that created the table (Azure stacks). */
    migration?: number;
    /** The last migration that changed the table's columns (Azure stacks). */
    changedInMigration?: number;
    updatedAt: string;
}

export interface SchemaSnapshot {
    entities: SchemaSnapshotEntity[];
}

export function readSchemaSnapshot(appDir: string): SchemaSnapshot {
    try {
        const raw = fs.readFileSync(path.join(appDir, SCHEMA_SNAPSHOT_REL_PATH), "utf8");
        const parsed = JSON.parse(raw) as Partial<SchemaSnapshot>;
        return { entities: Array.isArray(parsed.entities) ? parsed.entities : [] };
    } catch {
        return { entities: [] };
    }
}

/**
 * Adds the entities to the snapshot. Azure migrations create a table only when it does not exist,
 * so an existing table keeps its columns there (`replaceExisting: false`). Rayfin rewrites the
 * entity class each time, so the newest definition wins (`replaceExisting: true`).
 */
function normalizeRestPath(restPath: string): string {
    return restPath.startsWith("/") ? restPath : `/${restPath}`;
}

/** How the snapshot records a column. */
export function snapshotColumn(c: ColumnSpec): SchemaSnapshotColumn {
    return {
        name: c.name,
        type: c.type,
        ...(c.primaryKey ? { primaryKey: true } : {}),
        ...(c.references
            ? { references: c.references.table, referencesColumn: c.references.column }
            : {}),
        ...(c.nullable && !c.primaryKey ? { nullable: true } : {}),
        ...(c.identity ? { identity: true } : {}),
        ...(c.defaultSql ? { hasDefault: true } : {}),
    };
}

function writeSchemaSnapshot(appDir: string, snapshot: SchemaSnapshot): void {
    const filePath = path.join(appDir, SCHEMA_SNAPSHOT_REL_PATH);
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, `${JSON.stringify(snapshot, undefined, 2)}\n`, "utf8");
}

/** A table that exists and was changed: its columns after the change. */
export interface SchemaSnapshotUpdate {
    name: string;
    columns: SchemaSnapshotColumn[];
    restPath?: string;
    internal?: boolean;
    /** The columns changed (not only the API settings). */
    tableChanged: boolean;
}

/** Changes existing tables and removes dropped ones (Azure stacks). */
export function updateSchemaSnapshot(
    appDir: string,
    change: { updated: SchemaSnapshotUpdate[]; dropped: string[]; migration?: number },
): void {
    if (change.updated.length === 0 && change.dropped.length === 0) {
        return;
    }
    const snapshot = readSchemaSnapshot(appDir);
    const now = new Date().toISOString();
    const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
    for (const update of change.updated) {
        const entity = snapshot.entities.find((e) => same(e.name, update.name));
        if (!entity) {
            continue;
        }
        entity.columns = update.columns;
        if (update.restPath) {
            entity.restPath = normalizeRestPath(update.restPath);
        }
        if (update.internal) {
            entity.internal = true;
            delete entity.restPath;
        } else {
            delete entity.internal;
        }
        if (update.tableChanged) {
            if (change.migration !== undefined) {
                entity.changedInMigration = change.migration;
            }
            entity.updatedAt = now;
        }
    }
    const dropped = change.dropped.map((name) => {
        const entity = snapshot.entities.find((e) => same(e.name, name));
        return (entity?.tableName ?? entity?.name ?? name).toLowerCase();
    });
    snapshot.entities = snapshot.entities.filter(
        (e) => !change.dropped.some((name) => same(e.name, name)),
    );
    // Their foreign keys were dropped with the table.
    for (const entity of snapshot.entities) {
        for (const column of entity.columns) {
            if (column.references && dropped.includes(column.references.toLowerCase())) {
                delete column.references;
                delete column.referencesColumn;
            }
        }
    }
    writeSchemaSnapshot(appDir, snapshot);
}

export function recordSchemaSnapshot(
    appDir: string,
    entities: EntitySpec[],
    options: {
        migration?: number;
        replaceExisting: boolean;
        /** Record the API path of each exposed entity (Data API builder stacks). */
        restPaths?: boolean;
    },
): { added: string[] } {
    const snapshot = readSchemaSnapshot(appDir);
    const added: string[] = [];
    const now = new Date().toISOString();
    for (const entity of entities) {
        const next: SchemaSnapshotEntity = {
            name: entity.name,
            columns: entity.columns.map(snapshotColumn),
            ...(entity.tableName && entity.tableName !== entity.name
                ? { tableName: entity.tableName }
                : {}),
            ...(entity.schema && entity.schema.toLowerCase() !== "dbo"
                ? { schema: entity.schema }
                : {}),
            ...(options.restPaths && !entity.internal
                ? { restPath: normalizeRestPath(entity.restPath ?? `/${entity.name}`) }
                : {}),
            ...(entity.internal ? { internal: true } : {}),
            ...(options.migration !== undefined ? { migration: options.migration } : {}),
            updatedAt: now,
        };
        const index = snapshot.entities.findIndex(
            (e) => e.name.toLowerCase() === entity.name.toLowerCase(),
        );
        if (index < 0) {
            snapshot.entities.push(next);
            added.push(entity.name);
        } else if (options.replaceExisting) {
            snapshot.entities[index] = next;
        }
    }
    writeSchemaSnapshot(appDir, snapshot);
    return { added };
}
