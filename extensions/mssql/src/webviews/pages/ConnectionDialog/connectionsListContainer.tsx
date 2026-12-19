/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import {
    ArrowClockwise16Regular,
    ChevronLeft16Regular,
    ChevronRight16Regular,
    Cloud16Regular,
    MoreHorizontal16Regular,
    Copy16Regular,
    Database16Regular,
    Delete16Regular,
    Desktop16Regular,
    Dismiss16Regular,
    Server16Regular,
} from "@fluentui/react-icons";
import {
    Button,
    Dialog,
    DialogActions,
    DialogBody,
    DialogContent,
    DialogSurface,
    DialogTitle,
    makeStyles,
    Menu,
    MenuItem,
    MenuList,
    MenuPopover,
    MenuTrigger,
    mergeClasses,
    SearchBox,
    shorthands,
    Skeleton,
    SkeletonItem,
    Text,
    tokens,
} from "@fluentui/react-components";
import { ReactElement, useCallback, useContext, useEffect, useId, useState } from "react";

import { ConnectionDialogContext } from "./connectionDialogStateProvider";
import { getConnectionCardKey } from "./connectionCardUtils";
import {
    ConnectionDialogReducers,
    ConnectionDialogWebviewState,
    ConnectionListItem,
    ConnectionLists,
    DeleteSavedConnectionRequest,
    GetConnectionListsRequest,
    IConnectionDialogProfile,
    OpenAzureDataStudioMigrationRequest,
    RemoveRecentConnectionRequest,
} from "../../../sharedInterfaces/connectionDialog";
import { locConstants } from "../../common/locConstants";
import { KeyCode } from "../../common/keys";
import { useVscodeWebview } from "../../common/vscodeWebviewProvider";
import { HighlightedText, matchesQuery } from "./components/highlightedText.component";
import { useAnnouncement, useConnectionDialogSelector } from "./connectionDialogSelector";
import { useCompactControlStyles } from "./compactControls.styles";
import { takePrefetchedConnectionLists } from "./prefetch";

const actionsClassName = "connectionRowActions";
const azureDataStudioIcon = require("../../media/azureDataStudio.svg");

const useStyles = makeStyles({
    container: {
        height: "100%",
        display: "flex",
        flexDirection: "column",
        minHeight: 0,
    },
    header: {
        display: "flex",
        alignItems: "center",
        gap: "4px",
        height: "32px",
        flexShrink: 0,
    },
    headerTitle: {
        flex: 1,
        minWidth: 0,
        fontWeight: 600,
    },
    iconButton: {
        minWidth: "24px",
        width: "24px",
        flexShrink: 0,
    },
    search: {
        width: "100%",
        maxWidth: "100%",
        flexShrink: 0,
        margin: "4px 0 8px",
    },
    listScrollArea: {
        flex: "1 1 auto",
        overflowY: "auto",
        minHeight: 0,
        margin: "0 -4px",
        padding: "0 4px",
    },
    sectionHeader: {
        display: "flex",
        alignItems: "baseline",
        gap: "6px",
        padding: "10px 8px 4px",
        fontSize: tokens.fontSizeBase100,
        fontWeight: 600,
        letterSpacing: "0.04em",
        textTransform: "uppercase",
        color: "var(--vscode-descriptionForeground)",
    },
    sectionCount: {
        fontWeight: 400,
        opacity: 0.8,
    },
    row: {
        display: "flex",
        alignItems: "center",
        gap: "10px",
        minHeight: "40px",
        padding: "4px 6px 4px 8px",
        boxSizing: "border-box",
        borderRadius: "4px",
        border: "1px solid transparent",
        cursor: "pointer",
        outline: "none",
        [`& .${actionsClassName}`]: {
            display: "none",
        },
        ":hover": {
            backgroundColor: "var(--vscode-list-hoverBackground)",
            [`& .${actionsClassName}`]: {
                display: "flex",
            },
        },
        ":focus-visible": {
            ...shorthands.borderColor("var(--vscode-focusBorder)"),
        },
        ":focus-within": {
            [`& .${actionsClassName}`]: {
                display: "flex",
            },
        },
    },
    rowIcon: {
        flexShrink: 0,
        width: "16px",
        height: "16px",
        color: "var(--vscode-icon-foreground)",
    },
    rowText: {
        display: "flex",
        flexDirection: "column",
        flex: 1,
        minWidth: 0,
        lineHeight: "16px",
    },
    rowName: {
        overflow: "hidden",
        textOverflow: "ellipsis",
        whiteSpace: "nowrap",
    },
    rowDetail: {
        overflow: "hidden",
        textOverflow: "ellipsis",
        whiteSpace: "nowrap",
        fontSize: tokens.fontSizeBase200,
        color: "var(--vscode-descriptionForeground)",
    },
    rowActions: {
        gap: "2px",
        flexShrink: 0,
    },
    emptyMessage: {
        padding: "8px",
        color: "var(--vscode-descriptionForeground)",
    },
    skeletonRow: {
        display: "flex",
        alignItems: "center",
        gap: "10px",
        height: "40px",
        padding: "0 8px",
    },
    skeletonText: {
        flex: 1,
        display: "flex",
        flexDirection: "column",
        gap: "6px",
    },
    adsButton: {
        flexShrink: 0,
        marginBottom: "6px",
        width: "100%",
        justifyContent: "flex-start",
        fontWeight: 400,
    },
    adsIcon: {
        width: "16px",
        height: "16px",
    },
});

