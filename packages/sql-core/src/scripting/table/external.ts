/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { Row, defineQuery, number, text } from "../catalog";
import { Context } from "../context";
import { literal, quote } from "../format";
import { columnText, columns, visibleColumns } from "./columns";

const externalTables = defineQuery({
    from: "external_tables e",
    joins: [
        ["external_data_sources ds", "ds.data_source_id = e.data_source_id"],
        ["external_file_formats ff", "ff.file_format_id = e.file_format_id"],
    ],
    columns: {
        id: number("e.object_id"),
        location: text("e.location"),
        source: text("ds.name"),
        sourceType: text("ds.type_desc"),
        formatId: number("e.file_format_id"),
        format: text("ff.name"),
        rejectType: text("e.reject_type"),
        rejectValue: text("e.reject_value"),
        rejectSample: text("e.reject_sample_value"),
        rejectedRows: text("e.rejected_row_location"),
        remoteSchema: text("e.remote_schema_name"),
        remoteName: text("e.remote_object_name"),
        distribution: text("e.distribution_desc"),
        options: text("e.table_options"),
        shardingColumn: number("e.sharding_col_id"),
    },
    where: ["{object:e.object_id}"],
});
export const externalReads = [externalTables];

export function externalTable(ctx: Context, id: number | undefined, name: string): string {
    const lines = visibleColumns(ctx, id).map((column) => `\t${columnText(ctx, column, name)}`);
    const [row] = ctx.rows.by(externalTables, "id", id);
    if (!row?.source || (row.formatId && !row.format)) {
        ctx.note({ code: "noPermission", object: `EXTERNAL DATA SOURCE ON ${name}` });
    }
    const settings = row ? externalOptions(ctx, id, row) : [];
    return `CREATE EXTERNAL TABLE ${name}\n(\n${lines.join(",\n")}\n)\nWITH (${settings.join(",")})`;
}

function externalOptions(
    ctx: Context,
    id: number | undefined,
    row: Row<typeof externalTables>,
): string[] {
    const settings: [string, string | undefined][] = [
        ["DATA_SOURCE", row.source && quote(row.source)],
        ["LOCATION", row.location === undefined ? undefined : literal(row.location)],
        ["FILE_FORMAT", row.format && quote(row.format)],
        ["SCHEMA_NAME", row.remoteSchema === undefined ? undefined : literal(row.remoteSchema)],
        ["OBJECT_NAME", row.remoteName === undefined ? undefined : literal(row.remoteName)],
    ];
    if (row.sourceType === "SHARD_MAP_MANAGER" && row.distribution) {
        const sharding = ctx.rows
            .by(columns, "objectId", id)
            .find((column) => column.columnId === row.shardingColumn);
        settings.push([
            "DISTRIBUTION",
            row.distribution === "SHARDED" ? `SHARDED(${quote(sharding?.name)})` : row.distribution,
        ]);
    }
    if (row.rejectType) {
        settings.push(
            ["REJECT_TYPE", row.rejectType],
            ["REJECT_VALUE", row.rejectValue],
            ["REJECT_SAMPLE_VALUE", row.rejectSample],
        );
    }
    settings.push(
        [
            "REJECTED_ROW_LOCATION",
            row.rejectedRows === undefined ? undefined : literal(row.rejectedRows),
        ],
        ["TABLE_OPTIONS", row.options === undefined ? undefined : literal(row.options)],
    );
    return settings.flatMap(([key, value]) => (value === undefined ? [] : [`${key} = ${value}`]));
}
