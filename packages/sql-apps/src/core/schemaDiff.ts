/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Compares the app's tables on this machine with the tables online. Types are compared in one
 * form, so "datetime2" from an entity spec equals "datetime2(7)" from the database.
 */

import type { SchemaSnapshotColumn, SchemaSnapshotEntity } from "./schemaSnapshot";

/** Types whose default scale is 7: datetime2 means datetime2(7). */
const DEFAULT_SCALE_7 = new Set(["datetime2", "time", "datetimeoffset"]);
/** Types whose default length is 1: varchar means varchar(1). */
const DEFAULT_LENGTH_1 = new Set(["char", "varchar", "nchar", "nvarchar", "binary", "varbinary"]);
const ALIASES: Record<string, string> = {
    rowversion: "timestamp",
    integer: "int",
    dec: "decimal",
    "double precision": "float",
};

/** One spelling for each SQL type: lower case, default sizes written out or left out. */
export function normalizeSqlType(type: string): string {
    const text = type.trim().toLowerCase().replace(/\s+/g, " ");
    const match = /^([a-z][a-z0-9_ ]*?)\s*(?:\(\s*([^)]*?)\s*\))?$/.exec(text);
    if (!match) {
        return text.replace(/\s/g, "");
    }
    const base = ALIASES[match[1].trim()] ?? match[1].trim();
    const args = (match[2] ?? "")
        .split(",")
        .map((a) => a.trim())
        .filter(Boolean);
    if (base === "decimal" || base === "numeric") {
        return `${base}(${args[0] ?? "18"},${args[1] ?? "0"})`;
    }
    if (DEFAULT_SCALE_7.has(base)) {
        return args.length === 0 || args[0] === "7" ? base : `${base}(${args[0]})`;
    }
    if (base === "float") {
        return args.length === 0 || Number(args[0]) > 24 ? "float" : "real";
    }
    if (DEFAULT_LENGTH_1.has(base)) {
        return `${base}(${args[0] ?? "1"})`;
    }
    return args.length > 0 ? `${base}(${args.join(",")})` : base;
}

/** A column's type as an entity spec writes it, from the database catalog (sys.columns). */
export function formatSqlType(
    typeName: string,
    maxLength: number,
    precision: number,
    scale: number,
): string {
    const base = typeName.toLowerCase();
    if (base === "nvarchar" || base === "nchar") {
        return `${base}(${maxLength === -1 ? "max" : maxLength / 2})`;
    }
    if (base === "varchar" || base === "char" || base === "varbinary" || base === "binary") {
        return `${base}(${maxLength === -1 ? "max" : maxLength})`;
    }
    if (base === "decimal" || base === "numeric") {
        return `${base}(${precision},${scale})`;
    }
    if (DEFAULT_SCALE_7.has(base)) {
        return scale === 7 ? base : `${base}(${scale})`;
    }
    return base;
}

export type SchemaChangeKind = "added" | "modified" | "deleted";

export interface SchemaColumnChange {
    name: string;
    change: SchemaChangeKind;
    /** For a modified column: what differs. */
    nullable?: { from: boolean; to: boolean };
    type?: { from: string; to: string };
}

export interface SchemaTableChange {
    name: string;
    /** Undefined when the table is the same on this machine and online. */
    change?: SchemaChangeKind;
    /** The table's columns: on this machine, or online for a deleted table. */
    columns: SchemaSnapshotColumn[];
    /** For a modified table: the columns that differ. */
    columnChanges: SchemaColumnChange[];
}

function tableKey(entity: SchemaSnapshotEntity): string {
    return `${entity.schema ?? "dbo"}.${entity.tableName ?? entity.name}`.toLowerCase();
}

function isNullable(column: SchemaSnapshotColumn): boolean {
    return Boolean(column.nullable) && !column.primaryKey;
}

function compareColumns(
    local: SchemaSnapshotColumn[],
    online: SchemaSnapshotColumn[],
): SchemaColumnChange[] {
    const remaining = new Map(online.map((c) => [c.name.toLowerCase(), c]));
    const changes: SchemaColumnChange[] = [];
    for (const column of local) {
        const before = remaining.get(column.name.toLowerCase());
        if (!before) {
            changes.push({ name: column.name, change: "added" });
            continue;
        }
        remaining.delete(column.name.toLowerCase());
        const typeNow = normalizeSqlType(column.type);
        const typeBefore = normalizeSqlType(before.type);
        if (typeNow !== typeBefore || isNullable(column) !== isNullable(before)) {
            changes.push({
                name: column.name,
                change: "modified",
                ...(isNullable(column) !== isNullable(before)
                    ? { nullable: { from: isNullable(before), to: isNullable(column) } }
                    : {}),
                ...(typeNow !== typeBefore ? { type: { from: typeBefore, to: typeNow } } : {}),
            });
        }
    }
    for (const gone of remaining.values()) {
        changes.push({ name: gone.name, change: "deleted" });
    }
    return changes;
}

/** Each table on this machine compared with the one online, then the online tables gone here. */
export function compareSchemas(
    local: SchemaSnapshotEntity[],
    online: SchemaSnapshotEntity[],
): SchemaTableChange[] {
    const remaining = new Map(online.map((e) => [tableKey(e), e]));
    const tables: SchemaTableChange[] = local.map((entity) => {
        const before = remaining.get(tableKey(entity));
        if (!before) {
            return {
                name: entity.name,
                change: "added",
                columns: entity.columns,
                columnChanges: [],
            };
        }
        remaining.delete(tableKey(entity));
        const columnChanges = compareColumns(entity.columns, before.columns);
        return {
            name: entity.name,
            ...(columnChanges.length > 0 ? { change: "modified" as const } : {}),
            columns: entity.columns,
            columnChanges,
        };
    });
    for (const gone of remaining.values()) {
        tables.push({
            name: gone.name,
            change: "deleted",
            columns: gone.columns,
            columnChanges: [],
        });
    }
    return tables;
}
