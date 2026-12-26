/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { AnyQuery, Row, defineQuery, flag, number, text } from "../catalog";
import { Context, Step } from "../context";
import { literal, qualified, quote } from "../format";
import { ScriptOptions } from "../types";
import { variant, variantLiteral } from "../variant";
import {
    ColumnRow,
    columnBindings,
    columnText,
    columns,
    database,
    visibleColumns,
} from "./columns";
import { externalReads, externalTable } from "./external";
import { featureReads, featureSteps, tableFeatures } from "./features";
import {
    IndexColumnRow,
    IndexRow,
    baseIndex,
    columnsOf,
    compressionOptions,
    dataSpace,
    indexColumns,
    indexReads,
    indexSteps,
    indexesOf,
    inlineIndex,
    isClustered,
    isHeap,
    isKey,
    isPartitioned,
    keysOf,
    orderColumns,
} from "./indexes";

export const tables = defineQuery({
    from: "tables t",
    joins: [
        ["schemas s", "s.schema_id = t.schema_id"],
        ["tables h", "h.object_id = t.history_table_id"],
        ["schemas hs", "hs.schema_id = h.schema_id"],
        ["views lv", "lv.object_id = t.ledger_view_id"],
        ["schemas ls", "ls.schema_id = lv.schema_id"],
        ["data_spaces ld", "ld.data_space_id = t.lob_data_space_id"],
        ["data_spaces fd", "fd.data_space_id = t.filestream_data_space_id"],
        ["pdw_table_distribution_properties pd", "pd.object_id = t.object_id"],
    ],
    columns: {
        id: number("t.object_id"),
        ansiNulls: flag("t.uses_ansi_nulls"),
        lockEscalation: text("t.lock_escalation_desc"),
        isMemoryOptimized: flag("t.is_memory_optimized"),
        durability: text("t.durability_desc"),
        temporalType: number("t.temporal_type"),
        historyId: number("t.history_table_id"),
        history: text("h.name"),
        historySchema: text("hs.name"),
        retention: number("t.history_retention_period"),
        retentionUnit: text("t.history_retention_period_unit_desc"),
        ledgerType: number("t.ledger_type"),
        ledgerViewId: number("t.ledger_view_id"),
        ledgerView: text("lv.name"),
        ledgerViewSchema: text("ls.name"),
        dataRetention: number("t.data_retention_period"),
        isDropped: flag("t.is_dropped_ledger_table"),
        isNode: flag("t.is_node"),
        isEdge: flag("t.is_edge"),
        isExternal: flag("t.is_external"),
        isFileTable: flag("t.is_filetable"),
        largeValuesOutOfRow: flag("t.large_value_types_out_of_row"),
        lockOnBulkLoad: flag("t.lock_on_bulk_load"),
        textInRow: number("t.text_in_row_limit"),
        lobSpace: text("ld.name"),
        filestreamSpace: text("fd.name"),
        distribution: text("pd.distribution_policy_desc"),
        isCdc: flag("t.is_tracked_by_cdc"),
    },
    where: ["{object:t.object_id}"],
});
export type TableRow = Row<typeof tables>;

const periods = defineQuery({
    from: "periods p",
    columns: {
        id: number("p.object_id"),
        start: number("p.start_column_id"),
        end: number("p.end_column_id"),
    },
    where: ["{object:p.object_id}"],
});

/** The limits of the partitions, for the servers that have them in CREATE TABLE. */
const tablePartitions = defineQuery({
    from: "indexes i",
    joins: [
        ["partition_schemes ps", "ps.data_space_id = i.data_space_id", "inner"],
        ["partition_functions pf", "pf.function_id = ps.function_id", "inner"],
        ["partition_range_values pv", "pv.function_id = pf.function_id"],
        // Only these servers have this view.
        ["pdw_table_distribution_properties pd", "pd.object_id = i.object_id", "inner"],
    ],
    columns: {
        id: number("i.object_id"),
        isRight: flag("pf.boundary_value_on_right"),
        value: variant("pv.value"),
    },
    where: ["{object:i.object_id}", "i.index_id IN (0, 1)"],
    order: ["i.object_id", "pv.boundary_id"],
});

