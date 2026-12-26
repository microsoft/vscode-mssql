/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { defineQuery, flag, number, text } from "../catalog";
import { Context, Step, Target } from "../context";
import { commentText, qualified, quote, typeText } from "../format";
import { ColumnRow, columns, database } from "../table/columns";
import { tables } from "../table/table";
import { ScriptObjectType } from "../types";
import { Operation } from "./operation";
import { keyReads, rowKey } from "./rowKey";

/** Internal graph columns have their own names; the `$node_id` kind can be read. */
const readableGraphTypes = [0, 2, 5, 8];
/** `$from_id` and `$to_id`. */
const edgeEnds = [5, 8];

/** Hidden columns are hidden from `SELECT *` on purpose, so a template leaves them out too. */
const isReadable = (column: Pick<ColumnRow, "graphType" | "isHidden" | "isDropped">): boolean =>
    readableGraphTypes.includes(column.graphType ?? 0) && !column.isHidden && !column.isDropped;

/** The sparse columns are written by name, so their column set is left out: SQL Server refuses both. */
export const isWritable = (column: ColumnRow): boolean =>
    !column.graphType &&
    !column.isColumnSet &&
    !column.isIdentity &&
    !column.isComputed &&
    !column.isDropped &&
    !column.generatedAlways &&
    column.typeName !== "timestamp" &&
    column.typeName !== "rowversion";

/** A new row of an edge table also needs the two nodes that it connects. */
const isInsertable = (column: ColumnRow): boolean =>
    isWritable(column) || edgeEnds.includes(column.graphType ?? 0);

/** A comment in place of a value, so a template that is run too early does nothing. */
const placeholder = (column: ColumnRow): string =>
    `/* ${commentText(`${column.name} ${typeText(column, false)}, ${column.isNullable ? "NULL" : "NOT NULL"}`)} */`;

const names = (list: readonly Pick<ColumnRow, "name">[]): string[] =>
    list.map((column) => quote(column.name));

interface TableParts {
    readonly name: string;
    readonly all: readonly ColumnRow[];
    /** The columns that find one row. */
    readonly key: readonly ColumnRow[];
    readonly insertable: readonly ColumnRow[];
    /** The columns that an UPDATE can change. */
    readonly changeable: readonly ColumnRow[];
}

function partsOf(ctx: Context, { ids, name }: Target, enforced: boolean): TableParts {
    const all = ctx.rows.by(columns, "objectId", ids.object);
    const keyNames = rowKey(ctx, ids.object, { enforced });
    const isKey = (column: ColumnRow): boolean => keyNames.includes(column.name ?? "");
    return {
        name,
        all,
        key: all.filter(isKey),
        insertable: all.filter(isInsertable),
        changeable: all.filter((column) => isWritable(column) && !isKey(column)),
    };
}

const rowTypes = new Set<ScriptObjectType>(["table", "view"]);

/** A script of the columns of a table or view. `needsKey`: it must find exactly one row. */
const template = (
    write: (parts: TableParts, target: Target, ctx: Context) => readonly string[],
    { needsKey = false } = {},
): Operation => ({
    reads: (type) => (rowTypes.has(type) ? keyReads : undefined),
    steps: (ctx, target): Step[] | undefined => {
        const parts = partsOf(ctx, target, needsKey);
        if (parts.all.length === 0) {
            return undefined;
        }
        if (needsKey && parts.key.length === 0) {
            ctx.note({ code: "unsupported", object: target.name, feature: "noKey" });
            return [];
        }
        return [{ stage: "object", sql: write(parts, target, ctx) }];
    },
});

const defaultRows = 1000;
/** With the columns of the system views, which the other scripts have no use for. */
const selectColumns = defineQuery({
    from: "all_columns c",
    columns: {
        objectId: number("c.object_id"),
        name: text("c.name"),
        isSparse: flag("c.is_sparse"),
        isColumnSet: flag("c.is_column_set"),
        isHidden: flag("c.is_hidden"),
        graphType: number("c.graph_type"),
        isDropped: flag("c.is_dropped_ledger_column"),
    },
    where: ["{object:c.object_id}"],
    order: ["c.object_id", "c.column_id"],
});

export const select: Operation = {
    isForSystem: true,
    isQuery: true,
    reads: (type) => (rowTypes.has(type) ? [database, tables, selectColumns] : undefined),
    steps: (ctx, { ids, name }): Step[] | undefined => {
        const all = ctx.rows.by(selectColumns, "objectId", ids.object);
        if (all.length === 0) {
            return undefined;
        }
        // With a column set, the sparse columns come back in the column set.
        const hasColumnSet = all.some((column) => column.isColumnSet);
        const list = names(all.filter((c) => isReadable(c) && !(hasColumnSet && c.isSparse)));
        const prefix = ctx.dialect.crossDatabaseNames ? ctx.rows.all(database)[0]?.name : undefined;
        const from = prefix ? `${quote(prefix)}.${name}` : name;
        const [table] = ctx.rows.by(tables, "id", ids.object);
        const hint = table?.isMemoryOptimized ? " WITH (SNAPSHOT)" : "";
        return [{ stage: "object", sql: [selectText(from, list, ctx.options.selectRows, hint)] }];
    },
};

export const selectText = (
    from: string,
    list: readonly string[],
    rows = defaultRows,
    hint = "",
): string =>
    `SELECT TOP (${rows}) ${list.length ? list.join("\n      ,") : "*"}\n  FROM ${from}${hint}`;

