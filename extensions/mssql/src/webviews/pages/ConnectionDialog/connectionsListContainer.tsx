/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import {
    ArrowClockwise16Regular,
    ChevronLeft16Regular,
    ChevronRight16Regular,
    Copy16Regular,
    Delete16Regular,
    Dismiss16Regular,
    Server16Regular,
} from "@fluentui/react-icons";
import {
    Button,
    Image,
    makeStyles,
    SearchBox,
    Skeleton,
    SkeletonItem,
    Text,
    tokens,
    Tooltip,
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

const actionsClassName = "connectionRowActions";

const useStyles = makeStyles({
    container: {
        height: "100%",
        display: "flex",
        flexDirection: "column",
        gap: "8px",
        minHeight: 0,
    },
    topRow: {
        display: "flex",
        alignItems: "center",
        gap: "8px",
        marginTop: "4px",
    },
    sidebarToggle: {
        minWidth: "24px",
        flexShrink: 0,
    },
    adsMigrationButton: {
        flex: 1,
        minWidth: 0,
        justifyContent: "flex-start",
    },
    adsMigrationIcon: {
        width: "16px",
        height: "16px",
    },
    search: {
        width: "100%",
        maxWidth: "100%",
    },
    listScrollArea: {
        flex: "1 1 auto",
        overflowY: "auto",
        minHeight: 0,
    },
    sectionHeader: {
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        height: "24px",
        marginTop: "8px",
        paddingLeft: "6px",
    },
    sectionTitle: {
        fontSize: tokens.fontSizeBase200,
        textTransform: "uppercase",
        letterSpacing: "0.04em",
        color: "var(--vscode-descriptionForeground)",
    },
    row: {
        display: "flex",
        alignItems: "center",
        gap: "6px",
        height: "26px",
        padding: "0 4px 0 6px",
        borderRadius: "4px",
        cursor: "pointer",
        outline: "none",
        [`& .${actionsClassName}`]: {
            visibility: "hidden",
        },
        ":hover": {
            backgroundColor: "var(--vscode-list-hoverBackground)",
            [`& .${actionsClassName}`]: {
                visibility: "visible",
            },
        },
        ":focus-visible": {
            outline: "1px solid var(--vscode-focusBorder)",
            outlineOffset: "-1px",
        },
        ":focus-within": {
            [`& .${actionsClassName}`]: {
                visibility: "visible",
            },
        },
    },
    rowIcon: {
        flexShrink: 0,
        color: "var(--vscode-icon-foreground)",
    },
    rowText: {
        flex: 1,
        minWidth: 0,
        overflow: "hidden",
        textOverflow: "ellipsis",
        whiteSpace: "nowrap",
        fontSize: tokens.fontSizeBase300,
    },
    rowActions: {
        display: "flex",
        flexShrink: 0,
    },
    emptyMessage: {
        padding: "8px 6px",
        color: "var(--vscode-descriptionForeground)",
    },
    skeletonRow: {
        display: "flex",
        alignItems: "center",
        gap: "6px",
        height: "26px",
        padding: "0 6px",
    },
});

const azureDataStudioIcon = require("../../media/azureDataStudio.svg");

interface RowAction {
    icon: ReactElement;
    label: string;
    onClick: () => void;
}

function connectionMatches(item: ConnectionListItem, query: string): boolean {
    return (
        matchesQuery(item.displayName, query) ||
        matchesQuery(item.connection.server, query) ||
        matchesQuery(item.connection.database, query)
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
    const connectionsListId = useId();
    const context = useContext(ConnectionDialogContext);
    const { extensionRpc } = useVscodeWebview<
        ConnectionDialogWebviewState,
        ConnectionDialogReducers
    >();
    const [lists, setLists] = useState<ConnectionLists | undefined>(undefined);
    const [query, setQuery] = useState("");

    const refresh = useCallback(async () => {
        setLists(await extensionRpc.sendRequest(GetConnectionListsRequest.type));
    }, [extensionRpc]);

    useEffect(() => {
        void refresh();
    }, [refresh]);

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

    const recent = (lists?.recentConnections ?? []).filter((c) => connectionMatches(c, query));
    const saved = (lists?.savedConnections ?? []).filter((c) => connectionMatches(c, query));
    const hasRecent = (lists?.recentConnections.length ?? 0) > 0;
    const noMatches = !!query.trim() && lists && recent.length === 0 && saved.length === 0;

    const renderSectionHeader = (title: string) => (
        <div className={styles.sectionHeader}>
            <Text weight="semibold" className={styles.sectionTitle}>
                {title}
            </Text>
            <Tooltip content={locConstants.common.refresh} relationship="label">
                <Button
                    icon={<ArrowClockwise16Regular />}
                    appearance="subtle"
                    size="small"
                    onClick={() => void refresh()}
                />
            </Tooltip>
        </div>
    );

    const renderRow = (
        item: ConnectionListItem,
        onSelect: () => void,
        primaryTooltip: string,
        actions: RowAction[],
    ) => (
        <Tooltip
            key={getConnectionCardKey(item.connection)}
            content={primaryTooltip}
            relationship="description"
            positioning="before">
            <div
                className={styles.row}
                role="button"
                tabIndex={0}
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
                <Server16Regular className={styles.rowIcon} />
                <span className={styles.rowText}>
                    <HighlightedText text={item.displayName} query={query} />
                </span>
                <div className={`${styles.rowActions} ${actionsClassName}`}>
                    {actions.map((action) => (
                        <Tooltip key={action.label} content={action.label} relationship="label">
                            <Button
                                icon={action.icon}
                                appearance="subtle"
                                size="small"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    action.onClick();
                                }}
                                onKeyDown={(e) => e.stopPropagation()}
                            />
                        </Tooltip>
                    ))}
                </div>
            </div>
        </Tooltip>
    );

    const renderSkeleton = () => (
        <Skeleton aria-label={locConstants.connectionDialog.savedConnections}>
            {Array.from({ length: 5 }, (_, i) => (
                <div key={i} className={styles.skeletonRow}>
                    <SkeletonItem shape="square" size={16} />
                    <SkeletonItem size={12} style={{ width: `${60 + ((i * 17) % 30)}%` }} />
                </div>
            ))}
        </Skeleton>
    );

    return (
        <div className={styles.container}>
            <div className={styles.topRow}>
                <Tooltip content={toggleLabel} relationship="label">
                    <Button
                        className={styles.sidebarToggle}
                        appearance="subtle"
                        icon={isCollapsed ? <ChevronLeft16Regular /> : <ChevronRight16Regular />}
                        aria-label={toggleLabel}
                        aria-expanded={!isCollapsed}
                        aria-controls={connectionsListId}
                        onClick={onToggleCollapsed}
                    />
                </Tooltip>
                {!isCollapsed && (
                    <Button
                        className={styles.adsMigrationButton}
                        appearance="secondary"
                        icon={
                            <Image
                                className={styles.adsMigrationIcon}
                                src={azureDataStudioIcon}
                                alt=""
                            />
                        }
                        onClick={async () => {
                            await extensionRpc.sendRequest(
                                OpenAzureDataStudioMigrationRequest.type,
                            );
                        }}>
                        {locConstants.connectionDialog.importFromAzureDataStudio}
                    </Button>
                )}
            </div>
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
                {hasRecent && recent.length > 0 && (
                    <>
                        {renderSectionHeader(locConstants.connectionDialog.recentConnections)}
                        {recent.map((item) =>
                            renderRow(
                                item,
                                () => context.loadConnectionAsNewDraft(item.connection),
                                locConstants.connectionDialog.createCopiedConnection(
                                    item.displayName,
                                ),
                                [
                                    {
                                        icon: <Copy16Regular />,
                                        label: locConstants.connectionDialog.createCopiedConnection(
                                            item.displayName,
                                        ),
                                        onClick: () =>
                                            context.loadConnectionAsNewDraft(item.connection),
                                    },
                                    {
                                        icon: <Dismiss16Regular />,
                                        label: locConstants.connectionDialog.removeRecentConnection,
                                        onClick: () => void removeRecent(item.connection),
                                    },
                                ],
                            ),
                        )}
                    </>
                )}
                {lists && (saved.length > 0 || !query.trim()) && (
                    <>
                        {renderSectionHeader(locConstants.connectionDialog.savedConnections)}
                        {saved.map((item) =>
                            renderRow(
                                item,
                                () => context.loadConnectionForEdit(item.connection),
                                locConstants.connectionDialog.editConnection(item.displayName),
                                [
                                    {
                                        icon: <Copy16Regular />,
                                        label: locConstants.connectionDialog.createCopiedConnection(
                                            item.displayName,
                                        ),
                                        onClick: () =>
                                            context.loadConnectionAsNewDraft(item.connection),
                                    },
                                    {
                                        icon: <Delete16Regular />,
                                        label: locConstants.connectionDialog.deleteSavedConnection,
                                        onClick: () => void deleteSaved(item.connection),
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
