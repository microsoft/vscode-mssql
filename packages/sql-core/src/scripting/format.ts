/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** Names, literals and types as T-SQL text. */

export const quote = (name: string | undefined): string =>
    `[${(name ?? "").replaceAll("]", "]]")}]`;
export const literal = (value: string | undefined): string =>
    `N'${(value ?? "").replaceAll("'", "''")}'`;

export function qualified(schema: string | undefined, name: string | undefined): string {
    return schema ? `${quote(schema)}.${quote(name)}` : quote(name);
}

export const onOff = (value: boolean | undefined): string => (value ? "ON" : "OFF");

/** The type of a column, parameter, alias type or sequence, as the catalog gives it. */
export interface TypeInfo {
    readonly typeName?: string;
    readonly typeSchema?: string;
    readonly typeIsUser?: boolean;
    /** In bytes. -1 for `max`. */
    readonly maxLength?: number;
    readonly precision?: number;
    readonly scale?: number;
    readonly vectorDimensions?: number;
    readonly vectorBase?: string;
    /** 0 or undefined for XML without a schema collection. */
    readonly xmlCollectionId?: number;
    readonly xmlCollection?: string;
    readonly xmlCollectionSchema?: string;
    readonly isXmlDocument?: boolean;
}

const unicodeTypes = new Set(["nvarchar", "nchar"]);
const lengthTypes = new Set(["varchar", "char", "varbinary", "binary", ...unicodeTypes]);
const scaleTypes = new Set(["datetime2", "datetimeoffset", "time"]);

/** `(100)`, `(max)`, `(9, 2)` or nothing. */
export function typeArguments(info: TypeInfo): string {
    const type = info.typeName ?? "";
    const length = info.maxLength ?? 0;
    if (lengthTypes.has(type)) {
        return length === -1 ? "(max)" : `(${unicodeTypes.has(type) ? length / 2 : length})`;
    }
    if (type === "decimal" || type === "numeric") {
        return `(${info.precision}, ${info.scale})`;
    }
    if (scaleTypes.has(type)) {
        return `(${info.scale})`;
    }
    if (type === "vector" && info.vectorDimensions) {
        const base = info.vectorBase?.toLowerCase();
        return `(${info.vectorDimensions}${base ? `, ${base}` : ""})`;
    }
    return "";
}

/** For the few places where T-SQL does not take `N'…'`. */
export const plainLiteral = (value: string | undefined): string => literal(value).slice(1);

/** In place of a definition that the login cannot see. The script does not run until it is replaced. */
export const hiddenText = "/* hidden from your login */";

const isHiddenXml = ({ xmlCollectionId, xmlCollection }: TypeInfo): boolean =>
    !!xmlCollectionId && xmlCollection === undefined;
/** The login can see the column, but not its alias type or its XML schema collection. */
export const isHiddenType = (info: TypeInfo): boolean =>
    info.typeName === undefined || isHiddenXml(info);

/** `brackets` gives `[int]`, else `int`. */
export function typeText(info: TypeInfo, brackets = true): string {
    const { typeName: name } = info;
    if (name === undefined) {
        return hiddenText;
    }
    if (info.typeIsUser) {
        return qualified(info.typeSchema, name);
    }
    const collection = isHiddenXml(info)
        ? hiddenText
        : qualified(info.xmlCollectionSchema, info.xmlCollection);
    const xml =
        name === "xml" && (info.xmlCollectionId || info.xmlCollection)
            ? `(${info.isXmlDocument ? "DOCUMENT" : "CONTENT"} ${collection})`
            : "";
    return `${brackets ? quote(name) : name}${typeArguments(info)}${xml}`;
}

/** Safe inside a `/* … *\/` or `--` comment. */
export const commentText = (value: string): string =>
    value
        .replaceAll("*/", "* /")
        .replaceAll("/*", "/ *")
        .replace(/[\r\n\u0085\u2028\u2029]+/g, " ");
