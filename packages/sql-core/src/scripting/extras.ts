/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** What every type of object can have: extended properties, permissions and an owner. */

import { AnyQuery, Row, defineQuery, flag, number, text } from "./catalog";
import { Context, ObjectKind, PropertyPath, Securable, Step, Target } from "./context";
import { literal, quote } from "./format";
import { ScriptOptions, ScriptParts } from "./types";
import { variant, variantParameter } from "./variant";

/** Properties of objects, their columns, parameters, indexes and constraints. */
const objectProperties = defineQuery({
    from: "extended_properties e",
    joins: [
        ["objects o", "e.class IN (1, 2, 7) AND o.object_id = e.major_id"],
        ["schemas s", "s.schema_id = o.schema_id"],
        ["objects po", "po.object_id = o.parent_object_id"],
        [
            "columns c",
            "e.class = 1 AND e.minor_id > 0 AND c.object_id = e.major_id AND c.column_id = e.minor_id",
        ],
        [
            "parameters p",
            "e.class = 2 AND p.object_id = e.major_id AND p.parameter_id = e.minor_id",
        ],
        ["indexes i", "e.class = 7 AND i.object_id = e.major_id AND i.index_id = e.minor_id"],
    ],
    columns: {
        class: number("e.class"),
        majorId: number("e.major_id"),
        minorId: number("e.minor_id"),
        name: text("e.name"),
        value: variant("e.value"),
        objectName: text("o.name"),
        objectType: text("RTRIM(o.type)"),
        schemaName: text("s.name"),
        parentId: number("o.parent_object_id"),
        parentName: text("po.name"),
        parentType: text("RTRIM(po.type)"),
        columnName: text("c.name"),
        parameterName: text("p.name"),
        indexName: text("i.name"),
        isKey: flag(
            "CASE WHEN i.is_primary_key = 1 OR i.is_unique_constraint = 1 THEN 1 ELSE 0 END",
        ),
        constraintIndexId: number(
            "(SELECT k.unique_index_id FROM sys.key_constraints AS k WHERE k.object_id = e.major_id)",
        ),
    },
    where: ["e.class IN (1, 2, 7)", "({object:e.major_id} OR {object:o.parent_object_id})"],
    order: ["e.class", "e.major_id", "e.minor_id", "e.name"],
});

/** The server makes a new name for an unnamed constraint, but a property needs the name. */
export const hasProperty = (ctx: Context, constraintId: number | undefined): boolean =>
    ctx.has("extendedProperties") &&
    ctx.rows.by(objectProperties, "majorId", constraintId).length > 0;
export const hasKeyProperty = (
    ctx: Context,
    tableId: number | undefined,
    indexId: number | undefined,
): boolean =>
    ctx.has("extendedProperties") &&
    (ctx.rows
        .by(objectProperties, "parentId", tableId)
        .some((row) => row.constraintIndexId === indexId) ||
        ctx.rows
            .by(objectProperties, "majorId", tableId)
            .some((row) => row.class === 7 && row.minorId === indexId));

const typeClass = 6;
const typeColumnClass = 8;
/** Properties of schemas, users, types and the other things that are not objects. */
const otherProperties = defineQuery({
    from: "extended_properties e",
    joins: [
        ["table_types tt", `e.class = ${typeColumnClass} AND tt.user_type_id = e.major_id`],
        ["columns c", "c.object_id = tt.type_table_object_id AND c.column_id = e.minor_id"],
    ],
    columns: {
        class: number("e.class"),
        majorId: number("e.major_id"),
        name: text("e.name"),
        value: variant("e.value"),
        columnName: text("c.name"),
    },
    where: ["e.class NOT IN (1, 2, 7)"],
    order: ["e.class", "e.major_id", "e.minor_id", "e.name"],
});

