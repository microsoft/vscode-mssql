/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { RequestType } from "vscode-jsonrpc";

import { SqlAppAgentOption } from "./sqlAppsNewApp";

/** online: deployed; running: running locally now; local: on this machine only. */
export type SqlAppStatusKind = "online" | "running" | "local" | "error";

export interface SqlAppCard {
    /** The app folder, which is also the app's identity. */
    dir: string;
    name: string;
    /** Localized stack name, e.g. "React + Rayfin". */
    stackLabel: string;
    statusKind: SqlAppStatusKind;
    /** Localized status, e.g. "Fabric", "Running", "Local". */
    statusLabel: string;
}

/** The page shown in the Apps webview: the home page or the New app page. */
export type SqlAppsView = "home" | "newApp";

export interface SqlAppsHomeWebviewState {
    view: SqlAppsView;
    /** The folder new apps go to. */
    appsFolder: string;
    apps: SqlAppCard[];
    /** In display order: Copilot first, as the default. */
    agents: SqlAppAgentOption[];
    /** True until agent detection finishes; the agent picker shows the default meanwhile. */
    detectingAgents: boolean;
}

export interface SqlAppsHomeReducers {}

export interface SqlAppsShowViewParams {
    view: SqlAppsView;
}

export namespace SqlAppsShowViewRequest {
    export const type = new RequestType<SqlAppsShowViewParams, void, void>("sqlAppsHome/showView");
}

export namespace SqlAppsAddExistingAppRequest {
    export const type = new RequestType<void, void, void>("sqlAppsHome/addExistingApp");
}

export interface SqlAppsOpenAppParams {
    dir: string;
}

export namespace SqlAppsOpenAppRequest {
    export const type = new RequestType<SqlAppsOpenAppParams, void, void>("sqlAppsHome/openApp");
}
