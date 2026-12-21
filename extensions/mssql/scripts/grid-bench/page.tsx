/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// Benchmark page: mounts the real FluentResultGrid with synthetic rows and exposes scripted
// scenarios on window.__bench. It never ships; see run.mjs.

import { createRef, useMemo } from "react";
import { createRoot, type Root } from "react-dom/client";
import { flushSync } from "react-dom";
import { SlickGrid } from "@slickgrid-universal/common";
import {
    FluentResultGrid,
    FluentResultGridProvider,
    type FluentResultGridHandle,
} from "../../src/webviews/common/FluentResultGrid";
import "../../src/webviews/common/FluentResultGrid/FluentResultGrid.vscode.css";
import { getQueryResultFluentGridStrings } from "../../src/webviews/pages/QueryResult/queryResultFluentGridConfig";
import type { DbCellValue, IDbColumn } from "../../src/sharedInterfaces/queryResult";
import { applyVariants } from "./variants";

interface MountOptions {
    rows: number;
    columns: number;
    /** Grid height in px; fills the page when absent. */
    height?: number;
    /** Simulated extension-host round trip for a row window. */
    latencyMs?: number;
    variants?: string[];
    /** Makes this column XML, which is drawn as links. */
    xmlColumn?: number;
}

let liveGrid: SlickGrid | undefined;
const originalInit = SlickGrid.prototype.init;
SlickGrid.prototype.init = function (this: SlickGrid, ...args: []) {
    liveGrid = this;
    return originalInit.apply(this, args);
};

const types = ["int", "nvarchar", "datetime2", "decimal", "uniqueidentifier", "bit"];
const words = ["Contoso", "Fabrikam", "Northwind", "Adventure", "Tailspin", "Wingtip", "Litware"];

function columnInfo(count: number): IDbColumn[] {
    return Array.from({ length: count }, (_v, index) => {
        const type = types[index % types.length];
        return {
            columnName: `${words[index % words.length]}${type}_${index}`,
            dataType: type,
            dataTypeName: type,
        } as IDbColumn;
    });
}

