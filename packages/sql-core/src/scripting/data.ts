/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { AnyQuery, defineQuery, flag, number, text } from "./catalog";
import { SqlValue } from "../common/sqlReader";
import { Context, Target } from "./context";
import { literal, quote, typeText } from "./format";
import { keyReads, rowKey } from "./operations/rowKey";
import { isWritable, mergeActions, rowSource } from "./operations/templates";
import { ColumnRow, columns } from "./table/columns";
import { tables } from "./table/table";
import { ScriptDataOptions } from "./types";
import { binaryLiteral, selectVariant, typedVariant } from "./variant";

/** The rows of a table as INSERT or MERGE statements. */

const canUnmask = (scope: string): string => `HAS_PERMS_BY_NAME(${scope}) = 1`;
const maskedColumns = defineQuery({
    from: "columns c",
    columns: {
        id: number("c.object_id"),
        name: text("c.name"),
        canRead: flag(
            `CASE WHEN ${canUnmask("QUOTENAME(DB_NAME()), 'DATABASE', 'UNMASK'")} OR ` +
                `${canUnmask("QUOTENAME(OBJECT_SCHEMA_NAME(c.object_id)) + N'.' + QUOTENAME(OBJECT_NAME(c.object_id)), 'OBJECT', 'UNMASK', c.name, 'COLUMN'")} THEN 1 ELSE 0 END`,
        ),
    },
    where: ["{object:c.object_id}", "c.is_masked = 1"],
});
export const dataReads: readonly AnyQuery[] = [...keyReads, tables, maskedColumns];

const plainNumbers = new Set(["int", "bigint", "smallint", "tinyint", "bit", "decimal", "numeric"]);
const texts = new Set([
    "char",
    "varchar",
    "nchar",
    "nvarchar",
    "text",
    "ntext",
    "uniqueidentifier",
    "sysname",
    "xml",
    "json",
    "vector",
]);
const dates = new Set(["date", "datetime", "datetime2", "smalldatetime", "datetimeoffset", "time"]);

/** How a value travels: the server writes it as text, so no driver can round or shift it. */
interface Transfer {
    readonly select: (column: string) => string;
    readonly write: (value: string) => string;
}
const asText = (write: (value: string) => string, style?: number): Transfer => ({
    select: (name) => `CONVERT(nvarchar(max), ${name}${style === undefined ? "" : `, ${style}`})`,
    write,
});
const asIs = (value: string): string => value;
const selectBinary = (name: string): string =>
    `CONVERT(varchar(max), CONVERT(varbinary(max), ${name}), 1)`;

function transferOf(column: ColumnRow): Transfer {
    // vector is stored as varbinary, so only the types of the user are replaced by what is under them.
    const isAlias = column.typeIsUser || column.typeName === undefined;
    const type = (isAlias ? column.baseType : undefined) ?? column.typeName ?? "";
    if (plainNumbers.has(type)) {
        return asText(asIs);
    }
    if (texts.has(type)) {
        return asText(literal);
    }
    if (dates.has(type)) {
        return asText(literal, 126);
    }
    switch (type) {
        case "money":
        case "smallmoney":
            return asText(asIs, 2);
        case "float":
        case "real":
            // Style 3 writes 17 digits, which is enough to get the same number back. With this style, the
            // server refuses to make nvarchar(max) of a negative number.
            return { select: (name) => `CONVERT(nvarchar(30), ${name}, 3)`, write: asIs };
        case "binary":
        case "varbinary":
        case "image":
            return { select: selectBinary, write: binaryLiteral };
        case "sql_variant":
            return {
                select: selectVariant,
                // The rows of one VALUES list share a type per column, so each value must be a sql_variant.
                write: (value) => `CAST(${typedVariant(value)} AS sql_variant)`,
            };
        default: {
            // geography, geometry, hierarchyid and other CLR types keep every detail as binary.
            const written = typeText(column);
            return {
                select: selectBinary,
                write: (value) => `CAST(${binaryLiteral(value)} AS ${written})`,
            };
        }
    }
}

const defaultRows = 10000;
const rowsPerStatement = 500;

export interface DataScript {
    readonly query: string;
    readonly write: (rows: readonly (readonly SqlValue[])[]) => string[];
}

/** Undefined, with a note, when the rows cannot be in a script. */
export function dataScript(
    ctx: Context,
    { ids, name }: Target,
    options: ScriptDataOptions,
): DataScript | undefined {
    const { statement = "insert", maxRows = defaultRows, keepIdentity = true } = options;
    const [table] = ctx.rows.by(tables, "id", ids.object);
    const used = ctx.rows
        .by(columns, "objectId", ids.object)
        .filter((column) => isWritable(column) || (keepIdentity && !!column.isIdentity));
    const key = rowKey(ctx, ids.object);
    const refuse = (feature: "edgeData" | "encryptedData" | "noKey"): undefined => {
        ctx.note({ code: "unsupported", object: name, feature });
        return undefined;
    };
    if (table?.isEdge) {
        return refuse("edgeData");
    }
    if (used.some((column) => column.encryptionType)) {
        return refuse("encryptedData");
    }
    // When the server refused to tell, the values could be masked.
    const isUnknown = ctx.notes.some((note) => note.code === "queryFailed");
    if (isUnknown || ctx.rows.by(maskedColumns, "id", ids.object).some((c) => !c.canRead)) {
        ctx.note({ code: "maskedData", object: name });
        return undefined;
    }
    if (used.some((c) => (c.typeName ?? c.baseType) === "vector" && c.vectorBase !== "float16")) {
        ctx.note({ code: "roundedData", object: name });
    }
    const isUsed = (columnName: string): boolean => used.some((c) => c.name === columnName);
    if (used.length === 0 || (statement === "merge" && !(key.length && key.every(isUsed)))) {
        return refuse("noKey");
    }
    const transfers = used.map(transferOf);
    const names = used.map((column) => quote(column.name));
    const order = key.length ? `\nORDER BY ${key.map(quote).join(", ")}` : "";
    const list = names.map((column, index) => `${transfers[index].select(column)} AS c${index}`);
    return {
        query: `SELECT TOP (${maxRows + 1}) ${list.join(", ")}\nFROM ${name}${order}`,
        write: (rows) => {
            if (rows.length === 0) {
                ctx.note({ code: "noRows", object: name });
                return [];
            }
            if (rows.length > maxRows) {
                ctx.note({ code: "rowLimit", object: name, detail: String(maxRows) });
            }
            const tuples = rows
                .slice(0, maxRows)
                .map((row) =>
                    row
                        .map((value, index) =>
                            value === null ? "NULL" : transfers[index].write(String(value)),
                        )
                        .join(", "),
                );
            const updates = used
                .filter((column) => !key.includes(column.name ?? "") && !column.isIdentity)
                .map((column) => quote(column.name));
            const statements: string[] = [];
            for (let start = 0; start < tuples.length; start += rowsPerStatement) {
                const source = rowSource(ctx, tuples.slice(start, start + rowsPerStatement));
                statements.push(
                    statement === "insert"
                        ? `INSERT INTO ${name} (${names.join(", ")})\n${source.trimStart()}`
                        : `MERGE INTO ${name} AS target\nUSING (${source}\n) AS source (${names.join(", ")})\n` +
                              mergeActions(key.map(quote), updates, names),
                );
            }
            return used.some((column) => column.isIdentity)
                ? [
                      `SET IDENTITY_INSERT ${name} ON`,
                      ...statements,
                      `SET IDENTITY_INSERT ${name} OFF`,
                  ]
                : statements;
        },
    };
}
