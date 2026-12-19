/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { Link, mergeClasses, SearchBox, Text, ToggleButton } from "@fluentui/react-components";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
    ChevronDown16Regular,
    ChevronRight16Regular,
    Database16Regular,
    ErrorCircleRegular,
} from "@fluentui/react-icons";
import { KeyboardEvent, ReactNode, useEffect, useMemo, useRef, useState } from "react";
import {
    SqlArtifactTypes,
    SqlCollectionInfo,
    SqlDbInfo,
} from "../../../../../sharedInterfaces/fabric";
import { ApiStatus, Status } from "../../../../../sharedInterfaces/webview";
import { locConstants as Loc } from "../../../../common/locConstants";
import { KeyCode } from "../../../../common/keys";
import { useVscodeWebview } from "../../../../common/vscodeWebviewProvider";
import { getItemIconUrl } from "../browseIcons";
import { HighlightedText, matchesQuery } from "../highlightedText.component";
import { ALL_TYPES } from "../../browseState";
import { GRID_ROW_HEIGHT, useSqlExplorerStyles } from "./sqlExplorer.styles";
import { SkeletonRows } from "./explorerSkeleton.component";
import { useAnnouncement } from "../../connectionDialogSelector";

/**
 * What the user wants after picking a database: only to select it (click, Space), to move on to
 * the next field (Enter), or to connect right away (Ctrl+Enter).
 */
export type SelectIntent = "select" | "next" | "connect";

/** One row of the grid: an item, or (Azure) a server and the databases under it. */
interface GridRow {
    id: string;
    item: SqlDbInfo;
    name: string;
    detail: string;
    kind: "item" | "server" | "database";
    databaseCount?: number;
    isExpanded?: boolean;
}

const typeChips = [
    { value: ALL_TYPES, label: () => Loc.connectionDialog.allTypes },
    { value: SqlArtifactTypes.SqlDatabase, label: () => Loc.connectionDialog.sqlDatabaseChip },
    {
        value: SqlArtifactTypes.SqlAnalyticsEndpoint,
        label: () => Loc.connectionDialog.analyticsEndpointChip,
    },
    { value: SqlArtifactTypes.Warehouse, label: () => Loc.connectionDialog.warehouseChip },
];

function sortDatabaseNames(names: string[]): string[] {
    return [...names].sort((a, b) => {
        if (a.toLowerCase() === "master") return -1;
        if (b.toLowerCase() === "master") return 1;
        return a.localeCompare(b);
    });
}

/** Builds the Azure rows: servers, and the databases of expanded or matching servers. */
function buildServerRows(servers: SqlDbInfo[], query: string, expanded: Set<string>): GridRow[] {
    const searching = query.trim().length > 0;
    const rows: GridRow[] = [];

    for (const server of servers) {
        const serverMatches =
            matchesQuery(server.displayName, query) || matchesQuery(server.resourceGroup, query);
        const matchingDatabases = searching
            ? server.databases.filter((db) => matchesQuery(db, query))
            : server.databases;
        if (!serverMatches && matchingDatabases.length === 0) {
            continue;
        }

        // While searching, open servers whose databases match so the matches show.
        const isExpanded =
            expanded.has(server.id) ||
            (searching && matchingDatabases.length > 0 && !serverMatches);

        rows.push({
            id: server.id,
            item: server,
            name: server.displayName,
            detail: server.resourceGroup ?? "",
            kind: "server",
            databaseCount: server.databases.length,
            isExpanded,
        });

        if (isExpanded) {
            for (const dbName of sortDatabaseNames(
                serverMatches ? server.databases : matchingDatabases,
            )) {
                rows.push({
                    id: `${server.id}::${dbName}`,
                    item: {
                        ...server,
                        id: `${server.id}::${dbName}`,
                        displayName: dbName,
                        databases: [dbName],
                    },
                    name: dbName,
                    detail: "",
                    kind: "database",
                });
            }
        }
    }
    return rows;
}

/** Builds the Fabric rows: one per database, endpoint, or warehouse. */
function buildItemRows(items: SqlDbInfo[], query: string, typeFilter: string): GridRow[] {
    return items
        .filter((item) => typeFilter === ALL_TYPES || item.type === typeFilter)
        .map((item) => ({
            id: item.id,
            item,
            name: item.displayName,
            detail: getTypeDisplayName(item.type),
            kind: "item" as const,
        }))
        .filter((row) => matchesQuery(row.name, query) || matchesQuery(row.detail, query));
}

