/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import {
    Button,
    List,
    ListItem,
    mergeClasses,
    SearchBox,
    SelectionItemId,
    Spinner,
    Text,
    Tooltip,
} from "@fluentui/react-components";
import { SqlCollectionInfo } from "../../../../../sharedInterfaces/fabric";
import { ReactNode, SyntheticEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
    ChevronDoubleLeftFilled,
    ChevronDoubleRightFilled,
    ErrorCircleRegular,
    StarFilled,
    StarRegular,
} from "@fluentui/react-icons";
import { locConstants as Loc } from "../../../../common/locConstants";
import { useSqlExplorerStyles } from "./sqlExplorer.styles";
import { ApiStatus, Status } from "../../../../../sharedInterfaces/webview";
import { KeyCode } from "../../../../common/keys";
import { HighlightedText, matchesQuery } from "../highlightedText.component";
import { SkeletonRows } from "./explorerSkeleton.component";

export const SqlCollectionList = ({
    workspaces,
    onSelectWorkspace,
    selectedWorkspace,
    loadStatus,
    collectionIcon,
    listLabel,
    searchPlaceholder,
    noItemsFoundMessage,
    loadingMessage,
    errorMessage,
    favoritedIds,
    onToggleFavorite,
    width,
    expandLabel,
    collapseLabel,
}: SqlCollectionListProps) => {
    const styles = useSqlExplorerStyles();
    const [isExplorerCollapsed, setIsExplorerCollapsed] = useState(false);
    const [searchFilter, setSearchFilter] = useState("");

    const selectedItems: SelectionItemId[] = selectedWorkspace ? [selectedWorkspace.id] : [];

    // Sort: favorites first (stable), then alphabetical by displayName (case-insensitive)
    const sortedWorkspaces = useMemo(() => {
        const favoriteSet = new Set(favoritedIds ?? []);
        return [...workspaces].sort((a, b) => {
            const aFav = favoriteSet.has(a.id);
            const bFav = favoriteSet.has(b.id);
            if (aFav !== bFav) {
                return aFav ? -1 : 1;
            }
            return a.displayName.toLowerCase().localeCompare(b.displayName.toLowerCase());
        });
    }, [workspaces, favoritedIds]);

    const filteredWorkspaces = useMemo(
        () =>
            sortedWorkspaces.filter(
                (w) =>
                    matchesQuery(w.displayName, searchFilter) || matchesQuery(w.id, searchFilter),
            ),
        [sortedWorkspaces, searchFilter],
    );

    // Select the first collection when collections are loaded and none is selected.
    // sortedWorkspaces is favorites-first then alphabetical, so this picks the first favorited
    // (if any) or the first alphabetically.
    useEffect(() => {
        if (
            loadStatus.status === ApiStatus.Loaded &&
            sortedWorkspaces.length > 0 &&
            !selectedWorkspace
        ) {
            onSelectWorkspace(sortedWorkspaces[0]);
        }
    }, [sortedWorkspaces, selectedWorkspace, loadStatus.status, onSelectWorkspace]);

    const onSelectionChange = useCallback(
        (_: SyntheticEvent | Event, data: { selectedItems: SelectionItemId[] }) => {
            const workspace = workspaces.find((w) => w.id === data.selectedItems[0]);
            if (workspace) {
                onSelectWorkspace(workspace);
            }
        },
        [workspaces, onSelectWorkspace],
    );

    const collapseToggleLabel = isExplorerCollapsed ? expandLabel : collapseLabel;

    const renderBody = () => {
        if (loadStatus.status === ApiStatus.Loading) {
            return <SkeletonRows count={8} label={loadingMessage ?? ""} />;
        }

        if (loadStatus.status === ApiStatus.Error) {
            return (
                <div className={styles.workspaceListMessageContainer} role="alert">
                    <Tooltip
                        content={loadStatus.message || errorMessage || ""}
                        relationship="label">
                        <ErrorCircleRegular className={styles.errorIcon} />
                    </Tooltip>
                    <Text className={styles.messageText}>{errorMessage}</Text>
                </div>
            );
        }

        if (loadStatus.status !== ApiStatus.Loaded) {
            return undefined;
        }

        if (filteredWorkspaces.length === 0) {
            return (
                <div className={styles.workspaceListMessageContainer}>
                    <Text className={styles.messageText}>{noItemsFoundMessage}</Text>
                </div>
            );
        }

        return (
            <List
                role="listbox"
                aria-label={listLabel}
                selectionMode="single"
                navigationMode="composite"
                selectedItems={selectedItems}
                onSelectionChange={onSelectionChange}>
                {filteredWorkspaces.map((workspace) => (
                    <SqlCollectionListItem
                        key={workspace.id}
                        workspace={workspace}
                        icon={collectionIcon}
                        query={searchFilter}
                        isSelected={selectedWorkspace?.id === workspace.id}
                        isFavorited={favoritedIds?.includes(workspace.id) ?? false}
                        onToggleFavorite={onToggleFavorite}
                    />
                ))}
            </List>
        );
    };

    return (
        <div
            className={isExplorerCollapsed ? styles.workspaceListCollapsed : styles.workspaceList}
            style={
                !isExplorerCollapsed && width !== undefined ? { width: `${width}px` } : undefined
            }>
            <div className={styles.paneHeader}>
                {!isExplorerCollapsed && (
                    <SearchBox
                        className={styles.paneSearch}
                        size="small"
                        placeholder={searchPlaceholder}
                        aria-label={searchPlaceholder}
                        value={searchFilter}
                        onChange={(_e, data) => setSearchFilter(data.value ?? "")}
                    />
                )}
                <Tooltip content={collapseToggleLabel ?? ""} relationship="label">
                    <Button
                        appearance="subtle"
                        size="small"
                        icon={
                            isExplorerCollapsed ? (
                                <ChevronDoubleRightFilled className={styles.collapseButtonIcon} />
                            ) : (
                                <ChevronDoubleLeftFilled className={styles.collapseButtonIcon} />
                            )
                        }
                        onClick={() => setIsExplorerCollapsed(!isExplorerCollapsed)}
                        aria-label={collapseToggleLabel}
                        aria-expanded={!isExplorerCollapsed}
                        className={styles.collapseWorkspaceListButton}
                    />
                </Tooltip>
            </div>
            {!isExplorerCollapsed && (
                <div className={styles.workspaceListContainer}>{renderBody()}</div>
            )}
        </div>
    );
};

