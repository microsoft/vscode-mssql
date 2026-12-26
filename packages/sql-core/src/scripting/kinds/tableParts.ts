/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** The things of a table or view that have a node of their own: indexes, keys, constraints, statistics. */

import {
    Context,
    NameExpressions,
    ObjectKind,
    Step,
    Target,
    dropBy,
    listParts,
    objectProperties,
} from "../context";
import { extraSteps } from "../extras";
import { literal, quote } from "../format";
import { columns, database } from "../table/columns";
import {
    checkSteps,
    checks,
    defaultSteps,
    defaults,
    foreignKeyReads,
    foreignKeySteps,
} from "../table/constraints";
import { isOfIndex, statisticsReads, statisticsSteps } from "../table/features";
import {
    IndexRow,
    droppedWith,
    indexExists,
    indexReads,
    indexSteps,
    indexes,
    isClustered,
    isKey,
} from "../table/indexes";

/** The ID in a catalog view of a thing with this name, in the table or view. */
const childIds =
    (view: string, id: string, owner: string) =>
    ({ name, parent }: NameExpressions) => ({
        object: `OBJECT_ID(${parent})`,
        child: `(SELECT f.${id} FROM sys.${view} AS f WHERE f.${owner} = OBJECT_ID(${parent}) AND f.name = ${name})`,
    });

const indexOf = (ctx: Context, { ids }: Target) =>
    ctx.rows.by(indexes, "objectId", ids.object).find((row) => row.indexId === ids.child);

/** What the DROP of an index removes besides the index. */
function lostSteps(ctx: Context, target: Target, row: IndexRow): Step[] {
    const { ids, parent } = target;
    const steps = [
        ...droppedWith(ctx, row).flatMap((other) => [
            ...indexSteps(ctx, other, parent),
            ...extraSteps(ctx, index, { ...target, ids: { ...ids, child: other.indexId } }),
        ]),
        ...(row.isOnView && isClustered(row) ? statisticsSteps(ctx, ids.object, parent) : []),
    ];
    if (steps.length) {
        ctx.note({ code: "otherIndexes", object: `${quote(row.name)} ON ${parent}` });
    }
    return steps;
}

export const index: ObjectKind = {
    ids: childIds("indexes", "index_id", "object_id"),
    list: listParts("indexes", "object_id"),
    key: "child",
    reads: ({ parts }) => [...indexReads, ...(parts?.statistics ? statisticsReads : [])],
    create: (ctx, target) => {
        const row = indexOf(ctx, target);
        const own = row && indexSteps(ctx, row, target.parent);
        return row && own?.length && ctx.replaces ? [...own, ...lostSteps(ctx, target, row)] : own;
    },
    drop: {
        reads: [indexes],
        sql: (ctx, target) => {
            const row = indexOf(ctx, target);
            const name = quote(target.ref.name);
            return [
                row && isKey(row)
                    ? `ALTER TABLE ${target.parent} DROP CONSTRAINT ${name}`
                    : row?.isMemoryOptimized
                      ? `ALTER TABLE ${target.parent} DROP INDEX ${name}`
                      : `DROP INDEX ${name} ON ${target.parent}`,
            ];
        },
        exists: ({ parent, ref }) => indexExists(parent, ref.name),
        hasIfExists: false,
    },
    properties: objectProperties,
};
export const key = index;

const constraint = (
    type: string,
    reads: ObjectKind["reads"],
    steps: (ctx: Context, id: number | undefined, table: string, only?: number) => Step[],
): ObjectKind => ({
    ids: childIds("objects", "object_id", "parent_object_id"),
    list: listParts("objects", "parent_object_id", `f.type = '${type}'`),
    key: "child",
    reads,
    create: (ctx, { ids, parent }) => {
        const own = steps(ctx, ids.object, parent, ids.child);
        return own.length || ctx.isIncomplete ? own : undefined;
    },
    drop: {
        sql: (_, { parent, ref }) => [`ALTER TABLE ${parent} DROP CONSTRAINT ${quote(ref.name)}`],
        // `IF EXISTS` is about the constraint only. The statement fails when the table is not there.
        hasIfExists: false,
        exists: ({ parent, ref }) =>
            `SELECT * FROM sys.objects WHERE name = ${literal(ref.name)} AND parent_object_id = OBJECT_ID(${literal(parent)})`,
    },
    properties: objectProperties,
});
export const foreignKey = constraint("F", () => foreignKeyReads, foreignKeySteps);
export const check = constraint("C", () => [checks], checkSteps);
export const defaultKind = constraint("D", () => [database, columns, defaults], defaultSteps);

export const statistic: ObjectKind = {
    ids: childIds("stats", "stats_id", "object_id"),
    list: listParts("stats", "object_id"),
    key: "child",
    reads: () => statisticsReads,
    create: (ctx, { ids, parent }) => {
        if (isOfIndex(ctx, ids.object, parent, ids.child)) {
            return [];
        }
        const own = statisticsSteps(ctx, ids.object, parent, ids.child);
        return own.length || ctx.isIncomplete ? own : undefined;
    },
    drop: {
        ...dropBy("STATISTICS", () => "", false),
        reads: statisticsReads,
        sql: (ctx, { ids, parent, ref }) =>
            isOfIndex(ctx, ids.object, parent, ids.child)
                ? []
                : [`DROP STATISTICS ${parent}.${quote(ref.name)}`],
        exists: ({ parent, ref }) =>
            `SELECT * FROM sys.stats WHERE object_id = OBJECT_ID(${literal(parent)}) AND name = ${literal(ref.name)}`,
    },
};
