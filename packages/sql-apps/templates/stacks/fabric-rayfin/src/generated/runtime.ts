// SQL Apps runtime for the generated API clients of a Fabric (Rayfin) app. Maintained by SQL Apps:
// do not edit. It has the same API as the runtime of React + Data API builder apps, so the
// generated screens and the layout kit work on both. Use the clients in generated/api.ts, e.g.:
//   const rows = await todoApi.list({ filter: "isCompleted eq false", orderBy: "createdAt desc" });
//
// - Data calls go through the Rayfin client and wait while a paused database wakes (withWake).
// - `filter` takes simple OData: `Column op value` (op: eq, ne, gt, ge, lt, le; value: 'text',
//   a number, true, false, null, or a date) and contains / startswith / endswith(Column, 'text'),
//   all joined by `and` or all by `or`. Other filters (not, parentheses, and with or) throw an
//   ApiError: read the rows and filter them in your code instead.
// - A new row of an entity with a `user_id` owner column gets the signed-in user's id.
// - Date and time values are local times without a zone ("2026-12-03T14:30:00"), as forms use them.
// - With a localhost backend (local development), rows are kept in memory, like the template's
//   sample (services/todos.ts), so screens work without a database.

import { getRayfinClient, isLocalBackend } from "../services/rayfinClient";
import { withWake } from "../services/wake";

export type FieldKind =
    | "integer"
    | "decimal"
    | "boolean"
    | "date"
    | "datetime"
    | "time"
    | "guid"
    | "text"
    | "longtext";

export interface FieldMeta {
    /** The column name, as the API returns it. */
    name: string;
    /** The label for screens, e.g. "Reorder level". */
    label: string;
    kind: FieldKind;
    /** A new row needs a value. */
    required: boolean;
    /** The column can be empty (NULL). */
    nullable?: boolean;
    /** The database or the runtime sets the value: screens never send it. */
    readOnly?: boolean;
    /** Part of the primary key. */
    key?: boolean;
    /** The entity this column refers to (foreign key). */
    references?: string;
    maxLength?: number;
}

export interface EntityMeta {
    /** The entity name in the API. */
    name: string;
    label: string;
    /** The REST path, e.g. "/Items". Rayfin apps do not use it. */
    path: string;
    /** The primary key columns. Rayfin entities have one: `id`. */
    keys: string[];
    /** The column that names a row, for example in drop-down lists. */
    display: string;
    fields: FieldMeta[];
}

export type Row = Record<string, unknown>;

/** A primary key value, or the values of a key with more than one column. */
export type KeyValue = string | number | Record<string, string | number>;

export interface ListOptions {
    /** A simple OData filter, e.g. "Status eq 'Open' and Quantity lt 10" (see the top of this file). */
    filter?: string;
    /** An OData order, e.g. "Name" or "CreatedAt desc". */
    orderBy?: string;
    /** At most this many rows. Without it, all rows are read, page by page. */
    first?: number;
}

export interface EntityClient<TRow, TInput> {
    readonly meta: EntityMeta;
    list(options?: ListOptions): Promise<TRow[]>;
    get(key: KeyValue): Promise<TRow | undefined>;
    create(input: TInput): Promise<TRow>;
    update(key: KeyValue, changes: Partial<TInput>): Promise<TRow>;
    remove(key: KeyValue): Promise<void>;
}

/**
 * An API call that failed, with the message from the API when it sent one. The status is the HTTP
 * status, or 0 when the call failed without one (a GraphQL error or a network error).
 */
export class ApiError extends Error {
    constructor(
        message: string,
        readonly status: number,
    ) {
        super(message);
    }
}

/** The key of a row, to pass to get, update, and remove. */
export function keyOf(meta: EntityMeta, row: Row): KeyValue {
    if (meta.keys.length === 1) {
        return row[meta.keys[0]] as string | number;
    }
    return Object.fromEntries(meta.keys.map((k) => [k, row[k] as string | number]));
}

/** The owner column of entities with a per-user row policy (see rayfin/data/Todo.ts). */
const OWNER_FIELD = "user_id";
/** Rows per request when listing, and requests at most, as Data API builder pages them. */
const PAGE_SIZE = 100;
const MAX_PAGES = 50;

