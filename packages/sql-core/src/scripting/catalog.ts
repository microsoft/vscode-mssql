/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import {
    SqlReadOptions,
    SqlReader,
    SqlResultSet,
    SqlValue,
    toBooleanValue,
} from "../common/sqlReader";

/** One column of a query: its SQL, and how its value is read. */
export interface Column<T> {
    readonly sql: string;
    readonly parse: (value: SqlValue) => T | undefined;
}

export const text = (sql: string): Column<string> => ({ sql, parse: String });
export const number = (sql: string): Column<number> => ({
    sql,
    parse: (value) => (Number.isFinite(Number(value)) ? Number(value) : undefined),
});
export const flag = (sql: string): Column<boolean> => ({ sql, parse: toBooleanValue });

export type Columns = Readonly<Record<string, Column<unknown>>>;

/** What a condition compares with: the ID of the object, its type, its schema, and so on. */
export type IdSpace =
    | "object"
    /** The index, statistic or constraint of the object. */
    | "child"
    | "type"
    | "schema"
    | "principal"
    | "xmlCollection"
    | "partitionFunction"
    | "partitionScheme"
    | "masterKey"
    | "encryptionKey"
    | "dataSource"
    | "fileFormat"
    /** These are on the server, not in the database. */
    | "serverPrincipal"
    | "credential"
    | "cryptographicProvider"
    | "linkedServer"
    | "endpoint"
    | "message"
    | "audit"
    | "auditSpecification"
    | "serverTrigger";
export type Ids = Partial<Record<IdSpace, number>>;

/**
 * One catalog query. Views are named without `sys.`. Servers have different catalog views: a column
 * or left join that this server does not have is left out, and its values are undefined.
 */
export interface Query<C extends Columns = Columns> {
    /** `"view alias"`. */
    readonly from: string;
    /** `[view alias, condition]`. All are left joins unless the third item is `"inner"`. */
    readonly joins?: readonly (readonly [string, string, "inner"?])[];
    readonly columns: C;
    /**
     * `{object:x}` compares x with the IDs of the requested objects. Without a view or column of a
     * condition or an inner join there is no query, because it would give the wrong rows.
     */
    readonly where: readonly string[];
    /** Conditions that only leave out rows of the system. */
    readonly skip?: readonly string[];
    readonly order?: readonly string[];
    readonly isDistinct?: boolean;
}
export type AnyQuery = Query<Columns>;
export type Row<Q> =
    Q extends Query<infer C>
        ? { readonly [K in keyof C]?: C[K] extends Column<infer T> ? T : never }
        : never;

/** Gives the query its type, so that a wrong column name does not compile. */
export const defineQuery = <const C extends Columns>(query: Query<C>): Query<C> => query;

export const viewOf = (query: AnyQuery): string => query.from.split(" ")[0];
/** All the views that a query can use. */
export const viewsOf = (query: AnyQuery): string[] =>
    [query.from, ...(query.joins ?? []).map(([join]) => join)].map((view) => view.split(" ")[0]);

/**
 * The catalog views and columns that a server has. The engine asks once per connection and writes
 * its queries with what is there, so it needs no table of versions.
 */
export class CatalogShape {
    private readonly views = new Map<string, Set<string>>();

    /** `refused`: functions that the platform has, but does not let a query call. */
    constructor(
        columns: Iterable<readonly [view: string, column: string]>,
        private readonly refused: readonly string[] = [],
    ) {
        for (const [view, column] of columns) {
            const key = view.toLowerCase();
            const known = this.views.get(key);
            if (known) {
                known.add(column.toLowerCase());
            } else {
                this.views.set(key, new Set([column.toLowerCase()]));
            }
        }
    }

    public entries(): [view: string, column: string][] {
        return [...this.views].flatMap(([view, columns]) =>
            [...columns].map((column): [string, string] => [view, column]),
        );
    }

    public get isEmpty(): boolean {
        return this.views.size === 0;
    }

    public canCall(sql: string): boolean {
        return !this.refused.some((name) => sql.includes(`${name}(`));
    }

