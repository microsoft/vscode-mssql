/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import {
    CatalogShape,
    Column,
    Compare,
    IdSpace,
    Ids,
    defineQuery,
    flag,
    number,
    text,
} from "./catalog";
import { IdExpressions, NameExpressions, Target, readDefinition } from "./context";
import { literal, qualified, quote } from "./format";
import { kinds } from "./kinds";
import { ScriptObjectRef, ScriptObjectType } from "./types";

/**
 * The server finds the objects, not this code: only the server knows how its names compare. All other
 * queries then use the IDs.
 */

const spaces: readonly IdSpace[] = [
    "object",
    "child",
    "type",
    "schema",
    "principal",
    "xmlCollection",
    "partitionFunction",
    "partitionScheme",
    "masterKey",
    "encryptionKey",
    "dataSource",
    "fileFormat",
    "serverPrincipal",
    "credential",
    "cryptographicProvider",
    "linkedServer",
    "endpoint",
    "message",
    "audit",
    "auditSpecification",
    "serverTrigger",
];

const idColumns = Object.fromEntries(spaces.map((space) => [space, number(space)])) as Record<
    IdSpace,
    Column<number>
>;

/** The answer of `findOne` and `findMany`: one row for each requested object. */
export const found = defineQuery({
    from: "objects o",
    columns: {
        position: number("position"),
        ...idColumns,
        /** `sys.objects.type`. */
        objectType: text("objectType"),
        /** The login can read the definition. Undefined for the types that have no such permission. */
        isVisible: flag("isVisible"),
        /** The login can read who has permissions. */
        seesPermissions: flag("seesPermissions"),
    },
    where: [],
});

/** The names of a reference. */
export function nameOf(ref: ScriptObjectRef): Pick<Target, "ref" | "name" | "parent"> {
    const inSchema = kinds[ref.type].inSchema !== false;
    const schema = inSchema ? (ref.schema ?? "dbo") : undefined;
    return {
        ref: { ...ref, schema },
        name: qualified(schema, ref.name),
        parent: ref.parent === undefined ? "" : qualified(schema, ref.parent),
    };
}

/** For a note: `[index] ON [dbo].[table]`, or the name of the object. */
export const displayName = ({
    ref,
    name,
    parent,
}: Pick<Target, "ref" | "name" | "parent">): string =>
    kinds[ref.type].key === "child" ? `${quote(ref.name)} ON ${parent}` : name;

const catalogViews = (ids: IdExpressions): string[] =>
    Object.values(ids).flatMap((sql) => [...sql.matchAll(/sys\.(\w+)/g)].map((match) => match[1]));

const parameters: NameExpressions = {
    full: "@full",
    name: "@name",
    schema: "@schema",
    parent: "@parent",
};
/** The views that find the objects. */
export const findViews: readonly string[] = [
    "all_objects",
    ...Object.values(kinds).flatMap((kind) => catalogViews(kind.ids(parameters))),
];
/** False when the server does not have this type of object. */
export const hasType = (shape: CatalogShape, type: ScriptObjectType): boolean =>
    catalogViews(kinds[type].ids(parameters)).every((view) => shape.hasView(view));

function findColumns(type: ScriptObjectType, names: NameExpressions, ids: IdExpressions): string {
    const kind = kinds[type];
    const permission = (name: string, securable: string, action: string): string =>
        `HAS_PERMS_BY_NAME(${name}, '${securable}', '${action}')`;
    // ALTER also lets a login read a definition, and db_ddladmin has only that.
    const canRead = (first: string, second: string): string =>
        `CASE WHEN ${first} = 0 AND ${second} = 0 THEN 0 ELSE 1 END`;
    const whole = ids.child ? names.parent : names.full;
    const { permissionClass = "OBJECT" } = kind.securable ?? {};
    // An older server does not know all of the permissions, and gives NULL for them.
    const onServer = ([first, ...others]: readonly string[]): string =>
        `CASE WHEN HAS_PERMS_BY_NAME(NULL, NULL, '${first}') = 0` +
        others
            .map((action) => ` AND ISNULL(HAS_PERMS_BY_NAME(NULL, NULL, '${action}'), 0) = 0`)
            .join("") +
        " THEN 0 ELSE 1 END";
    const isVisible = kind.serverPermissions
        ? onServer(kind.serverPermissions)
        : ids.type || ids.xmlCollection
          ? canRead(
                permission(whole, permissionClass, "VIEW DEFINITION"),
                permission(names.schema, "SCHEMA", "ALTER"),
            )
          : ids.object && kind.inSchema !== false
            ? canRead(
                  permission(whole, "OBJECT", "VIEW DEFINITION"),
                  permission(whole, "OBJECT", "ALTER"),
              )
            : "NULL";
    const objectType = `(SELECT RTRIM(f.type) FROM sys.all_objects AS f WHERE f.object_id = ${ids.object})`;
    return [
        ...spaces.map((space) => `${ids[space] ?? "NULL"} AS [${space}]`),
        `${ids.object ? objectType : "NULL"} AS [objectType]`,
        `${isVisible} AS [isVisible]`,
        `${
            // The other things of the server have no permissions of their own.
            ids.serverPrincipal || ids.endpoint
                ? onServer(readDefinition)
                : kind.serverPermissions
                  ? "NULL"
                  : permission("QUOTENAME(DB_NAME())", "DATABASE", "VIEW DEFINITION")
        } AS [seesPermissions]`,
    ].join(", ");
}

