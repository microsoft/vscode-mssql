/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import {
    AuthenticationType,
    ConnectionDialogFormItemSpec,
    IConnectionDialogProfile,
} from "../../../sharedInterfaces/connectionDialog";
import { FormItemValidationState } from "../../../sharedInterfaces/form";
import { locConstants } from "../../common/locConstants";

/** Form field specs keyed by profile property. */
export type FormComponents = Partial<
    Record<keyof IConnectionDialogProfile, ConnectionDialogFormItemSpec>
>;

/** Properties that trigger a database list fetch when changed. */
export const DATABASE_FETCH_TRIGGER_PROPS: readonly (keyof IConnectionDialogProfile)[] = [
    "server", // server, obviously
    "port", // another port is another instance
    "authenticationType", // auth info because changing auth may change ability to connect/list databases
    "user",
    "password",
    "accountId",
    "tenantId",
    "encrypt",
    "trustServerCertificate", // trustServerCertificate because enabling this may be required to connect/list databases
];

/** Properties the user types, which are complete only when the field loses focus. */
const TYPED_PROPS: readonly (keyof IConnectionDialogProfile)[] = [
    "server",
    "port",
    "user",
    "password",
];

/** Whether a change to the property may need another database list. */
export function shouldRefreshDatabaseList(
    propertyName: keyof IConnectionDialogProfile,
    isBlur: boolean,
): boolean {
    return (
        DATABASE_FETCH_TRIGGER_PROPS.includes(propertyName) &&
        (isBlur || !TYPED_PROPS.includes(propertyName))
    );
}

const VALID: FormItemValidationState = { isValid: true, validationMessage: "" };

function invalid(validationMessage: string): FormItemValidationState {
    return { isValid: false, validationMessage };
}

function usesUserName(authType: string | undefined): boolean {
    return (
        authType === AuthenticationType.SqlLogin ||
        authType === AuthenticationType.ActiveDirectoryDefault ||
        authType === AuthenticationType.ActiveDirectoryServicePrincipal
    );
}

function usesPassword(authType: string | undefined): boolean {
    return (
        authType === AuthenticationType.SqlLogin ||
        authType === AuthenticationType.ActiveDirectoryServicePrincipal
    );
}

/** Validates one field of the profile. Fields without rules are always valid. */
export function validateField(
    propertyName: keyof IConnectionDialogProfile,
    profile: IConnectionDialogProfile,
): FormItemValidationState {
    const loc = locConstants.connectionDialog;
    const authType = profile.authenticationType;
    const isMfa = authType === AuthenticationType.AzureMFA;
    const isServicePrincipal = authType === AuthenticationType.ActiveDirectoryServicePrincipal;
    const value = profile[propertyName];

    switch (propertyName) {
        case "server":
            return value ? VALID : invalid(loc.serverIsRequired);
        case "port": {
            const portValue = String(value ?? "").trim();
            const port = Number(portValue);
            const isValid =
                portValue.length === 0 || (Number.isInteger(port) && port >= 1 && port <= 65535);
            return isValid ? VALID : invalid(loc.invalidPort);
        }
        case "user":
            if ((authType === AuthenticationType.SqlLogin || isServicePrincipal) && !value) {
                return invalid(
                    isServicePrincipal ? loc.applicationClientIdIsRequired : loc.usernameIsRequired,
                );
            }
            return VALID;
        case "password":
            if (isServicePrincipal && !value && !profile.emptyPasswordInput) {
                return invalid(loc.clientSecretIsRequired);
            }
            return VALID;
        case "accountId":
            return isMfa && !value ? invalid(loc.microsoftAccountIsRequired) : VALID;
        case "tenantId":
            return isMfa && !value ? invalid(loc.tenantIdIsRequired) : VALID;
        default:
            return VALID;
    }
}

/** Returns the visible active fields that fail validation. */
export function getInvalidFields(
    profile: IConnectionDialogProfile,
    components: FormComponents,
    activeFields: readonly (keyof IConnectionDialogProfile)[],
): (keyof IConnectionDialogProfile)[] {
    return activeFields.filter((field) => {
        const component = components[field];
        return component && !component.hidden && !validateField(field, profile).isValid;
    });
}

/**
 * Applies the rules that depend on the selected authentication type: which fields are hidden,
 * whether a user name is required, and the Service Principal labels. Keeps the identity of every
 * spec that does not change, so that unaffected fields do not render again.
 */
