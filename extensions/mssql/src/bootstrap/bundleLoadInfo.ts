/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * How dist/main.js loaded dist/extension.js. The loader runs before the bundle, so it cannot
 * use the bundle's logger or perf markers; it leaves this record on a well-known global for
 * the bundle to report once it is running.
 */
export interface BundleLoadInfo {
    /**
     * - `used`: compiled from the private code cache.
     * - `created`: no cache yet (or V8 rejected it); one is written after activation.
     * - `disabled`: loaded with a plain require (development, tests, or the opt-out variable).
     * - `failed`: the cached path failed before running the bundle; loaded with a plain require.
     */
    codeCache: "used" | "created" | "disabled" | "failed";
    /** Time to read, compile and run the bundle's top-level code. */
    loadMs: number;
    /** Why the cache was disabled or failed, when it was: a short code, never a message. */
    reason?: string;
}

const bundleLoadInfoKey = Symbol.for("mssql.bundleLoadInfo");

export function setBundleLoadInfo(info: BundleLoadInfo): void {
    (globalThis as Record<symbol, unknown>)[bundleLoadInfoKey] = info;
}

export function getBundleLoadInfo(): BundleLoadInfo | undefined {
    return (globalThis as Record<symbol, unknown>)[bundleLoadInfoKey] as BundleLoadInfo | undefined;
}
