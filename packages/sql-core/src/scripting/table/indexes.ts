/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { AnyQuery, Row, defineQuery, flag, number, text } from "../catalog";
import { Context, Step } from "../context";
import { hasKeyProperty } from "../extras";
import { literal, onOff, quote } from "../format";

export const indexes = defineQuery({
    from: "indexes i",
    joins: [
        ["tables tb", "tb.object_id = i.object_id"],
        ["table_types tt", "tt.type_table_object_id = i.object_id"],
        ["views vw", "vw.object_id = i.object_id"],
        ["data_spaces d", "d.data_space_id = i.data_space_id"],
        ["stats st", "st.object_id = i.object_id AND st.stats_id = i.index_id"],
        [
            "key_constraints k",
            "k.parent_object_id = i.object_id AND k.unique_index_id = i.index_id",
        ],
        ["hash_indexes hi", "hi.object_id = i.object_id AND hi.index_id = i.index_id"],
        ["xml_indexes xi", "xi.object_id = i.object_id AND xi.index_id = i.index_id"],
        ["indexes xp", "xp.object_id = xi.object_id AND xp.index_id = xi.using_xml_index_id"],
        ["spatial_indexes sp", "sp.object_id = i.object_id AND sp.index_id = i.index_id"],
        [
            "spatial_index_tessellations sg",
            "sg.object_id = i.object_id AND sg.index_id = i.index_id",
        ],
        ["fulltext_indexes fi", "fi.object_id = i.object_id AND fi.unique_index_id = i.index_id"],
    ],
    columns: {
        objectId: number("i.object_id"),
        indexId: number("i.index_id"),
        name: text("i.name"),
        type: number("i.type"),
        typeName: text("i.type_desc"),
        isUnique: flag("i.is_unique"),
        ignoreDupKey: flag("i.ignore_dup_key"),
        ignoreDupKeyQuietly: flag("i.suppress_dup_key_messages"),
        isPrimaryKey: flag("i.is_primary_key"),
        isUniqueConstraint: flag("i.is_unique_constraint"),
        fillFactor: number("i.fill_factor"),
        isPadded: flag("i.is_padded"),
        isDisabled: flag("i.is_disabled"),
        rowLocks: flag("i.allow_row_locks"),
        pageLocks: flag("i.allow_page_locks"),
        hasFilter: flag("i.has_filter"),
        filter: text("i.filter_definition"),
        compressionDelay: number("i.compression_delay"),
        sequentialKey: flag("i.optimize_for_sequential_key"),
        space: text("d.name"),
        spaceType: text("RTRIM(d.type)"),
        noRecompute: flag("st.no_recompute"),
        isIncremental: flag("st.is_incremental"),
        isSystemNamed: flag("k.is_system_named"),
        isEnforced: flag("k.is_enforced"),
        bucketCount: text("hi.bucket_count"),
        xmlType: number("xi.xml_index_type"),
        secondaryType: text("xi.secondary_type_desc"),
        primaryXmlIndex: text("xp.name"),
        tessellation: text("sp.tessellation_scheme"),
        xMin: number("sg.bounding_box_xmin"),
        yMin: number("sg.bounding_box_ymin"),
        xMax: number("sg.bounding_box_xmax"),
        yMax: number("sg.bounding_box_ymax"),
        level1: text("sg.level_1_grid_desc"),
        level2: text("sg.level_2_grid_desc"),
        level3: text("sg.level_3_grid_desc"),
        level4: text("sg.level_4_grid_desc"),
        cellsPerObject: number("sg.cells_per_object"),
        isFullTextKey: flag("CASE WHEN fi.object_id IS NOT NULL THEN 1 ELSE 0 END"),
        isMemoryOptimized: flag("COALESCE(tb.is_memory_optimized, tt.is_memory_optimized)"),
        isEdge: flag("tb.is_edge"),
        isOnView: flag("CASE WHEN vw.object_id IS NOT NULL THEN 1 ELSE 0 END"),
    },
    where: ["{object:i.object_id}"],
    skip: ["i.is_hypothetical = 0"],
    order: ["i.object_id", "i.index_id"],
});
export type IndexRow = Row<typeof indexes>;

