/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** One piece of T-SQL text: where it starts and ends. */
interface Token {
    readonly start: number;
    readonly end: number;
    readonly kind: "word" | "name" | "symbol";
}

/** The next token at or after `position`, past white space and comments. */
function nextToken(sql: string, position: number): Token | undefined {
    let at = position;
    while (at < sql.length) {
        if (/\s/.test(sql[at])) {
            at++;
        } else if (sql.startsWith("--", at)) {
            const end = sql.slice(at).search(/[\r\n]/);
            at = end < 0 ? sql.length : at + end;
        } else if (sql.startsWith("/*", at)) {
            at = endOfComment(sql, at);
        } else {
            break;
        }
    }
    if (at >= sql.length) {
        return undefined;
    }
    const first = sql[at];
    if (first === "[" || first === '"') {
        const close = first === "[" ? "]" : '"';
        let end = at + 1;
        while (end < sql.length && (sql[end] !== close || sql[end + 1] === close)) {
            end += sql[end] === close ? 2 : 1;
        }
        return { start: at, end: end + 1, kind: "name" };
    }
    const word = /^[\p{L}\p{N}_#@$]+/u.exec(sql.slice(at, at + 260))?.[0];
    return word
        ? { start: at, end: at + word.length, kind: "word" }
        : { start: at, end: at + 1, kind: "symbol" };
}

/** Comments nest in T-SQL. */
function endOfComment(sql: string, start: number): number {
    let depth = 0;
    let at = start;
    while (at < sql.length) {
        if (sql.startsWith("/*", at)) {
            depth++;
            at += 2;
        } else if (sql.startsWith("*/", at)) {
            depth--;
            at += 2;
            if (depth === 0) {
                return at;
            }
        } else {
            at++;
        }
    }
    return sql.length;
}

/** A name of one or more parts, such as `[dbo] . GetOrders`. */
function readName(sql: string, position: number): { start: number; end: number } | undefined {
    let part = nextToken(sql, position);
    if (!part || part.kind === "symbol") {
        return undefined;
    }
    const start = part.start;
    let end = part.end;
    for (;;) {
        const dot = nextToken(sql, end);
        if (!dot || sql.slice(dot.start, dot.end) !== ".") {
            return { start, end };
        }
        part = nextToken(sql, dot.end);
        if (!part || part.kind === "symbol") {
            return { start, end };
        }
        end = part.end;
    }
}

export type ModuleVerb = "CREATE" | "ALTER" | "CREATE OR ALTER";

/**
 * The definition of a module with another verb and its current name. The server keeps the text that
 * the module was created with, so after `sp_rename` the text still has the old name. Comments
 * and the layout stay as they are. Gives undefined when the text does not start as a module does.
 */
export function rewriteModule(
    definition: string,
    verb: ModuleVerb,
    name: string,
    parent?: string,
): string | undefined {
    const upper = (token: Token | undefined): string =>
        token ? definition.slice(token.start, token.end).toUpperCase() : "";
    const create = nextToken(definition, 0);
    if (!create || !["CREATE", "ALTER"].includes(upper(create))) {
        return undefined;
    }
    let verbEnd = create.end;
    let kind = nextToken(definition, verbEnd);
    if (upper(kind) === "OR" && kind) {
        const alter = nextToken(definition, kind.end);
        if (upper(alter) !== "ALTER" || !alter) {
            return undefined;
        }
        verbEnd = alter.end;
        kind = nextToken(definition, verbEnd);
    }
    // CREATE MATERIALIZED VIEW on Synapse.
    if (upper(kind) === "MATERIALIZED" && kind) {
        kind = nextToken(definition, kind.end);
    }
    if (!kind || !/^(VIEW|PROC|PROCEDURE|FUNCTION|TRIGGER|DEFAULT|RULE)$/.test(upper(kind))) {
        return undefined;
    }
    const current = readName(definition, kind.end);
    if (!current) {
        return undefined;
    }
    const edits: { start: number; end: number; text: string }[] = [];
    if (verb !== "CREATE" || verbEnd !== create.end || upper(create) !== "CREATE") {
        edits.push({ start: create.start, end: verbEnd, text: verb });
    }
    edits.push({ ...current, text: name });
    if (parent) {
        const on = nextToken(definition, current.end);
        const target = upper(on) === "ON" && on ? readName(definition, on.end) : undefined;
        if (target) {
            edits.push({ ...target, text: parent });
        }
    }
    let result = "";
    let at = 0;
    for (const edit of edits) {
        result += definition.slice(at, edit.start) + edit.text;
        at = edit.end;
    }
    return result + definition.slice(at);
}
