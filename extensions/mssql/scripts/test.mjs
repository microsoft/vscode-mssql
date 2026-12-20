/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// MSSQL unit test runner. `npm test` runs this file.
//
//   npm test                                  every unit test
//   npm test -- test/unit/foo.test.ts         one file (or several, or a folder)
//   npm test -- --grep "Connection dialog"    tests whose title matches
//   npm test -- --coverage                    with coverage (CI uses this)
//
// Options:
//   --coverage      collect coverage. Runs the test labels one after another in one vscode-test
//                   process, which merges their coverage into one report.
//   --shards <n>    split a full run across n parallel VS Code windows. Default: 1 on CI,
//                   otherwise up to 4 depending on the CPU count. Not used with --coverage.
//   --no-narrow     with --grep, still load every test file.
//   --verbose       also print VS Code's own output. It is always saved to out/test-logs/.
//   --reporter <r>  use another mocha reporter. Implies --verbose.
// Other arguments go to mocha, for example --bail or --fgrep.
//
// What makes this faster than emitting and loading everything:
//   - Incremental emit. Unchanged outputs are not rewritten. A newly written .js file is slow to
//     load the first time (antivirus scans it), so a full re-emit made every run cold.
//   - Mocha loads every test file before --grep filters anything. With a file path or a --grep
//     text, only the matching test files are loaded.
//   - The extension bundle is rebuilt only when one of its inputs changed.
//   - A VS Code window starts only for the labels that have files to run.

import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ext = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const node = process.execPath;
const testSrc = path.join(ext, "test", "unit");
const testOut = path.join(ext, "out", "test", "unit");
const logDir = path.join(ext, "out", "test-logs");
const timesFile = path.join(ext, "out", ".test-times.json");
const posix = (p) => p.split(path.sep).join("/");

const UNIT = "Unit Tests";
const PROJECTS = "SQL Database Projects Unit Tests";
const labelOf = (rel) => (rel.startsWith("out/test/unit/databaseProjects/") ? PROJECTS : UNIT);

// The reporter prints one line per test file and a summary line. VS Code's own log lines are
// kept in the log file only, unless --verbose is set.
const reporterLine = /^(✓|✗) |^\d+ passed, \d+ failed, \d+ skipped/;

function run(name, args, { env, capture, verbose, stream } = {}) {
    const started = performance.now();
    return new Promise((resolve) => {
        const child = spawn(node, args, {
            cwd: ext,
            env: { ...process.env, ...env },
            stdio: capture ? ["ignore", "pipe", "pipe"] : "inherit",
            windowsHide: true,
        });
        let out = "";
        let pending = "";
        const onData = (data) => {
            out += data;
            if (!stream) {
                return;
            }
            const lines = (pending + data).split(/\r?\n/);
            pending = lines.pop();
            for (const line of lines) {
                if (verbose || reporterLine.test(line)) {
                    console.log(line);
                }
            }
        };
        child.stdout?.on("data", onData);
        child.stderr?.on("data", onData);
        child.on("close", (code) => {
            const seconds = ((performance.now() - started) / 1000).toFixed(1);
            console.log(`${code === 0 ? "done" : "FAILED"}: ${name} (${seconds}s)`);
            resolve({ name, code: code ?? 1, out });
        });
    });
}

function walk(dir, visit) {
    if (!fs.existsSync(dir)) {
        return;
    }
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            walk(p, visit);
        } else {
            visit(p);
        }
    }
}

function parseArgs(args) {
    const opts = { coverage: false, narrow: true, verbose: false, files: [], mocha: [] };
    for (let i = 0; i < args.length; i++) {
        const arg = args[i];
        if (arg === "--coverage") {
            opts.coverage = true;
        } else if (arg === "--no-narrow") {
            opts.narrow = false;
        } else if (arg === "--verbose") {
            opts.verbose = true;
        } else if (arg === "--shards") {
            opts.shards = Number(args[++i]);
        } else if (arg === "--reporter" || arg === "-R" || arg.startsWith("--reporter=")) {
            // Another reporter's output does not match the default reporter's lines, so print it all.
            opts.verbose = true;
            opts.mocha.push(arg);
            if (!arg.includes("=")) {
                opts.mocha.push(args[++i]);
            }
        } else if (["--grep", "-g", "--fgrep", "-f"].includes(arg)) {
            opts.grep = args[i + 1];
            opts.mocha.push(arg, args[++i]);
        } else if (!arg.startsWith("-") && findPath(arg)) {
            opts.files.push(arg);
        } else if (!arg.startsWith("-") && /\.tsx?$/.test(arg)) {
            throw new Error(`Test file not found: ${arg}`);
        } else {
            opts.mocha.push(arg);
        }
    }
    return opts;
}

