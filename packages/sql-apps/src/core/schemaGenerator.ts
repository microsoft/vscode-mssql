/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import type { ColumnSpec, EntityPermissionSpec, EntitySpec } from "../types";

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
    dabConfig: DabConfigDocument;
    exposedEntities: string[];
    internalEntities: string[];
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
): GeneratedSchemaArtifacts {
    if (!entities || entities.length === 0) {
        throw new Error("At least one entity description is required.");
    }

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

    for (const entity of entities) {
        const entityName = assertSafeIdentifier(entity.name, "entity name");
        const built = buildCreateTableSql(entity);
        sqlBlocks.push(built.sql, "");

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

    const paddedNumber = String(nextMigrationNumber).padStart(4, "0");
    const slug = slugifyMigrationName(
        migrationName ?? entities.map((e) => e.name.toLowerCase()).join("_"),
    );

    return {
        migrationFileName: `${paddedNumber}_${slug}.sql`,
        migrationNumber: nextMigrationNumber,
        sql: sqlBlocks.join("\n"),
        dabConfig: updatedDab,
        exposedEntities,
        internalEntities,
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
