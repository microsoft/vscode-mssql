/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import type { ColumnSpec, EntityPermissionSpec, EntitySpec } from "../types";
import {
    type SchemaSnapshotColumn,
    type SchemaSnapshotEntity,
    type SchemaSnapshotUpdate,
    snapshotColumn,
} from "./schemaSnapshot";
import { normalizeSqlType } from "./schemaDiff";

export interface DabConfigDocument {
    $schema: string;
    "data-source": {
        "database-type": "mssql";
        "connection-string": string;
        options?: {
            "set-session-context"?: boolean;
        };
    };
    runtime: {
        rest: { enabled: boolean; path: string };
        graphql: { enabled: boolean; path: string };
        mcp?: { enabled: boolean };
        host: {
            mode: "development" | "production";
            cors?: {
                origins: string[];
                "allow-credentials": boolean;
            };
            authentication: {
                provider: "Simulator" | "AppService" | "EntraId" | "Custom";
                jwt?: {
                    issuer: string;
                    audience: string;
                };
            };
        };
    };
    entities: Record<string, DabEntityDefinition>;
}

export interface DabEntityDefinition {
    source: {
        object: string;
        type: "table" | "view" | "stored-procedure";
        "key-fields"?: string[];
    };
    rest?: {
        enabled?: boolean;
        path?: string;
    };
    graphql?: {
        enabled?: boolean;
    };
    permissions: Array<{
        role: string;
        actions: Array<{ action: string } | string>;
    }>;
}

export interface GeneratedSchemaArtifacts {
    migrationFileName: string;
    migrationNumber: number;
    sql: string;
    /** False when no table changes (only API settings, or nothing): no migration is needed. */
    hasSqlChanges: boolean;
    dabConfig: DabConfigDocument;
    exposedEntities: string[];
    internalEntities: string[];
    /** Tables created, changed, and dropped by the migration. */
    created: string[];
    altered: string[];
    dropped: string[];
    /** New tables, with their columns, for the schema snapshot. */
    createdEntities: EntitySpec[];
    /** Existing tables named in the request, with their columns after the change. */
    updatedEntities: SchemaSnapshotUpdate[];
    /** Things the caller should know, e.g. a column to drop that was not there. */
    notes: string[];
}

export interface SchemaChangeOptions {
    /** The app's tables (the schema snapshot): their entities change them, not create them. */
    existing?: SchemaSnapshotEntity[];
    /** Entities whose tables are dropped. */
    dropEntities?: string[];
}

const IDENTIFIER_PATTERN = /^[A-Za-z_][A-Za-z0-9_]{0,127}$/;
const SAFE_SQL_TYPE_PATTERN = /^[A-Za-z][A-Za-z0-9_]*(\s*\(\s*(\d+(\s*,\s*\d+)?|max)\s*\))?$/i;

function assertSafeIdentifier(value: string, label: string): string {
    if (!IDENTIFIER_PATTERN.test(value)) {
        throw new Error(
            `Invalid ${label} "${value}". Identifiers must start with a letter or underscore and contain only letters, digits, and underscores (max 128 chars).`,
        );
    }
    return value;
}

function assertSafeSqlType(value: string, columnName: string): string {
    const trimmed = value.trim();
    if (!SAFE_SQL_TYPE_PATTERN.test(trimmed)) {
        throw new Error(`Invalid SQL type "${value}" for column "${columnName}".`);
    }
    return trimmed;
}

function quoteId(id: string): string {
    return `[${id.replace(/\]/g, "]]")}]`;
}

function slugifyMigrationName(name: string): string {
    const slug = name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "");
    return slug || "update_schema";
}

