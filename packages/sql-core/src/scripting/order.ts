/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { AnyQuery, CatalogRows, defineQuery, number, text, viewOf } from "./catalog";
import { Context, Step, Target } from "./context";
import { literal, quote } from "./format";
import { rankOf } from "./kinds";
import { principals } from "./kinds/principals";
import { foreignKeys } from "./table/constraints";
import { tables } from "./table/table";
import { ScriptNote } from "./types";

/** What the modules and computed columns use. */
const dependencies = defineQuery({
    from: "sql_expression_dependencies ed",
    columns: { from: number("ed.referencing_id"), to: number("ed.referenced_id") },
    where: [
        "{object:ed.referencing_id}",
        "ed.referencing_class = 1",
        "ed.referenced_class = 1",
        "ed.referenced_id IS NOT NULL",
    ],
});
/**
 * The same from an old view, for logins that are not the owner of the database: they cannot read the
 * new one. It also has the constraints of a table. It does not have what was made after its user, but
 * CREATE does not need that either.
 */
const oldDependencies = defineQuery({
    from: "sql_dependencies sd",
    joins: [["objects o", "o.object_id = sd.object_id", "inner"]],
    columns: {
        from: number("sd.object_id"),
        to: number("sd.referenced_major_id"),
        /** The table of a check or default. */
        tableId: number("CASE WHEN o.type IN ('C', 'D') THEN o.parent_object_id END"),
        constraint: text("CASE WHEN o.type IN ('C', 'D') THEN o.name END"),
    },
    where: ["({object:sd.object_id} OR {object:o.parent_object_id})", "sd.class IN (0, 1)"],
    // It has a row for each column.
    isDistinct: true,
});
export const orderReads: readonly AnyQuery[] = [
    dependencies,
    oldDependencies,
    foreignKeys,
    tables,
    principals,
];

/** No note about the new view when the old one has the answer. */
export const orderNotes = (
    rows: CatalogRows,
    notes: readonly ScriptNote[],
): readonly ScriptNote[] =>
    rows.has(oldDependencies)
        ? notes.filter(
              (note) =>
                  note.code !== "queryFailed" || note.object !== `sys.${viewOf(dependencies)}`,
          )
        : notes;

export interface Order {
    readonly sorted: readonly Target[];
    /** For objects that need each other: the constraints to drop first. */
    readonly circles: ReadonlyMap<Target, Step>;
}

/** Puts each object after the ones that it uses. A DROP goes through the list from its end. */
export function sortTargets(ctx: Context, targets: readonly Target[], drops: boolean): Order {
    const sorted = [...targets].sort((a, b) => rankOf(a.ref.type) - rankOf(b.ref.type));
    const byId = new Map<number, Target>();
    const byPrincipal = new Map(sorted.map((target) => [target.ids.principal, target]));
    for (const target of sorted) {
        if (target.ids.object !== undefined && target.ids.child === undefined) {
            byId.set(target.ids.object, target);
        }
    }
    const circles = new Map<Target, Step>();
    const cut = (target: Target, sql: readonly string[]): void => {
        const before = circles.get(target)?.sql ?? [];
        circles.set(target, { stage: "unlink", sql: [...new Set([...before, ...sql])] });
    };
    const uses = (from: number | undefined): (number | undefined)[] =>
        [dependencies, oldDependencies].flatMap((query) =>
            ctx.rows.by(query, "from", from).map((row) => row.to),
        );
    /** CREATE writes constraints after all tables, but DROP needs the table before what they use. */
    const usedByConstraints = (target: Target, table: number): (number | undefined)[] => [
        ...ctx.rows.by(foreignKeys, "tableId", table).map((row) => row.targetId),
        ...ctx.rows.by(oldDependencies, "tableId", table).flatMap(({ constraint, to }) => {
            if (to === undefined || !byId.has(to) || !uses(to).includes(table)) {
                return [to];
            }
            // A function that reads the table goes first, without the check that calls it.
            cut(target, [dropConstraint(target, constraint)]);
            return [];
        }),
    ];
    const usedBy = (target: Target): Target[] => {
        const { object, principal } = target.ids;
        if (principal !== undefined) {
            // A role can have another role as its owner.
            const [row] = ctx.rows.by(principals, "id", principal);
            const owner = row?.ownerId === undefined ? undefined : byPrincipal.get(row.ownerId);
            return owner ? [owner] : [];
        }
        if (object === undefined || byId.get(object) !== target) {
            return [];
        }
        const ids = [
            ...uses(object),
            ...ctx.rows.by(tables, "id", object).map((row) => row.historyId),
            ...(drops ? usedByConstraints(target, object) : []),
        ];
        return ids.flatMap((id) => (id !== undefined && byId.get(id)) || []);
    };
    const result = new Set<Target>();
    const state = new Map<Target, Target[]>();
    for (const root of sorted) {
        // An own stack: a chain of thousands of views would be too deep for recursion.
        const stack = [root];
        while (stack.length) {
            const target = stack[stack.length - 1];
            let next = state.get(target);
            if (!next) {
                state.set(target, (next = usedBy(target)));
            }
            const used = next.pop();
            if (used) {
                if (!state.has(used)) {
                    stack.push(used);
                } else if (drops && !result.has(used) && used !== target) {
                    cut(target, dropKeys(ctx, target, used));
                }
                continue;
            }
            stack.pop();
            result.add(target);
        }
    }
    return { sorted: [...result], circles };
}

const dropKeys = (ctx: Context, target: Target, other: Target): string[] =>
    ctx.rows
        .by(foreignKeys, "tableId", target.ids.object)
        .filter((key) => key.targetId === other.ids.object)
        .map((key) => dropConstraint(target, key.name, "foreign_keys"));

function dropConstraint(
    { name, ref }: Target,
    constraint: string | undefined,
    view = "objects",
): string {
    const id = `OBJECT_ID(${literal(`${quote(ref.schema)}.${quote(constraint)}`)})`;
    return `IF  EXISTS (SELECT * FROM sys.${view} WHERE object_id = ${id})\nALTER TABLE ${name} DROP CONSTRAINT ${quote(constraint)}`;
}