export const indexColumns = defineQuery({
    from: "index_columns x",
    joins: [["columns c", "c.object_id = x.object_id AND c.column_id = x.column_id", "inner"]],
    columns: {
        objectId: number("x.object_id"),
        indexId: number("x.index_id"),
        keyOrdinal: number("x.key_ordinal"),
        partitionOrdinal: number("x.partition_ordinal"),
        isDescending: flag("x.is_descending_key"),
        isIncluded: flag("x.is_included_column"),
        orderOrdinal: number("x.column_store_order_ordinal"),
        clusterOrdinal: number("x.data_clustering_ordinal"),
        name: text("c.name"),
        graphType: number("c.graph_type"),
        isNullable: flag("c.is_nullable"),
    },
    where: ["{object:x.object_id}"],
    order: ["x.object_id", "x.index_id", "x.index_column_id"],
});
export type IndexColumnRow = Row<typeof indexColumns>;

const jsonPaths = defineQuery({
    from: "json_index_paths j",
    columns: {
        objectId: number("j.object_id"),
        indexId: number("j.index_id"),
        path: text("j.path"),
    },
    where: ["{object:j.object_id}"],
});

const jsonIndexes = defineQuery({
    from: "json_indexes j",
    columns: {
        objectId: number("j.object_id"),
        indexId: number("j.index_id"),
        isForArrays: flag("j.optimize_for_array_search"),
        // Its rows are in an internal table.
        compression: text(
            "(SELECT TOP (1) p.data_compression_desc FROM sys.internal_tables AS it JOIN sys.partitions AS p ON p.object_id = it.object_id WHERE it.parent_object_id = j.object_id AND it.parent_minor_id = j.index_id AND p.data_compression IN (1, 2))",
        ),
    },
    where: ["{object:j.object_id}"],
});

const dataCompression = defineQuery({
    from: "partitions p",
    columns: {
        objectId: number("p.object_id"),
        indexId: number("p.index_id"),
        partition: number("p.partition_number"),
        kind: text("p.data_compression_desc"),
    },
    // Row, page and columnstore archive. The others are what an index has without the option.
    where: ["{object:p.object_id}", "p.data_compression IN (1, 2, 4)"],
    order: ["p.object_id", "p.index_id", "p.partition_number"],
});
const xmlCompression = defineQuery({
    from: "partitions p",
    columns: {
        objectId: number("p.object_id"),
        indexId: number("p.index_id"),
        partition: number("p.partition_number"),
    },
    where: ["{object:p.object_id}", "p.xml_compression = 1"],
    order: ["p.object_id", "p.index_id", "p.partition_number"],
});
/** The rows of XML and spatial indexes are in an internal table, in an index with the same name. */
const internalCompression = defineQuery({
    from: "internal_tables it",
    joins: [
        ["indexes n", "n.object_id = it.object_id", "inner"],
        ["partitions p", "p.object_id = n.object_id AND p.index_id = n.index_id", "inner"],
        ["indexes i", "i.object_id = it.parent_object_id AND i.name = n.name", "inner"],
    ],
    columns: {
        objectId: number("it.parent_object_id"),
        indexId: number("i.index_id"),
        partition: number("p.partition_number"),
        // An XML index does not take the option, only a spatial one does.
        kind: text(
            "CASE WHEN i.type = 4 AND p.data_compression IN (1, 2) THEN p.data_compression_desc END",
        ),
        isXml: flag("p.xml_compression"),
    },
    where: ["{object:it.parent_object_id}", "i.type IN (3, 4)"],
    order: ["it.parent_object_id", "i.index_id", "p.partition_number"],
});
const partitionCount = defineQuery({
    from: "indexes i",
    joins: [
        ["partition_schemes ps", "ps.data_space_id = i.data_space_id", "inner"],
        ["partition_functions pf", "pf.function_id = ps.function_id", "inner"],
    ],
    columns: {
        objectId: number("i.object_id"),
        indexId: number("i.index_id"),
        partitions: number("pf.fanout"),
    },
    where: ["{object:i.object_id}"],
});

