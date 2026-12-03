// SQL Apps layout kit. Maintained by SQL Apps: do not edit.
// Small parts the views share: icons, badges, the drawer, page headers, and a table's data.

import { ReactNode, useCallback, useEffect, useState } from "react";

import {
    EntityForm,
    errorText,
    formatValue,
    type Lookups,
    type Registry,
    useLookups,
    useRows,
} from "../generated/components";
import { type EntityMeta, type FieldMeta, keyOf, type Row } from "../generated/runtime";
import { toneOf } from "./fields";

// ---- Icons (16 px, stroke) ------------------------------------------------------------------

const PATHS = {
    home: "M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z",
    table: "M3 5h18v14H3zM3 10h18M3 15h18M9 5v14",
    board: "M4 4h5v16H4zM10.5 4h5v10h-5zM17 4h3v7h-3z",
    calendar: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4",
    grid: "M3 4h18v16H3zM3 9h18M3 14h18M8 4v16M14 4v16",
    list: "M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01",
    chart: "M4 20V10M10 20V4M16 20v-8M22 20H2",
    search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-5-5",
    plus: "M12 5v14M5 12h14",
    close: "M6 6l12 12M18 6 6 18",
    edit: "M4 20h4L19 9l-4-4L4 16zM14 6l4 4",
    trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13",
    chevronLeft: "M15 6l-6 6 6 6",
    chevronRight: "M9 6l6 6-6 6",
    sortUp: "M12 6l5 6H7z",
    sortDown: "M12 18l-5-6h10z",
    clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2",
    sparkle: "M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z",
    inbox: "M3 13h5l2 3h4l2-3h5M5 5h14l2 8v6H3v-6z",
    user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0",
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, label }: { name: IconName; label?: string }) {
    return (
        <svg
            className="k-icon"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.8}
            strokeLinecap="round"
            strokeLinejoin="round"
            role={label ? "img" : undefined}
            aria-label={label}
            aria-hidden={label ? undefined : true}>
            <path d={PATHS[name]} />
        </svg>
    );
}

// ---- Badges, empty states, page headers -------------------------------------------------------

export function Badge({ value, plain }: { value: string; plain?: boolean }) {
    return (
        <span
            className={plain ? "k-badge k-plain" : "k-badge"}
            style={{ ["--k-tone" as string]: toneOf(value) }}>
            {value}
        </span>
    );
}

export function Empty({
    icon,
    title,
    text,
    action,
}: {
    icon: IconName;
    title: string;
    text?: string;
    action?: ReactNode;
}) {
    return (
        <div className="k-empty">
            <div className="k-empty-art">
                <Icon name={icon} />
            </div>
            <h3>{title}</h3>
            {text && <p>{text}</p>}
            {action}
        </div>
    );
}

export function PageHeader({
    title,
    sub,
    children,
}: {
    title: string;
    sub?: ReactNode;
    children?: ReactNode;
}) {
    return (
        <div className="k-page-head">
            <div>
                <h1 className="k-page-title">{title}</h1>
                {sub && <p className="k-page-sub">{sub}</p>}
            </div>
            {children && <div className="k-page-actions">{children}</div>}
        </div>
    );
}

export function SearchBox({
    value,
    onChange,
    placeholder,
}: {
    value: string;
    onChange: (value: string) => void;
    placeholder: string;
}) {
    return (
        <label className="k-search">
            <Icon name="search" />
            <span className="k-visually-hidden">{placeholder}</span>
            <input
                type="search"
                value={value}
                placeholder={placeholder}
                onChange={(e) => onChange(e.target.value)}
            />
        </label>
    );
}

/** The views a table page can switch between. */
export type TableView = "records" | "grid" | "board" | "calendar";

const VIEW_LABELS: Record<TableView, { label: string; icon: IconName }> = {
    records: { label: "List", icon: "list" },
    grid: { label: "Grid", icon: "grid" },
    board: { label: "Board", icon: "board" },
    calendar: { label: "Calendar", icon: "calendar" },
};

export function ViewSwitch({
    views,
    value,
    onChange,
}: {
    views: TableView[];
    value: TableView;
    onChange: (view: TableView) => void;
}) {
    if (views.length < 2) {
        return null;
    }
    return (
        <div className="k-segmented" role="group" aria-label="View">
            {views.map((v) => (
                <button
                    key={v}
                    type="button"
                    aria-pressed={v === value}
                    onClick={() => onChange(v)}>
                    <Icon name={VIEW_LABELS[v].icon} />
                    {VIEW_LABELS[v].label}
                </button>
            ))}
        </div>
    );
}

