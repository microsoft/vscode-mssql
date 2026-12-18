/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import type { ResourceManagementClient } from "@azure/arm-resources";
import type { SqlManagementClient } from "@azure/arm-sql";
import type { SubscriptionClient } from "@azure/arm-subscriptions";
import { getAzureSdk } from "./azureSdkLoader";
import { PagedAsyncIterableIterator } from "@azure/core-paging";
import * as path from "path";
import * as os from "os";
import * as vscode from "vscode";
import { VscodeHttpClient, withBearerToken } from "extension-toolkit/vscode";
import { AzureAuthType, IToken, UserGroup } from "../models/contracts/azure";
import * as Constants from "./constants";
import { TokenCredentialWrapper } from "./credentialWrapper";
import { getLogger } from "../models/logger";
import { getErrorMessage } from "../utils/utils";
import * as ExtensionConstants from "../constants/constants";

const configAzureAD = "azureActiveDirectory";
const logger = getLogger("AzureUtils");

/**
 * Helper method to convert azure results that comes as pages to an array
 * @param pages azure resources as pages
 * @param convertor a function to convert a value in page to the expected value to add to array
 * @returns array or Azure resources
 */
export async function getAllValues<T, TResult>(
    pages: PagedAsyncIterableIterator<T>,
    convertor: (input: T) => TResult | undefined,
): Promise<TResult[]> {
    let values: TResult[] = [];
    let newValue = await pages.next();
    while (!newValue.done) {
        values.push(convertor(newValue.value)!);
        newValue = await pages.next();
    }
    return values;
}

export type SubscriptionClientFactory = (token: IToken) => SubscriptionClient;
export function defaultSubscriptionClientFactory(token: IToken): SubscriptionClient {
    const { SubscriptionClient } = getAzureSdk();
    return new SubscriptionClient(new TokenCredentialWrapper(token));
}

export type ResourceManagementClientFactory = (
    token: IToken,
    subscriptionId: string,
) => ResourceManagementClient;
export function defaultResourceManagementClientFactory(
    token: IToken,
    subscriptionId: string,
): ResourceManagementClient {
    const { ResourceManagementClient } = getAzureSdk();
    return new ResourceManagementClient(new TokenCredentialWrapper(token), subscriptionId);
}

export type SqlManagementClientFactory = (
    token: IToken,
    subscriptionId: string,
) => SqlManagementClient;
export function defaultSqlManagementClientFactory(
    token: IToken,
    subscriptionId: string,
): SqlManagementClient {
    const { SqlManagementClient } = getAzureSdk();
    return new SqlManagementClient(new TokenCredentialWrapper(token), subscriptionId);
}

function getConfiguration(): vscode.WorkspaceConfiguration {
    return vscode.workspace.getConfiguration(Constants.extensionConfigSectionName);
}

export function getAzureActiveDirectoryConfig(): AzureAuthType {
    let config = getConfiguration();
    if (config) {
        const val: string | undefined = config.get(configAzureAD);
        if (val) {
            return AzureAuthType[val];
        }
    } else {
        return AzureAuthType.AuthCodeGrant;
    }
}

export function getEnableConnectionPoolingConfig(): boolean {
    const config = getConfiguration();
    if (config) {
        const val: boolean | undefined = config.get(Constants.enableConnectionPoolingSection);
        if (val !== undefined) {
            return val;
        }
    }
    return false; // default setting
}

export function getUseMsalEntraMfaAuthConfig(): boolean {
    return vscode.workspace
        .getConfiguration()
        .get<boolean>(ExtensionConstants.configUseMsalEntraMfaAuth, false);
}

export function getAppDataPath(): string {
    let platform = process.platform;
    switch (platform) {
        case "win32":
            return (
                process.env["APPDATA"] ||
                path.join(process.env["USERPROFILE"]!, "AppData", "Roaming")
            );
        case "darwin":
            return path.join(os.homedir(), "Library", "Application Support");
        case "linux":
            return process.env["XDG_CONFIG_HOME"] || path.join(os.homedir(), ".config");
        default:
            throw new Error("Platform not supported");
    }
}

/**
 * Fetches the groups a user belongs to from Microsoft Graph.
 *
 * @param userId - The Azure AD user ID of the user.
 * @returns A promise that resolves to an array of UserGroup objects containing `id` and `displayName`.
 *
 * @throws Will throw an error if no access token is available.
 */
export async function fetchUserGroups(userId: string): Promise<UserGroup[]> {
    const graphBaseUri = vscode.Uri.parse("https://graph.microsoft.com/v1.0/");
    const uri = vscode.Uri.joinPath(graphBaseUri, `users/${userId}/memberOf`);
    const httpHelper = new VscodeHttpClient();

    const session = await vscode.authentication.getSession("microsoft", [], {
        createIfNone: true,
    });
    const token = session?.accessToken;
    if (!token) {
        throw new Error("No access token found");
    }

    const options = withBearerToken(token);
    let groups: UserGroup[] = [];
    let nextUrl: string | undefined = uri.toString();
    while (nextUrl) {
        try {
            const response = await httpHelper.get<{
                value: UserGroup[];
                "@odata.nextLink"?: string;
            }>(nextUrl, options);

            const result = response.data.value.map(
                (group) => ({ displayName: group.displayName, id: group.id }) as UserGroup,
            );

            groups = groups.concat(result);

            // Update nextUrl for the next iteration
            nextUrl = response.data["@odata.nextLink"];
        } catch (error) {
            logger.error(`Error fetching user groups: ${getErrorMessage(error)}`);
            break; // Exit the loop on error
        }
    }

    return groups;
}
