/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import {
    Accordion,
    AccordionHeader,
    AccordionItem,
    AccordionPanel,
    Button,
    Checkbox,
    makeStyles,
    shorthands,
    mergeClasses,
    Menu,
    MenuItemRadio,
    MenuList,
    MenuPopover,
    MenuTrigger,
    Popover,
    PopoverSurface,
    PopoverTrigger,
} from "@fluentui/react-components";
import {
    ArrowSort16Regular,
    Checkmark12Regular,
    ChevronDown12Regular,
    Dismiss12Regular,
    Filter16Regular,
} from "@fluentui/react-icons";
import React, { useMemo, useState } from "react";
import core, { Catalog, FacetId, FilterState } from "../../../sharedInterfaces/sqlApp/sqlAppCore";
import { locConstants } from "../../common/locConstants";
import { useGalleryState } from "./sqlAppRoot";
import { borderColor, chipBorderColor, colors, useSharedStyles } from "./sqlAppParts";
import { useSqlAppSelector } from "./sqlAppSelector";
import { handleArrowKeys } from "./sqlAppUtils";

const useStyles = makeStyles({
    pills: {
        display: "flex",
        flexWrap: "wrap",
        gap: "6px",
    },
    pill: {
        display: "inline-flex",
        alignItems: "center",
        gap: "4px",
        height: "24px",
        padding: "0 10px",
        borderRadius: "12px",
        border: `1px solid ${chipBorderColor}`,
        backgroundColor: "transparent",
        color: "var(--vscode-foreground)",
        font: "inherit",
        fontSize: "12px",
        cursor: "pointer",
        whiteSpace: "nowrap",
        ":hover": {
            backgroundColor: "var(--vscode-list-hoverBackground)",
        },
        ":focus-visible": {
            outline: "1px solid var(--vscode-focusBorder)",
            outlineOffset: "1px",
        },
        ":disabled": {
            color: "var(--vscode-disabledForeground)",
            cursor: "default",
            backgroundColor: "transparent",
        },
    },
    pillSelected: {
        backgroundColor: "var(--vscode-button-background)",
        color: "var(--vscode-button-foreground)",
        ...shorthands.borderColor(
            "var(--vscode-contrastActiveBorder, var(--vscode-button-background))",
        ),
        ":hover": {
            backgroundColor: "var(--vscode-button-hoverBackground)",
        },
    },
    count: {
        opacity: 0.8,
    },
    menuButton: {
        minWidth: "auto",
        fontWeight: 400,
    },
    surface: {
        padding: 0,
        minWidth: "240px",
        maxWidth: "320px",
        backgroundColor: "var(--vscode-menu-background, var(--vscode-editorWidget-background))",
        color: "var(--vscode-menu-foreground, var(--vscode-foreground))",
        border: `1px solid var(--vscode-menu-border, ${borderColor})`,
        borderRadius: "4px",
    },
    surfaceBody: {
        maxHeight: "360px",
        overflowY: "auto",
        padding: "6px 4px",
    },
    groupHeading: {
        margin: "6px 8px 2px",
        fontSize: "11px",
        fontWeight: 600,
        textTransform: "uppercase",
        letterSpacing: "0.04em",
        color: colors.muted,
    },
    option: {
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: "8px",
        paddingRight: "8px",
        borderRadius: "2px",
        "& .fui-Checkbox__label": {
            paddingTop: "4px",
            paddingBottom: "4px",
        },
        "& .fui-Checkbox__indicator": {
            marginTop: "6px",
            marginBottom: "6px",
        },
        ":hover": {
            backgroundColor: "var(--vscode-list-hoverBackground)",
        },
    },
    optionCount: {
        color: colors.muted,
        fontVariantNumeric: "tabular-nums",
        fontSize: "12px",
    },
    footer: {
        display: "flex",
        justifyContent: "space-between",
        gap: "8px",
        padding: "8px",
        borderTop: `1px solid ${borderColor}`,
    },
    chips: {
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        gap: "6px",
    },
    chip: {
        display: "inline-flex",
        alignItems: "center",
        gap: "4px",
        height: "22px",
        padding: "0 4px 0 8px",
        borderRadius: "2px",
        border: `1px solid ${chipBorderColor}`,
        backgroundColor: "var(--vscode-badge-background)",
        color: "var(--vscode-badge-foreground)",
        font: "inherit",
        fontSize: "12px",
        cursor: "pointer",
        ":focus-visible": {
            outline: "1px solid var(--vscode-focusBorder)",
            outlineOffset: "1px",
        },
    },
    accordionHeader: {
        fontSize: "13px",
    },
});