// The parts of the Rayfin entity client this runtime uses. The app's schema types the client by
// entity; these clients know the entity only by name.
type RayfinFilter = Record<string, unknown>;
interface RayfinQuery {
    where(filter: RayfinFilter): RayfinQuery;
    orderBy(order: Record<string, "asc" | "desc">): RayfinQuery;
    first(count: number): RayfinQuery;
    after(cursor: string): RayfinQuery;
    execute(): Promise<Row[]>;
    executePaginated(): Promise<{ items: Row[]; hasNextPage: boolean; endCursor?: string }>;
}
interface RayfinEntity {
    select(fields: readonly string[]): RayfinQuery;
    create(input: Row): Promise<Row>;
    update(where: { id: string }, changes: Row): Promise<Row>;
    delete(where: { id: string }): Promise<unknown>;
}

type Op = "eq" | "neq" | "gt" | "gte" | "lt" | "lte" | "contains" | "startsWith" | "endsWith";
interface Condition {
    field: FieldMeta;
    op: Op | "isNull";
    value: unknown;
}
interface Filter {
    join: "and" | "or";
    conditions: Condition[];
}
interface Order {
    field: FieldMeta;
    desc: boolean;
}

const OPS: Record<string, Op> = {
    eq: "eq",
    ne: "neq",
    gt: "gt",
    ge: "gte",
    lt: "lt",
    le: "lte",
    contains: "contains",
    startswith: "startsWith",
    endswith: "endsWith",
};
const COMPARISON = /^(\w+)\s+(eq|ne|gt|ge|lt|le)\s+('(?:[^']|'')*'|[^\s()']+)\s*/i;
const TEXT_FUNCTION = /^(contains|startswith|endswith)\(\s*(\w+)\s*,\s*('(?:[^']|'')*')\s*\)\s*/i;
const JOIN = /^(and|or)\s+/i;

function fieldOf(meta: EntityMeta, name: string): FieldMeta {
    const field =
        meta.fields.find((f) => f.name === name) ??
        meta.fields.find((f) => f.name.toLowerCase() === name.toLowerCase());
    if (!field) {
        throw new ApiError(`${meta.label} has no column named ${name}.`, 400);
    }
    return field;
}

function unsupportedFilter(meta: EntityMeta, filter: string): ApiError {
    return new ApiError(
        `Loading ${meta.label} failed: the filter "${filter}" is not supported here. Use conditions like "Column eq 'value'", all joined by "and" or all by "or", or filter the rows in your code.`,
        400,
    );
}

/** An OData literal as a value of the field's kind. */
function literal(meta: EntityMeta, field: FieldMeta, token: string, filter: string): unknown {
    const quoted = token.startsWith("'");
    const text = quoted ? token.slice(1, -1).replace(/''/g, "'") : token;
    if (!quoted && text.toLowerCase() === "null") {
        return null;
    }
    switch (field.kind) {
        case "integer":
        case "decimal": {
            const value = Number(text);
            if (text.trim() === "" || Number.isNaN(value)) {
                throw unsupportedFilter(meta, filter);
            }
            return value;
        }
        case "boolean":
            if (!/^(true|false|1|0)$/i.test(text)) {
                throw unsupportedFilter(meta, filter);
            }
            return /^(true|1)$/i.test(text);
        default:
            return text;
    }
}

function parseFilter(meta: EntityMeta, filter: string | undefined): Filter | undefined {
    const source = filter?.trim() ?? "";
    if (!source) {
        return undefined;
    }
    const conditions: Condition[] = [];
    let join: "and" | "or" | undefined;
    let rest = source;
    for (;;) {
        const comparison = COMPARISON.exec(rest);
        const textFunction = comparison ? null : TEXT_FUNCTION.exec(rest);
        if (comparison) {
            const field = fieldOf(meta, comparison[1]);
            const op = OPS[comparison[2].toLowerCase()];
            const value = literal(meta, field, comparison[3], source);
            if (value === null) {
                if (op !== "eq" && op !== "neq") {
                    throw unsupportedFilter(meta, source);
                }
                conditions.push({ field, op: "isNull", value: op === "eq" });
            } else {
                conditions.push({ field, op, value });
            }
            rest = rest.slice(comparison[0].length);
        } else if (textFunction) {
            const field = fieldOf(meta, textFunction[2]);
            const value = textFunction[3].slice(1, -1).replace(/''/g, "'");
            conditions.push({ field, op: OPS[textFunction[1].toLowerCase()], value });
            rest = rest.slice(textFunction[0].length);
        } else {
            throw unsupportedFilter(meta, source);
        }
        if (!rest) {
            break;
        }
        const next = JOIN.exec(rest);
        const nextJoin = next?.[1].toLowerCase() as "and" | "or" | undefined;
        if (!next || (join && join !== nextJoin)) {
            throw unsupportedFilter(meta, source);
        }
        join = nextJoin;
        rest = rest.slice(next[0].length);
    }
    return { join: join ?? "and", conditions };
}