/** The queries of the index writers. */
export const indexReads: readonly AnyQuery[] = [
    indexes,
    indexColumns,
    jsonPaths,
    jsonIndexes,
    dataCompression,
    xmlCompression,
    internalCompression,
    partitionCount,
];

const clustered = 1;
const nonclustered = 2;
const xml = 3;
const spatial = 4;
const clusteredColumnstore = 5;
const nonclusteredColumnstore = 6;
const hash = 7;
const json = 9;

export const isKey = (index: IndexRow): boolean =>
    !!index.isPrimaryKey || !!index.isUniqueConstraint;
export const isHeap = (index: IndexRow): boolean => index.type === 0;
export const isClustered = (index: IndexRow): boolean =>
    index.type === clustered || index.type === clusteredColumnstore;
export const isPartitioned = (index: IndexRow): boolean => index.spaceType === "PS";

export const columnsOf = (ctx: Context, index: IndexRow): IndexColumnRow[] =>
    ctx.rows
        .by(indexColumns, "objectId", index.objectId)
        .filter((c) => c.indexId === index.indexId);

type Ordinal = "keyOrdinal" | "orderOrdinal";
const ordered = (all: readonly IndexColumnRow[], by: Ordinal): IndexColumnRow[] =>
    all.filter((c) => (c[by] ?? 0) > 0).sort((a, b) => (a[by] ?? 0) - (b[by] ?? 0));
export const keysOf = (all: readonly IndexColumnRow[]): IndexColumnRow[] =>
    ordered(all, "keyOrdinal");
export const orderColumns = (all: readonly IndexColumnRow[]): IndexColumnRow[] =>
    ordered(all, "orderOrdinal");

const graphId = 1;
const autoGraphIndex = /^GRAPH_UNIQUE_INDEX_[0-9A-F]{32}$/;

/** The server makes one unique index for each graph table. Creating it again makes a second one. */
const isAutoGraphIndex = (ctx: Context, index: IndexRow): boolean =>
    autoGraphIndex.test(index.name ?? "") &&
    columnsOf(ctx, index).every((column) => column.graphType === graphId);

/**
 * The indexes of an object, without the heap and the ones that the server makes. Clustered first, then
 * keys, then the rest by name; indexes that need another index last.
 */
export function indexesOf(ctx: Context, id: number | undefined): IndexRow[] {
    const rank = (index: IndexRow): number => {
        const type = index.type ?? 0;
        if (isClustered(index)) {
            return 0;
        }
        if (index.isPrimaryKey) {
            return 1;
        }
        if (index.isUniqueConstraint) {
            return 2;
        }
        if (type === xml) {
            return index.primaryXmlIndex ? 5 : 4;
        }
        return type === spatial || type > hash ? 6 : 3;
    };
    return ctx.rows
        .by(indexes, "objectId", id)
        .filter((index) => !isHeap(index) && !isAutoGraphIndex(ctx, index))
        .sort((a, b) => rank(a) - rank(b) || (a.name ?? "").localeCompare(b.name ?? "", "en"));
}

/**
 * The indexes that the server drops together with this one: all others of a view with its clustered
 * index, and the secondary XML indexes with their primary one.
 */
export const droppedWith = (ctx: Context, index: IndexRow): IndexRow[] =>
    indexesOf(ctx, index.objectId).filter(
        (other) =>
            other.indexId !== index.indexId &&
            ((index.isOnView && isClustered(index)) ||
                (index.type === xml && other.primaryXmlIndex === index.name)),
    );

/** The heap or clustered index: where the rows of a table are. */
export const baseIndex = (ctx: Context, id: number | undefined): IndexRow | undefined =>
    ctx.rows.by(indexes, "objectId", id).find((index) => isHeap(index) || isClustered(index));