    public hasView(view: string): boolean {
        return this.views.has(view);
    }

    public hasColumn(view: string, column: string): boolean {
        return this.views.get(view)?.has(column) ?? false;
    }
}

const reference = /\b([a-z][a-z0-9]{0,3})\.([a-z_][a-z0-9_]*)\b/g;

/** Writes `{object:x}` as a comparison with the requested objects. */
export type Compare = (space: IdSpace, expression: string) => string;

export function buildQuery(
    query: AnyQuery,
    shape: CatalogShape,
    compare: Compare,
): string | undefined {
    const [fromView, fromAlias] = query.from.split(" ");
    if (!shape.hasView(fromView)) {
        return undefined;
    }
    const joins = query.joins ?? [];
    const aliases = new Map([[fromAlias, fromView]]);
    const known = new Set([fromAlias, ...joins.map(([join]) => join.split(" ")[1])]);
    const usable = (sql: string): boolean => {
        if (!shape.canCall(sql)) {
            return false;
        }
        for (const [, alias, column] of sql.matchAll(reference)) {
            const view = aliases.get(alias);
            if (known.has(alias) && !(view && shape.hasColumn(view, column))) {
                return false;
            }
        }
        return true;
    };
    let from = `sys.${fromView} AS ${fromAlias}`;
    for (const [join, on, inner] of joins) {
        const [view, alias] = join.split(" ");
        aliases.set(alias, view);
        if (!shape.hasView(view) || !usable(on)) {
            aliases.delete(alias);
            if (inner) {
                return undefined;
            }
            continue;
        }
        from += `\n${inner ? "JOIN" : "LEFT JOIN"} sys.${view} AS ${alias} ON ${on}`;
    }
    if (!query.where.every(usable)) {
        return undefined;
    }
    const columns = Object.entries(query.columns)
        .filter(([, column]) => usable(column.sql))
        .map(([name, column]) => `${column.sql} AS [${name}]`);
    const where = [...query.where, ...(query.skip ?? []).filter(usable)].map((condition) =>
        condition.replace(/\{(\w+):([^}]+)\}/g, (_, space: IdSpace, expression: string) =>
            compare(space, expression),
        ),
    );
    const order = (query.order ?? []).filter(usable);
    return [
        `SELECT ${query.isDistinct ? "DISTINCT " : ""}${columns.join(", ")}`,
        `FROM ${from}`,
        `WHERE ${where.join(" AND ")}`,
        ...(order.length ? [`ORDER BY ${order.join(", ")}`] : []),
    ].join("\n");
}

type Parsed = Readonly<Record<string, unknown>>;

export type CatalogSets = ReadonlyMap<AnyQuery, SqlResultSet>;
interface ParsedSet {
    readonly rows: readonly Parsed[];
    /** The rows by the value of a column. */
    readonly groups: Map<string, Map<unknown, Parsed[]>>;
}

function parseSet(query: AnyQuery, set: SqlResultSet): ParsedSet {
    const parsers = set.columns.map((name) => query.columns[name]?.parse);
    const rows = set.rows.map((values) => {
        const row: Record<string, unknown> = {};
        set.columns.forEach((name, index) => {
            const value = values[index];
            if (value !== null && value !== undefined) {
                row[name] = parsers[index]?.(value);
            }
        });
        return row;
    });
    return { rows, groups: new Map() };
}

/** The answers of the queries. */
export class CatalogRows {
    constructor(
        private readonly sets: CatalogSets = new Map(),
        private readonly parsed = new Map<AnyQuery, ParsedSet>(),
    ) {}

    /** The answers of these queries only. What is parsed already stays so. */
    public only(queries: readonly AnyQuery[]): CatalogRows {
        const sets = new Map<AnyQuery, SqlResultSet>();
        for (const query of queries) {
            const set = this.sets.get(query);
            if (set) {
                sets.set(query, set);
            }
        }
        return new CatalogRows(sets, this.parsed);
    }

    /** False when the server does not have the view, or refused the query. */
    public has(query: AnyQuery): boolean {
        return this.sets.has(query);
    }

