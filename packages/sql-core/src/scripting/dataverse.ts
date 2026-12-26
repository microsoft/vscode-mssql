/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { sqlNStringLiteral } from "../common/literals";
import {
    SqlReadError,
    SqlReadOptions,
    SqlReader,
    SqlRecord,
    readBoolean,
    readNumber,
    readString,
    toRecords,
} from "../common/sqlReader";
import { Context, Target } from "./context";
import { quote, typeArguments } from "./format";
import { selectText } from "./operations/templates";
import { ScriptOperation } from "./types";

/** Dataverse takes one plain SELECT at a time, without variables, functions or temporary tables. */
export async function dataverseScript(
    reader: SqlReader,
    ctx: Context,
    { ref, name }: Target,
    operation: ScriptOperation,
    options?: SqlReadOptions,
): Promise<string[]> {
    if (operation !== "select" && operation !== "create") {
        ctx.note({ code: "readOnlyEndpoint", object: name });
        return [];
    }
    const columns = await readColumns(reader, ref.schema ?? "dbo", ref.name, options);
    if (columns.length === 0) {
        ctx.note({ code: "notFound", object: name });
        return [];
    }
    const names = columns.map((column) => quote(readString(column, "name")));
    if (operation === "select") {
        return [selectText(name, names, ctx.options.selectRows)];
    }
    ctx.note({ code: "readOnlyEndpoint", object: name });
    const lines = columns.map((column, index) => {
        const isNullable =
            readBoolean(column, "is_nullable") ?? readString(column, "nullable_text") === "YES";
        return `\t${names[index]} ${typeOf(column)} ${isNullable ? "NULL" : "NOT NULL"}`;
    });
    return [`CREATE TABLE ${name}(\n${lines.join(",\n")}\n)`];
}

function typeOf(column: SqlRecord): string {
    const typeName = readString(column, "type_name");
    const length = readNumber(column, "character_length");
    if (length !== undefined) {
        return `${quote(typeName)}${length < 0 ? "(max)" : `(${length})`}`;
    }
    return `${quote(typeName)}${typeArguments({
        typeName,
        maxLength: readNumber(column, "max_length"),
        precision: readNumber(column, "precision"),
        scale: readNumber(column, "scale") ?? readNumber(column, "datetime_precision"),
    })}`;
}

async function readColumns(
    reader: SqlReader,
    schemaName: string,
    objectName: string,
    options?: SqlReadOptions,
): Promise<SqlRecord[]> {
    const schema = sqlNStringLiteral(schemaName);
    const name = sqlNStringLiteral(objectName);
    const queries = [
        `SELECT c.name AS name, t.name AS type_name, c.max_length AS max_length, c.precision AS precision, c.scale AS scale, c.is_nullable AS is_nullable
FROM sys.columns AS c
JOIN sys.objects AS o ON o.object_id = c.object_id
JOIN sys.schemas AS s ON s.schema_id = o.schema_id
JOIN sys.types AS t ON t.user_type_id = c.user_type_id
WHERE s.name = ${schema} AND o.name = ${name}
ORDER BY c.column_id`,
        `SELECT c.COLUMN_NAME AS name, c.DATA_TYPE AS type_name, c.CHARACTER_MAXIMUM_LENGTH AS character_length, c.NUMERIC_PRECISION AS precision, c.NUMERIC_SCALE AS scale, c.DATETIME_PRECISION AS datetime_precision, c.IS_NULLABLE AS nullable_text
FROM INFORMATION_SCHEMA.COLUMNS AS c
WHERE c.TABLE_SCHEMA = ${schema} AND c.TABLE_NAME = ${name}
ORDER BY c.ORDINAL_POSITION`,
    ];
    let failure: unknown;
    for (const query of queries) {
        try {
            const [set] = await reader.read(query, options);
            const rows = toRecords(set);
            if (rows.length) {
                return rows;
            }
            failure = undefined;
        } catch (error) {
            if (!(error instanceof SqlReadError) || error.kind !== "server") {
                throw error;
            }
            failure = error;
        }
    }
    if (failure) {
        throw failure;
    }
    return [];
}
