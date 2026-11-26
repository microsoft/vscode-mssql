/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import {
    Button,
    makeStyles,
    mergeClasses,
    SearchBox,
    Tab,
    TabList,
    Textarea,
} from "@fluentui/react-components";
import { Search24Regular, Sparkle16Regular } from "@fluentui/react-icons";
import React, { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import core, { FilterState } from "../../../sharedInterfaces/sqlApp/sqlAppCore";
import { locConstants } from "../../common/locConstants";
import {
    ActiveChips,
    CategoryMenu,
    CategoryPills,
    FacetMenu,
    facetMenus,
    FiltersPopover,
    resetFilters,
    SortMenu,
} from "./galleryControls";
import { BlocksTab, PromptsTab } from "./libraryTabs";
import { useGalleryState, useRouter } from "./sqlAppRoot";
import {
    borderColor,
    colors,
    EmptyState,
    InfoBar,
    PreviewBadge,
    useSharedStyles,
} from "./sqlAppParts";
import { useSqlAppSelector } from "./sqlAppSelector";
import { useSqlApp } from "./sqlAppStateProvider";
import { TemplateTile } from "./templateTile";

export const useGalleryStyles = makeStyles({
    page: {
        maxWidth: "1240px",
        margin: "0 auto",
        padding: "20px 24px 32px",
        display: "flex",
        flexDirection: "column",
        gap: "16px",
        boxSizing: "border-box",
    },
    pageNarrow: {
        padding: "16px 16px 32px",
    },
    hero: {
        display: "flex",
        flexDirection: "column",
        gap: "4px",
    },
    titleRow: {
        display: "flex",
        alignItems: "center",
        gap: "8px",
        flexWrap: "wrap",
    },
    h1: {
        margin: 0,
        fontSize: "20px",
        lineHeight: "28px",
        fontWeight: 600,
        outline: "none",
    },
    subhead: {
        margin: 0,
        color: colors.muted,
    },
    idea: {
        display: "flex",
        flexDirection: "column",
        gap: "6px",
        maxWidth: "760px",
        marginTop: "8px",
    },
    ideaRow: {
        display: "flex",
        gap: "8px",
        alignItems: "flex-start",
    },
    ideaInput: {
        flex: "1 1 auto",
        minWidth: 0,
        "& textarea": {
            resize: "none",
            minHeight: "26px",
            lineHeight: "18px",
            padding: "3px 6px",
            overflowY: "hidden",
        },
    },
    suggestions: {
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        gap: "6px",
    },
    suggestion: {
        fontWeight: 400,
        minWidth: "auto",
    },
    closest: {
        display: "flex",
        flexWrap: "wrap",
        gap: "4px 10px",
        alignItems: "baseline",
        fontSize: "12px",
    },
    controls: {
        position: "sticky",
        top: 0,
        zIndex: 2,
        backgroundColor: "var(--vscode-editor-background)",
        display: "flex",
        flexDirection: "column",
        gap: "10px",
        padding: "6px 0 10px",
        borderBottom: `1px solid ${borderColor}`,
    },
    tabCount: {
        marginLeft: "6px",
        color: colors.muted,
        fontVariantNumeric: "tabular-nums",
    },
    filterRow: {
        display: "flex",
        flexWrap: "wrap",
        gap: "6px",
        alignItems: "center",
    },
    search: {
        width: "220px",
        maxWidth: "100%",
    },
    searchNarrow: {
        flex: "1 1 160px",
        width: "auto",
    },
    spacer: {
        flex: "1 1 auto",
    },
    grid: {
        display: "grid",
        gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))",
        gap: "16px",
    },
    sectionHead: {
        display: "flex",
        alignItems: "baseline",
        justifyContent: "space-between",
        gap: "8px",
    },
    resultCount: {
        color: colors.muted,
        fontSize: "12px",
    },
    below: {
        color: colors.muted,
        display: "flex",
        gap: "6px",
        flexWrap: "wrap",
    },
});

