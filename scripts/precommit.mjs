/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Lints and formats the staged files. The pre-commit hook runs this file.
 *
 * Fully staged files are fixed, formatted, and staged again. A file that also has unstaged changes
 * is only checked: fixing it and staging it again would add the unstaged changes to the commit.
 *
 * This replaces lint-staged, which backs up the working tree before it runs and restores it after.
 * That takes about 10 git commands, and each one is slow in a large Windows checkout.
 */

import { spawn, spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const lintable = /\.(ts|tsx)$/;
const formattable = /\.(ts|tsx|js|mjs|json|yml|yaml|md|html|svg|css)$/;

// Windows limits a command line to 32767 characters.
const maxArgumentLength = 30000;

/** Sorts the staged files into the files to fix and the files to check only. */
export function planChecks(staged, unstaged) {
    const partial = new Set(unstaged);
    const full = staged.filter((file) => !partial.has(file));
    const checkOnly = staged.filter((file) => partial.has(file));
    return {
        fixLint: full.filter((file) => lintable.test(file)),
        fixFormat: full.filter((file) => formattable.test(file)),
        checkLint: checkOnly.filter((file) => lintable.test(file)),
        checkFormat: checkOnly.filter((file) => formattable.test(file)),
    };
}

/** Splits files into groups whose total length fits on one command line. */
export function chunkFiles(files, maxLength = maxArgumentLength) {
    const chunks = [];
    let current = [];
    let length = 0;
    for (const file of files) {
        if (current.length > 0 && length + file.length + 1 > maxLength) {
            chunks.push(current);
            current = [];
            length = 0;
        }
        current.push(file);
        length += file.length + 1;
    }
    if (current.length > 0) {
        chunks.push(current);
    }
    return chunks;
}

function gitFiles(args) {
    const result = spawnSync("git", [...args, "-z"], { cwd: rootDirectory, encoding: "utf8" });
    if (result.status !== 0) {
        throw new Error(`git ${args.join(" ")} failed: ${result.stderr}`);
    }
    return result.stdout.split("\0").filter(Boolean);
}

function runTool(packageName, args) {
    const cli = path.join(rootDirectory, "node_modules", packageName, "bin", packageName);
    return new Promise((resolve) => {
        const child = spawn(process.execPath, [cli, ...args], {
            cwd: rootDirectory,
            stdio: "inherit",
        });
        child.on("error", (error) => {
            console.error(error.message);
            resolve(false);
        });
        child.on("close", (code) => resolve(code === 0));
    });
}

async function runOnFiles(packageName, args, files) {
    let ok = true;
    for (const chunk of chunkFiles(files)) {
        ok =
            (await runTool(packageName, [...args, "--no-error-on-unmatched-pattern", ...chunk])) &&
            ok;
    }
    return ok;
}

async function main() {
    const staged = gitFiles(["diff", "--cached", "--name-only", "--diff-filter=ACMR"]);
    if (staged.length === 0) {
        return true;
    }
    const plan = planChecks(staged, gitFiles(["diff", "--name-only"]));
    const fixedFormat = new Set(plan.fixFormat);
    const formatOnly = plan.fixFormat.filter((file) => !lintable.test(file));
    const lintedThenFormatted = plan.fixFormat.filter((file) => lintable.test(file));

    const results = await Promise.all([
        // A lint fix can change formatting, so lintable files are formatted after the fixes.
        runOnFiles("oxlint", ["--quiet", "--fix"], plan.fixLint).then(async (lintOk) => {
            const formatOk = await runOnFiles("oxfmt", [], lintedThenFormatted);
            return lintOk && formatOk;
        }),
        runOnFiles("oxfmt", [], formatOnly),
        runOnFiles("oxlint", ["--quiet"], plan.checkLint),
        runOnFiles("oxfmt", ["--check"], plan.checkFormat),
    ]);

    for (const chunk of chunkFiles([...fixedFormat])) {
        const add = spawnSync("git", ["add", "--", ...chunk], { cwd: rootDirectory });
        if (add.status !== 0) {
            console.error(`git add failed: ${add.stderr}`);
            return false;
        }
    }

    const [, , checkLintOk, checkFormatOk] = results;
    if (!checkLintOk || !checkFormatOk) {
        console.error(
            "\nThese files have staged and unstaged changes, so they were checked but not fixed:\n" +
                [...plan.checkLint, ...plan.checkFormat]
                    .filter((file, index, all) => all.indexOf(file) === index)
                    .map((file) => `  ${file}`)
                    .join("\n") +
                "\nFix them, or stage all of their changes, and commit again.",
        );
    }
    return results.every(Boolean);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    main().then(
        (ok) => process.exit(ok ? 0 : 1),
        (error) => {
            console.error(error instanceof Error ? error.message : String(error));
            process.exit(1);
        },
    );
}
