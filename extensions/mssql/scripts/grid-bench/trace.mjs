/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// Turns a Chromium trace into main-thread CPU time per category and per frame.
//
// CPU time, not wall time: without a GPU the main thread often blocks for ~20ms inside PrePaint
// waiting for the compositor to finish a software-rasterised frame. That stall is a property of the
// machine, not of the grid, so it is reported separately as `stalled`.

const CATEGORY = new Map(
    Object.entries({
        UpdateLayoutTree: "style",
        RecalculateStyles: "style",
        ScheduleStyleRecalculation: "style",
        ParseAuthorStyleSheet: "style",
        Layout: "layout",
        PrePaint: "prePaint",
        UpdateLayerTree: "prePaint",
        Paint: "paint",
        PaintImage: "paint",
        Layerize: "paint",
        Commit: "paint",
        CompositeLayers: "paint",
        HitTest: "hitTest",
        IntersectionObserverController: "intersection",
        "IntersectionObserverController::computeIntersections": "intersection",
        MinorGC: "gc",
        MajorGC: "gc",
        "V8.GCScavenger": "gc",
        "V8.GC_MC_BACKGROUND_MARKING": undefined,
        FunctionCall: "script",
        EvaluateScript: "script",
        FireAnimationFrame: "script",
        TimerFire: "script",
        EventDispatch: "script",
        RunMicrotasks: "script",
        "v8.callFunction": "script",
        "v8.run": "script",
        "V8.Execute": "script",
    }),
);

export const TRACE_CATEGORIES = [
    "devtools.timeline",
    "disabled-by-default-devtools.timeline",
    "blink.user_timing",
];

export async function startTrace(cdp) {
    await cdp.send("Tracing.start", {
        transferMode: "ReportEvents",
        traceConfig: { recordMode: "recordAsMuchAsPossible", includedCategories: TRACE_CATEGORIES },
    });
}

export async function stopTrace(cdp) {
    const events = [];
    const onData = ({ value }) => {
        for (const event of value) {
            events.push(event);
        }
    };
    cdp.on("Tracing.dataCollected", onData);
    const done = new Promise((resolve) => cdp.once("Tracing.tracingComplete", resolve));
    await cdp.send("Tracing.end");
    await done;
    cdp.off("Tracing.dataCollected", onData);
    return events;
}

export function analyze(events) {
    const marks = events
        .filter((e) => e.name === "bench-frame" && e.cat.includes("blink.user_timing"))
        .sort((a, b) => a.ts - b.ts);
    if (marks.length < 2) {
        throw new Error(`Trace has ${marks.length} bench-frame marks`);
    }
    const { pid, tid } = marks[0];
    const start = marks[0].ts;
    const end = marks.at(-1).ts;
    const spans = events
        .filter(
            (e) =>
                e.ph === "X" &&
                e.pid === pid &&
                e.tid === tid &&
                e.ts + e.dur > start &&
                e.ts < end,
        )
        .sort((a, b) => a.ts - b.ts || b.dur - a.dur);

    const totals = {};
    let wall = 0;
    const counts = { styles: 0, styledElements: 0, layouts: 0, forced: 0, forcedMs: 0 };
    const boundaries = marks.map((m) => m.ts);
    const frames = new Array(boundaries.length - 1).fill(0);
    const frameOf = (ts) => {
        let low = 0;
        let high = boundaries.length - 1;
        while (low < high) {
            const mid = (low + high + 1) >> 1;
            if (boundaries[mid] <= ts) {
                low = mid;
            } else {
                high = mid - 1;
            }
        }
        return Math.min(low, frames.length - 1);
    };

    // Self time: a span's duration minus its direct children, charged to the nearest category.
    const stack = [];
    const finish = (node) => {
        const self = Math.max(0, node.cpu - node.childCpu) / 1000;
        if (node.category) {
            wall += Math.max(0, node.dur - node.children) / 1000;
            totals[node.category] = (totals[node.category] ?? 0) + self;
            frames[frameOf(Math.max(node.ts, start))] += self;
        }
    };
    for (const event of spans) {
        while (stack.length && stack.at(-1).end <= event.ts) {
            finish(stack.pop());
        }
        const parent = stack.at(-1);
        const node = {
            ts: event.ts,
            dur: event.dur,
            end: event.ts + event.dur,
            children: 0,
            cpu: event.tdur ?? event.dur,
            childCpu: 0,
            category: CATEGORY.get(event.name) ?? parent?.category,
        };
        if (event.name === "UpdateLayoutTree" || event.name === "Layout") {
            if (event.name === "Layout") {
                counts.layouts++;
            } else {
                counts.styles++;
                counts.styledElements += event.args?.elementCount ?? 0;
            }
            // Style or layout nested in script was forced by a DOM read.
            if (parent?.category === "script") {
                counts.forced++;
                counts.forcedMs += event.dur / 1000;
            }
        }
        if (parent) {
            parent.children += event.dur;
            parent.childCpu += event.tdur ?? event.dur;
        }
        stack.push(node);
    }
    while (stack.length) {
        finish(stack.pop());
    }
    const sorted = [...frames].sort((a, b) => a - b);
    const total = Object.values(totals).reduce((sum, value) => sum + value, 0);
    return {
        counts,
        totals,
        total,
        frames: frames.map((ms) => +ms.toFixed(1)),
        frameCount: frames.length,
        mean: total / frames.length,
        stalled: Math.max(0, wall - total) / frames.length,
        p95: sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))],
        max: sorted.at(-1),
        over16: frames.filter((ms) => ms > 16.7).length,
        wallMs: (end - start) / 1000,
    };
}

const median = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];

export function summarize(runs) {
    const pick = (get) => median(runs.map(get));
    const keys = new Set(runs.flatMap((r) => Object.keys(r.trace.totals)));
    return {
        mean: pick((r) => r.trace.mean),
        p95: pick((r) => r.trace.p95),
        max: pick((r) => r.trace.max),
        stalled: pick((r) => r.trace.stalled),
        total: pick((r) => r.trace.total),
        over16: pick((r) => r.trace.over16),
        frames: pick((r) => r.trace.frameCount),
        spread: [
            Math.min(...runs.map((r) => r.trace.mean)),
            Math.max(...runs.map((r) => r.trace.mean)),
        ],
        perFrame: Object.fromEntries(
            [...keys].map((k) => [k, pick((r) => (r.trace.totals[k] ?? 0) / r.trace.frameCount)]),
        ),
        counts: Object.fromEntries(
            Object.keys(runs[0].trace.counts).map((k) => [
                k,
                +pick((r) => r.trace.counts[k] / r.trace.frameCount).toFixed(2),
            ]),
        ),
        result: runs[Math.floor(runs.length / 2)].result,
        results: runs.map((r) => r.result),
    };
}

const fmt = (value) => value.toFixed(2).padStart(7);

export function formatLine(scenario, variant, summary) {
    const parts = Object.entries(summary.perFrame)
        .sort((a, b) => b[1] - a[1])
        .filter(([, v]) => v >= 0.05)
        .map(([k, v]) => `${k} ${v.toFixed(2)}`)
        .join(", ");
    return `${scenario.padEnd(17)}${variant.padEnd(24)} mean${fmt(summary.mean)} [${summary.spread.map((v) => v.toFixed(1)).join("-")}] p95${fmt(summary.p95)} max${fmt(summary.max)} >16ms ${summary.over16}/${summary.frames} stalled ${summary.stalled.toFixed(1)} | ${parts} | ${JSON.stringify(summary.counts)} | ${JSON.stringify(summary.result)}`;
}