/** A permission on a table removes the ones on its columns, so those come after it. */
const permissionOrder = [
    "CASE WHEN dp.minor_id = 0 THEN 0 ELSE 1 END",
    "g.name",
    "dp.permission_name",
    "dp.state",
    "dp.minor_id",
];
const permissions = defineQuery({
    from: "database_permissions dp",
    joins: [
        ["database_principals g", "g.principal_id = dp.grantee_principal_id", "inner"],
        ["database_principals r", "r.principal_id = dp.grantor_principal_id"],
        [
            "columns c",
            "dp.class = 1 AND dp.minor_id > 0 AND c.object_id = dp.major_id AND c.column_id = dp.minor_id",
        ],
    ],
    columns: {
        class: number("dp.class"),
        majorId: number("dp.major_id"),
        minorId: number("dp.minor_id"),
        permission: text("dp.permission_name"),
        state: text("RTRIM(dp.state)"),
        grantee: text("g.name"),
        grantor: text("r.name"),
        columnName: text("c.name"),
    },
    where: [
        "((dp.class = 1 AND {object:dp.major_id}) OR (dp.class = 3 AND {schema:dp.major_id}) OR " +
            "(dp.class = 4 AND {principal:dp.major_id}) OR (dp.class = 6 AND {type:dp.major_id}) OR " +
            "(dp.class = 10 AND {xmlCollection:dp.major_id}))",
    ],
    order: permissionOrder,
});
/** What a user or role may do. The server removes these permissions together with the principal. */
const granted = defineQuery({
    from: "database_permissions dp",
    joins: [
        ["database_principals g", "g.principal_id = dp.grantee_principal_id", "inner"],
        ["database_principals r", "r.principal_id = dp.grantor_principal_id"],
        ["all_objects o", "dp.class = 1 AND o.object_id = dp.major_id"],
        ["schemas os", "os.schema_id = o.schema_id"],
        [
            "all_columns c",
            "dp.class = 1 AND dp.minor_id > 0 AND c.object_id = dp.major_id AND c.column_id = dp.minor_id",
        ],
        ["schemas s", "dp.class = 3 AND s.schema_id = dp.major_id"],
        ["database_principals p", "dp.class = 4 AND p.principal_id = dp.major_id"],
        ["types t", "dp.class = 6 AND t.user_type_id = dp.major_id"],
        ["schemas ts", "ts.schema_id = t.schema_id"],
        ["xml_schema_collections x", "dp.class = 10 AND x.xml_collection_id = dp.major_id"],
        ["schemas xs", "xs.schema_id = x.schema_id"],
    ],
    columns: {
        class: number("dp.class"),
        granteeId: number("dp.grantee_principal_id"),
        minorId: number("dp.minor_id"),
        permission: text("dp.permission_name"),
        state: text("RTRIM(dp.state)"),
        grantee: text("g.name"),
        grantor: text("r.name"),
        columnName: text("c.name"),
        name: text("COALESCE(o.name, s.name, p.name, t.name, x.name)"),
        schemaName: text("COALESCE(os.name, ts.name, xs.name)"),
        principalType: text("RTRIM(p.type)"),
    },
    where: ["{principal:dp.grantee_principal_id}"],
    order: ["dp.class", "o.name", ...permissionOrder],
});

/** The owner that ALTER AUTHORIZATION gave. NULL when it is the owner of the schema. */
const objectOwners = defineQuery({
    from: "objects o",
    joins: [["database_principals p", "p.principal_id = o.principal_id", "inner"]],
    columns: { id: number("o.object_id"), owner: text("p.name") },
    where: ["{object:o.object_id}"],
});
const typeOwners = defineQuery({
    from: "types t",
    joins: [["database_principals p", "p.principal_id = t.principal_id", "inner"]],
    columns: { id: number("t.user_type_id"), owner: text("p.name") },
    where: ["{type:t.user_type_id}"],
});
const xmlCollectionOwners = defineQuery({
    from: "xml_schema_collections x",
    joins: [["database_principals p", "p.principal_id = x.principal_id", "inner"]],
    columns: { id: number("x.xml_collection_id"), owner: text("p.name") },
    where: ["{xmlCollection:x.xml_collection_id}"],
});
const owners = { 1: objectOwners, 6: typeOwners, 10: xmlCollectionOwners } as const;
const ownersOf = (securable: Securable) => owners[securable.class as keyof typeof owners];

/** Signatures are lost when a module is altered or dropped. Only the owner of the key can sign again. */
const signatures = defineQuery({
    from: "crypt_properties cp",
    joins: [["triggers tr", "tr.object_id = cp.major_id"]],
    columns: { id: number("cp.major_id") },
    where: ["cp.class = 1", "({object:cp.major_id} OR {object:tr.parent_id})"],
});
export const signatureReads: readonly AnyQuery[] = [signatures];
export function noteSignature(ctx: Context, id: number | undefined, name: string): void {
    if (ctx.rows.by(signatures, "id", id).length) {
        ctx.note({ code: "unsupported", object: name, feature: "signature" });
    }
}

