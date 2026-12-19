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
import { locConstants as Loc } from "../../common/locConstants";
import { ApiStatus } from "../../../sharedInterfaces/webview";
import EntraSignInEmpty from "./components/entraSignInEmpty.component";
import { SqlExplorerSkeleton } from "./components/fabric/explorerSkeleton.component";
import { SqlExplorer } from "./components/fabric/sqlExplorer.component";

export const azureLogoColor = () => {
    return require(`../../media/azure-color.svg`);
};

/** The form fields under the explorer. The explorer fills in the rest. */
const azureConnectionFields = (field: keyof IConnectionDialogProfile) =>
    !["server", "port", "database"].includes(field);

export const AzureBrowsePage = () => {
    const context = useContext(ConnectionDialogContext);
    const azureAccounts = useBrowseSelector((s) => s.accounts);
    const loadingAzureAccountsStatus = useBrowseSelector((s) => s.accountsStatus);

    useEffect(() => {
        void context?.browseActions.ensureLoaded(ConnectionInputMode.AzureBrowse);
    }, [context]);

    if (context === undefined) {
        return undefined;
    }

    const hasAccounts = (azureAccounts?.length ?? 0) > 0;
    // NotStarted means the page just opened and is about to load accounts.
    const accountsLoading =
        loadingAzureAccountsStatus === ApiStatus.NotStarted ||
        loadingAzureAccountsStatus === ApiStatus.Loading;

    return (
        <div>
            {accountsLoading && <SqlExplorerSkeleton label={Loc.azure.loadingAzureAccounts} />}
            {!accountsLoading && (
                <EntraSignInEmpty
                    loadAccountStatus={ApiStatus.Loaded}
                    hasAccounts={hasAccounts}
                    brandImageSource={azureLogoColor()}
                    signInText={Loc.connectionDialog.signIntoAzureToBrowse}
                    linkText={Loc.azure.signIntoAzure}
                    loadingText={Loc.azure.loadingAzureAccounts}
                    onSignInClick={() =>
                        void context.browseActions.signIn(ConnectionInputMode.AzureBrowse)
                    }
                />
            )}
            {!accountsLoading && hasAccounts && (
                <>
                    <SqlExplorer
                        mode={ConnectionInputMode.AzureBrowse}
                        onSelectCollection={() =>
                            context.setConnectionProperties({ server: "", database: "" })
                        }
                        connectionFields={azureConnectionFields}
                        onSelectDatabase={(db) => {
                            const { selectedAccountId, selectedTenantId } =
                                context.browseStore.getState();
                            context.setConnectionProperties({
                                server: db.server,
                                ...(db.databases.length > 0 ? { database: db.databases[0] } : {}),
                                authenticationType: AuthenticationType.AzureMFA,
                                accountId: selectedAccountId ?? "",
                                tenantId: selectedTenantId ?? "",
                                // Database Hub opens the server's databases by this ID.
                                resourceId: db.resourceId ?? "",
                            });
                        }}
                        strings={{
                            title: Loc.connectionDialog.azureDatabases,
                            collectionListTitle: Loc.connectionDialog.subscriptions,
                            allCollectionsLabel: Loc.connectionDialog.allSubscriptions,
                            collectionSearchPlaceholder: Loc.connectionDialog.searchSubscriptions,
                            contentsSearchPlaceholder:
                                Loc.connectionDialog.searchServersAndDatabases,
                            noCollectionsFoundMessage: Loc.connectionDialog.noSubscriptionsFound,
                            selectCollectionMessage:
                                Loc.connectionDialog.selectASubscriptionToViewServers,
                            loadingCollectionsMessage: Loc.connectionDialog.loadingSubscriptions,
                            errorLoadingCollectionsMessage:
                                Loc.connectionDialog.errorLoadingSubscriptions,
                            loadingDatabasesMessage:
                                Loc.connectionDialog.loadingServersInSubscription,
                            errorLoadingDatabasesMessage: Loc.connectionDialog.errorLoadingServers,
                            noDatabasesInCollectionMessage:
                                Loc.connectionDialog.noServersFoundInSubscription,
                            collapseCollectionListLabel:
                                Loc.connectionDialog.collapseAzureSubscriptionExplorer,
                            expandCollectionListLabel:
                                Loc.connectionDialog.expandAzureSubscriptionExplorer,
                        }}
                    />

                    <BrowseConnectionFields include={azureConnectionFields} />
                </>
            )}
        </div>
    );
};