/** The servers or databases of the selected subscription or workspace. */
export const SqlCollectionContentsList = ({
    variant,
    collection,
    loadStatus,
    query,
    onQueryChange,
    typeFilter,
    onTypeFilterChange,
    expandedServerIds,
    onExpandedServerIdsChange,
    selectedItemId,
    onSelectItem,
    searchPlaceholder,
    selectCollectionMessage,
    loadingCollectionsMessage,
    errorLoadingCollectionsMessage,
    loadingDatabasesMessage,
    errorLoadingDatabasesMessage,
    noDatabasesInCollectionMessage,
    onSignIntoTenant,
    onRetry,
}: SqlCollectionContentsListProps) => {
    const styles = useSqlExplorerStyles();
    const { themeKind: theme } = useVscodeWebview();
    // eslint-disable-next-line no-restricted-syntax -- React refs start as null
    const scrollRef = useRef<HTMLDivElement | null>(null);
    const [focusIndex, setFocusIndex] = useState(0);
    const [shouldFocusRow, setShouldFocusRow] = useState(false);

    const isAzure = variant === "azure";
    const expanded = useMemo(() => new Set(expandedServerIds), [expandedServerIds]);
    const items = collection?.databases ?? [];

    const rows = useMemo(
        () =>
            isAzure
                ? buildServerRows(items, query, expanded)
                : buildItemRows(items, query, typeFilter),
        [isAzure, items, query, expanded, typeFilter],
    );

    const virtualizer = useVirtualizer({
        count: rows.length,
        getScrollElement: () => scrollRef.current,
        estimateSize: () => GRID_ROW_HEIGHT,
        overscan: 8,
    });

    // Keep the roving focus index on a row that exists.
    useEffect(() => {
        if (focusIndex >= rows.length && rows.length > 0) {
            setFocusIndex(rows.length - 1);
        }
    }, [rows.length, focusIndex]);

    // Move DOM focus after arrow keys scroll a new row into view.
    useEffect(() => {
        if (!shouldFocusRow) {
            return;
        }
        const element = scrollRef.current?.querySelector<HTMLElement>(
            `[data-index="${focusIndex}"]`,
        );
        element?.focus();
        setShouldFocusRow(false);
    });

    const countText = !collection
        ? undefined
        : isAzure
          ? Loc.connectionDialog.serverAndDatabaseCount(
                items.length,
                items.reduce((sum, server) => sum + server.databases.length, 0),
            )
          : Loc.connectionDialog.itemCount(items.length);

    const isFiltered = query.trim().length > 0 || (!isAzure && typeFilter !== ALL_TYPES);
    useAnnouncement(
        collection?.loadStatus.status !== ApiStatus.Loaded
            ? undefined
            : isFiltered
              ? Loc.connectionDialog.searchResultCount(rows.length)
              : countText &&
                Loc.connectionDialog.listCountAnnouncement(collection.displayName, countText),
    );

    function toggleServer(serverId: string, open?: boolean) {
        const isOpen = expanded.has(serverId);
        if (open === isOpen) {
            return;
        }
        onExpandedServerIdsChange(
            isOpen
                ? expandedServerIds.filter((id) => id !== serverId)
                : [...expandedServerIds, serverId],
        );
    }

    function activate(row: GridRow, intent: SelectIntent = "select") {
        if (row.kind === "server") {
            toggleServer(row.id);
        } else {
            onSelectItem(row.id, row.item, intent);
        }
    }

    function moveFocus(index: number) {
        const next = Math.max(0, Math.min(rows.length - 1, index));
        setFocusIndex(next);
        virtualizer.scrollToIndex(next);
        setShouldFocusRow(true);
    }

    function handleRowKeyDown(e: KeyboardEvent, row: GridRow, index: number) {
        switch (e.code) {
            case KeyCode.Enter:
            case "NumpadEnter":
                activate(row, e.ctrlKey || e.metaKey ? "connect" : "next");
                break;
            case KeyCode.Space:
                activate(row);
                break;
            case KeyCode.ArrowDown:
                moveFocus(index + 1);
                break;
            case KeyCode.ArrowUp:
                moveFocus(index - 1);
                break;
            case "Home":
                moveFocus(0);
                break;
            case "End":
                moveFocus(rows.length - 1);
                break;
            case KeyCode.ArrowRight:
                if (row.kind === "server") {
                    toggleServer(row.id, true);
                }
                break;
            case KeyCode.ArrowLeft:
                if (row.kind === "server") {
                    toggleServer(row.id, false);
                }
                break;
            default:
                return;
        }
        e.preventDefault();
    }

    const renderMessage = (content: ReactNode) => (
        <div className={styles.messageContainer} role="status" aria-live="polite">
            {content}
        </div>
    );

    const renderError = (message: string | undefined, collectionLevel: boolean) =>
        renderMessage(
            <>
                <ErrorCircleRegular className={styles.errorIcon} />
                <Text>{message}</Text>
                {collectionLevel && onSignIntoTenant && (
                    <Link onClick={onSignIntoTenant}>{Loc.common.signIn}</Link>
                )}
                {collectionLevel && !onSignIntoTenant && onRetry && (
                    <Link onClick={onRetry}>{Loc.common.retry}</Link>
                )}
            </>,
        );

    const skeleton = (label: string) => <SkeletonRows count={9} columns={2} label={label} />;

    const renderBody = (): ReactNode => {
        switch (loadStatus.status) {
            case ApiStatus.NotStarted:
                return undefined;
            case ApiStatus.Loading:
                return skeleton(loadingCollectionsMessage ?? "");
            case ApiStatus.Error:
                return renderError(loadStatus.message ?? errorLoadingCollectionsMessage, true);
        }

        if (!collection) {
            return renderMessage(loadStatus.message ?? selectCollectionMessage);
        }

        switch (collection.loadStatus.status) {
            case ApiStatus.NotStarted:
            case ApiStatus.Loading:
                return skeleton(loadingDatabasesMessage?.(collection.displayName) ?? "");
            case ApiStatus.Error:
                return renderError(
                    collection.loadStatus.message ?? errorLoadingDatabasesMessage,
                    false,
                );
        }

        if (items.length === 0) {
            return renderMessage(noDatabasesInCollectionMessage?.(collection.displayName));
        }

        return (
            <>
                <div className={styles.gridHeader} role="row">
                    <span className={styles.nameColumn} role="columnheader">
                        {Loc.connectionDialog.nameColumnHeader}
                    </span>
                    <span className={styles.secondColumn} role="columnheader">
                        {isAzure
                            ? Loc.connectionDialog.resourceGroupColumnHeader
                            : Loc.connectionDialog.typeColumnHeader}
                    </span>
                </div>
                <div className={styles.gridScroll} ref={scrollRef}>
                    <div style={{ height: virtualizer.getTotalSize(), position: "relative" }}>
                        {virtualizer.getVirtualItems().map((virtualRow) => {
                            const row = rows[virtualRow.index];
                            const isSelected = row.kind !== "server" && row.id === selectedItemId;
                            return (
                                <div
                                    key={row.id}
                                    data-index={virtualRow.index}
                                    role="row"
                                    aria-selected={row.kind === "server" ? undefined : isSelected}
                                    aria-expanded={
                                        row.kind === "server" ? row.isExpanded : undefined
                                    }
                                    aria-level={
                                        isAzure ? (row.kind === "database" ? 2 : 1) : undefined
                                    }
                                    tabIndex={virtualRow.index === focusIndex ? 0 : -1}
                                    className={mergeClasses(
                                        styles.gridRow,
                                        isSelected && styles.gridRowSelected,
                                    )}
                                    style={{
                                        position: "absolute",
                                        top: 0,
                                        left: 0,
                                        right: 0,
                                        transform: `translateY(${virtualRow.start}px)`,
                                    }}
                                    onClick={() => {
                                        setFocusIndex(virtualRow.index);
                                        activate(row);
                                    }}
                                    onKeyDown={(e) => handleRowKeyDown(e, row, virtualRow.index)}>
                                    <span
                                        className={styles.nameColumn}
                                        role="gridcell"
                                        style={{ paddingLeft: row.kind === "database" ? 24 : 0 }}
                                        title={row.name}>
                                        {row.kind === "server" &&
                                            (row.isExpanded ? (
                                                <ChevronDown16Regular className={styles.chevron} />
                                            ) : (
                                                <ChevronRight16Regular className={styles.chevron} />
                                            ))}
                                        {row.kind === "database" ? (
                                            <Database16Regular className={styles.itemIcon} />
                                        ) : (
                                            <img
                                                src={getItemIconUrl(row.item.type, theme)}
                                                alt=""
                                                className={styles.itemIcon}
                                            />
                                        )}
                                        <span
                                            className={mergeClasses(
                                                styles.itemName,
                                                row.kind === "server" && styles.serverName,
                                            )}>
                                            <HighlightedText text={row.name} query={query} />
                                        </span>
                                        {row.kind === "server" && (
                                            <span className={styles.countBadge}>
                                                {row.databaseCount}
                                            </span>
                                        )}
                                    </span>
                                    <span
                                        className={styles.secondColumn}
                                        role="gridcell"
                                        title={row.detail}>
                                        <HighlightedText text={row.detail} query={query} />
                                    </span>
                                </div>
                            );
                        })}
                    </div>
                </div>
            </>
        );
    };

    return (
        <div
            className={styles.contentPane}
            role={collection && items.length > 0 ? (isAzure ? "treegrid" : "grid") : undefined}
            aria-label={collection?.displayName}>
            <div className={styles.contentHeader}>
                <div className={styles.contentTitleRow}>
                    <div className={styles.contentTitle}>
                        {collection && (
                            <>
                                <span className={styles.contentName} title={collection.displayName}>
                                    {collection.displayName}
                                </span>
                                {collection.loadStatus.status === ApiStatus.Loaded && (
                                    <span className={styles.contentCount}>{countText}</span>
                                )}
                            </>
                        )}
                    </div>
                    <SearchBox
                        className={styles.contentSearch}
                        size="small"
                        placeholder={searchPlaceholder}
                        aria-label={searchPlaceholder}
                        value={query}
                        onChange={(_e, data) => onQueryChange(data.value ?? "")}
                    />
                </div>
                {!isAzure && (
                    <div
                        className={styles.chips}
                        role="radiogroup"
                        aria-label={Loc.connectionDialog.filterByType}>
                        {typeChips.map((chip) => {
                            const checked = typeFilter === chip.value;
                            return (
                                <ToggleButton
                                    key={chip.value}
                                    size="small"
                                    role="radio"
                                    aria-checked={checked}
                                    checked={checked}
                                    appearance={checked ? "primary" : "subtle"}
                                    className={mergeClasses(
                                        styles.chip,
                                        checked && styles.chipSelected,
                                    )}
                                    onClick={() => onTypeFilterChange(chip.value)}>
                                    {chip.label()}
                                </ToggleButton>
                            );
                        })}
                    </div>
                )}
            </div>
            {renderBody()}
        </div>
    );
};

