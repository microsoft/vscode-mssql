/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Turns the same entity specs that `sqlapps_apply_schema` uses for Azure SQL + DAB into Rayfin
 * data model classes (rayfin/data/<Entity>.ts) and the rayfin/data/schema.ts index.
 *
 * Rayfin owns the database for Fabric apps: `rayfin up` creates and migrates the tables from these
 * classes, so no SQL migration is written for this stack.
 */

import * as fs from "node:fs";
import * as path from "node:path";
import type { ColumnSpec, DabAction, EntitySpec } from "../types";
import type { SchemaSnapshotColumn, SchemaSnapshotEntity } from "./schemaSnapshot";

export const RAYFIN_DATA_REL_DIR = path.join("rayfin", "data");

const IDENTIFIER_PATTERN = /^[A-Za-z_][A-Za-z0-9_]{0,127}$/;
const ACTIONS: DabAction[] = ["create", "read", "update", "delete", "*"];

/** GraphQL type names Rayfin rejects as entity names. */
const RESERVED_ENTITY_NAMES = new Set([
    "Any",
    "Base64String",
    "Boolean",
    "Byte",
    "ByteArray",
    "Date",
    "DateTime",
    "Decimal",
    "Duration",
    "Float",
    "ID",
    "Int",
    "LocalDate",
    "LocalDateTime",
    "LocalTime",
    "Long",
    "Mutation",
    "Query",
    "Short",
    "SignedByte",
    "Single",
    "String",
    "Subscription",
    "Time",
    "TimeSpan",
    "UnsignedByte",
    "UnsignedInt",
    "UnsignedLong",
    "UnsignedShort",
    "URI",
    "URL",
    "UUID",
]);

type RayfinDecorator = "text" | "uuid" | "int" | "decimal" | "boolean" | "date";

const TS_TYPES: Record<RayfinDecorator, string> = {
    text: "string",
    uuid: "string",
    int: "number",
    decimal: "number",
    boolean: "boolean",
    date: "Date",
};

export interface RayfinSchemaResult {
    /** Paths relative to the app directory, mapped to file contents. */
    files: Record<string, string>;
    entities: string[];
    /** Spec features Rayfin cannot express; they were dropped, not silently honoured. */
    warnings: string[];
}

function assertIdentifier(value: string, label: string): string {
    if (!IDENTIFIER_PATTERN.test(value)) {
        throw new Error(
            `Invalid ${label} "${value}". Use letters, digits, and underscores, starting with a letter.`,
        );
    }
    return value;
}

function mapSqlType(col: ColumnSpec): { decorator: RayfinDecorator; max?: number } {
    const match = /^\s*([a-z0-9]+)\s*(?:\(\s*(max|\d+)\s*(?:,\s*\d+\s*)?\))?\s*$/i.exec(col.type);
    if (!match) {
        throw new Error(`Unsupported SQL type "${col.type}" for column "${col.name}".`);
    }
    const base = match[1].toLowerCase();
    const len = match[2] && match[2].toLowerCase() !== "max" ? Number(match[2]) : undefined;
    switch (base) {
        case "nvarchar":
        case "varchar":
        case "nchar":
        case "char":
        case "ntext":
        case "text":
            return { decorator: "text", max: len };
        case "uniqueidentifier":
            return { decorator: "uuid" };
        case "int":
        case "bigint":
        case "smallint":
        case "tinyint":
            return { decorator: "int" };
        case "decimal":
        case "numeric":
        case "money":
        case "smallmoney":
        case "float":
        case "real":
            return { decorator: "decimal" };
        case "bit":
            return { decorator: "boolean" };
        case "date":
        case "datetime":
        case "datetime2":
        case "smalldatetime":
        case "datetimeoffset":
            return { decorator: "date" };
        default:
            throw new Error(
                `SQL type "${col.type}" (column "${col.name}") has no Rayfin equivalent. Use text, int, decimal, bit, uniqueidentifier, or a date type.`,
            );
    }
}

/** Converts a simple SQL default literal to a TypeScript literal; undefined when not a literal. */
function mapDefault(defaultSql: string, decorator: RayfinDecorator): string | undefined {
    const value = defaultSql
        .trim()
        .replace(/^\((.*)\)$/, "$1")
        .trim();
    if (decorator === "boolean" && /^[01]$/.test(value)) {
        return value === "1" ? "true" : "false";
    }
    if ((decorator === "int" || decorator === "decimal") && /^-?\d+(\.\d+)?$/.test(value)) {
        return value;
    }
    const str = /^N?'((?:[^']|'')*)'$/.exec(value);
    if (decorator === "text" && str) {
        return JSON.stringify(str[1].replace(/''/g, "'"));
    }
    return undefined;
}