    public all<C extends Columns>(query: Query<C>): readonly Row<Query<C>>[] {
        return (this.parse(query)?.rows ?? []) as readonly Row<Query<C>>[];
    }

    /** The rows of a query that have this value in the column. */
    public by<C extends Columns>(
        query: Query<C>,
        column: keyof C & string,
        value: unknown,
    ): readonly Row<Query<C>>[] {
        const set = this.parse(query);
        if (!set) {
            return [];
        }
        let group = set.groups.get(column);
        if (!group) {
            set.groups.set(column, (group = new Map()));
            for (const row of set.rows) {
                const rows = group.get(row[column]);
                if (rows) {
                    rows.push(row);
                } else {
                    group.set(row[column], [row]);
                }
            }
        }
        return (group.get(value) ?? []) as unknown as readonly Row<Query<C>>[];
    }

    private parse(query: AnyQuery): ParsedSet | undefined {
        const set = this.sets.get(query);
        if (!set) {
            return undefined;
        }
        let result = this.parsed.get(query);
        if (!result) {
            this.parsed.set(query, (result = parseSet(query, set)));
        }
        return result;
    }
}

/** The error number of a lock that another session did not release in time. */
export const lockTimeoutError = 1222;

/** Errors that say nothing about the query: the same query can work a moment later. */
const passingErrors = new Set([
    lockTimeoutError,
    601,
    615,
    701,
    1204,
    1205,
    3960,
    3961,
    4060,
    4221,
    8645,
    8651,
    10928,
    10929,
    40143,
    40197,
    40501,
    40540,
    40613,
    49918,
    49919,
    49920,
]);

export interface PlannedQuery {
    readonly query: AnyQuery;
    readonly sql: string;
}

/** Errors that every script of this login gets: what it may not read, and what the server does not have. */
const lastingErrors = new Set([207, 208, 229, 230, 262, 297, 300, 371]);

/**
 * Runs all queries in one round trip. If the server refuses the batch, runs them one by one, so that
 * one view that the login may not read does not lose the whole script. `refused` gets those queries.
 * `isLasting` is false when the error can come from the values of this object, so others can still work.
 * Any other failure ends the script: a part that was not read must not look like a part that is not there.
 */
export async function readCatalog(
    reader: SqlReader,
    queries: readonly PlannedQuery[],
    wrap: (body: string) => string,
    refused: (query: AnyQuery, message: string, isLasting: boolean) => void,
    options?: SqlReadOptions,
): Promise<CatalogSets> {
    const result = new Map<AnyQuery, SqlResultSet>();
    if (queries.length === 0) {
        return result;
    }
    const read = async (part: readonly PlannedQuery[]): Promise<void> => {
        const sets = await reader.read(wrap(part.map((q) => `${q.sql};`).join("\n")), options);
        if (sets.length !== part.length) {
            throw new Error(`The server gave ${sets.length} results for ${part.length} queries.`);
        }
        part.forEach(({ query }, index) => result.set(query, sets[index]));
    };
    try {
        await read(queries);
        return result;
    } catch (error) {
        if (!isRefusal(error, options)) {
            throw error;
        }
    }
    let last: unknown;
    let failures = 0;
    const messages: (() => void)[] = [];
    for (const query of queries) {
        try {
            await read([query]);
        } catch (error) {
            if (!isRefusal(error, options)) {
                throw error;
            }
            failures++;
            last = error;
            const { errorNumber = 0 } = error as { errorNumber?: number };
            const message = error instanceof Error ? error.message : String(error);
            messages.push(() => refused(query.query, message, lastingErrors.has(errorNumber)));
        }
    }
    if (failures === queries.length) {
        throw last;
    }
    messages.forEach((report) => report());
    return result;
}

/** The server gives a number with each error. One without a number is about a value, not the query. */
export function isRefusal(error: unknown, options?: SqlReadOptions): boolean {
    const { kind, errorNumber } = (error ?? {}) as { kind?: string; errorNumber?: number };
    return (
        kind === "server" &&
        !options?.signal?.aborted &&
        errorNumber !== undefined &&
        !passingErrors.has(errorNumber)
    );
}
