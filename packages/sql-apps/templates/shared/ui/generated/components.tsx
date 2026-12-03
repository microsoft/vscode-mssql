// SQL Apps components for the table screens and the layout kit. Maintained by SQL Apps: do not edit.
// Your own screens can use them too, e.g. <EntityTable> over rows you filter yourself.

import { FormEvent, ReactNode, useCallback, useEffect, useState } from "react";

import "./generated.css";
import {
    EntityClient,
    EntityMeta,
    FieldMeta,
    keyOf,
    ListOptions,
    Row,
} from "./runtime";

/** A screen in the app's navigation. */
export interface ScreenEntry {
    /** Used in the address, e.g. #/low-stock. */
    id: string;
    label: string;
    render: () => ReactNode;
}

/** Every table's client and description, by entity name (see generated/api.ts). */
export interface Registry {
    metas: Record<string, EntityMeta>;
    clients: Record<string, EntityClient<Row, Row>>;
}

export function errorText(err: unknown): string {
    return err instanceof Error ? err.message : String(err);
}

/** Loads rows, and loads them again on reload(). */
export function useRows<TRow>(client: EntityClient<TRow, unknown>, options?: ListOptions) {
    const [rows, setRows] = useState<TRow[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string>();
    const filter = options?.filter;
    const orderBy = options?.orderBy;
    const first = options?.first;
    const reload = useCallback(async () => {
        setLoading(true);
        try {
            setRows(await client.list({ filter, orderBy, first }));
            setError(undefined);
        } catch (err) {
            setError(errorText(err));
        } finally {
            setLoading(false);
        }
    }, [client, filter, orderBy, first]);
    useEffect(() => {
        void reload();
    }, [reload]);
    return { rows, loading, error, reload };
}

/** For each foreign key of the entity: the referenced rows as value and label pairs. */
export type Lookups = Record<string, { value: string; label: string }[]>;

export function useLookups(meta: EntityMeta, registry: Registry): Lookups {
    const [lookups, setLookups] = useState<Lookups>({});
    useEffect(() => {
        let cancelled = false;
        const foreignKeys = meta.fields.filter((f) => f.references && registry.clients[f.references]);
        void Promise.all(
            foreignKeys.map(async (field) => {
                const target = registry.metas[field.references!];
                const rows = await registry.clients[field.references!].list().catch(() => []);
                const options = rows.map((row) => ({
                    value: String(keyOf(target, row)),
                    label: String(row[target.display] ?? keyOf(target, row)),
                }));
                return [field.name, options] as const;
            }),
        ).then((entries) => {
            if (!cancelled) {
                setLookups(Object.fromEntries(entries));
            }
        });
        return () => {
            cancelled = true;
        };
    }, [meta, registry]);
    return lookups;
}

/** A value as text, for tables and lists. */
export function formatValue(field: FieldMeta, value: unknown, lookups?: Lookups): string {
    if (value === null || value === undefined || value === "") {
        return "—";
    }
    const lookup = lookups?.[field.name]?.find((o) => o.value === String(value));
    if (lookup) {
        return lookup.label;
    }
    switch (field.kind) {
        case "boolean":
            return value ? "Yes" : "No";
        case "datetime": {
            const d = new Date(String(value));
            return d.toLocaleString(undefined, {
                month: "short",
                day: "numeric",
                year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric",
                hour: "numeric",
                minute: "2-digit",
            });
        }
        case "date": {
            const d = new Date(`${String(value).slice(0, 10)}T00:00:00`);
            return d.toLocaleDateString(undefined, {
                month: "short",
                day: "numeric",
                year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric",
            });
        }
        case "decimal":
            return Number(value).toLocaleString();
        default:
            return String(value);
    }
}

/** Fields worth showing in a table: not the database-set key. */
export function tableFields(meta: EntityMeta): FieldMeta[] {
    return meta.fields.filter((f) => !(f.key && f.readOnly) && f.kind !== "longtext");
}

export function EntityTable({
    meta,
    rows,
    lookups,
    loading,
    onEdit,
    onDelete,
}: {
    meta: EntityMeta;
    rows: Row[];
    lookups?: Lookups;
    loading?: boolean;
    onEdit?: (row: Row) => void;
    onDelete?: (row: Row) => void;
}) {
    const fields = tableFields(meta);
    if (!loading && rows.length === 0) {
        return <p className="sa-empty">No {meta.label.toLowerCase()} yet.</p>;
    }
    return (
        <div className="sa-table-wrap">
            <table className="sa-table">
                <thead>
                    <tr>
                        {fields.map((f) => (
                            <th key={f.name} scope="col">
                                {f.label}
                            </th>
                        ))}
                        {(onEdit || onDelete) && (
                            <th scope="col">
                                <span className="sa-visually-hidden">Actions</span>
                            </th>
                        )}
                    </tr>
                </thead>
                <tbody>
                    {rows.map((row) => (
                        <tr key={String(keyOf(meta, row))}>
                            {fields.map((f) => (
                                <td key={f.name} className={`sa-cell-${f.kind}`}>
                                    {formatValue(f, row[f.name], lookups)}
                                </td>
                            ))}
                            {(onEdit || onDelete) && (
                                <td className="sa-row-actions">
                                    {onEdit && (
                                        <button type="button" className="sa-link" onClick={() => onEdit(row)}>
                                            Edit
                                        </button>
                                    )}
                                    {onDelete && (
                                        <button type="button" className="sa-link sa-danger" onClick={() => onDelete(row)}>
                                            Delete
                                        </button>
                                    )}
                                </td>
                            )}
                        </tr>
                    ))}
                </tbody>
            </table>
            {loading && <p className="sa-muted">Loading…</p>}
        </div>
    );
}

function toInputValue(field: FieldMeta, value: unknown): string | boolean {
    if (field.kind === "boolean") {
        return Boolean(value);
    }
    if (value === null || value === undefined) {
        return "";
    }
    if (field.kind === "datetime") {
        return String(value).slice(0, 16);
    }
    if (field.kind === "date") {
        return String(value).slice(0, 10);
    }
    return String(value);
}

function fromInputValue(field: FieldMeta, value: string | boolean): unknown {
    if (field.kind === "boolean") {
        return Boolean(value);
    }
    if (value === "") {
        // Empty clears a column that can be empty; otherwise the API gets no value (the default).
        return field.nullable ? null : undefined;
    }
    if (field.kind === "integer" || field.kind === "decimal") {
        return Number(value);
    }
    if (field.references) {
        const asNumber = Number(value);
        return Number.isNaN(asNumber) ? value : asNumber;
    }
    return value;
}

export function EntityForm({
    meta,
    initial,
    defaults,
    lookups,
    onSubmit,
    onCancel,
}: {
    meta: EntityMeta;
    /** The row to edit; without it the form adds a row. */
    initial?: Row;
    /** For a new row: values to start with, e.g. the board column's status. */
    defaults?: Row;
    lookups?: Lookups;
    onSubmit: (values: Row) => Promise<void>;
    onCancel?: () => void;
}) {
    const fields = meta.fields.filter(
        (f) => !f.readOnly && !(initial && f.key) && f.name !== "user_id",
    );
    const start = initial ?? defaults;
    const [values, setValues] = useState<Record<string, string | boolean>>(() =>
        Object.fromEntries(fields.map((f) => [f.name, toInputValue(f, start?.[f.name])])),
    );
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string>();

    const submit = async (event: FormEvent) => {
        event.preventDefault();
        setSaving(true);
        setError(undefined);
        try {
            const out: Row = {};
            for (const f of fields) {
                out[f.name] = fromInputValue(f, values[f.name]);
            }
            await onSubmit(out);
        } catch (err) {
            setError(errorText(err));
        } finally {
            setSaving(false);
        }
    };

    return (
        <form className="sa-form" onSubmit={submit}>
            <h3>{initial ? "Edit row" : "New row"}</h3>
            <div className="sa-fields">
                {fields.map((f) => {
                    const id = `sa-${meta.name}-${f.name}`;
                    const value = values[f.name];
                    const set = (next: string | boolean) => setValues((v) => ({ ...v, [f.name]: next }));
                    const options = lookups?.[f.name];
                    let input: ReactNode;
                    if (f.kind === "boolean") {
                        input = (
                            <input id={id} type="checkbox" checked={Boolean(value)} onChange={(e) => set(e.target.checked)} />
                        );
                    } else if (options) {
                        input = (
                            <select id={id} value={String(value)} required={f.required} onChange={(e) => set(e.target.value)}>
                                <option value="">{f.required ? "Select…" : "None"}</option>
                                {options.map((o) => (
                                    <option key={o.value} value={o.value}>
                                        {o.label}
                                    </option>
                                ))}
                            </select>
                        );
                    } else if (f.kind === "longtext") {
                        input = (
                            <textarea id={id} value={String(value)} required={f.required} rows={3} onChange={(e) => set(e.target.value)} />
                        );
                    } else {
                        const type =
                            f.kind === "integer" || f.kind === "decimal"
                                ? "number"
                                : f.kind === "datetime"
                                  ? "datetime-local"
                                  : f.kind === "date" || f.kind === "time"
                                    ? f.kind
                                    : "text";
                        input = (
                            <input
                                id={id}
                                type={type}
                                step={f.kind === "decimal" ? "any" : undefined}
                                maxLength={f.maxLength}
                                value={String(value)}
                                required={f.required}
                                onChange={(e) => set(e.target.value)}
                            />
                        );
                    }
                    return (
                        <div key={f.name} className={`sa-field${f.kind === "boolean" ? " sa-field-check" : ""}`}>
                            <label htmlFor={id}>
                                {f.label}
                                {f.required && f.kind !== "boolean" && <span aria-hidden="true"> *</span>}
                            </label>
                            {input}
                        </div>
                    );
                })}
            </div>
            {error && (
                <p className="sa-error" role="alert">
                    {error}
                </p>
            )}
            <div className="sa-form-actions">
                <button type="submit" className="sa-button sa-primary" disabled={saving}>
                    {saving ? "Saving…" : "Save"}
                </button>
                {onCancel && (
                    <button type="button" className="sa-button" onClick={onCancel} disabled={saving}>
                        Cancel
                    </button>
                )}
            </div>
        </form>
    );
}

/** A table's rows with Add, Edit, and Delete. */
export function EntityScreen({ entity, registry }: { entity: string; registry: Registry }) {
    const meta = registry.metas[entity];
    const client = registry.clients[entity];
    const { rows, loading, error, reload } = useRows(client);
    const lookups = useLookups(meta, registry);
    const [editing, setEditing] = useState<Row | "new">();
    const [actionError, setActionError] = useState<string>();

    const save = async (values: Row) => {
        if (editing === "new") {
            await client.create(values);
        } else if (editing) {
            await client.update(keyOf(meta, editing), values);
        }
        setEditing(undefined);
        await reload();
    };
    const remove = async (row: Row) => {
        if (!window.confirm(`Delete this row of ${meta.label}?`)) {
            return;
        }
        try {
            setActionError(undefined);
            await client.remove(keyOf(meta, row));
            await reload();
        } catch (err) {
            setActionError(errorText(err));
        }
    };

    return (
        <section className="sa-screen" aria-labelledby={`sa-title-${entity}`}>
            <div className="sa-screen-head">
                <h2 id={`sa-title-${entity}`}>{meta.label}</h2>
                {!editing && (
                    <button type="button" className="sa-button sa-primary" onClick={() => setEditing("new")}>
                        New
                    </button>
                )}
            </div>
            {(error || actionError) && (
                <p className="sa-error" role="alert">
                    {actionError ?? error}
                </p>
            )}
            {editing && (
                <EntityForm
                    key={editing === "new" ? "new" : String(keyOf(meta, editing))}
                    meta={meta}
                    initial={editing === "new" ? undefined : editing}
                    lookups={lookups}
                    onSubmit={save}
                    onCancel={() => setEditing(undefined)}
                />
            )}
            <EntityTable
                meta={meta}
                rows={rows}
                lookups={lookups}
                loading={loading}
                onEdit={setEditing}
                onDelete={remove}
            />
        </section>
    );
}
