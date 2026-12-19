/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import {
    DataGridHeader,
    DataGridHeaderCell,
    TableColumnDefinition,
    createTableColumn,
    Text,
    TableRowData,
    TableColumnSizingOptions,
    Menu,
    MenuTrigger,
    Tooltip,
    MenuButton,
    MenuList,
    MenuPopover,
    MenuItemRadio,
    MenuCheckedValueChangeEvent,
    MenuCheckedValueChangeData,
    Link,
    SearchBox,
} from "@fluentui/react-components";
import {
    DataGridBody,
    DataGrid,
    DataGridRow,
    DataGridCell,
} from "@fluentui-contrib/react-data-grid-react-window";
import {
    SqlDbInfo,
    SqlCollectionInfo,
    SqlArtifactTypes,
} from "../../../../../sharedInterfaces/fabric";
import {
    useState,
    useMemo,
    ReactNode,
    CSSProperties,
    KeyboardEvent,
    useRef,
    useLayoutEffect,
} from "react";
import {
    ErrorCircleRegular,
    ChevronRight16Regular,
    ChevronDown16Regular,
    Database16Regular,
} from "@fluentui/react-icons";
import { locConstants as Loc } from "../../../../common/locConstants";
import { KeyCode } from "../../../../common/keys";
import { EXPLORER_ROW_HEIGHT, useSqlExplorerStyles } from "./sqlExplorer.styles";
import { ApiStatus, Status } from "../../../../../sharedInterfaces/webview";
import { FilterIcon } from "../../../../common/icons/filter";
import { useVscodeWebview } from "../../../../common/vscodeWebviewProvider";
import { getItemIconUrl } from "../browseIcons";
import { HighlightedText, matchesQuery } from "../highlightedText.component";
import { SkeletonRows } from "./explorerSkeleton.component";

/** Height of the grid's column header row. */
const GRID_HEADER_HEIGHT = 28;

/** Tracks the height of an element, so the virtualized grid can fill its pane exactly. */
function useElementHeight<T extends HTMLElement>() {
    // eslint-disable-next-line no-restricted-syntax -- React refs start as null
    const ref = useRef<T | null>(null);
    const [height, setHeight] = useState(0);

    useLayoutEffect(() => {
        const element = ref.current;
        if (!element) {
            return;
        }
        setHeight(element.clientHeight);
        const observer = new ResizeObserver(() => setHeight(element.clientHeight));
        observer.observe(element);
        return () => observer.disconnect();
    }, []);

    return { ref, height };
}