export const GalleryPage: React.FC = () => {
    const classes = useGalleryStyles();
    const shared = useSharedStyles();
    const loc = locConstants.sqlApp;
    const catalog = useSqlAppSelector((s) => s.catalog);
    const catalogStatus = useSqlAppSelector((s) => s.catalogStatus);
    const deepLink = useSqlAppSelector((s) => s.deepLink);
    const { layout, action, openExternal, announce } = useSqlApp();
    const { filters, setFilters } = useGalleryState();
    // eslint-disable-next-line no-restricted-syntax -- React refs start as null
    const ideaRef = useRef<HTMLTextAreaElement>(null);
    const narrow = layout === "narrow";

    const items = useMemo(() => core.filterItems(catalog, filters), [catalog, filters]);
    const unfiltered = core.isUnfiltered(filters);
    const startHere = catalog.collections.find((c) => c.id === "start-here");

    // Announce result count changes, not the first render.
    const firstCount = useRef(true);
    useEffect(() => {
        if (firstCount.current) {
            firstCount.current = false;
            return;
        }
        if (filters.tab === "apps") {
            announce(loc.templateCount(items.length));
        }
    }, [items.length]);

    const focusIdea = () => {
        ideaRef.current?.scrollIntoView({ block: "center" });
        ideaRef.current?.focus();
    };

    const setTab = (tab: FilterState["tab"]) => setFilters((prev) => ({ ...prev, tab }));
    const placeholder =
        filters.tab === "blocks"
            ? loc.searchBlocks
            : filters.tab === "prompts"
              ? loc.searchPrompts
              : loc.searchTemplates;

    return (
        <main className={mergeClasses(classes.page, narrow && classes.pageNarrow)}>
            {catalogStatus?.banner === "offline" && (
                <InfoBar intent="info">{loc.offlineBanner}</InfoBar>
            )}
            {catalogStatus?.banner === "fallback" && (
                <InfoBar
                    intent="warning"
                    actions={
                        <Button size="small" onClick={() => action("retryCatalog", {})}>
                            {loc.retry}
                        </Button>
                    }>
                    {loc.fallbackBanner}
                </InfoBar>
            )}
            {deepLink?.kind === "unknownTemplate" && (
                <InfoBar
                    intent="warning"
                    onDismiss={() => action("dismissDeepLink", {})}
                    actions={
                        <Button
                            size="small"
                            onClick={() => openExternal("vscode:extension/ms-mssql.mssql")}>
                            {loc.update}
                        </Button>
                    }>
                    {loc.newerTemplate}
                </InfoBar>
            )}

            <header className={classes.hero}>
                <div className={classes.titleRow}>
                    <h1 className={classes.h1}>{loc.pageTitle}</h1>
                    <PreviewBadge />
                </div>
                <p className={classes.subhead}>{loc.subhead}</p>
                <IdeaBox inputRef={ideaRef} />
            </header>

            <div className={classes.controls}>
                <TabList
                    size="small"
                    selectedValue={filters.tab}
                    onTabSelect={(_, data) => setTab(data.value as FilterState["tab"])}
                    aria-label={loc.galleryTabs}>
                    <Tab value="apps">
                        {loc.tabApps}
                        <span className={classes.tabCount}>{catalog.items.length}</span>
                    </Tab>
                    <Tab value="blocks">
                        {loc.tabBlocks}
                        <span className={classes.tabCount}>{catalog.blocks.length}</span>
                    </Tab>
                    <Tab value="prompts">
                        {loc.tabPrompts}
                        <span className={classes.tabCount}>{catalog.prompts.length}</span>
                    </Tab>
                </TabList>
                {filters.tab === "apps" && !narrow && <CategoryPills />}
                <div className={classes.filterRow}>
                    {filters.tab === "apps" && narrow && <CategoryMenu />}
                    <SearchBox
                        size="small"
                        className={mergeClasses(classes.search, narrow && classes.searchNarrow)}
                        placeholder={placeholder}
                        aria-label={placeholder}
                        value={filters.q}
                        onChange={(_, data) =>
                            setFilters((prev) => ({ ...prev, q: data.value.slice(0, 100) }))
                        }
                    />
                    {filters.tab === "apps" &&
                        (narrow ? (
                            <FiltersPopover />
                        ) : (
                            facetMenus().map((m) => <FacetMenu key={m.id} menu={m} />)
                        ))}
                    {filters.tab === "apps" && (
                        <>
                            <span className={classes.spacer} />
                            <SortMenu />
                        </>
                    )}
                </div>
                {filters.tab === "apps" && <ActiveChips catalog={catalog} />}
            </div>

            {filters.tab === "blocks" && <BlocksTab />}
            {filters.tab === "prompts" && <PromptsTab />}
            {filters.tab === "apps" && (
                <>
                    {unfiltered && startHere && (
                        <section className={shared.section} aria-labelledby="start-here">
                            <h2 id="start-here" className={shared.sectionHeading}>
                                {startHere.title}
                            </h2>
                            <div className={classes.grid}>
                                {core.collectionItems(catalog, startHere.id).map((item) => (
                                    <TemplateTile key={item.id} item={item} />
                                ))}
                            </div>
                        </section>
                    )}
                    <section className={shared.section} aria-labelledby="all-templates">
                        <div className={classes.sectionHead}>
                            <h2 id="all-templates" className={shared.sectionHeading}>
                                {loc.allTemplates}
                            </h2>
                            <span className={classes.resultCount}>
                                {loc.templateCount(items.length)}
                            </span>
                        </div>
                        {items.length === 0 ? (
                            <EmptyState
                                icon={<Search24Regular />}
                                text={loc.noResults}
                                actions={
                                    <>
                                        <Button
                                            size="small"
                                            appearance="primary"
                                            onClick={() => setFilters(resetFilters)}>
                                            {loc.clearFilters}
                                        </Button>
                                        <Button size="small" onClick={focusIdea}>
                                            {loc.describeInstead}
                                        </Button>
                                    </>
                                }
                            />
                        ) : (
                            <div className={classes.grid}>
                                {items.map((item) => (
                                    <TemplateTile key={item.id} item={item} />
                                ))}
                            </div>
                        )}
                        {!unfiltered && items.length > 0 && (
                            <div className={classes.below}>
                                <span>{loc.notWhatYouNeed}</span>
                                <button
                                    type="button"
                                    className={shared.linkButton}
                                    onClick={focusIdea}>
                                    {loc.describeYourApp}
                                </button>
                            </div>
                        )}
                    </section>
                </>
            )}
        </main>
    );
};

