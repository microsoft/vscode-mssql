/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import {
    createTableColumn,
    DataGridHeaderCell,
    Link,
    mergeClasses,
    SearchBox,
    TableColumnDefinition,
    TableColumnSizingOptions,
    Text,
    ToggleButton,
    useFluent,
    useScrollbarWidth,
} from "@fluentui/react-components";
import {
    DataGrid,
    DataGridBody,
    DataGridCell,
    DataGridHeader,
    DataGridRow,
    RowRenderer,
} from "@fluentui-contrib/react-data-grid-react-window";
import {
    ChevronDown16Regular,
    ChevronRight16Regular,
    Database16Regular,
    ErrorCircleRegular,
} from "@fluentui/react-icons";
import {
    KeyboardEvent,
    memo,
    ReactNode,
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
} from "react";
import {
    SqlArtifactTypes,
    SqlCollectionInfo,
    SqlDbInfo,
} from "../../../../../sharedInterfaces/fabric";
import { ApiStatus, ColorThemeKind, Status } from "../../../../../sharedInterfaces/webview";
import { locConstants as Loc } from "../../../../common/locConstants";
import { KeyCode } from "../../../../common/keys";
import { useVscodeWebview } from "../../../../common/vscodeWebviewProvider";
import { ItemIcon } from "../browseIcons";
import { HighlightedText, matchesQuery } from "../../../../common/highlightedText.component";
import { ALL_TYPES, BrowseSortColumn } from "../../browseState";
import { GRID_HEADER_HEIGHT, GRID_ROW_HEIGHT, useSqlExplorerStyles } from "./sqlExplorer.styles";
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

export interface GridSort {
    column: BrowseSortColumn;
    descending: boolean;
}

const nameCollator = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });

/** Orders by the sort column, then by name, so that equal values keep a stable order. */
function compareBy<T>(sort: GridSort, name: (x: T) => string, detail: (x: T) => string) {
    return (a: T, b: T) => {
        const primary =
            sort.column === "detail"
                ? nameCollator.compare(detail(a), detail(b)) ||
                  nameCollator.compare(name(a), name(b))
                : nameCollator.compare(name(a), name(b));
        return sort.descending ? -primary : primary;
    };
}

/** Builds the Azure rows: servers, and the databases of expanded or matching servers. */
function buildServerRows(
    servers: SqlDbInfo[],
    query: string,
    expanded: Set<string>,
    sort: GridSort,
): GridRow[] {
    const searching = query.trim().length > 0;
    const rows: GridRow[] = [];
    const sortedServers = [...servers].sort(
        compareBy<SqlDbInfo>(
            sort,
            (server) => server.displayName,
            (server) => server.resourceGroup ?? "",
        ),
    );

    for (const server of sortedServers) {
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
function buildItemRows(
    items: SqlDbInfo[],
    query: string,
    typeFilter: string,
    sort: GridSort,
): GridRow[] {
    return items
        .filter((item) => typeFilter === ALL_TYPES || item.type === typeFilter)
        .map((item) => ({
            id: item.id,
            item,
            name: item.displayName,
            detail: getTypeDisplayName(item.type),
            kind: "item" as const,
        }))
        .filter((row) => matchesQuery(row.name, query) || matchesQuery(row.detail, query))
        .sort(
            compareBy<GridRow>(
                sort,
                (row) => row.name,
                (row) => row.detail,
            ),
        );
}

const columnSizingOptions: TableColumnSizingOptions = {
    name: { minWidth: 120, defaultWidth: 320, idealWidth: 320 },
    detail: { minWidth: 80, defaultWidth: 200, idealWidth: 200 },
};

/**
 * The rows are already in display order (Azure keeps each server's databases under it), so the
 * grid's own sort must not reorder them. A stable sort with an equal compare keeps that order,
 * while the grid still shows the sort state in its headers. Fluent treats a column as sortable
 * only when its compare function declares parameters, so this one declares both.
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
const keepOrder = (_a: GridRow, _b: GridRow) => 0;

/**
 * Cell contents are memoized: resizing a column or the grid changes only the cell widths, so the
 * icons and highlighted names do not render again on every frame of a resize.
 */
const NameCell = memo(function NameCell({
    row,
    query,
    theme,
}: {
    row: GridRow;
    query: string;
    theme: ColorThemeKind;
}) {
    const styles = useSqlExplorerStyles();
    return (
        <div
            className={styles.nameCell}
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
                <ItemIcon type={row.item.type} theme={theme} className={styles.itemIcon} />
            )}
            <span
                className={mergeClasses(
                    styles.itemName,
                    row.kind === "server" && styles.serverName,
                )}>
                <HighlightedText text={row.name} query={query} />
            </span>
            {row.kind === "server" && (
                <span className={styles.countBadge}>{row.databaseCount}</span>
            )}
        </div>
    );
});

