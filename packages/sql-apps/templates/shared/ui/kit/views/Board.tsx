// SQL Apps layout kit. Maintained by SQL Apps: do not edit.
// The Board view: a column for each value of a status column; drag a card to change its status.

import { useMemo, useState } from "react";

import { keyOf, type FieldMeta, type Row } from "../../generated/runtime";
import {
    dateField,
    dateOf,
    groupOf,
    orderGroups,
    secondaryFields,
    titleField,
    toneOf,
    valueForGroup,
    visibleFields,
} from "../fields";
import { display, Icon, matches, rowTitle, type TableData } from "../ui";

export function BoardView({
    data,
    status,
    query,
    onOpen,
}: {
    data: TableData;
    /** The column to group by (see statusField). */
    status: FieldMeta;
    query: string;
    /** Opens a row in the drawer; "new" with the column's value preset. */
    onOpen: (row: Row | "new", preset?: Row) => void;
}) {
    const { meta, rows, lookups } = data;
    const title = titleField(meta);
    const date = dateField(meta);
    const extra = secondaryFields(meta, [title, status, date]).slice(0, 1);
    const fields = visibleFields(meta);
    const [dragging, setDragging] = useState<string>();
    const [over, setOver] = useState<string>();

    const shown = rows.filter((r) => matches(r, fields, query, lookups));
    const groups = useMemo(() => {
        const names = new Set<string>(status.kind === "boolean" ? ["Open", "Done"] : []);
        for (const row of rows) {
            names.add(groupOf(row, status));
        }
        return orderGroups([...names]);
    }, [rows, status]);

    const move = async (key: string, group: string) => {
        const row = rows.find((r) => String(keyOf(meta, r)) === key);
        if (row && groupOf(row, status) !== group) {
            await data.update(row, { [status.name]: valueForGroup(status, group) }).catch(() => undefined);
        }
    };
    const today = new Date();

    return (
        <div className="k-board">
            {groups.map((group) => {
                const items = shown.filter((r) => groupOf(r, status) === group);
                return (
                    <section
                        key={group}
                        className={over === group ? "k-column k-drop" : "k-column"}
                        aria-label={group}
                        onDragOver={(e) => {
                            e.preventDefault();
                            setOver(group);
                        }}
                        onDragLeave={() => setOver(undefined)}
                        onDrop={(e) => {
                            e.preventDefault();
                            setOver(undefined);
                            const key = e.dataTransfer.getData("text/plain");
                            if (key) {
                                void move(key, group);
                            }
                        }}>
                        <div className="k-column-head">
                            <span
                                className="k-status"
                                style={{ ["--k-tone" as string]: toneOf(group), color: "inherit", fontSize: 13 }}>
                                {group}
                            </span>
                            <span className="k-column-count">{items.length}</span>
                            <button
                                type="button"
                                className="k-btn k-btn-ghost k-btn-icon k-column-add"
                                onClick={() => onOpen("new", { [status.name]: valueForGroup(status, group) })}>
                                <Icon name="plus" label={`Add to ${group}`} />
                            </button>
                        </div>
                        {items.map((row) => {
                            const key = String(keyOf(meta, row));
                            const when = dateOf(row, date);
                            // Past due, unless the card is in a finished column.
                            const late =
                                when !== undefined && when < today && toneOf(group) !== "var(--k-green)";
                            return (
                                <button
                                    key={key}
                                    type="button"
                                    draggable
                                    className={dragging === key ? "k-tile k-dragging" : "k-tile"}
                                    onDragStart={(e) => {
                                        e.dataTransfer.setData("text/plain", key);
                                        setDragging(key);
                                    }}
                                    onDragEnd={() => setDragging(undefined)}
                                    onClick={() => onOpen(row)}>
                                    <span className="k-tile-title">{rowTitle(meta, title, row)}</span>
                                    <span className="k-tile-meta">
                                        {extra.map((f) => (
                                            <span key={f.name} className="k-chip">
                                                {display(f, row, lookups)}
                                            </span>
                                        ))}
                                        {when && date && (
                                            <span className={late ? "k-chip k-overdue" : "k-chip"}>
                                                <Icon name="clock" />
                                                {display(date, row, lookups)}
                                            </span>
                                        )}
                                    </span>
                                </button>
                            );
                        })}
                    </section>
                );
            })}
        </div>
    );
}
