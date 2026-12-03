// SQL Apps layout kit. Maintained by SQL Apps: do not edit.
// The Data grid view: every column, sortable, searchable, a page at a time; rows edit in a drawer.

import { useMemo, useState } from "react";

import { keyOf, type FieldMeta, type Row } from "../../generated/runtime";
import { statusField, visibleFields } from "../fields";
import { Badge, display, Empty, Icon, matches, singular, type TableData } from "../ui";

const PAGE_SIZE = 25;

function compare(field: FieldMeta, a: Row, b: Row): number {
    const x = a[field.name];
    const y = b[field.name];
    if (x === y) {
        return 0;
    }
    if (x === null || x === undefined || x === "") {
        return 1;
    }
    if (y === null || y === undefined || y === "") {
        return -1;
    }
    if (typeof x === "number" && typeof y === "number") {
        return x - y;
    }
    if (typeof x === "boolean" && typeof y === "boolean") {
        return Number(x) - Number(y);
    }
    return String(x).localeCompare(String(y), undefined, { numeric: true });
}

export function GridView({
    data,
    query,
    onOpen,
}: {
    data: TableData;
    query: string;
    /** Opens a row (or "new") in the drawer. */
    onOpen: (row: Row | "new") => void;
}) {
    const { meta, rows, lookups, loading } = data;
    const fields = visibleFields(meta);
    const status = statusField(meta);
    const [sort, setSort] = useState<{ field: string; desc: boolean }>();
    const [page, setPage] = useState(0);

    const shown = useMemo(() => {
        const filtered = rows.filter((r) => matches(r, fields, query, lookups));
        const field = fields.find((f) => f.name === sort?.field);
        if (field) {
            filtered.sort((a, b) => compare(field, a, b) * (sort!.desc ? -1 : 1));
        }
        return filtered;
    }, [rows, fields, query, lookups, sort]);
    const pages = Math.max(1, Math.ceil(shown.length / PAGE_SIZE));
    const current = Math.min(page, pages - 1);
    const pageRows = shown.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE);

    const sortBy = (field: FieldMeta) =>
        setSort((s) =>
            s?.field !== field.name
                ? { field: field.name, desc: false }
                : s.desc
                  ? undefined
                  : { field: field.name, desc: true },
        );

    if (!loading && rows.length === 0) {
        return (
            <div className="k-card">
                <Empty
                    icon="grid"
                    title={`No ${meta.label.toLowerCase()} yet`}
                    text="Rows you add show here, with every column."
                    action={
                        <button type="button" className="k-btn k-btn-primary" onClick={() => onOpen("new")}>
                            <Icon name="plus" />
                            New {singular(meta.label).toLowerCase()}
                        </button>
                    }
                />
            </div>
        );
    }

    const numeric = (f: FieldMeta) => (f.kind === "integer" || f.kind === "decimal") && !f.references;

    return (
        <div className="k-card k-grid-card">
            <div className="k-grid-scroll">
                <table className="k-grid">
                    <thead>
                        <tr>
                            {fields.map((f) => (
                                <th
                                    key={f.name}
                                    scope="col"
                                    aria-sort={
                                        sort?.field === f.name
                                            ? sort.desc
                                                ? "descending"
                                                : "ascending"
                                            : undefined
                                    }>
                                    <button
                                        type="button"
                                        onClick={() => sortBy(f)}
                                        style={numeric(f) ? { justifyContent: "flex-end" } : undefined}>
                                        {f.label}
                                        {sort?.field === f.name && (
                                            <Icon name={sort.desc ? "sortDown" : "sortUp"} />
                                        )}
                                    </button>
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {loading && rows.length === 0
                            ? [0, 1, 2, 3, 4].map((i) => (
                                  <tr key={i}>
                                      {fields.map((f) => (
                                          <td key={f.name}>
                                              <div className="k-skeleton" style={{ width: "60%" }} />
                                          </td>
                                      ))}
                                  </tr>
                              ))
                            : pageRows.map((row) => (
                                  <tr
                                      key={String(keyOf(meta, row))}
                                      tabIndex={0}
                                      onClick={() => onOpen(row)}
                                      onKeyDown={(e) => e.key === "Enter" && onOpen(row)}>
                                      {fields.map((f) => (
                                          <td
                                              key={f.name}
                                              className={numeric(f) ? "k-num" : f.key ? "k-key" : undefined}
                                              title={display(f, row, lookups)}>
                                              {f === status ? (
                                                  <Badge value={display(f, row, lookups)} />
                                              ) : (
                                                  display(f, row, lookups)
                                              )}
                                          </td>
                                      ))}
                                  </tr>
                              ))}
                    </tbody>
                </table>
            </div>
            <div className="k-grid-foot">
                <span>
                    {shown.length === rows.length
                        ? `${rows.length} rows`
                        : `${shown.length} of ${rows.length} rows`}
                </span>
                {pages > 1 && (
                    <span className="k-pager">
                        <button
                            type="button"
                            className="k-btn k-btn-ghost k-btn-icon"
                            disabled={current === 0}
                            onClick={() => setPage(current - 1)}>
                            <Icon name="chevronLeft" label="Previous page" />
                        </button>
                        Page {current + 1} of {pages}
                        <button
                            type="button"
                            className="k-btn k-btn-ghost k-btn-icon"
                            disabled={current >= pages - 1}
                            onClick={() => setPage(current + 1)}>
                            <Icon name="chevronRight" label="Next page" />
                        </button>
                    </span>
                )}
            </div>
        </div>
    );
}
