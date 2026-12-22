/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as chai from "chai";
import * as sinon from "sinon";
import sinonChai from "sinon-chai";
import { SlickEvent, SlickRange, type Column } from "@slickgrid-universal/common";
import type { SlickGrid } from "slickgrid-react";
import type { DbCellValue, IDbColumn } from "../../src/sharedInterfaces/queryResult";
import {
    getFluentResultGridCellContentResolver,
    registerFluentResultGridCellContentResolver,
} from "../../src/webviews/common/FluentResultGrid/internal/fluentResultGridCellContent";
import {
    createFluentResultGridDataView,
    DEFERRED_SCROLL_LOAD_TIMEOUT_MS,
    LOAD_RETRY_DELAY_MS,
} from "../../src/webviews/common/FluentResultGrid/internal/fluentResultGridDataView";
import {
    createFrameThrottle,
    FIRST_DRAW_TIMEOUT_MS,
    FLUENT_RESULT_GRID_TEXT_CELL_CSS_CLASS,
    getCellsInRange,
    getRowsInRanges,
    installFluentResultGridRenderer,
} from "../../src/webviews/common/FluentResultGrid/internal/fluentResultGridRenderer";

chai.use(sinonChai);
const { expect } = chai;

const viewportWidth = 900;

/** The parts of a SlickGrid that the renderer and the data view use, without a DOM. */
function createFakeGrid({ rowsOnScreen = 20 } = {}) {
    const draw = sinon.stub();
    const slickGridSelection = sinon.stub();
    const grid = {
        initialized: true,
        columns: [] as Column[],
        columnPosLeft: [] as number[],
        columnPosRight: [] as number[],
        rowsCache: {},
        cellCssClassesByCell: {},
        canvasWidth: 10_000,
        viewportW: viewportWidth,
        viewportH: rowsOnScreen * 24,
        scrollTop: 0,
        lastRenderedScrollTop: 0,
        scrollLeft: 0,
        lastRenderedScrollLeft: 0,
        topRow: 0,
        activeRow: -1,
        onBeforeAppendCell: new SlickEvent(),
        onSelectedRowsChanged: new SlickEvent(),
        onViewportChanged: new SlickEvent(),
        onScroll: new SlickEvent(),
        onColumnsResized: new SlickEvent(),
        onColumnsReordered: new SlickEvent(),
        appendRowHtml: sinon.stub(),
        appendCellHtml: sinon.stub(),
        applyColumnHeaderWidths: sinon.stub(),
        applyRowTopOffset: sinon.stub(),
        updateColumnCaches: sinon.stub(),
        getViewportInnerWidth: sinon.stub().returns(viewportWidth),
        getVisibleColumns: () => grid.columns,
        headerColumnWidthDiff: 0,
        _lastColumnGridMenuCompensation: 2,
        scrollbarDimensions: { width: 14 },
        _headers: [] as Array<{ children: Array<{ style: { width: string } }> }>,
        cleanUpAndRenderCells: sinon.stub(),
        ensureCellNodesInRowsCache: sinon.stub(),
        getCellNode: sinon.stub().returns("node"),
        getDataItem: () => undefined,
        getOptions: () => ({ frozenColumn: 0, minRowBuffer: 3, selectedCellCssClass: "selected" }),
        getSelectedRows: sinon.stub().returns(["from SlickGrid"]),
        getUID: () => "grid",
        getViewport: () => grid.getVisibleRange(),
        getVisibleRange: () => ({
            top: grid.topRow,
            bottom: grid.topRow + rowsOnScreen,
            leftPx: 3000,
            rightPx: 3000 + viewportWidth,
        }),
        // SlickGrid draws a screenful ahead and a whole viewport on each side.
        getRenderedRange: () => ({
            top: Math.max(0, grid.topRow - 3),
            bottom: grid.topRow + rowsOnScreen * 2,
            leftPx: 3000 - viewportWidth,
            rightPx: 3000 + 2 * viewportWidth,
        }),
        handleSelectedRangesChanged: slickGridSelection,
        isFrozenRowIdx: () => false,
        invalidateAllRows: sinon.stub(),
        invalidateRows: sinon.stub(),
        removeRowFromCache: sinon.stub(),
        renderRows: sinon.stub(),
        updateRowCount: () => undefined,
        render: draw,
    };
    return { grid, slickGrid: grid as unknown as SlickGrid, draw, slickGridSelection };
}