export const insert = template(({ name, insertable }) => {
    if (insertable.length === 0) {
        return [`INSERT INTO ${name}\nDEFAULT VALUES`];
    }
    const separator = "\n           ,";
    return [
        `INSERT INTO ${name}\n           (${names(insertable).join(separator)})\n     VALUES\n           (${insertable.map(placeholder).join(separator)})`,
    ];
});

const assign = (list: readonly ColumnRow[], separator: string): string =>
    list.map((c) => `${quote(c.name)} = ${placeholder(c)}`).join(separator);
const filter = ({ key }: TableParts): string =>
    key.length ? assign(key, "\n   AND ") : "/* add a filter */";

export const update = template((parts) => [
    `UPDATE ${parts.name}\n   SET ${assign(parts.changeable, "\n      ,") || "/* add columns */"}\n WHERE ${filter(parts)}`,
]);

export const deleteRows = template((parts) => [
    `DELETE FROM ${parts.name}\n WHERE ${filter(parts)}`,
]);

/** `VALUES (…), (…)`, or the longer form for the servers that do not have it. */
export const rowSource = (ctx: Context, rows: readonly string[]): string =>
    ctx.dialect.rowConstructors
        ? `VALUES\n    ${rows.map((row) => `(${row})`).join(",\n    ")}`
        : `\n    ${rows.map((row) => `SELECT ${row}`).join("\n    UNION ALL\n    ")}`;

/** The end of a MERGE. Columns have their quotes already. */
export function mergeActions(
    key: readonly string[],
    updates: readonly string[],
    inserts: readonly string[],
): string {
    const on = key.length
        ? key.map((name) => `target.${name} = source.${name}`).join(" AND ")
        : "/* add the columns that match */";
    return [
        `   ON ${on}`,
        ...(updates.length
            ? [
                  "WHEN MATCHED THEN",
                  `    UPDATE SET ${updates.map((name) => `${name} = source.${name}`).join("\n              ,")}`,
              ]
            : []),
        "WHEN NOT MATCHED BY TARGET THEN",
        ...(inserts.length
            ? [
                  `    INSERT (${inserts.join(", ")})`,
                  `    VALUES (${inserts.map((name) => `source.${name}`).join(", ")});`,
              ]
            : ["    INSERT DEFAULT VALUES;"]),
    ].join("\n");
}

export const merge = template(({ name, all, key, insertable, changeable }, _, ctx) => {
    const source = all.filter((column) => insertable.includes(column) || key.includes(column));
    return [
        `MERGE INTO ${name} AS target\nUSING (${rowSource(ctx, [source.map(placeholder).join(", ")])}\n) AS source (${names(source).join(", ")})\n` +
            mergeActions(names(key), names(changeable), names(insertable)),
    ];
});

const maxNameLength = 128;

/** Names that a server accepts, and that are all different. */
function uniqueNames(wanted: readonly string[]): string[] {
    const used = new Set<string>();
    return wanted.map((name) => {
        let result = name.slice(0, maxNameLength);
        for (let n = 2; used.has(result.toLowerCase()); n++) {
            result = `${name.slice(0, maxNameLength - `_${n}`.length)}_${n}`;
        }
        used.add(result.toLowerCase());
        return result;
    });
}

/** Four procedures: read, add, change and delete one row. */
export const crudProcedures = template(
    ({ name, all, key, insertable, changeable }, { ref }) => {
        const parameters = uniqueNames(
            all.map((column) => `@${(column.name ?? "").replace(/[^\p{L}\p{N}_]/gu, "_")}`),
        );
        const parameter = (column: ColumnRow): string => parameters[all.indexOf(column)];
        const set = (list: readonly ColumnRow[], separator: string): string =>
            list.map((c) => `${quote(c.name)} = ${parameter(c)}`).join(separator);
        const match = set(key, " AND ");
        const procedure = (
            suffix: string,
            used: readonly ColumnRow[],
            body: string,
            isOptional = false,
        ): string => {
            const own = `usp_${ref.name.slice(0, maxNameLength - `usp__${suffix}`.length)}_${suffix}`;
            const list = used.map(
                (c) =>
                    `    ${parameter(c)} ${typeText(c, false)}${isOptional && c.isNullable ? " = NULL" : ""}`,
            );
            return `CREATE PROCEDURE ${qualified(ref.schema, own)}\n${list.join(",\n")}${list.length ? "\n" : ""}AS\nBEGIN\n    SET NOCOUNT ON;\n\n${body}\nEND`;
        };
        return [
            procedure(
                "Select",
                key,
                `    SELECT ${names(all.filter(isReadable)).join("\n          ,")}\n      FROM ${name}\n     WHERE ${match};`,
            ),
            procedure(
                "Insert",
                insertable,
                insertable.length
                    ? `    INSERT INTO ${name}\n        (${names(insertable).join(", ")})\n    VALUES\n        (${insertable.map(parameter).join(", ")});`
                    : `    INSERT INTO ${name}\n    DEFAULT VALUES;`,
                true,
            ),
            // A parameter that a caller forgets must not empty its column, so these have no defaults.
            ...(changeable.length
                ? [
                      procedure(
                          "Update",
                          [...key, ...changeable],
                          `    UPDATE ${name}\n       SET ${set(changeable, "\n          ,")}\n     WHERE ${match};`,
                      ),
                  ]
                : []),
            procedure("Delete", key, `    DELETE FROM ${name}\n     WHERE ${match};`),
        ];
    },
    { needsKey: true },
);
