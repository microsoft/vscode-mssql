/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The parts of a table that have statements of their own. To add a part, write its queries and its
 * steps, and put it in the list at the end.
 */

import { AnyQuery, defineQuery, flag, number, text } from "../catalog";
import { Context, Step } from "../context";
import { literal, onOff, quote } from "../format";
import { ScriptParts } from "../types";
import {
    checkSteps,
    checks,
    defaultSteps,
    defaults,
    edgeConstraintSteps,
    edgeReads,
    foreignKeyReads,
    foreignKeySteps,
} from "./constraints";

export interface TableFeature {
    /** The part of the options that turns it on and off. */
    readonly part?: keyof ScriptParts;
    /** Only when the caller asks for it. */
    readonly onRequest?: boolean;
    readonly reads: readonly AnyQuery[];
    readonly steps: (ctx: Context, id: number | undefined, name: string) => Step[];
}

const changeTracking: TableFeature = (() => {
    const query = defineQuery({
        from: "change_tracking_tables ct",
        columns: { id: number("ct.object_id"), columns: flag("ct.is_track_columns_updated_on") },
        where: ["{object:ct.object_id}"],
    });
    return {
        part: "changeTracking",
        reads: [query],
        steps: (ctx, id, name) =>
            ctx.rows.by(query, "id", id).map((row) => ({
                stage: "constraint",
                exists: `SELECT * FROM sys.change_tracking_tables WHERE object_id = OBJECT_ID(${literal(name)})`,
                sql: [
                    `ALTER TABLE ${name} ENABLE CHANGE_TRACKING WITH (TRACK_COLUMNS_UPDATED = ${onOff(row.columns)})`,
                ],
            })),
    };
})();

const classifications: TableFeature = (() => {
    const query = defineQuery({
        from: "sensitivity_classifications sc",
        joins: [["columns c", "c.object_id = sc.major_id AND c.column_id = sc.minor_id", "inner"]],
        columns: {
            id: number("sc.major_id"),
            column: text("c.name"),
            label: text("CONVERT(nvarchar(256), sc.label)"),
            label_id: text("CONVERT(nvarchar(256), sc.label_id)"),
            information_type: text("CONVERT(nvarchar(256), sc.information_type)"),
            information_type_id: text("CONVERT(nvarchar(256), sc.information_type_id)"),
            rank: text("sc.rank_desc"),
        },
        where: ["{object:sc.major_id}"],
        order: ["sc.major_id", "sc.minor_id"],
    });
    // The server hides the rows without an error, also from a login that sees every definition.
    const access = defineQuery({
        from: "tables t",
        columns: {
            id: number("t.object_id"),
            canSee: flag(
                "HAS_PERMS_BY_NAME(QUOTENAME(DB_NAME()), 'DATABASE', 'VIEW ANY SENSITIVITY CLASSIFICATION')",
            ),
        },
        where: ["{object:t.object_id}"],
    });
    const names = ["label", "label_id", "information_type", "information_type_id"] as const;
    return {
        part: "classifications",
        reads: [query, access],
        steps: (ctx, id, name) => {
            if (ctx.replaces && ctx.rows.by(access, "id", id)[0]?.canSee === false) {
                ctx.note({ code: "unsupported", object: name, feature: "classification" });
            }
            return ctx.rows.by(query, "id", id).map((row) => {
                const settings = names.flatMap((key) =>
                    row[key] ? [`${key} = '${row[key].replaceAll("'", "''")}'`] : [],
                );
                const list = [...settings, ...(row.rank ? [`rank = ${row.rank}`] : [])];
                return {
                    stage: "constraint",
                    exists: `SELECT * FROM sys.sensitivity_classifications WHERE major_id = OBJECT_ID(${literal(name)}) AND minor_id = COLUMNPROPERTY(OBJECT_ID(${literal(name)}), ${literal(row.column)}, 'ColumnId')`,
                    sql: [
                        `ADD SENSITIVITY CLASSIFICATION TO ${name}.${quote(row.column)} WITH (${list.join(", ")})`,
                    ],
                };
            });
        },
    };
})();