// ---- Drawer -------------------------------------------------------------------------------------

export function Drawer({
    title,
    onClose,
    actions,
    children,
}: {
    title: string;
    onClose: () => void;
    actions?: ReactNode;
    children: ReactNode;
}) {
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [onClose]);
    return (
        <>
            <div className="k-scrim" onClick={onClose} />
            <aside className="k-drawer" role="dialog" aria-modal="true" aria-label={title}>
                <div className="k-drawer-head">
                    <h2 className="k-drawer-title">{title}</h2>
                    <div className="k-page-actions">
                        {actions}
                        <button
                            type="button"
                            className="k-btn k-btn-ghost k-btn-icon"
                            onClick={onClose}>
                            <Icon name="close" label="Close" />
                        </button>
                    </div>
                </div>
                <div className="k-drawer-body">{children}</div>
            </aside>
        </>
    );
}

// ---- A table's data -----------------------------------------------------------------------------

/** A table's rows, lookups for its references, and the changes the views make. */
export function useTable(registry: Registry, entity: string) {
    const meta = registry.metas[entity];
    const client = registry.clients[entity];
    const { rows, loading, error, reload } = useRows(client);
    const lookups = useLookups(meta, registry);
    const [actionError, setActionError] = useState<string>();

    const run = useCallback(
        async (work: () => Promise<unknown>) => {
            setActionError(undefined);
            try {
                await work();
                await reload();
            } catch (err) {
                setActionError(errorText(err));
                throw err;
            }
        },
        [reload],
    );

    return {
        meta,
        rows,
        loading,
        error: actionError ?? error,
        lookups,
        reload,
        create: (values: Row) => run(() => client.create(values)),
        update: (row: Row, values: Row) => run(() => client.update(keyOf(meta, row), values)),
        remove: (row: Row) => run(() => client.remove(keyOf(meta, row))),
    };
}

export type TableData = ReturnType<typeof useTable>;

export function display(field: FieldMeta, row: Row, lookups?: Lookups): string {
    return formatValue(field, row[field.name], lookups);
}

export function rowTitle(meta: EntityMeta, title: FieldMeta | undefined, row: Row): string {
    const value = title ? row[title.name] : undefined;
    return value === null || value === undefined || value === ""
        ? `${meta.label} ${String(keyOf(meta, row))}`
        : String(value);
}

/** Rows that contain the search text in any shown column. */
export function matches(row: Row, fields: FieldMeta[], query: string, lookups?: Lookups): boolean {
    const q = query.trim().toLowerCase();
    if (!q) {
        return true;
    }
    return fields.some((f) => display(f, row, lookups).toLowerCase().includes(q));
}

/**
 * Add or edit a row in a drawer. `preset` fills columns of a new row (a board column's status, a
 * calendar day's date).
 */
export function RowDrawer({
    data,
    row,
    preset,
    onClose,
}: {
    data: TableData;
    /** The row to edit; "new" adds one. */
    row: Row | "new";
    preset?: Row;
    onClose: () => void;
}) {
    const { meta } = data;
    const isNew = row === "new";
    const remove = async () => {
        if (!isNew && window.confirm(`Delete this ${meta.label.toLowerCase()} row?`)) {
            await data.remove(row);
            onClose();
        }
    };
    return (
        <Drawer
            title={isNew ? `New ${singular(meta.label)}` : `Edit ${singular(meta.label)}`}
            onClose={onClose}
            actions={
                !isNew && (
                    <button type="button" className="k-btn k-btn-ghost k-btn-danger" onClick={remove}>
                        <Icon name="trash" />
                        Delete
                    </button>
                )
            }>
            {data.error && (
                <div className="k-error" role="alert">
                    {data.error}
                </div>
            )}
            <EntityForm
                key={isNew ? "new" : String(keyOf(meta, row))}
                meta={meta}
                initial={isNew ? undefined : row}
                defaults={isNew ? preset : undefined}
                lookups={data.lookups}
                onSubmit={async (values) => {
                    if (isNew) {
                        await data.create(values);
                    } else {
                        await data.update(row, values);
                    }
                    onClose();
                }}
                onCancel={onClose}
            />
        </Drawer>
    );
}

/** "Item" from "Items", for buttons and titles. */
export function singular(label: string): string {
    if (/ies$/i.test(label)) {
        return label.replace(/ies$/i, "y");
    }
    if (/(ss|us)$/i.test(label)) {
        return label;
    }
    return label.replace(/s$/i, "");
}
