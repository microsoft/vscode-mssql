/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// Runs the same scenarios as run.mjs inside a real VS Code webview, with a throwaway profile and a
// one-file host extension. Build first with `node scripts/grid-bench/run.mjs --build-only`.
//   node scripts/grid-bench/vscode.mjs --code <path to Code.exe> [--scenarios a,b] [--variants x,y]

import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { parseArgs } from "node:util";
import { analyze, formatLine, summarize, TRACE_CATEGORIES } from "./trace.mjs";

const require = createRequire(path.join(process.cwd(), "package.json"));
const { _electron: electron } = require("playwright-core");

const { values: args } = parseArgs({
    options: {
        code: { type: "string" },
        scenarios: { type: "string", default: "scrollSmooth" },
        variants: { type: "string", default: "base" },
        reps: { type: "string", default: "3" },
        rows: { type: "string", default: "100000" },
        columns: { type: "string", default: "30" },
        height: { type: "string", default: "800" },
        out: { type: "string" },
        /** JSON array of { name, scenarios, variants, height, columns, rows, reps }, run in one window. */
        plan: { type: "string" },
    },
});
if (!args.code) {
    throw new Error("--code <path to a VS Code executable> is required");
}

const dists = {
    tree: path.join(process.cwd(), "out/grid-bench"),
    main: path.join(process.cwd(), "out/grid-bench-main"),
};
const temp = await fs.mkdtemp(path.join(os.tmpdir(), "grid-bench-"));
const extension = path.join(temp, "ext");
await fs.mkdir(path.join(temp, "user", "User"), { recursive: true });
await fs.mkdir(extension);
await fs.writeFile(
    path.join(temp, "user", "User", "settings.json"),
    JSON.stringify({
        "workbench.startupEditor": "none",
        "workbench.activityBar.location": "hidden",
        "workbench.secondarySideBar.defaultVisibility": "hidden",
        "telemetry.telemetryLevel": "off",
        "update.mode": "none",
        "extensions.autoUpdate": false,
        "window.restoreWindows": "none",
    }),
);
await fs.writeFile(
    path.join(extension, "package.json"),
    JSON.stringify({
        name: "grid-bench-host",
        publisher: "bench",
        version: "0.0.1",
        engines: { vscode: "^1.90.0" },
        activationEvents: ["onStartupFinished"],
        main: "./extension.js",
    }),
);
await fs.writeFile(
    path.join(extension, "extension.js"),
    `const vscode = require("vscode");
exports.activate = () => {
    const dists = ${JSON.stringify(dists)};
    const folder = (name) => vscode.Uri.file(dists[name]);
    const panel = vscode.window.createWebviewPanel("gridBench", "Grid benchmark", vscode.ViewColumn.One, {
        enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [folder("tree"), folder("main")],
    });
    let generation = 0;
    const load = (build) => {
        const uri = (name) => panel.webview.asWebviewUri(vscode.Uri.joinPath(folder(build), name));
        const src = panel.webview.cspSource;
        panel.webview.html = \`<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src \${src} data:; font-src \${src}; style-src \${src} 'unsafe-inline'; script-src \${src} 'unsafe-inline' 'unsafe-eval';">
<link rel="stylesheet" href="\${uri("page.css")}">
<style>html,body{margin:0;padding:0!important;height:100vh;overflow:hidden;font:12px var(--vscode-editor-font-family)}#root{height:100vh}</style>
</head><body><div id="root"></div><script>window.__generation=\${++generation};const api=acquireVsCodeApi();window.__reload=(build)=>api.postMessage(build);</script>
<script type="module" src="\${uri("page.js")}"></script></body></html>\`;
    };
    panel.webview.onDidReceiveMessage(load);
    load("tree");
};
`,
);

const env = { ...process.env };
for (const key of Object.keys(env)) {
    if (/^(ELECTRON_|VSCODE_|NODE_OPTIONS)/.test(key)) {
        delete env[key];
    }
}
const app = await electron.launch({
    executablePath: args.code,
    env,
    args: [
        "--no-sandbox",
        "--disable-gpu-sandbox",
        "--disable-updates",
        "--skip-release-notes",
        "--skip-welcome",
        "--disable-workspace-trust",
        "--disable-telemetry",
        "--disable-extensions",
        "--disable-backgrounding-occluded-windows",
        "--disable-renderer-backgrounding",
        "--password-store=basic",
        `--user-data-dir=${path.join(temp, "user")}`,
        `--extensions-dir=${path.join(temp, "exts")}`,
        `--extensionDevelopmentPath=${extension}`,
    ],
});

