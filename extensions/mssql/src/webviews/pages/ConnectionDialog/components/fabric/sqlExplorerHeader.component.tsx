/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import {
    Avatar,
    Dropdown,
    Option,
    OptionOnSelectData,
    SelectionEvents,
    makeStyles,
} from "@fluentui/react-components";
import { Building16Regular, WarningRegular } from "@fluentui/react-icons";
import { ApiStatus } from "../../../../../sharedInterfaces/webview";
import { locConstants as Loc } from "../../../../common/locConstants";
import { addNewMicrosoftAccount } from "../../../../common/constants";
import { useBrowseSelector } from "../../connectionDialogSelector";
import { useSqlExplorerStyles } from "./sqlExplorer.styles";
import { ControlSkeleton } from "./explorerSkeleton.component";

const useStyles = makeStyles({
    optionContent: {
        display: "flex",
        alignItems: "center",
        gap: "6px",
        width: "100%",
        overflow: "hidden",
    },
    optionLabel: {
        overflow: "hidden",
        textOverflow: "ellipsis",
        whiteSpace: "nowrap",
    },
    warningIcon: {
        flexShrink: 0,
        fontSize: "14px",
        color: "var(--vscode-editorWarning-foreground)",
    },
});

/** The Account and Tenant pickers at the right of the explorer header. */
const SqlExplorerHeader = ({
    onSignIntoMicrosoftAccount,
    onSelectAccountId,
    onSelectTenantId,
}: SqlExplorerHeaderProps) => {
    const styles = useStyles();
    const explorerStyles = useSqlExplorerStyles();

    const accounts = useBrowseSelector((s) => s.accounts);
    const tenants = useBrowseSelector((s) => s.tenants);
    const selectedAccountId = useBrowseSelector((s) => s.selectedAccountId);
    const selectedTenantId = useBrowseSelector((s) => s.selectedTenantId);
    const tenantsStatus = useBrowseSelector((s) => s.tenantsStatus);

    const selectedAccountName = accounts.find((a) => a.id === selectedAccountId)?.name ?? "";
    const selectedTenant = tenants.find((t) => t.id === selectedTenantId);

    function handleAccountChange(_event: SelectionEvents, data: OptionOnSelectData) {
        if (data.optionValue === addNewMicrosoftAccount) {
            onSignIntoMicrosoftAccount();
        } else if (data.optionValue) {
            onSelectAccountId(data.optionValue);
        }
    }

    function handleTenantChange(_event: SelectionEvents, data: OptionOnSelectData) {
        if (data.optionValue) {
            onSelectTenantId(data.optionValue);
        }
    }

    return (
        <div className={explorerStyles.pickers}>
            <Dropdown
                aria-label={Loc.connectionDialog.account}
                title={selectedAccountName}
                className={explorerStyles.accountPicker}
                value={selectedAccountName}
                selectedOptions={selectedAccountId ? [selectedAccountId] : []}
                onOptionSelect={handleAccountChange}
                placeholder={Loc.connectionDialog.selectAnAccount}
                size="small"
                button={{
                    children: selectedAccountName ? (
                        <span className={explorerStyles.pickerValue}>
                            <Avatar
                                name={selectedAccountName}
                                size={16}
                                color="brand"
                                className={explorerStyles.pickerIcon}
                            />
                            {selectedAccountName}
                        </span>
                    ) : undefined,
                }}>
                {accounts.map((account) => (
                    <Option key={account.id} value={account.id} text={account.name}>
                        {account.name}
                    </Option>
                ))}
                <Option
                    text={Loc.azure.addAzureAccount}
                    key={addNewMicrosoftAccount}
                    value={addNewMicrosoftAccount}>
                    {Loc.azure.addAzureAccount}
                </Option>
            </Dropdown>

            {tenantsStatus === ApiStatus.Loading ? (
                <div className={explorerStyles.tenantPicker}>
                    <ControlSkeleton label={Loc.azure.loadingTenants} />
                </div>
            ) : (
                <Dropdown
                    aria-label={Loc.azure.tenant}
                    title={selectedTenant ? `${selectedTenant.name} (${selectedTenant.id})` : ""}
                    className={explorerStyles.tenantPicker}
                    value={selectedTenant?.name ?? ""}
                    selectedOptions={selectedTenantId ? [selectedTenantId] : []}
                    onOptionSelect={handleTenantChange}
                    placeholder={Loc.azure.selectATenant}
                    size="small"
                    button={{
                        children: selectedTenant ? (
                            <span className={explorerStyles.pickerValue}>
                                <Building16Regular className={explorerStyles.pickerIcon} />
                                {selectedTenant.name}
                            </span>
                        ) : undefined,
                    }}>
                    {tenants.map((tenant) => (
                        <Option
                            key={tenant.id}
                            value={tenant.id}
                            text={tenant.name}
                            title={
                                tenant.isSignedIn === false
                                    ? `${tenant.name} (${tenant.id}) — ${Loc.azure.tenantNotSignedIn}`
                                    : `${tenant.name} (${tenant.id})`
                            }>
                            <div className={styles.optionContent}>
                                <span className={styles.optionLabel}>{tenant.name}</span>
                                {tenant.isSignedIn === false && (
                                    <WarningRegular
                                        className={styles.warningIcon}
                                        aria-label={Loc.azure.tenantNotSignedIn}
                                    />
                                )}
                            </div>
                        </Option>
                    ))}
                </Dropdown>
            )}
        </div>
    );
};

export default SqlExplorerHeader;

interface SqlExplorerHeaderProps {
    onSignIntoMicrosoftAccount: () => void;
    onSelectAccountId: (accountId: string) => void;
    onSelectTenantId: (tenantId: string) => void;
}