export function getTypeDisplayName(artifactType: string): string {
    switch (artifactType) {
        case SqlArtifactTypes.SqlDatabase:
            return Loc.connectionDialog.sqlDatabase;
        case SqlArtifactTypes.SqlAnalyticsEndpoint:
            return Loc.connectionDialog.sqlAnalyticsEndpoint;
        case SqlArtifactTypes.Warehouse:
            return Loc.connectionDialog.warehouse;
        case "AzureSqlServer":
            return Loc.connectionDialog.azureSqlServer;
        case "AzureSqlManagedInstance":
            return Loc.connectionDialog.azureSqlManagedInstance;
        case "AzureSynapseAnalytics":
            return Loc.connectionDialog.azureSynapseAnalytics;
        default:
            return artifactType;
    }
}

export interface SqlCollectionContentsListProps {
    /** Azure shows servers with expandable databases; Fabric shows items with type chips. */
    variant: "azure" | "fabric";
    collection: SqlCollectionInfo | undefined;
    /** Load status of the collection list */
    loadStatus: Status;
    query: string;
    onQueryChange: (query: string) => void;
    typeFilter: string;
    onTypeFilterChange: (typeFilter: string) => void;
    expandedServerIds: string[];
    onExpandedServerIdsChange: (ids: string[]) => void;
    selectedItemId: string | undefined;
    onSelectItem: (itemId: string, item: SqlDbInfo, intent: SelectIntent) => void;
    searchPlaceholder: string;
    selectCollectionMessage?: string;
    loadingCollectionsMessage?: string;
    errorLoadingCollectionsMessage?: string;
    loadingDatabasesMessage?: (collectionName?: string) => string;
    errorLoadingDatabasesMessage?: string;
    noDatabasesInCollectionMessage?: (collectionName?: string) => string;
    /** Callback to sign into the tenant when not signed in */
    onSignIntoTenant?: () => void;
    /** Loads again after a failure */
    onRetry?: () => void;
}
