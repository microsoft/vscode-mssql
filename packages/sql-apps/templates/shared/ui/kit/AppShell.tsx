// SQL Apps layout kit. Maintained by SQL Apps: do not edit.
// The app's frame. theme.ts picks the layout and the accent color:
//   workspace  sidebar; each table is a searchable list with a detail panel
//   dashboard  sidebar; an overview with tiles, charts, and what needs attention, then the tables
//   board      top tabs; tables with a status show as boards you drag cards across
//   calendar   top tabs; tables with a date show as a month calendar
//   grid       narrow sidebar; tables show as dense, sortable grids that edit in a drawer
//   auto       picks one from the tables (the agent normally sets a layout instead)
// Your own screens (src/screens) come first in the navigation, in every layout.

import { ReactNode, useEffect, useMemo, useState } from "react";

import type { Registry, ScreenEntry } from "../generated/components";
import { dateField, initials, statusField } from "./fields";
import { Icon, type IconName, PageHeader, type TableView } from "./ui";
import { DashboardView, mainTable } from "./views/Dashboard";
import { TablePage } from "./TablePage";

export type Layout = "auto" | "workspace" | "dashboard" | "board" | "calendar" | "grid";

export interface AppTheme {
    layout: Layout;
    /** A CSS color, e.g. "#2563eb". */
    accent: string;
}

export interface AppStatus {
    label: string;
    tone: "ok" | "busy" | "bad";
}

/** The layout "auto" stands for, from the tables. */
export function chooseLayout(registry: Registry): Exclude<Layout, "auto"> {
    const main = mainTable(registry);
    if (!main) {
        return "workspace";
    }
    if (statusField(main) && statusField(main)!.kind !== "boolean") {
        return "board";
    }
    if (dateField(main)) {
        return "calendar";
    }
    return Object.keys(registry.metas).length >= 3 ? "dashboard" : "workspace";
}

const DEFAULT_VIEW: Record<Exclude<Layout, "auto">, TableView> = {
    workspace: "records",
    dashboard: "records",
    board: "board",
    calendar: "calendar",
    grid: "grid",
};

const OVERVIEW = "overview";

function currentRoute(): string {
    return decodeURIComponent(window.location.hash.replace(/^#\/?/, ""));
}

interface NavItem {
    id: string;
    label: string;
    icon: IconName;
    group: "screens" | "tables";
}

export function AppShell({
    name,
    description,
    theme,
    registry,
    screens,
    status,
    user,
    onSignOut,
}: {
    name: string;
    description?: string;
    theme: AppTheme;
    registry: Registry;
    /** The app's own screens (src/screens). */
    screens: ScreenEntry[];
    /** The API or data state, shown in the frame. */
    status?: AppStatus;
    /** Who is signed in. */
    user?: string;
    /** Shows Sign out next to the user. */
    onSignOut?: () => void;
}) {
    const layout = theme.layout === "auto" ? chooseLayout(registry) : theme.layout;
    const [route, setRoute] = useState(currentRoute);

    useEffect(() => {
        document.documentElement.style.setProperty("--k-accent", theme.accent);
    }, [theme.accent]);

    useEffect(() => {
        const onChange = () => setRoute(currentRoute());
        window.addEventListener("hashchange", onChange);
        return () => window.removeEventListener("hashchange", onChange);
    }, []);

    useEffect(() => {
        document.title = name;
    }, [name]);

    const items: NavItem[] = useMemo(
        () => [
            ...(layout === "dashboard"
                ? [{ id: OVERVIEW, label: "Overview", icon: "home" as const, group: "screens" as const }]
                : []),
            ...screens.map((s) => ({ id: s.id, label: s.label, icon: "sparkle" as const, group: "screens" as const })),
            ...Object.values(registry.metas).map((m) => ({
                id: `table/${m.name}`,
                label: m.label,
                icon: "table" as const,
                group: "tables" as const,
            })),
        ],
        [layout, screens, registry],
    );
    const active = items.find((i) => i.id === route) ?? items[0];
    const href = (id: string) => `#/${encodeURIComponent(id).replace(/%2F/g, "/")}`;

    let page: ReactNode;
    if (!active) {
        page = (
            <div className="k-page">
                <PageHeader title={name} sub={description} />
                <div className="k-card">
                    <div className="k-empty">
                        <div className="k-empty-art">
                            <Icon name="sparkle" />
                        </div>
                        <h3>Your app is being built</h3>
                        <p>Screens and tables appear here as they are added.</p>
                    </div>
                </div>
            </div>
        );
    } else if (active.id === OVERVIEW) {
        page = <DashboardView registry={registry} title="Overview" hrefOf={(e) => href(`table/${e}`)} />;
    } else if (active.group === "tables") {
        const entity = active.id.slice("table/".length);
        page = <TablePage key={entity} registry={registry} entity={entity} defaultView={DEFAULT_VIEW[layout]} />;
    } else {
        const screen = screens.find((s) => s.id === active.id)!;
        page = (
            <div className="k-page">
                <PageHeader title={screen.label} />
                {screen.render()}
            </div>
        );
    }

    const brand = (
        <div className="k-brand">
            <span className="k-logo" aria-hidden="true">
                {initials(name)}
            </span>
            <div className="k-brand-text">
                <div className="k-brand-name">{name}</div>
                {description && (
                    <div className="k-brand-sub" title={description}>
                        {description}
                    </div>
                )}
            </div>
        </div>
    );
    const statusDot = status && (
        <span
            className="k-status"
            style={{
                ["--k-tone" as string]:
                    status.tone === "ok" ? "var(--k-green)" : status.tone === "busy" ? "var(--k-amber)" : "var(--k-red)",
            }}>
            {status.label}
        </span>
    );
    const signOut = onSignOut && (
        <button type="button" className="k-btn k-btn-ghost" onClick={onSignOut}>
            Sign out
        </button>
    );
    const link = (item: NavItem) => (
        <li key={item.id}>
            <a href={href(item.id)} aria-current={item === active ? "page" : undefined}>
                <Icon name={item.icon} />
                {item.label}
            </a>
        </li>
    );

    if (layout === "board" || layout === "calendar") {
        return (
            <div className="k-app k-top">
                <header className="k-topbar">
                    {brand}
                    <nav aria-label="Pages">
                        <ul className="k-tabs">{items.map(link)}</ul>
                    </nav>
                    <div className="k-topbar-end">
                        {statusDot}
                        {user && (
                            <span className="k-user" title={user}>
                                <span className="k-avatar">{initials(user)}</span>
                            </span>
                        )}
                        {signOut}
                    </div>
                </header>
                <main className="k-main k-wide">{page}</main>
            </div>
        );
    }

    const screensNav = items.filter((i) => i.group === "screens");
    const tablesNav = items.filter((i) => i.group === "tables");
    return (
        <div className={layout === "grid" ? "k-app k-rail" : "k-app"}>
            <aside className="k-sidebar">
                {brand}
                <nav aria-label="Pages">
                    {screensNav.length > 0 && <ul className="k-nav">{screensNav.map(link)}</ul>}
                    {tablesNav.length > 0 && (
                        <>
                            <p className="k-nav-label">Data</p>
                            <ul className="k-nav">{tablesNav.map(link)}</ul>
                        </>
                    )}
                </nav>
                <div className="k-sidebar-foot">
                    {statusDot}
                    {user && (
                        <span className="k-user">
                            <span className="k-avatar">{initials(user)}</span>
                            {user}
                        </span>
                    )}
                    {signOut}
                </div>
            </aside>
            <main className={layout === "grid" ? "k-main k-wide" : "k-main"}>{page}</main>
        </div>
    );
}
