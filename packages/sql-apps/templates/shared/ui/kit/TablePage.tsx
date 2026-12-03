// SQL Apps layout kit. Maintained by SQL Apps: do not edit.
// A table's page: its title, search, the view switch (List, Grid, Board, Calendar), and New.

import { useEffect, useState } from "react";

import type { Registry } from "../generated/components";
import type { Row } from "../generated/runtime";
import { dateField, statusField } from "./fields";
import {
    Icon,
    PageHeader,
    RowDrawer,
    SearchBox,
    singular,
    type TableView,
    useTable,
    ViewSwitch,
} from "./ui";
import { BoardView } from "./views/Board";
import { CalendarView } from "./views/Calendar";
import { GridView } from "./views/Grid";
import { RecordsView } from "./views/Records";

function savedView(entity: string): TableView | undefined {
    try {
        return (localStorage.getItem(`k-view-${entity}`) as TableView | null) ?? undefined;
    } catch {
        return undefined;
    }
}

export function TablePage({
    registry,
    entity,
    defaultView,
}: {
    registry: Registry;
    entity: string;
    /** The layout's view; tables it does not suit fall back to the list. */
    defaultView: TableView;
}) {
    const data = useTable(registry, entity);
    const { meta, rows, loading } = data;
    const status = statusField(meta);
    const date = dateField(meta);
    const views: TableView[] = [
        "records",
        "grid",
        ...(status ? (["board"] as const) : []),
        ...(date ? (["calendar"] as const) : []),
    ];
    const pick = (v: TableView | undefined) => (v && views.includes(v) ? v : undefined);
    const [view, setView] = useState<TableView>(
        () => pick(savedView(entity)) ?? pick(defaultView) ?? "records",
    );
    const [query, setQuery] = useState("");
    const [drawer, setDrawer] = useState<{ row: Row | "new"; preset?: Row }>();
    const [adding, setAdding] = useState(false);

    useEffect(() => {
        try {
            localStorage.setItem(`k-view-${entity}`, view);
        } catch {
            // Private windows can refuse storage: the view is then not remembered.
        }
    }, [entity, view]);

    const open = (row: Row | "new", preset?: Row) => setDrawer({ row, preset });
    const label = singular(meta.label).toLowerCase();

    return (
        <div className="k-page">
            <PageHeader
                title={meta.label}
                sub={loading && rows.length === 0 ? "Loading…" : `${rows.length} ${rows.length === 1 ? label : meta.label.toLowerCase()}`}>
                {view !== "records" && (
                    <SearchBox value={query} onChange={setQuery} placeholder={`Search ${meta.label.toLowerCase()}`} />
                )}
                <ViewSwitch views={views} value={view} onChange={setView} />
                <button
                    type="button"
                    className="k-btn k-btn-primary"
                    onClick={() => (view === "records" ? setAdding(true) : open("new"))}>
                    <Icon name="plus" />
                    New {label}
                </button>
            </PageHeader>

            {data.error && !drawer && (
                <div className="k-error" role="alert">
                    {data.error}
                </div>
            )}

            {view === "records" && (
                <RecordsView
                    data={data}
                    registry={registry}
                    query=""
                    adding={adding}
                    onAddingChange={setAdding}
                />
            )}
            {view === "grid" && <GridView data={data} query={query} onOpen={open} />}
            {view === "board" && status && (
                <BoardView data={data} status={status} query={query} onOpen={open} />
            )}
            {view === "calendar" && date && (
                <CalendarView data={data} date={date} query={query} onOpen={open} />
            )}

            {drawer && (
                <RowDrawer data={data} row={drawer.row} preset={drawer.preset} onClose={() => setDrawer(undefined)} />
            )}
        </div>
    );
}
