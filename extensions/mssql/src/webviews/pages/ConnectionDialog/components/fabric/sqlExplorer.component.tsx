/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { useContext, useMemo, useRef, useState } from "react";
import { Label, mergeClasses } from "@fluentui/react-components";
import { useCompactControlStyles } from "../../compactControls.styles";
import { useBrowseSelector } from "../../connectionDialogSelector";
import { ConnectionDialogContext } from "../../connectionDialogStateProvider";
import SqlExplorerHeader from "./sqlExplorerHeader.component";
import { SqlCollectionContentsList } from "./sqlCollectionContentsList.component";
import { SqlCollectionList } from "./sqlCollectionList.component";
import { SqlDbInfo, SqlCollectionInfo } from "../../../../../sharedInterfaces/fabric";
import { useSqlExplorerStyles } from "./sqlExplorer.styles";
import { ApiStatus, Status } from "../../../../../sharedInterfaces/webview";
import { BrowseMode, ConnectionInputMode } from "../../../../../sharedInterfaces/connectionDialog";
import { getWorkspaceIconUrl, SubscriptionIcon } from "../browseIcons";
import { locConstants as Loc } from "../../../../common/locConstants";

export const SqlExplorer = ({
    mode,
    onSelectCollection,
    onSelectDatabase,
    strings,
    showTypeFilter,
    showResourceGroupColumn,
    expandableServers,
}: SqlExplorerProps) => {
    const browseActions = useContext(ConnectionDialogContext)!.browseActions;
    const collections = useBrowseSelector((s) => s.modes[mode].collections);
    const collectionsLoadStatus = useBrowseSelector((s) => s.modes[mode].collectionsStatus);
    const favoritedIds = useBrowseSelector((s) => s.modes[mode].favoriteIds);
    const tenantsStatus = useBrowseSelector((s) => s.tenantsStatus);
    const notSignedInTenant = useBrowseSelector((s) => s.notSignedInTenant);
    const tenantsError = useBrowseSelector((s) => s.tenantsError);

    // When tenants are still loading, show a loading state in both panels
    // so the user doesn't see stale data from the previous account selection.
    const tenantsLoading = tenantsStatus === ApiStatus.Loading;

    const tenantsFailed = tenantsStatus === ApiStatus.Error;
    const notSignedInErrorMessage = notSignedInTenant
        ? Loc.connectionDialog.notSignedIntoTenant(notSignedInTenant.name)
        : tenantsFailed
          ? tenantsError
          : undefined;

    const effectiveCollectionsLoadStatus: Status = tenantsLoading
        ? { status: ApiStatus.Loading }
        : notSignedInTenant || tenantsFailed
          ? { status: ApiStatus.Error }
          : collectionsLoadStatus;
    const effectiveLoadingMessage = tenantsLoading
        ? Loc.azure.loadingTenants
        : strings?.loadingCollectionsMessage;

    const sqlStyles = useSqlExplorerStyles();
    const compactStyles = useCompactControlStyles();

    const [selectedCollectionId, setSelectedCollectionId] = useState<string | undefined>(undefined);
    const [sidebarWidth, setSidebarWidth] = useState(250);

    const isDragging = useRef(false);
    const dragStartX = useRef(0);
    const dragStartWidth = useRef(0);

    function handleDragStart(e: React.MouseEvent) {
        isDragging.current = true;
        dragStartX.current = e.clientX;
        dragStartWidth.current = sidebarWidth;

        const onMouseMove = (ev: MouseEvent) => {
            if (!isDragging.current) return;
            const delta = ev.clientX - dragStartX.current;
            setSidebarWidth(Math.max(150, Math.min(500, dragStartWidth.current + delta)));
        };

        const onMouseUp = () => {
            isDragging.current = false;
            document.removeEventListener("mousemove", onMouseMove);
            document.removeEventListener("mouseup", onMouseUp);
        };

        document.addEventListener("mousemove", onMouseMove);
        document.addEventListener("mouseup", onMouseUp);
        e.preventDefault();
    }

    const selectedCollection = useMemo(() => {
        if (collections.length === 0 || !selectedCollectionId) {
            return undefined;
        }

        return collections.find((w) => w.id === selectedCollectionId);
    }, [collections, selectedCollectionId]);

    function handleCollectionSelected(collection: SqlCollectionInfo) {
        setSelectedCollectionId(collection.id);
        browseActions.selectCollection(mode, collection.id);
        onSelectCollection?.(collection);
    }

    function handleDatabaseSelected(database: SqlDbInfo) {
        onSelectDatabase(database);
    }

    const collectionIcon =
        mode === ConnectionInputMode.AzureBrowse ? (
            <SubscriptionIcon />
        ) : (
            <img src={getWorkspaceIconUrl()} alt="" className={sqlStyles.itemIcon} />
        );

    return (
        <div className={mergeClasses(sqlStyles.sqlExplorerWrapper, compactStyles.root)}>
            {strings?.title && (
                <Label className={sqlStyles.sqlExplorerTitle}>{strings.title}</Label>
            )}
            <div className={sqlStyles.frame}>
                <SqlExplorerHeader
                    onSignIntoMicrosoftAccount={() => void browseActions.signIn(mode)}
                    onSelectAccountId={(id) => void browseActions.selectAccount(mode, id)}
                    onSelectTenantId={(id) => void browseActions.selectTenant(mode, id)}
                />
                <div className={sqlStyles.workspaceExplorer}>
                    <SqlCollectionList
                        workspaces={tenantsLoading || notSignedInTenant ? [] : collections}
                        selectedWorkspace={
                            tenantsLoading || notSignedInTenant ? undefined : selectedCollection
                        }
                        onSelectWorkspace={handleCollectionSelected}
                        loadStatus={effectiveCollectionsLoadStatus}
                        collectionIcon={collectionIcon}
                        listLabel={strings?.collectionListLabel}
                        searchPlaceholder={strings?.collectionSearchPlaceholder}
                        noItemsFoundMessage={strings?.noCollectionsFoundMessage}
                        loadingMessage={effectiveLoadingMessage}
                        errorMessage={
                            notSignedInErrorMessage ?? strings?.errorLoadingCollectionsMessage
                        }
                        favoritedIds={favoritedIds}
                        onToggleFavorite={(id) => void browseActions.toggleFavorite(mode, id)}
                        width={sidebarWidth}
                        collapseLabel={strings?.collapseCollectionListLabel}
                        expandLabel={strings?.expandCollectionListLabel}
                    />
                    <div className={sqlStyles.dragHandle} onMouseDown={handleDragStart} />
                    <SqlCollectionContentsList
                        selectedWorkspace={
                            tenantsLoading || notSignedInTenant ? undefined : selectedCollection
                        }
                        onSelectDatabase={handleDatabaseSelected}
                        loadStatus={effectiveCollectionsLoadStatus}
                        selectCollectionMessage={strings?.selectCollectionMessage}
                        loadingCollectionsMessage={effectiveLoadingMessage}
                        errorLoadingCollectionsMessage={
                            notSignedInErrorMessage ?? strings?.errorLoadingCollectionsMessage
                        }
                        loadingDatabasesMessage={strings?.loadingDatabasesMessage}
                        errorLoadingDatabasesMessage={strings?.errorLoadingDatabasesMessage}
                        noDatabasesInCollectionMessage={strings?.noDatabasesInCollectionMessage}
                        showTypeFilter={showTypeFilter}
                        showResourceGroupColumn={showResourceGroupColumn}
                        expandableServers={expandableServers}
                        onRetry={
                            notSignedInTenant ? undefined : () => void browseActions.retry(mode)
                        }
                        onSignIntoTenant={
                            notSignedInTenant
                                ? () => void browseActions.signIntoSelectedTenant(mode)
                                : undefined
                        }
                    />
                </div>
            </div>
        </div>
    );
};