const DetailCell = memo(function DetailCell({ text, query }: { text: string; query: string }) {
    const styles = useSqlExplorerStyles();
    return (
        <span className={styles.detailCell} title={text}>
            <HighlightedText text={text} query={query} />
        </span>
    );
});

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
    sort,
    onSortChange,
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
    const { targetDocument } = useFluent();
    const scrollbarWidth = useScrollbarWidth({ targetDocument }) ?? 0;
    // eslint-disable-next-line no-restricted-syntax -- React refs start as null
    const gridAreaRef = useRef<HTMLDivElement | null>(null);
    const listRef = useRef<{ scrollToItem: (index: number, align?: string) => void }>(undefined);
    const [gridAreaHeight, setGridAreaHeight] = useState(0);
    const [focusIndex, setFocusIndex] = useState(0);
    const [shouldFocusRow, setShouldFocusRow] = useState(false);

    const isAzure = variant === "azure";
    const expanded = useMemo(() => new Set(expandedServerIds), [expandedServerIds]);
    const items = collection?.databases ?? [];

    const rows = useMemo(
        () =>
            isAzure
                ? buildServerRows(items, query, expanded, sort)
                : buildItemRows(items, query, typeFilter, sort),
        [isAzure, items, query, expanded, typeFilter, sort],
    );

    // The virtualized body needs a pixel height: the grid area less the header row.
    const hasGrid = !!collection && collection.loadStatus.status === ApiStatus.Loaded;
    useEffect(() => {
        const area = gridAreaRef.current;
        if (!area) {
            return;
        }
        const measure = () => setGridAreaHeight(area.clientHeight);
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(area);
        return () => observer.disconnect();
    }, [hasGrid]);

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
        const element = gridAreaRef.current?.querySelector<HTMLElement>(
            `[data-row-index="${focusIndex}"]`,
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
        listRef.current?.scrollToItem(next, "smart");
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

    const detailHeader = isAzure
        ? Loc.connectionDialog.resourceGroupColumnHeader
        : Loc.connectionDialog.typeColumnHeader;

    const columns: TableColumnDefinition<GridRow>[] = useMemo(
        () => [
            createTableColumn<GridRow>({
                columnId: "name",
                compare: keepOrder,
                renderHeaderCell: () => Loc.connectionDialog.nameColumnHeader,
                renderCell: (row) => <NameCell row={row} query={query} theme={theme} />,
            }),
            createTableColumn<GridRow>({
                columnId: "detail",
                compare: keepOrder,
                renderHeaderCell: () => detailHeader,
                renderCell: (row) => <DetailCell text={row.detail} query={query} />,
            }),
        ],
        [theme, query, detailHeader],
    );

    const renderRow: RowRenderer<GridRow> = ({ item: row, rowId }, style, index) => {
        const isSelected = row.kind !== "server" && row.id === selectedItemId;
        return (
            <DataGridRow<GridRow>
                key={rowId}
                data-row-index={index}
                aria-selected={row.kind === "server" ? undefined : isSelected}
                aria-expanded={row.kind === "server" ? row.isExpanded : undefined}
                tabIndex={index === focusIndex ? 0 : -1}
                className={mergeClasses(styles.gridRow, isSelected && styles.gridRowSelected)}
                style={style}
                onClick={() => {
                    setFocusIndex(index);
                    activate(row);
                }}
                onKeyDown={(e: KeyboardEvent) => handleRowKeyDown(e, row, index)}>
                {({ renderCell, columnId }) => (
                    <DataGridCell
                        focusMode="none"
                        className={columnId === "name" ? styles.nameGridCell : undefined}>
                        {renderCell(row)}
                    </DataGridCell>
                )}
            </DataGridRow>
        );
    };

    // react-window treats the row renderer as a component type: a new function identity would
    // remount every visible row and drop keyboard focus. Keep it stable and read the latest
    // closure through a ref.
    const renderRowRef = useRef(renderRow);
    renderRowRef.current = renderRow;
    const stableRenderRow = useCallback<RowRenderer<GridRow>>(
        (row, style, index, isScrolling) => renderRowRef.current(row, style, index, isScrolling),
        [],
    );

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
                <div className={styles.gridArea} ref={gridAreaRef}>
                    {gridAreaHeight > 0 && (
                        <DataGrid
                            aria-label={collection.displayName}
                            className={styles.dataGrid}
                            items={rows}
                            columns={columns}
                            getRowId={(row) => (row as GridRow).id}
                            focusMode="row_unstable"
                            sortable
                            sortState={{
                                sortColumn: sort.column,
                                sortDirection: sort.descending ? "descending" : "ascending",
                            }}
                            onSortChange={(_e, state) =>
                                onSortChange({
                                    column: state.sortColumn as BrowseSortColumn,
                                    descending: state.sortDirection === "descending",
                                })
                            }
                            resizableColumns
                            columnSizingOptions={columnSizingOptions}
                            size="extra-small">
                            <DataGridHeader
                                className={styles.gridHeader}
                                style={{ width: `calc(100% - ${scrollbarWidth}px)` }}>
                                <DataGridRow>
                                    {({
                                        renderHeaderCell,
                                    }: {
                                        renderHeaderCell: () => ReactNode;
                                    }) => (
                                        <DataGridHeaderCell className={styles.gridHeaderCell}>
                                            {renderHeaderCell()}
                                        </DataGridHeaderCell>
                                    )}
                                </DataGridRow>
                            </DataGridHeader>
                            <DataGridBody<GridRow>
                                itemSize={GRID_ROW_HEIGHT}
                                height={Math.max(0, gridAreaHeight - GRID_HEADER_HEIGHT)}
                                width="100%"
                                listProps={{ ref: listRef } as never}>
                                {stableRenderRow}
                            </DataGridBody>
                        </DataGrid>
                    )}
                </div>
            </>
        );
    };

    return (
        <div className={styles.contentPane}>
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
    sort: GridSort;
    onSortChange: (sort: GridSort) => void;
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
