/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Loads a module that the extension bundle build emits as its own file (an extra entry point in
 * scripts/bundle-extension.js), so its code is read and run only when it is first needed instead
 * of at activation.
 *
 * Callers build the paths from their own `__dirname`. Using a variable rather than a string
 * literal keeps esbuild from inlining the module into dist/extension.js. Pass the bundled file
 * first (next to dist/extension.js) and then the tsc output file used by unit tests.
 *
 * A path is skipped only when that exact file is missing. Any other failure, such as an error
 * thrown while the module runs, is rethrown so the real cause is not hidden behind a
 * "cannot find module" error for the next path.
 */
export function requireSplitModule<T>(candidatePaths: readonly string[]): T {
    let lastError: unknown;
    for (const candidatePath of candidatePaths) {
        try {
            // eslint-disable-next-line @typescript-eslint/no-require-imports
            return require(candidatePath) as T;
        } catch (error) {
            if (!isMissingModule(error, candidatePath)) {
                throw error;
            }
            lastError = error;
        }
    }
    throw lastError;
}

function isMissingModule(error: unknown, modulePath: string): boolean {
    return (
        (error as NodeJS.ErrnoException | undefined)?.code === "MODULE_NOT_FOUND" &&
        error instanceof Error &&
        error.message.includes(modulePath)
    );
}
