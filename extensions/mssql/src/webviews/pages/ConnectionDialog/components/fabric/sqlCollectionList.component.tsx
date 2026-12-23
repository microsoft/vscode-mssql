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
} from "@fluentui/react-components";
import { SqlCollectionInfo } from "../../../../../sharedInterfaces/fabric";
import { ReactNode, SyntheticEvent, useEffect, useMemo } from "react";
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
import { HighlightedText, matchesQuery } from "../../../../common/highlightedText.component";
import { SkeletonRows } from "./explorerSkeleton.component";
import { useAnnouncement } from "../../connectionDialogSelector";
import { FocusTargets } from "../../focus";

/** The subscriptions or workspaces of the selected tenant, with favorites first. */
export const SqlCollectionList = ({
    collections,
    selectedId,
    onSelect,
    loadStatus,
    collectionIcon,
    title,
    allGroupLabel,
    query,
    onQueryChange,
    searchPlaceholder,
    noItemsFoundMessage,
    loadingMessage,
    errorMessage,
    favoritedIds,
    onToggleFavorite,
    width,
    isCollapsed,
    onToggleCollapsed,
    expandLabel,
    collapseLabel,
}: SqlCollectionListProps) => {
    const styles = useSqlExplorerStyles();

    const favoriteSet = useMemo(() => new Set(favoritedIds), [favoritedIds]);

    // Favorites first, then alphabetical (case-insensitive).
    const sorted = useMemo(
        () =>
            [...collections].sort((a, b) => {
                const aFav = favoriteSet.has(a.id);
                const bFav = favoriteSet.has(b.id);
                if (aFav !== bFav) {
                    return aFav ? -1 : 1;
                }
                return a.displayName.toLowerCase().localeCompare(b.displayName.toLowerCase());
            }),
        [collections, favoriteSet],
    );

    const matches = useMemo(
        () => sorted.filter((c) => matchesQuery(c.displayName, query) || matchesQuery(c.id, query)),
        [sorted, query],
    );
    const favorites = matches.filter((c) => favoriteSet.has(c.id));
    const others = matches.filter((c) => !favoriteSet.has(c.id));

    // Select the first collection once loaded, unless the user already picked one that is still
    // listed (for example after switching to another input type and back).
    useEffect(() => {
        const selectionListed = sorted.some((c) => c.id === selectedId);
        if (loadStatus.status === ApiStatus.Loaded && sorted.length > 0 && !selectionListed) {
            onSelect(sorted[0]);
        }
    }, [sorted, selectedId, loadStatus.status, onSelect]);

    const onSelectionChange = (
        _: SyntheticEvent | Event,
        data: { selectedItems: SelectionItemId[] },
    ) => {
        const collection = collections.find((c) => c.id === data.selectedItems[0]);
        if (collection) {
            onSelect(collection);
        }
    };

    const countText =
        loadStatus.status !== ApiStatus.Loaded
            ? undefined
            : query.trim()
              ? Loc.connectionDialog.shownOfTotal(matches.length, collections.length)
              : String(collections.length);
    useAnnouncement(
        countText ? Loc.connectionDialog.listCountAnnouncement(title, countText) : undefined,
    );

    const toggleLabel = isCollapsed ? expandLabel : collapseLabel;
    const toggleButton = (
        <Button
            appearance="subtle"
            size="small"
            icon={
                isCollapsed ? (
                    <ChevronDoubleRightFilled fontSize={12} />
                ) : (
                    <ChevronDoubleLeftFilled fontSize={12} />
                )
            }
            onClick={onToggleCollapsed}
            title={toggleLabel}
            aria-label={toggleLabel}
            aria-expanded={!isCollapsed}
            className={styles.collapseButton}
        />
    );

    if (isCollapsed) {
        return (
            <div className={mergeClasses(styles.listPane, styles.listPaneCollapsed)}>
                {toggleButton}
            </div>
        );
    }

    const renderItems = (items: SqlCollectionInfo[]) =>
        items.map((collection) => (
            <SqlCollectionListItem
                key={collection.id}
                collection={collection}
                icon={collectionIcon}
                query={query}
                isSelected={selectedId === collection.id}
                isFavorited={favoriteSet.has(collection.id)}
                onToggleFavorite={onToggleFavorite}
            />
        ));

    const renderBody = () => {
        switch (loadStatus.status) {
            case ApiStatus.Loading:
                return <SkeletonRows count={8} label={loadingMessage ?? ""} />;
            case ApiStatus.Error:
                return (
                    <div className={styles.messageContainer} role="alert">
                        <ErrorCircleRegular className={styles.errorIcon} />
                        <Text>{errorMessage}</Text>
                    </div>
                );
            case ApiStatus.Loaded:
                break;
            default:
                return undefined;
        }

        if (matches.length === 0) {
            return <div className={styles.messageContainer}>{noItemsFoundMessage}</div>;
        }

        const showGroups = favorites.length > 0;
        return (
            <List
                role="listbox"
                aria-label={title}
                selectionMode="single"
                navigationMode="composite"
                selectedItems={selectedId ? [selectedId] : []}
                onSelectionChange={onSelectionChange}>
                {showGroups && (
                    <div className={styles.groupLabel} role="presentation">
                        {Loc.connectionDialog.favorites}
                    </div>
                )}
                {renderItems(favorites)}
                {showGroups && others.length > 0 && (
                    <div className={styles.groupLabel} role="presentation">
                        {query.trim() ? Loc.connectionDialog.allMatches : allGroupLabel}
                    </div>
                )}
                {renderItems(others)}
            </List>
        );
    };

    return (
        <div className={styles.listPane} style={{ width: `${width}px` }}>
            <div className={styles.listHeader}>
                <span className={styles.listTitle}>
                    {countText ? `${title} · ${countText}` : title}
                </span>
                {toggleButton}
            </div>
            <SearchBox
                className={styles.listSearch}
                size="small"
                placeholder={searchPlaceholder}
                aria-label={searchPlaceholder}
                // The dialog focuses this search when the user switches to Azure or Fabric.
                data-focus-id={FocusTargets.browseSearch}
                value={query}
                onChange={(_e, data) => onQueryChange(data.value ?? "")}
            />
            <div className={styles.listScroll}>{renderBody()}</div>
        </div>
    );
};