function cell(displayValue: string): DbCellValue {
    return { displayValue, isNull: false };
}

suite("Fluent Result Grid renderer", () => {
    let clock: sinon.SinonFakeTimers;

    setup(() => {
        clock = sinon.useFakeTimers({
            toFake: ["setTimeout", "clearTimeout", "performance"],
            shouldClearNativeTimers: true,
        });
        // Until its first timer or a reset, the clock breaks if anything clears a real timer, as work
        // left over from another test file can. Every later setTimeout would then throw.
        clock.reset();
    });

    teardown(() => {
        clock.restore();
    });

    suite("installation", () => {
        test("leaves a grid alone when it lacks a method the renderer needs", () => {
            const { grid, slickGrid, draw } = createFakeGrid();
            delete (grid as Partial<typeof grid>).appendRowHtml;

            expect(installFluentResultGridRenderer(slickGrid, () => undefined)).to.equal(undefined);
            expect(grid.render).to.equal(draw);
        });

        test("installs once per grid", () => {
            const { grid, slickGrid } = createFakeGrid();
            const renderer = installFluentResultGridRenderer(slickGrid, () => undefined);
            const { render } = grid;

            expect(installFluentResultGridRenderer(slickGrid, () => undefined)).to.equal(renderer);
            expect(grid.render).to.equal(render);
        });
    });

    suite("first draw", () => {
        test("waits until it is released, then draws once", () => {
            const { grid, slickGrid, draw } = createFakeGrid();
            const renderer = installFluentResultGridRenderer(slickGrid, () => undefined)!;

            grid.render();
            grid.render();
            expect(draw).to.not.have.been.called;

            renderer.releaseFirstDraw();
            renderer.releaseFirstDraw();
            expect(draw).to.have.been.calledOnce;
            expect(renderer.isAwaitingFirstDraw).to.equal(false);
        });

        test("does not wait longer than the time limit", () => {
            const { slickGrid, draw } = createFakeGrid();
            installFluentResultGridRenderer(slickGrid, () => undefined);

            clock.tick(FIRST_DRAW_TIMEOUT_MS - 1);
            expect(draw).to.not.have.been.called;
            clock.tick(1);
            expect(draw).to.have.been.calledOnce;
        });

        test("does not happen in a grid that was closed meanwhile", () => {
            const { grid, slickGrid, draw } = createFakeGrid();
            installFluentResultGridRenderer(slickGrid, () => undefined);

            grid.initialized = false;
            clock.tick(FIRST_DRAW_TIMEOUT_MS);
            expect(draw).to.not.have.been.called;
        });

        test("happens at once when something needs a cell's element", () => {
            const { grid, slickGrid, draw } = createFakeGrid();
            installFluentResultGridRenderer(slickGrid, () => undefined);

            expect(grid.getCellNode(0, 1)).to.equal("node");
            expect(draw).to.have.been.calledOnce;
        });
    });

    suite("rows already drawn", () => {
        const originalDocument = globalThis.document;

        /** The parts of an element that a plain text cell uses. */
        function createFakeElement() {
            const element = {
                className: "",
                title: "",
                firstChild: undefined as { data: string } | undefined,
                classList: {
                    contains: (name: string) => element.className.split(" ").includes(name),
                },
                appendChild: (child: { data: string }) => (element.firstChild = child),
                removeAttribute: () => (element.title = ""),
                setAttribute: () => undefined,
                cloneNode: () => {
                    const clone = createFakeElement();
                    clone.className = element.className;
                    clone.firstChild = { data: element.firstChild?.data ?? "" };
                    return clone;
                },
            };
            return element;
        }

        setup(() => {
            globalThis.document = {
                createElement: createFakeElement,
                createTextNode: (data: string) => ({ data }),
            } as unknown as Document;
        });

        teardown(() => {
            globalThis.document = originalDocument;
        });

        test("get their values in the elements they have, once the values arrive", () => {
            const { grid, slickGrid } = createFakeGrid();
            const formatter = () => "";
            registerFluentResultGridCellContentResolver(formatter, (_row, value) => ({
                text: String(value),
                isNull: false,
                needsElement: false,
            }));
            grid.columns = [{ id: "a", field: "a", formatter }];
            const items: Record<number, Record<string, unknown>> = {};
            const renderer = installFluentResultGridRenderer(slickGrid, (row) => items[row])!;
            const nodes = [5, 6].map((row) => {
                const node = createFakeElement();
                node.className = FLUENT_RESULT_GRID_TEXT_CELL_CSS_CLASS;
                node.firstChild = { data: "" };
                Object.assign(grid.rowsCache, { [row]: { cellNodesByColumnIdx: { 0: node } } });
                return node;
            });
            renderer.releaseFirstDraw();

            items[5] = { a: "five" };
            items[6] = { a: "six" };
            renderer.markRowsChanged(5, 6);
            grid.render();

            expect(nodes[0].firstChild?.data).to.equal("five");
            expect(nodes[0].title).to.equal("five");
            expect(nodes[1].firstChild?.data).to.equal("");
            expect(grid.rowsCache).to.have.nested.property("5.cellNodesByColumnIdx.0", nodes[0]);
        });

        test("get the columns that come into view when others become narrower", () => {
            const { grid, slickGrid } = createFakeGrid();
            installFluentResultGridRenderer(slickGrid, () => undefined)!.releaseFirstDraw();
            grid.cleanUpAndRenderCells.resetHistory();

            grid.render();
            expect(grid.cleanUpAndRenderCells).to.not.have.been.called;

            // SlickGrid replaces the array when a width changes.
            grid.columnPosRight = [];
            grid.render();
            grid.render();
            expect(grid.cleanUpAndRenderCells).to.have.been.calledOnceWithExactly(
                grid.getRenderedRange(),
            );
        });
    });

    suite("active cell", () => {
        const originalDocument = globalThis.document;

        /** The parts of an element that rows of plain text cells use. */
        class FakeElement {
            public className = "";
            public title = "";
            public parent: FakeElement | undefined;
            public children: FakeElement[] = [];
            public firstChild: { data: string } | undefined;
            public readonly dataset = {};
            public readonly classList = {
                contains: (name: string) => this.className.split(" ").includes(name),
            };
            public get firstElementChild() {
                return this.children[0];
            }
            public get nextElementSibling() {
                const siblings = this.parent?.children ?? [];
                return siblings[siblings.indexOf(this) + 1];
            }
            public setAttribute() {}
            public removeAttribute() {}
            public appendChild(child: FakeElement | { data: string }) {
                if (child instanceof FakeElement) {
                    child.parent = this;
                    this.children.push(child);
                } else {
                    this.firstChild = child;
                }
            }
            public cloneNode() {
                const clone = new FakeElement();
                clone.className = this.className;
                clone.firstChild = this.firstChild && { ...this.firstChild };
                this.children.forEach((child) => clone.appendChild(child.cloneNode()));
                return clone;
            }
        }

        setup(() => {
            globalThis.document = {
                createElement: () => new FakeElement(),
                createTextNode: (data: string) => ({ data }),
            } as unknown as Document;
        });

        teardown(() => {
            globalThis.document = originalDocument;
        });

        test("is drawn with its row while it is scrolled out of view sideways", () => {
            const { grid, slickGrid } = createFakeGrid();
            const formatter = () => "";
            registerFluentResultGridCellContentResolver(formatter, (_row, value) => ({
                text: String(value),
                isNull: false,
                needsElement: false,
            }));
            grid.columns = ["number", "a", "b", "c", "d"].map((id) => ({
                id,
                field: id,
                formatter,
                hidden: id === "c",
            }));
            grid.columnPosLeft = [0, 0, 1000, 2000, 3000];
            grid.columnPosRight = [36, 1000, 2000, 3000, 4000];
            grid.activeRow = 5;

            const drawnCells = (row: number, activeCell: number) => {
                const entry = { cellNodesByColumnIdx: {}, cellColSpans: {}, cellRenderQueue: [] };
                Object.assign(grid, { activeCell, rowsCache: { [row]: entry } });
                const [left, right]: FakeElement[][] = [[], []];
                grid.appendRowHtml(left, right, row, { leftPx: 2900, rightPx: 3900 }, 10);
                expect(left[0].children.length + right[0].children.length).to.equal(
                    Object.keys(entry.cellNodesByColumnIdx).length,
                );
                expect(Object.keys(entry.cellColSpans)).to.deep.equal(
                    Object.keys(entry.cellNodesByColumnIdx),
                );
                return Object.keys(entry.cellNodesByColumnIdx).map(Number);
            };
            installFluentResultGridRenderer(slickGrid, () => ({ a: "a", d: "d" }));

            expect(drawnCells(5, 1)).to.deep.equal([0, 1, 4]);
            expect(drawnCells(5, 4)).to.deep.equal([0, 4]);
            expect(drawnCells(6, 1)).to.deep.equal([0, 4]);
            // A hidden column has nothing to show.
            expect(drawnCells(5, 3)).to.deep.equal([0, 4]);
        });
    });

    suite("rendered range", () => {
        test("draws a third of a viewport on each side", () => {
            const { grid, slickGrid } = createFakeGrid();
            installFluentResultGridRenderer(slickGrid, () => undefined);

            expect(grid.getRenderedRange()).to.deep.equal({
                top: 0,
                bottom: 40,
                leftPx: 2700,
                rightPx: 4200,
            });
        });

        test("draws no rows ahead while the scrollbar jumps, and draws them once it stops", () => {
            const { grid, slickGrid, draw } = createFakeGrid();
            installFluentResultGridRenderer(slickGrid, () => undefined)!.releaseFirstDraw();
            draw.resetHistory();

            grid.topRow = 1000;
            grid.scrollTop = 24_000;
            grid.render();
            expect(grid.getRenderedRange()).to.include({ top: 997, bottom: 1023 });

            grid.lastRenderedScrollTop = grid.scrollTop;
            clock.tick(100);
            expect(draw).to.have.been.calledTwice;
            expect(grid.getRenderedRange()).to.include({ top: 997, bottom: 1040 });
        });

        test("draws fewer rows ahead while moving sideways, and the rest once it stops", () => {
            const { grid, slickGrid } = createFakeGrid();
            installFluentResultGridRenderer(slickGrid, () => undefined)!.releaseFirstDraw();
            expect(grid.getRenderedRange().bottom).to.equal(40);

            grid.scrollLeft = 120;
            grid.render();
            expect(grid.getRenderedRange().bottom).to.equal(30);

            grid.lastRenderedScrollLeft = 120;
            clock.tick(100);
            expect(grid.getRenderedRange().bottom).to.equal(40);
        });

        test("draws rows ahead again as soon as sideways movement turns vertical", () => {
            const { grid, slickGrid } = createFakeGrid();
            installFluentResultGridRenderer(slickGrid, () => undefined)!.releaseFirstDraw();
            grid.scrollLeft = 120;
            grid.render();

            grid.scrollTop = 24;
            grid.render();
            expect(grid.getRenderedRange().bottom).to.equal(40);
        });

        test("adds missing columns to the active row when it scrolls back into view", () => {
            const { grid, slickGrid } = createFakeGrid();
            installFluentResultGridRenderer(slickGrid, () => undefined)!.releaseFirstDraw();
            grid.cleanUpAndRenderCells.resetHistory();
            grid.activeRow = 5;
            grid.render();
            grid.topRow = 10;
            grid.render();
            expect(grid.cleanUpAndRenderCells).to.not.have.been.called;

            grid.topRow = 1000;
            grid.render();
            grid.topRow = 0;
            grid.render();
            grid.render();
            expect(grid.cleanUpAndRenderCells).to.have.been.calledOnce;
            expect(grid.cleanUpAndRenderCells.firstCall.args[0]).to.deep.equal({
                ...grid.getRenderedRange(),
                top: 5,
                bottom: 5,
            });
        });

        test("includes frozen columns and skips hidden ones", () => {
            const columns = [{}, {}, { hidden: true }, {}, {}, {}];
            const left = [0, 0, 100, 100, 200, 300];
            const right = [36, 100, 100, 200, 300, 400];

            expect(
                getCellsInRange(columns, left, right, 0, { leftPx: 100, rightPx: 250 }),
            ).to.deep.equal([0, 3, 4]);
            expect(
                getCellsInRange(columns, left, right, -1, { leftPx: 50, rightPx: 150 }),
            ).to.deep.equal([1, 3]);
        });
    });

    suite("column headers", () => {
        function createHeaders(widths: number[][]) {
            const { grid, slickGrid } = createFakeGrid();
            const options = grid.getOptions();
            grid.getOptions = () => ({ ...options, enableGridMenu: true });
            grid.columns = widths.flat().map((width, id) => ({ id, field: String(id), width }));
            grid._headers = widths.map((pane) => ({
                children: pane.map(() => ({ style: { width: "" } })),
            }));
            grid.headerColumnWidthDiff = 9;
            installFluentResultGridRenderer(slickGrid, () => undefined);
            grid.applyColumnHeaderWidths();
            return {
                grid,
                widths: grid._headers.map((header) => header.children.map((h) => h.style.width)),
            };
        }

        test("sizes every header without measuring any of them", () => {
            // The fake headers have no getBoundingClientRect(), so measuring one would throw.
            const { grid, widths } = createHeaders([[36], [100, 200, 150]]);
            expect(widths).to.deep.equal([["27px"], ["91px", "191px", "141px"]]);
            expect(grid.updateColumnCaches).to.have.been.calledOnce;
        });

        test("leaves room for the grid menu once the columns fill the grid", () => {
            const { widths } = createHeaders([[36], [500, 600]]);
            expect(widths).to.deep.equal([["25px"], ["491px", "589px"]]);
        });
    });

    suite("frame throttle", () => {
        const { requestAnimationFrame, cancelAnimationFrame } = globalThis;
        let frames: Map<number, () => void>;
        const paint = () => {
            const callbacks = Array.from(frames.values());
            frames.clear();
            callbacks.forEach((callback) => callback());
        };

        setup(() => {
            let id = 0;
            frames = new Map();
            globalThis.requestAnimationFrame = (callback) => {
                frames.set(++id, () => callback(0));
                return id;
            };
            globalThis.cancelAnimationFrame = (handle) => void frames.delete(handle);
        });

        teardown(() => {
            globalThis.requestAnimationFrame = requestAnimationFrame;
            globalThis.cancelAnimationFrame = cancelAnimationFrame;
        });

        test("draws once in every frame that scrolled", () => {
            const draw = sinon.stub();
            const throttle = createFrameThrottle(draw);
            throttle.enqueue();
            throttle.enqueue();
            paint();
            expect(draw).to.have.been.calledOnce;

            throttle.enqueue();
            paint();
            expect(draw).to.have.been.calledTwice;

            paint();
            expect(draw).to.have.been.calledTwice;
        });

        test("does not draw again when something else already did", () => {
            const draw = sinon.stub();
            const throttle = createFrameThrottle(draw);
            throttle.enqueue();
            throttle.dequeue();
            paint();
            expect(draw).not.to.have.been.called;
        });
    });

    suite("selection", () => {
        test("lists the rows of overlapping ranges once, in numeric order", () => {
            expect(
                getRowsInRanges([new SlickRange(8, 1, 11, 2), new SlickRange(9, 4, 10, 4)]),
            ).to.deep.equal([8, 9, 10, 11]);
        });

        test("works out selected rows on request", () => {
            const { grid, slickGrid, slickGridSelection } = createFakeGrid();
            installFluentResultGridRenderer(slickGrid, () => undefined);

            grid.handleSelectedRangesChanged(undefined, [new SlickRange(2, 1, 4, 3)]);

            expect(slickGridSelection).to.not.have.been.called;
            expect(grid.getSelectedRows()).to.deep.equal([2, 3, 4]);
        });

        test("leaves selection to SlickGrid when something listens for selected rows", () => {
            const { grid, slickGrid, slickGridSelection } = createFakeGrid();
            installFluentResultGridRenderer(slickGrid, () => undefined);
            grid.onSelectedRowsChanged.subscribe(() => undefined);

            grid.handleSelectedRangesChanged(undefined, [new SlickRange(2, 1, 4, 3)]);

            expect(slickGridSelection).to.have.been.calledOnce;
            expect(grid.getSelectedRows()).to.deep.equal(["from SlickGrid"]);
        });
    });

    suite("cell content", () => {
        const originalParser = globalThis.DOMParser;
        let formatters: typeof import("../../src/webviews/common/FluentResultGrid/internal/fluentResultGridFormatters");

        suiteSetup(async () => {
            // The formatters create an XML parser when they load, and there is no DOM here.
            globalThis.DOMParser = class {
                public parseFromString() {
                    return { getElementsByTagName: () => [] };
                }
            } as unknown as typeof DOMParser;
            formatters = await import(
                "../../src/webviews/common/FluentResultGrid/internal/fluentResultGridFormatters"
            );
        });

        suiteTeardown(() => {
            globalThis.DOMParser = originalParser;
        });

        const column = (overrides: Partial<IDbColumn> = {}) =>
            getFluentResultGridCellContentResolver(
                formatters.getFluentResultGridColumnFormatter({
                    columnName: "c",
                    ...overrides,
                } as IDbColumn),
            )!;

        test("shows text, line breaks and NULL as plain text", () => {
            const resolve = column();
            expect(resolve(0, cell("a\r\nb"))).to.deep.equal({
                text: "a↵b",
                isNull: false,
                needsElement: false,
            });
            expect(resolve(1, { displayValue: "NULL", isNull: true })).to.deep.equal({
                text: "NULL",
                isNull: true,
                needsElement: false,
            });
        });

        test("needs an element for XML and JSON", () => {
            expect(column({ isXml: true })(0, cell("<a/>")).needsElement).to.equal(true);
            expect(column()(0, cell('{"a":1}')).needsElement).to.equal(true);
        });

        test("parses only until it finds a document, and leaves plain text alone", () => {
            const parse = sinon.spy(JSON, "parse");
            try {
                const resolve = column();
                expect(resolve(0, cell("plain")).needsElement).to.equal(false);
                for (let row = 1; row < 50; row++) {
                    expect(resolve(row, cell('{"a":1}')).needsElement).to.equal(true);
                }
                expect(resolve(50, cell("plain")).needsElement).to.equal(false);
                expect(parse).to.have.been.calledOnce;
            } finally {
                parse.restore();
            }
        });

        test("finds the first document however many plain rows come before it", () => {
            const resolve = column();
            for (let row = 0; row < 200; row++) {
                expect(resolve(row, cell(`plain ${row}`)).needsElement).to.equal(false);
            }
            expect(resolve(200, cell(' {"a":1}')).needsElement).to.equal(true);
        });

        test("gives up on a column whose values only look like documents", () => {
            const parse = sinon.spy(JSON, "parse");
            try {
                const resolve = column();
                for (let row = 0; row < 200; row++) {
                    expect(resolve(row, cell(`[name ${row}]`)).needsElement).to.equal(false);
                }
                expect(parse.callCount).to.be.within(1, 20);
            } finally {
                parse.restore();
            }
        });

        test("shows NULL the same way in a column of links", () => {
            expect(
                column({ isJson: true })(0, { displayValue: "NULL", isNull: true }),
            ).to.deep.equal({ text: "NULL", isNull: true, needsElement: false });
        });
    });

    suite("row loading", () => {
        const originalRequest = globalThis.requestAnimationFrame;
        const originalCancel = globalThis.cancelAnimationFrame;

        setup(() => {
            globalThis.requestAnimationFrame = () => 1;
            globalThis.cancelAnimationFrame = () => undefined;
        });

        teardown(() => {
            globalThis.requestAnimationFrame = originalRequest;
            globalThis.cancelAnimationFrame = originalCancel;
        });

        function createView({ rowCount = 100_000 } = {}) {
            const pending: Array<{
                offset: number;
                count: number;
                finish: () => void;
                finishEmpty: () => void;
                fail: () => void;
            }> = [];
            const dataView = createFluentResultGridDataView({
                columnCount: 1,
                windowSize: 50,
                dataSource: {
                    kind: "windowed",
                    rowCount,
                    getRows: (offset, count) =>
                        new Promise<DbCellValue[][]>((resolve, reject) => {
                            pending.push({
                                offset,
                                count,
                                fail: () => reject(new Error("request failed")),
                                finishEmpty: () => resolve([]),
                                finish: () =>
                                    resolve(
                                        Array.from({ length: count }, (_value, index) => [
                                            cell(`row-${offset + index}`),
                                        ]),
                                    ),
                            });
                        }),
                },
            });
            const finishAll = async () => {
                pending.splice(0).forEach((request) => request.finish());
                await new Promise<void>((resolve) => setImmediate(resolve));
            };
            const failAll = async () => {
                pending.splice(0).forEach((request) => request.fail());
                await new Promise<void>((resolve) => setImmediate(resolve));
            };
            const finishAllEmpty = async () => {
                pending.splice(0).forEach((request) => request.finishEmpty());
                await new Promise<void>((resolve) => setImmediate(resolve));
            };
            return { dataView, pending, finishAll, finishAllEmpty, failAll };
        }

        test("reading rows for drawing never loads or discards any", async () => {
            const { dataView, pending, finishAll } = createView();
            dataView.setGrid(createFakeGrid().slickGrid);
            await finishAll();

            expect(dataView.getItem(5)["0"]).to.include({ displayValue: "row-5" });
            expect(dataView.getItem(50_000)["0"]).to.include({ displayValue: "" });
            expect(dataView.getItem(5)["0"]).to.include({ displayValue: "row-5" });
            expect(pending).to.deep.equal([]);
            dataView.dispose();
        });

        test("loads everything a tall grid draws, whatever the window size", async () => {
            const { dataView, finishAll } = createView();
            const { grid, slickGrid } = createFakeGrid({ rowsOnScreen: 90 });
            dataView.setGrid(slickGrid);
            await finishAll();

            for (let topRow = 0; topRow <= 900; topRow += 5) {
                grid.topRow = topRow;
                grid.onScroll.notify({});
                await finishAll();
                const { top, bottom } = grid.getRenderedRange();
                expect(
                    dataView.getLoadedRange(top, bottom - top + 1),
                    `at ${topRow}`,
                ).to.have.length(bottom - top + 1);
            }
            dataView.dispose();
        });

        test("loads every row on screen after a result that opened short has grown", async () => {
            const rowsOnScreen = 30;
            for (const rowCount of [40, 75, 90, 100, 130]) {
                const { dataView, finishAll } = createView({ rowCount });
                const { grid, slickGrid } = createFakeGrid({ rowsOnScreen });
                dataView.setGrid(slickGrid);
                await finishAll();
                dataView.setLength(5000);
                await finishAll();

                for (let topRow = 0; topRow <= 400; topRow += 3) {
                    grid.topRow = topRow;
                    grid.onScroll.notify({});
                    await finishAll();
                    expect(
                        dataView.getLoadedRange(topRow, rowsOnScreen),
                        `opened with ${rowCount} rows, at ${topRow}`,
                    ).to.have.length(rowsOnScreen);
                }
                dataView.dispose();
            }
        });

        test("a long drag loads where it ends instead of everything it passes", async () => {
            const { dataView, pending, finishAll } = createView();
            const { grid, slickGrid } = createFakeGrid();
            dataView.setGrid(slickGrid);
            await finishAll();

            for (let step = 1; step <= 40; step++) {
                grid.topRow = step * 1000;
                grid.onScroll.notify({});
            }
            expect(pending.length).to.be.lessThan(9);

            await finishAll();
            await finishAll();
            expect(dataView.getLoadedRange(40_000, 20)).to.have.length(20);
            dataView.dispose();
        });

        test("keeps loading when earlier requests never get an answer", async () => {
            const { dataView, pending, finishAll } = createView();
            const { grid, slickGrid } = createFakeGrid();
            dataView.setGrid(slickGrid);
            await finishAll();

            for (let step = 1; step <= 10; step++) {
                grid.topRow = step * 1000;
                grid.onScroll.notify({});
            }
            pending.length = 0;
            expect(dataView.getLoadedRange(10_000, 20)).to.deep.equal([]);

            clock.tick(DEFERRED_SCROLL_LOAD_TIMEOUT_MS);
            await finishAll();
            expect(dataView.getLoadedRange(10_000, 20)).to.have.length(20);
            dataView.dispose();
        });

        test("tries a failed request again without waiting for a scroll", async () => {
            const { dataView, finishAll, failAll } = createView();
            dataView.setGrid(createFakeGrid().slickGrid);
            await finishAll();

            dataView.refresh(0);
            await failAll();
            expect(dataView.getLoadedRange(0, 20)).to.deep.equal([]);

            clock.tick(LOAD_RETRY_DELAY_MS);
            await finishAll();
            expect(dataView.getLoadedRange(0, 20)).to.have.length(20);
            dataView.dispose();
        });

        test("tries again when a request is answered without its rows", async () => {
            const { dataView, finishAll, finishAllEmpty } = createView();
            dataView.setGrid(createFakeGrid().slickGrid);
            await finishAllEmpty();
            expect(dataView.getLoadedRange(0, 20)).to.deep.equal([]);

            clock.tick(LOAD_RETRY_DELAY_MS);
            await finishAll();
            expect(dataView.getLoadedRange(0, 20)).to.have.length(20);
            dataView.dispose();
        });

        test("gives up on a request that keeps failing, and stops when the grid closes", async () => {
            const { dataView, pending, failAll } = createView();
            dataView.setGrid(createFakeGrid().slickGrid);
            let attempts = 0;
            for (let step = 0; step < 20; step++) {
                attempts += pending.length > 0 ? 1 : 0;
                await failAll();
                clock.tick(LOAD_RETRY_DELAY_MS * 10);
            }
            expect(attempts).to.equal(4);

            dataView.refresh(0);
            dataView.dispose();
            await failAll();
            clock.tick(LOAD_RETRY_DELAY_MS * 10);
            expect(pending).to.deep.equal([]);
        });

        test("keeps drawn rows when rows are only added at the end", () => {
            const { dataView } = createView();
            const { grid, slickGrid } = createFakeGrid();
            const invalidateAllRows = grid.invalidateAllRows;
            dataView.setGrid(slickGrid);
            // What SlickgridReact does.
            dataView.onRowCountChanged.subscribe(() => grid.invalidateAllRows());
            invalidateAllRows.resetHistory();

            dataView.setLength(150_000);
            expect(invalidateAllRows).to.not.have.been.called;

            dataView.setLength(90_000);
            expect(invalidateAllRows).to.have.been.called;
            invalidateAllRows.resetHistory();

            dataView.setLength(95_000, true);
            expect(invalidateAllRows).to.have.been.called;
            dataView.dispose();
        });

        test("keeps drawn rows when their values arrive", async () => {
            const { dataView, finishAll } = createView();
            const { grid, slickGrid } = createFakeGrid();
            dataView.setGrid(slickGrid);
            await finishAll();

            expect(grid.invalidateRows).to.not.have.been.called;
            dataView.dispose();
        });
    });
});