/** C9 idea box, VS Code: Build opens the Build panel with the generic brief and the text. */
const IdeaBox: React.FC<{ inputRef: React.RefObject<HTMLTextAreaElement | null> }> = ({
    inputRef,
}) => {
    const classes = useGalleryStyles();
    const shared = useSharedStyles();
    const loc = locConstants.sqlApp;
    const catalog = useSqlAppSelector((s) => s.catalog);
    const { idea, setIdea } = useGalleryState();
    const { action, rememberOpener } = useSqlApp();
    const { navigate } = useRouter();
    const { minLength, maxLength } = catalog.ideas;
    const trimmed = idea.trim();
    const closest = useMemo(
        () => (trimmed.length >= 3 ? core.closestTemplates(catalog, trimmed, 3) : []),
        [catalog, trimmed],
    );

    // Grow from one to four lines.
    useLayoutEffect(() => {
        const el = inputRef.current;
        if (!el) {
            return;
        }
        el.style.height = "auto";
        const max = 4 * 18 + 8;
        el.style.height = `${Math.min(el.scrollHeight + 2, max)}px`;
        el.style.overflowY = el.scrollHeight + 2 > max ? "auto" : "hidden";
    }, [idea]);

    const canBuild = trimmed.length >= minLength;
    const build = () => {
        if (!canBuild) {
            return;
        }
        rememberOpener();
        action("openBuild", {
            target: { kind: "idea", idea: core.sanitizeUserText(trimmed, maxLength) },
        });
    };

    return (
        <div className={classes.idea}>
            <div className={classes.ideaRow}>
                <Textarea
                    className={classes.ideaInput}
                    textarea={{ ref: inputRef, rows: 1 }}
                    value={idea}
                    maxLength={maxLength}
                    placeholder={loc.ideaPlaceholder}
                    aria-label={loc.ideaPlaceholder}
                    aria-describedby="idea-help"
                    onChange={(_, data) => setIdea(data.value.slice(0, maxLength))}
                    onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                            e.preventDefault();
                            build();
                        }
                    }}
                />
                <Button
                    appearance="primary"
                    disabled={!canBuild}
                    onClick={build}
                    title={canBuild ? undefined : loc.ideaTooShort(minLength)}>
                    {loc.build}
                </Button>
            </div>
            <span id="idea-help" className={`${shared.muted} ${shared.small}`}>
                {idea.length >= 400 ? loc.ideaCounter(idea.length, maxLength) : ""}
            </span>
            {closest.length > 0 && (
                <div className={classes.closest}>
                    <span className={shared.muted}>{loc.closestTemplates}</span>
                    {closest.map((item) => (
                        <button
                            key={item.id}
                            type="button"
                            className={shared.linkButton}
                            onClick={() => navigate({ page: "detail", templateId: item.id })}>
                            {item.title}
                        </button>
                    ))}
                </div>
            )}
            <div className={classes.suggestions}>
                <span className={`${shared.muted} ${shared.small}`}>{loc.tryLabel}</span>
                {catalog.ideas.suggestions.map((s) => (
                    <Button
                        key={s}
                        size="small"
                        shape="circular"
                        appearance="outline"
                        className={classes.suggestion}
                        onClick={() => {
                            setIdea(s);
                            inputRef.current?.focus();
                        }}>
                        {s}
                    </Button>
                ))}
                <Button
                    size="small"
                    shape="circular"
                    appearance="outline"
                    className={classes.suggestion}
                    icon={<Sparkle16Regular />}
                    onClick={() => {
                        setIdea(core.surpriseIdea(catalog, Math.floor(Math.random() * 1000)));
                        inputRef.current?.focus();
                    }}>
                    {loc.surpriseMe}
                </Button>
            </div>
        </div>
    );
};
