// SQL Apps layout kit. Maintained by SQL Apps: do not edit.
// The Workspace view: a searchable list on the left, the chosen row on the right.

import { useEffect, useMemo, useState } from "react";

import { EntityForm, type Registry, useRows } from "../../generated/components";
import { type EntityMeta, type FieldMeta, keyOf, type KeyValue, type Row } from "../../generated/runtime";
import { dateField, secondaryFields, statusField, titleField, visibleFields } from "../fields";
import {
    Badge,
    display,
    Empty,
    Icon,
    matches,
    rowTitle,
    SearchBox,
    singular,
    type TableData,
} from "../ui";

/** Rows of another table that refer to this row, e.g. an item's checkouts. */
function RelatedList({
    registry,
    meta,
    field,
    keyValue,
}: {
    registry: Registry;
    meta: EntityMeta;
    field: FieldMeta;
    keyValue: KeyValue;
}) {
    const literal = typeof keyValue === "number" ? String(keyValue) : `'${String(keyValue).replace(/'/g, "''")}'`;
    const { rows, loading } = useRows(registry.clients[meta.name], { filter: `${field.name} eq ${literal}` });
    const title = titleField(meta);
    const status = statusField(meta);
    const date = dateField(meta);
    return (
        <section className="k-related">
            <h3>
                {meta.label}
                <span className="k-column-count">{loading ? "" : rows.length}</span>
            </h3>
            {!loading && rows.length === 0 ? (
                <p className="k-list-meta">None yet.</p>
            ) : (
                <ul className="k-feed">
                    {rows.slice(0, 6).map((row) => (
                        <li key={String(keyOf(meta, row))}>
                            <span className="k-feed-title">{rowTitle(meta, title === field ? undefined : title, row)}</span>
                            {status && <Badge value={display(status, row)} />}
                            {date && <span className="k-feed-meta">{display(date, row)}</span>}
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}

function Related({ registry, meta, row }: { registry: Registry; meta: EntityMeta; row: Row }) {
    const keyValue = keyOf(meta, row);
    if (typeof keyValue === "object") {
        return null;
    }
    const relations = Object.values(registry.metas).flatMap((m) =>
        m.fields.filter((f) => f.references === meta.name).map((field) => ({ meta: m, field })),
    );
    return (
        <>
            {relations.map(({ meta: other, field }) => (
                <RelatedList
                    key={`${other.name}.${field.name}.${String(keyValue)}`}
                    registry={registry}
                    meta={other}
                    field={field}
                    keyValue={keyValue}
                />
            ))}
        </>
    );
}

export function RecordsView({
    data,
    registry,
    query,
    adding,
    onAddingChange,
}: {
    data: TableData;
    /** For the rows of other tables that refer to the chosen row. */
    registry: Registry;
    query: string;
    /** The page header's New button asked for a new row. */
    adding: boolean;
    onAddingChange: (adding: boolean) => void;
}) {
    const { meta, rows, lookups, loading } = data;
    const title = titleField(meta);
    const status = statusField(meta);
    const date = dateField(meta);
    const extra = secondaryFields(meta, [title, status]);
    const fields = visibleFields(meta);
    const [search, setSearch] = useState("");
    const [selectedKey, setSelectedKey] = useState<string>();
    const [editing, setEditing] = useState(false);
    const mode = adding ? "new" : editing ? "edit" : "view";
    const setMode = (next: "view" | "edit" | "new") => {
        onAddingChange(next === "new");
        setEditing(next === "edit");
    };

    const shown = useMemo(
        () => rows.filter((r) => matches(r, fields, `${query} ${search}`.trim(), lookups)),
        [rows, fields, query, search, lookups],
    );
    const selected = shown.find((r) => String(keyOf(meta, r)) === selectedKey) ?? shown[0];

    useEffect(() => {
        if (mode === "view" && selected && String(keyOf(meta, selected)) !== selectedKey) {
            setSelectedKey(String(keyOf(meta, selected)));
        }
    }, [selected, selectedKey, mode, meta]);

    if (!loading && rows.length === 0 && mode !== "new") {
        return (
            <div className="k-card">
                <Empty
                    icon="inbox"
                    title={`No ${meta.label.toLowerCase()} yet`}
                    text={`Add the first ${singular(meta.label).toLowerCase()} to get started.`}
                    action={
                        <button type="button" className="k-btn k-btn-primary" onClick={() => setMode("new")}>
                            <Icon name="plus" />
                            New {singular(meta.label).toLowerCase()}
                        </button>
                    }
                />
            </div>
        );
    }

    return (
        <div className="k-records">
            <div className="k-card k-list">
                <div className="k-list-search">
                    <SearchBox value={search} onChange={setSearch} placeholder={`Search ${meta.label.toLowerCase()}`} />
                </div>
                <ul className="k-list-items" aria-label={meta.label}>
                    {loading && rows.length === 0
                        ? [0, 1, 2, 3].map((i) => (
                              <li key={i} style={{ padding: 12 }}>
                                  <div className="k-skeleton" style={{ width: "70%", marginBottom: 8 }} />
                                  <div className="k-skeleton" style={{ width: "40%" }} />
                              </li>
                          ))
                        : shown.map((row) => {
                              const key = String(keyOf(meta, row));
                              return (
                                  <li key={key}>
                                      <button
                                          type="button"
                                          className="k-list-item"
                                          aria-current={row === selected && mode !== "new" ? "true" : undefined}
                                          onClick={() => {
                                              setSelectedKey(key);
                                              setMode("view");
                                          }}>
                                          <span className="k-list-row">
                                              <span className="k-list-title">{rowTitle(meta, title, row)}</span>
                                              {status && <Badge value={display(status, row, lookups)} />}
                                          </span>
                                          {(extra.length > 0 || date) && (
                                              <span className="k-list-meta">
                                                  {[...extra, ...(date && !extra.includes(date) ? [date] : [])]
                                                      .map((f) => display(f, row, lookups))
                                                      .join(" · ")}
                                              </span>
                                          )}
                                      </button>
                                  </li>
                              );
                          })}
                    {!loading && shown.length === 0 && (
                        <li className="k-list-meta" style={{ padding: 12 }}>
                            Nothing matches the search.
                        </li>
                    )}
                </ul>
            </div>

            <div className="k-card k-detail">
                {mode === "new" || (mode === "edit" && selected) ? (
                    <>
                        <div className="k-detail-head">
                            <div>
                                <h2 className="k-detail-title">
                                    {mode === "new"
                                        ? `New ${singular(meta.label).toLowerCase()}`
                                        : `Edit ${rowTitle(meta, title, selected!)}`}
                                </h2>
                            </div>
                        </div>
                        {data.error && (
                            <div className="k-error" role="alert">
                                {data.error}
                            </div>
                        )}
                        <EntityForm
                            key={mode === "new" ? "new" : String(keyOf(meta, selected!))}
                            meta={meta}
                            initial={mode === "new" ? undefined : selected}
                            lookups={lookups}
                            onSubmit={async (values: Row) => {
                                if (mode === "new") {
                                    await data.create(values);
                                } else {
                                    await data.update(selected!, values);
                                }
                                setMode("view");
                            }}
                            onCancel={() => setMode("view")}
                        />
                    </>
                ) : selected ? (
                    <>
                        <div className="k-detail-head">
                            <div>
                                <h2 className="k-detail-title">{rowTitle(meta, title, selected)}</h2>
                                {status && (
                                    <p className="k-detail-sub">
                                        <Badge value={display(status, selected, lookups)} />
                                    </p>
                                )}
                            </div>
                            <div className="k-detail-actions">
                                <button type="button" className="k-btn" onClick={() => setMode("edit")}>
                                    <Icon name="edit" />
                                    Edit
                                </button>
                                <button
                                    type="button"
                                    className="k-btn k-btn-ghost k-btn-danger k-btn-icon"
                                    onClick={() => {
                                        if (window.confirm(`Delete this ${singular(meta.label).toLowerCase()}?`)) {
                                            void data.remove(selected).catch(() => undefined);
                                        }
                                    }}>
                                    <Icon name="trash" label="Delete" />
                                </button>
                            </div>
                        </div>
                        {data.error && (
                            <div className="k-error" role="alert">
                                {data.error}
                            </div>
                        )}
                        <dl className="k-props">
                            {fields
                                .filter((f) => f !== title)
                                .map((f) => (
                                    <div key={f.name}>
                                        <dt>{f.label}</dt>
                                        <dd>{display(f, selected, lookups)}</dd>
                                    </div>
                                ))}
                        </dl>
                        <Related registry={registry} meta={meta} row={selected} />
                    </>
                ) : (
                    <Empty icon="list" title="Nothing selected" text="Pick a row on the left." />
                )}
            </div>
        </div>
    );
}