const SqlCollectionListItem = ({
    workspace,
    icon,
    query,
    isSelected,
    isFavorited,
    onToggleFavorite,
}: SqlCollectionListItemProps) => {
    const styles = useSqlExplorerStyles();
    const [isHovered, setIsHovered] = useState(false);

    const showStar = isFavorited || isHovered || isSelected;
    const favoriteLabel = isFavorited
        ? Loc.connectionDialog.removeFromFavorites
        : Loc.connectionDialog.addToFavorites;

    const toggleFavorite = (e: SyntheticEvent) => {
        e.stopPropagation();
        e.preventDefault();
        onToggleFavorite?.(workspace.id);
    };

    return (
        <ListItem
            value={workspace.id}
            className={mergeClasses(
                styles.workspaceItem,
                isSelected && styles.workspaceItemSelected,
            )}
            aria-label={workspace.displayName}
            onMouseEnter={() => setIsHovered(true)}
            onMouseLeave={() => setIsHovered(false)}
            // eslint-disable-next-line no-restricted-syntax
            checkmark={null}>
            <div className={styles.iconContainer}>
                {workspace.loadStatus.status === ApiStatus.Loading ? (
                    <Spinner size="extra-tiny" />
                ) : workspace.loadStatus.status === ApiStatus.Error ? (
                    <Tooltip content={workspace.loadStatus.message ?? ""} relationship="label">
                        <ErrorCircleRegular className={styles.itemIcon} />
                    </Tooltip>
                ) : (
                    icon
                )}
            </div>

            {/* The name tooltip opens above the row so it never covers the favorite star. */}
            <Tooltip
                content={
                    <div>
                        <div>{workspace.displayName}</div>
                        <div style={{ opacity: 0.75, fontSize: "11px", fontFamily: "monospace" }}>
                            {workspace.id}
                        </div>
                    </div>
                }
                relationship="description"
                positioning="above-start"
                withArrow>
                <span className={styles.itemName}>
                    <HighlightedText text={workspace.displayName} query={query} />
                </span>
            </Tooltip>

            {onToggleFavorite && (
                <Tooltip content={favoriteLabel} relationship="label" positioning="after">
                    <button
                        type="button"
                        className={styles.starButton}
                        style={{ visibility: showStar ? "visible" : "hidden" }}
                        onClick={toggleFavorite}
                        onKeyDown={(e) => {
                            if (e.code === KeyCode.Enter || e.code === KeyCode.Space) {
                                toggleFavorite(e);
                            }
                        }}
                        aria-label={favoriteLabel}
                        aria-pressed={isFavorited}>
                        {isFavorited ? (
                            <StarFilled
                                className={mergeClasses(styles.itemIcon, styles.starFilled)}
                            />
                        ) : (
                            <StarRegular className={styles.itemIcon} />
                        )}
                    </button>
                </Tooltip>
            )}
        </ListItem>
    );
};

export interface SqlCollectionListProps {
    workspaces: SqlCollectionInfo[];
    onSelectWorkspace: (workspace: SqlCollectionInfo) => void;
    selectedWorkspace?: SqlCollectionInfo;
    /** Load status of the collection list */
    loadStatus: Status;
    /** Icon shown before each collection's name */
    collectionIcon: ReactNode;
    /** aria-label for the list */
    listLabel?: string;
    /** Placeholder for the search input */
    searchPlaceholder?: string;
    /** Message when no items are found */
    noItemsFoundMessage?: string;
    /** Message while loading */
    loadingMessage?: string;
    /** Message on error */
    errorMessage?: string;
    /** IDs of favorited collections (sorted to top with filled star) */
    favoritedIds?: string[];
    /** Called when the user clicks the star for a collection */
    onToggleFavorite?: (collectionId: string) => void;
    /** Controlled width of the sidebar in pixels */
    width?: number;
    /** aria-label/title when the sidebar is expanded (collapse action) */
    collapseLabel?: string;
    /** aria-label/title when the sidebar is collapsed (expand action) */
    expandLabel?: string;
}

interface SqlCollectionListItemProps {
    workspace: SqlCollectionInfo;
    icon: ReactNode;
    query: string;
    isSelected: boolean;
    isFavorited: boolean;
    onToggleFavorite?: (collectionId: string) => void;
}
