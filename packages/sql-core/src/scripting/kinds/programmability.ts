/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { AnyQuery, defineQuery, flag, number, text } from "../catalog";
import {
    Context,
    ObjectKind,
    Target,
    dropBy,
    listObjects,
    objectExists,
    objectIds,
    objectProperties,
    objectSecurable,
} from "../context";
import { quote, typeText } from "../format";

const synonyms = defineQuery({
    from: "synonyms y",
    columns: { id: number("y.object_id"), base: text("y.base_object_name") },
    where: ["{object:y.object_id}"],
});
export const synonym: ObjectKind = {
    ids: objectIds,
    list: listObjects("SN"),
    key: "object",
    reads: () => [synonyms],
    create: (ctx, target) => {
        const [row] = ctx.rows.by(synonyms, "id", target.ids.object);
        return (
            row && [
                {
                    stage: "object",
                    exists: objectExists(target),
                    sql: [`CREATE SYNONYM ${target.name} FOR ${row.base}`],
                },
            ]
        );
    },
    drop: dropBy("SYNONYM", objectExists),
    securable: objectSecurable,
    properties: objectProperties,
};

const sequences = defineQuery({
    from: "sequences q",
    joins: [
        ["types ty", "ty.user_type_id = q.user_type_id"],
        ["schemas ts", "ts.schema_id = ty.schema_id"],
    ],
    columns: {
        id: number("q.object_id"),
        typeName: text("ty.name"),
        typeSchema: text("ts.name"),
        typeIsUser: flag("ty.is_user_defined"),
        precision: number("q.precision"),
        scale: number("q.scale"),
        start: text("CONVERT(nvarchar(50), q.start_value)"),
        increment: text("CONVERT(nvarchar(50), q.increment)"),
        minimum: text("CONVERT(nvarchar(50), q.minimum_value)"),
        maximum: text("CONVERT(nvarchar(50), q.maximum_value)"),
        isCycling: flag("q.is_cycling"),
        isCached: flag("q.is_cached"),
        cacheSize: number("q.cache_size"),
        isExhausted: flag("q.is_exhausted"),
        current: text("CONVERT(nvarchar(50), q.current_value)"),
        lastUsed: text("CONVERT(nvarchar(50), q.last_used_value)"),
    },
    where: ["{object:q.object_id}"],
});
export const sequence: ObjectKind = {
    ids: objectIds,
    list: listObjects("SO"),
    key: "object",
    reads: () => [sequences],
    create: (ctx, target) => {
        const [row] = ctx.rows.by(sequences, "id", target.ids.object);
        if (!row) {
            return undefined;
        }
        const cache = !row.isCached
            ? " NO CACHE "
            : row.cacheSize
              ? ` CACHE  ${row.cacheSize} `
              : " CACHE ";
        const lines = [
            `CREATE SEQUENCE ${target.name} `,
            ` AS ${typeText(row)}`,
            ` START WITH ${row.start}`,
            ` INCREMENT BY ${row.increment}`,
            ` MINVALUE ${row.minimum}`,
            ` MAXVALUE ${row.maximum}`,
            ...(row.isCycling ? [" CYCLE "] : []),
            cache,
        ];
        return [
            {
                stage: "object",
                exists: objectExists(target),
                sql: [
                    lines.join("\n"),
                    ...(ctx.replaces ? continueSequence(ctx, row, target) : []),
                ],
            },
        ];
    },
    drop: dropBy("SEQUENCE", objectExists),
    securable: objectSecurable,
    properties: objectProperties,
};

interface SequenceState {
    readonly start?: string;
    readonly increment?: string;
    readonly minimum?: string;
    readonly maximum?: string;
    readonly current?: string;
    readonly lastUsed?: string;
    readonly isCycling?: boolean;
}

/** A sequence that starts again would give numbers that rows already have. */
function continueSequence(ctx: Context, row: SequenceState, target: Target): string[] {
    const { start = "0", current = start, lastUsed } = row;
    // SQL Server 2016 does not tell if the current value was used. Leaving out one number is safe.
    const isUsed = lastUsed !== undefined || current !== start;
    if (!isUsed) {
        return [];
    }
    const step = BigInt(row.increment ?? "1");
    let next = BigInt(lastUsed ?? current) + step;
    const [low, high] = [BigInt(row.minimum ?? "0"), BigInt(row.maximum ?? "0")];
    if (next < low || next > high) {
        if (!row.isCycling) {
            ctx.note({ code: "unsupported", object: target.name, feature: "usedSequence" });
            return [];
        }
        next = step > 0n ? low : high;
    }
    return [`ALTER SEQUENCE ${target.name} RESTART WITH ${next}`];
}

const policies = defineQuery({
    from: "security_policies sp",
    columns: {
        id: number("sp.object_id"),
        isEnabled: flag("sp.is_enabled"),
        isSchemaBound: flag("sp.is_schema_bound"),
        notForReplication: flag("sp.is_not_for_replication"),
    },
    where: ["{object:sp.object_id}"],
});
const predicates = defineQuery({
    from: "security_predicates sd",
    joins: [
        ["objects o", "o.object_id = sd.target_object_id"],
        ["schemas s", "s.schema_id = o.schema_id"],
    ],
    columns: {
        id: number("sd.object_id"),
        type: text("sd.predicate_type_desc"),
        definition: text("sd.predicate_definition"),
        operation: text("sd.operation_desc"),
        target: text("o.name"),
        targetSchema: text("s.name"),
    },
    where: ["{object:sd.object_id}"],
    order: ["sd.object_id", "sd.security_predicate_id"],
});
export const securityPolicy: ObjectKind = {
    ids: objectIds,
    list: listObjects("SP"),
    key: "object",
    reads: (): AnyQuery[] => [policies, predicates],
    create: (ctx, target) => {
        const [row] = ctx.rows.by(policies, "id", target.ids.object);
        if (!row) {
            return undefined;
        }
        const own = ctx.rows.by(predicates, "id", row.id);
        if (own.some((p) => p.definition === undefined || p.target === undefined)) {
            ctx.note({ code: "noPermission", object: target.name });
            return [];
        }
        const list = own.map((p) => {
            const definition = (p.definition ?? "").replace(/^\((.*)\)$/s, "$1");
            return `ADD ${p.type} PREDICATE ${definition} ON ${quote(p.targetSchema)}.${quote(p.target)}${p.operation ? ` ${p.operation}` : ""}`;
        });
        return [
            {
                stage: "trigger",
                exists: objectExists(target),
                sql: [
                    `CREATE SECURITY POLICY ${target.name} \n${list.join(",\n")}\n` +
                        `WITH (STATE = ${row.isEnabled ? "ON" : "OFF"}, SCHEMABINDING = ${row.isSchemaBound ? "ON" : "OFF"})` +
                        (row.notForReplication ? "\nNOT FOR REPLICATION" : ""),
                ],
            },
        ];
    },
    drop: dropBy("SECURITY POLICY", objectExists),
    securable: objectSecurable,
    properties: objectProperties,
};
