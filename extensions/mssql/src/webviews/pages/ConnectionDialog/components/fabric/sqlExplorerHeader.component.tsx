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
    Skeleton,
    SkeletonItem,
    Tooltip,
    makeStyles,
} from "@fluentui/react-components";
import { WarningRegular } from "@fluentui/react-icons";
import { ApiStatus } from "../../../../../sharedInterfaces/webview";
import { locConstants as Loc } from "../../../../common/locConstants";
import { addNewMicrosoftAccount } from "../../../../common/constants";
import { useBrowseSelector } from "../../connectionDialogSelector";

/** The Account and Tenant pickers above the explorer. */
const SqlExplorerHeader = ({
    onSignIntoMicrosoftAccount,
    onSelectAccountId,
    onSelectTenantId,
}: SqlExplorerHeaderProps) => {
    const styles = useStyles();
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
        <div className={styles.headerContainer}>
            <div className={styles.field}>
                <Label id={accountLabelId} size="small" className={styles.label}>
                    {Loc.connectionDialog.account}
                </Label>
                <Dropdown
                    aria-labelledby={accountLabelId}
                    className={styles.dropdown}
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
            <div className={styles.field}>
                <Label id={tenantLabelId} size="small" className={styles.label}>
                    {Loc.azure.tenant}
                </Label>
                {tenantsStatus === ApiStatus.Loading ? (
                    <Skeleton aria-label={Loc.azure.loadingTenants} aria-busy="true">
                        <SkeletonItem size={24} />
                    </Skeleton>
                ) : (
                    <Dropdown
                        aria-labelledby={tenantLabelId}
                        className={styles.dropdown}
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
                                            {!tenant.isSignedIn && (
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
                                        {!tenant.isSignedIn && (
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
    headerContainer: {
        display: "flex",
        flexWrap: "wrap",
        gap: "8px 12px",
        marginBottom: "8px",
        minWidth: 0,
    },
    field: {
        display: "flex",
        flexDirection: "column",
        gap: "4px",
        flex: "1 1 180px",
        minWidth: 0,
        maxWidth: "320px",
    },
    label: {
        fontSize: "12px",
    },
    dropdown: {
        width: "100%",
        minWidth: 0,
        "& .fui-Dropdown__button": {
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
        },
    },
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
