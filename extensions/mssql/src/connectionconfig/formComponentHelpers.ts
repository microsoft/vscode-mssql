/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { ConnectionOption } from "vscode-mssql";
import {
    AuthenticationType,
    ConnectionComponentGroup,
    ConnectionComponentsInfo,
    ConnectionDialogFormItemSpec,
    ConnectionDialogFormState,
    IConnectionDialogProfile,
} from "../sharedInterfaces/connectionDialog";
import { FormItemOptions, FormItemSpec, FormItemType } from "../sharedInterfaces/form";
import { sendErrorEvent } from "extension-toolkit/vscode";
import { TelemetryActions, TelemetryViews } from "../sharedInterfaces/telemetry";
import { ConnectionDialog as Loc } from "../constants/locConstants";
import { CapabilitiesResult, GetCapabilitiesRequest } from "../models/contracts/connection";
import { getErrorMessage } from "../utils/utils";
import ConnectionManager from "../controllers/connectionManager";
import { ConnectionDialogWebviewController } from "./connectionDialogWebviewController";
import { getLogger } from "../models/logger";

const logger = getLogger("ConnectionComponents");

export async function generateConnectionComponents(
    connectionManager: ConnectionManager,
    connectionGroupOptions: Promise<FormItemOptions[]>,
): Promise<Record<keyof IConnectionDialogProfile, ConnectionDialogFormItemSpec>> {
    // get list of connection options from Tools Service
    const capabilitiesResult: CapabilitiesResult = await connectionManager.client.sendRequest(
        GetCapabilitiesRequest.type,
        {},
    );
    const connectionOptions: ConnectionOption[] =
        capabilitiesResult.capabilities.connectionProvider.options;

    const groupNames = capabilitiesResult.capabilities.connectionProvider.groupDisplayNames;

    const result: Record<
        keyof IConnectionDialogProfile,
        ConnectionDialogFormItemSpec
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
    > = {} as any; // force empty record for intial blank state

    const _mainOptionNames = new Set<string>([
        ...ConnectionDialogWebviewController.mainOptions,
        "profileName",
        "groupId",
    ]);

    for (const option of connectionOptions) {
        try {
            result[option.name as keyof IConnectionDialogProfile] = {
                ...convertToFormComponent(option),
                isAdvancedOption: !_mainOptionNames.has(option.name),
                optionCategory: option.groupName,
                optionCategoryLabel: groupNames[option.groupName] ?? option.groupName,
            };
        } catch (err) {
            logger.error(
                `Error loading connection option '${option.name}': ${getErrorMessage(err)}`,
            );
            sendErrorEvent(
                TelemetryViews.ConnectionDialog,
                TelemetryActions.LoadConnectionProperties,
                {
                    error: err,
                    includeErrorMessage: true,
                    additionalProps: {
                        connectionOptionName: option.name,
                    },
                },
            );
        }
    }

    completeFormComponents(result, await connectionGroupOptions);

    return result;
}

export function groupAdvancedOptions(
    components: Record<keyof IConnectionDialogProfile, ConnectionDialogFormItemSpec>,
    componentsInfo: ConnectionComponentsInfo,
): ConnectionComponentGroup[] {
    const groupMap: Map<string, ConnectionComponentGroup> = new Map([
        // initialize with display order; any that aren't pre-defined will be appended
        // these values must match the GroupName defined in SQL Tools Service.
        ["general", undefined],
        ["security", undefined],
        ["resiliency", undefined],
        ["failover", undefined],
        ["pooling", undefined],
        ["context", undefined],
    ]);

    const optionsToGroup = Object.values(components).filter(
        (c) => c.isAdvancedOption && !componentsInfo.mainOptions.includes(c.propertyName),
    );

    for (const option of optionsToGroup) {
        if (
            // new group ID or group ID hasn't been initialized yet
            !groupMap.has(option.optionCategory) ||
            groupMap.get(option.optionCategory) === undefined
        ) {
            groupMap.set(option.optionCategory, {
                groupName: option.optionCategoryLabel,
                options: [option.propertyName],
            });
        } else {
            groupMap.get(option.optionCategory).options.push(option.propertyName);
        }
    }

    return Array.from(groupMap.values());
}

