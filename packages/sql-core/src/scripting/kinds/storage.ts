/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** Partition functions and schemes, encryption keys, external data sources and file formats. */

import { AnyQuery, Ids, Row, defineQuery, flag, number, text } from "../catalog";
import { Context, ObjectKind, PropertyPath, Target, dropBy, listNames } from "../context";
import { literal, plainLiteral, quote, typeArguments } from "../format";
import { variant, variantLiteral } from "../variant";

/** A type that its catalog view finds by name, and that has one statement. */
function namedKind(definition: {
    readonly space: keyof Ids;
    readonly view: string;
    readonly id: string;
    readonly keyword: string;
    readonly reads: readonly AnyQuery[];
    readonly create: (ctx: Context, target: Target, id: number | undefined) => string | undefined;
    /** `sys.extended_properties.class` and the name of the level. */
    readonly property?: readonly [number, string];
}): ObjectKind {
    const { space, view, id, keyword, property } = definition;
    const exists = ({ ref }: Target): string =>
        `SELECT * FROM sys.${view} WHERE name = ${literal(ref.name)}`;
    const properties: PropertyPath | undefined = property && {
        class: property[0],
        id: space,
        levels: ({ ref }) => [[property[1], ref.name]],
    };
    return {
        inSchema: false,
        ids: ({ name }) => ({
            [space]: `(SELECT f.${id} FROM sys.${view} AS f WHERE f.name = ${name})`,
        }),
        list: listNames(view),
        key: space,
        reads: () => definition.reads,
        create: (ctx, target) => {
            const sql = definition.create(ctx, target, target.ids[space]);
            return sql === undefined
                ? undefined
                : [{ stage: "object", exists: exists(target), sql: [sql] }];
        },
        drop: dropBy(keyword, exists, false),
        properties,
    };
}

const partitionFunctions = defineQuery({
    from: "partition_functions pf",
    joins: [
        ["partition_parameters pp", "pp.function_id = pf.function_id", "inner"],
        ["types ty", "ty.user_type_id = pp.user_type_id", "inner"],
    ],
    columns: {
        id: number("pf.function_id"),
        isRight: flag("pf.boundary_value_on_right"),
        typeName: text("ty.name"),
        maxLength: number("pp.max_length"),
        precision: number("pp.precision"),
        scale: number("pp.scale"),
    },
    where: ["{partitionFunction:pf.function_id}"],
});
const partitionValues = defineQuery({
    from: "partition_range_values pv",
    columns: { id: number("pv.function_id"), value: variant("pv.value") },
    where: ["{partitionFunction:pv.function_id}"],
    order: ["pv.function_id", "pv.boundary_id"],
});
export const partitionFunction = namedKind({
    space: "partitionFunction",
    view: "partition_functions",
    id: "function_id",
    keyword: "PARTITION FUNCTION",
    reads: [partitionFunctions, partitionValues],
    create: (ctx, { name }, id) => {
        const [row] = ctx.rows.by(partitionFunctions, "id", id);
        const values = ctx.rows.by(partitionValues, "id", id).map((v) => variantLiteral(v.value));
        return (
            row &&
            `CREATE PARTITION FUNCTION ${name}(${row.typeName}${typeArguments(row)}) AS RANGE ${row.isRight ? "RIGHT" : "LEFT"} FOR VALUES (${values.join(", ")})`
        );
    },
    property: [21, "PARTITION FUNCTION"],
});