async function benchFrame(page, generation) {
    const deadline = Date.now() + 40_000;
    while (Date.now() < deadline) {
        for (const frame of page.frames()) {
            const current = await frame
                .evaluate(() => (window.__bench ? window.__generation : 0))
                .catch(() => 0);
            if (current >= generation) {
                return frame;
            }
        }
        await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw new Error("benchmark webview did not load");
}

/** Real wheel input: time from each wheel event to the frame that shows its scroll. */
function wheelLatency(events) {
    const open = new Map();
    const durations = [];
    for (const event of events
        .filter((e) => e.name === "EventLatency")
        .sort((a, b) => a.ts - b.ts)) {
        const key = `${event.pid}:${event.id2?.local ?? event.id}`;
        if (event.ph === "b" || event.ph === "S") {
            const type = event.args?.event_latency?.event_type ?? event.args?.data?.type ?? "";
            if (/SCROLL_UPDATE/i.test(type)) {
                open.set(key, event.ts);
            }
        } else if (open.has(key)) {
            durations.push((event.ts - open.get(key)) / 1000);
            open.delete(key);
        }
    }
    durations.sort((a, b) => a - b);
    const at = (q) => +(durations[Math.floor(durations.length * q)] ?? NaN).toFixed(1);
    return { samples: durations.length, p50: at(0.5), p95: at(0.95), max: at(0.9999) };
}

async function wheelScenario(page, frame) {
    const element = await frame.frameElement().then((e) => e.boundingBox());
    const parent = frame.parentFrame();
    const outer = await parent.frameElement().then((e) => e.boundingBox());
    const box = element ?? outer;
    await page.mouse.move(box.x + 500, box.y + 200);
    await frame.evaluate(() => window.__bench.mark());
    for (let index = 0; index < 60; index++) {
        void page.mouse.wheel(0, 120);
        await new Promise((resolve) => setTimeout(resolve, 16));
    }
    await frame.evaluate(() => window.__bench.settle());
    await frame.evaluate(() => window.__bench.mark());
    return { scrolled: await frame.evaluate(() => window.__bench.scrollTop()) };
}

async function traced(run) {
    const file = path.join(temp, "trace.json");
    await app.evaluate(
        ({ contentTracing }, categories) =>
            contentTracing.startRecording({ included_categories: categories }),
        [...TRACE_CATEGORIES, "cc,benchmark,input", "latency"].join(",").split(","),
    );
    const result = await run();
    await app.evaluate(({ contentTracing }, target) => contentTracing.stopRecording(target), file);
    const events = JSON.parse(await fs.readFile(file, "utf8")).traceEvents;
    const latency = wheelLatency(events);
    return {
        result: latency.samples ? { ...result, latency } : result,
        trace: analyze(events),
    };
}

const output = { results: {} };
try {
    const page = await app.firstWindow({ timeout: 30_000 });
    output.versions = await app.evaluate(() => ({
        electron: process.versions.electron,
        chrome: process.versions.chrome,
    }));
    // Leaves the webview about 1764px wide and up to 899px tall.
    await app.evaluate(({ BrowserWindow }) => {
        const [window] = BrowserWindow.getAllWindows();
        window.unmaximize();
        window.setBounds({ x: 0, y: 0, width: 1774, height: 1000 });
    });
    let generation = 1;
    let frame = await benchFrame(page, generation);
    output.viewport = await frame.evaluate(() => ({
        width: innerWidth,
        height: innerHeight,
        ratio: devicePixelRatio,
        cssVariables: document.documentElement.style.length,
    }));
    console.log(JSON.stringify({ ...output.versions, ...output.viewport }));

    const plans = args.plan
        ? JSON.parse(await fs.readFile(args.plan, "utf8")).map((entry) => ({ ...args, ...entry }))
        : [{ ...args, name: "default" }];
    for (const plan of plans)
        for (const scenario of plan.scenarios.split(",")) {
            const names = plan.variants.split(",");
            const byVariant = new Map(names.map((name) => [name, []]));
            for (let rep = 0; rep < Number(plan.reps); rep++) {
                for (const variant of names) {
                    const parts = variant.split("+");
                    await frame.evaluate(
                        (build) => window.__reload(build),
                        parts.includes("main") ? "main" : "tree",
                    );
                    frame = await benchFrame(page, ++generation);
                    const options = {
                        rows: Number(plan.rows),
                        columns: Number(plan.columns),
                        height: Number(plan.height),
                        variants: parts.filter((part) => part !== "base" && part !== "main"),
                    };
                    if (scenario !== "mount") {
                        await frame.evaluate((o) => window.__bench.mount(o), options);
                    }
                    byVariant
                        .get(variant)
                        .push(
                            await traced(() =>
                                scenario === "wheel"
                                    ? wheelScenario(page, frame)
                                    : frame.evaluate(
                                          ([name, o]) =>
                                              window.__bench[name](
                                                  ...(name === "mount" ? [o] : []),
                                              ),
                                          [scenario, options],
                                      ),
                            ),
                        );
                }
            }
            for (const variant of names) {
                const summary = summarize(byVariant.get(variant));
                ((output.results[plan.name] ??= {})[scenario] ??= {})[variant] = summary;
                console.log(formatLine(`${scenario}@${plan.height}`, variant, summary));
            }
            if (args.out) {
                await fs.writeFile(args.out, JSON.stringify(output, undefined, 2));
            }
        }
} finally {
    await app.close().catch(() => undefined);
    // Only this run's own mkdtemp folder.
    await fs.rm(temp, { recursive: true, force: true, maxRetries: 5 }).catch(() => undefined);
}
if (args.out) {
    await fs.writeFile(args.out, JSON.stringify(output, undefined, 2));
}
