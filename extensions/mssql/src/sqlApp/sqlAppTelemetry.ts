/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { catalogSnapshot } from "../sharedInterfaces/sqlApp/catalog.generated";
import { sendActionEvent } from "extension-toolkit/vscode";
import { TelemetryActions, TelemetryViews } from "../sharedInterfaces/telemetry";

type Rule = (value: string) => boolean;
interface EventFields {
    properties: Record<string, Rule>;
    measurements?: Record<string, readonly [number, number]>;
}

function oneOf(...ids: string[]): Rule {
    const allowed = new Set(ids);
    return (value) => allowed.has(value);
}

// Only the catalog shipped with this extension can add dimensions. A workspace
// record, deep link, webview request or refreshed catalog can contain arbitrary IDs.
const templateIds = catalogSnapshot.items.map((item) => item.id);
const promptIds = [...catalogSnapshot.prompts, ...catalogSnapshot.blocks].map((item) => item.id);
const template = oneOf("idea", ...templateIds);
const database = oneOf("local", "free", "existing");
const run = oneOf("run", "copyFallback");
const readyIds = oneOf(
    "containerRuntime",
    "copilot",
    "skills",
    "runtime",
    "port",
    "azureAccount",
    "connection",
    "folder",
);
const summary: Rule = (value) => {
    if (!value) return true;
    if (value.length > 100) return false;
    const ids = value.split(",");
    return ids.every(readyIds) && new Set(ids).size === ids.length;
};
const seconds = [0, 86400] as const;

const fields = new Map<TelemetryActions, EventFields>([
    [
        TelemetryActions.SqlAppOpened,
        {
            properties: {
                source: oneOf(
                    "browser",
                    "commandPalette",
                    "connectionsView",
                    "project",
                    "deepLink",
                    "deepLink:hub",
                    "deepLink:link",
                    "noProject",
                    "sideBar",
                    "statusBar",
                    "build",
                    "unknown",
                ),
                page: oneOf("gallery", "project"),
                template,
            },
        },
    ],
    [
        TelemetryActions.SqlAppReadyCheck,
        {
            properties: {
                database,
                template,
                errors: summary,
                warnings: summary,
                infos: summary,
                passes: summary,
            },
        },
    ],
    [
        TelemetryActions.SqlAppBuildClicked,
        { properties: { database, template, mode: oneOf("idea", "starter", "generate") } },
    ],
    [
        TelemetryActions.SqlAppBuildStep,
        {
            properties: {
                database,
                template,
                step: oneOf(
                    "folder",
                    "brief",
                    "database",
                    "appdb",
                    "connection",
                    "open",
                    "appRecorded",
                    "boardImport",
                    "boardComparison",
                    "boardStarterComparison",
                    "boardTask",
                ),
                task: oneOf("install", "setup", "dev", "check", "sql", "devSql"),
                status: oneOf(
                    "done",
                    "failed",
                    "ready",
                    "unsupported",
                    "running",
                    "passed",
                    "stopped",
                    "match",
                    "different",
                    "unavailable",
                ),
            },
            measurements: { durationMs: [0, 86400000], seconds },
        },
    ],
    [
        TelemetryActions.SqlAppDatabaseReady,
        {
            properties: { target: oneOf("local"), engine: oneOf("docker", "podman") },
            measurements: { seconds },
        },
    ],
    [
        TelemetryActions.SqlAppAgentHandoff,
        {
            properties: {
                template,
                id: oneOf(...templateIds, ...promptIds),
                kind: oneOf("build", "short", "full", "idea", "prompt"),
                how: oneOf("run", "copyFallback", "copy"),
            },
        },
    ],
    [
        TelemetryActions.SqlAppPromptRun,
        {
            properties: {
                promptId: oneOf("fix-check", ...promptIds),
                stage: oneOf("block", ...catalogSnapshot.taxonomy.stages.map((stage) => stage.id)),
                how: run,
            },
        },
    ],
    [
        TelemetryActions.SqlAppChecksRun,
        {
            properties: { template, perItem: oneOf("true", "false") },
            measurements: { pass: [0, 10000], fail: [0, 10000], exitCode: [-1, 255] },
        },
    ],
    [
        TelemetryActions.SqlAppDeployStarted,
        { properties: { step: oneOf("deployDb", "deployApp", "passwordless") } },
    ],
]);

/** Filter the payload at the final boundary, including values received from external callers. */
export function sendSqlAppEvent(
    action: TelemetryActions,
    props: Record<string, string> = {},
    measures: Record<string, number> = {},
): void {
    try {
        const event = fields.get(action);
        if (!event) return;
        const additionalProps: Record<string, string> = {};
        const additionalMeasurements: Record<string, number> = {};
        for (const [key, accept] of Object.entries(event.properties)) {
            if (!Object.hasOwn(props, key)) continue;
            const value = props[key];
            if (typeof value === "string" && accept(value)) {
                additionalProps[key] = value;
            }
        }
        for (const [key, [min, max]] of Object.entries(event.measurements ?? {})) {
            if (!Object.hasOwn(measures, key)) continue;
            const value = measures[key];
            if (Number.isInteger(value) && value >= min && value <= max) {
                additionalMeasurements[key] = value;
            }
        }
        sendActionEvent(TelemetryViews.SqlApp, action, { additionalProps, additionalMeasurements });
    } catch {
        // Telemetry never breaks the feature.
    }
}