export function convertToFormComponent(
    connOption: ConnectionOption,
): FormItemSpec<IConnectionDialogProfile, ConnectionDialogFormState, ConnectionDialogFormItemSpec> {
    switch (connOption.valueType) {
        case "boolean":
            return {
                propertyName: connOption.name as keyof IConnectionDialogProfile,
                label: connOption.displayName,
                required: connOption.isRequired,
                type: FormItemType.Checkbox,
                tooltip: connOption.description,
            };
        case "string":
            return {
                propertyName: connOption.name as keyof IConnectionDialogProfile,
                label: connOption.displayName,
                required: connOption.isRequired,
                type: FormItemType.Input,
                tooltip: connOption.description,
            };
        case "password":
            return {
                propertyName: connOption.name as keyof IConnectionDialogProfile,
                label: connOption.displayName,
                required: connOption.isRequired,
                type: FormItemType.Password,
                tooltip: connOption.description,
            };

        case "number":
            return {
                propertyName: connOption.name as keyof IConnectionDialogProfile,
                label: connOption.displayName,
                required: connOption.isRequired,
                type: FormItemType.Input,
                tooltip: connOption.description,
            };
        case "category":
            return {
                propertyName: connOption.name as keyof IConnectionDialogProfile,
                label: connOption.displayName,
                required: connOption.isRequired,
                type: FormItemType.Dropdown,
                tooltip: connOption.description,
                options: connOption.categoryValues.map((v) => {
                    return {
                        displayName: v.displayName ?? v.name, // Use name if displayName is not provided
                        value: v.name,
                    };
                }),
            };
        default:
            const error = `Unhandled connection option type: ${connOption.valueType}`;
            sendErrorEvent(
                TelemetryViews.ConnectionDialog,
                TelemetryActions.LoadConnectionProperties,
                { error: new Error(error), includeErrorMessage: true },
            );
    }
}

/**
 * Adds the fields that STS does not describe. The webview handles validation, field visibility,
 * the Microsoft account options and the account "Sign in" button.
 */
export function completeFormComponents(
    components: Partial<Record<keyof IConnectionDialogProfile, ConnectionDialogFormItemSpec>>,
    connectionGroupOptions: FormItemOptions[],
) {
    // Add additional components that are not part of the connection options
    components["profileName"] = {
        propertyName: "profileName",
        label: Loc.profileName,
        required: false,
        type: FormItemType.Input,
        isAdvancedOption: false,
    };

    components["groupId"] = getGroupIdFormItem(
        connectionGroupOptions,
    ) as ConnectionDialogFormItemSpec;

    components["savePassword"] = {
        propertyName: "savePassword",
        label: Loc.savePassword,
        required: false,
        type: FormItemType.Checkbox,
        isAdvancedOption: false,
    };

    components["accountId"] = {
        propertyName: "accountId",
        label: Loc.microsoftAccount,
        required: true,
        type: FormItemType.Dropdown,
        options: [],
        placeholder: Loc.selectAnAccount,
        isAdvancedOption: false,
    };

    components["tenantId"] = {
        propertyName: "tenantId",
        label: Loc.tenantId,
        required: true,
        type: FormItemType.Dropdown,
        options: [],
        hidden: true,
        placeholder: Loc.selectATenant,
        isAdvancedOption: false,
    };

    components["connectionString"] = {
        type: FormItemType.TextArea,
        propertyName: "connectionString",
        label: Loc.connectionString,
        required: true,
        isAdvancedOption: false,
    };

    // add info tooltips to Entra auth type options
    if (components["authenticationType"]?.options) {
        const requiresKerberos = process.platform === "darwin" || process.platform === "linux";

        for (const option of components["authenticationType"]?.options) {
            if (option.value === AuthenticationType.ActiveDirectoryDefault) {
                option.infoTooltip = Loc.entraDefaultAuthTooltip;
            } else if (option.value === AuthenticationType.AzureMFA) {
                option.infoTooltip = Loc.entraMfaAuthTooltip;
            } else if (option.value === AuthenticationType.ActiveDirectoryServicePrincipal) {
                option.infoTooltip = Loc.entraServicePrincipalAuthTooltip;
            } else if (option.value === AuthenticationType.Integrated && requiresKerberos) {
                option.infoTooltip = Loc.kerberosAuthTooltip;
            }
        }
    }

    if (components["database"]) {
        components["database"] = {
            ...components["database"],
            type: FormItemType.Combobox,
            options: [],
            freeform: true, // allow users to enter a database that isn't populated automatically (e.g. user doesn't have LIST permission)
            placeholder: Loc.selectDatabase,
        };
    }
}

export function getGroupIdFormItem(connectionGroupOptions: FormItemOptions[]) {
    return {
        propertyName: "groupId",
        label: Loc.connectionGroup,
        required: false,
        type: FormItemType.SearchableDropdown,
        options: connectionGroupOptions,
        isAdvancedOption: false,
        placeholder: Loc.selectConnectionGroup,
        searchBoxPlaceholder: Loc.searchConnectionGroups,
    };
}
