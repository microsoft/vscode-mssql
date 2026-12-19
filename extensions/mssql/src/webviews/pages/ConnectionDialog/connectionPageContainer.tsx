/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import "./sqlServerRotation.css";

import {
    AddFirewallRuleDialogProps,
    ConnectionDialogContextProps,
    ConnectionDialogFormItemSpec,
    ConnectionDialogFormState,
    ConnectionInputMode,
    ConnectionStringDialogProps,
    IConnectionDialogProfile,
    ChangePasswordDialogProps,
    TrustServerCertDialogProps,
} from "../../../sharedInterfaces/connectionDialog";
import {
    CREATE_NEW_GROUP_ID,
    CreateConnectionGroupDialogProps,
} from "../../../sharedInterfaces/connectionGroup";
import {
    Field,
    Link,
    makeStyles,
    Radio,
    RadioGroup,
    Skeleton,
    SkeletonItem,
} from "@fluentui/react-components";
import { Form20Regular } from "@fluentui/react-icons";
import { FormField, useFormStyles } from "../../common/forms/form.component";
import { ReactNode, useContext } from "react";

import { AzureBrowsePage } from "./azureBrowsePage";
import { ConnectionDialogContext } from "./connectionDialogStateProvider";
import { useConnectionDialogSelector } from "./connectionDialogSelector";
import { ConnectionFormPage } from "./connectionFormPage";
import { TrustServerCertificateDialog } from "./components/trustServerCertificateDialog.component";
import { ConnectionStringDialog } from "./components/connectionStringDialog.component";
import { locConstants } from "../../common/locConstants";
import { AddFirewallRuleDialog } from "../AddFirewallRule/addFirewallRule.component";
import { ConnectionGroupDialog } from "../ConnectionGroup/connectionGroup.component";
import {
    renderColorSwatch,
    SearchableDropdownOptions,
} from "../../common/searchableDropdown.component";
import { FabricBrowsePage } from "./fabricBrowsePage";
import { AzureIcon20, FabricIcon20 } from "../../common/icons/fluentIcons";
import { ChangePasswordDialog } from "../ChangePassword/changePasswordDialog";
import { DialogMessage } from "../../common/dialogMessage";

function renderContent(selectedInputMode: ConnectionInputMode): ReactNode {
    switch (selectedInputMode) {
        case ConnectionInputMode.Parameters:
            return <ConnectionFormPage />;
        case ConnectionInputMode.AzureBrowse:
            return <AzureBrowsePage />;
        case ConnectionInputMode.FabricBrowse:
            return <FabricBrowsePage />;
    }
}

const useStyles = makeStyles({
    inputLink: {
        display: "flex",
        alignItems: "center",
    },
    formContent: {
        width: "100%",
        boxSizing: "border-box",
        padding: "0 16px",
    },
    skeletonRow: {
        display: "grid",
        gridTemplateColumns: "33% 1fr",
        gap: "12px",
        alignItems: "center",
        marginBottom: "16px",
    },
});

const SKELETON_ROWS = 7;

/** Placeholder rows shown until the dialog's initial data arrives. */
const FormSkeleton = ({ rowClassName }: { rowClassName: string }) => (
    <Skeleton aria-label={locConstants.connectionDialog.loadingConnectionForm}>
        {Array.from({ length: SKELETON_ROWS }, (_, i) => (
            <div key={i} className={rowClassName}>
                <SkeletonItem size={16} />
                <SkeletonItem size={24} />
            </div>
        ))}
    </Skeleton>
);