function normalizeColumns(entity: EntitySpec): {
    columns: ColumnSpec[];
    primaryKeys: string[];
} {
    if (!entity.columns || entity.columns.length === 0) {
        throw new Error(`Entity "${entity.name}" must define at least one column.`);
    }

    const columns = entity.columns.map((col) => ({ ...col }));
    const explicitPks = columns.filter((col) => col.primaryKey).map((col) => col.name);

    // Spec default: every table gets a primary key.
    if (explicitPks.length === 0) {
        const existingId = columns.find((col) => col.name.toLowerCase() === "id");
        if (existingId) {
            existingId.primaryKey = true;
            existingId.nullable = false;
            explicitPks.push(existingId.name);
        } else {
            columns.unshift({
                name: "Id",
                type: "int",
                primaryKey: true,
                identity: true,
                nullable: false,
            });
            explicitPks.push("Id");
        }
    }

    return { columns, primaryKeys: explicitPks };
}

/** The entity with the columns its table gets, including the default `Id` key. */
export function normalizeEntityColumns(entity: EntitySpec): EntitySpec {
    return { ...entity, columns: normalizeColumns(entity).columns };
}

function buildCreateTableSql(entity: EntitySpec): {
    sql: string;
    schema: string;
    tableName: string;
    primaryKeys: string[];
} {
    const schema = assertSafeIdentifier(entity.schema ?? "dbo", "schema name");
    const tableName = assertSafeIdentifier(entity.tableName ?? entity.name, "table name");
    const { columns, primaryKeys } = normalizeColumns(entity);

    const lines: string[] = [];
    for (const col of columns) {
        const colName = assertSafeIdentifier(col.name, "column name");
        const colType = assertSafeSqlType(col.type, colName);
        const parts = [`    ${quoteId(colName)} ${colType}`];
        if (col.identity) {
            parts.push("IDENTITY(1,1)");
        }
        parts.push(col.nullable && !col.primaryKey ? "NULL" : "NOT NULL");
        if (col.defaultSql) {
            parts.push(`DEFAULT (${col.defaultSql})`);
        }
        if (col.unique && !col.primaryKey) {
            parts.push("UNIQUE");
        }
        if (col.check) {
            parts.push(`CHECK (${col.check})`);
        }
        if (col.references) {
            const refSchema = assertSafeIdentifier(col.references.schema ?? "dbo", "ref schema");
            const refTable = assertSafeIdentifier(col.references.table, "ref table");
            const refCol = assertSafeIdentifier(col.references.column, "ref column");
            parts.push(`REFERENCES ${quoteId(refSchema)}.${quoteId(refTable)}(${quoteId(refCol)})`);
        }
        lines.push(parts.join(" "));
    }

    const pkConstraintName = `PK_${schema}_${tableName}`;
    const pkCols = primaryKeys
        .map((pk) => quoteId(assertSafeIdentifier(pk, "primary key")))
        .join(", ");
    lines.push(`    CONSTRAINT ${quoteId(pkConstraintName)} PRIMARY KEY CLUSTERED (${pkCols})`);

    const tableFullName = `${quoteId(schema)}.${quoteId(tableName)}`;
    const schemaGuard =
        schema.toLowerCase() !== "dbo"
            ? `IF SCHEMA_ID(N'${schema}') IS NULL EXEC(N'CREATE SCHEMA ${quoteId(schema)}');\nGO\n\n`
            : "";

    const sql = [
        `${schemaGuard}IF OBJECT_ID(N'${schema}.${tableName}', N'U') IS NULL`,
        `BEGIN`,
        `    CREATE TABLE ${tableFullName} (`,
        lines.join(",\n"),
        `    );`,
        `END;`,
        `GO`,
    ].join("\n");

    return { sql, schema, tableName, primaryKeys };
}

