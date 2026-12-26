/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { Row, defineQuery, flag, number, text } from "../catalog";
import { Context } from "../context";
import {
    hiddenText,
    isHiddenType,
    literal,
    plainLiteral,
    qualified,
    quote,
    typeText,
} from "../format";

/** The columns that describe a type, for a view with the alias `v` and a join `ty` to its type. */
export const typeColumns = <const A extends string>(v: A) =>
    ({
        typeName: text("ty.name"),
        typeSchema: text("ts.name"),
        typeIsUser: flag("ty.is_user_defined"),
        maxLength: number(`${v}.max_length`),
        precision: number(`${v}.precision`),
        scale: number(`${v}.scale`),
        vectorDimensions: number(`${v}.vector_dimensions`),
        vectorBase: text(`${v}.vector_base_type_desc`),
        xmlCollectionId: number(`${v}.xml_collection_id`),
        xmlCollection: text("xc.name"),
        xmlCollectionSchema: text("xs.name"),
        isXmlDocument: flag(`${v}.is_xml_document`),
    }) as const;
export const typeJoins = (v: string): (readonly [string, string])[] => [
    ["types ty", `ty.user_type_id = ${v}.user_type_id`],
    ["schemas ts", "ts.schema_id = ty.schema_id"],
    [
        "xml_schema_collections xc",
        `xc.xml_collection_id = ${v}.xml_collection_id AND xc.xml_collection_id <> 0`,
    ],
    ["schemas xs", "xs.schema_id = xc.schema_id"],
];

export const columns = defineQuery({
    from: "columns c",
    joins: [
        ...typeJoins("c"),
        ["types bt", "bt.user_type_id = c.system_type_id"],
        [
            "identity_columns ic",
            "ic.object_id = c.object_id AND ic.column_id = c.column_id AND c.is_identity = 1",
        ],
        [
            "computed_columns cc",
            "cc.object_id = c.object_id AND cc.column_id = c.column_id AND c.is_computed = 1",
        ],
        [
            "masked_columns mc",
            "mc.object_id = c.object_id AND mc.column_id = c.column_id AND c.is_masked = 1",
        ],
        ["column_encryption_keys ek", "ek.column_encryption_key_id = c.column_encryption_key_id"],
        ["objects bd", "bd.object_id = c.default_object_id AND bd.parent_object_id = 0"],
        ["schemas ds", "ds.schema_id = bd.schema_id"],
        ["objects br", "br.object_id = c.rule_object_id AND br.parent_object_id = 0"],
        ["schemas rs", "rs.schema_id = br.schema_id"],
        [
            "pdw_column_distribution_properties pc",
            "pc.object_id = c.object_id AND pc.column_id = c.column_id",
        ],
    ],
    columns: {
        objectId: number("c.object_id"),
        columnId: number("c.column_id"),
        name: text("c.name"),
        ...typeColumns("c"),
        baseType: text("bt.name"),
        collation: text("c.collation_name"),
        isNullable: flag("c.is_nullable"),
        isAnsiPadded: flag("c.is_ansi_padded"),
        isRowGuid: flag("c.is_rowguidcol"),
        isIdentity: flag("c.is_identity"),
        isComputed: flag("c.is_computed"),
        isFilestream: flag("c.is_filestream"),
        isSparse: flag("c.is_sparse"),
        isColumnSet: flag("c.is_column_set"),
        generatedAlways: number("c.generated_always_type"),
        isHidden: flag("c.is_hidden"),
        graphType: number("c.graph_type"),
        isDropped: flag("c.is_dropped_ledger_column"),
        encryptionType: number("c.encryption_type"),
        encryptionAlgorithm: text("c.encryption_algorithm_name"),
        encryptionKey: text("ek.name"),
        seed: text("CONVERT(nvarchar(50), ic.seed_value)"),
        increment: text("CONVERT(nvarchar(50), ic.increment_value)"),
        notForReplication: flag("ic.is_not_for_replication"),
        computed: text("cc.definition"),
        isPersisted: flag("cc.is_persisted"),
        isMasked: flag("c.is_masked"),
        maskingFunction: text("mc.masking_function"),
        defaultId: number("c.default_object_id"),
        ruleId: number("c.rule_object_id"),
        typeDefaultId: number("CASE WHEN ty.is_user_defined = 1 THEN ty.default_object_id END"),
        typeRuleId: number("CASE WHEN ty.is_user_defined = 1 THEN ty.rule_object_id END"),
        boundDefault: text("bd.name"),
        boundDefaultSchema: text("ds.name"),
        boundRule: text("br.name"),
        boundRuleSchema: text("rs.name"),
        distributionOrdinal: number("pc.distribution_ordinal"),
    },
    where: ["{object:c.object_id}"],
    order: ["c.object_id", "c.column_id"],
});
export type ColumnRow = Row<typeof columns>;

/** The database: its name for USE, and the collation that its columns have without COLLATE. */
export const database = defineQuery({
    from: "databases db",
    columns: { name: text("db.name"), collation: text("db.collation_name") },
    where: ["db.name = DB_NAME()"],
});

