/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { Context, Session, Step, stages } from "./context";
import { commentText, literal, onOff } from "./format";
import { ScriptNote } from "./types";

const defaultNote: Record<ScriptNote["code"], (note: ScriptNote) => string> = {
    encrypted: (n) => `${n.object} is encrypted. The server does not give its text.`,
    noPermission: (n) =>
        `${n.object}: your login cannot read its definition. It needs ${n.detail ?? "VIEW DEFINITION"}.`,
    permissionsHidden: (n) =>
        `${n.object}: your login cannot see its owner and permissions. It needs ${n.detail ?? "VIEW DEFINITION on the database"}.`,
    clr: (n) => `${n.object} is a CLR object and is not in this script.`,
    notFound: (n) => `${n.object} was not found, or your login cannot see it.`,
    unsupported: (n) =>
        n.feature === "systemObject"
            ? `${n.object} is a part of SQL Server. You cannot create, change or drop it.`
            : `${n.object} is not in this script (${n.feature}${n.detail ? `: ${n.detail}` : ""}).`,
    queryFailed: (n) => `The server refused to read ${n.object}: ${n.detail}`,
    readOnlyEndpoint: (n) =>
        `${n.object}: this endpoint is read-only. The script only describes the table.`,
    password: (n) => `${n.object}: the password is not in the catalog. Replace <password>.`,
    createdByLedger: (n) => `${n.object} is created by its ledger table.`,
    loginUnknown: (n) =>
        `${n.object}: the server does not tell its login. Check the login name in this script.`,
    viewIndexes: (n) =>
        `ALTER VIEW drops the indexes of ${n.object}, so this script makes them again.`,
    otherIndexes: (n) =>
        `DROP of ${n.object} also drops indexes and statistics that need it, so this script makes them again.`,
    openChanges: (n) =>
        `Another session is changing this database. The script of ${n.object} can have a change that is not final.`,
    dropLeftOut: (n) =>
        `There is no DROP for ${n.object}, because this script cannot make all of it again.`,
    savedCopy: (n) =>
        `This script is from a saved copy of ${n.object} (${n.detail}). The database can be different now.`,
    needsConnection: (n) => `${n.object}: this script needs a connection to the server.`,
    roundedData: (n) =>
        `${n.object}: the server writes vectors with 8 digits, so a value can change in its last digit.`,
    maskedData: (n) =>
        `${n.object}: your login sees masked values, so this script has no data. It needs UNMASK.`,
    noRows: (n) => `${n.object} has no rows.`,
    rowLimit: (n) => `${n.object} has more rows. This script has the first ${n.detail}.`,
};

/** The notes as comments at the start of a script. */
export function notesText(ctx: Context): string {
    const describe =
        ctx.options.describeNote ?? ((note: ScriptNote) => defaultNote[note.code](note));
    return ctx.notes.map((note) => `-- ${commentText(describe(note))}\n`).join("");
}

export const batches = (statements: readonly string[]): string =>
    statements.map((sql) => `${sql}\nGO\n`).join("");

/**
 * With `ifNotExists`, a step without a check of its own runs only when the object is new, together with
 * the first step of the object.
 */
function joinUnchecked(steps: readonly Step[]): readonly Step[] {
    const [first, ...rest] = steps;
    if (!first?.exists) {
        return steps;
    }
    const unchecked = rest.filter((step) => !step.exists).flatMap((step) => step.sql);
    return [{ ...first, sql: [...first.sql, ...unchecked] }, ...rest.filter((step) => step.exists)];
}

const guarded = (step: Step): string => {
    const body = step.sql.map((sql, index) => {
        if (step.alone && index === 0) {
            return `EXEC sys.sp_executesql @statement = ${literal(sql)}`;
        }
        // DISABLE TRIGGER must be the first word of its statement, and DISABLE is not a reserved word.
        return sql.startsWith("DISABLE ") ? `;${sql}` : sql;
    });
    return `IF NOT EXISTS (${step.exists})\nBEGIN\n${body.join("\n")}\nEND`;
};

/** The steps of the objects, in an order that runs. */
export function renderSteps(ctx: Context, objects: readonly (readonly Step[])[]): string[] {
    const { ifNotExists } = ctx.options;
    const { sessionSettings } = ctx.dialect;
    const result: string[] = [];
    let current: Session | undefined;
    const use = (next: Session, always = false): void => {
        if (always || current?.ansiNulls !== next.ansiNulls) {
            result.push(`SET ANSI_NULLS ${onOff(next.ansiNulls)}`);
        }
        if (always || current?.quotedIdentifier !== next.quotedIdentifier) {
            result.push(`SET QUOTED_IDENTIFIER ${onOff(next.quotedIdentifier)}`);
        }
        current = next;
    };
    const all = ifNotExists ? objects.map(joinUnchecked) : objects;
    for (const stage of stages) {
        const ordered = stage === "drop" ? [...all].reverse() : all;
        for (const step of ordered.flat().filter((s) => s.stage === stage && s.sql.length > 0)) {
            if (sessionSettings && step.session) {
                // In a script of many objects, repeat a setting only when it changes.
                use(step.session, objects.length === 1);
            } else if (sessionSettings && current) {
                // Some statements, such as an index on a view, need both settings on.
                use({ ansiNulls: true, quotedIdentifier: true });
            }
            result.push(...(ifNotExists && step.exists ? [guarded(step)] : step.sql));
        }
    }
    return result;
}
