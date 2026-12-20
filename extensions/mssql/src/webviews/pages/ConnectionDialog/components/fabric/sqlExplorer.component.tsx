/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { useCallback, useContext, useMemo, useRef, useState } from "react";
import { Field, mergeClasses } from "@fluentui/react-components";
import { useFormStyles } from "../../../../common/forms/form.component";
import { useBrowseSelector } from "../../connectionDialogSelector";
import { ConnectionDialogContext } from "../../connectionDialogStateProvider";
import { useCompactControlStyles } from "../../compactControls.styles";
import SqlExplorerHeader from "./sqlExplorerHeader.component";
import { SelectIntent, SqlCollectionContentsList } from "./sqlCollectionContentsList.component";
import { SqlCollectionList } from "./sqlCollectionList.component";
import { SqlDbInfo, SqlCollectionInfo } from "../../../../../sharedInterfaces/fabric";
import { DEFAULT_LIST_WIDTH, useSqlExplorerStyles } from "./sqlExplorer.styles";
import { ApiStatus, Status } from "../../../../../sharedInterfaces/webview";
import {
    BrowseMode,
    ConnectionInputMode,
    IConnectionDialogProfile,
} from "../../../../../sharedInterfaces/connectionDialog";
import { locConstants as Loc } from "../../../../common/locConstants";
import { SubscriptionIcon, WorkspaceIcon } from "../browseIcons";