export function dataSpace(ctx: Context, index: IndexRow, all: readonly IndexColumnRow[]): string {
    if (!index.space || ctx.dialect.distribution) {
        return "";
    }
    if (isPartitioned(index)) {
        const column = all.find((c) => c.partitionOrdinal === 1);
        return column ? ` ON ${quote(index.space)}(${quote(column.name)})` : "";
    }
    // An index without ON goes to the partitions of its table, also when this one did not.
    const base = baseIndex(ctx, index.objectId);
    return ctx.dialect.filegroups || (base && isPartitioned(base))
        ? ` ON ${quote(index.space)}`
        : "";
}

/** `DATA_COMPRESSION = PAGE`, by partition when they differ. */
export function compressionOptions(ctx: Context, index: IndexRow): string[] {
    if (!ctx.has("compression")) {
        return [];
    }
    const own = <R extends { readonly indexId?: number }>(rows: readonly R[]): R[] =>
        rows.filter((row) => row.indexId === index.indexId);
    const total = own(ctx.rows.by(partitionCount, "objectId", index.objectId))[0]?.partitions ?? 1;
    const option = (setting: string, partitions: readonly number[]): string =>
        partitions.length === total ? setting : `${setting} ON PARTITIONS (${ranges(partitions)})`;
    const internal = own(ctx.rows.by(internalCompression, "objectId", index.objectId));
    const byKind = new Map<string, number[]>();
    for (const { kind = "PAGE", partition = 1 } of [
        ...own(ctx.rows.by(dataCompression, "objectId", index.objectId)),
        ...internal.filter((row) => row.kind),
    ]) {
        const partitions = byKind.get(kind);
        if (partitions) {
            partitions.push(partition);
        } else {
            byKind.set(kind, [partition]);
        }
    }
    const xmlPartitions = [
        ...own(ctx.rows.by(xmlCompression, "objectId", index.objectId)),
        ...internal.filter((row) => row.isXml),
    ].map((row) => row.partition ?? 1);
    return [
        ...[...byKind].map(([kind, partitions]) =>
            option(`DATA_COMPRESSION = ${kind}`, partitions),
        ),
        ...(xmlPartitions.length ? [option("XML_COMPRESSION = ON", xmlPartitions)] : []),
    ];
}

function ranges(numbers: readonly number[]): string {
    const result: string[] = [];
    for (let i = 0; i < numbers.length; i++) {
        const start = numbers[i];
        while (numbers[i + 1] === numbers[i] + 1) {
            i++;
        }
        result.push(start === numbers[i] ? `${start}` : `${start} TO ${numbers[i]}`);
    }
    return result.join(", ");
}

/** The name of a key. Undefined for a name that the server made up, which nothing else uses. */
const nameOfKey = (ctx: Context, index: IndexRow): string | undefined =>
    ctx.namesConstraint(index.isSystemNamed) ||
    index.isFullTextKey ||
    index.isDisabled ||
    hasKeyProperty(ctx, index.objectId, index.indexId)
        ? index.name
        : undefined;

/** A column of an index as T-SQL names it. */
interface NamedColumn {
    readonly name: string;
    readonly isDescending: boolean;
}

/**
 * The names of internal graph columns are different in every database. `$from_id` and `$to_id` have two
 * internal columns each: the table of the node, and its ID.
 */
function named(index: IndexRow, all: readonly IndexColumnRow[]): NamedColumn[] | undefined {
    const result: NamedColumn[] = [];
    for (let i = 0; i < all.length; i++) {
        const { name, graphType = 0, isDescending = false } = all[i];
        const next = all[i + 1]?.graphType;
        let written: string;
        if (graphType === 0) {
            written = quote(name);
        } else if (graphType === graphId || graphType === 2) {
            written = index.isEdge ? "$edge_id" : "$node_id";
        } else if ((graphType === 4 && next === 3) || (graphType === 7 && next === 6)) {
            written = graphType === 4 ? "$from_id" : "$to_id";
            i++;
        } else if (graphType === 5 || graphType === 8) {
            written = graphType === 5 ? "$from_id" : "$to_id";
        } else {
            return undefined;
        }
        result.push({ name: written, isDescending });
    }
    return result;
}

