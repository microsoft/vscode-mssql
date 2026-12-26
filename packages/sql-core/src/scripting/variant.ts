/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { Column, text } from "./catalog";
import { literal } from "./format";

/**
 * Values of `sql_variant`: extended properties, partition limits and data. The server writes the value
 * as text together with its own type, so no driver can round or shift it.
 */
export interface Variant {
    readonly type: string;
    readonly precision: string;
    readonly scale: string;
    /** In bytes. */
    readonly maxLength: number;
    readonly collation: string;
    readonly value: string;
}

const property = (sql: string, key: string): string =>
    `CONVERT(nvarchar(128), SQL_VARIANT_PROPERTY(${sql}, '${key}'))`;

/** An expression that gives `type|precision|scale|length|collation|value`, or NULL. */
export function selectVariant(sql: string): string {
    const type = property(sql, "BaseType");
    const parts = ["BaseType", "Precision", "Scale", "MaxLength", "Collation"].map((key) =>
        property(sql, key),
    );
    return (
        `CASE WHEN ${sql} IS NOT NULL THEN CONCAT(${parts.join(", N'|', ")}, N'|', ` +
        `CASE WHEN ${type} IN (N'binary', N'varbinary') THEN CONVERT(nvarchar(max), CONVERT(varbinary(8000), ${sql}), 1) ` +
        // From sql_variant, the server makes only 4000 characters of nvarchar(max).
        `WHEN ${type} IN (N'varchar', N'char') AND DATALENGTH(${sql}) > 4000 THEN CONVERT(nvarchar(max), CONVERT(varchar(8000), ${sql})) ` +
        // Style 3 writes 17 digits, which is enough to get the same number back. With this style, the
        // server refuses to make nvarchar(max) of a negative number.
        `WHEN ${type} IN (N'float', N'real') THEN CONVERT(nvarchar(30), CONVERT(float, ${sql}), 3) ` +
        `ELSE CONVERT(nvarchar(max), ${sql}, 126) END) END`
    );
}

export const variant = (sql: string): Column<string> => text(selectVariant(sql));

export function parseVariant(value: string): Variant {
    const [type, precision, scale, length, collation, ...rest] = value.split("|");
    return {
        type,
        precision,
        scale,
        maxLength: Number(length) || 0,
        collation,
        value: rest.join("|"),
    };
}

const plainNumbers = new Set([
    "int",
    "bigint",
    "smallint",
    "tinyint",
    "bit",
    "decimal",
    "numeric",
    "money",
    "smallmoney",
    "float",
    "real",
]);

/** The server writes an empty binary value as an empty text, not as 0x. */
export const binaryLiteral = (value: string): string => value || "0x";

/** A literal for a place that has a type of its own, such as a limit of a partition function. */
export function variantLiteral(text: string | undefined): string {
    if (text === undefined) {
        return "NULL";
    }
    const { type, value } = parseVariant(text);
    if (type.endsWith("binary")) {
        return binaryLiteral(value);
    }
    return plainNumbers.has(type) ? value : literal(value);
}

/** An expression with the type, length and collation of the value. */
export function typedVariant(text: string): string {
    const { type, precision, scale, maxLength, collation, value } = parseVariant(text);
    const lengths: Record<string, string> = {
        decimal: `(${precision}, ${scale})`,
        numeric: `(${precision}, ${scale})`,
        datetime2: `(${scale})`,
        datetimeoffset: `(${scale})`,
        time: `(${scale})`,
        varchar: `(${Math.max(1, maxLength)})`,
        char: `(${Math.max(1, maxLength)})`,
        varbinary: `(${Math.max(1, maxLength)})`,
        binary: `(${Math.max(1, maxLength)})`,
        nvarchar: `(${Math.max(1, maxLength / 2)})`,
        nchar: `(${Math.max(1, maxLength / 2)})`,
    };
    const source = type.endsWith("binary") ? binaryLiteral(value) : literal(value);
    const collate = collation ? ` COLLATE ${collation}` : "";
    return `CAST(${source} AS ${type}${lengths[type] ?? ""})${collate}`;
}

const parameterTypes = new Set(["nvarchar", "nchar", "int", "bit"]);
/** The longest text that sql_variant takes as nvarchar. */
const longestText = 4000;

/**
 * A value for the `sql_variant` parameter of a procedure. Text is `nvarchar`, as other tools write it.
 * `declare` keeps the type of the others, because a parameter takes no expression.
 */
export function variantParameter(text: string | undefined): { declare?: string; value: string } {
    if (text === undefined) {
        return { value: "NULL" };
    }
    const { type, value } = parseVariant(text);
    const isText = type === "varchar" || type === "char";
    return parameterTypes.has(type) || (isText && value.length <= longestText)
        ? { value: variantLiteral(text) }
        : { declare: `DECLARE @value sql_variant = ${typedVariant(text)};\n`, value: "@value" };
}