function renderEntity(
    entity: EntitySpec,
    warnings: string[],
): { className: string; source: string } {
    const className = assertIdentifier(entity.name, "entity name");
    if (RESERVED_ENTITY_NAMES.has(className) || className.startsWith("__")) {
        throw new Error(`"${className}" is a reserved Rayfin entity name. Rename the entity.`);
    }

    const usedDecorators = new Set<string>(["entity"]);
    const fieldLines: string[] = [];
    let hasId = false;

    for (const col of entity.columns) {
        const name = assertIdentifier(col.name, `column name in ${className}`);
        if (name.toLowerCase() === "id") {
            // Rayfin keys every entity on a UUID `id`; integer identity keys are not supported.
            hasId = true;
            if (mapSqlType(col).decorator !== "uuid") {
                warnings.push(
                    `${className}.${name}: Rayfin uses a UUID "id" key; the column type "${col.type}" was replaced.`,
                );
            }
            usedDecorators.add("uuid");
            fieldLines.push(`  @uuid() id!: string;`);
            continue;
        }
        if (col.primaryKey) {
            warnings.push(
                `${className}.${name}: Rayfin keys entities on "id"; the primary key flag was dropped.`,
            );
        }
        if (col.unique) {
            warnings.push(
                `${className}.${name}: unique constraints are not supported by Rayfin and were dropped.`,
            );
        }
        if (col.check) {
            warnings.push(
                `${className}.${name}: CHECK constraints are not supported by Rayfin and were dropped.`,
            );
        }
        if (col.references) {
            warnings.push(
                `${className}.${name}: foreign keys were kept as a plain field; add @one/@many relationships if you need navigation.`,
            );
        }

        const { decorator, max } = mapSqlType(col);
        usedDecorators.add(decorator);
        const options: string[] = [];
        if (col.nullable) {
            options.push("optional: true");
        }
        if (decorator === "text" && max !== undefined) {
            options.push(`max: ${max}`);
        }
        if (col.defaultSql) {
            const literal = mapDefault(col.defaultSql, decorator);
            if (literal !== undefined) {
                options.push(`default: ${literal}`);
            } else {
                warnings.push(
                    `${className}.${name}: default "${col.defaultSql}" is not a literal and was dropped.`,
                );
            }
        }
        const args = options.length ? `{ ${options.join(", ")} }` : "";
        const optionalMark = col.nullable ? "?" : "!";
        fieldLines.push(`  @${decorator}(${args}) ${name}${optionalMark}: ${TS_TYPES[decorator]};`);
    }

    if (!hasId) {
        usedDecorators.add("uuid");
        fieldLines.unshift(`  @uuid() id!: string;`);
    }

    const permissions = entity.permissions?.length
        ? entity.permissions
        : [{ role: "authenticated", actions: ["*"] as DabAction[] }];
    // Fabric requires sign-in for the whole app, so every visitor is authenticated. Anonymous grants
    // add nothing there, and need a tenant admin setting most tenants do not enable (rayfin up then
    // fails with 403), so they are folded into the authenticated role.
    const granted = new Set<DabAction>();
    for (const perm of permissions) {
        if (perm.role !== "anonymous" && perm.role !== "authenticated") {
            throw new Error(
                `Entity "${className}" uses role "${perm.role}". Rayfin supports only the "anonymous" and "authenticated" roles.`,
            );
        }
        for (const action of perm.actions) {
            if (!ACTIONS.includes(action)) {
                throw new Error(`Entity "${className}" has unknown action "${action}".`);
            }
            granted.add(action);
        }
        if (perm.role === "anonymous") {
            warnings.push(
                `${className}: Fabric apps always require sign-in, so the anonymous grant was applied to signed-in users instead.`,
            );
        }
    }
    usedDecorators.add("authenticated");
    const actions: DabAction[] = granted.has("*") ? ["*"] : [...granted];
    const permissionLines = actions.map((action) => `@authenticated('${action}')`);

    const imports = [...usedDecorators].sort().join(",\n  ");
    const source = [
        "// Generated by sqlapps_apply_schema. Edit freely; re-running apply_schema for this entity overwrites it.",
        `import {\n  ${imports},\n} from '@microsoft/rayfin-core';`,
        "",
        "@entity()",
        ...permissionLines,
        `export class ${className} {`,
        ...fieldLines,
        "}",
        "",
    ].join("\n");
    return { className, source };
}

/** Lists entity class files already in rayfin/data (file name == class name, by convention). */
function existingEntityNames(appDir: string): string[] {
    const dir = path.join(appDir, RAYFIN_DATA_REL_DIR);
    if (!fs.existsSync(dir)) {
        return [];
    }
    return fs
        .readdirSync(dir)
        .filter((f) => f.endsWith(".ts") && f !== "schema.ts" && !f.endsWith(".d.ts"))
        .map((f) => f.slice(0, -3))
        .filter((n) => IDENTIFIER_PATTERN.test(n));
}