interface RowAction {
    icon: ReactElement;
    label: string;
    onClick: () => void;
}

type ConnectionKind = "local" | "azure" | "fabric" | "other";

interface DescribedConnection {
    item: ConnectionListItem;
    kind: ConnectionKind;
    detail: string;
}

function getServerWithPort(connection: IConnectionDialogProfile): string {
    return connection.port ? `${connection.server},${connection.port}` : (connection.server ?? "");
}

function getConnectionKind(connection: IConnectionDialogProfile): ConnectionKind {
    const server = (connection.server ?? "").toLowerCase();
    if (/\.(fabric\.microsoft\.com|pbidedicated\.windows\.net)\b/.test(server)) {
        return "fabric";
    }
    if (/\.(database\.windows\.net|database\.azure\.com|sql\.azuresynapse\.net)\b/.test(server)) {
        return "azure";
    }
    if (
        /^(localhost|127\.0\.0\.1|\.|\(local\)|\(localdb\)|host\.docker\.internal)\b/.test(server)
    ) {
        return "local";
    }
    return "other";
}

const kindIcons: Record<ConnectionKind, typeof Server16Regular> = {
    local: Desktop16Regular,
    azure: Cloud16Regular,
    fabric: Database16Regular,
    other: Server16Regular,
};

/** The second line of a row: where the connection goes. */
function getConnectionDetail(item: ConnectionListItem, kind: ConnectionKind): string {
    const { connection } = item;
    const server = getServerWithPort(connection);

    if (kind === "fabric") {
        return ["Fabric", connection.database].filter(Boolean).join(" · ");
    }
    // The name already is the server, so show what else identifies the connection.
    if (item.displayName === server || item.displayName === connection.server) {
        return [connection.database || "master", connection.user].filter(Boolean).join(" · ");
    }
    return [server, connection.database].filter(Boolean).join(" · ");
}

function describeConnections(
    items: ConnectionListItem[] | undefined,
    query: string,
): DescribedConnection[] {
    return (items ?? [])
        .map((item) => {
            const kind = getConnectionKind(item.connection);
            return { item, kind, detail: getConnectionDetail(item, kind) };
        })
        .filter(
            ({ item, detail }) =>
                matchesQuery(item.displayName, query) || matchesQuery(detail, query),
        );
}

