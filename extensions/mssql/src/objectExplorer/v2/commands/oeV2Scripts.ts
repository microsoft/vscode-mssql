/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as vscode from "vscode";
import { configPreventAutoExecuteScript } from "../../../constants/constants";
import { ObjectExplorerV2 } from "../../../constants/locConstants";
import { serverDatabase } from "../../../scripting/scriptMenu";
import type { EngineOperation } from "../../../scripting/scriptWriter";
import type { OeV2Node } from "../tree/oeV2Node";
import type { OeV2TreeController } from "../tree/oeV2TreeController";
import { openQueryStudioFromContext } from "./oeV2NativeCommands";

/** What the script commands, which both Object Explorers share, need from Object Explorer v2. */
export interface OeV2Scripts {
    script(node: OeV2Node, operation: EngineOperation, signal: AbortSignal): Promise<string>;
    /** Opens a query with the connection of the node. `run` also runs it, if the user allows that. */
    open(node: OeV2Node, script: string, run: boolean): Promise<void>;
}

export const createOeV2Scripts = (
    getController: () => OeV2TreeController | undefined,
): OeV2Scripts => ({
    async script(node, operation, signal) {
        const controller = getController();
        if (!controller) {
            throw new Error(ObjectExplorerV2.connectBeforeScripting);
        }
        const offlineMode = vscode.workspace
            .getConfiguration()
            .get<boolean>("mssql.metadataCache.offlineMode", false);
        return controller.writeScript(node, operation, offlineMode, signal);
    },
    async open(node, script, run) {
        await openQueryStudioFromContext({
            profileId: node.connectionId!,
            database: node.path.kind === "serverObjectItem" ? serverDatabase : node.database,
            initialSql: script,
            autoRun:
                run &&
                !vscode.workspace
                    .getConfiguration()
                    .get<boolean>(configPreventAutoExecuteScript, false),
        });
    },
});
