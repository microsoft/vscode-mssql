/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { sendActionEvent } from "extension-toolkit/vscode";
import { logger } from "../models/logger";
import { Perf } from "../perf/perfTelemetry";
import { TelemetryActions, TelemetryViews } from "../sharedInterfaces/telemetry";
import { getBundleLoadInfo } from "./bundleLoadInfo";

/**
 * Records how dist/main.js loaded this bundle as a perf marker and a debug log line. Does nothing
 * when the bundle was loaded directly (unit tests load the compiled sources, not the bundle).
 */
export function reportBundleLoad(): void {
    const info = getBundleLoadInfo();
    if (!info) {
        return;
    }
    const loadMs = Math.round(info.loadMs);
    Perf.marker("mssql.bundle.loaded", "instant", {
        codeCache: info.codeCache,
        loadMs,
        reason: info.reason ?? null,
    });
    logger.debug(
        `Extension bundle loaded in ${loadMs} ms (code cache: ${info.codeCache}${info.reason ? `, ${info.reason}` : ""})`,
    );
}

/**
 * Sends how dist/main.js loaded this bundle as a telemetry event. Call once per activation,
 * after the telemetry reporter has been initialized.
 *
 * - `codeCache`: `used`, `created`, `disabled` or `failed` (see BundleLoadInfo).
 * - `reason`: only when the cache was disabled or failed: a fixed code such as `notProduction`,
 *   `optOut`, `unsupportedRuntime`, or a Node error code such as `EACCES`. Never a message or path.
 * - `loadMs`: time to read, compile and run the bundle's top-level code, before activate() ran.
 */
export function sendBundleLoadTelemetry(): void {
    const info = getBundleLoadInfo();
    if (!info) {
        return;
    }
    sendActionEvent(TelemetryViews.General, TelemetryActions.BundleLoaded, {
        additionalProps: {
            codeCache: info.codeCache,
            ...(info.reason !== undefined && { reason: info.reason }),
        },
        additionalMeasurements: {
            loadMs: Math.round(info.loadMs),
        },
    });
}
