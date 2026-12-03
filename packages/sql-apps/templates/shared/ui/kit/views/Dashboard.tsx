// SQL Apps layout kit. Maintained by SQL Apps: do not edit.
// The Dashboard view: a tile per table, a breakdown by status, activity over time, and the rows that
// need attention. It reads the tables it shows; add your own charts in src/screens.

import { useMemo } from "react";

import type { Registry } from "../../generated/components";
import { keyOf, type EntityMeta } from "../../generated/runtime";
import {
    dateField,
    dateOf,
    groupOf,
    numberFields,
    orderGroups,
    statusField,
    titleField,
    toneOf,
} from "../fields";
import { Badge, display, Empty, Icon, PageHeader, rowTitle, useTable } from "../ui";

/** The table the charts describe: the one with a status, a date, and the most columns. */
export function mainTable(registry: Registry): EntityMeta | undefined {
    const metas = Object.values(registry.metas);
    const score = (m: EntityMeta) =>
        (statusField(m) ? 4 : 0) + (dateField(m) ? 2 : 0) + m.fields.length / 100;
    return [...metas].sort((a, b) => score(b) - score(a))[0];
}

function Kpi({ registry, meta, href }: { registry: Registry; meta: EntityMeta; href: string }) {
    const { rows, loading } = useTable(registry, meta.name);
    const status = statusField(meta);
    const date = dateField(meta);
    const sum = numberFields(meta)[0];
    const today = new Date();
    let note = "";
    if (status && date) {
        const late = rows.filter(
            (r) =>
                (dateOf(r, date) ?? today) < today &&
                toneOf(groupOf(r, status)) !== "var(--k-green)",
        ).length;
        note = late > 0 ? `${late} overdue` : "Nothing overdue";
    } else if (sum) {
        const total = rows.reduce((n, r) => n + (Number(r[sum.name]) || 0), 0);
        note = `${total.toLocaleString()} ${sum.label.toLowerCase()} in all`;
    } else if (status) {
        const kinds = new Set(rows.map((r) => groupOf(r, status))).size;
        const label = status.label.toLowerCase();
        note = `Across ${kinds} ${kinds === 1 || label.endsWith("s") ? label : `${label}s`}`;
    }
    return (
        <a className="k-card k-kpi" href={href}>
            <span className="k-kpi-label">
                <span className="k-kpi-icon">
                    <Icon name="table" />
                </span>
                {meta.label}
            </span>
            <span className="k-kpi-value">{loading ? "…" : rows.length.toLocaleString()}</span>
            <span className="k-kpi-note">{loading ? " " : note}</span>
        </a>
    );
}