interface MenuDef {
    id: string;
    label: string;
    facets: FacetId[];
}

export function facetMenus(): MenuDef[] {
    const loc = locConstants.sqlApp;
    const label = (id: FacetId) => core.FACETS.find((f) => f.id === id)?.label ?? id;
    return [
        { id: "for", label: label("for"), facets: ["for"] },
        { id: "level", label: label("level"), facets: ["level"] },
        { id: "stack", label: loc.stack, facets: ["language", "framework"] },
        { id: "sqlFeature", label: label("sqlFeature"), facets: ["sqlFeature"] },
        {
            id: "more",
            label: loc.more,
            facets: core.FACETS.filter((f) => f.group === "more").map((f) => f.id),
        },
    ];
}

function toggleFacet(state: FilterState, facet: FacetId, value: string): FilterState {
    const current = state.facets[facet] ?? [];
    const next = current.includes(value) ? current.filter((v) => v !== value) : [...current, value];
    const facets = { ...state.facets };
    if (next.length) {
        facets[facet] = next;
    } else {
        delete facets[facet];
    }
    return { ...state, facets };
}

function clearFacets(state: FilterState, ids: FacetId[]): FilterState {
    const facets = { ...state.facets };
    for (const id of ids) {
        delete facets[id];
    }
    return { ...state, facets };
}

/** C4 category pills: single select with counts, one tab stop, arrow keys move. */
export const CategoryPills: React.FC = () => {
    const classes = useStyles();
    const loc = locConstants.sqlApp;
    const catalog = useSqlAppSelector((s) => s.catalog);
    const { filters, setFilters } = useGalleryState();
    const counts = useMemo(() => core.categoryCounts(catalog, filters), [catalog, filters]);
    const options = [
        { id: "all", label: loc.categoryAll },
        ...catalog.taxonomy.categories.map((c) => ({ id: c.id, label: c.label })),
    ];
    return (
        <div
            className={classes.pills}
            role="radiogroup"
            aria-label={loc.categories}
            onKeyDown={(e) => handleArrowKeys(e, "button[role=radio]", "both")}>
            {options.map((o) => {
                const selected = filters.category === o.id;
                const n = counts[o.id] ?? 0;
                return (
                    <button
                        key={o.id}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        tabIndex={selected ? 0 : -1}
                        disabled={!selected && n === 0}
                        className={mergeClasses(classes.pill, selected && classes.pillSelected)}
                        onClick={() => setFilters((prev) => ({ ...prev, category: o.id }))}>
                        {selected && <Checkmark12Regular aria-hidden />}
                        {o.label}
                        <span className={classes.count}>{n}</span>
                    </button>
                );
            })}
        </div>
    );
};

/** At Narrow the category pills become a menu: "Category: All". */
export const CategoryMenu: React.FC = () => {
    const classes = useStyles();
    const loc = locConstants.sqlApp;
    const catalog = useSqlAppSelector((s) => s.catalog);
    const { filters, setFilters } = useGalleryState();
    const counts = useMemo(() => core.categoryCounts(catalog, filters), [catalog, filters]);
    const options = [
        { id: "all", label: loc.categoryAll },
        ...catalog.taxonomy.categories.map((c) => ({ id: c.id, label: c.label })),
    ];
    const current = options.find((o) => o.id === filters.category) ?? options[0];
    return (
        <Menu
            checkedValues={{ category: [filters.category] }}
            onCheckedValueChange={(_, data) =>
                setFilters((prev) => ({ ...prev, category: data.checkedItems[0] ?? "all" }))
            }>
            <MenuTrigger disableButtonEnhancement>
                <Button
                    size="small"
                    appearance="secondary"
                    className={classes.menuButton}
                    icon={<ChevronDown12Regular />}
                    iconPosition="after">
                    {loc.categoryMenu(current.label)}
                </Button>
            </MenuTrigger>
            <MenuPopover>
                <MenuList>
                    {options.map((o) => (
                        <MenuItemRadio
                            key={o.id}
                            name="category"
                            value={o.id}
                            disabled={o.id !== filters.category && (counts[o.id] ?? 0) === 0}
                            secondaryContent={String(counts[o.id] ?? 0)}>
                            {o.label}
                        </MenuItemRadio>
                    ))}
                </MenuList>
            </MenuPopover>
        </Menu>
    );
};