const keyList = (list: readonly NamedColumn[], sorted: boolean): string =>
    `(\n${list
        .map((c) => `\t${c.name}${sorted ? (c.isDescending ? " DESC" : " ASC") : ""}`)
        .join(",\n")}\n)`;
const ignoreDupKey = (index: IndexRow): string =>
    `IGNORE_DUP_KEY = ${onOff(index.ignoreDupKey)}${index.ignoreDupKey && index.ignoreDupKeyQuietly ? " (SUPPRESS_MESSAGES = ON)" : ""}`;

const nameList = (list: readonly NamedColumn[], separator: string): string =>
    list.map((c) => c.name).join(separator);

function rowstoreOptions(
    ctx: Context,
    index: IndexRow,
    { unique = false, key = false, inTable = false },
): string[] {
    const full = ctx.dialect.indexOptions === "full";
    const special = index.type === xml || index.type === spatial;
    const { fillFactor = 0 } = index;
    return [
        ...(full || index.isPadded ? [`PAD_INDEX = ${onOff(index.isPadded)}`] : []),
        `STATISTICS_NORECOMPUTE = ${onOff(index.noRecompute)}`,
        // CREATE TABLE takes no options that are about the build of an index.
        ...(full && !inTable ? ["SORT_IN_TEMPDB = OFF"] : []),
        ...(index.isIncremental ? ["STATISTICS_INCREMENTAL = ON"] : []),
        ...(unique && !special ? [ignoreDupKey(index)] : []),
        ...(key ? [] : ["DROP_EXISTING = OFF"]),
        ...(inTable ? [] : ["ONLINE = OFF"]),
        ...(full || !index.rowLocks ? [`ALLOW_ROW_LOCKS = ${onOff(index.rowLocks)}`] : []),
        ...(full || !index.pageLocks ? [`ALLOW_PAGE_LOCKS = ${onOff(index.pageLocks)}`] : []),
        ...(fillFactor > 0 ? [`FILLFACTOR = ${fillFactor}`] : []),
        ...(!special && index.sequentialKey !== undefined
            ? [`OPTIMIZE_FOR_SEQUENTIAL_KEY = ${onOff(index.sequentialKey)}`]
            : []),
        ...compressionOptions(ctx, index),
    ];
}

/** Where the text of an index goes. */
export type IndexPlace = "createTable" | "tableType" | "alterTable";

/** A key or index as part of CREATE TABLE or CREATE TYPE, or the end of ALTER TABLE … ADD. */
export function inlineIndex(ctx: Context, index: IndexRow, place: IndexPlace): string | undefined {
    const all = columnsOf(ctx, index);
    const keys = named(index, keysOf(all));
    const included = named(
        index,
        all.filter((c) => c.isIncluded),
    );
    if (!keys || !included) {
        return undefined;
    }
    const isHash = index.type === hash;
    const kind = `${isClustered(index) ? "CLUSTERED" : "NONCLUSTERED"}${isHash ? " HASH" : ""}`;
    const name = quote(index.name);
    if (index.type === clusteredColumnstore) {
        return `INDEX ${name} CLUSTERED COLUMNSTORE WITH (COMPRESSION_DELAY = ${index.compressionDelay ?? 0})`;
    }
    const keyName = place === "tableType" ? undefined : nameOfKey(ctx, index);
    const head = isKey(index)
        ? `${keyName ? `CONSTRAINT ${quote(keyName)} ` : ""}${index.isPrimaryKey ? "PRIMARY KEY" : "UNIQUE"} ${kind}`
        : `INDEX ${name}${index.isUnique ? " UNIQUE" : ""} ${kind}`;
    const list = `${head} \n${keyList(keys, !isHash)}`;
    if (isHash) {
        return `${list}WITH ( BUCKET_COUNT = ${index.bucketCount})`;
    }
    if (index.isMemoryOptimized) {
        return list;
    }
    if (place === "tableType") {
        const include = included.length ? `\nINCLUDE(${nameList(included, ",")})` : "";
        const where = index.filter ? `\nWHERE ${index.filter}\n` : "";
        const options = isKey(index) || index.ignoreDupKey ? `WITH (${ignoreDupKey(index)})` : "";
        return `${list}${include}${where}${options}`;
    }
    if (ctx.dialect.indexOptions === "none") {
        return `${list} NOT ENFORCED`;
    }
    const options = rowstoreOptions(ctx, index, {
        unique: true,
        key: true,
        inTable: place === "createTable",
    });
    return `${list}WITH (${options.join(", ")})${dataSpace(ctx, index, all)}`;
}