export const SqlCollectionContentsList = ({
    onSelectDatabase,
    selectedWorkspace,
    loadStatus,
    showTypeFilter = true,
    showResourceGroupColumn = false,
    expandableServers = false,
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
    const [searchFilter, setSearchFilter] = useState("");
    const [selectedRowId, setSelectedRowId] = useState<string | undefined>(undefined);
    const [selectedTypeFilter, setSelectedTypeFilter] = useState<string>(
        ArtifactTypeFilter.ShowAll,
    );
    const [expandedServerIds, setExpandedServerIds] = useState<Set<string>>(new Set());
    const body = useElementHeight<HTMLDivElement>();

    //#region Hooks

    // The rows to show for the selected collection, filter, and search query.
    const items = useMemo(() => {
        if (!selectedWorkspace?.databases) {
            return [];
        }

        const servers = selectedWorkspace.databases;
        const q = searchFilter.trim().toLowerCase();

        if (expandableServers) {
            const result: SqlDbGridItem[] = [];
            for (const s of servers) {
                const serverNameMatch =
                    matchesQuery(s.displayName, q) || matchesQuery(s.resourceGroup, q);
                const matchingDbs = q
                    ? s.databases.filter((db) => matchesQuery(db, q))
                    : s.databases;

                if (!serverNameMatch && matchingDbs.length === 0) {
                    continue;
                }

                const isExpanded =
                    expandedServerIds.has(s.id) ||
                    (q.length > 0 && matchingDbs.length > 0 && !serverNameMatch);

                result.push({
                    ...s,
                    typeDisplayName: getTypeDisplayName(s.type),
                    isServerRow: true,
                    isExpanded,
                });

                if (isExpanded) {
                    const dbsToShow = serverNameMatch ? s.databases : matchingDbs;
                    const sortedDbs = [...dbsToShow].sort((a, b) => {
                        if (a.toLowerCase() === "master") return -1;
                        if (b.toLowerCase() === "master") return 1;
                        return a.localeCompare(b);
                    });
                    for (const dbName of sortedDbs) {
                        result.push({
                            id: `${s.id}::${dbName}`,
                            server: s.server,
                            displayName: dbName,
                            databases: [dbName],
                            type: s.type,
                            typeDisplayName: Loc.connectionDialog.databaseLabel,
                            collectionId: s.collectionId,
                            collectionName: s.collectionName,
                            tenantId: s.tenantId,
                            resourceGroup: s.resourceGroup,
                            isDatabaseRow: true,
                            parentServer: s,
                        });
                    }
                }
            }
            return result;
        }

        // Flat mode (Fabric)
        return servers
            .map((db) => ({ ...db, typeDisplayName: getTypeDisplayName(db.type) }))
            .filter(
                (item) =>
                    selectedTypeFilter === ArtifactTypeFilter.ShowAll ||
                    item.type === selectedTypeFilter,
            )
            .filter(
                (item) =>
                    matchesQuery(item.displayName, q) ||
                    matchesQuery(item.typeDisplayName, q) ||
                    matchesQuery(item.resourceGroup, q),
            );
    }, [
        selectedWorkspace?.databases,
        searchFilter,
        selectedTypeFilter,
        expandableServers,
        expandedServerIds,
    ]);

    const columns = useMemo((): TableColumnDefinition<SqlDbGridItem>[] => {
        const highlighted = (text: string) => <HighlightedText text={text} query={searchFilter} />;

        const cols: TableColumnDefinition<SqlDbGridItem>[] = [
            createTableColumn<SqlDbGridItem>({
                columnId: "name",
                compare: (a, b) => a.displayName.localeCompare(b.displayName),
                renderHeaderCell: () => (
                    <span className={styles.gridHeaderCell}>
                        {Loc.connectionDialog.nameColumnHeader}
                    </span>
                ),
                renderCell: (item) => (
                    <DataGridCell>
                        <div
                            style={{
                                display: "flex",
                                alignItems: "center",
                                gap: "6px",
                                width: "100%",
                                minWidth: 0,
                                paddingLeft: item.isDatabaseRow ? "22px" : 0,
                            }}>
                            {item.isServerRow &&
                                (item.isExpanded ? (
                                    <ChevronDown16Regular style={{ flexShrink: 0 }} />
                                ) : (
                                    <ChevronRight16Regular style={{ flexShrink: 0 }} />
                                ))}
                            {item.isDatabaseRow ? (
                                <Database16Regular className={styles.itemIcon} />
                            ) : (
                                <img
                                    src={getItemIconUrl(item.type, theme)}
                                    alt={item.typeDisplayName}
                                    title={item.typeDisplayName}
                                    className={styles.itemIcon}
                                />
                            )}
                            <Tooltip
                                content={item.displayName}
                                relationship="label"
                                positioning="above-start">
                                <Text truncate className={styles.hideTextOverflowCell}>
                                    {highlighted(item.displayName)}
                                </Text>
                            </Tooltip>
                        </div>
                    </DataGridCell>
                ),
            }),
        ];

        if (!expandableServers) {
            cols.push(
                createTableColumn<SqlDbGridItem>({
                    columnId: "type",
                    compare: (a, b) => a.typeDisplayName.localeCompare(b.typeDisplayName),
                    renderHeaderCell: () => (
                        <div
                            style={{
                                display: "flex",
                                alignItems: "center",
                                gap: "2px",
                                minWidth: 0,
                            }}>
                            <span className={styles.gridHeaderCell}>
                                {Loc.connectionDialog.typeColumnHeader}
                            </span>
                            {showTypeFilter && (
                                <Menu>
                                    <MenuTrigger>
                                        <Tooltip
                                            content={Loc.connectionDialog.filterByType}
                                            relationship="label">
                                            <MenuButton
                                                icon={<FilterIcon />}
                                                appearance="transparent"
                                                size="small"
                                                onClick={(e) => e.stopPropagation()}
                                            />
                                        </Tooltip>
                                    </MenuTrigger>
                                    <MenuPopover onClick={(e) => e.stopPropagation()}>
                                        <MenuList
                                            checkedValues={{ sqlType: [selectedTypeFilter] }}
                                            onCheckedValueChange={handleFilterOptionChanged}>
                                            <MenuItemRadio
                                                name="sqlType"
                                                value={ArtifactTypeFilter.ShowAll}>
                                                {Loc.connectionDialog.showAll}
                                            </MenuItemRadio>
                                            <MenuItemRadio
                                                name="sqlType"
                                                value={ArtifactTypeFilter.SqlDatabase}>
                                                {Loc.connectionDialog.sqlDatabase}
                                            </MenuItemRadio>
                                            <MenuItemRadio
                                                name="sqlType"
                                                value={ArtifactTypeFilter.SqlAnalyticsEndpoint}>
                                                {Loc.connectionDialog.sqlAnalyticsEndpoint}
                                            </MenuItemRadio>
                                            <MenuItemRadio
                                                name="sqlType"
                                                value={ArtifactTypeFilter.Warehouse}>
                                                {Loc.connectionDialog.warehouse}
                                            </MenuItemRadio>
                                        </MenuList>
                                    </MenuPopover>
                                </Menu>
                            )}
                        </div>
                    ),
                    renderCell: (item) => (
                        <DataGridCell>
                            <Text truncate className={styles.hideTextOverflowCell}>
                                {highlighted(item.typeDisplayName)}
                            </Text>
                        </DataGridCell>
                    ),
                }),
            );
        }

        if (showResourceGroupColumn) {
            cols.push(
                createTableColumn<SqlDbGridItem>({
                    columnId: "resourceGroup",
                    compare: (a, b) => (a.resourceGroup ?? "").localeCompare(b.resourceGroup ?? ""),
                    renderHeaderCell: () => (
                        <span className={styles.gridHeaderCell}>
                            {Loc.connectionDialog.resourceGroupColumnHeader}
                        </span>
                    ),
                    renderCell: (item) => {
                        const value = item.isDatabaseRow ? "" : (item.resourceGroup ?? "");
                        return (
                            <DataGridCell>
                                <Text
                                    truncate
                                    className={styles.hideTextOverflowCell}
                                    title={value}>
                                    {highlighted(value)}
                                </Text>
                            </DataGridCell>
                        );
                    },
                }),
            );
        }

        return cols;
    }, [
        theme,
        selectedTypeFilter,
        showTypeFilter,
        showResourceGroupColumn,
        expandableServers,
        searchFilter,
        styles,
    ]);

    function toggleServerExpanded(serverId: string) {
        setExpandedServerIds((prev) => {
            const next = new Set(prev);
            if (next.has(serverId)) {
                next.delete(serverId);
            } else {
                next.add(serverId);
            }
            return next;
        });
    }

    function handleRowActivated(item: SqlDbGridItem) {
        if (item.isServerRow) {
            toggleServerExpanded(item.id);
            return;
        }
        // Database row (or flat-mode row): select it
        setSelectedRowId(item.id);
        onSelectDatabase(item);
    }

    function handleFilterOptionChanged(
        _event: MenuCheckedValueChangeEvent,
        data: MenuCheckedValueChangeData,
    ) {
        setSelectedTypeFilter(data.checkedItems[0]);
    }

    //#endregion Hooks

    //#region Render helper methods

    const skeletonColumns = (expandableServers ? 1 : 2) + (showResourceGroupColumn ? 1 : 0);

    const renderMessage = (content: ReactNode) => (
        <div className={styles.workspaceContentMessageContainer} role="alert" aria-live="polite">
            {content}
        </div>
    );

    const renderError = (message: string | undefined, withSignIn = false) =>
        renderMessage(
            <>
                <ErrorCircleRegular className={styles.errorIcon} />
                <Text className={styles.messageText}>{message}</Text>
                {withSignIn && onSignIntoTenant && (
                    <Link onClick={onSignIntoTenant}>{Loc.common.signIn}</Link>
                )}
                {withSignIn && !onSignIntoTenant && onRetry && (
                    <Link onClick={onRetry}>{Loc.common.retry}</Link>
                )}
            </>,
        );

    const renderGridContent = (): ReactNode => {
        switch (loadStatus.status) {
            case ApiStatus.NotStarted:
                return undefined;
            case ApiStatus.Loading:
                return (
                    <SkeletonRows
                        count={10}
                        columns={skeletonColumns}
                        label={loadingCollectionsMessage ?? ""}
                    />
                );
            case ApiStatus.Error:
                return renderError(loadStatus.message ?? errorLoadingCollectionsMessage, true);
        }

        if (!selectedWorkspace) {
            return renderMessage(loadStatus.message ?? selectCollectionMessage);
        }

        switch (selectedWorkspace.loadStatus.status) {
            case ApiStatus.NotStarted:
            case ApiStatus.Loading:
                return (
                    <SkeletonRows
                        count={10}
                        columns={skeletonColumns}
                        label={loadingDatabasesMessage?.(selectedWorkspace.displayName) ?? ""}
                    />
                );
            case ApiStatus.Error:
                return renderError(
                    selectedWorkspace.loadStatus.message ?? errorLoadingDatabasesMessage,
                );
        }

        if (selectedWorkspace.databases.length === 0) {
            return renderMessage(noDatabasesInCollectionMessage?.(selectedWorkspace.displayName));
        }

        return renderDataGrid();
    };

    const renderDataGrid = () => (
        <DataGrid
            items={items}
            columns={columns}
            getRowId={(item: SqlDbGridItem) => item.id}
            size="extra-small"
            focusMode="composite"
            resizableColumns
            columnSizingOptions={
                showResourceGroupColumn ? columnSizingOptionsWithResourceGroup : columnSizingOptions
            }
            sortable={!expandableServers}
            style={{ width: "100%", minWidth: 0 }}>
            <DataGridHeader>
                <DataGridRow style={{ height: `${GRID_HEADER_HEIGHT}px` }}>
                    {({ renderHeaderCell }: { renderHeaderCell: () => React.ReactNode }) => (
                        <DataGridHeaderCell>{renderHeaderCell()}</DataGridHeaderCell>
                    )}
                </DataGridRow>
            </DataGridHeader>
            <DataGridBody<SqlDbGridItem>
                itemSize={EXPLORER_ROW_HEIGHT}
                height={Math.max(body.height - GRID_HEADER_HEIGHT, EXPLORER_ROW_HEIGHT)}
                width={"100%"}>
                {renderRow}
            </DataGridBody>
        </DataGrid>
    );

    function renderRow(
        { item, rowId }: TableRowData<SqlDbGridItem>,
        style: CSSProperties,
    ): ReactNode {
        const isSelected = !item.isServerRow && selectedRowId === item.id;
        return (
            <DataGridRow<SqlDbGridItem>
                key={rowId}
                className={isSelected ? styles.selectedDataGridRow : undefined}
                style={{ ...style, cursor: "pointer" }}
                aria-expanded={item.isServerRow ? !!item.isExpanded : undefined}
                onClick={() => handleRowActivated(item)}
                onKeyDown={(e: KeyboardEvent) => {
                    if (e.code === KeyCode.Enter || e.code === KeyCode.Space) {
                        handleRowActivated(item);
                        e.preventDefault();
                    }
                }}>
                {({ renderCell }: { renderCell: (item: SqlDbGridItem) => ReactNode }) => (
                    <>{renderCell(item)}</>
                )}
            </DataGridRow>
        );
    }

    //#endregion

    return (
        <div className={styles.workspaceContentList}>
            <div className={styles.paneHeader}>
                <SearchBox
                    className={styles.paneSearch}
                    size="small"
                    placeholder={Loc.connectionDialog.filterByKeyword}
                    aria-label={Loc.connectionDialog.filterByKeyword}
                    value={searchFilter}
                    onChange={(_e, data) => setSearchFilter(data.value ?? "")}
                />
            </div>
            <div ref={body.ref} className={styles.workspaceContentBody}>
                {renderGridContent()}
            </div>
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

const ArtifactTypeFilter = {
    ShowAll: "ShowAll",
    ...SqlArtifactTypes,
} as const;

export interface SqlCollectionContentsListProps {
    onSelectDatabase: (database: SqlDbInfo) => void;
    selectedWorkspace: SqlCollectionInfo | undefined;
    /** Load status of the collection list */
    loadStatus: Status;
    /** Whether to show the type filter menu button (default: true) */
    showTypeFilter?: boolean;
    /** Whether to show the Resource Group column (default: false) */
    showResourceGroupColumn?: boolean;
    /**
     * When true, each "database" (treated as a server in this mode) is rendered as an
     * expandable parent row whose children are the actual databases on that server.
     * Server rows toggle expansion on click and are not selectable; only the
     * revealed database rows are selectable. (default: false)
     */
    expandableServers?: boolean;
    /** Message to show when no workspace is selected */
    selectCollectionMessage?: string;
    /** Message to show while workspace list is loading */
    loadingCollectionsMessage?: string;
    /** Message to show on workspace list load error */
    errorLoadingCollectionsMessage?: string;
    /** Message to show while databases/servers are loading (receives workspace displayName) */
    loadingDatabasesMessage?: (collectionName?: string) => string;
    /** Message to show on database/server load error */
    errorLoadingDatabasesMessage?: string;
    /** Message to show when no databases/servers are found (receives workspace displayName) */
    noDatabasesInCollectionMessage?: (collectionName?: string) => string;
    /** Callback to sign into the tenant when not signed in */
    onSignIntoTenant?: () => void;
    /** Loads again after a failure */
    onRetry?: () => void;
}

interface SqlDbGridItem extends SqlDbInfo {
    typeDisplayName: string;
    /** Expandable-mode: this row represents a server (parent). */
    isServerRow?: boolean;
    /** Expandable-mode: this row represents a single database (child). */
    isDatabaseRow?: boolean;
    /** Expandable-mode: whether the server row is currently expanded. */
    isExpanded?: boolean;
    /** Expandable-mode: backreference to the parent server's SqlDbInfo. */
    parentServer?: SqlDbInfo;
}

const columnSizingOptions: TableColumnSizingOptions = {
    name: {
        minWidth: 80,
        idealWidth: 200,
    },
    type: {
        minWidth: 80,
        idealWidth: 160,
    },
};

const columnSizingOptionsWithResourceGroup: TableColumnSizingOptions = {
    ...columnSizingOptions,
    resourceGroup: {
        minWidth: 80,
        idealWidth: 160,
    },
};
