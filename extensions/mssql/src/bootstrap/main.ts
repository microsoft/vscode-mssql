/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The extension's entry point (dist/main.js). It loads dist/extension.js and hands activation to it.
 *
 * Compiling the 5 MB bundle is the largest part of loading it. In production this loader compiles
 * the bundle with a V8 code cache that belongs to this extension alone: a file in the extension's
 * global storage, used only for this bundle. Nothing here changes how other extensions load.
 *
 * - The first activation compiles normally. A few seconds after activation finishes, the compiled
 *   code is saved, including every function that activation ran, so later loads skip most compiling.
 * - V8 checks a cache against its own version and flags and rejects one that does not match. It
 *   identifies the source only by its length, so the file name also carries the extension version
 *   and the bundle's size and modified time. A cache from another build is never used.
 * - Development and test runs, and runs with MSSQL_DISABLE_CODE_CACHE set, use a plain require.
 *
 * Keep this file small and free of imports from the rest of the extension: it is bundled on its own.
 */

import * as fs from "fs";
import Module = require("module");
import * as path from "path";
import * as vm from "vm";
import * as vscode from "vscode";
import type * as ExtensionEntry from "../extension";
import { BundleLoadInfo, setBundleLoadInfo } from "./bundleLoadInfo";

type ExtensionExports = typeof ExtensionEntry;

const bundleFileName = "extension.js";
const cacheFolderName = "codeCache";
const cacheFileExtension = ".v8cache";
/** Saving the cache waits until activation's follow-up work has settled. */
const cacheWriteDelayMs = 5_000;
const disableCacheEnvVar = "MSSQL_DISABLE_CODE_CACHE";

let extensionExports: ExtensionExports | undefined;

export function activate(
    context: vscode.ExtensionContext,
): ReturnType<ExtensionExports["activate"]> {
    const loaded = loadBundle<ExtensionExports>(context, path.join(__dirname, bundleFileName));
    extensionExports = loaded.exports;
    const activation = extensionExports.activate(context);
    const saveCache = loaded.saveCache;
    if (saveCache) {
        void activation.then(
            () => setTimeout(() => void saveCache(), cacheWriteDelayMs),
            () => {
                // Activation failures are reported by the bundle; there is nothing to save.
            },
        );
    }
    return activation;
}

export function deactivate(): ReturnType<ExtensionExports["deactivate"]> | undefined {
    return extensionExports?.deactivate();
}

export interface LoadedBundle<T> {
    exports: T;
    /** Set when there was no usable cache, to write one once activation has finished. */
    saveCache?: () => Promise<void>;
}

/**
 * Loads a CommonJS bundle, through the private code cache when it is enabled. Exported for tests.
 */
export function loadBundle<T>(
    context: vscode.ExtensionContext,
    bundlePath: string,
): LoadedBundle<T> {
    const start = performance.now();
    const report = (info: Omit<BundleLoadInfo, "loadMs">) =>
        setBundleLoadInfo({ ...info, loadMs: performance.now() - start });

    const disabledReason = getCacheDisabledReason(context);
    if (disabledReason) {
        const exports = requireBundle<T>(bundlePath);
        report({ codeCache: "disabled", reason: disabledReason });
        return { exports };
    }

    let prepared: PreparedScript;
    try {
        prepared = compileWithCache(context, bundlePath);
    } catch (error) {
        // Nothing from the bundle has run yet, so a plain require is still safe.
        const exports = requireBundle<T>(bundlePath);
        report({ codeCache: "failed", reason: errorCode(error) });
        return { exports };
    }

    // Errors from here on come from the bundle's own top-level code, so they are not retried with
    // a plain require: that would run the bundle's top-level code a second time.
    const exports = runBundle<T>(prepared.script, bundlePath);
    // V8 also leaves cachedDataRejected unset when it reuses an in-memory compilation of the same
    // source from earlier in this process. The bundle is compiled once per process, so that does
    // not happen here; it does in tests that load one fixture repeatedly.
    const cacheUsed = prepared.cachedData !== undefined && !prepared.script.cachedDataRejected;
    report({ codeCache: cacheUsed ? "used" : "created" });
    return {
        exports,
        saveCache: cacheUsed ? undefined : () => saveCodeCache(prepared),
    };
}

