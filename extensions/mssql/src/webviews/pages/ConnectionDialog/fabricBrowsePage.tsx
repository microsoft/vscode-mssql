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
    const formState = useConnectionDialogSelector((s) => s.formState);
    const mainOptions = useConnectionDialogSelector((s) => s.connectionComponents.mainOptions);
    const formComponents = useConnectionDialogSelector((s) => s.formComponents);
    const styles = useStyles();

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
                            collectionListLabel: Loc.connectionDialog.fabricWorkspaces,
                            collectionSearchPlaceholder:
                                Loc.connectionDialog.searchFabricWorkspaces,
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
                                        (opt) => fabricAuthOptions.includes(opt), // filter to only necessary auth options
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
                                                componentProps={{
                                                    disabled: inputName === "authenticationType",
                                                }}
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
    icon: {
        width: "75px",
        height: "75px",
        marginBottom: "10px",
    },
    signInLink: {
        marginTop: "8px",
    },
    formRow: {
        display: "flex",
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "center",
    },
    componentGroupHeader: {
        marginBottom: "8px",
    },
    componentGroupContainer: {
        padding: "8px",
        border: "0.5px solid var(--vscode-editorWidget-border)",
        borderRadius: "2px",
    },
});

export const fabricLogoColor = () => {
    return require(`../../media/fabric-color.svg`);
};

const fabricAuthOptions: (keyof IConnectionDialogProfile)[] = [
    "authenticationType",
    "accountId",
    "tenantId",
];

function generateProfileName(database: SqlDbInfo) {
    return `${database.displayName} (${getTypeDisplayName(database.type)})`;
}