/** The steps that make one index or key of a table or view. */
export function indexSteps(
    ctx: Context,
    index: IndexRow,
    owner: string,
    stage: Step["stage"] = "index",
): Step[] {
    const name = quote(index.name);
    if (index.hasFilter && index.filter === undefined) {
        ctx.note({ code: "noPermission", object: `${name} ON ${owner}` });
        return [];
    }
    const sql = createIndex(ctx, index, owner);
    if (!sql) {
        return [];
    }
    const exists = indexExists(owner, index.name);
    if (!index.isDisabled) {
        return [{ stage, exists, sql: [sql] }];
    }
    const disable = `ALTER INDEX ${name} ON ${owner} DISABLE`;
    if (!ctx.options.ifNotExists) {
        return [
            { stage, sql: [sql] },
            { stage: isClustered(index) ? "disableTable" : "disable", sql: [disable] },
        ];
    }
    if (isClustered(index)) {
        // It would stop the statements that come later, and a later check cannot tell a new index.
        ctx.note({ code: "unsupported", object: `${name} ON ${owner}`, feature: "disabledIndex" });
        return [{ stage, exists, sql: [sql] }];
    }
    return [{ stage, exists, sql: [sql, disable] }];
}

export const indexExists = (owner: string, name: string | undefined): string =>
    `SELECT * FROM sys.indexes WHERE object_id = OBJECT_ID(${literal(owner)}) AND name = ${literal(name)}`;

function createIndex(ctx: Context, index: IndexRow, owner: string): string | undefined {
    const name = quote(index.name);
    const unsupported = (feature: "indexType" | "graphIndex", detail?: string): undefined => {
        ctx.note({ code: "unsupported", object: `${name} ON ${owner}`, feature, detail });
        return undefined;
    };
    if (isKey(index) || index.isMemoryOptimized) {
        const text = inlineIndex(ctx, index, "alterTable");
        return text === undefined
            ? unsupported("graphIndex")
            : `ALTER TABLE ${owner} ADD ${text.startsWith("CONSTRAINT") ? " " : ""}${text}`;
    }
    const all = columnsOf(ctx, index);
    const space = dataSpace(ctx, index, all);
    const names = named(index, all);
    const keys = named(index, keysOf(all));
    const included = named(
        index,
        all.filter((c) => c.isIncluded),
    );
    if (!names || !keys || !included) {
        return unsupported("graphIndex");
    }
    const withOptions = (options: readonly string[]): string =>
        ctx.dialect.indexOptions === "none" ? "" : `WITH (${options.join(", ")})`;
    const where = index.filter ? `\nWHERE ${index.filter}\n` : "";
    switch (index.type) {
        case clustered:
        case nonclustered:
            return (
                `CREATE ${index.isUnique ? "UNIQUE " : ""}${index.type === clustered ? "CLUSTERED" : "NONCLUSTERED"} INDEX ${name} ON ${owner}\n` +
                keyList(keys, true) +
                (included.length ? `\nINCLUDE(${nameList(included, ",")}) ` : "") +
                where +
                withOptions(rowstoreOptions(ctx, index, { unique: index.isUnique })) +
                space
            );
        case clusteredColumnstore:
        case nonclusteredColumnstore: {
            const isBase = index.type === clusteredColumnstore;
            const order = named(index, orderColumns(all)) ?? [];
            const stored = all.filter((c) => !c.partitionOrdinal || c.isIncluded);
            return (
                `CREATE ${isBase ? "CLUSTERED" : "NONCLUSTERED"} COLUMNSTORE INDEX ${name} ON ${owner}` +
                (isBase ? "" : `\n${keyList(named(index, stored) ?? [], false)}`) +
                (order.length ? ` ORDER (${nameList(order, ", ")})` : "") +
                (where || (isBase ? " " : "")) +
                withOptions([
                    "DROP_EXISTING = OFF",
                    ...(index.compressionDelay === undefined
                        ? []
                        : [`COMPRESSION_DELAY = ${index.compressionDelay}`]),
                    ...compressionOptions(ctx, index),
                ]) +
                space
            );
        }
        case xml: {
            if ((index.xmlType ?? 0) > 1) {
                return unsupported("indexType", "selective XML index");
            }
            const using = index.primaryXmlIndex
                ? `\nUSING XML INDEX ${quote(index.primaryXmlIndex)} FOR ${index.secondaryType} `
                : "";
            return (
                `CREATE ${index.primaryXmlIndex ? "" : "PRIMARY "}XML INDEX ${name} ON ${owner}\n${keyList(names, false)}${using}` +
                `WITH (${rowstoreOptions(ctx, index, {}).join(", ")})`
            );
        }
        case spatial:
            return `CREATE SPATIAL INDEX ${name} ON ${owner}\n${keyList(names, false)}${spatialOptions(ctx, index)}${space}`;
        case json:
            return `CREATE JSON INDEX ${name} ON ${owner}\n${keyList(names, false)}\n${jsonOptions(ctx, index)}`;
        default:
            return unsupported("indexType", `${index.typeName?.toLowerCase() ?? index.type} index`);
    }
}