export function applyFieldRules(
    components: FormComponents,
    profile: IConnectionDialogProfile,
    originalLabels: OriginalLabels,
): FormComponents {
    const loc = locConstants.connectionDialog;
    const authType = profile.authenticationType;
    const isMfa = authType === AuthenticationType.AzureMFA;
    const isServicePrincipal = authType === AuthenticationType.ActiveDirectoryServicePrincipal;
    const tenantCount = components.tenantId?.options?.length ?? 0;

    const hidden = new Set<keyof IConnectionDialogProfile>();
    if (!usesUserName(authType)) {
        hidden.add("user");
    }
    if (!usesPassword(authType)) {
        hidden.add("password");
        hidden.add("savePassword");
    }
    if (!isMfa) {
        hidden.add("accountId");
        hidden.add("tenantId");
    } else if (tenantCount < 2) {
        hidden.add("tenantId");
    }

    const overrides: Partial<
        Record<keyof IConnectionDialogProfile, Partial<ConnectionDialogFormItemSpec>>
    > = {
        user: {
            required: authType === AuthenticationType.SqlLogin || isServicePrincipal,
            label: isServicePrincipal ? loc.applicationClientId : originalLabels.user?.label,
            tooltip: isServicePrincipal
                ? loc.applicationClientIdTooltip
                : originalLabels.user?.tooltip,
        },
        password: {
            label: isServicePrincipal ? loc.clientSecret : originalLabels.password?.label,
            tooltip: isServicePrincipal
                ? loc.clientSecretTooltip
                : originalLabels.password?.tooltip,
        },
        savePassword: {
            label: isServicePrincipal ? loc.saveSecret : originalLabels.savePassword?.label,
        },
    };

    let changed = false;
    const next: FormComponents = {};

    for (const key of Object.keys(components) as (keyof IConnectionDialogProfile)[]) {
        const component = components[key]!;
        const isHidden = hidden.has(key);
        const override = overrides[key] ?? {};
        const desired: Partial<ConnectionDialogFormItemSpec> = { hidden: isHidden, ...override };

        if (isHidden && component.validation) {
            // A hidden field is never invalid.
            desired.validation = undefined;
        }

        const needsUpdate = (Object.keys(desired) as (keyof ConnectionDialogFormItemSpec)[]).some(
            (prop) => component[prop] !== desired[prop],
        );

        if (needsUpdate) {
            changed = true;
            next[key] = { ...component, ...desired };
        } else {
            next[key] = component;
        }
    }

    return changed ? next : components;
}

/** The STS labels of the fields that Service Principal relabels, kept to restore them. */
export type OriginalLabels = Partial<
    Record<"user" | "password" | "savePassword", { label: string; tooltip?: string }>
>;

export function captureOriginalLabels(components: FormComponents): OriginalLabels {
    const labels: OriginalLabels = {};
    for (const key of ["user", "password", "savePassword"] as const) {
        const component = components[key];
        if (component) {
            labels[key] = { label: component.label, tooltip: component.tooltip };
        }
    }
    return labels;
}

/** Returns a copy of the profile with the values of hidden fields cleared. */
export function cleanConnection(
    profile: IConnectionDialogProfile,
    components: FormComponents,
): IConnectionDialogProfile {
    const cleaned = { ...profile };
    for (const component of Object.values(components)) {
        if (component?.hidden) {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            (cleaned as any)[component.propertyName] = undefined;
        }
    }
    return cleaned;
}

/** Whether the profile has enough to connect and list its databases. */
export function isReadyForDatabaseFetch(profile: IConnectionDialogProfile): boolean {
    if (!profile.server) {
        return false;
    }

    switch (profile.authenticationType) {
        case AuthenticationType.SqlLogin:
        case AuthenticationType.ActiveDirectoryServicePrincipal:
            return !!(profile.user && profile.password);
        case AuthenticationType.AzureMFA:
            return !!profile.accountId;
        case AuthenticationType.Integrated:
        case AuthenticationType.ActiveDirectoryDefault:
            return true;
        default:
            return false;
    }
}

/**
 * Identifies the connection details a database list was loaded with. Holds the password, so keep it
 * in memory only.
 */
export function getDatabaseFetchKey(profile: IConnectionDialogProfile): string {
    return JSON.stringify(
        DATABASE_FETCH_TRIGGER_PROPS.map((propertyName) => String(profile[propertyName] ?? "")),
    );
}
