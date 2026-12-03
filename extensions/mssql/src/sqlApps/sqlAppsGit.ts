/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { execFile } from "child_process";

/**
 * A new app starts as a Git repository with the template committed, so what the agent changes
 * can be reviewed (and sql-apps can tell which commits are not online yet). Git is optional:
 * every helper here fails quietly when Git is missing.
 */

function git(appDir: string, args: string[]): Promise<string> {
    return new Promise((resolve, reject) => {
        execFile("git", args, { cwd: appDir, timeout: 30_000 }, (err, stdout) =>
            err ? reject(err) : resolve(stdout),
        );
    });
}

/** Creates the repository and commits the template. Returns false when Git is not available. */
export async function initAppRepository(appDir: string, message: string): Promise<boolean> {
    try {
        await git(appDir, ["init"]);
    } catch {
        return false;
    }
    try {
        await git(appDir, ["add", "-A"]);
        await git(appDir, ["commit", "-m", message]);
    } catch {
        // No Git identity set up: the repository stays, and the template shows as changes.
    }
    return true;
}

export async function isAppRepository(appDir: string): Promise<boolean> {
    try {
        return (await git(appDir, ["rev-parse", "--is-inside-work-tree"])).trim() === "true";
    } catch {
        return false;
    }
}

/** Files added, changed, or deleted since the last commit (ignored files excluded). */
export async function countChangedFiles(appDir: string): Promise<number | undefined> {
    try {
        const out = await git(appDir, ["status", "--porcelain", "--untracked-files=all"]);
        return out.split(/\r?\n/).filter((line) => line.trim().length > 0).length;
    } catch {
        return undefined;
    }
}
