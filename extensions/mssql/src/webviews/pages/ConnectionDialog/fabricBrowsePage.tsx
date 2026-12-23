/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { useContext, useEffect } from "react";
import { ConnectionDialogContext } from "./connectionDialogStateProvider";
import { useBrowseSelector } from "./connectionDialogSelector";
import {
    AuthenticationType,
    ConnectionInputMode,
    IConnectionDialogProfile,
} from "../../../sharedInterfaces/connectionDialog";
import { BrowseConnectionFields } from "./components/browseConnectionFields.component";
import { SqlDbInfo, SqlArtifactTypes } from "../../../sharedInterfaces/fabric";
import { locConstants as Loc } from "../../common/locConstants";
import { ApiStatus } from "../../../sharedInterfaces/webview";
import EntraSignInEmpty from "./components/entraSignInEmpty.component";
import { SqlExplorerSkeleton } from "./components/fabric/explorerSkeleton.component";
import { SqlExplorer } from "./components/fabric/sqlExplorer.component";
import { getTypeDisplayName } from "./components/fabric/sqlCollectionContentsList.component";

export const FabricBrowsePage = () => {
    const context = useContext(ConnectionDialogContext);
    const loadingAzureAccountsStatus = useBrowseSelector((s) => s.accountsStatus);
    const azureAccounts = useBrowseSelector((s) => s.accounts);

    useEffect(() => {
        void context?.browseActions.ensureLoaded(ConnectionInputMode.FabricBrowse);
    }, [context]);

    if (context === undefined) {
        return undefined;
    }

    const log = context.log;

    function setCommonConnectionProperties(
        database: SqlDbInfo,
        values: Partial<IConnectionDialogProfile>,
    ) {
        const { selectedAccountId, selectedTenantId } = context!.browseStore.getState();
        context!.setConnectionProperties({
            ...values,
            profileName: generateProfileName(database),
            authenticationType: AuthenticationType.AzureMFA,
            accountId: selectedAccountId ?? "",
            tenantId: selectedTenantId ?? "",
        });
    }

    async function handleDatabaseSelected(database: SqlDbInfo) {
        switch (database.type) {
            case SqlArtifactTypes.SqlAnalyticsEndpoint: {
                const serverUrl = await context!.getSqlAnalyticsEndpointUriFromFabric(database);
                setCommonConnectionProperties(database, { server: serverUrl });

                return;
            }
            case SqlArtifactTypes.SqlDatabase:
                setCommonConnectionProperties(database, {
                    server: database.server,
                    database: database.databases[0],
                    // Database Hub opens the database by its Fabric item ID.
                    resourceId: database.id,
                });

                return;
            case SqlArtifactTypes.Warehouse:
                setCommonConnectionProperties(database, {
                    server: database.server,
                    database: database.displayName,
                });

                return;
            default:
                log.warn("Unknown server type selected.");
        }
    }

    const hasAccounts = (azureAccounts?.length ?? 0) > 0;
    // NotStarted means the page just opened and is about to load accounts.
    const accountsLoading =
        loadingAzureAccountsStatus === ApiStatus.NotStarted ||
        loadingAzureAccountsStatus === ApiStatus.Loading;

    return (
        <div>
            {accountsLoading && (
                <SqlExplorerSkeleton label={Loc.connectionDialog.loadingFabricAccounts} />
            )}
            {!accountsLoading && (
                <EntraSignInEmpty
                    loadAccountStatus={ApiStatus.Loaded}
                    hasAccounts={hasAccounts}
                    brandImageSource={fabricLogoColor()}
                    signInText={Loc.connectionDialog.signIntoFabricToBrowse}
                    linkText={Loc.connectionDialog.signIntoFabric}
                    loadingText={Loc.connectionDialog.loadingFabricAccounts}
                    onSignInClick={() => {
                        void context.browseActions.signIn(ConnectionInputMode.FabricBrowse);
                    }}
                />
            )}
            {!accountsLoading && hasAccounts && (
                <>
                    <SqlExplorer
                        mode={ConnectionInputMode.FabricBrowse}
                        strings={{
                            title: Loc.connectionDialog.fabricDatabases,
                            collectionListTitle: Loc.connectionDialog.workspaces,
                            allCollectionsLabel: Loc.connectionDialog.allWorkspaces,
                            collectionSearchPlaceholder: Loc.connectionDialog.filterWorkspaces,
                            contentsSearchPlaceholder:
                                Loc.connectionDialog.searchDatabasesInWorkspace,
                            noCollectionsFoundMessage: Loc.connectionDialog.noFabricWorkspacesFound,
                            selectCollectionMessage:
                                Loc.connectionDialog.selectAFabricWorkspaceToViewDatabases,
                            loadingCollectionsMessage: Loc.connectionDialog.loadingFabricWorkspaces,
                            errorLoadingCollectionsMessage:
                                Loc.connectionDialog.errorLoadingFabricWorkspaces,
                            loadingDatabasesMessage:
                                Loc.connectionDialog.loadingFabricWorkspaceDatabases,
                            errorLoadingDatabasesMessage:
                                Loc.connectionDialog.errorLoadingFabricWorkspaceDatabases,
                            noDatabasesInCollectionMessage:
                                Loc.connectionDialog.noDatabasesFoundInFabricWorkspace,
                            collapseCollectionListLabel:
                                Loc.connectionDialog.collapseFabricWorkspaceExplorer,
                            expandCollectionListLabel:
                                Loc.connectionDialog.expandFabricWorkspaceExplorer,
                        }}
                        onSelectCollection={() =>
                            context.setConnectionProperties({ server: "", database: "" })
                        }
                        onSelectDatabase={handleDatabaseSelected}
                        connectionFields={fabricConnectionFields}
                    />

                    <BrowseConnectionFields
                        include={fabricConnectionFields}
                        disabled={["authenticationType"]}
                    />
                </>
            )}
        </div>
    );
};
export const fabricLogoColor = () => {
    return require(`../../media/fabric-color.svg`);
};

const fabricAuthOptions: (keyof IConnectionDialogProfile)[] = [
    "authenticationType",
    "accountId",
    "tenantId",
];

/** The form fields under the explorer. The explorer fills in the rest. */
const fabricConnectionFields = (field: keyof IConnectionDialogProfile) =>
    fabricAuthOptions.includes(field);

function generateProfileName(database: SqlDbInfo) {
    return `${database.displayName} (${getTypeDisplayName(database.type)})`;
}