function renderSchemaIndex(entityNames: string[]): string {
    const names = [...entityNames].sort();
    return [
        "// Generated by sqlapps_apply_schema from the entity files in this folder.",
        ...names.map((n) => `import { ${n} } from './${n}.js';`),
        "",
        "export type AppSchema = {",
        ...names.map((n) => `  ${n}: ${n};`),
        "};",
        "",
        "/** Kept for the starter template's imports. */",
        "export type TodoAppSchema = AppSchema;",
        "",
        `export const schema = [${names.join(", ")}];`,
        "",
    ].join("\n");
}

export function generateRayfinSchema(appDir: string, entities: EntitySpec[]): RayfinSchemaResult {
    if (!Array.isArray(entities) || entities.length === 0) {
        throw new Error("Provide at least one entity.");
    }
    const warnings: string[] = [];
    const files: Record<string, string> = {};
    const names: string[] = [];
    for (const entity of entities) {
        if (entity.internal) {
            warnings.push(
                `${entity.name}: Rayfin exposes every entity; "internal" entities were skipped.`,
            );
            continue;
        }
        const { className, source } = renderEntity(entity, warnings);
        files[path.join(RAYFIN_DATA_REL_DIR, `${className}.ts`)] = source;
        names.push(className);
    }
    const allNames = [...new Set([...existingEntityNames(appDir), ...names])];
    files[path.join(RAYFIN_DATA_REL_DIR, "schema.ts")] = renderSchemaIndex(allNames);
    return { files, entities: names, warnings: [...new Set(warnings)] };
}

export interface RayfinEntityFile {
    name: string;
    file: string;
    roles: string[];
    modifiedAt: Date;
}

/** Lists the entity classes in rayfin/data with the roles their permission decorators grant. */
export function listRayfinEntities(appDir: string): RayfinEntityFile[] {
    const dir = path.join(appDir, RAYFIN_DATA_REL_DIR);
    return existingEntityNames(appDir).map((name) => {
        const file = path.join(dir, `${name}.ts`);
        const source = fs.readFileSync(file, "utf8");
        const roles = new Set<string>();
        for (const m of source.matchAll(/@(anonymous|authenticated)\(\s*'([^']+)'/g)) {
            roles.add(`${m[1]}:${m[2]}`);
        }
        for (const m of source.matchAll(/@role\(\s*'([^']+)'\s*,\s*'([^']+)'/g)) {
            roles.add(`${m[1]}:${m[2]}`);
        }
        return { name, file, roles: [...roles], modifiedAt: fs.statSync(file).mtime };
    });
}

/** Decorators on an entity class that are not columns. */
const NOT_COLUMNS = new Set(["one", "many", "entity", "authenticated", "anonymous", "role"]);

/**
 * The tables Rayfin makes from the entity classes in rayfin/data, read from the files (which the
 * agent or the user can edit), for comparing with what is online.
 */
export function readRayfinSchema(appDir: string): SchemaSnapshotEntity[] {
    const dir = path.join(appDir, RAYFIN_DATA_REL_DIR);
    return existingEntityNames(appDir).map((name) => {
        const file = path.join(dir, `${name}.ts`);
        const source = fs.readFileSync(file, "utf8");
        const columns: SchemaSnapshotColumn[] = [];
        // `@text({ max: 200, optional: true }) title?: string;`, on one line or several.
        for (const m of source.matchAll(/@(\w+)\(([^)]*)\)\s*(\w+)\s*([?!])\s*:/g)) {
            const [, decorator, args, field, mark] = m;
            if (NOT_COLUMNS.has(decorator)) {
                continue;
            }
            const max = /\bmax\s*:\s*(\d+)/.exec(args)?.[1];
            columns.push({
                name: field,
                type: max ? `${decorator}(${max})` : decorator,
                ...(field === "id" ? { primaryKey: true } : {}),
                ...(mark === "?" ? { nullable: true } : {}),
                ...(/\bdefault\s*:/.test(args) ? { hasDefault: true } : {}),
            });
        }
        return { name, columns, updatedAt: fs.statSync(file).mtime.toISOString() };
    });
}

/** Deletes entity classes and rewrites the schema index without them. */
export function removeRayfinEntities(appDir: string, names: string[]): string[] {
    const dir = path.join(appDir, RAYFIN_DATA_REL_DIR);
    const existing = existingEntityNames(appDir);
    const removed: string[] = [];
    for (const name of names) {
        const match = existing.find((n) => n.toLowerCase() === name.toLowerCase());
        if (!match) {
            throw new Error(`The app has no entity named "${name}" to drop.`);
        }
        fs.unlinkSync(path.join(dir, `${match}.ts`));
        removed.push(match);
    }
    fs.writeFileSync(
        path.join(dir, "schema.ts"),
        renderSchemaIndex(existing.filter((n) => !removed.includes(n))),
        "utf8",
    );
    return removed;
}
