/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { AnyQuery, defineQuery, flag, number, text } from "../catalog";
import { Context, Step } from "../context";
import { hasProperty } from "../extras";
import { literal, qualified, quote } from "../format";

export const defaults = defineQuery({
    from: "default_constraints dc",
    joins: [
        ["columns c", "c.object_id = dc.parent_object_id AND c.column_id = dc.parent_column_id"],
    ],
    columns: {
        id: number("dc.object_id"),
        name: text("dc.name"),
        tableId: number("dc.parent_object_id"),
        columnId: number("dc.parent_column_id"),
        column: text("c.name"),
        definition: text("dc.definition"),
        isSystemNamed: flag("dc.is_system_named"),
    },
    where: ["{object:dc.parent_object_id}"],
    order: ["dc.parent_object_id", "dc.parent_column_id"],
});

export const checks = defineQuery({
    from: "check_constraints ck",
    columns: {
        id: number("ck.object_id"),
        name: text("ck.name"),
        tableId: number("ck.parent_object_id"),
        definition: text("ck.definition"),
        isDisabled: flag("ck.is_disabled"),
        isNotTrusted: flag("ck.is_not_trusted"),
        notForReplication: flag("ck.is_not_for_replication"),
        isSystemNamed: flag("ck.is_system_named"),
    },
    where: ["{object:ck.parent_object_id}"],
    order: ["ck.parent_object_id", "ck.name"],
});

export const foreignKeys = defineQuery({
    from: "foreign_keys f",
    joins: [
        ["objects r", "r.object_id = f.referenced_object_id"],
        ["schemas rs", "rs.schema_id = r.schema_id"],
    ],
    columns: {
        id: number("f.object_id"),
        name: text("f.name"),
        tableId: number("f.parent_object_id"),
        targetId: number("f.referenced_object_id"),
        target: text("r.name"),
        targetSchema: text("rs.name"),
        onDelete: text("f.delete_referential_action_desc"),
        onUpdate: text("f.update_referential_action_desc"),
        isDisabled: flag("f.is_disabled"),
        isNotTrusted: flag("f.is_not_trusted"),
        notForReplication: flag("f.is_not_for_replication"),
        isSystemNamed: flag("f.is_system_named"),
    },
    where: ["{object:f.parent_object_id}"],
    order: ["f.parent_object_id", "f.name"],
});

const foreignKeyColumns = defineQuery({
    from: "foreign_key_columns fc",
    joins: [
        ["columns pc", "pc.object_id = fc.parent_object_id AND pc.column_id = fc.parent_column_id"],
        [
            "columns rc",
            "rc.object_id = fc.referenced_object_id AND rc.column_id = fc.referenced_column_id",
        ],
    ],
    columns: {
        keyId: number("fc.constraint_object_id"),
        column: text("pc.name"),
        target: text("rc.name"),
    },
    where: ["{object:fc.parent_object_id}"],
    order: ["fc.constraint_object_id", "fc.constraint_column_id"],
});
export const foreignKeyReads: readonly AnyQuery[] = [foreignKeys, foreignKeyColumns];

const edgeConstraints = defineQuery({
    from: "edge_constraints e",
    joins: [
        ["edge_constraint_clauses ec", "ec.object_id = e.object_id", "inner"],
        ["objects a", "a.object_id = ec.from_object_id"],
        ["schemas sa", "sa.schema_id = a.schema_id"],
        ["objects b", "b.object_id = ec.to_object_id"],
        ["schemas sb", "sb.schema_id = b.schema_id"],
    ],
    columns: {
        id: number("e.object_id"),
        name: text("e.name"),
        tableId: number("e.parent_object_id"),
        isSystemNamed: flag("e.is_system_named"),
        onDelete: text("e.delete_referential_action_desc"),
        fromName: text("a.name"),
        fromSchema: text("sa.name"),
        toName: text("b.name"),
        toSchema: text("sb.name"),
    },
    where: ["{object:e.parent_object_id}"],
    order: ["e.parent_object_id", "e.name", "ec.clause_number"],
});
export const edgeReads: readonly AnyQuery[] = [edgeConstraints];

/** The writers give the constraints of a table, or only the one with the ID. */
type ConstraintWriter = (
    ctx: Context,
    tableId: number | undefined,
    table: string,
    only?: number,
) => Step[];

interface Constraint {
    readonly id?: number;
    readonly name?: string;
    readonly isSystemNamed?: boolean;
    readonly isDisabled?: boolean;
}

/** The server knows a disabled constraint by its name only, so that name must be in the script. */
const hasName = (ctx: Context, row: Constraint, only?: number): boolean =>
    only !== undefined ||
    ctx.namesConstraint(row.isSystemNamed) ||
    !!row.isDisabled ||
    hasProperty(ctx, row.id);
const added = (ctx: Context, row: Constraint, only?: number): string =>
    hasName(ctx, row, only) ? ` CONSTRAINT ${quote(row.name)} ` : " ";

const constraintExists = (row: Constraint, table: string): string =>
    `SELECT * FROM sys.objects WHERE name = ${literal(row.name)} AND parent_object_id = OBJECT_ID(${literal(table)})`;

