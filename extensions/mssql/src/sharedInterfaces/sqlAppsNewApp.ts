/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { RequestType } from "vscode-jsonrpc";

/** Stack ids match sql-apps; the database is set by the stack. */
export type SqlAppStackId = "react-vite" | "fabric-rayfin";

export type SqlAppAgentId = "copilot" | "copilotCli" | "claudeCode" | "codex";

export interface SqlAppAgentOption {
    id: SqlAppAgentId;
    /** False when neither the agent's extension nor its CLI is installed. */
    available: boolean;
}

/**
 * Where the app will be deployed. Host ids match sql-apps; "local" means not deployed. React apps
 * pick one of the Azure hosts or local; Rayfin apps always deploy to Fabric.
 */
export type SqlAppDeployTarget =
    | "app-service-builder"
    | "container-apps"
    | "local"
    | "fabric-rayfin";

export interface SqlAppsCreateAppParams {
    prompt: string;
    stack: SqlAppStackId;
    agent: SqlAppAgentId;
    deployTarget: SqlAppDeployTarget;
}

export namespace SqlAppsCreateAppRequest {
    export const type = new RequestType<SqlAppsCreateAppParams, void, void>(
        "sqlAppsHome/createApp",
    );
}
