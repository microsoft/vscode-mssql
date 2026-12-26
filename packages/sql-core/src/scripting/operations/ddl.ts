/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { Context, Step, Target } from "../context";
import { extraReads, extraSteps } from "../extras";
import { kinds } from "../kinds";
import { Operation } from "./operation";

function createSteps(ctx: Context, target: Target): Step[] | undefined {
    const kind = kinds[target.ref.type];
    const own = kind.create(ctx, target);
    return own?.length ? [...own, ...extraSteps(ctx, kind, target)] : own;
}

function dropSteps(ctx: Context, target: Target): Step[] {
    const { drop } = kinds[target.ref.type];
    const checked = !!ctx.options.ifNotExists;
    const guard = (sql: readonly string[]): readonly string[] =>
        sql.length ? [`IF EXISTS (${drop.exists(target)})\nBEGIN\n${sql.join("\n")}\nEND`] : sql;
    const before = drop.before?.(ctx, target) ?? [];
    const native = checked && drop.hasIfExists !== false && ctx.dialect.dropIfExists;
    const sql = drop.sql(ctx, target, native ? "IF EXISTS " : "");
    return [
        { stage: "unlink", sql: checked ? guard(before) : before },
        { stage: "drop", sql: checked && !native && !drop.hasOwnCheck ? guard(sql) : sql },
    ];
}

export const create: Operation = {
    isForSystem: true,
    hasDefinition: true,
    order: "create",
    reads: (type, options) => [...kinds[type].reads(options), ...extraReads(kinds[type], options)],
    steps: createSteps,
};

export const drop: Operation = {
    order: "drop",
    reads: (type) => kinds[type].drop.reads ?? [],
    steps: dropSteps,
};

/**
 * The members of a role go before its DROP, and that can fail: the role can own a schema. Then they must
 * come back. For one object only: with more of them, all of these statements go before the first DROP.
 */
export function dropInTransaction(ctx: Context, steps: readonly Step[]): readonly Step[] {
    const before = steps.find((step) => step.stage === "unlink")?.sql ?? [];
    const drop = steps.find((step) => step.stage === "drop")?.sql ?? [];
    if (!before.length || !drop.length || ctx.dialect.roleProcedures) {
        return steps;
    }
    const lines = ["BEGIN TRANSACTION", ...before, ...drop, "COMMIT"].map((sql) => `    ${sql};`);
    const sql = `BEGIN TRY\n${lines.join("\n")}\nEND TRY\nBEGIN CATCH\n    IF @@TRANCOUNT > 0 ROLLBACK;\n    THROW;\nEND CATCH`;
    return [
        { stage: "drop", sql: [sql] },
        ...steps.filter(({ stage }) => stage !== "unlink" && stage !== "drop"),
    ];
}

/**
 * When something still uses a table, its DROP fails and the rest of the script goes on. Constraints
 * without a name would then be in the old table twice. For one object only: with more of them, the rest
 * of the script is about objects that are gone.
 */
export function stopWhenDropFails(target: Target, steps: readonly Step[]): readonly Step[] {
    if (!steps.some((step) => step.stage === "drop") || !steps.some((step) => step.repeats)) {
        return steps;
    }
    const exists = kinds[target.ref.type].drop.exists(target);
    const stop = `-- If the DROP did not work, skip the rest.\nIF EXISTS (${exists}) SET NOEXEC ON`;
    return [
        ...steps,
        { stage: "drop", sql: [stop] },
        { stage: "disableTable", sql: ["SET NOEXEC OFF"] },
    ];
}

export const dropAndCreate: Operation = {
    hasDefinition: true,
    order: "drop",
    replaces: true,
    reads: (type, options) => [
        ...(create.reads(type, options) ?? []),
        ...(kinds[type].drop.reads ?? []),
    ],
    steps: (ctx, target) => {
        const made = createSteps(ctx, target);
        if (made === undefined) {
            return undefined;
        }
        if (ctx.isIncomplete || made.length === 0) {
            // What is not in the script would be lost.
            ctx.note({ code: "dropLeftOut", object: target.name });
            return made;
        }
        return [...dropSteps(ctx, target), ...made];
    },
};

const alterBy = (verb: "ALTER" | "CREATE OR ALTER"): Operation => ({
    hasDefinition: true,
    changes: true,
    order: "create",
    reads: (type, options) => kinds[type].alter?.reads(options),
    steps: (ctx, target) => {
        if (verb !== "ALTER" && !ctx.dialect.createOrAlter) {
            ctx.note({ code: "unsupported", object: target.name, feature: "operation" });
            return [];
        }
        return kinds[target.ref.type].alter?.steps(ctx, target, verb);
    },
});
export const alter = alterBy("ALTER");
export const createOrAlter = alterBy("CREATE OR ALTER");