export function extraReads(kind: ObjectKind, options: ScriptOptions): AnyQuery[] {
    const { parts } = options;
    const owner = kind.securable && ownersOf(kind.securable);
    return [
        ...(kind.properties && parts?.extendedProperties !== false
            ? [kind.properties.class === 1 ? objectProperties : otherProperties]
            : []),
        ...(kind.securable && parts?.permissions ? [permissions] : []),
        ...(kind.key === "principal" && parts?.permissions ? [granted] : []),
        ...(owner && parts?.owners ? [owner] : []),
    ];
}

export function extraSteps(ctx: Context, kind: ObjectKind, target: Target): Step[] {
    return [
        ...(kind.properties && ctx.has("extendedProperties")
            ? propertySteps(ctx, kind.properties, target)
            : []),
        ...(kind.securable && ctx.wants("owners") ? ownerSteps(ctx, kind.securable, target) : []),
        ...(kind.securable && ctx.wants("permissions")
            ? permissionSteps(ctx, kind, kind.securable, target)
            : []),
        ...(kind.key === "principal" && ctx.wants("permissions") ? grantedSteps(ctx, target) : []),
    ];
}

const objectKinds: Record<string, string> = {
    U: "TABLE",
    ET: "TABLE",
    V: "VIEW",
    P: "PROCEDURE",
    PC: "PROCEDURE",
    X: "PROCEDURE",
    FN: "FUNCTION",
    IF: "FUNCTION",
    TF: "FUNCTION",
    FS: "FUNCTION",
    FT: "FUNCTION",
    AF: "AGGREGATE",
    SN: "SYNONYM",
    SO: "SEQUENCE",
    SP: "SECURITY POLICY",
    R: "RULE",
    D: "DEFAULT",
    TR: "TRIGGER",
};
const constraintTypes = new Set(["PK", "UQ", "F", "C", "D", "EC"]);

function propertySteps(ctx: Context, path: PropertyPath, target: Target): Step[] {
    if (path.class !== 1) {
        return ctx.rows
            .by(otherProperties, "majorId", target.ids[path.id])
            .filter(
                (row) =>
                    row.class === path.class ||
                    (row.class === typeColumnClass && path.class === typeClass),
            )
            .map((row) => {
                const column: Level[] = row.columnName ? [["COLUMN", row.columnName]] : [];
                return propertyStep(row, [...path.levels(target), ...column]);
            });
    }
    return ownProperties(ctx, target).flatMap((row) => {
        const levels = objectLevels(row) ?? path.levels(target);
        return levels.length ? [propertyStep(row, levels)] : [];
    });
}

type PropertyRow = Row<typeof objectProperties>;

function ownProperties(ctx: Context, { ids, ref }: Target): readonly PropertyRow[] {
    const { object, child } = ids;
    if (child !== undefined && ref.type !== "index" && ref.type !== "key") {
        return ctx.rows.by(objectProperties, "majorId", child);
    }
    const rows = [
        ...ctx.rows.by(objectProperties, "majorId", object),
        ...ctx.rows.by(objectProperties, "parentId", object),
    ];
    const own =
        child === undefined
            ? rows.filter((row) => isInScript(ctx, row))
            : rows.filter((row) =>
                  row.class === 7 ? row.minorId === child : row.constraintIndexId === child,
              );
    const by = (column: "class" | "majorId" | "minorId") => (a: PropertyRow, b: PropertyRow) =>
        (a[column] ?? 0) - (b[column] ?? 0);
    return own.sort((a, b) => by("class")(a, b) || by("majorId")(a, b) || by("minorId")(a, b));
}

const partOfType: Readonly<Record<string, keyof ScriptParts>> = {
    C: "checks",
    D: "defaults",
    F: "foreignKeys",
    PK: "primaryKeys",
    UQ: "primaryKeys",
    TR: "triggers",
};
/** False for the property of a constraint, index or trigger that the caller left out. */
function isInScript(ctx: Context, row: PropertyRow): boolean {
    if (row.class === 7) {
        return ctx.has(row.isKey ? "primaryKeys" : "indexes");
    }
    const part = row.parentId ? partOfType[row.objectType ?? ""] : undefined;
    return !part || ctx.has(part);
}

