/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { sendActionEvent } from "extension-toolkit/vscode";
import { TelemetryActions, TelemetryViews } from "../sharedInterfaces/telemetry";

/**
 * Build a SQL app events. Properties are catalog ids and enumerated values only: never prompt
 * text, folder paths, business names, ideas, or passwords.
 */
export function sendSqlAppEvent(
    action: TelemetryActions,
    props: Record<string, string> = {},
    measures: Record<string, number> = {},
): void {
    try {
        sendActionEvent(TelemetryViews.SqlApp, action, {
            additionalProps: props,
            additionalMeasurements: measures,
        });
    } catch {
        // Telemetry never breaks the feature.
    }
}
