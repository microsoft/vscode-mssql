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

/**
 * The app's layout (sql-apps' layout kit). "auto" lets the agent pick one from the description.
 */
export type SqlAppLayoutId = "auto" | "workspace" | "dashboard" | "board" | "calendar" | "grid";

export interface SqlAppsCreateAppParams {
    prompt: string;
    stack: SqlAppStackId;
    agent: SqlAppAgentId;
    deployTarget: SqlAppDeployTarget;
    layout: SqlAppLayoutId;
    /** A hex color, e.g. "#2563eb". */
    accent: string;
    /** The folder the app's folder goes in; the apps folder when not set. */
    parentFolder?: string;
}

export interface SqlAppsSuggestFolderParams {
    prompt: string;
    parentFolder?: string;
}

export interface SqlAppsSuggestFolderResult {
    /** The app's folder: a new folder named from the description. */
    folder: string;
    /** Shortened for the page, e.g. "SqlApps\stock-tracking". */
    label: string;
}

/** Where the app will go, as the user types the description. */
export namespace SqlAppsSuggestFolderRequest {
    export const type = new RequestType<
        SqlAppsSuggestFolderParams,
        SqlAppsSuggestFolderResult,
        void
    >("sqlAppsNewApp/suggestFolder");
}

/** Change on the folder row: picks the folder the app's folder goes in. */
export namespace SqlAppsPickFolderRequest {
    export const type = new RequestType<void, { parentFolder: string } | undefined, void>(
        "sqlAppsNewApp/pickFolder",
    );
}

export interface SqlAppsCreateAppResult {
    /** Localized; set when the app could not be created. */
    error?: string;
}

/** Creates the app in the apps folder and opens its build page, where the agent's build shows. */
export namespace SqlAppsCreateAppRequest {
    export const type = new RequestType<SqlAppsCreateAppParams, SqlAppsCreateAppResult, void>(
        "sqlAppsHome/createApp",
    );
}