function getCacheDisabledReason(context: vscode.ExtensionContext): string | undefined {
    if (context.extensionMode !== vscode.ExtensionMode.Production) {
        return "notProduction";
    }
    if (process.env[disableCacheEnvVar]) {
        return "optOut";
    }
    if (vm.constants?.USE_MAIN_CONTEXT_DEFAULT_LOADER === undefined) {
        return "unsupportedRuntime";
    }
    return undefined;
}

function requireBundle<T>(bundlePath: string): T {
    // A variable path, so the bundler leaves this require alone.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require(bundlePath) as T;
}

interface PreparedScript {
    script: vm.Script;
    cachedData: Buffer | undefined;
    cacheFolder: string;
    cachePath: string;
}

function compileWithCache(context: vscode.ExtensionContext, bundlePath: string): PreparedScript {
    const stat = fs.statSync(bundlePath);
    const version = String(context.extension.packageJSON.version);
    const cacheName = `extension-${version}-${stat.size}-${Math.trunc(stat.mtimeMs)}`.replace(
        /[^\w.-]/g,
        "_",
    );
    const cacheFolder = path.join(context.globalStorageUri.fsPath, cacheFolderName);
    const cachePath = path.join(cacheFolder, cacheName + cacheFileExtension);

    let cachedData: Buffer | undefined;
    try {
        cachedData = fs.readFileSync(cachePath);
    } catch {
        // No cache yet.
    }

    const script = new vm.Script(Module.wrap(fs.readFileSync(bundlePath, "utf8")), {
        filename: bundlePath,
        cachedData,
        // The bundle is built without dynamic import() calls. If one is added, this keeps it
        // working the way it does under a plain require.
        importModuleDynamically: vm.constants.USE_MAIN_CONTEXT_DEFAULT_LOADER,
    });
    return { script, cachedData, cacheFolder, cachePath };
}

type ModuleWrapper = (
    exports: unknown,
    require: NodeJS.Require,
    module: Module,
    filename: string,
    dirname: string,
) => void;

/** Runs the compiled bundle the way Node runs a CommonJS module. */
function runBundle<T>(script: vm.Script, bundlePath: string): T {
    const bundleModule = new Module(bundlePath, module);
    bundleModule.filename = bundlePath;
    // VS Code finds the extension that is requiring "vscode" from the requiring file's path, so
    // the bundle's require must belong to a module at the bundle's own path.
    const bundleRequire = Module.createRequire(bundlePath);
    const wrapper = script.runInThisContext() as ModuleWrapper;
    wrapper.call(
        bundleModule.exports,
        bundleModule.exports,
        bundleRequire,
        bundleModule,
        bundlePath,
        path.dirname(bundlePath),
    );
    bundleModule.loaded = true;
    return bundleModule.exports as T;
}

/**
 * Saves the compiled code, then removes caches left by other builds. Best effort: on any failure
 * the next activation compiles normally.
 */
async function saveCodeCache({ script, cacheFolder, cachePath }: PreparedScript): Promise<void> {
    try {
        const data = script.createCachedData();
        await fs.promises.mkdir(cacheFolder, { recursive: true });
        // Write then rename, so another window never reads a partly written file.
        const tempPath = `${cachePath}.${process.pid}.tmp`;
        await fs.promises.writeFile(tempPath, data);
        await fs.promises.rename(tempPath, cachePath);

        for (const name of await fs.promises.readdir(cacheFolder)) {
            const filePath = path.join(cacheFolder, name);
            if (filePath !== cachePath && name.endsWith(cacheFileExtension)) {
                await fs.promises.rm(filePath, { force: true });
            }
        }
    } catch {
        // Best effort.
    }
}

function errorCode(error: unknown): string {
    return (error as NodeJS.ErrnoException | undefined)?.code ?? "error";
}