const partitionSchemes = defineQuery({
    from: "partition_schemes ps",
    joins: [
        ["partition_functions pf", "pf.function_id = ps.function_id", "inner"],
        ["destination_data_spaces dd", "dd.partition_scheme_id = ps.data_space_id", "inner"],
        ["data_spaces d", "d.data_space_id = dd.data_space_id", "inner"],
    ],
    columns: { id: number("ps.data_space_id"), function: text("pf.name"), space: text("d.name") },
    where: ["{partitionScheme:ps.data_space_id}"],
    order: ["ps.data_space_id", "dd.destination_id"],
});
export const partitionScheme = namedKind({
    space: "partitionScheme",
    view: "partition_schemes",
    id: "data_space_id",
    keyword: "PARTITION SCHEME",
    reads: [partitionSchemes],
    create: (ctx, { name }, id) => {
        const rows = ctx.rows.by(partitionSchemes, "id", id);
        return (
            rows[0] &&
            `CREATE PARTITION SCHEME ${name} AS PARTITION ${quote(rows[0].function)} TO (${rows.map((row) => quote(row.space)).join(", ")})`
        );
    },
    property: [20, "PARTITION SCHEME"],
});

const masterKeys = defineQuery({
    from: "column_master_keys mk",
    columns: {
        id: number("mk.column_master_key_id"),
        provider: text("mk.key_store_provider_name"),
        path: text("mk.key_path"),
        hasEnclave: flag("mk.allow_enclave_computations"),
        signature: text("CONVERT(nvarchar(max), mk.signature, 1)"),
    },
    where: ["{masterKey:mk.column_master_key_id}"],
});
export const columnMasterKey = namedKind({
    space: "masterKey",
    view: "column_master_keys",
    id: "column_master_key_id",
    keyword: "COLUMN MASTER KEY",
    reads: [masterKeys],
    create: (ctx, { name }, id) => {
        const [row] = ctx.rows.by(masterKeys, "id", id);
        const enclave = row?.hasEnclave
            ? `,\n\tENCLAVE_COMPUTATIONS (SIGNATURE = ${row.signature})`
            : "";
        return (
            row &&
            `CREATE COLUMN MASTER KEY ${name}\nWITH\n(\n\tKEY_STORE_PROVIDER_NAME = ${literal(row.provider)},\n\tKEY_PATH = ${literal(row.path)}${enclave}\n)`
        );
    },
});

const encryptionKeys = defineQuery({
    from: "column_encryption_key_values ev",
    joins: [["column_master_keys mk", "mk.column_master_key_id = ev.column_master_key_id"]],
    columns: {
        id: number("ev.column_encryption_key_id"),
        masterKey: text("mk.name"),
        algorithm: text("ev.encryption_algorithm_name"),
        value: text("CONVERT(nvarchar(max), ev.encrypted_value, 1)"),
    },
    where: ["{encryptionKey:ev.column_encryption_key_id}"],
    order: ["mk.name"],
});
export const columnEncryptionKey = namedKind({
    space: "encryptionKey",
    view: "column_encryption_keys",
    id: "column_encryption_key_id",
    keyword: "COLUMN ENCRYPTION KEY",
    reads: [encryptionKeys],
    create: (ctx, { name }, id) => {
        const rows = ctx.rows.by(encryptionKeys, "id", id);
        if (rows.length === 0 || rows.some((row) => !row.masterKey || !row.value)) {
            return undefined;
        }
        const values = rows.map(
            (row) =>
                `(\n\tCOLUMN_MASTER_KEY = ${quote(row.masterKey)},\n\tALGORITHM = ${plainLiteral(row.algorithm)},\n\tENCRYPTED_VALUE = ${row.value}\n)`,
        );
        return `CREATE COLUMN ENCRYPTION KEY ${name}\nWITH VALUES\n${values.join(",\n")}`;
    },
});

type Setting = readonly [string, string | undefined];
const list = (settings: readonly Setting[]): string[] =>
    settings.flatMap(([name, value]) => (value ? [`${name} = ${value}`] : []));
const optional = (value: string | undefined): string | undefined =>
    value ? literal(value) : undefined;

