/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { useContext, useEffect } from "react";
import { ConnectionDialogContext } from "./connectionDialogStateProvider";
import { useBrowseSelector, useConnectionDialogSelector } from "./connectionDialogSelector";
import { Label, makeStyles } from "@fluentui/react-components";
import { FormField } from "../../common/forms/form.component";
import {
    AuthenticationType,
    ConnectionDialogContextProps,
    ConnectionDialogFormItemSpec,
    ConnectionDialogFormState,
    ConnectionInputMode,
    IConnectionDialogProfile,
} from "../../../sharedInterfaces/connectionDialog";
import { locConstants as Loc } from "../../common/locConstants";
import { ApiStatus } from "../../../sharedInterfaces/webview";
import EntraSignInEmpty from "./components/entraSignInEmpty.component";
import { SqlExplorerSkeleton } from "./components/fabric/explorerSkeleton.component";
import { SqlExplorer } from "./components/fabric/sqlExplorer.component";

export const azureLogoColor = () => {
    return require(`../../media/azure-color.svg`);
};

export const AzureBrowsePage = () => {
    const context = useContext(ConnectionDialogContext);
    const formState = useConnectionDialogSelector((s) => s.formState);
    const azureAccounts = useBrowseSelector((s) => s.accounts);
    const loadingAzureAccountsStatus = useBrowseSelector((s) => s.accountsStatus);
    const formComponents = useConnectionDialogSelector((s) => s.formComponents);
    const mainOptions = useConnectionDialogSelector((s) => s.connectionComponents.mainOptions);
    const styles = useStyles();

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
                        showTypeFilter={false}
                        showResourceGroupColumn={true}
                        expandableServers={true}
                        onSelectCollection={() =>
                            context.setConnectionProperties({ server: "", database: "" })
                        }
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
                            collectionListLabel: Loc.connectionDialog.azureSubscriptions,
                            collectionSearchPlaceholder: Loc.connectionDialog.searchSubscriptions,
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

                    {formState.server && (
                        <>
                            <div
                                className={styles.componentGroupHeader}
                                style={{ marginTop: "16px" }}>
                                <Label>{Loc.connectionDialog.connectionAuthentication}</Label>
                            </div>
                            <div className={styles.componentGroupContainer}>
                                {mainOptions
                                    .filter(
                                        // filter out inputs that are manually handled
                                        (opt) => !["server", "port", "database"].includes(opt),
                                    )
                                    .map((inputName, idx) => {
                                        const component =
                                            formComponents[
                                                inputName as keyof IConnectionDialogProfile
                                            ];
                                        if (component?.hidden !== false) {
                                            return undefined;
                                        }

                                        return (
                                            <FormField<
                                                IConnectionDialogProfile,
                                                ConnectionDialogFormState,
                                                ConnectionDialogFormItemSpec,
                                                ConnectionDialogContextProps
                                            >
                                                key={idx}
                                                context={context}
                                                formState={formState}
                                                component={component}
                                                idx={idx}
                                                props={{ orientation: "horizontal" }}
                                            />
                                        );
                                    })}
                            </div>
                        </>
                    )}
                </>
            )}
        </div>
    );
};

const useStyles = makeStyles({
    componentGroupHeader: {
        marginBottom: "8px",
    },
    componentGroupContainer: {
        padding: "8px",
        border: "0.5px solid var(--vscode-editorWidget-border)",
        borderRadius: "2px",
    },
});