type Level = readonly [string, string];

function objectLevels(row: {
    readonly schemaName?: string;
    readonly objectName?: string;
    readonly objectType?: string;
    readonly parentName?: string;
    readonly parentType?: string;
    readonly columnName?: string;
    readonly parameterName?: string;
    readonly indexName?: string;
}): Level[] | undefined {
    if (!row.schemaName || !row.objectName) {
        return undefined;
    }
    const type = row.objectType ?? "";
    const schema: Level = ["SCHEMA", row.schemaName];
    if (row.parentName) {
        return [
            schema,
            [objectKinds[row.parentType ?? ""] ?? "TABLE", row.parentName],
            [
                constraintTypes.has(type) ? "CONSTRAINT" : (objectKinds[type] ?? "CONSTRAINT"),
                row.objectName,
            ],
        ];
    }
    const kind = objectKinds[type];
    if (!kind) {
        return undefined;
    }
    const child: Level[] = row.columnName
        ? [["COLUMN", row.columnName]]
        : row.parameterName
          ? [["PARAMETER", row.parameterName]]
          : row.indexName
            ? [["INDEX", row.indexName]]
            : [];
    return [schema, [kind, row.objectName], ...child];
}

function propertyStep(
    row: { readonly name?: string; readonly value?: string },
    levels: readonly Level[],
): Step {
    const property = literal(row.name);
    const path = levels.map(
        ([type, name], level) =>
            `@level${level}type=N'${type}',@level${level}name=${literal(name)}`,
    );
    const lookup = [0, 1, 2].flatMap((level) =>
        levels[level] ? [`N'${levels[level][0]}'`, literal(levels[level][1])] : ["NULL", "NULL"],
    );
    const { declare = "", value } = variantParameter(row.value);
    return {
        stage: "end",
        exists: `SELECT * FROM sys.fn_listextendedproperty(${[property, ...lookup].join(", ")})`,
        sql: [
            `${declare}EXEC sys.sp_addextendedproperty @name=${property}, @value=${value}${path.length ? ` , ${path.join(", ")}` : ""}`,
        ],
    };
}

function ownerSteps(ctx: Context, securable: Securable, target: Target): Step[] {
    const query = ownersOf(securable);
    const [row] = query ? ctx.rows.by(query, "id", target.ids[securable.id]) : [];
    return row?.owner
        ? [
              {
                  stage: "end",
                  sql: [
                      `ALTER AUTHORIZATION ON ${securable.prefix}${target.name} TO ${quote(row.owner)}`,
                  ],
              },
          ]
        : [];
}

const states: Record<string, string> = { D: "DENY", G: "GRANT", W: "GRANT", R: "REVOKE" };

interface PermissionRow {
    readonly minorId?: number;
    readonly permission?: string;
    readonly state?: string;
    readonly grantee?: string;
    readonly grantor?: string;
}

/** `on` is empty for a permission on the database. */
const permissionText = (row: PermissionRow, on: string): string =>
    `${states[row.state ?? "G"] ?? "GRANT"} ${row.permission}${on ? ` ON ${on}` : ""} TO ${quote(row.grantee)}` +
    (row.state === "W" ? " WITH GRANT OPTION " : "") +
    (row.grantor && row.grantor !== "dbo" ? ` AS ${quote(row.grantor)}` : "");

/** Any state counts: a GRANT must not replace a DENY that is there. `id` is an SQL expression. */
const permissionExists = (
    row: PermissionRow & { readonly columnName?: string },
    permissionClass: number,
    id: string | undefined,
): string => {
    const column = `COLUMNPROPERTY(${id}, ${literal(row.columnName)}, 'ColumnId')`;
    return (
        `SELECT * FROM sys.database_permissions WHERE class = ${permissionClass} AND major_id = ${id} ` +
        `AND minor_id = ${row.minorId ? column : 0} AND permission_name = N'${row.permission}' ` +
        `AND grantee_principal_id = DATABASE_PRINCIPAL_ID(${literal(row.grantee)})`
    );
};

