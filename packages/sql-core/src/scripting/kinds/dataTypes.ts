/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { AnyQuery, Row, defineQuery, flag, number, text } from "../catalog";
import { Context, NameExpressions, ObjectKind, Target, dropBy, listInSchema } from "../context";
import { literal, quote, typeArguments } from "../format";
import { bindStatements, columnText, columns, database, visibleColumns } from "../table/columns";
import { checks, defaults } from "../table/constraints";
import { indexReads, indexesOf, inlineIndex, isKey } from "../table/indexes";

const types = defineQuery({
    from: "types u",
    joins: [
        ["types ty", "ty.user_type_id = u.system_type_id"],
        ["table_types tt", "tt.user_type_id = u.user_type_id"],
        ["objects bd", "bd.object_id = u.default_object_id"],
        ["schemas ds", "ds.schema_id = bd.schema_id"],
        ["objects br", "br.object_id = u.rule_object_id"],
        ["schemas rs", "rs.schema_id = br.schema_id"],
    ],
    columns: {
        id: number("u.user_type_id"),
        typeName: text("ty.name"),
        maxLength: number("u.max_length"),
        precision: number("u.precision"),
        scale: number("u.scale"),
        isNullable: flag("u.is_nullable"),
        isTableType: flag("u.is_table_type"),
        isAssemblyType: flag("u.is_assembly_type"),
        isMemoryOptimized: flag("tt.is_memory_optimized"),
        boundDefault: text("bd.name"),
        boundDefaultSchema: text("ds.name"),
        boundRule: text("br.name"),
        boundRuleSchema: text("rs.name"),
    },
    where: ["{type:u.user_type_id}"],
});

const typeExists = ({ name }: Target): string =>
    `SELECT * FROM sys.types WHERE user_type_id = TYPE_ID(${literal(name)})`;

const typeKind = (
    ids: ObjectKind["ids"],
    isTable: 0 | 1,
    reads: readonly AnyQuery[],
    write: (ctx: Context, target: Target, row: Row<typeof types>) => string,
): ObjectKind => ({
    ids,
    list: listInSchema("types", `f.is_user_defined = 1 AND f.is_table_type = ${isTable}`),
    key: "type",
    reads: () => reads,
    create: (ctx, target) => {
        const [row] = ctx.rows.by(types, "id", target.ids.type);
        if (row?.isAssemblyType) {
            ctx.note({ code: "clr", object: target.name });
            return [];
        }
        return (
            row && [
                {
                    stage: "object",
                    exists: typeExists(target),
                    sql: [write(ctx, target, row), ...bindStatements(row, literal(target.name))],
                },
            ]
        );
    },
    drop: dropBy("TYPE", typeExists),
    securable: { class: 6, prefix: "TYPE::", id: "type", permissionClass: "TYPE" },
    properties: {
        class: 6,
        id: "type",
        levels: ({ ref }) => [
            ["SCHEMA", ref.schema ?? "dbo"],
            ["TYPE", ref.name],
        ],
    },
});

const typeId = ({ full }: NameExpressions): string => `TYPE_ID(${full})`;

export const dataType = typeKind(
    (names) => ({ type: typeId(names) }),
    0,
    [types],
    (_, { name }, row) =>
        `CREATE TYPE ${name} FROM ${quote(row.typeName)}${typeArguments(row)} ${row.isNullable ? "NULL" : "NOT NULL"}`,
);

export const tableType = typeKind(
    (names) => ({
        type: typeId(names),
        object: `(SELECT f.type_table_object_id FROM sys.table_types AS f WHERE f.user_type_id = ${typeId(names)})`,
    }),
    1,
    [database, types, columns, ...indexReads, defaults, checks],
    (ctx, { ids, name }, row) => {
        const { object } = ids;
        const byColumn = new Map(
            ctx.rows.by(defaults, "tableId", object).map((d) => [d.columnId, d]),
        );
        const hidden = (thing: string | undefined): string => {
            ctx.note({ code: "noPermission", object: `${quote(thing)} ON ${name}` });
            return "/* hidden from your login */";
        };
        const own = indexesOf(ctx, object).map((index) => ({
            isKey: isKey(index),
            text: inlineIndex(ctx, index, "tableType") ?? "",
        }));
        const items = [
            ...visibleColumns(ctx, object).map((column) => {
                const value = byColumn.get(column.columnId);
                return columnText(
                    ctx,
                    column,
                    name,
                    value && `DEFAULT ${value.definition ?? hidden(column.name)}`,
                );
            }),
            ...own.filter((index) => !index.isKey).map((index) => index.text),
            ...own.filter((index) => index.isKey).map((index) => index.text),
            ...ctx.rows
                .by(checks, "tableId", object)
                .map((c) => `CHECK (${c.definition ?? hidden(c.name)})`),
        ];
        return `CREATE TYPE ${name} AS TABLE(\n\t${items.join(",\n\t")}\n)${row.isMemoryOptimized ? "\nWITH ( MEMORY_OPTIMIZED = ON )" : ""}`;
    },
);

const xmlCollections = defineQuery({
    from: "xml_schema_collections xc",
    joins: [["schemas s", "s.schema_id = xc.schema_id"]],
    columns: {
        id: number("xc.xml_collection_id"),
        definition: text("CONVERT(nvarchar(max), XML_SCHEMA_NAMESPACE(s.name, xc.name))"),
    },
    where: ["{xmlCollection:xc.xml_collection_id}"],
});
const collectionExists = ({ ref }: Target): string =>
    `SELECT * FROM sys.xml_schema_collections WHERE name = ${literal(ref.name)} AND schema_id = SCHEMA_ID(${literal(ref.schema ?? "dbo")})`;

export const xmlSchemaCollection: ObjectKind = {
    ids: ({ name, schema }) => ({
        xmlCollection: `(SELECT f.xml_collection_id FROM sys.xml_schema_collections AS f WHERE f.name = ${name} AND f.schema_id = SCHEMA_ID(${schema}))`,
    }),
    // The first one is of the server.
    list: listInSchema("xml_schema_collections", "f.xml_collection_id > 1"),
    key: "xmlCollection",
    reads: () => [xmlCollections],
    create: (ctx, target) => {
        const [row] = ctx.rows.by(xmlCollections, "id", target.ids.xmlCollection);
        return row?.definition === undefined
            ? undefined
            : [
                  {
                      stage: "object",
                      exists: collectionExists(target),
                      sql: [
                          `CREATE XML SCHEMA COLLECTION ${target.name} AS ${literal(row.definition)}`,
                      ],
                  },
              ];
    },
    drop: dropBy("XML SCHEMA COLLECTION", collectionExists, false),
    securable: {
        class: 10,
        prefix: "XML SCHEMA COLLECTION::",
        id: "xmlCollection",
        permissionClass: "XML SCHEMA COLLECTION",
    },
    properties: {
        class: 10,
        id: "xmlCollection",
        levels: ({ ref }) => [
            ["SCHEMA", ref.schema ?? "dbo"],
            ["XML SCHEMA COLLECTION", ref.name],
        ],
    },
};