function sqlLiteral(value: string): string {
    return value.replace(/'/g, "''");
}

function referencesSql(col: ColumnSpec): string {
    const ref = col.references!;
    const refSchema = assertSafeIdentifier(ref.schema ?? "dbo", "ref schema");
    const refTable = assertSafeIdentifier(ref.table, "ref table");
    const refCol = assertSafeIdentifier(ref.column, "ref column");
    return `REFERENCES ${quoteId(refSchema)}.${quoteId(refTable)}(${quoteId(refCol)})`;
}

/**
 * Drops a column with what depends on it: its default, check, and foreign key constraints, and
 * the indexes and unique constraints that use it. SQL Server refuses to drop it otherwise.
 */
function dropColumnSql(schema: string, table: string, column: string): string {
    const object = sqlLiteral(`${schema}.${table}`);
    const full = `${quoteId(schema)}.${quoteId(table)}`;
    const alter = `N'ALTER TABLE ${full.replace(/'/g, "''")} DROP CONSTRAINT '`;
    return [
        `IF COL_LENGTH(N'${object}', N'${sqlLiteral(column)}') IS NOT NULL`,
        `BEGIN`,
        `    DECLARE @table int = OBJECT_ID(N'${object}');`,
        `    DECLARE @column int = COLUMNPROPERTY(@table, N'${sqlLiteral(column)}', 'ColumnId');`,
        `    DECLARE @drop nvarchar(max) = N'';`,
        `    SELECT @drop += ${alter} + QUOTENAME(name) + N'; ' FROM sys.default_constraints WHERE parent_object_id = @table AND parent_column_id = @column;`,
        `    SELECT @drop += ${alter} + QUOTENAME(name) + N'; ' FROM sys.check_constraints WHERE parent_object_id = @table AND parent_column_id = @column;`,
        `    SELECT @drop += N'ALTER TABLE ' + QUOTENAME(OBJECT_SCHEMA_NAME(parent_object_id)) + N'.' + QUOTENAME(OBJECT_NAME(parent_object_id)) + N' DROP CONSTRAINT ' + QUOTENAME(name) + N'; '`,
        `        FROM (SELECT DISTINCT fk.name, fk.parent_object_id FROM sys.foreign_keys fk JOIN sys.foreign_key_columns fc ON fc.constraint_object_id = fk.object_id`,
        `              WHERE (fc.parent_object_id = @table AND fc.parent_column_id = @column) OR (fc.referenced_object_id = @table AND fc.referenced_column_id = @column)) AS fks;`,
        `    SELECT @drop += CASE WHEN i.is_unique_constraint = 1 THEN ${alter} + QUOTENAME(i.name) ELSE N'DROP INDEX ' + QUOTENAME(i.name) + N' ON ${full.replace(/'/g, "''")}' END + N'; '`,
        `        FROM sys.indexes i WHERE i.object_id = @table AND i.is_primary_key = 0`,
        `        AND EXISTS (SELECT 1 FROM sys.index_columns ic WHERE ic.object_id = i.object_id AND ic.index_id = i.index_id AND ic.column_id = @column);`,
        `    EXEC sp_executesql @drop;`,
        `    ALTER TABLE ${full} DROP COLUMN ${quoteId(column)};`,
        `END;`,
        `GO`,
    ].join("\n");
}

/** Drops a table after the foreign keys of other tables that refer to it. */
function dropTableSql(schema: string, table: string): string {
    const object = sqlLiteral(`${schema}.${table}`);
    return [
        `IF OBJECT_ID(N'${object}', N'U') IS NOT NULL`,
        `BEGIN`,
        `    DECLARE @drop nvarchar(max) = N'';`,
        `    SELECT @drop += N'ALTER TABLE ' + QUOTENAME(OBJECT_SCHEMA_NAME(parent_object_id)) + N'.' + QUOTENAME(OBJECT_NAME(parent_object_id)) + N' DROP CONSTRAINT ' + QUOTENAME(name) + N'; '`,
        `        FROM sys.foreign_keys WHERE referenced_object_id = OBJECT_ID(N'${object}') AND parent_object_id <> referenced_object_id;`,
        `    EXEC sp_executesql @drop;`,
        `    DROP TABLE ${quoteId(schema)}.${quoteId(table)};`,
        `END;`,
        `GO`,
    ].join("\n");
}

/**
 * Changes an existing table: adds the columns it does not have, changes the type or NULL of the
 * ones it has, and drops `dropColumns`. Columns left out of the request stay as they are.
 */
function buildAlterTableSql(
    entity: EntitySpec,
    existing: SchemaSnapshotEntity,
    notes: string[],
): { sql: string[]; columns: SchemaSnapshotColumn[]; schema: string; tableName: string } {
    const schema = assertSafeIdentifier(existing.schema ?? entity.schema ?? "dbo", "schema name");
    const tableName = assertSafeIdentifier(existing.tableName ?? existing.name, "table name");
    if (entity.tableName && entity.tableName.toLowerCase() !== tableName.toLowerCase()) {
        throw new Error(
            `Entity "${entity.name}" is table ${tableName}; renaming a table is not supported. Drop it and create a new one (its data is lost).`,
        );
    }
    const full = `${quoteId(schema)}.${quoteId(tableName)}`;
    const object = sqlLiteral(`${schema}.${tableName}`);
    const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
    const drops = (entity.dropColumns ?? []).map((name) =>
        assertSafeIdentifier(name, "column name to drop"),
    );
    const columns = existing.columns.map((c) => ({ ...c }));
    const sql: string[] = [];

    for (const col of entity.columns ?? []) {
        const name = assertSafeIdentifier(col.name, "column name");
        if (drops.some((d) => same(d, name))) {
            throw new Error(
                `Column ${entity.name}.${name} is both in "columns" and "dropColumns".`,
            );
        }
        const type = assertSafeSqlType(col.type, name);
        const index = columns.findIndex((c) => same(c.name, name));
        if (index >= 0) {
            const current = columns[index];
            if (col.primaryKey && !current.primaryKey) {
                throw new Error(
                    `${entity.name}.${name}: changing the primary key of an existing table is not supported.`,
                );
            }
            const nullable = Boolean(col.nullable) && !current.primaryKey && !col.primaryKey;
            const typeChanged = normalizeSqlType(type) !== normalizeSqlType(current.type);
            const nullChanged = nullable !== Boolean(current.nullable);
            if (typeChanged || nullChanged) {
                if (current.primaryKey || current.identity) {
                    throw new Error(
                        `${entity.name}.${name} is the table's key or an identity column; its type and NULL can't change.`,
                    );
                }
                sql.push(
                    `ALTER TABLE ${full} ALTER COLUMN ${quoteId(current.name)} ${type} ${nullable ? "NULL" : "NOT NULL"};`,
                    "GO",
                );
                const next: SchemaSnapshotColumn = { ...current, type };
                if (nullable) {
                    next.nullable = true;
                } else {
                    delete next.nullable;
                }
                columns[index] = next;
            }
            if (col.references && !current.references) {
                const constraint = `FK_${tableName}_${current.name}`;
                sql.push(
                    `ALTER TABLE ${full} ADD CONSTRAINT ${quoteId(constraint)} FOREIGN KEY (${quoteId(current.name)}) ${referencesSql(col)};`,
                    "GO",
                );
                columns[index] = {
                    ...columns[index],
                    references: col.references.table,
                    referencesColumn: col.references.column,
                };
            }
            continue;
        }
        if (col.primaryKey) {
            throw new Error(
                `${entity.name}.${name}: an existing table can't get a new primary key column.`,
            );
        }
        const nullable = Boolean(col.nullable);
        if (!nullable && !col.defaultSql && !col.identity) {
            throw new Error(
                `New column ${entity.name}.${name} is NOT NULL with no default, so the table's rows have no value for it. Set "defaultSql", or "nullable": true.`,
            );
        }
        const parts = [quoteId(name), type];
        if (col.identity) {
            parts.push("IDENTITY(1,1)");
        }
        parts.push(nullable ? "NULL" : "NOT NULL");
        if (col.defaultSql) {
            parts.push(
                `CONSTRAINT ${quoteId(`DF_${tableName}_${name}`)} DEFAULT (${col.defaultSql})${nullable ? " WITH VALUES" : ""}`,
            );
        }
        if (col.unique) {
            parts.push("UNIQUE");
        }
        if (col.check) {
            parts.push(`CHECK (${col.check})`);
        }
        if (col.references) {
            parts.push(referencesSql(col));
        }
        sql.push(
            `IF COL_LENGTH(N'${object}', N'${sqlLiteral(name)}') IS NULL`,
            `    ALTER TABLE ${full} ADD ${parts.join(" ")};`,
            "GO",
        );
        columns.push(snapshotColumn({ ...col, name, type }));
    }

    for (const name of drops) {
        const index = columns.findIndex((c) => same(c.name, name));
        if (index >= 0 && columns[index].primaryKey) {
            throw new Error(`${entity.name}.${name} is the table's key; it can't be dropped.`);
        }
        const actual = index >= 0 ? columns[index].name : name;
        if (index < 0) {
            notes.push(
                `${entity.name} had no column ${name} in the app's schema; it is dropped only if the database has it.`,
            );
        } else {
            columns.splice(index, 1);
        }
        sql.push(dropColumnSql(schema, tableName, actual));
    }
    return { sql, columns, schema, tableName };
}

function defaultPermissions(permissions?: EntityPermissionSpec[]): Array<{
    role: string;
    actions: string[];
}> {
    if (!permissions || permissions.length === 0) {
        return [{ role: "authenticated", actions: ["*"] }];
    }
    return permissions.map((p) => ({
        role: p.role,
        actions: p.actions,
    }));
}

/**
 * Generates a numbered forward-only migration and updates a copy of dab-config.json together
 * so schema and DAB API definitions cannot drift.
 */
export function generateSchemaAndDab(
    entities: EntitySpec[],
    existingDabConfig: DabConfigDocument,
    nextMigrationNumber: number,
    migrationName?: string,
    options: SchemaChangeOptions = {},
): GeneratedSchemaArtifacts {
    const dropEntities = options.dropEntities ?? [];
    if ((!entities || entities.length === 0) && dropEntities.length === 0) {
        throw new Error("At least one entity description (or an entity to drop) is required.");
    }
    entities = entities ?? [];
    const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
    const existingOf = (name: string) => options.existing?.find((e) => same(e.name, name));
    const dabKeyOf = (entities: Record<string, DabEntityDefinition>, name: string) =>
        Object.keys(entities).find((key) => same(key, name));

    const updatedDab: DabConfigDocument = JSON.parse(JSON.stringify(existingDabConfig));
    if (!updatedDab.entities) {
        updatedDab.entities = {};
    }

    const sqlBlocks: string[] = [
        `-- Migration ${String(nextMigrationNumber).padStart(4, "0")}: ${migrationName ?? "apply schema"}`,
        `-- Generated by sqlapps_apply_schema`,
        "",
    ];

    const exposedEntities: string[] = [];
    const internalEntities: string[] = [];
    const created: string[] = [];
    const altered: string[] = [];
    const dropped: string[] = [];
    const createdEntities: EntitySpec[] = [];
    const updatedEntities: SchemaSnapshotUpdate[] = [];
    const notes: string[] = [];

    for (const entity of entities) {
        const entityName = assertSafeIdentifier(entity.name, "entity name");
        if (dropEntities.some((name) => same(name, entityName))) {
            throw new Error(`Entity "${entityName}" is both changed and dropped.`);
        }
        const existing = existingOf(entityName);
        if (existing) {
            const change = buildAlterTableSql(entity, existing, notes);
            const internal = entity.internal ?? existing.internal ?? false;
            if (change.sql.length > 0) {
                sqlBlocks.push(...change.sql, "");
                altered.push(existing.name);
            }
            updatedEntities.push({
                name: existing.name,
                columns: change.columns,
                restPath: entity.restPath,
                internal,
                tableChanged: change.sql.length > 0,
            });
            const dabKey = dabKeyOf(updatedDab.entities, existing.name);
            const previous = dabKey ? updatedDab.entities[dabKey] : undefined;
            if (dabKey) {
                delete updatedDab.entities[dabKey];
            }
            if (internal) {
                internalEntities.push(existing.name);
                continue;
            }
            exposedEntities.push(existing.name);
            const restPath = entity.restPath ?? previous?.rest?.path ?? `/${existing.name}`;
            updatedDab.entities[dabKey ?? existing.name] = {
                source: previous?.source ?? {
                    object: `${change.schema}.${change.tableName}`,
                    type: "table",
                    "key-fields": change.columns.filter((c) => c.primaryKey).map((c) => c.name),
                },
                rest: {
                    enabled: true,
                    path: restPath.startsWith("/") ? restPath : `/${restPath}`,
                },
                graphql: {
                    enabled: entity.graphqlEnabled ?? previous?.graphql?.enabled ?? true,
                },
                // Permissions left out keep what the entity had.
                permissions: entity.permissions?.length
                    ? defaultPermissions(entity.permissions)
                    : (previous?.permissions ?? defaultPermissions()),
            };
            continue;
        }
        if (entity.dropColumns?.length) {
            throw new Error(
                `Entity "${entityName}" is a new table; leave the columns out instead of dropping them.`,
            );
        }
        const built = buildCreateTableSql(entity);
        sqlBlocks.push(built.sql, "");
        created.push(entityName);
        createdEntities.push(normalizeEntityColumns(entity));

        if (entity.internal) {
            internalEntities.push(entityName);
            delete updatedDab.entities[entityName];
            continue;
        }

        exposedEntities.push(entityName);
        const restPath = entity.restPath ?? `/${entityName}`;
        updatedDab.entities[entityName] = {
            source: {
                object: `${built.schema}.${built.tableName}`,
                type: "table",
                "key-fields": built.primaryKeys,
            },
            rest: {
                enabled: true,
                path: restPath.startsWith("/") ? restPath : `/${restPath}`,
            },
            graphql: {
                enabled: entity.graphqlEnabled ?? true,
            },
            permissions: defaultPermissions(entity.permissions),
        };
    }

    for (const name of dropEntities) {
        assertSafeIdentifier(name, "entity name to drop");
        const existing = existingOf(name);
        const dabKey = dabKeyOf(updatedDab.entities, name);
        const source = dabKey ? updatedDab.entities[dabKey].source.object : undefined;
        if (!existing && !source) {
            throw new Error(`The app has no entity named "${name}" to drop.`);
        }
        const [schema, table] = existing
            ? [existing.schema ?? "dbo", existing.tableName ?? existing.name]
            : source!.includes(".")
              ? source!.split(".", 2)
              : ["dbo", source!];
        sqlBlocks.push(
            dropTableSql(
                assertSafeIdentifier(schema, "schema name"),
                assertSafeIdentifier(table, "table name"),
            ),
            "",
        );
        if (dabKey) {
            delete updatedDab.entities[dabKey];
        }
        dropped.push(existing?.name ?? dabKey ?? name);
    }

    const paddedNumber = String(nextMigrationNumber).padStart(4, "0");
    const slug = slugifyMigrationName(
        migrationName ??
            [
                ...entities.map((e) => e.name.toLowerCase()),
                ...dropped.map((name) => `drop_${name.toLowerCase()}`),
            ].join("_"),
    );

    return {
        migrationFileName: `${paddedNumber}_${slug}.sql`,
        migrationNumber: nextMigrationNumber,
        sql: sqlBlocks.join("\n"),
        hasSqlChanges: created.length + altered.length + dropped.length > 0,
        dabConfig: updatedDab,
        exposedEntities,
        internalEntities,
        created,
        altered,
        dropped,
        createdEntities,
        updatedEntities,
        notes,
    };
}

/**
 * Inspects a SQL migration file for potentially destructive operations that require
 * explicit user approval before applying online.
 */
export function detectRiskySqlOperations(sql: string): string[] {
    const risks: string[] = [];
    const patterns: Array<{ regex: RegExp; label: string }> = [
        { regex: /\bDROP\s+TABLE\b/i, label: "DROP TABLE" },
        { regex: /\bDROP\s+COLUMN\b/i, label: "DROP COLUMN" },
        { regex: /\bTRUNCATE\s+TABLE\b/i, label: "TRUNCATE TABLE" },
        { regex: /\bALTER\s+COLUMN\b/i, label: "ALTER COLUMN (possible type narrowing)" },
    ];
    for (const { regex, label } of patterns) {
        if (regex.test(sql)) {
            risks.push(label);
        }
    }
    return risks;
}