/** Columns that a script can name. Graph tables also have internal columns. */
export const visibleColumns = (ctx: Context, id: number | undefined): ColumnRow[] =>
    ctx.rows.by(columns, "objectId", id).filter((c) => !c.graphType && !c.isDropped);

const generated: Record<number, string> = {
    1: "ROW START",
    2: "ROW END",
    7: "transaction_id START",
    8: "transaction_id END",
    9: "sequence_number START",
    10: "sequence_number END",
};

export function columnText(
    ctx: Context,
    column: ColumnRow,
    table: string,
    inlineDefault?: string,
): string {
    const name = quote(column.name);
    const hidden = (): string => {
        ctx.note({ code: "noPermission", object: `${table}.${name}` });
        return hiddenText;
    };
    if (column.isComputed || column.computed !== undefined) {
        const persisted = column.isPersisted
            ? ` PERSISTED${column.isNullable ? "" : " NOT NULL"}`
            : "";
        return `${name}  AS ${column.computed ?? hidden()}${persisted}`;
    }
    const { collation } = column;
    const isEncrypted = !!column.encryptionType;
    const writeCollation =
        collation !== undefined &&
        !column.typeIsUser &&
        (isEncrypted ||
            (ctx.has("collation") && collation !== ctx.rows.all(database)[0]?.collation));
    // An alias type can be replaced by the type under it, for a database that does not have the alias.
    const type =
        ctx.options.baseTypes && (column.typeIsUser || !column.typeName) && column.baseType
            ? { ...column, typeName: column.baseType, typeIsUser: false }
            : column;
    if (isHiddenType(type)) {
        hidden();
    }
    let result = `${name} ${typeText(type)}`;
    if (column.isFilestream) {
        result += " FILESTREAM ";
    }
    if (writeCollation) {
        result += ` COLLATE ${collation}`;
    }
    if (column.isSparse) {
        result += " SPARSE ";
    }
    if (column.isColumnSet) {
        result += " COLUMN_SET FOR ALL_SPARSE_COLUMNS ";
    }
    if (column.isMasked) {
        const mask = column.maskingFunction;
        result += ` MASKED WITH (FUNCTION = ${mask ? `'${mask.replaceAll("'", "''")}'` : hidden()})`;
    }
    const always = generated[column.generatedAlways ?? 0];
    if (always) {
        result += ` GENERATED ALWAYS AS ${always}${column.isHidden ? " HIDDEN" : ""}`;
    }
    if (column.isIdentity) {
        result += column.seed ? ` IDENTITY(${column.seed},${column.increment})` : " IDENTITY";
        if (column.notForReplication) {
            result += " NOT FOR REPLICATION";
        }
    }
    if (column.isRowGuid) {
        result += " ROWGUIDCOL ";
    }
    if (isEncrypted) {
        const key = column.encryptionKey ? quote(column.encryptionKey) : hidden();
        const kind = column.encryptionType === 1 ? "Deterministic" : "Randomized";
        result += ` ENCRYPTED WITH (COLUMN_ENCRYPTION_KEY = ${key}, ENCRYPTION_TYPE = ${kind}, ALGORITHM = ${plainLiteral(column.encryptionAlgorithm)})`;
    }
    result += column.isNullable ? " NULL" : " NOT NULL";
    return inlineDefault ? `${result} ${inlineDefault}` : result;
}

/** What has an old-style default or rule, that sp_bindefault and sp_bindrule bound to it. */
interface Bound {
    readonly boundDefault?: string;
    readonly boundDefaultSchema?: string;
    readonly boundRule?: string;
    readonly boundRuleSchema?: string;
}

export function bindStatements(row: Bound, target: string): string[] {
    return [
        ...(row.boundDefault
            ? [
                  `EXEC sys.sp_bindefault @defname=${literal(qualified(row.boundDefaultSchema, row.boundDefault))}, @objname=${target}`,
              ]
            : []),
        ...(row.boundRule
            ? [
                  `EXEC sys.sp_bindrule @rulename=${literal(qualified(row.boundRuleSchema, row.boundRule))}, @objname=${target}`,
              ]
            : []),
    ];
}

/** A column with an alias type starts with the default and the rule of the type. */
export function columnBindings(row: ColumnRow, table: string): string[] {
    const target = literal(`${table}.${quote(row.name)}`);
    const { typeDefaultId = 0, typeRuleId = 0 } = row;
    const sameDefault = typeDefaultId !== 0 && row.defaultId === typeDefaultId;
    const sameRule = typeRuleId !== 0 && row.ruleId === typeRuleId;
    return [
        ...(typeDefaultId && !sameDefault ? [`EXEC sys.sp_unbindefault @objname=${target}`] : []),
        ...(typeRuleId && !sameRule ? [`EXEC sys.sp_unbindrule @objname=${target}`] : []),
        ...bindStatements(
            {
                ...row,
                boundDefault: sameDefault ? undefined : row.boundDefault,
                boundRule: sameRule ? undefined : row.boundRule,
            },
            target,
        ),
    ];
}