/** Checkbox rows with counts for one or more facets. Zero-count values are disabled. */
const FacetOptions: React.FC<{ facets: FacetId[]; headings: boolean }> = ({ facets, headings }) => {
    const classes = useStyles();
    const catalog = useSqlAppSelector((s) => s.catalog);
    const { filters, setFilters } = useGalleryState();
    const counts = useMemo(() => core.facetCounts(catalog, filters), [catalog, filters]);
    return (
        <div onKeyDown={(e) => handleArrowKeys(e, "input[type=checkbox]", "vertical")}>
            {facets.map((facet) => {
                const def = core.FACETS.find((f) => f.id === facet);
                return (
                    <div key={facet} role="group" aria-label={def?.label}>
                        {headings && <div className={classes.groupHeading}>{def?.label}</div>}
                        {core.facetValues(catalog, facet).map((v) => {
                            const checked = (filters.facets[facet] ?? []).includes(v.id);
                            const n = counts[facet]?.[v.id] ?? 0;
                            return (
                                <div key={v.id} className={classes.option}>
                                    <Checkbox
                                        size="medium"
                                        label={v.label}
                                        checked={checked}
                                        disabled={!checked && n === 0}
                                        onChange={() =>
                                            setFilters((prev) => toggleFacet(prev, facet, v.id))
                                        }
                                    />
                                    <span className={classes.optionCount} aria-hidden>
                                        {n}
                                    </span>
                                </div>
                            );
                        })}
                    </div>
                );
            })}
        </div>
    );
};

/** C5 filter menu: a button with a label, chevron, and active count; a checkbox popover. */
export const FacetMenu: React.FC<{ menu: MenuDef }> = ({ menu }) => {
    const classes = useStyles();
    const loc = locConstants.sqlApp;
    const { filters, setFilters } = useGalleryState();
    const [open, setOpen] = useState(false);
    const active = menu.facets.reduce((n, f) => n + (filters.facets[f]?.length ?? 0), 0);
    return (
        <Popover
            open={open}
            onOpenChange={(_, data) => setOpen(data.open)}
            positioning="below-start"
            trapFocus>
            <PopoverTrigger disableButtonEnhancement>
                <Button
                    size="small"
                    appearance={active ? "primary" : "secondary"}
                    className={classes.menuButton}
                    icon={<ChevronDown12Regular />}
                    iconPosition="after"
                    aria-haspopup="dialog">
                    {active ? loc.withCount(menu.label, active) : menu.label}
                </Button>
            </PopoverTrigger>
            <PopoverSurface className={classes.surface} aria-label={menu.label}>
                <div className={classes.surfaceBody}>
                    <FacetOptions facets={menu.facets} headings={menu.facets.length > 1} />
                </div>
                <div className={classes.footer}>
                    <Button
                        size="small"
                        appearance="subtle"
                        disabled={!active}
                        onClick={() => setFilters((prev) => clearFacets(prev, menu.facets))}>
                        {loc.clear}
                    </Button>
                    <Button size="small" appearance="primary" onClick={() => setOpen(false)}>
                        {loc.done}
                    </Button>
                </div>
            </PopoverSurface>
        </Popover>
    );
};