/** Azure or Fabric browse: account and tenant, the collections, and their contents. */
export const SqlExplorer = ({
    mode,
    onSelectCollection,
    onSelectDatabase,
    connectionFields,
    strings,
}: SqlExplorerProps) => {
    const context = useContext(ConnectionDialogContext)!;
    const browseActions = context.browseActions;
    const collections = useBrowseSelector((s) => s.modes[mode].collections);
    const collectionsLoadStatus = useBrowseSelector((s) => s.modes[mode].collectionsStatus);
    const favoritedIds = useBrowseSelector((s) => s.modes[mode].favoriteIds);
    const view = useBrowseSelector((s) => s.modes[mode].view);
    const tenantsStatus = useBrowseSelector((s) => s.tenantsStatus);
    const tenantsError = useBrowseSelector((s) => s.tenantsError);
    const notSignedInTenant = useBrowseSelector((s) => s.notSignedInTenant);

    const styles = useSqlExplorerStyles();
    const compactStyles = useCompactControlStyles();
    const formStyles = useFormStyles();
    const isAzure = mode === ConnectionInputMode.AzureBrowse;

    const [listWidth, setListWidth] = useState(DEFAULT_LIST_WIDTH);
    const [isListCollapsed, setIsListCollapsed] = useState(false);
    const dragStart = useRef<{ x: number; width: number } | undefined>(undefined);

    // While tenants load or fail, show that in both panes rather than stale collections.
    const tenantsLoading = tenantsStatus === ApiStatus.Loading;
    const tenantsFailed = tenantsStatus === ApiStatus.Error;
    const blockedMessage = notSignedInTenant
        ? Loc.connectionDialog.notSignedIntoTenant(notSignedInTenant.name)
        : tenantsFailed
          ? tenantsError
          : undefined;
    const effectiveStatus: Status = tenantsLoading
        ? { status: ApiStatus.Loading }
        : blockedMessage
          ? { status: ApiStatus.Error }
          : collectionsLoadStatus;
    const loadingMessage = tenantsLoading
        ? Loc.azure.loadingTenants
        : strings.loadingCollectionsMessage;
    const visibleCollections = tenantsLoading || blockedMessage ? [] : collections;
    const selectedCollection = visibleCollections.find((c) => c.id === view.selectedCollectionId);

    async function selectDatabase(database: SqlDbInfo, intent: SelectIntent) {
        await onSelectDatabase(database);
        if (intent === "connect") {
            context.connect();
        } else if (intent === "next") {
            context.focusNextStep(connectionFields);
        }
    }

    const sort = useMemo(
        () => ({ column: view.sortColumn, descending: view.sortDescending }),
        [view.sortColumn, view.sortDescending],
    );

    const handleCollectionSelected = useCallback(
        (collection: SqlCollectionInfo) => {
            browseActions.selectCollection(mode, collection.id);
            onSelectCollection?.(collection);
        },
        [browseActions, mode, onSelectCollection],
    );

    function handleDragStart(e: React.MouseEvent) {
        dragStart.current = { x: e.clientX, width: listWidth };
        const onMouseMove = (ev: MouseEvent) => {
            if (dragStart.current) {
                const delta = ev.clientX - dragStart.current.x;
                setListWidth(Math.max(160, Math.min(480, dragStart.current.width + delta)));
            }
        };
        const onMouseUp = () => {
            dragStart.current = undefined;
            document.removeEventListener("mousemove", onMouseMove);
            document.removeEventListener("mouseup", onMouseUp);
        };
        document.addEventListener("mousemove", onMouseMove);
        document.addEventListener("mouseup", onMouseUp);
        e.preventDefault();
    }

    const collectionIcon = isAzure ? <SubscriptionIcon /> : <WorkspaceIcon />;

    return (
        <div className={mergeClasses(styles.sqlExplorerWrapper, compactStyles.root)}>
            {/* A form field like the others: the label and the pickers line up with the form. */}
            <div className={formStyles.formComponentDiv}>
                <Field label={strings.title} orientation="horizontal">
                    <SqlExplorerHeader
                        onSignIntoMicrosoftAccount={() => void browseActions.signIn(mode)}
                        onSelectAccountId={(id) => void browseActions.selectAccount(mode, id)}
                        onSelectTenantId={(id) => void browseActions.selectTenant(mode, id)}
                    />
                </Field>
            </div>
            <div className={styles.frame}>
                <SqlCollectionList
                    collections={visibleCollections}
                    selectedId={selectedCollection?.id}
                    onSelect={handleCollectionSelected}
                    loadStatus={effectiveStatus}
                    collectionIcon={collectionIcon}
                    title={strings.collectionListTitle}
                    allGroupLabel={strings.allCollectionsLabel}
                    query={view.collectionQuery}
                    onQueryChange={(collectionQuery) =>
                        browseActions.setView(mode, { collectionQuery })
                    }
                    searchPlaceholder={strings.collectionSearchPlaceholder}
                    noItemsFoundMessage={strings.noCollectionsFoundMessage}
                    loadingMessage={loadingMessage}
                    errorMessage={blockedMessage ?? strings.errorLoadingCollectionsMessage}
                    favoritedIds={favoritedIds}
                    onToggleFavorite={(id) => void browseActions.toggleFavorite(mode, id)}
                    width={listWidth}
                    isCollapsed={isListCollapsed}
                    onToggleCollapsed={() => setIsListCollapsed((collapsed) => !collapsed)}
                    collapseLabel={strings.collapseCollectionListLabel}
                    expandLabel={strings.expandCollectionListLabel}
                />
                {!isListCollapsed && (
                    <div className={styles.dragHandle} onMouseDown={handleDragStart} />
                )}
                <SqlCollectionContentsList
                    variant={isAzure ? "azure" : "fabric"}
                    collection={selectedCollection}
                    loadStatus={effectiveStatus}
                    query={view.contentsQuery}
                    onQueryChange={(contentsQuery) =>
                        browseActions.setView(mode, { contentsQuery })
                    }
                    typeFilter={view.typeFilter}
                    onTypeFilterChange={(typeFilter) => browseActions.setView(mode, { typeFilter })}
                    expandedServerIds={view.expandedServerIds}
                    onExpandedServerIdsChange={(expandedServerIds) =>
                        browseActions.setView(mode, { expandedServerIds })
                    }
                    sort={sort}
                    onSortChange={({ column, descending }) =>
                        browseActions.setView(mode, {
                            sortColumn: column,
                            sortDescending: descending,
                        })
                    }
                    selectedItemId={view.selectedItemId}
                    onSelectItem={(selectedItemId, item, intent) => {
                        browseActions.setView(mode, { selectedItemId });
                        void selectDatabase(item, intent);
                    }}
                    searchPlaceholder={strings.contentsSearchPlaceholder}
                    selectCollectionMessage={strings.selectCollectionMessage}
                    loadingCollectionsMessage={loadingMessage}
                    errorLoadingCollectionsMessage={
                        blockedMessage ?? strings.errorLoadingCollectionsMessage
                    }
                    loadingDatabasesMessage={strings.loadingDatabasesMessage}
                    errorLoadingDatabasesMessage={strings.errorLoadingDatabasesMessage}
                    noDatabasesInCollectionMessage={strings.noDatabasesInCollectionMessage}
                    onRetry={notSignedInTenant ? undefined : () => void browseActions.retry(mode)}
                    onSignIntoTenant={
                        notSignedInTenant
                            ? () => void browseActions.signIntoSelectedTenant(mode)
                            : undefined
                    }
                />
            </div>
        </div>
    );
};

export interface SqlExplorerStrings {
    /** Section label above the explorer, shown in small caps */
    title: string;
    /** "Subscriptions" or "Workspaces" */
    collectionListTitle: string;
    /** Label of the non-favorite group when not searching */
    allCollectionsLabel: string;
    collectionSearchPlaceholder: string;
    contentsSearchPlaceholder: string;
    noCollectionsFoundMessage?: string;
    selectCollectionMessage?: string;
    loadingCollectionsMessage?: string;
    errorLoadingCollectionsMessage?: string;
    loadingDatabasesMessage?: (collectionName?: string) => string;
    errorLoadingDatabasesMessage?: string;
    noDatabasesInCollectionMessage?: (collectionName?: string) => string;
    collapseCollectionListLabel?: string;
    expandCollectionListLabel?: string;
}

export interface SqlExplorerProps {
    /** The browse mode whose collections to show */
    mode: BrowseMode;
    onSelectCollection?: (collection: SqlCollectionInfo) => void;
    /** Fills the form from the database. Resolves once the form has the values. */
    onSelectDatabase: (database: SqlDbInfo) => void | Promise<void>;
    /** The form fields shown under the explorer, where Enter on a database moves focus next. */
    connectionFields: (field: keyof IConnectionDialogProfile) => boolean;
    strings: SqlExplorerStrings;
}