export const ConnectionsListContainer = ({
    isCollapsed,
    onToggleCollapsed,
}: {
    isCollapsed: boolean;
    onToggleCollapsed: () => void;
}) => {
    const styles = useStyles();
    const compactStyles = useCompactControlStyles();
    const connectionsListId = useId();
    const context = useContext(ConnectionDialogContext);
    const { extensionRpc } = useVscodeWebview<
        ConnectionDialogWebviewState,
        ConnectionDialogReducers
    >();
    const [lists, setLists] = useState<ConnectionLists | undefined>(undefined);
    const [query, setQuery] = useState("");
    const [isHideAdsDialogOpen, setIsHideAdsDialogOpen] = useState(false);
    const showAdsImport = useConnectionDialogSelector((s) => s.showAzureDataStudioImport);

    const refresh = useCallback(async () => {
        setLists(await extensionRpc.sendRequest(GetConnectionListsRequest.type));
    }, [extensionRpc]);

    useEffect(() => {
        // The first load was requested when the script started (see prefetch.ts).
        const prefetched = takePrefetchedConnectionLists();
        if (prefetched) {
            prefetched.then(setLists, () => void refresh());
        } else {
            void refresh();
        }
    }, [refresh]);

    const recent = describeConnections(lists?.recentConnections, query);
    const saved = describeConnections(lists?.savedConnections, query);
    const isSearching = !!query.trim() && !!lists;
    const noMatches = isSearching && recent.length === 0 && saved.length === 0;
    useAnnouncement(
        isSearching
            ? locConstants.connectionDialog.searchResultCount(recent.length + saved.length)
            : undefined,
    );

    if (context === undefined) {
        return undefined;
    }

    const toggleLabel = isCollapsed
        ? locConstants.connectionDialog.expandConnectionsSidebar
        : locConstants.connectionDialog.collapseConnectionsSidebar;

    const deleteSaved = async (connection: IConnectionDialogProfile) => {
        const next = await extensionRpc.sendRequest(DeleteSavedConnectionRequest.type, connection);
        if (next) {
            setLists(next);
        }
    };

    const removeRecent = async (connection: IConnectionDialogProfile) => {
        setLists(await extensionRpc.sendRequest(RemoveRecentConnectionRequest.type, connection));
    };

    const copyAction = (item: ConnectionListItem): RowAction => ({
        icon: <Copy16Regular />,
        label: locConstants.connectionDialog.createCopiedConnection(item.displayName),
        onClick: () => context.loadConnectionAsNewDraft(item.connection),
    });

    const renderSectionHeader = (title: string, count: number) => (
        <div className={styles.sectionHeader}>
            <span>{title}</span>
            <span className={styles.sectionCount}>{count}</span>
        </div>
    );

    // Native title tooltips: Fluent tooltips pop over neighboring rows as the pointer moves.
    const renderRow = (
        { item, kind, detail }: DescribedConnection,
        onSelect: () => void,
        primaryTooltip: string,
        actions: RowAction[],
    ) => {
        const Icon = kindIcons[kind];
        return (
            <div
                key={getConnectionCardKey(item.connection)}
                className={styles.row}
                role="button"
                tabIndex={0}
                title={primaryTooltip}
                aria-label={primaryTooltip}
                onClick={onSelect}
                onKeyDown={(e) => {
                    if (
                        e.target === e.currentTarget &&
                        (e.code === KeyCode.Enter || e.code === KeyCode.Space)
                    ) {
                        e.preventDefault();
                        onSelect();
                    }
                }}>
                <Icon className={styles.rowIcon} />
                <span className={styles.rowText}>
                    <span className={styles.rowName}>
                        <HighlightedText text={item.displayName} query={query} />
                    </span>
                    {detail && (
                        <span className={styles.rowDetail}>
                            <HighlightedText text={detail} query={query} />
                        </span>
                    )}
                </span>
                <div className={mergeClasses(styles.rowActions, actionsClassName)}>
                    {actions.map((action) => (
                        <Button
                            key={action.label}
                            icon={action.icon}
                            appearance="subtle"
                            size="small"
                            className={styles.iconButton}
                            title={action.label}
                            aria-label={action.label}
                            onClick={(e) => {
                                e.stopPropagation();
                                action.onClick();
                            }}
                            onKeyDown={(e) => e.stopPropagation()}
                        />
                    ))}
                </div>
            </div>
        );
    };

    const renderSkeleton = () => (
        <Skeleton aria-label={locConstants.connectionDialog.savedConnections} aria-busy="true">
            {Array.from({ length: 6 }, (_, i) => (
                <div key={i} className={styles.skeletonRow}>
                    <SkeletonItem shape="square" size={16} />
                    <div className={styles.skeletonText}>
                        <SkeletonItem size={12} style={{ width: "55%" }} />
                        <SkeletonItem size={8} style={{ width: "80%" }} />
                    </div>
                </div>
            ))}
        </Skeleton>
    );

    return (
        <div className={mergeClasses(styles.container, compactStyles.root)}>
            <div className={styles.header}>
                <Button
                    className={styles.iconButton}
                    appearance="subtle"
                    size="small"
                    icon={isCollapsed ? <ChevronLeft16Regular /> : <ChevronRight16Regular />}
                    title={toggleLabel}
                    aria-label={toggleLabel}
                    aria-expanded={!isCollapsed}
                    aria-controls={connectionsListId}
                    onClick={onToggleCollapsed}
                />
                {!isCollapsed && (
                    <>
                        <Text className={styles.headerTitle}>
                            {locConstants.connectionDialog.connections}
                        </Text>
                        <Button
                            className={styles.iconButton}
                            icon={<ArrowClockwise16Regular />}
                            appearance="subtle"
                            size="small"
                            title={locConstants.common.refresh}
                            aria-label={locConstants.common.refresh}
                            onClick={() => void refresh()}
                        />
                        <Menu positioning="below-end">
                            <MenuTrigger disableButtonEnhancement>
                                <Button
                                    className={styles.iconButton}
                                    icon={<MoreHorizontal16Regular />}
                                    appearance="subtle"
                                    size="small"
                                    title={locConstants.connectionDialog.moreConnectionsActions}
                                    aria-label={
                                        locConstants.connectionDialog.moreConnectionsActions
                                    }
                                />
                            </MenuTrigger>
                            <MenuPopover>
                                <MenuList>
                                    {showAdsImport === false ? (
                                        <MenuItem
                                            onClick={() =>
                                                context.setAzureDataStudioImportVisible(true)
                                            }>
                                            {
                                                locConstants.connectionDialog
                                                    .showAzureDataStudioImport
                                            }
                                        </MenuItem>
                                    ) : (
                                        <MenuItem onClick={() => setIsHideAdsDialogOpen(true)}>
                                            {
                                                locConstants.connectionDialog
                                                    .hideAzureDataStudioImport
                                            }
                                        </MenuItem>
                                    )}
                                </MenuList>
                            </MenuPopover>
                        </Menu>
                    </>
                )}
            </div>
            {!isCollapsed && showAdsImport && (
                <Button
                    className={styles.adsButton}
                    appearance="secondary"
                    size="small"
                    icon={<img src={azureDataStudioIcon} alt="" className={styles.adsIcon} />}
                    onClick={async () => {
                        await extensionRpc.sendRequest(OpenAzureDataStudioMigrationRequest.type);
                    }}>
                    {locConstants.connectionDialog.importFromAzureDataStudio}
                </Button>
            )}
            <Dialog
                open={isHideAdsDialogOpen}
                onOpenChange={(_e, data) => setIsHideAdsDialogOpen(data.open)}>
                <DialogSurface>
                    <DialogBody>
                        <DialogTitle>
                            {locConstants.connectionDialog.hideAzureDataStudioImportTitle}
                        </DialogTitle>
                        <DialogContent>
                            {locConstants.connectionDialog.hideAzureDataStudioImportBody}
                        </DialogContent>
                        <DialogActions>
                            <Button
                                appearance="primary"
                                onClick={() => {
                                    context.setAzureDataStudioImportVisible(false);
                                    setIsHideAdsDialogOpen(false);
                                }}>
                                {locConstants.connectionDialog.hide}
                            </Button>
                            <Button
                                appearance="secondary"
                                onClick={() => setIsHideAdsDialogOpen(false)}>
                                {locConstants.common.cancel}
                            </Button>
                        </DialogActions>
                    </DialogBody>
                </DialogSurface>
            </Dialog>
            {!isCollapsed && (
                <SearchBox
                    className={styles.search}
                    size="small"
                    placeholder={locConstants.connectionDialog.searchConnections}
                    aria-label={locConstants.connectionDialog.searchConnections}
                    value={query}
                    onChange={(_e, data) => setQuery(data.value ?? "")}
                />
            )}
            <div id={connectionsListId} className={styles.listScrollArea} hidden={isCollapsed}>
                {!lists && renderSkeleton()}
                {noMatches && (
                    <div className={styles.emptyMessage}>
                        {locConstants.connectionDialog.noMatchingConnections}
                    </div>
                )}
                {recent.length > 0 && (
                    <>
                        {renderSectionHeader(locConstants.connectionDialog.recent, recent.length)}
                        {recent.map((described) =>
                            renderRow(
                                described,
                                () => context.loadConnectionAsNewDraft(described.item.connection),
                                locConstants.connectionDialog.createCopiedConnection(
                                    described.item.displayName,
                                ),
                                [
                                    copyAction(described.item),
                                    {
                                        icon: <Dismiss16Regular />,
                                        label: locConstants.connectionDialog.removeRecentConnection,
                                        onClick: () => void removeRecent(described.item.connection),
                                    },
                                ],
                            ),
                        )}
                    </>
                )}
                {saved.length > 0 && (
                    <>
                        {renderSectionHeader(locConstants.connectionDialog.saved, saved.length)}
                        {saved.map((described) =>
                            renderRow(
                                described,
                                () => context.loadConnectionForEdit(described.item.connection),
                                locConstants.connectionDialog.editConnection(
                                    described.item.displayName,
                                ),
                                [
                                    copyAction(described.item),
                                    {
                                        icon: <Delete16Regular />,
                                        label: locConstants.connectionDialog.deleteSavedConnection,
                                        onClick: () => void deleteSaved(described.item.connection),
                                    },
                                ],
                            ),
                        )}
                    </>
                )}
            </div>
        </div>
    );
};
