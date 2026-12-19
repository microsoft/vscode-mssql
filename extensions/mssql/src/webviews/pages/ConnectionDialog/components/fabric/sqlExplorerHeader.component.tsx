/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { useId } from "react";
import {
    Dropdown,
    Label,
    Option,
    OptionOnSelectData,
    SelectionEvents,
    Tooltip,
    makeStyles,
} from "@fluentui/react-components";
import { WarningRegular } from "@fluentui/react-icons";
import { ApiStatus } from "../../../../../sharedInterfaces/webview";
import { locConstants as Loc } from "../../../../common/locConstants";
import { addNewMicrosoftAccount } from "../../../../common/constants";
import { useBrowseSelector } from "../../connectionDialogSelector";
import { useSqlExplorerStyles } from "./sqlExplorer.styles";
import { ControlSkeleton } from "./explorerSkeleton.component";

/** The Account and Tenant pickers above the explorer. */
const SqlExplorerHeader = ({
    onSignIntoMicrosoftAccount,
    onSelectAccountId,
    onSelectTenantId,
}: SqlExplorerHeaderProps) => {
    const styles = useStyles();
    const explorerStyles = useSqlExplorerStyles();
    const accountLabelId = useId();
    const tenantLabelId = useId();

    const accounts = useBrowseSelector((s) => s.accounts);
    const tenants = useBrowseSelector((s) => s.tenants);
    const selectedAccountId = useBrowseSelector((s) => s.selectedAccountId);
    const selectedTenantId = useBrowseSelector((s) => s.selectedTenantId);
    const tenantsStatus = useBrowseSelector((s) => s.tenantsStatus);

    const selectedAccountName = accounts.find((a) => a.id === selectedAccountId)?.name ?? "";
    const selectedTenantName = tenants.find((t) => t.id === selectedTenantId)?.name ?? "";

    function handleAccountChange(_event: SelectionEvents, data: OptionOnSelectData) {
        if (data.optionValue === addNewMicrosoftAccount) {
            onSignIntoMicrosoftAccount();
            return;
        }
        if (data.optionValue) {
            onSelectAccountId(data.optionValue);
        }
    }

    function handleTenantChange(_event: SelectionEvents, data: OptionOnSelectData) {
        if (data.optionValue) {
            onSelectTenantId(data.optionValue);
        }
    }

    return (
        <div className={explorerStyles.toolbar}>
            <div className={explorerStyles.toolbarField}>
                <Label id={accountLabelId} className={explorerStyles.toolbarLabel}>
                    {Loc.connectionDialog.account}
                </Label>
                <Dropdown
                    aria-labelledby={accountLabelId}
                    className={explorerStyles.toolbarControl}
                    value={selectedAccountName}
                    selectedOptions={selectedAccountId ? [selectedAccountId] : []}
                    onOptionSelect={handleAccountChange}
                    placeholder={Loc.connectionDialog.selectAnAccount}
                    size="small">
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
            </div>
            <div className={explorerStyles.toolbarField}>
                <Label id={tenantLabelId} className={explorerStyles.toolbarLabel}>
                    {Loc.azure.tenant}
                </Label>
                {tenantsStatus === ApiStatus.Loading ? (
                    <ControlSkeleton label={Loc.azure.loadingTenants} />
                ) : (
                    <Dropdown
                        aria-labelledby={tenantLabelId}
                        className={explorerStyles.toolbarControl}
                        value={selectedTenantName}
                        selectedOptions={selectedTenantId ? [selectedTenantId] : []}
                        onOptionSelect={handleTenantChange}
                        placeholder={Loc.azure.selectATenant}
                        size="small">
                        {tenants.map((tenant) => (
                            <Option key={tenant.id} value={tenant.id} text={tenant.name}>
                                <Tooltip
                                    content={
                                        <span>
                                            {tenant.name} ({tenant.id})
                                            {tenant.isSignedIn === false && (
                                                <>
                                                    <br />
                                                    {Loc.azure.tenantNotSignedIn}
                                                </>
                                            )}
                                        </span>
                                    }
                                    relationship="description"
                                    positioning="after">
                                    <div className={styles.tenantOptionContent}>
                                        <span className={styles.tenantOptionLabel}>
                                            {tenant.name}
                                        </span>
                                        {tenant.isSignedIn === false && (
                                            <WarningRegular
                                                className={styles.tenantWarningIcon}
                                                aria-label={Loc.azure.tenantNotSignedIn}
                                            />
                                        )}
                                    </div>
                                </Tooltip>
                            </Option>
                        ))}
                    </Dropdown>
                )}
            </div>
        </div>
    );
};

export default SqlExplorerHeader;

interface SqlExplorerHeaderProps {
    onSignIntoMicrosoftAccount: () => void;
    onSelectAccountId: (accountId: string) => void;
    onSelectTenantId: (tenantId: string) => void;
}

const useStyles = makeStyles({
    tenantOptionContent: {
        display: "flex",
        alignItems: "center",
        gap: "4px",
        width: "100%",
        overflow: "hidden",
    },
    tenantWarningIcon: {
        flexShrink: 0,
        fontSize: "14px",
    },
    tenantOptionLabel: {
        overflow: "hidden",
        textOverflow: "ellipsis",
        whiteSpace: "nowrap",
    },
});