/** At Narrow all facets collapse into one Filters popover with an accordion per facet. */
export const FiltersPopover: React.FC = () => {
    const classes = useStyles();
    const loc = locConstants.sqlApp;
    const { filters, setFilters } = useGalleryState();
    const [open, setOpen] = useState(false);
    const active = core.activeFilterCount(filters);
    return (
        <Popover
            open={open}
            onOpenChange={(_, data) => setOpen(data.open)}
            positioning="below-start"
            trapFocus>
            <PopoverTrigger disableButtonEnhancement>
                <Button
                    size="small"
                    appearance={active ? "primary" : "secondary"}
                    icon={<Filter16Regular />}
                    aria-haspopup="dialog">
                    {active ? loc.withCount(loc.filters, active) : loc.filters}
                </Button>
            </PopoverTrigger>
            <PopoverSurface className={classes.surface} aria-label={loc.filters}>
                <div className={classes.surfaceBody}>
                    <Accordion multiple collapsible>
                        {core.FACETS.map((f) => {
                            const n = filters.facets[f.id]?.length ?? 0;
                            return (
                                <AccordionItem key={f.id} value={f.id}>
                                    <AccordionHeader
                                        size="small"
                                        className={classes.accordionHeader}>
                                        {n ? loc.withCount(f.label, n) : f.label}
                                    </AccordionHeader>
                                    <AccordionPanel>
                                        <FacetOptions facets={[f.id]} headings={false} />
                                    </AccordionPanel>
                                </AccordionItem>
                            );
                        })}
                    </Accordion>
                </div>
                <div className={classes.footer}>
                    <Button
                        size="small"
                        appearance="subtle"
                        disabled={!active}
                        onClick={() => setFilters((prev) => ({ ...prev, facets: {} }))}>
                        {loc.clear}
                    </Button>
                    <Button size="small" appearance="primary" onClick={() => setOpen(false)}>
                        {loc.done}
                    </Button>
                </div>
            </PopoverSurface>
        </Popover>
    );
};

/** C7 sort menu: Recommended, Fastest to run, Newest. */
export const SortMenu: React.FC = () => {
    const classes = useStyles();
    const loc = locConstants.sqlApp;
    const { filters, setFilters } = useGalleryState();
    const current = core.SORTS.find((s) => s.id === filters.sort) ?? core.SORTS[0];
    return (
        <Menu
            checkedValues={{ sort: [filters.sort] }}
            onCheckedValueChange={(_, data) =>
                setFilters((prev) => ({
                    ...prev,
                    sort: (data.checkedItems[0] as FilterState["sort"]) ?? "recommended",
                }))
            }>
            <MenuTrigger disableButtonEnhancement>
                <Button
                    size="small"
                    appearance="subtle"
                    className={classes.menuButton}
                    icon={<ArrowSort16Regular />}>
                    {loc.sortLabel(current.label)}
                </Button>
            </MenuTrigger>
            <MenuPopover>
                <MenuList>
                    {core.SORTS.map((s) => (
                        <MenuItemRadio key={s.id} name="sort" value={s.id}>
                            {s.label}
                        </MenuItemRadio>
                    ))}
                </MenuList>
            </MenuPopover>
        </Menu>
    );
};

/** Active filters as removable chips, with Clear filters. */
export const ActiveChips: React.FC<{ catalog: Catalog }> = ({ catalog }) => {
    const classes = useStyles();
    const shared = useSharedStyles();
    const loc = locConstants.sqlApp;
    const { filters, setFilters } = useGalleryState();
    const chips = core.activeChips(catalog, filters);
    if (chips.length === 0) {
        return undefined;
    }
    return (
        <div className={classes.chips}>
            {chips.map((c) => (
                <button
                    key={`${c.facet}:${c.value}`}
                    type="button"
                    className={classes.chip}
                    aria-label={loc.removeFilter(c.label)}
                    onClick={() => setFilters((prev) => toggleFacet(prev, c.facet, c.value))}>
                    {c.label}
                    <Dismiss12Regular aria-hidden />
                </button>
            ))}
            <button
                type="button"
                className={shared.linkButton}
                onClick={() => setFilters((prev) => ({ ...prev, facets: {} }))}>
                {loc.clearFilters}
            </button>
        </div>
    );
};

export function resetFilters(state: FilterState): FilterState {
    return { ...state, category: "all", q: "", facets: {} };
}
