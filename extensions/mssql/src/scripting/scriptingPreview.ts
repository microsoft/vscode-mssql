/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as vscode from "vscode";
import { PrivatePreviewFeature, previewService } from "../previews/previewService";

/** On when both Object Explorers use the new scripting engine. The menus in package.json need it. */
export const scriptingV2ContextKey = "mssql.scriptingV2Active";

const requirements = [PrivatePreviewFeature.SqlDataPlane, PrivatePreviewFeature.ScriptingV2];

export const isScriptingV2Enabled = (): boolean =>
    previewService.isPrivatePreviewEnabled(...requirements);

/**
 * Sets the context key now and after each change of the settings. The data plane starts only when the
 * extension does, so without it the menus change after a reload.
 */
export function trackScriptingV2(): vscode.Disposable {
    const isDataPlaneRunning = previewService.isPrivatePreviewEnabled(
        PrivatePreviewFeature.SqlDataPlane,
    );
    const update = () =>
        void vscode.commands.executeCommand(
            "setContext",
            scriptingV2ContextKey,
            isDataPlaneRunning && isScriptingV2Enabled(),
        );
    update();
    return vscode.workspace.onDidChangeConfiguration((change) => {
        if (
            ["mssql.enableExperimentalFeatures", ...requirements].some((setting) =>
                change.affectsConfiguration(setting),
            )
        ) {
            update();
        }
    });
}
