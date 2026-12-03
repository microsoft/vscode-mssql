// SQL Apps layout kit. Maintained by SQL Apps: do not edit.
// The Calendar view: a month with each row on its date; click a day to add a row on it.

import { useMemo, useState } from "react";

import { keyOf, type FieldMeta, type Row } from "../../generated/runtime";
import { dateOf, groupOf, sameDay, statusField, titleField, toneOf, visibleFields } from "../fields";
import { Icon, matches, rowTitle, type TableData } from "../ui";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MAX_PER_DAY = 3;

function startOfMonth(d: Date): Date {
    return new Date(d.getFullYear(), d.getMonth(), 1);
}

/** The 6 weeks shown for a month, starting on Monday. */
function monthCells(month: Date): Date[] {
    const first = startOfMonth(month);
    const offset = (first.getDay() + 6) % 7;
    const start = new Date(first.getFullYear(), first.getMonth(), 1 - offset);
    return Array.from({ length: 42 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
}

/** The value a new row gets for a day: midnight local time in the column's format. */
function valueForDay(field: FieldMeta, day: Date): string {
    const pad = (n: number) => String(n).padStart(2, "0");
    const date = `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
    return field.kind === "date" ? date : `${date}T09:00`;
}

export function CalendarView({
    data,
    date,
    query,
    onOpen,
}: {
    data: TableData;
    /** The column that places rows (see dateField). */
    date: FieldMeta;
    query: string;
    onOpen: (row: Row | "new", preset?: Row) => void;
}) {
    const { meta, rows, lookups } = data;
    const title = titleField(meta);
    const status = statusField(meta);
    const fields = visibleFields(meta);
    const [month, setMonth] = useState(() => startOfMonth(new Date()));
    const today = new Date();
    const cells = useMemo(() => monthCells(month), [month]);
    const shown = rows.filter((r) => matches(r, fields, query, lookups));
    const placed = shown
        .map((row) => ({ row, when: dateOf(row, date) }))
        .filter((x): x is { row: Row; when: Date } => x.when !== undefined);
    const undated = shown.length - placed.length;
    const label = month.toLocaleDateString(undefined, { month: "long", year: "numeric" });
    const shift = (n: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1));

    return (
        <div className="k-card k-calendar">
            <div className="k-cal-head">
                <button type="button" className="k-btn" onClick={() => setMonth(startOfMonth(new Date()))}>
                    Today
                </button>
                <button type="button" className="k-btn k-btn-ghost k-btn-icon" onClick={() => shift(-1)}>
                    <Icon name="chevronLeft" label="Previous month" />
                </button>
                <button type="button" className="k-btn k-btn-ghost k-btn-icon" onClick={() => shift(1)}>
                    <Icon name="chevronRight" label="Next month" />
                </button>
                <h2 className="k-cal-month" aria-live="polite">
                    {label}
                </h2>
                <span className="k-card-sub">
                    By {date.label.toLowerCase()}
                    {undated > 0 && ` · ${undated} without a date`}
                </span>
            </div>
            <div className="k-cal-grid" role="grid" aria-label={label}>
                {DAYS.map((d) => (
                    <div key={d} className="k-cal-dow" role="columnheader">
                        {d}
                    </div>
                ))}
                {cells.map((day) => {
                    const items = placed.filter((x) => sameDay(x.when, day));
                    const classes = [
                        "k-cal-day",
                        day.getMonth() !== month.getMonth() ? "k-out" : "",
                        sameDay(day, today) ? "k-today" : "",
                    ]
                        .filter(Boolean)
                        .join(" ");
                    return (
                        <div key={day.toISOString()} className={classes} role="gridcell">
                            <div className="k-cal-num">
                                <span>{day.getDate()}</span>
                                <button
                                    type="button"
                                    className="k-cal-add"
                                    onClick={() => onOpen("new", { [date.name]: valueForDay(date, day) })}>
                                    <Icon name="plus" label={`Add on ${day.toLocaleDateString()}`} />
                                </button>
                            </div>
                            {items.slice(0, MAX_PER_DAY).map(({ row, when }) => (
                                <button
                                    key={String(keyOf(meta, row))}
                                    type="button"
                                    className="k-event"
                                    style={
                                        status
                                            ? { ["--k-tone" as string]: toneOf(groupOf(row, status)) }
                                            : undefined
                                    }
                                    title={rowTitle(meta, title, row)}
                                    onClick={() => onOpen(row)}>
                                    {date.kind === "datetime" &&
                                        `${when.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })} `}
                                    {rowTitle(meta, title, row)}
                                </button>
                            ))}
                            {items.length > MAX_PER_DAY && (
                                <span className="k-more">+{items.length - MAX_PER_DAY} more</span>
                            )}
                        </div>
                    );
                })}
            </div>
        </div>
    );
}