/** Who gives a permission to others must have it first. */
export function byGrantor<R extends PermissionRow>(rows: readonly R[]): R[] {
    const result: R[] = [];
    for (const isColumn of [false, true]) {
        let left = rows.filter((row) => !!row.minorId === isColumn);
        while (left.length) {
            const waiting = new Set(left.filter((r) => r.state === "W").map((r) => r.grantee));
            const isReady = (row: R): boolean => !waiting.has(row.grantor);
            const ready = left.some(isReady) ? left.filter(isReady) : left;
            result.push(...ready);
            left = left.filter((row) => !ready.includes(row));
        }
    }
    return result;
}

const principalClasses: Record<string, string> = { R: "ROLE", A: "APPLICATION ROLE" };

/** The permissions that a user or role has. A new one has none, except that a new user can connect. */
function grantedSteps(ctx: Context, target: Target): Step[] {
    const rows = ctx.rows.by(granted, "granteeId", target.ids.principal);
    const isConnect = (row: PermissionRow): boolean => row.permission === "CONNECT";
    const steps = rows.flatMap((row): Step[] => {
        const name = quote(row.name);
        const full = `${quote(row.schemaName)}.${name}`;
        const on: Record<number, string> = {
            0: "",
            1: row.minorId ? `${full}(${quote(row.columnName)})` : full,
            3: `SCHEMA::${name}`,
            4: `${principalClasses[row.principalType ?? ""] ?? "USER"}::${name}`,
            6: `TYPE::${full}`,
            10: `XML SCHEMA COLLECTION::${full}`,
        };
        const ids: Record<number, string> = {
            0: "0",
            1: `OBJECT_ID(${literal(full)})`,
            3: `SCHEMA_ID(${literal(row.name)})`,
            4: `DATABASE_PRINCIPAL_ID(${literal(row.name)})`,
            6: `TYPE_ID(${literal(full)})`,
            10: `(SELECT xml_collection_id FROM sys.xml_schema_collections WHERE name = ${literal(row.name)} AND schema_id = SCHEMA_ID(${literal(row.schemaName)}))`,
        };
        const place = on[row.class ?? 0];
        const isHidden = (row.class && !row.name) || (row.minorId && !row.columnName);
        if (place === undefined || isHidden) {
            ctx.note({ code: "unsupported", object: target.name, feature: "permission" });
            return [];
        }
        const isDefault = row.class === 0 && isConnect(row) && row.state === "G";
        const exists = permissionExists(row, row.class ?? 0, ids[row.class ?? 0]);
        return isDefault ? [] : [{ stage: "grant", exists, sql: [permissionText(row, place)] }];
    });
    const isSure = target.seesPermissions !== false && ctx.rows.has(granted);
    return target.ref.type === "user" && isSure && !rows.some(isConnect)
        ? [...steps, { stage: "grant", sql: [`REVOKE CONNECT TO ${target.name}`] }]
        : steps;
}

function permissionSteps(
    ctx: Context,
    kind: ObjectKind,
    securable: Securable,
    target: Target,
): Step[] {
    const { [securable.id]: id } = kind.ids({
        full: literal(target.name),
        name: literal(target.ref.name),
        schema: literal(target.ref.schema),
        parent: literal(target.parent),
    });
    const rows = byGrantor(
        ctx.rows
            .by(permissions, "majorId", target.ids[securable.id])
            .filter((row) => row.class === securable.class),
    );
    // Column permissions of the same kind go in one statement, but each needs a check of its own.
    const groups = new Map<string, (typeof rows)[number][]>();
    for (const row of rows) {
        const key = JSON.stringify([
            row.grantee,
            row.grantor,
            row.permission,
            row.state,
            ctx.options.ifNotExists ? row.minorId : !!row.minorId,
        ]);
        const group = groups.get(key);
        if (group) {
            group.push(row);
        } else {
            groups.set(key, [row]);
        }
    }
    return [...groups.values()].flatMap((group): Step[] => {
        const [{ minorId }] = group;
        if (group.some((row) => row.minorId && row.columnName === undefined)) {
            // Without the name of the column, the statement would be about the whole table.
            ctx.note({ code: "unsupported", object: target.name, feature: "permission" });
            return [];
        }
        const columns = minorId ? `(${group.map((row) => quote(row.columnName)).join(", ")})` : "";
        const exists = permissionExists(group[0], securable.class, id);
        const sql = permissionText(group[0], `${securable.prefix}${target.name}${columns}`);
        return [{ stage: "end", exists, sql: [sql] }];
    });
}