/** `CHECK CONSTRAINT` or `NOCHECK CONSTRAINT`. An unnamed constraint is on after it is added. */
const constraintState = (ctx: Context, row: Constraint, table: string, only?: number): string[] =>
    hasName(ctx, row, only)
        ? [
              `ALTER TABLE ${table} ${row.isDisabled ? "NOCHECK" : "CHECK"} CONSTRAINT ${quote(row.name)}`,
          ]
        : [];

function hidden(ctx: Context, row: Constraint, table: string): Step[] {
    ctx.note({ code: "noPermission", object: `${quote(row.name)} ON ${table}` });
    return [];
}

export const defaultSteps: ConstraintWriter = (ctx, tableId, table, only) =>
    ctx.rows
        .by(defaults, "tableId", tableId)
        .filter((row) => only === undefined || row.id === only)
        .flatMap((row) =>
            row.definition === undefined
                ? hidden(ctx, row, table)
                : [
                      {
                          stage: "constraint",
                          exists: `SELECT * FROM sys.default_constraints WHERE parent_object_id = OBJECT_ID(${literal(table)}) AND COL_NAME(parent_object_id, parent_column_id) = ${literal(row.column)}`,
                          sql: [
                              `ALTER TABLE ${table} ADD ${added(ctx, row, only)}${hasName(ctx, row, only) ? " " : ""}DEFAULT ${row.definition} FOR ${quote(row.column)}`,
                          ],
                      },
                  ],
        );

export const checkSteps: ConstraintWriter = (ctx, tableId, table, only) =>
    ctx.rows
        .by(checks, "tableId", tableId)
        .filter((row) => only === undefined || row.id === only)
        .flatMap((row) =>
            row.definition === undefined
                ? hidden(ctx, row, table)
                : [
                      {
                          stage: "constraint",
                          exists: constraintExists(row, table),
                          repeats: !hasName(ctx, row, only),
                          sql: [
                              `ALTER TABLE ${table}  WITH ${row.isNotTrusted ? "NOCHECK" : "CHECK"} ADD ${added(ctx, row, only)}CHECK ` +
                                  `${row.notForReplication ? "NOT FOR REPLICATION" : ""} (${row.definition})`,
                              ...constraintState(ctx, row, table, only),
                          ],
                      },
                  ],
        );

const actions: Record<string, string> = {
    CASCADE: "CASCADE",
    SET_NULL: "SET NULL",
    SET_DEFAULT: "SET DEFAULT",
};

export const foreignKeySteps: ConstraintWriter = (ctx, tableId, table, only) =>
    ctx.rows
        .by(foreignKeys, "tableId", tableId)
        .filter((row) => only === undefined || row.id === only)
        .flatMap((row) => {
            const pairs = ctx.rows.by(foreignKeyColumns, "keyId", row.id);
            if (
                row.target === undefined ||
                pairs.length === 0 ||
                pairs.some((pair) => pair.column === undefined || pair.target === undefined)
            ) {
                return hidden(ctx, row, table);
            }
            const enforced = !ctx.dialect.keysNotEnforced;
            const onDelete = actions[row.onDelete ?? ""];
            const onUpdate = actions[row.onUpdate ?? ""];
            const trust = enforced ? `  WITH ${row.isNotTrusted ? "NOCHECK" : "CHECK"}` : "";
            return [
                {
                    stage: "constraint",
                    exists: constraintExists(row, table),
                    repeats: !hasName(ctx, row, only),
                    sql: [
                        `ALTER TABLE ${table}${trust} ADD ${added(ctx, row, only)}FOREIGN KEY(${pairs.map((pair) => quote(pair.column)).join(", ")})\n` +
                            `REFERENCES ${qualified(row.targetSchema, row.target)} (${pairs.map((pair) => quote(pair.target)).join(", ")})` +
                            (onUpdate ? `\nON UPDATE ${onUpdate}` : "") +
                            (onDelete ? `\nON DELETE ${onDelete}` : "") +
                            (row.notForReplication ? "\nNOT FOR REPLICATION " : "") +
                            (enforced ? "" : " NOT ENFORCED"),
                        ...(enforced ? constraintState(ctx, row, table, only) : []),
                    ],
                },
            ];
        });

export function edgeConstraintSteps(
    ctx: Context,
    tableId: number | undefined,
    table: string,
): Step[] {
    const rows = ctx.rows.by(edgeConstraints, "tableId", tableId);
    return [...new Set(rows.map((row) => row.id))].flatMap((id) => {
        const clauses = rows.filter((row) => row.id === id);
        const [first] = clauses;
        if (clauses.some((row) => row.fromName === undefined || row.toName === undefined)) {
            return hidden(ctx, first, table);
        }
        const pairs = clauses.map(
            (row) =>
                `${qualified(row.fromSchema, row.fromName)} To ${qualified(row.toSchema, row.toName)}`,
        );
        const name = hasName(ctx, first) ? `CONSTRAINT ${quote(first.name)} ` : "";
        return [
            {
                stage: "constraint",
                exists: constraintExists(first, table),
                repeats: !hasName(ctx, first),
                sql: [
                    `ALTER TABLE ${table} ADD ${name}CONNECTION (${pairs.join(",")})${first.onDelete === "CASCADE" ? " ON DELETE CASCADE" : ""}`,
                ],
            },
        ];
    });
}