function spatialOptions(ctx: Context, index: IndexRow): string {
    const scheme = index.tessellation ?? "";
    const settings: string[] = [];
    if (scheme.startsWith("GEOMETRY")) {
        const box = [index.xMin, index.yMin, index.xMax, index.yMax];
        settings.push(`BOUNDING_BOX =(${box.join(", ")})`);
    }
    if (!scheme.endsWith("AUTO_GRID")) {
        const levels = [index.level1, index.level2, index.level3, index.level4];
        settings.push(`GRIDS =(${levels.map((grid, i) => `LEVEL_${i + 1} = ${grid}`).join(",")})`);
    }
    const options = [
        `CELLS_PER_OBJECT = ${index.cellsPerObject}`,
        ...rowstoreOptions(ctx, index, {}),
    ];
    return `USING  ${scheme} \nWITH (${settings.length ? `${settings.join(", ")}, ` : ""}\n${options.join(", ")})`;
}

function jsonOptions(ctx: Context, index: IndexRow): string {
    const paths = ctx.rows
        .by(jsonPaths, "objectId", index.objectId)
        .filter((row) => row.indexId === index.indexId)
        .map((row) => `'${(row.path ?? "").replaceAll("'", "''")}'`);
    const all = paths.length === 0 || (paths.length === 1 && paths[0] === "'$'");
    const { fillFactor = 0 } = index;
    const own = ctx.rows
        .by(jsonIndexes, "objectId", index.objectId)
        .find((row) => row.indexId === index.indexId);
    const options = [
        ...(own?.isForArrays ? ["OPTIMIZE_FOR_ARRAY_SEARCH = ON"] : []),
        ...(own?.compression && ctx.has("compression")
            ? [`DATA_COMPRESSION = ${own.compression}`]
            : []),
        ...(ctx.dialect.indexOptions === "full" ? [`PAD_INDEX = ${onOff(index.isPadded)}`] : []),
        `ALLOW_ROW_LOCKS = ${onOff(index.rowLocks)}`,
        `ALLOW_PAGE_LOCKS = ${onOff(index.pageLocks)}`,
        ...(fillFactor > 0 ? [`FILLFACTOR = ${fillFactor}`] : []),
    ];
    return `${all ? "" : `FOR\n(${paths.join(", ")})\n`}WITH (${options.join(", ")})`;
}