/** The names that the view of a ledger table gives to its own columns. */
const ledgerColumns = defineQuery({
    from: "columns c",
    joins: [["tables t", "t.ledger_view_id = c.object_id", "inner"]],
    columns: {
        tableId: number("t.object_id"),
        kind: text("c.ledger_view_column_type_desc"),
        name: text("c.name"),
    },
    where: ["{object:t.object_id}", "c.ledger_view_column_type IS NOT NULL"],
    order: ["c.ledger_view_column_type"],
});

export const tableReads = ({ parts }: ScriptOptions): AnyQuery[] => [
    database,
    tables,
    tablePartitions,
    ledgerColumns,
    columns,
    periods,
    ...externalReads,
    ...indexReads,
    ...featureReads(tableFeatures, parts),
];

const systemVersioned = 2;
const historyTable = 1;
export const isLedger = (table: TableRow): boolean => (table.ledgerType ?? 0) > 0;
/** A table with a history table that the script must write. */
export const isTemporal = (table: TableRow): boolean =>
    table.temporalType === systemVersioned && !isLedger(table);

/** The steps of a table, without its triggers. Undefined when the table is not in the rows. */
export function tableSteps(ctx: Context, id: number | undefined, name: string): Step[] | undefined {
    const [table] = ctx.rows.by(tables, "id", id);
    if (!table) {
        return undefined;
    }
    if (table.ledgerType === historyTable || table.isDropped) {
        ctx.note({ code: "createdByLedger", object: name });
        return [];
    }
    if (table.isFileTable) {
        ctx.note({ code: "unsupported", object: name, feature: "fileTable" });
        return [];
    }
    const exists = `SELECT * FROM sys.objects WHERE object_id = OBJECT_ID(${literal(name)})`;
    const session = { ansiNulls: table.ansiNulls !== false, quotedIdentifier: true };
    if (table.isExternal) {
        return [{ stage: "object", exists, session, sql: [externalTable(ctx, id, name)] }];
    }
    if (!ctx.dialect.createsTables) {
        ctx.note({ code: "readOnlyEndpoint", object: name });
    }
    if (table.isCdc) {
        ctx.note({ code: "unsupported", object: name, feature: "changeDataCapture" });
    }
    if ((table.dataRetention ?? 0) > 0) {
        ctx.note({ code: "unsupported", object: name, feature: "dataRetention" });
    }
    const { inline, separate } = splitIndexes(ctx, table);
    const inlineTexts = inline.flatMap((index) => {
        const text = inlineIndex(ctx, index, "createTable");
        return text ? [` ${text}`] : [];
    });
    const lines = [
        ...visibleColumns(ctx, id).map((column) => `\t${columnText(ctx, column, name)}`),
        ...inlineTexts,
        ...periodLine(ctx, id),
    ];
    // A temporal table with a retention period needs the index of its history table first.
    const stage = table.temporalType === historyTable ? "object" : "index";
    return [
        {
            stage: "object",
            exists,
            session,
            sql: withPadding(ctx, id, name, [
                createTable(ctx, table, name, lines),
                ...tableOptions(ctx, table, name),
                ...visibleColumns(ctx, id).flatMap((column) => columnBindings(column, name)),
            ]),
        },
        ...separate.flatMap((index) => indexSteps(ctx, index, name, stage)),
        ...featureSteps(tableFeatures, ctx, id, name),
    ];
}

/** The indexes that CREATE TABLE must or should have, and the ones that come later. */
function splitIndexes(ctx: Context, table: TableRow): { inline: IndexRow[]; separate: IndexRow[] } {
    // A temporal table must have its primary key when it is created, and a memory-optimized table must
    // have at least one index. For Azure SQL, scripts have always had every key in the table.
    // FILESTREAM needs a key on the ROWGUIDCOL column.
    const all = ctx.rows.by(columns, "objectId", table.id);
    const rowGuid = all.some((c) => c.isFilestream) && all.find((c) => c.isRowGuid)?.name;
    const isNeeded = (index: IndexRow): boolean =>
        !!table.isMemoryOptimized ||
        (isTemporal(table) && !!index.isPrimaryKey) ||
        (!!rowGuid && isKey(index) && columnsOf(ctx, index).some((c) => c.name === rowGuid));
    const isInline = (index: IndexRow): boolean =>
        isNeeded(index) ||
        (ctx.dialect.indexOptions === "azure" && isKey(index) && !index.isDisabled);
    const wanted = indexesOf(ctx, table.id).filter(
        (index) => isNeeded(index) || ctx.has(isKey(index) ? "primaryKeys" : "indexes"),
    );
    return {
        inline: wanted.filter(isInline),
        separate: wanted.filter(
            (index) => !isInline(index) && !(ctx.dialect.distribution && isClustered(index)),
        ),
    };
}

