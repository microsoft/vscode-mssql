/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// Grid benchmark. Run from extensions/mssql:
//   node scripts/grid-bench/run.mjs [--scenarios a,b] [--variants base,x,x+y] [--reps 3] [--out file]
//                                  [--rows 100000] [--columns 30] [--profile scenario]
// The variant "main" is the grid as of a git ref (--base, default origin/main); "base" is this
// working tree. Both use this version of the benchmark page.

import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { createRequire } from "node:module";
import { parseArgs } from "node:util";
import { analyze, formatLine, startTrace, stopTrace, summarize } from "./trace.mjs";
import { summarizeProfile } from "./profile.mjs";

const require = createRequire(path.join(process.cwd(), "package.json"));
const esbuild = require("esbuild");
const { chromium } = require("playwright-core");

const { values: args } = parseArgs({
    options: {
        scenarios: { type: "string", default: "mount,scrollSmooth,scrollFast,scrollHorizontal" },
        variants: { type: "string", default: "base" },
        reps: { type: "string", default: "3" },
        rows: { type: "string", default: "100000" },
        columns: { type: "string", default: "30" },
        height: { type: "string", default: "800" },
        base: { type: "string", default: "origin/main" },
        out: { type: "string" },
        profile: { type: "string" },
        "trace-out": { type: "string" },
        "build-only": { type: "boolean", default: false },
        "no-build": { type: "boolean", default: false },
    },
});

const here = path.join(process.cwd(), "scripts/grid-bench");
const outdir = path.join(process.cwd(), "out/grid-bench");
const mainOutdir = path.join(process.cwd(), "out/grid-bench-main");

/** Serves the grid's own sources from a git ref instead of from disk. */
function gridFromGit(ref) {
    return {
        name: "grid-from-git",
        setup(build) {
            build.onLoad({ filter: /FluentResultGrid[\\/].*\.(ts|tsx|css)$/ }, (file) => {
                const relative = path.relative(process.cwd(), file.path).replaceAll("\\", "/");
                return {
                    contents: execFileSync("git", ["show", `${ref}:./${relative}`], {
                        encoding: "utf8",
                    }),
                    loader: path.extname(file.path).slice(1),
                    resolveDir: path.dirname(file.path),
                };
            });
        },
    };
}

async function build(outdir, plugins = []) {
    await fs.rm(outdir, { recursive: true, force: true });
    await esbuild.build({
        entryPoints: { page: path.join(here, "page.tsx") },
        bundle: true,
        format: "esm",
        platform: "browser",
        target: ["es2024"],
        jsx: "automatic",
        treeShaking: true,
        define: { "process.env.NODE_ENV": '"production"' },
        loader: { ".svg": "file", ".ttf": "file", ".png": "file", ".gif": "file", ".webp": "file" },
        outdir,
        plugins,
        logLevel: "error",
    });
    await fs.copyFile(path.join(here, "index.html"), path.join(outdir, "index.html"));
}

function serve() {
    const types = {
        ".html": "text/html",
        ".js": "text/javascript",
        ".css": "text/css",
        ".svg": "image/svg+xml",
    };
    const server = http.createServer(async (request, response) => {
        const { pathname } = new URL(request.url, "http://x");
        const name = path.basename(pathname);
        try {
            const root = pathname.startsWith("/main/") ? mainOutdir : outdir;
            const body = await fs.readFile(path.join(root, name));
            response.setHeader(
                "content-type",
                types[path.extname(name)] ?? "application/octet-stream",
            );
            response.end(body);
        } catch {
            response.statusCode = 404;
            response.end();
        }
    });
    return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

if (!args["no-build"]) {
    await Promise.all([build(outdir), build(mainOutdir, [gridFromGit(args.base)])]);
}
if (args["build-only"]) {
    process.exit(0);
}
const server = await serve();
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ channel: "msedge", headless: true });
const output = {
    browser: browser.version(),
    rows: Number(args.rows),
    columns: Number(args.columns),
    height: Number(args.height),
    reps: Number(args.reps),
    results: {},
};

try {
    for (const scenario of args.scenarios.split(",")) {
        const names = args.variants.split(",");
        const byVariant = new Map(names.map((name) => [name, []]));
        // Rounds, not blocks: every variant is sampled across the same stretch of machine time.
        for (let rep = 0; rep < Number(args.reps); rep++) {
            for (const variant of names) {
                const runs = byVariant.get(variant);
                const page = await browser.newPage({
                    viewport: { width: 1400, height: Number(args.height) },
                });
                page.on("pageerror", (error) => console.error("page error:", error.message));
                const parts = variant.split("+");
                await page.goto(`${origin}/${parts.includes("main") ? "main" : "tree"}/index.html`);
                const cdp = await page.context().newCDPSession(page);
                const options = {
                    rows: output.rows,
                    columns: output.columns,
                    height: output.height,
                    variants: parts.filter((part) => part !== "base" && part !== "main"),
                };
                const isMount = scenario === "mount";
                if (!isMount) {
                    await page.evaluate((o) => window.__bench.mount(o), options);
                }
                const profiling = args.profile === scenario;
                if (profiling) {
                    await cdp.send("Profiler.enable");
                    await cdp.send("Profiler.setSamplingInterval", { interval: 200 });
                    await cdp.send("Profiler.start");
                } else {
                    await startTrace(cdp);
                }
                const result = await page.evaluate(
                    ([name, o]) => window.__bench[name](...(name === "mount" ? [o] : [])),
                    [scenario, options],
                );
                if (profiling) {
                    const { profile } = await cdp.send("Profiler.stop");
                    console.log(summarizeProfile(profile));
                } else {
                    const events = await stopTrace(cdp);
                    if (args["trace-out"]) {
                        await fs.writeFile(
                            args["trace-out"],
                            JSON.stringify({ traceEvents: events }),
                        );
                    }
                    runs.push({ result, trace: analyze(events) });
                }
                await page.close();
            }
        }
        for (const variant of names) {
            const runs = byVariant.get(variant);
            if (runs.length === 0) {
                continue;
            }
            const summary = summarize(runs);
            (output.results[scenario] ??= {})[variant] = summary;
            console.log(formatLine(scenario, variant, summary));
        }
    }
} finally {
    await browser.close();
    server.close();
}
if (args.out) {
    await fs.writeFile(args.out, JSON.stringify(output, undefined, 2));
}
