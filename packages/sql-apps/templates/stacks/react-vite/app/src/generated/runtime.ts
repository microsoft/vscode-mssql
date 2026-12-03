// SQL Apps runtime for the generated API clients. Maintained by SQL Apps: do not edit.
// Use the clients in generated/api.ts, for example:
//   const rows = await itemsApi.list({ filter: "ReorderLevel gt 0", orderBy: "Name" });

import { apiFetch } from "../api";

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
    /** The database sets the value: it is never sent to the API. */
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
    /** The REST path, e.g. "/Items". */
    path: string;
    /** The primary key columns. */
    keys: string[];
    /** The column that names a row, for example in drop-down lists. */
    display: string;
    fields: FieldMeta[];
}

export type Row = Record<string, unknown>;

/** A primary key value, or the values of a key with more than one column. */
export type KeyValue = string | number | Record<string, string | number>;

export interface ListOptions {
    /** An OData filter, e.g. "WarehouseId eq 3 and Quantity lt 10". */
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

/** An API call that failed, with the message from the API when it sent one. */
export class ApiError extends Error {
    constructor(
        message: string,
        readonly status: number,
    ) {
        super(message);
    }
}

async function apiError(res: Response, action: string): Promise<ApiError> {
    let detail = "";
    try {
        const body = (await res.json()) as { error?: { message?: string } };
        detail = body.error?.message ?? "";
    } catch {
        // The body is not JSON.
    }
    return new ApiError(
        detail ? `${action} failed: ${detail}` : `${action} failed (${res.status}).`,
        res.status,
    );
}

function keyPath(meta: EntityMeta, key: KeyValue): string {
    const values: Record<string, string | number> =
        typeof key === "object" ? key : { [meta.keys[0]]: key };
    return meta.keys
        .map((k) => {
            const value = values[k];
            if (value === undefined || value === null) {
                throw new Error(`The key ${k} of ${meta.label} is missing.`);
            }
            return `/${encodeURIComponent(k)}/${encodeURIComponent(String(value))}`;
        })
        .join("");
}

/** The key of a row, to pass to get, update, and remove. */
export function keyOf(meta: EntityMeta, row: Row): KeyValue {
    if (meta.keys.length === 1) {
        return row[meta.keys[0]] as string | number;
    }
    return Object.fromEntries(meta.keys.map((k) => [k, row[k] as string | number]));
}

/**
 * Only the columns the API accepts: no columns the database sets, and no keys on update. An empty
 * value clears a column that can be empty, and is left out otherwise, so the default applies.
 */
function body(meta: EntityMeta, values: Row, update: boolean): string {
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
        out[field.name] = empty ? null : value;
    }
    return JSON.stringify(out);
}

/** Pages to read at most when listing all rows. */
const MAX_PAGES = 50;

export function entityClient<TRow, TInput>(meta: EntityMeta): EntityClient<TRow, TInput> {
    const base = `/api${meta.path}`;
    const firstRow = async (res: Response): Promise<TRow> =>
        ((await res.json()) as { value?: TRow[] }).value?.[0] as TRow;
    return {
        meta,
        async list(options: ListOptions = {}) {
            const params = new URLSearchParams();
            if (options.filter) {
                params.set("$filter", options.filter);
            }
            if (options.orderBy) {
                params.set("$orderby", options.orderBy);
            }
            if (options.first) {
                params.set("$first", String(options.first));
            }
            const rows: TRow[] = [];
            let query = params.toString();
            for (let page = 0; page < MAX_PAGES; page++) {
                const res = await apiFetch(query ? `${base}?${query}` : base);
                if (!res.ok) {
                    throw await apiError(res, `Loading ${meta.label}`);
                }
                const data = (await res.json()) as { value?: TRow[]; nextLink?: string };
                rows.push(...(data.value ?? []));
                if (!data.nextLink || (options.first && rows.length >= options.first)) {
                    break;
                }
                // The next link names the API's own host: keep the path, take its query.
                query = new URL(data.nextLink, window.location.origin).search.slice(1);
            }
            return rows;
        },
        async get(key: KeyValue) {
            const res = await apiFetch(`${base}${keyPath(meta, key)}`);
            if (res.status === 404) {
                return undefined;
            }
            if (!res.ok) {
                throw await apiError(res, `Loading a row of ${meta.label}`);
            }
            return firstRow(res);
        },
        async create(input: TInput) {
            const res = await apiFetch(base, {
                method: "POST",
                body: body(meta, input as Row, false),
            });
            if (!res.ok) {
                throw await apiError(res, `Adding a row to ${meta.label}`);
            }
            return firstRow(res);
        },
        async update(key: KeyValue, changes: Partial<TInput>) {
            const res = await apiFetch(`${base}${keyPath(meta, key)}`, {
                method: "PATCH",
                body: body(meta, changes as Row, true),
            });
            if (!res.ok) {
                throw await apiError(res, `Saving a row of ${meta.label}`);
            }
            return firstRow(res);
        },
        async remove(key: KeyValue) {
            const res = await apiFetch(`${base}${keyPath(meta, key)}`, { method: "DELETE" });
            if (!res.ok && res.status !== 404) {
                throw await apiError(res, `Deleting a row of ${meta.label}`);
            }
        },
    };
}