export const fullText: TableFeature = (() => {
    const query = defineQuery({
        from: "fulltext_indexes fi",
        joins: [
            ["fulltext_catalogs fg", "fg.fulltext_catalog_id = fi.fulltext_catalog_id"],
            ["indexes i", "i.object_id = fi.object_id AND i.index_id = fi.unique_index_id"],
            ["filegroups g", "g.data_space_id = fi.data_space_id AND g.is_default = 0"],
            ["fulltext_stoplists fl", "fl.stoplist_id = fi.stoplist_id"],
            ["registered_search_property_lists pl", "pl.property_list_id = fi.property_list_id"],
        ],
        columns: {
            id: number("fi.object_id"),
            isEnabled: flag("fi.is_enabled"),
            changeTracking: text("fi.change_tracking_state_desc"),
            stoplistId: number("fi.stoplist_id"),
            stoplist: text("fl.name"),
            propertyListId: number("fi.property_list_id"),
            propertyList: text("pl.name"),
            catalogId: number("fi.fulltext_catalog_id"),
            catalog: text("fg.name"),
            filegroup: text("g.name"),
            keyIndex: text("i.name"),
        },
        where: ["{object:fi.object_id}"],
    });
    const columns = defineQuery({
        from: "fulltext_index_columns fx",
        joins: [
            ["columns c", "c.object_id = fx.object_id AND c.column_id = fx.column_id", "inner"],
            ["columns tc", "tc.object_id = fx.object_id AND tc.column_id = fx.type_column_id"],
        ],
        columns: {
            id: number("fx.object_id"),
            name: text("c.name"),
            typeColumn: text("tc.name"),
            language: number("fx.language_id"),
            isSemantic: flag("fx.statistical_semantics"),
        },
        where: ["{object:fx.object_id}"],
        order: ["fx.object_id", "fx.column_id"],
    });
    return {
        part: "fullText",
        reads: [query, columns],
        steps: (ctx, id, name) =>
            ctx.rows.by(query, "id", id).map((row) => {
                const { stoplistId, stoplist, propertyListId, propertyList } = row;
                if (
                    (row.catalogId && !row.catalog) ||
                    (stoplistId && !stoplist) ||
                    (propertyListId && !propertyList)
                ) {
                    ctx.note({ code: "noPermission", object: `FULLTEXT INDEX ON ${name}` });
                }
                const list = ctx.rows
                    .by(columns, "id", id)
                    .map(
                        (c) =>
                            `${quote(c.name)}${c.typeColumn ? ` TYPE COLUMN ${quote(c.typeColumn)}` : ""}` +
                            `${c.language === undefined ? "" : ` LANGUAGE ${c.language}`}${c.isSemantic ? " STATISTICAL_SEMANTICS" : ""}`,
                    );
                const places = [
                    ...(row.catalog ? [quote(row.catalog)] : []),
                    ...(row.filegroup && ctx.dialect.filegroups
                        ? [`FILEGROUP ${quote(row.filegroup)}`]
                        : []),
                ];
                const options = [
                    `CHANGE_TRACKING = ${row.changeTracking}`,
                    `STOPLIST = ${stoplist ? quote(stoplist) : stoplistId === 0 ? "SYSTEM" : "OFF"}`,
                    ...(propertyList ? [`SEARCH PROPERTY LIST = ${quote(propertyList)}`] : []),
                ];
                return {
                    stage: "constraint",
                    exists: `SELECT * FROM sys.fulltext_indexes WHERE object_id = OBJECT_ID(${literal(name)})`,
                    sql: [
                        `CREATE FULLTEXT INDEX ON ${name}(\n${list.join(", \n")})\nKEY INDEX ${quote(row.keyIndex)}` +
                            `${places.length ? `ON (${places.join(", ")})` : ""}\nWITH (${options.join(", ")})`,
                        ...(row.isEnabled ? [] : [`ALTER FULLTEXT INDEX ON ${name} DISABLE`]),
                    ],
                };
            }),
    };
})();