// Accepts test/unit/foo.test.ts, extensions/mssql/test/unit/foo.test.ts, out/test/unit/foo.test.js,
// or a folder, relative to this extension, the repository root, or the current directory.
function findPath(arg) {
    return [path.resolve(arg), path.resolve(ext, arg), path.resolve(ext, "..", "..", arg)].find(
        (p) => fs.existsSync(p),
    );
}

function toCompiledTests(arg) {
    const abs = findPath(arg);
    let rel = posix(path.relative(ext, abs));
    if (!rel.startsWith("out/")) {
        rel = `out/${rel}`;
    }
    const compiled = path.join(ext, rel.replace(/\.tsx?$/, ".js"));
    if (fs.statSync(abs).isDirectory()) {
        const files = [];
        walk(compiled, (f) => f.endsWith(".test.js") && files.push(f));
        return files;
    }
    return [compiled];
}

// Mocha matches --grep against "<suite title> <test title>". A plain-text pattern nearly always
// appears literally in the files that define those suites, so load only those files. A pattern
// that looks like a regular expression loads everything.
function filesForGrep(text) {
    if (!/^[\w\s.,:'"/@#-]+$/.test(text)) {
        return undefined;
    }
    const hits = [];
    walk(testSrc, (f) => {
        if (/\.test\.tsx?$/.test(f) && fs.readFileSync(f, "utf8").includes(text)) {
            hits.push(f);
        }
    });
    return hits.length > 0 ? hits.flatMap(toCompiledTests) : undefined;
}

// Without a clean output folder, a deleted or renamed test would keep running from old output.
function removeStaleTests() {
    walk(testOut, (f) => {
        if (!f.endsWith(".test.js")) {
            return;
        }
        const src = path.join(testSrc, path.relative(testOut, f)).replace(/\.js$/, "");
        if (!fs.existsSync(`${src}.ts`) && !fs.existsSync(`${src}.tsx`)) {
            fs.rmSync(f, { force: true });
            fs.rmSync(`${f}.map`, { force: true });
        }
    });
}

// esbuild has no cache between processes and always rewrites its output. Skip the bundle when
// no input recorded in the last metafile is newer than the bundle.
function bundleIsCurrent() {
    const metafile = path.join(ext, "extension-metafile.json");
    const bundle = path.join(ext, "dist", "extension.js");
    const sourceMap = path.join(ext, "dist", "extension.js.map");
    const channelRecord = path.join(ext, "dist", "build-channel.json");
    if (![metafile, bundle, sourceMap, channelRecord].every((f) => fs.existsSync(f))) {
        return false;
    }
    // Tests need the development bundle. A production bundle (npm run package) is minified, has
    // no source map, and leaves out non-production code.
    const channel = JSON.parse(fs.readFileSync(channelRecord, "utf8")).channel;
    if (
        channel !== "development" ||
        fs.statSync(sourceMap).mtimeMs < fs.statSync(bundle).mtimeMs - 5000
    ) {
        return false;
    }
    const builtAt = Math.min(fs.statSync(bundle).mtimeMs, fs.statSync(metafile).mtimeMs);
    const inputs = Object.keys(JSON.parse(fs.readFileSync(metafile, "utf8")).inputs);
    const extra = ["scripts/bundle-extension.js", "package.json", "tsconfig.extension.json"];
    return [...inputs, ...extra].every((rel) => {
        try {
            return fs.statSync(path.resolve(ext, rel.replace(/^[a-z-]+:/i, ""))).mtimeMs <= builtAt;
        } catch {
            return false;
        }
    });
}

function allTestFiles(label) {
    const files = [];
    walk(testOut, (f) => {
        const rel = posix(path.relative(ext, f));
        if (rel.endsWith(".test.js") && labelOf(rel) === label) {
            files.push(rel);
        }
    });
    return files;
}

// A test file that imports another test file also registers that file's tests. Keep such files
// in one window, or those tests run twice.
function fileGroups(files) {
    const parent = new Map(files.map((f) => [f, f]));
    const find = (f) => (parent.get(f) === f ? f : find(parent.get(f)));
    for (const f of files) {
        const src = path.join(ext, f.replace(/^out\//, "").replace(/\.js$/, ".ts"));
        if (!fs.existsSync(src)) {
            continue;
        }
        for (const [, spec] of fs
            .readFileSync(src, "utf8")
            .matchAll(/from "(\.{1,2}\/[^"]+\.test)"/g)) {
            const dep = posix(path.join(path.dirname(f), `${spec}.js`));
            if (parent.has(dep)) {
                parent.set(find(dep), find(f));
            }
        }
    }
    const groups = new Map();
    for (const f of files) {
        groups.set(find(f), [...(groups.get(find(f)) ?? []), f]);
    }
    return [...groups.values()];
}

// Longest group first, each to the least-loaded shard. Weights are the per-file times that the
// last sharded run recorded, or the file size before any run has.
function splitIntoShards(files, count) {
    const times = fs.existsSync(timesFile) ? JSON.parse(fs.readFileSync(timesFile, "utf8")) : {};
    const weight = (f) => times[f] ?? fs.statSync(path.join(ext, f)).size / 50;
    const groups = fileGroups(files).map((g) => ({
        files: g,
        ms: g.reduce((t, f) => t + weight(f), 0),
    }));
    const shards = Array.from({ length: count }, () => ({ files: [], ms: 0 }));
    for (const group of groups.sort((a, b) => b.ms - a.ms)) {
        const shard = shards.reduce((min, s) => (s.ms < min.ms ? s : min));
        shard.files.push(...group.files);
        shard.ms += group.ms;
    }
    return shards.filter((s) => s.files.length > 0).map((s) => s.files);
}

function defaultShards() {
    if (process.env.CI) {
        return 1;
    }
    return Math.max(1, Math.min(4, Math.floor(os.availableParallelism() / 4)));
}

async function main() {
    const opts = parseArgs(process.argv.slice(2));

    const tsc = path.join(ext, "node_modules", "typescript", "bin", "tsc");
    const [emit, bundle] = await Promise.all([
        // Type errors do not block a test run; the build and lint report them.
        run("emit", [tsc, "-p", "tsconfig.extension.json", "--noCheck"]),
        bundleIsCurrent()
            ? (console.log("skipped: extension bundle (no input changed)"), { code: 0 })
            : run("extension bundle", ["scripts/bundle-extension.js"], { capture: true }),
    ]);
    if (bundle.code !== 0) {
        console.log(bundle.out);
    }
    if (emit.code !== 0 || bundle.code !== 0) {
        process.exit(1);
    }
    removeStaleTests();

    let files = opts.files.flatMap(toCompiledTests).map((f) => posix(path.relative(ext, f)));
    if (files.length === 0 && opts.grep !== undefined && opts.narrow) {
        files = (filesForGrep(opts.grep) ?? []).map((f) => posix(path.relative(ext, f)));
        console.log(
            files.length > 0
                ? `--grep: loading the ${files.length} test file(s) that contain "${opts.grep}" (--no-narrow loads all)`
                : `--grep: no test file contains "${opts.grep}" literally, loading all test files`,
        );
    }

    // One job per VS Code window. Windows run in parallel, each with its own user data folder.
    const jobs = [];
    if (opts.coverage) {
        // One vscode-test process for every label, so that it merges their coverage into one
        // report. Separate processes would overwrite each other's report.
        jobs.push(files.length > 0 ? { files } : {});
    } else if (files.length > 0) {
        for (const label of [UNIT, PROJECTS]) {
            const mine = files.filter((f) => labelOf(f) === label);
            if (mine.length > 0) {
                jobs.push({ label, files: mine });
            }
        }
    } else {
        const shards = opts.shards ?? defaultShards();
        if (shards > 1) {
            splitIntoShards(allTestFiles(UNIT), shards).forEach((shardFiles, i) =>
                jobs.push({ label: UNIT, files: shardFiles, shard: i + 1 }),
            );
        } else {
            jobs.push({ label: UNIT });
        }
        jobs.push({ label: PROJECTS });
    }

    // Each vscode-test process downloads VS Code when the cache has no complete copy or Insiders
    // has a newer build. The download has no lock, so parallel windows would unpack into the same
    // folder at the same time, and a window can hang. Download it once before they start.
    if (jobs.length > 1) {
        const { default: electron } = await import("@vscode/test-electron");
        await electron.downloadAndUnzipVSCode({
            version: "insiders",
            cachePath: path.join(ext, ".vscode-test"),
        });
    }

    const vscodeTest = path.join(ext, "node_modules", "@vscode", "test-cli", "out", "bin.mjs");
    const results = await Promise.all(
        jobs.map((job, i) => {
            const args = [vscodeTest, ...(job.label ? ["--label", job.label] : [])];
            if (job.files) {
                args.push("--run", ...job.files);
            }
            if (opts.coverage) {
                args.push("--coverage");
            }
            const env = {};
            if (job.shard) {
                env.MSSQL_TEST_SHARD = String(job.shard);
                env.MSSQL_TEST_TIMES = path.join(ext, "out", `.test-times-${job.shard}.json`);
            }
            const what = job.files ? `${job.files.length} file(s)` : "all files";
            const name = `window ${i + 1}: ${job.label ?? "all labels"}${job.shard ? ` shard ${job.shard}` : ""}, ${what}`;
            return run(name, [...args, ...opts.mocha], {
                env,
                capture: true,
                stream: true,
                verbose: opts.verbose,
            });
        }),
    );

    if (jobs.some((job) => job.shard)) {
        const merged = fs.existsSync(timesFile)
            ? JSON.parse(fs.readFileSync(timesFile, "utf8"))
            : {};
        for (const job of jobs.filter((j) => j.shard)) {
            const f = path.join(ext, "out", `.test-times-${job.shard}.json`);
            if (fs.existsSync(f)) {
                Object.assign(merged, JSON.parse(fs.readFileSync(f, "utf8")));
                fs.rmSync(f, { force: true });
            }
        }
        fs.writeFileSync(timesFile, JSON.stringify(merged));
    }

    // Each window's full output goes to a log file. The console shows the failures.
    fs.rmSync(logDir, { recursive: true, force: true });
    fs.mkdirSync(logDir, { recursive: true });
    const totals = [0, 0, 0];
    for (const [i, r] of results.entries()) {
        fs.writeFileSync(path.join(logDir, `window-${i + 1}.log`), r.out);
        const lines = r.out.split(/\r?\n/);
        const summaryAt = lines.findLastIndex((l) =>
            /^\d+ passed, \d+ failed, \d+ skipped/.test(l),
        );
        lines[summaryAt]
            ?.match(/\d+/g)
            .slice(0, 3)
            .forEach((n, j) => (totals[j] += Number(n)));
        if (r.code !== 0) {
            const failuresAt = lines.indexOf("Failures:");
            console.log(`\n${r.name} failed:`);
            console.log(
                failuresAt >= 0 && summaryAt > failuresAt
                    ? lines
                          .slice(failuresAt + 1, summaryAt)
                          .join("\n")
                          .trim()
                    : lines.slice(-40).join("\n"),
            );
        }
    }
    console.log(`\nFull output: ${posix(path.relative(process.cwd(), logDir))}/`);
    if (results.length > 1) {
        console.log(`Total: ${totals[0]} passed, ${totals[1]} failed, ${totals[2]} skipped`);
    }
    process.exit(Math.max(0, ...results.map((r) => r.code)));
}

main().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
});