export interface SqlExplorerStrings {
    /** Optional title label displayed above the explorer content */
    title?: string;
    /** aria-label for the collection list */
    collectionListLabel?: string;
    /** Placeholder for the collection search input */
    collectionSearchPlaceholder?: string;
    /** Message when no collections are found */
    noCollectionsFoundMessage?: string;
    /** Message when no collection is selected */
    selectCollectionMessage?: string;
    /** Message while collection list is loading */
    loadingCollectionsMessage?: string;
    /** Message on collection list load error */
    errorLoadingCollectionsMessage?: string;
    /** Message while databases/servers are loading (receives collection displayName) */
    loadingDatabasesMessage?: (collectionName?: string) => string;
    /** Message on database/server load error */
    errorLoadingDatabasesMessage?: string;
    /** Message when no databases/servers are found (receives collection displayName) */
    noDatabasesInCollectionMessage?: (collectionName?: string) => string;
    /** aria-label/title for the collapse sidebar button */
    collapseCollectionListLabel?: string;
    /** aria-label/title for the expand sidebar button */
    expandCollectionListLabel?: string;
}

export interface SqlExplorerProps {
    /** The browse mode whose collections to show */
    mode: BrowseMode;
    /** Whether to show the type filter menu button (default: true) */
    showTypeFilter?: boolean;
    /** Whether to show the Resource Group column (default: false) */
    showResourceGroupColumn?: boolean;
    /**
     * When true, each server entry is rendered as an expandable parent row whose
     * children are the actual databases on that server. Server rows toggle expansion
     * on click and are not selectable; only the revealed database rows are selectable.
     * (default: false)
     */
    expandableServers?: boolean;
    onSelectCollection?: (collection: SqlCollectionInfo) => void;
    onSelectDatabase: (database: SqlDbInfo) => void;
    /** UI strings bundle */
    strings: SqlExplorerStrings;
}
