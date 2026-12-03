/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { SqlAppAgentOption } from "./sqlAppsNewApp";

/** online: deployed; running: running locally now; local: on this machine only. */
export type SqlAppStatusKind = "online" | "running" | "local" | "error";

/**
 * The New app page. When the user builds the app, the same editor tab becomes the app's page.
 */
export interface SqlAppsNewAppWebviewState {
    /** The folder new apps go to. */
    appsFolder: string;
    /** In display order: Copilot first, as the default. */
    agents: SqlAppAgentOption[];
    /** True until agent detection finishes; the agent picker shows the default meanwhile. */
    detectingAgents: boolean;
}

export interface SqlAppsNewAppReducers {}