function cell(row: number, column: number): DbCellValue {
    if ((row * 31 + column * 17) % 11 === 0) {
        return { displayValue: "NULL", isNull: true };
    }
    let displayValue: string;
    switch (column % types.length) {
        case 0:
            displayValue = String(row * 7 + column);
            break;
        case 1:
            displayValue = `${words[(row + column) % words.length]} customer ${row}`;
            break;
        case 2:
            displayValue = `2026-0${1 + (row % 9)}-1${row % 10} 08:${10 + (row % 50)}:00.0000000`;
            break;
        case 3:
            displayValue = ((row * 13 + column) / 7).toFixed(4);
            break;
        case 4:
            displayValue = `6F9619FF-8B86-D011-B42D-${String(100000000000 + row * 97 + column)}`;
            break;
        default:
            displayValue = row % 2 ? "1" : "0";
    }
    return { displayValue, isNull: false };
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const frame = () => new Promise<number>((resolve) => requestAnimationFrame(resolve));

let root: Root | undefined;
let mounted: MountOptions | undefined;
let fetches = 0;
const handle = createRef<FluentResultGridHandle>();

/** "window150" sets the grid's existing windowSize prop instead of patching anything. */
const windowVariant = /^window(\d+)$/;

function Host({ rows, columns, latencyMs = 4, variants = [], xmlColumn }: MountOptions) {
    const windowSize = variants.map((name) => windowVariant.exec(name)?.[1]).find(Boolean);
    const strings = useMemo(() => getQueryResultFluentGridStrings(), []);
    const theme = useMemo(() => ({ kind: "dark" as const }), []);
    const info = useMemo(() => columnInfo(columns), [columns]);
    const summary = useMemo(
        () => ({ id: 0, batchId: 0, rowCount: rows, columnInfo: info, complete: true }),
        [info, rows],
    );
    const dataSource = useMemo(
        () => ({
            kind: "windowed" as const,
            rowCount: rows,
            getRows: async (offset: number, count: number) => {
                fetches++;
                await sleep(latencyMs);
                return Array.from({ length: count }, (_v, r) =>
                    Array.from({ length: columns }, (_c, c) =>
                        c === xmlColumn
                            ? { displayValue: `<row id="${offset + r}"/>`, isNull: false }
                            : cell(offset + r, c),
                    ),
                );
            },
        }),
        // The source identity is stable while rows stream in, as in the query results page.
        [columns, latencyMs, xmlColumn],
    );
    return (
        <FluentResultGridProvider strings={strings} theme={theme}>
            <FluentResultGrid
                ref={handle}
                gridId="bench"
                resultSetSummary={summary}
                dataSource={dataSource}
                rowHeight={24}
                windowSize={windowSize ? Number(windowSize) : undefined}
            />
        </FluentResultGridProvider>
    );
}

function viewport(): HTMLElement {
    // Without a frozen column everything renders in the left pane.
    const side = (liveGrid?.getOptions().frozenColumn ?? -1) < 0 ? "left" : "right";
    return document.querySelector<HTMLElement>(`.slick-viewport-top.slick-viewport-${side}`)!;
}

/** Rows on screen that still show a placeholder: the blank flash users see while scrolling. */
function blankVisibleRows(): number {
    if (!liveGrid) {
        return 0;
    }
    const range = liveGrid.getViewport();
    let blank = 0;
    // Looks at the page, not at the data: reading a row through the grid can make it load rows.
    for (let row = range.top; row < Math.min(range.bottom, liveGrid.getDataLength()); row++) {
        const nodes = (liveGrid as any).rowsCache[row]?.rowNode as HTMLElement[] | undefined;
        const cells = Array.from(nodes?.at(-1)?.children ?? []);
        if (!cells.some((cell) => cell.textContent && !cell.classList.contains("l0"))) {
            blank++;
        }
    }
    return blank;
}

async function drive(frames: number, step: (index: number) => void) {
    let blank = 0;
    const rowsBefore = (liveGrid as any).counter_rows_rendered as number;
    const fetchesBefore = fetches;
    for (let index = 0; index < frames; index++) {
        await frame();
        performance.mark("bench-frame");
        step(index);
        blank += blankVisibleRows();
    }
    await frame();
    performance.mark("bench-frame");
    return {
        blankRows: +(blank / frames).toFixed(1),
        rowRendersPerFrame: +(
            ((liveGrid as any).counter_rows_rendered - rowsBefore) /
            frames
        ).toFixed(1),
        fetchesPerFrame: +((fetches - fetchesBefore) / frames).toFixed(2),
    };
}

async function settle(): Promise<void> {
    await sleep(120);
    await frame();
    await frame();
}

const bench = {
    async mount(options: MountOptions): Promise<{ ms: number; cells: number; nodes: number }> {
        applyVariants((options.variants ?? []).filter((name) => !windowVariant.test(name)));
        mounted = options;
        if (options.height) {
            document.getElementById("root")!.style.height = `${options.height}px`;
        }
        root = createRoot(document.getElementById("root")!);
        const start = performance.now();
        performance.mark("bench-frame");
        flushSync(() => root!.render(<Host {...options} />));
        // Done when real data (not placeholders) is painted.
        for (;;) {
            await frame();
            const text = document.querySelector(".slick-row .slick-cell.l1")?.textContent;
            if (text) {
                break;
            }
            if (performance.now() - start > 20_000) {
                throw new Error("grid never showed data");
            }
        }
        await frame();
        const ms = performance.now() - start;
        performance.mark("bench-frame");
        await settle();
        return { ms, ...bench.stats() };
    },
    unmount(): void {
        root?.unmount();
        root = undefined;
        liveGrid = undefined;
    },
    stats() {
        return {
            cells: document.querySelectorAll(".slick-cell").length,
            nodes: document.querySelectorAll("*").length,
            fetches,
        };
    },
    settle,
    /** Wheel-like scroll: a few rows per frame. */
    async scrollSmooth(frames = 40, px = 120) {
        const node = viewport();
        return drive(frames, () => (node.scrollTop += px));
    },
    /** Nothing happens: any work here is waste. */
    async idle(frames = 40) {
        viewport().scrollTop += 24 * 70;
        await settle();
        return drive(frames, () => undefined);
    },
    /** Scrollbar drag: several screens per frame. */
    async scrollFast(frames = 25, px = 3000) {
        const node = viewport();
        return drive(frames, () => (node.scrollTop += px));
    },
    async scrollHorizontal(frames = 40, px = 120) {
        const node = viewport();
        return drive(frames, () => (node.scrollLeft += px));
    },
    async selectAll() {
        const start = performance.now();
        performance.mark("bench-frame");
        handle.current?.selectAll();
        const sync = performance.now() - start;
        await frame();
        await frame();
        performance.mark("bench-frame");
        return { sync, ms: performance.now() - start };
    },
    /** Rows arriving while the query is still running. */
    async stream(steps = 30, rowsPerStep = 1000) {
        const options = mounted!;
        return drive(steps, (index) => {
            root!.render(<Host {...options} rows={options.rows + (index + 1) * rowsPerStep} />);
        });
    },
    /** Dragging the results panel edge. */
    async resize(frames = 40) {
        const element = document.getElementById("root")!;
        const height = element.offsetHeight;
        const result = await drive(frames, (index) => {
            element.style.height = `${height - (index % 20) * 10}px`;
        });
        element.style.height = `${height}px`;
        return result;
    },
    scrollTop: () => viewport().scrollTop,
    mark: () => void performance.mark("bench-frame"),
    grid: () => liveGrid,
    viewportRect() {
        const rect = viewport().getBoundingClientRect();
        return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
    },
};

(window as unknown as { __bench: typeof bench }).__bench = bench;
