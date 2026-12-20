/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { FormContextProps, FormEvent, FormItemOptions, FormItemSpec, FormState } from "./form";
import {
    LocalContainersContextProps,
    DockerConnectionProfile as LocalContainersFormState,
    LocalContainersReducers,
    LocalContainersState,
} from "./localContainers";
import { ApiStatus } from "./webview";
import { ConnectionGroupSpec } from "./connectionGroup";
import { IDialogProps } from "./connectionDialog";
import {
    FabricProvisioningContextProps,
    FabricProvisioningFormState,
    FabricProvisioningReducers,
    FabricProvisioningState,
} from "./fabricProvisioning";
import {
    AzureSqlDatabaseContextProps,
    AzureSqlDatabaseFormState,
    AzureSqlDatabaseReducers,
    AzureSqlDatabaseState,
    LocalDatabaseSource,
} from "./azureSqlDatabase";

export class DeploymentWebviewState implements FormState<
    DeploymentFormState,
    DeploymentWebviewState,
    DeploymentFormItemSpec
> {
    loadState: ApiStatus = ApiStatus.Loading;
    errorMessage?: string;
    deploymentType: DeploymentType = DeploymentType.LocalContainers;
    initialDeploymentType?: DeploymentType;
    initialLocalDatabaseSource?: LocalDatabaseSource;
    dialog: IDialogProps | undefined;
    deploymentTypeState: DeploymentTypeState = {} as DeploymentTypeState;
    formState: DeploymentFormState = {} as DeploymentFormState;
    formComponents: Partial<Record<keyof DeploymentFormState, DeploymentFormItemSpec>> = {};
    formErrors: string[] = [];
    connectionGroupOptions: FormItemOptions[] = [];
}

export interface DeploymentCommonReducers {
    /**
     * Initializes the deployment context with specific deployment type details.
     * @param deploymentType The type of deployment to initialize.
     */
    initializeDeploymentSpecifics: {
        deploymentType: DeploymentType;
        /** Deployment experience to attribute telemetry to, when it differs from deploymentType. */
        workflowDeploymentType?: DeploymentType;
    };

    /**
     * Handles form-related actions and state updates.
     */
    formAction: {
        event: FormEvent<DeploymentFormState>;
    };

    toggleFormOptionFavorite: {
        propertyName: keyof DeploymentFormState;
        favoriteId: string;
    };

    /**
     * Handles the action of creating a connection group.
     */
    createConnectionGroup: {
        connectionGroupSpec: ConnectionGroupSpec;
    };

    /**
     * Handles the action of opening/closing the connection group dialog.
     */
    setConnectionGroupDialogState: { shouldOpen: boolean };

    /**
     * Reducer for cleanup and disposal logic.
     */
    dispose: {};

    /**
     * Prompts the user to save the provided deployment script to a file.
     */
    downloadDeploymentScript: { content: string; fileName: string };

    /**
     * Adds the provided deployment script to the root of the current workspace.
     */
    addDeploymentScriptToWorkspace: { content: string; fileName: string };
}

export interface DeploymentCommonContextProps extends FormContextProps<DeploymentFormState> {
    /**
     * Initializes the deployment context with specific deployment type details.
     * @param deploymentType The type of deployment to initialize.
     */
    initializeDeploymentSpecifics(
        deploymentType: DeploymentType,
        workflowDeploymentType?: DeploymentType,
    ): void;

    /**
     * Handles form-related actions and state updates.
     * @param event The form event containing the action and data.
     */
    formAction(event: FormEvent<DeploymentFormState>): void;

    toggleFormOptionFavorite(propertyName: keyof DeploymentFormState, favoriteId: string): void;

    /**
     * Creates a connection group based on the provided spec.
     */
    createConnectionGroup(connectionGroupSpec: ConnectionGroupSpec): void;

    /**
     * Sets the visibility of the connection group dialog based on the provided state.
     * @param shouldOpen - A boolean indicating whether the dialog should be open or closed.
     */
    setConnectionGroupDialogState(shouldOpen: boolean): void;

    /**
     * Cleans up and disposes of resources used by the deployment context.
     */
    dispose(): void;

    /**
     * Prompts the user to save the provided deployment script to a file.
     */
    downloadDeploymentScript(content: string, fileName: string): void;

    /**
     * Adds the provided deployment script to the root of the current workspace.
     */
    addDeploymentScriptToWorkspace(content: string, fileName: string): void;
}

/**
 * Enumeration representing the different deployment types
 */
export enum DeploymentType {
    LocalContainers = 0,
    FabricProvisioning = 1,
    AzureSqlDatabase = 2,
    DevContainer = 3,
    AzureSqlContainer = 4,
    LocalToCloud = 5,
}

/**
 * The deploy command takes its arguments from whatever invokes it -- a menu, another extension,
 * the command palette -- so a value arriving that way is checked against the enum rather than
 * only against `number`.
 */
export function isDeploymentType(value: unknown): value is DeploymentType {
    return typeof value === "number" && DeploymentType[value] !== undefined;
}

export interface DeploymentFormItemSpec extends FormItemSpec<
    DeploymentFormState,
    DeploymentWebviewState,
    DeploymentFormItemSpec
> {
    componentWidth: string;
}

export type DeploymentTypeState =
    | LocalContainersState
    | FabricProvisioningState
    | AzureSqlDatabaseState;

export type DeploymentContextProps = DeploymentCommonContextProps &
    LocalContainersContextProps &
    FabricProvisioningContextProps &
    AzureSqlDatabaseContextProps;

export type DeploymentReducers = DeploymentCommonReducers &
    LocalContainersReducers &
    FabricProvisioningReducers &
    AzureSqlDatabaseReducers;

export type DeploymentFormState =
    | LocalContainersFormState
    | FabricProvisioningFormState
    | AzureSqlDatabaseFormState;