function periodLine(ctx: Context, id: number | undefined): string[] {
    const nameOf = (columnId: number | undefined): string =>
        quote(ctx.rows.by(columns, "objectId", id).find((c) => c.columnId === columnId)?.name);
    return ctx.rows
        .by(periods, "id", id)
        .map((row) => `\tPERIOD FOR SYSTEM_TIME (${nameOf(row.start)}, ${nameOf(row.end)})`);
}

function createTable(
    ctx: Context,
    table: TableRow,
    name: string,
    lines: readonly string[],
): string {
    const body = lines.length ? `(\n${lines.join(",\n")}\n)` : "";
    if (table.isMemoryOptimized) {
        const options = [
            "MEMORY_OPTIMIZED = ON ",
            `DURABILITY = ${table.durability} `,
            ...(isTemporal(table) ? [`${systemVersioning(ctx, table, name)} `] : []),
        ];
        return `CREATE TABLE ${name}${body}WITH ( ${options.join(", ")})`;
    }
    const base = baseIndex(ctx, table.id);
    const kind = table.isNode ? "\nAS NODE" : table.isEdge ? "\nAS EDGE" : "";
    const options = [
        ...(isTemporal(table) ? [systemVersioning(ctx, table, name)] : []),
        ...ledger(ctx, table, name),
        ...clusterBy(ctx, table),
        ...(ctx.dialect.distribution
            ? distribution(ctx, table, base)
            : base && isHeap(base)
              ? compressionOptions(ctx, base)
              : []),
    ];
    const result = `CREATE TABLE ${name}${body}${kind}${storage(ctx, table, base)}`;
    return options.length ? `${result}\nWITH\n(\n${options.join(", \n")}\n)` : result;
}

function storage(ctx: Context, table: TableRow, base: IndexRow | undefined): string {
    if (!base) {
        return "";
    }
    const { filegroups } = ctx.dialect;
    const lob = table.lobSpace && filegroups && !isPartitioned(base);
    return (
        dataSpace(ctx, base, columnsOf(ctx, base)) +
        (lob ? ` TEXTIMAGE_ON ${quote(table.lobSpace)}` : "") +
        (table.filestreamSpace && filegroups
            ? ` FILESTREAM_ON ${quote(table.filestreamSpace)}`
            : "")
    );
}

/** The clustering of a table in a Fabric warehouse. */
function clusterBy(ctx: Context, table: TableRow): string[] {
    const ordinal = (column: IndexColumnRow): number => column.clusterOrdinal ?? 0;
    const names = ctx.rows
        .by(indexColumns, "objectId", table.id)
        .filter((column) => ordinal(column) > 0)
        .sort((a, b) => ordinal(a) - ordinal(b))
        .map((column) => quote(column.name));
    return names.length ? [`CLUSTER BY (${names.join(", ")})`] : [];
}

function systemVersioning(ctx: Context, table: TableRow, name: string): string {
    const { retention = -1 } = table;
    if (table.history === undefined) {
        ctx.note({ code: "noPermission", object: `HISTORY_TABLE ON ${name}` });
    }
    const period =
        retention > 0
            ? `, HISTORY_RETENTION_PERIOD = ${retention} ${table.retentionUnit}${retention > 1 ? "S" : ""}`
            : "";
    return `SYSTEM_VERSIONING = ON (HISTORY_TABLE = ${qualified(table.historySchema, table.history)}${period})`;
}

const updatableLedger = 2;
const ledgerColumnKinds = [
    "TRANSACTION_ID",
    "SEQUENCE_NUMBER",
    "OPERATION_TYPE",
    "OPERATION_TYPE_DESC",
];

