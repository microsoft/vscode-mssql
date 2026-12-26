/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { AnyQuery, defineQuery, flag, number, text } from "../catalog";
import {
    Context,
    ObjectKind,
    Step,
    Target,
    dropBy,
    listObjects,
    objectExists,
    objectIds,
    objectProperties,
    objectSecurable,
} from "../context";
import { noteSignature, signatureReads } from "../extras";
import { literal } from "../format";
import { ModuleVerb } from "../moduleText";
import {
    TableFeature,
    featureReads,
    featureSteps,
    fullText,
    statistics,
    statisticsReads,
    statisticsSteps,
} from "../table/features";
import { indexReads, indexSteps, indexesOf } from "../table/indexes";
import { ScriptOptions } from "../types";
import { moduleStep } from "./moduleStep";
import { tableTriggerSteps, triggerReads } from "./triggers";

const modules = defineQuery({
    // The modules of SQL Server itself are only in these views.
    from: "all_sql_modules m",
    joins: [
        ["all_objects o", "o.object_id = m.object_id", "inner"],
        ["views v", "v.object_id = m.object_id"],
        ["procedures pr", "pr.object_id = m.object_id"],
    ],
    columns: {
        id: number("m.object_id"),
        type: text("RTRIM(o.type)"),
        definition: text("m.definition"),
        ansiNulls: flag("m.uses_ansi_nulls"),
        quotedIdentifier: flag("m.uses_quoted_identifier"),
        isEncrypted: flag("OBJECTPROPERTY(m.object_id, 'IsEncrypted')"),
        ledgerViewType: number("v.ledger_view_type"),
        isStartup: flag("pr.is_auto_executed"),
    },
    where: ["{object:m.object_id}"],
});

/** Old procedures can have more than one body: `dbo.Orders;2`. DROP removes all of them. */
const numbered = defineQuery({
    from: "numbered_procedures n",
    columns: {
        id: number("n.object_id"),
        number: number("n.procedure_number"),
        definition: text("n.definition"),
    },
    where: ["{object:n.object_id}"],
    order: ["n.object_id", "n.procedure_number"],
});

/** The steps of the module itself. Empty when a note says why there are none. */
function steps(ctx: Context, target: Target, verb: ModuleVerb): Step[] | undefined {
    const [row] = ctx.rows.by(modules, "id", target.ids.object);
    if (!row) {
        return undefined;
    }
    if ((row.ledgerViewType ?? 0) > 0) {
        ctx.note({ code: "createdByLedger", object: target.name });
        return [];
    }
    if (verb !== "CREATE" || ctx.replaces) {
        noteSignature(ctx, target.ids.object, target.name);
    }
    const step = moduleStep(ctx, row, target.name, verb);
    if (!step) {
        return [];
    }
    const { name } = target;
    const startup = `EXEC sys.sp_procoption @ProcName=${literal(name)}, @OptionName=N'startup', @OptionValue=N'on'`;
    const others = ctx.rows.by(numbered, "id", row.id).flatMap((other): Step[] => {
        const text = { ...row, definition: other.definition };
        const own = moduleStep(ctx, text, name, verb);
        const exists = `SELECT * FROM sys.numbered_procedures WHERE object_id = OBJECT_ID(${literal(name)}) AND procedure_number = ${other.number}`;
        return own ? [{ ...own, exists }] : [];
    });
    return [
        {
            ...step,
            exists: objectExists(target),
            sql: [...step.sql, ...(row.isStartup && verb !== "ALTER" ? [startup] : [])],
        },
        ...others,
    ];
}

const moduleReads: readonly AnyQuery[] = [modules, ...signatureReads];
const moduleKind = (
    keyword: string,
    types: readonly string[],
    reads = moduleReads,
): ObjectKind => ({
    ids: objectIds,
    list: listObjects(...types),
    key: "object",
    reads: () => reads,
    create: (ctx, target) => steps(ctx, target, "CREATE"),
    drop: dropBy(keyword, objectExists),
    alter: { reads: () => reads, steps },
    securable: objectSecurable,
    properties: objectProperties,
});

/** What an indexed view can have. */
const viewFeatures: readonly TableFeature[] = [fullText, statistics];
const viewPartReads = ({ parts }: ScriptOptions): AnyQuery[] => [
    ...(parts?.indexes === false ? [] : indexReads),
    ...featureReads(viewFeatures, parts),
];
const viewParts = (ctx: Context, { ids, name }: Target): Step[] => [
    ...(ctx.has("indexes")
        ? indexesOf(ctx, ids.object).flatMap((index) => indexSteps(ctx, index, name))
        : []),
    ...featureSteps(viewFeatures, ctx, ids.object, name),
];

export const view: ObjectKind = {
    ...moduleKind("VIEW", ["V"]),
    reads: (options) => [
        ...moduleReads,
        ...viewPartReads(options),
        ...(options.parts?.triggers === false ? [] : triggerReads),
    ],
    create: (ctx, target) => {
        const own = steps(ctx, target, "CREATE");
        return own?.length
            ? [...own, ...viewParts(ctx, target), ...tableTriggerSteps(ctx, target.ids.object)]
            : own;
    },
    alter: {
        reads: (options) => [...moduleReads, ...viewPartReads(options), ...statisticsReads],
        steps: (ctx, target, verb) => {
            const own = steps(ctx, target, verb);
            if (!own?.length) {
                return own;
            }
            const { ids, name } = target;
            // ALTER VIEW also drops the statistics, which other scripts have only on request.
            const lost = ctx.wants("statistics") ? [] : statisticsSteps(ctx, ids.object, name);
            const parts = [...viewParts(ctx, target), ...lost];
            if (parts.length) {
                ctx.note({ code: "viewIndexes", object: name });
            }
            return [...own, ...parts];
        },
    },
};

export const procedure = moduleKind(
    "PROCEDURE",
    ["P", "PC", "X", "RF"],
    [...moduleReads, numbered],
);
export const functionKind = moduleKind("FUNCTION", ["FN", "IF", "TF", "FS", "FT", "AF"]);
export const boundDefault: ObjectKind = { ...moduleKind("DEFAULT", ["D"]), alter: undefined };
export const boundRule: ObjectKind = { ...moduleKind("RULE", ["R"]), alter: undefined };