function Breakdown({ registry, meta }: { registry: Registry; meta: EntityMeta }) {
    const { rows, lookups } = useTable(registry, meta.name);
    const status = statusField(meta)!;
    const groups = orderGroups([...new Set(rows.map((r) => groupOf(r, status)))]);
    const max = Math.max(1, ...groups.map((g) => rows.filter((r) => groupOf(r, status) === g).length));
    return (
        <section className="k-card">
            <div className="k-card-head">
                <h2 className="k-card-title">
                    {meta.label} by {status.label.toLowerCase()}
                </h2>
                <span className="k-card-sub">{rows.length} in all</span>
            </div>
            <div className="k-card-body">
                {groups.length === 0 ? (
                    <p className="k-kpi-note">No rows yet.</p>
                ) : (
                    <div className="k-bars">
                        {groups.map((g) => {
                            const n = rows.filter((r) => groupOf(r, status) === g).length;
                            const label =
                                lookups[status.name]?.find((o) => o.value === g)?.label ?? g;
                            return (
                                <div key={g} className="k-bar-row">
                                    <span className="k-bar-label">{label}</span>
                                    <span className="k-bar-track">
                                        <span
                                            className="k-bar-fill"
                                            style={{
                                                display: "block",
                                                width: `${(n / max) * 100}%`,
                                                ["--k-tone" as string]: toneOf(g),
                                            }}
                                        />
                                    </span>
                                    <span className="k-bar-value">{n}</span>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>
        </section>
    );
}

/** Rows per week over the last 8 weeks, by the table's date. */
function Trend({ registry, meta }: { registry: Registry; meta: EntityMeta }) {
    const { rows } = useTable(registry, meta.name);
    const date = dateField(meta)!;
    const weeks = useMemo(() => {
        const now = new Date();
        const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 7 * 7 - ((now.getDay() + 6) % 7));
        return Array.from({ length: 8 }, (_, i) => {
            const from = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i * 7);
            const to = new Date(from.getFullYear(), from.getMonth(), from.getDate() + 7);
            const n = rows.filter((r) => {
                const d = dateOf(r, date);
                return d !== undefined && d >= from && d < to;
            }).length;
            return { from, n };
        });
    }, [rows, date]);
    const max = Math.max(1, ...weeks.map((w) => w.n));
    return (
        <section className="k-card">
            <div className="k-card-head">
                <h2 className="k-card-title">
                    {meta.label} per week
                </h2>
                <span className="k-card-sub">By {date.label.toLowerCase()}</span>
            </div>
            <div className="k-card-body">
                <div className="k-columns-chart" role="img" aria-label={`${meta.label} per week`}>
                    {weeks.map((w) => (
                        <div key={w.from.toISOString()} className="k-col-bar" title={`${w.n}`}>
                            <span style={{ height: `${Math.max(4, (w.n / max) * 100)}%` }} />
                            <small>{w.from.toLocaleDateString(undefined, { month: "short", day: "numeric" })}</small>
                        </div>
                    ))}
                </div>
            </div>
        </section>
    );
}

/** Rows past their date and not finished; without both columns, the newest rows. */
function Attention({ registry, meta, href }: { registry: Registry; meta: EntityMeta; href: string }) {
    const { rows, lookups } = useTable(registry, meta.name);
    const status = statusField(meta);
    const date = dateField(meta);
    const title = titleField(meta);
    const today = new Date();
    const late =
        status && date
            ? rows
                  .filter(
                      (r) =>
                          (dateOf(r, date) ?? today) < today &&
                          toneOf(groupOf(r, status)) !== "var(--k-green)",
                  )
                  .sort((a, b) => (dateOf(a, date)?.getTime() ?? 0) - (dateOf(b, date)?.getTime() ?? 0))
            : [];
    const list = late.length > 0 ? late : rows.slice(-6).reverse();
    return (
        <section className="k-card">
            <div className="k-card-head">
                <h2 className="k-card-title">{late.length > 0 ? "Needs attention" : `Latest ${meta.label.toLowerCase()}`}</h2>
                <a className="k-card-sub" href={href}>
                    View all
                </a>
            </div>
            <div className="k-card-body">
                {list.length === 0 ? (
                    <p className="k-kpi-note">No rows yet.</p>
                ) : (
                    <ul className="k-feed">
                        {list.slice(0, 6).map((row) => (
                            <li key={String(keyOf(meta, row))}>
                                <span className="k-feed-title">{rowTitle(meta, title, row)}</span>
                                {status && <Badge value={display(status, row, lookups)} />}
                                {date && (
                                    <span className={late.length > 0 ? "k-feed-meta k-overdue" : "k-feed-meta"}>
                                        {display(date, row, lookups)}
                                    </span>
                                )}
                            </li>
                        ))}
                    </ul>
                )}
            </div>
        </section>
    );
}

export function DashboardView({
    registry,
    title,
    hrefOf,
}: {
    registry: Registry;
    title: string;
    /** The address of a table's page. */
    hrefOf: (entity: string) => string;
}) {
    const metas = Object.values(registry.metas);
    const main = mainTable(registry);
    if (!main) {
        return (
            <div className="k-page">
                <PageHeader title={title} />
                <div className="k-card">
                    <Empty
                        icon="chart"
                        title="Nothing to show yet"
                        text="The dashboard fills in as the app gets its tables and rows."
                    />
                </div>
            </div>
        );
    }
    return (
        <div className="k-page">
            <PageHeader
                title={title}
                sub={new Date().toLocaleDateString(undefined, {
                    weekday: "long",
                    month: "long",
                    day: "numeric",
                })}
            />
            <div className="k-kpis">
                {metas.slice(0, 4).map((m) => (
                    <Kpi key={m.name} registry={registry} meta={m} href={hrefOf(m.name)} />
                ))}
            </div>
            <div className="k-dash">
                {statusField(main) ? (
                    <Breakdown registry={registry} meta={main} />
                ) : dateField(main) ? (
                    <Trend registry={registry} meta={main} />
                ) : (
                    <Attention registry={registry} meta={main} href={hrefOf(main.name)} />
                )}
                <Attention registry={registry} meta={main} href={hrefOf(main.name)} />
            </div>
            {statusField(main) && dateField(main) && <Trend registry={registry} meta={main} />}
        </div>
    );
}