function ledger(ctx: Context, table: TableRow, name: string): string[] {
    if (!isLedger(table)) {
        return [];
    }
    const own = ctx.rows.by(ledgerColumns, "tableId", table.id);
    const names = ledgerColumnKinds.map((kind) => {
        const column = own.find((row) => row.kind === kind)?.name;
        return `${kind}_COLUMN_NAME = ${quote(column ?? `ledger_${kind.toLowerCase()}`)}`;
    });
    if (table.ledgerView === undefined) {
        ctx.note({ code: "noPermission", object: `LEDGER_VIEW ON ${name}` });
    }
    const view = `LEDGER_VIEW = ${qualified(table.ledgerViewSchema, table.ledgerView)} (${names.join(", ")})`;
    return table.ledgerType === updatableLedger
        ? [
              `SYSTEM_VERSIONING = ON (HISTORY_TABLE = ${qualified(table.historySchema, table.history)})`,
              `LEDGER = ON (${view})`,
          ]
        : [`LEDGER = ON (APPEND_ONLY = ON, ${view})`];
}

/** Storage and distribution of a table in a Synapse dedicated pool. */
function distribution(ctx: Context, table: TableRow, base: IndexRow | undefined): string[] {
    const options: string[] = [];
    if (table.distribution === "HASH") {
        const ordinal = (column: ColumnRow): number => column.distributionOrdinal ?? 0;
        const keys = ctx.rows
            .by(columns, "objectId", table.id)
            .filter((column) => ordinal(column) > 0)
            .sort((a, b) => ordinal(a) - ordinal(b));
        options.push(`DISTRIBUTION = HASH(${keys.map((key) => quote(key.name)).join(", ")})`);
    } else if (table.distribution) {
        options.push(`DISTRIBUTION = ${table.distribution}`);
    }
    if (base) {
        const all = columnsOf(ctx, base);
        const order = orderColumns(all).map((c) => quote(c.name));
        const keys = keysOf(all).map((c) => `${quote(c.name)} ${c.isDescending ? "DESC" : "ASC"}`);
        options.push(
            isHeap(base)
                ? "HEAP"
                : keys.length
                  ? `CLUSTERED INDEX (${keys.join(", ")})`
                  : `CLUSTERED COLUMNSTORE INDEX${order.length ? ` ORDER (${order.join(", ")})` : ""}`,
        );
        const partition = all.find((c) => (c.partitionOrdinal ?? 0) > 0);
        const limits = ctx.rows.by(tablePartitions, "id", table.id);
        if (partition && limits.length) {
            const values = limits.flatMap(({ value }) =>
                value === undefined ? [] : [variantLiteral(value)],
            );
            options.push(
                `PARTITION (${quote(partition.name)} RANGE ${limits[0].isRight ? "RIGHT" : "LEFT"} FOR VALUES (${values.join(", ")}))`,
            );
        }
    }
    return options.map((option) => `\t${option}`);
}

function tableOptions(ctx: Context, table: TableRow, name: string): string[] {
    const { lockEscalation, textInRow = 0 } = table;
    const option = (key: string, value: string): string =>
        `EXEC sys.sp_tableoption @TableNamePattern=${literal(name)}, @OptionName=N'${key}', @OptionValue=N'${value}'`;
    return [
        ...(ctx.dialect.lockEscalation &&
        lockEscalation &&
        lockEscalation !== "TABLE" &&
        !table.isMemoryOptimized
            ? [`ALTER TABLE ${name} SET (LOCK_ESCALATION = ${lockEscalation})`]
            : []),
        ...(textInRow > 0 ? [option("text in row", String(textInRow))] : []),
        ...(table.largeValuesOutOfRow ? [option("large value types out of row", "ON")] : []),
        ...(table.lockOnBulkLoad ? [option("table lock on bulk load", "ON")] : []),
    ];
}

const paddedTypes = new Set(["char", "varchar", "binary", "varbinary"]);

/** The old padding setting is a property of each column, and only this setting writes it. */
function withPadding(
    ctx: Context,
    id: number | undefined,
    name: string,
    sql: readonly string[],
): readonly string[] {
    const padding = visibleColumns(ctx, id)
        .filter(
            (c) =>
                paddedTypes.has((c.typeIsUser ? c.baseType : c.typeName) ?? "") &&
                !c.isComputed &&
                c.maxLength !== -1,
        )
        .map((c) => c.isAnsiPadded);
    if (!padding.includes(false)) {
        return sql;
    }
    if (padding.includes(true)) {
        ctx.note({ code: "unsupported", object: name, feature: "ansiPadding" });
        return sql;
    }
    return ["SET ANSI_PADDING OFF", ...sql, "SET ANSI_PADDING ON"];
}