const SqlCollectionListItem = ({
    collection,
    icon,
    query,
    isSelected,
    isFavorited,
    onToggleFavorite,
}: {
    collection: SqlCollectionInfo;
    icon: ReactNode;
    query: string;
    isSelected: boolean;
    isFavorited: boolean;
    onToggleFavorite?: (collectionId: string) => void;
}) => {
    const styles = useSqlExplorerStyles();
    const favoriteLabel = isFavorited
        ? Loc.connectionDialog.removeFromFavorites
        : Loc.connectionDialog.addToFavorites;

    const toggleFavorite = (e: SyntheticEvent) => {
        e.stopPropagation();
        e.preventDefault();
        onToggleFavorite?.(collection.id);
    };

    return (
        <ListItem
            value={collection.id}
            className={mergeClasses(styles.listItem, isSelected && styles.listItemSelected)}
            aria-label={collection.displayName}
            // Native tooltip: Fluent tooltips cover neighboring rows and the star.
            title={`${collection.displayName}\n${collection.id}`}
            // eslint-disable-next-line no-restricted-syntax
            checkmark={null}>
            <span className={styles.iconSlot}>
                {collection.loadStatus.status === ApiStatus.Loading ? (
                    <Spinner size="extra-tiny" />
                ) : collection.loadStatus.status === ApiStatus.Error ? (
                    <ErrorCircleRegular
                        className={styles.itemIcon}
                        aria-label={collection.loadStatus.message}
                    />
                ) : (
                    icon
                )}
            </span>
            <span className={styles.itemName}>
                <HighlightedText text={collection.displayName} query={query} />
            </span>
            {onToggleFavorite && (
                <button
                    type="button"
                    className={styles.starButton}
                    style={{ visibility: isFavorited || isSelected ? "visible" : undefined }}
                    data-star="true"
                    onClick={toggleFavorite}
                    onKeyDown={(e) => {
                        if (e.code === KeyCode.Enter || e.code === KeyCode.Space) {
                            toggleFavorite(e);
                        }
                    }}
                    title={favoriteLabel}
                    aria-label={favoriteLabel}
                    aria-pressed={isFavorited}>
                    {isFavorited ? (
                        <StarFilled className={mergeClasses(styles.itemIcon, styles.starFilled)} />
                    ) : (
                        <StarRegular className={styles.itemIcon} />
                    )}
                </button>
            )}
        </ListItem>
    );
};

export interface SqlCollectionListProps {
    collections: SqlCollectionInfo[];
    selectedId: string | undefined;
    onSelect: (collection: SqlCollectionInfo) => void;
    loadStatus: Status;
    /** Icon shown before each collection's name */
    collectionIcon: ReactNode;
    /** "Subscriptions" or "Workspaces" */
    title: string;
    /** Label of the non-favorite group when not searching */
    allGroupLabel: string;
    query: string;
    onQueryChange: (query: string) => void;
    searchPlaceholder?: string;
    noItemsFoundMessage?: string;
    loadingMessage?: string;
    errorMessage?: string;
    favoritedIds: string[];
    onToggleFavorite?: (collectionId: string) => void;
    width: number;
    isCollapsed: boolean;
    onToggleCollapsed: () => void;
    collapseLabel?: string;
    expandLabel?: string;
}