export const ConnectionInfoFormContainer = () => {
    const context = useContext(ConnectionDialogContext)!;
    const dialog = useConnectionDialogSelector((s) => s.dialog);
    const formMessage = useConnectionDialogSelector((s) => s.formMessage);
    const formState = useConnectionDialogSelector((s) => s.formState);
    const formComponents = useConnectionDialogSelector((s) => s.formComponents);
    const selectedInputMode = useConnectionDialogSelector((s) => s.selectedInputMode);
    const isInitialized = useConnectionDialogSelector((s) => s.isInitialized);
    const formStyles = useFormStyles();
    const styles = useStyles();

    if (!isInitialized) {
        return (
            <div className={styles.formContent}>
                <FormSkeleton rowClassName={styles.skeletonRow} />
            </div>
        );
    }

    const changePasswordDialogState =
        dialog?.type === "changePassword" ? (dialog as ChangePasswordDialogProps).props : undefined;

    function handleConnect(event: React.FormEvent) {
        event.preventDefault();
        context.connect();
    }

    return (
        <form id="connectionForm" onSubmit={handleConnect}>
            <button type="submit" style={{ display: "none" }} aria-hidden="true" tabIndex={-1} />
            <div className={styles.formContent}>
                {formMessage && (
                    <DialogMessage
                        message={formMessage}
                        onMessageButtonClicked={context.messageButtonClicked}
                        onCloseMessage={context.closeMessage}
                    />
                )}

                {dialog?.type === "trustServerCert" && (
                    <TrustServerCertificateDialog
                        dialogProps={dialog as TrustServerCertDialogProps}
                    />
                )}
                {dialog?.type === "addFirewallRule" && (
                    <AddFirewallRuleDialog
                        mode="modal"
                        state={(dialog as AddFirewallRuleDialogProps).props}
                        addFirewallRule={context.addFirewallRule}
                        closeDialog={context.closeDialog}
                        signIntoAzure={context.signIntoAzureForFirewallRule}
                    />
                )}
                {dialog?.type === "changePassword" && (
                    <ChangePasswordDialog
                        mode="modal"
                        serverName={changePasswordDialogState?.server}
                        userName={changePasswordDialogState?.userName}
                        onSubmit={context.changePassword}
                        onClose={context.closeDialog}
                    />
                )}
                {dialog?.type === "loadFromConnectionString" && (
                    <ConnectionStringDialog dialogProps={dialog as ConnectionStringDialogProps} />
                )}
                {dialog?.type === "createConnectionGroup" && (
                    <ConnectionGroupDialog
                        mode="modal"
                        state={(dialog as CreateConnectionGroupDialogProps).props}
                        saveConnectionGroup={context.createConnectionGroup}
                        closeDialog={context.closeDialog}
                    />
                )}

                <FormField<
                    IConnectionDialogProfile,
                    ConnectionDialogFormState,
                    ConnectionDialogFormItemSpec,
                    ConnectionDialogContextProps
                >
                    context={context}
                    formState={formState}
                    component={formComponents["profileName"] as ConnectionDialogFormItemSpec}
                    idx={0}
                    props={{ orientation: "horizontal" }}
                />

                <FormField<
                    IConnectionDialogProfile,
                    ConnectionDialogFormState,
                    ConnectionDialogFormItemSpec,
                    ConnectionDialogContextProps
                >
                    context={context}
                    formState={formState}
                    component={formComponents["groupId"] as ConnectionDialogFormItemSpec}
                    idx={0}
                    props={{ orientation: "horizontal" }}
                    componentProps={{
                        onSelect: (option: SearchableDropdownOptions) => {
                            if (option.value === CREATE_NEW_GROUP_ID) {
                                context.openCreateConnectionGroupDialog();
                            } else {
                                context.formAction({
                                    propertyName: "groupId",
                                    isAction: false,
                                    value: option.value,
                                });
                            }
                        },
                        renderDecoration: (option: SearchableDropdownOptions) => {
                            return renderColorSwatch(option.color);
                        },
                    }}
                />

                <div className={formStyles.formComponentDiv}>
                    <Field label="Input type" orientation="horizontal">
                        <RadioGroup
                            onChange={(_, data) => {
                                context.setConnectionInputType(data.value as ConnectionInputMode);
                            }}
                            value={selectedInputMode}>
                            <Radio
                                value={ConnectionInputMode.Parameters}
                                label={
                                    <div className={styles.inputLink}>
                                        <Form20Regular style={{ marginRight: "8px" }} />
                                        {locConstants.connectionDialog.parameters}
                                        <span style={{ margin: "0 8px" }} />
                                        <Link
                                            onClick={() => {
                                                context.openConnectionStringDialog();
                                            }}
                                            inline>
                                            {locConstants.connectionDialog.loadFromConnectionString}
                                        </Link>
                                    </div>
                                }
                            />
                            <Radio
                                value={ConnectionInputMode.AzureBrowse}
                                label={
                                    <div className={styles.inputLink}>
                                        <AzureIcon20 style={{ marginRight: "8px" }} />
                                        {locConstants.connectionDialog.browseAzure}
                                    </div>
                                }
                            />
                            <Radio
                                value={ConnectionInputMode.FabricBrowse}
                                label={
                                    <div className={styles.inputLink}>
                                        <FabricIcon20 style={{ marginRight: "8px" }} />
                                        {locConstants.connectionDialog.browseFabric}
                                    </div>
                                }
                            />
                        </RadioGroup>
                    </Field>
                </div>
                {renderContent(selectedInputMode)}
            </div>
        </form>
    );
};