const statisticsQuery = defineQuery({
    from: "stats st",
    columns: {
        id: number("st.object_id"),
        statsId: number("st.stats_id"),
        name: text("st.name"),
        hasFilter: flag("st.has_filter"),
        filter: text("st.filter_definition"),
        isUser: flag("st.user_created"),
        isAuto: flag("st.auto_created"),
        noRecompute: flag("st.no_recompute"),
        isIncremental: flag("st.is_incremental"),
        autoDrop: flag("st.auto_drop"),
        keepsSample: flag("st.has_persisted_sample"),
        sample: number(
            "CASE WHEN st.has_persisted_sample = 1 THEN (SELECT f.persisted_sample_percent FROM sys.dm_db_stats_properties(st.object_id, st.stats_id) AS f) END",
        ),
    },
    where: ["{object:st.object_id}"],
    order: ["st.object_id", "st.name"],
});
const statisticsColumns = defineQuery({
    from: "stats_columns sc",
    joins: [["columns c", "c.object_id = sc.object_id AND c.column_id = sc.column_id", "inner"]],
    columns: { id: number("sc.object_id"), statsId: number("sc.stats_id"), name: text("c.name") },
    where: ["{object:sc.object_id}"],
    order: ["sc.object_id", "sc.stats_id", "sc.stats_column_id"],
});
export const statisticsReads: readonly AnyQuery[] = [statisticsQuery, statisticsColumns];

/** Every index has a statistic that is made and dropped with it. */
export function isOfIndex(
    ctx: Context,
    id: number | undefined,
    owner: string,
    statsId: number | undefined,
): boolean {
    const row = ctx.rows.by(statisticsQuery, "id", id).find((r) => r.statsId === statsId);
    const result = row?.isUser === false && row.isAuto === false;
    if (result) {
        const object = `${quote(row?.name)} ON ${owner}`;
        ctx.note({ code: "unsupported", object, feature: "indexStatistic" });
    }
    return result;
}

export function statisticsSteps(
    ctx: Context,
    id: number | undefined,
    owner: string,
    only?: number,
): Step[] {
    return ctx.rows
        .by(statisticsQuery, "id", id)
        .filter((row) => (only === undefined ? row.isUser : row.statsId === only))
        .flatMap((row): Step[] => {
            const name = quote(row.name);
            if (
                (row.hasFilter && row.filter === undefined) ||
                (row.keepsSample && row.sample === undefined)
            ) {
                ctx.note({ code: "noPermission", object: `${name} ON ${owner}` });
                return [];
            }
            const list = ctx.rows
                .by(statisticsColumns, "id", id)
                .filter((c) => c.statsId === row.statsId)
                .map((c) => quote(c.name));
            const options = [
                ...(row.keepsSample
                    ? [`SAMPLE ${row.sample} PERCENT`, "PERSIST_SAMPLE_PERCENT = ON"]
                    : []),
                ...(row.noRecompute ? ["NORECOMPUTE"] : []),
                ...(row.isIncremental ? ["INCREMENTAL = ON"] : []),
                ...(row.autoDrop === undefined ? [] : [`AUTO_DROP = ${onOff(row.autoDrop)}`]),
            ];
            return [
                {
                    stage: "constraint",
                    exists: `SELECT * FROM sys.stats WHERE object_id = OBJECT_ID(${literal(owner)}) AND name = ${literal(row.name)}`,
                    sql: [
                        `CREATE STATISTICS ${name} ON ${owner}(${list.join(", ")})` +
                            (row.filter ? `\nWHERE ${row.filter}\n` : "") +
                            (options.length ? `\nWITH ${options.join(", ")}` : ""),
                    ],
                },
            ];
        });
}
export const statistics: TableFeature = {
    part: "statistics",
    onRequest: true,
    reads: statisticsReads,
    steps: statisticsSteps,
};

/** In the order of the script. */
export const tableFeatures: readonly TableFeature[] = [
    { part: "defaults", reads: [defaults], steps: defaultSteps },
    { part: "foreignKeys", reads: foreignKeyReads, steps: foreignKeySteps },
    { part: "checks", reads: [checks], steps: checkSteps },
    changeTracking,
    { reads: edgeReads, steps: edgeConstraintSteps },
    fullText,
    classifications,
    statistics,
];

const isOn = (feature: TableFeature, parts: ScriptParts | undefined): boolean => {
    const choice = feature.part && parts?.[feature.part];
    return feature.onRequest ? choice === true : choice !== false;
};
export const featureReads = (
    features: readonly TableFeature[],
    parts: ScriptParts | undefined,
): AnyQuery[] => features.filter((f) => isOn(f, parts)).flatMap((f) => [...f.reads]);
export const featureSteps = (
    features: readonly TableFeature[],
    ctx: Context,
    id: number | undefined,
    name: string,
): Step[] =>
    features.filter((f) => isOn(f, ctx.options.parts)).flatMap((f) => f.steps(ctx, id, name));