const variableOf = (space: string): string => `@${space}Id`;
const variables = (ref: ScriptObjectRef): IdExpressions =>
    Object.fromEntries(
        Object.keys(kinds[ref.type].ids(parameters)).map((space) => [space, variableOf(space)]),
    );

type Names = readonly [full: string, name: string, schema: string, parent: string];
const namesOf = (ref: ScriptObjectRef): Names => {
    const { name, parent, ref: known } = nameOf(ref);
    return [name, ref.name, known.schema ?? "", parent];
};

/**
 * The query that finds one object, with the batch around it. The names are parameters, so the server
 * keeps one plan for all objects of a type.
 */
export function findOne(ref: ScriptObjectRef): {
    readonly sql: string;
    readonly compare: Compare;
    readonly wrap: (settings: string, body: string) => string;
} {
    const ids = variables(ref);
    const declare = Object.entries(kinds[ref.type].ids(parameters))
        .map(([space, sql]) => `DECLARE ${variableOf(space)} int = ${sql};\n`)
        .join("");
    const [full, name, schema, parent] = namesOf(ref).map(literal);
    return {
        sql: `SELECT 0 AS [position], ${findColumns(ref.type, parameters, ids)}`,
        compare: (space, expression) => (ids[space] ? `${expression} = ${ids[space]}` : "1 = 0"),
        wrap: (settings, body) =>
            `EXEC sys.sp_executesql ${literal(settings + declare + body)}, ` +
            "N'@full nvarchar(1100), @name nvarchar(300), @schema nvarchar(300), @parent nvarchar(1100)', " +
            `@full = ${full}, @name = ${name}, @schema = ${schema}, @parent = ${parent}`,
    };
}

/** The query that finds many objects, with one SELECT for each type. */
export function findMany(refs: readonly ScriptObjectRef[]): string {
    const byType = new Map<ScriptObjectType, string[]>();
    refs.forEach((ref, position) => {
        const [full, name, schema, parent] = namesOf(ref).map(literal);
        const row = `SELECT ${position} AS position, ${full} AS full_name, ${name} AS name, ${schema} AS schema_name, ${parent} AS parent_name`;
        const rows = byType.get(ref.type);
        if (rows) {
            rows.push(row);
        } else {
            byType.set(ref.type, [row]);
        }
    });
    const names: NameExpressions = {
        full: "r.full_name",
        name: "r.name",
        schema: "r.schema_name",
        parent: "r.parent_name",
    };
    return [...byType]
        .map(
            ([type, rows]) =>
                `SELECT r.position AS [position], ${findColumns(type, names, kinds[type].ids(names))}\nFROM (${rows.join("\nUNION ALL ")}) AS r`,
        )
        .join("\nUNION ALL\n");
}

/** The query that finds every object of a type, with its name. */
export function findEvery(type: ScriptObjectType): string {
    const { ids, inSchema, list } = kinds[type];
    const inItsSchema = (name: string): string =>
        `${inSchema === false ? "" : "QUOTENAME(r.schemaName) + N'.' + "}QUOTENAME(${name})`;
    const names: NameExpressions = {
        full: inItsSchema("r.objectName"),
        name: "r.objectName",
        schema: "r.schemaName",
        parent: inItsSchema("r.parentName"),
    };
    return `SELECT r.schemaName AS [schemaName], r.objectName AS [objectName], r.parentName AS [parentName], ${findColumns(type, names, ids(names))}\nFROM (${list}) AS r`;
}

/** Compares with the IDs of many objects. `asValue`: the server has XML and table variables. */
export function findAll(
    ids: readonly Ids[],
    asValue: boolean,
): {
    readonly compare: Compare;
    readonly wrap: (settings: string, body: string) => string;
} {
    const listOf = (space: IdSpace): number[] => [...new Set(ids.flatMap((id) => id[space] ?? []))];
    if (!asValue) {
        return {
            compare: (space, expression) =>
                `${expression} IN (${listOf(space).join(", ") || "NULL"})`,
            wrap: (settings, body) => `EXEC sys.sp_executesql ${literal(settings + body)}`,
        };
    }
    // The text is the same for all IDs, so the server keeps its plan. A new plan takes half a second.
    const used = new Set<IdSpace>();
    return {
        compare: (space, expression) => {
            used.add(space);
            return `${expression} IN (SELECT id FROM ${variableOf(space)}s)`;
        },
        wrap: (settings, body) => {
            const declare = spaces
                .filter((space) => used.has(space))
                .map(
                    (space) =>
                        `DECLARE ${variableOf(space)}s TABLE (id int PRIMARY KEY);\n` +
                        `INSERT ${variableOf(space)}s SELECT n.x.value('.', 'int') FROM @ids.nodes('/${space}') AS n(x);\n`,
                );
            const value = spaces.flatMap((space) =>
                listOf(space).map((id) => `<${space}>${id}</${space}>`),
            );
            return `EXEC sys.sp_executesql ${literal(settings + declare.join("") + body)}, N'@ids xml', @ids = N'${value.join("")}'`;
        },
    };
}