const dataSources = defineQuery({
    from: "external_data_sources ed",
    joins: [["database_scoped_credentials cr", "cr.credential_id = ed.credential_id"]],
    columns: {
        id: number("ed.data_source_id"),
        location: text("ed.location"),
        type: text("ed.type_desc"),
        database: text("ed.database_name"),
        shardMap: text("ed.shard_map_name"),
        connectionOptions: text("ed.connection_options"),
        pushdown: text("ed.pushdown"),
        resourceManager: text("ed.resource_manager_location"),
        credentialId: number("ed.credential_id"),
        credential: text("cr.name"),
    },
    where: ["{dataSource:ed.data_source_id}"],
});
/** The kind without a TYPE, from SQL Server 2019 and in Synapse and Fabric. */
const genericSource = "EXTERNAL_GENERICS";
export const externalDataSource = namedKind({
    space: "dataSource",
    view: "external_data_sources",
    id: "data_source_id",
    keyword: "EXTERNAL DATA SOURCE",
    reads: [dataSources],
    create: (ctx, { name }, id) => {
        const [row] = ctx.rows.by(dataSources, "id", id);
        if (!row) {
            return undefined;
        }
        if (row.credentialId && !row.credential) {
            ctx.note({ code: "noPermission", object: `CREDENTIAL ON ${name}` });
        }
        const settings = list([
            ["TYPE", row.type === genericSource ? undefined : row.type],
            ["LOCATION", literal(row.location)],
            ["CREDENTIAL", row.credential && quote(row.credential)],
            ["DATABASE_NAME", optional(row.database)],
            ["SHARD_MAP_NAME", optional(row.shardMap)],
            ["CONNECTION_OPTIONS", optional(row.connectionOptions)],
            ["PUSHDOWN", row.pushdown === "OFF" ? "OFF" : undefined],
            ["RESOURCE_MANAGER_LOCATION", optional(row.resourceManager)],
        ]);
        return `CREATE EXTERNAL DATA SOURCE ${name} WITH (${settings.join(", ")})`;
    },
});

const fileFormats = defineQuery({
    from: "external_file_formats ef",
    columns: {
        id: number("ef.file_format_id"),
        type: text("ef.format_type"),
        fieldTerminator: text("ef.field_terminator"),
        stringDelimiter: text("ef.string_delimiter"),
        dateFormat: text("ef.date_format"),
        typeDefault: flag("ef.use_type_default"),
        serde: text("ef.serde_method"),
        encoding: text("ef.encoding"),
        compression: text("ef.data_compression"),
        firstRow: number("ef.first_row"),
        parser: text("ef.parser_version"),
    },
    where: ["{fileFormat:ef.file_format_id}"],
});
const formatOptions = (row: Row<typeof fileFormats>): string[] => [
    ...list([
        ["FIELD_TERMINATOR", optional(row.fieldTerminator)],
        ["STRING_DELIMITER", optional(row.stringDelimiter)],
        ["DATE_FORMAT", optional(row.dateFormat)],
        ["ENCODING", optional(row.encoding)],
        ["PARSER_VERSION", optional(row.parser)],
    ]),
    ...((row.firstRow ?? 0) > 1 ? [`FIRST_ROW = ${row.firstRow}`] : []),
    ...(row.typeDefault ? ["USE_TYPE_DEFAULT = True"] : []),
];
export const externalFileFormat = namedKind({
    space: "fileFormat",
    view: "external_file_formats",
    id: "file_format_id",
    keyword: "EXTERNAL FILE FORMAT",
    reads: [fileFormats],
    create: (ctx, { name }, id) => {
        const [row] = ctx.rows.by(fileFormats, "id", id);
        if (!row) {
            return undefined;
        }
        const options = row.type?.toUpperCase() === "DELIMITEDTEXT" ? formatOptions(row) : [];
        const settings = [
            ...list([
                ["FORMAT_TYPE", row.type],
                ["SERDE_METHOD", optional(row.serde)],
            ]),
            ...(options.length ? [`FORMAT_OPTIONS (${options.join(", ")})`] : []),
            ...list([["DATA_COMPRESSION", optional(row.compression)]]),
        ];
        return `CREATE EXTERNAL FILE FORMAT ${name} WITH (${settings.join(", ")})`;
    },
});