function parseOrder(meta: EntityMeta, orderBy: string | undefined): Order[] {
    if (!orderBy?.trim()) {
        return [];
    }
    return orderBy.split(",").map((part) => {
        const match = /^\s*(\w+)(?:\s+(asc|desc))?\s*$/i.exec(part);
        if (!match) {
            throw new ApiError(
                `Loading ${meta.label} failed: use an order like "Name" or "CreatedAt desc", not "${part.trim()}".`,
                400,
            );
        }
        return { field: fieldOf(meta, match[1]), desc: match[2]?.toLowerCase() === "desc" };
    });
}

const isDateTime = (field: FieldMeta) => field.kind === "datetime";

function pad(value: number): string {
    return String(value).padStart(2, "0");
}

/** A date as a local time without a zone, as datetime-local inputs use it. */
function localDateTime(date: Date): string {
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

/** A time from a form or a filter: without a zone it is local, and a date alone is local midnight. */
function parseLocal(value: string): Date | undefined {
    const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00` : value);
    return Number.isNaN(date.getTime()) ? undefined : date;
}

/** A value as Rayfin takes it: a date and time is sent as a Date (UTC on the wire). */
function toWire(field: FieldMeta, value: unknown): unknown {
    if (!isDateTime(field) || typeof value !== "string") {
        return value;
    }
    return parseLocal(value) ?? value;
}

/**
 * A row as screens read it: dates and times as local times. Rayfin writes UTC, so a value without
 * a zone is UTC.
 */
function fromWire(meta: EntityMeta, row: Row): Row {
    const out: Row = { ...row };
    for (const field of meta.fields) {
        const value = out[field.name];
        if (!isDateTime(field) || value === null || value === undefined) {
            continue;
        }
        const date =
            value instanceof Date
                ? value
                : typeof value === "string" && /T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(value)
                  ? new Date(`${value}Z`)
                  : new Date(String(value));
        if (!Number.isNaN(date.getTime())) {
            out[field.name] = localDateTime(date);
        }
    }
    return out;
}

/**
 * Only the columns Rayfin accepts: no columns it or the runtime sets, and no key on update. An
 * empty value clears a column that can be empty, and is left out otherwise, so the default applies.
 */
function inputValues(meta: EntityMeta, values: Row, update: boolean): Row {
    const out: Row = {};
    for (const field of meta.fields) {
        if (field.readOnly || (update && field.key) || !(field.name in values)) {
            continue;
        }
        const value = values[field.name];
        const empty = value === "" || value === null || value === undefined;
        if (empty && !field.nullable) {
            continue;
        }
        out[field.name] = empty ? null : toWire(field, value);
    }
    return out;
}

/** The signed-in user's id, for the owner column of a new row. */
function currentUserId(meta: EntityMeta): string {
    const session = getRayfinClient().auth.getSession();
    if (!session.isAuthenticated || !session.user) {
        throw new ApiError(`Adding a row to ${meta.label} failed: sign in first.`, 401);
    }
    return session.user.id;
}

function idOf(meta: EntityMeta, key: KeyValue): string {
    const name = meta.keys[0];
    const value = typeof key === "object" ? key[name] : key;
    if (value === undefined || value === null || value === "") {
        throw new Error(`The key ${name} of ${meta.label} is missing.`);
    }
    return String(value);
}

function compareValues(field: FieldMeta, a: unknown, b: unknown): number {
    if (a === null || a === undefined || b === null || b === undefined) {
        return (a === null || a === undefined ? 0 : 1) - (b === null || b === undefined ? 0 : 1);
    }
    if (field.kind === "date" || field.kind === "datetime") {
        const x = parseLocal(String(a));
        const y = parseLocal(String(b));
        if (x && y) {
            return x.getTime() - y.getTime();
        }
    }
    if (typeof a === "number" || typeof a === "boolean") {
        return Number(a) - Number(b);
    }
    const x = String(a);
    const y = String(b);
    return x < y ? -1 : x > y ? 1 : 0;
}

function matches(row: Row, filter: Filter | undefined): boolean {
    if (!filter) {
        return true;
    }
    const test = ({ field, op, value }: Condition): boolean => {
        const actual = row[field.name];
        const missing = actual === null || actual === undefined;
        if (op === "isNull") {
            return missing === value;
        }
        if (missing) {
            return false;
        }
        const text = String(actual).toLowerCase();
        const wanted = String(value).toLowerCase();
        const diff = () => compareValues(field, actual, value);
        switch (op) {
            case "contains":
                return text.includes(wanted);
            case "startsWith":
                return text.startsWith(wanted);
            case "endsWith":
                return text.endsWith(wanted);
            case "eq":
                return diff() === 0;
            case "neq":
                return diff() !== 0;
            case "gt":
                return diff() > 0;
            case "gte":
                return diff() >= 0;
            case "lt":
                return diff() < 0;
            case "lte":
                return diff() <= 0;
        }
    };
    return filter.join === "or" ? filter.conditions.some(test) : filter.conditions.every(test);
}

function rayfinWhere(filter: Filter): RayfinFilter {
    const parts = filter.conditions.map(({ field, op, value }) => ({
        [field.name]: { [op]: op === "isNull" ? value : toWire(field, value) },
    }));
    return parts.length === 1 ? parts[0] : { [filter.join]: parts };
}

function apiError(err: unknown, action: string): ApiError {
    if (err instanceof ApiError) {
        return err;
    }
    const status = (err as { status?: unknown } | null)?.status;
    const detail = (err instanceof Error ? err.message : String(err))
        .replace(/^GraphQL errors:\s*/, "")
        .trim();
    return new ApiError(
        detail ? `${action} failed: ${detail}` : `${action} failed.`,
        typeof status === "number" ? status : 0,
    );
}

function isNotFound(err: unknown): boolean {
    return (
        (err as { status?: unknown } | null)?.status === 404 ||
        /not found/i.test(err instanceof Error ? err.message : String(err))
    );
}

/** Runs a data call, waiting while the database wakes, and reports a failure as an ApiError. */
async function call<T>(kind: "read" | "write", action: string, run: () => Promise<T>): Promise<T> {
    try {
        return await withWake(kind, run);
    } catch (err) {
        throw apiError(err, action);
    }
}

function rayfinEntity(meta: EntityMeta): RayfinEntity {
    const data = getRayfinClient().data as unknown as Record<string, RayfinEntity | undefined>;
    const entity = data[meta.name];
    if (!entity) {
        throw new ApiError(`The Rayfin client has no entity named ${meta.name}.`, 0);
    }
    return entity;
}

/** Local development: rows by entity name, in memory. */
const memory = new Map<string, Row[]>();

function memoryRows(meta: EntityMeta): Row[] {
    let rows = memory.get(meta.name);
    if (!rows) {
        rows = [];
        memory.set(meta.name, rows);
    }
    return rows;
}

function sortRows(rows: Row[], order: Order[]): void {
    rows.sort((a, b) => {
        for (const { field, desc } of order) {
            const diff = compareValues(field, a[field.name], b[field.name]);
            if (diff !== 0) {
                return desc ? -diff : diff;
            }
        }
        return 0;
    });
}

export function entityClient<TRow, TInput>(meta: EntityMeta): EntityClient<TRow, TInput> {
    const keyName = meta.keys[0];
    const fields = meta.fields.map((f) => f.name);
    const hasOwner = meta.fields.some((f) => f.name === OWNER_FIELD);

    const readRow = async (id: string, action: string): Promise<Row | undefined> => {
        const entity = rayfinEntity(meta);
        // findById selects only the key, so select every column of the row.
        const rows = await call("read", action, () =>
            entity
                .select(fields)
                .where({ [keyName]: { eq: id } })
                .first(1)
                .execute(),
        );
        return rows[0] ? fromWire(meta, rows[0]) : undefined;
    };
    // A write returns only the columns it sent: read the row for the values Rayfin set. The write
    // is done, so a failed read returns what the write returned.
    const readBack = async (id: string, written: Row): Promise<Row> =>
        (await readRow(id, `Loading a row of ${meta.label}`).catch(() => undefined)) ??
        fromWire(meta, written);

    return {
        meta,
        async list(options: ListOptions = {}) {
            const filter = parseFilter(meta, options.filter);
            const order = parseOrder(meta, options.orderBy);
            const limit = options.first && options.first > 0 ? options.first : undefined;
            if (isLocalBackend()) {
                const rows = memoryRows(meta).filter((row) => matches(row, filter));
                sortRows(rows, order);
                return (limit ? rows.slice(0, limit) : rows).map((row) => ({ ...row }) as TRow);
            }
            const entity = rayfinEntity(meta);
            const where = filter ? rayfinWhere(filter) : undefined;
            const orderBy = order.length
                ? Object.fromEntries(
                      order.map((o) => [
                          o.field.name,
                          o.desc ? ("desc" as const) : ("asc" as const),
                      ]),
                  )
                : undefined;
            const rows: Row[] = [];
            let cursor: string | undefined;
            for (let page = 0; page < MAX_PAGES; page++) {
                const after = cursor;
                const size = limit ? Math.min(limit - rows.length, PAGE_SIZE) : PAGE_SIZE;
                const result = await call("read", `Loading ${meta.label}`, () => {
                    let query = entity.select(fields);
                    if (where) {
                        query = query.where(where);
                    }
                    if (orderBy) {
                        query = query.orderBy(orderBy);
                    }
                    query = query.first(size);
                    if (after) {
                        query = query.after(after);
                    }
                    return query.executePaginated();
                });
                rows.push(...result.items.map((row) => fromWire(meta, row)));
                if (!result.hasNextPage || !result.endCursor || (limit && rows.length >= limit)) {
                    break;
                }
                cursor = result.endCursor;
            }
            return rows as TRow[];
        },
        async get(key: KeyValue) {
            const id = idOf(meta, key);
            if (isLocalBackend()) {
                const row = memoryRows(meta).find((r) => String(r[keyName]) === id);
                return row ? ({ ...row } as TRow) : undefined;
            }
            return (await readRow(id, `Loading a row of ${meta.label}`)) as TRow | undefined;
        },
        async create(input: TInput) {
            const given = input as Row;
            const values = inputValues(meta, given, false);
            if (isLocalBackend()) {
                let owner = "local-dev-user";
                try {
                    owner = currentUserId(meta);
                } catch {
                    // Not signed in to the local backend: rows still work in memory.
                }
                const row: Row = Object.fromEntries(fields.map((f) => [f, null]));
                Object.assign(row, fromWire(meta, values), { [keyName]: crypto.randomUUID() });
                if (hasOwner) {
                    row[OWNER_FIELD] = given[OWNER_FIELD] || owner;
                }
                memoryRows(meta).push(row);
                return { ...row } as TRow;
            }
            if (hasOwner) {
                // The row policy shows each user the rows they own.
                values[OWNER_FIELD] = given[OWNER_FIELD] || currentUserId(meta);
            }
            const entity = rayfinEntity(meta);
            const created = await call("write", `Adding a row to ${meta.label}`, () =>
                entity.create(values),
            );
            return (await readBack(String(created[keyName]), created)) as TRow;
        },
        async update(key: KeyValue, changes: Partial<TInput>) {
            const id = idOf(meta, key);
            const values = inputValues(meta, changes as Row, true);
            if (isLocalBackend()) {
                const row = memoryRows(meta).find((r) => String(r[keyName]) === id);
                if (!row) {
                    throw new ApiError(
                        `Saving a row of ${meta.label} failed: the row was not found.`,
                        404,
                    );
                }
                Object.assign(row, fromWire(meta, values));
                return { ...row } as TRow;
            }
            const entity = rayfinEntity(meta);
            if (Object.keys(values).length === 0) {
                const row = await readRow(id, `Loading a row of ${meta.label}`);
                if (!row) {
                    throw new ApiError(
                        `Saving a row of ${meta.label} failed: the row was not found.`,
                        404,
                    );
                }
                return row as TRow;
            }
            const updated = await call("write", `Saving a row of ${meta.label}`, () =>
                entity.update({ id }, values),
            );
            return (await readBack(id, updated)) as TRow;
        },
        async remove(key: KeyValue) {
            const id = idOf(meta, key);
            if (isLocalBackend()) {
                memory.set(
                    meta.name,
                    memoryRows(meta).filter((r) => String(r[keyName]) !== id),
                );
                return;
            }
            const entity = rayfinEntity(meta);
            try {
                await withWake("write", () => entity.delete({ id }));
            } catch (err) {
                // Already gone: the row is not there either way.
                if (!isNotFound(err)) {
                    throw apiError(err, `Deleting a row of ${meta.label}`);
                }
            }
        },
    };
}
