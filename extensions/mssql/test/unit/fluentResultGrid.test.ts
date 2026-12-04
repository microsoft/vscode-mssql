/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as chai from "chai";
import * as sinon from "sinon";
import sinonChai from "sinon-chai";
import {
    SortProperties,
    type ColumnFilterMap,
    type DbCellValue,
    type IDbColumn,
} from "../../src/sharedInterfaces/queryResult";
import { FluentResultGridCommand } from "../../src/webviews/common/FluentResultGrid/types/fluentResultGridCommandIds";
import type { FluentResultGridKeyBindingMap } from "../../src/webviews/common/FluentResultGrid/types/fluentResultGridCommands";
import {
    applyFluentResultGridTransformsToSourceRows,
    getFluentResultGridRowsForFilterMenu,
    normalizeFluentResultGridSelectedFilterValues,
} from "../../src/webviews/common/FluentResultGrid/internal/fluentResultGridTransforms";
import {
    applyFluentResultGridColumnWidths,
    FLUENT_RESULT_GRID_DEFAULT_FROZEN_COLUMN_INDEX,
    areFluentResultGridColumnLayoutsEqual,
    getFluentResultGridCurrentViewState,
    getFluentResultGridInitialFrozenColumnIndex,
    getFluentResultGridStateForEmit,
    normalizeFluentResultGridFrozenColumnIndex,
    shouldApplyFluentResultGridFrozenOptions,
    restoreFluentResultGridColumnWidths,
    restoreFluentResultGridVerticalScrollPosition,
    stabilizeFluentResultGridColumnInfo,
} from "../../src/webviews/common/FluentResultGrid/internal/fluentResultGridState";
import { isFluentResultGridHostCommand } from "../../src/webviews/common/FluentResultGrid/internal/fluentResultGridCommandUtils";
import { shouldRevealFluentResultGridActiveCell } from "../../src/webviews/common/FluentResultGrid/internal/fluentResultGridKeyboardController";
import {
    getFluentResultGridKeyboardAction,
    fluentResultGridEventMatchesShortcut,
    isFluentResultGridMetaOrCtrlKeyPressed,
    type FluentResultGridKeyboardShortcutEvent,
} from "../../src/webviews/common/FluentResultGrid/internal/fluentResultGridKeyboard";
import type { SourceRow } from "../../src/webviews/common/FluentResultGrid/internal/fluentResultGridControllerTypes";
import {
    isFluentResultGridResizeHandleEvent,
    updateFluentResultGridHeaderButtonState,
    updateFluentResultGridHeaderButtonStates,
} from "../../src/webviews/common/FluentResultGrid/internal/fluentResultGridHeaderController";
import {
    activateFluentResultGridCellWithoutChangingSelection,
    clearFluentResultGridSelection,
    convertDisplayedSelectionRowsToActual,
    countFluentResultGridSelectedRows,
    getDisplayedFluentResultGridSelectionForCopy,
    getFirstVisibleCellInFluentResultGridRange,
    getFluentResultGridDataColumnIndex,
    getFluentResultGridKeyboardExpansion,
    getFluentResultGridRangesAfterHeaderClick,
    getFluentResultGridRangesForVisibleColumns,
    getFluentResultGridRowEdgeCell,
    getFluentResultGridRowNumberClickSelection,
    getFluentResultGridDataSelectionsFromRanges,
    getFluentResultGridSelectionSummaryPayload,
    getFluentResultGridSelectionForSave,
    getFluentResultGridSlickRangesFromDataSelections,
    handleFluentResultGridRowDoubleClick,
    insertFluentResultGridSelectionRange,
    isFluentResultGridAllCellsSelected,
    isFluentResultGridSingleColumnSelection,
    setFluentResultGridSelection,
} from "../../src/webviews/common/FluentResultGrid/internal/fluentResultGridSelection";
import { SlickEvent, SlickEventData, SlickRange } from "@slickgrid-universal/common";
import type { SlickGrid } from "slickgrid-react";
import { resolveFluentResultGridColumnWindow } from "../../src/webviews/common/FluentResultGrid/internal/fluentResultGridColumnWindow";
import {
    createFluentResultGridDataRow,
    createFluentResultGridDataView,
} from "../../src/webviews/common/FluentResultGrid/internal/fluentResultGridDataView";
import {
    FLUENT_RESULT_GRID_ROW_NUMBER_COLUMN_ID,
    FLUENT_RESULT_GRID_ROW_NUMBER_COLUMN_WIDTH,
} from "../../src/webviews/common/FluentResultGrid/internal/fluentResultGridConstants";
import {
    createFluentResultGridRowNumberColumn,
    getFluentResultGridRowNumberContent,
} from "../../src/webviews/common/FluentResultGrid/internal/fluentResultGridRowNumber";
import {
    autoSizeFluentResultGridColumnByContent,
    getFluentResultGridColumnResizeDoubleClickTarget,
} from "../../src/webviews/common/FluentResultGrid/internal/fluentResultGridColumnAutosize";
import { FluentResultGridSelectionModel } from "../../src/webviews/common/FluentResultGrid/internal/fluentResultGridSelectionModel";
import { dispatchFluentResultGridSelectionChange } from "../../src/webviews/common/FluentResultGrid/internal/fluentResultGridSlickLifecycle";

chai.use(sinonChai);
const { expect } = chai;

function cell(value: string | null): DbCellValue {
    return {
        displayValue: value ?? "",
        isNull: value === null,
    };
}

function column(columnName: string): IDbColumn {
    return {
        baseCatalogName: "database",
        baseColumnName: columnName,
        baseSchemaName: "dbo",
        baseServerName: "server",
        baseTableName: "table",
        columnName,
        dataType: "varchar",
        dataTypeName: "varchar",
        udtAssemblyQualifiedName: "",
    };
}

function keyboardEvent(
    overrides: Partial<FluentResultGridKeyboardShortcutEvent>,
): FluentResultGridKeyboardShortcutEvent {
    return {
        altKey: false,
        code: "",
        ctrlKey: false,
        key: "",
        metaKey: false,
        shiftKey: false,
        ...overrides,
    };
}

function selectionColumns(
    sourceColumnIndexes: readonly number[],
    options?: { hiddenSourceColumns?: readonly number[]; showRowNumberColumn?: boolean },
) {
    const hiddenSourceColumns = new Set(options?.hiddenSourceColumns ?? []);
    const dataColumns = sourceColumnIndexes.map((sourceColumnIndex) => ({
        id: sourceColumnIndex.toString(),
        field: sourceColumnIndex.toString(),
        hidden: hiddenSourceColumns.has(sourceColumnIndex),
    }));

    return options?.showRowNumberColumn === false
        ? dataColumns
        : [
              {
                  id: FLUENT_RESULT_GRID_ROW_NUMBER_COLUMN_ID,
                  field: "_rowNumber",
                  hidden: false,
              },
              ...dataColumns,
          ];
}

class TestableFluentResultGridSelectionModel extends FluentResultGridSelectionModel {
    public setGridForTest(grid: SlickGrid): void {
        this._grid = grid;
    }

    public handleClickForTest(eventData: SlickEventData): boolean | void {
        return this.handleClick(eventData);
    }
}

suite("Fluent Result Grid", () => {
    let sandbox: sinon.SinonSandbox;

    setup(() => {
        sandbox = sinon.createSandbox();
    });

    teardown(() => {
        sandbox.restore();
    });

    test("preserves host document language metadata in materialized cells", () => {
        const row = createFluentResultGridDataRow(
            [{ displayValue: "{ preview…", isNull: false, languageId: "json" }],
            7,
            1,
        );
        expect(row["0"]).to.include({ rowId: 7, languageId: "json" });
    });

    suite("column windows", () => {
        const wideColumns = [
            { field: "_row", width: 48 },
            ...Array.from({ length: 300 }, (_value, index) => ({
                field: index.toString(),
                width: 100,
            })),
        ];

        test("projects the visible source columns with a reusable overscan band", () => {
            const first = resolveFluentResultGridColumnWindow({
                columns: wideColumns,
                sourceColumnCount: 300,
                viewport: { leftPx: 0, rightPx: 648 },
                options: { minimumColumnCount: 64, overscanColumnCount: 8 },
            });
            expect(first).to.deep.equal({ start: 0, count: 14 });

            const reused = resolveFluentResultGridColumnWindow({
                columns: wideColumns,
                sourceColumnCount: 300,
                viewport: { leftPx: 400, rightPx: 700 },
                options: { minimumColumnCount: 64, overscanColumnCount: 8 },
                currentWindow: first,
            });
            expect(reused).to.equal(first);

            const end = resolveFluentResultGridColumnWindow({
                columns: wideColumns,
                sourceColumnCount: 300,
                viewport: { leftPx: 29_448, rightPx: 30_048 },
                options: { minimumColumnCount: 64, overscanColumnCount: 8 },
                currentWindow: first,
            });
            expect(end).to.deep.equal({ start: 286, count: 14 });
        });

        test("falls back to full rows when frozen or active dependencies span the schema", () => {
            expect(
                resolveFluentResultGridColumnWindow({
                    columns: wideColumns,
                    sourceColumnCount: 300,
                    viewport: { leftPx: 29_448, rightPx: 30_048 },
                    frozenColumnIndex: 1,
                    options: { minimumColumnCount: 64, overscanColumnCount: 8 },
                }),
            ).to.equal(undefined);

            expect(
                resolveFluentResultGridColumnWindow({
                    columns: wideColumns,
                    sourceColumnCount: 300,
                    viewport: { leftPx: 0, rightPx: 648 },
                    activeCellIndex: 300,
                    options: { minimumColumnCount: 64, overscanColumnCount: 8 },
                }),
            ).to.equal(undefined);
        });

        test("keeps narrow schemas on the full-row path", () => {
            expect(
                resolveFluentResultGridColumnWindow({
                    columns: wideColumns.slice(0, 33),
                    sourceColumnCount: 32,
                    viewport: { leftPx: 0, rightPx: 648 },
                    options: { minimumColumnCount: 64 },
                }),
            ).to.equal(undefined);
        });

        test("uses projection only for viewport reads and preserves full-row reads", async () => {
            const testGlobal = globalThis as unknown as {
                requestAnimationFrame?: (callback: FrameRequestCallback) => number;
                cancelAnimationFrame?: (handle: number) => void;
            };
            const previousRequestAnimationFrame = testGlobal.requestAnimationFrame;
            const previousCancelAnimationFrame = testGlobal.cancelAnimationFrame;
            testGlobal.requestAnimationFrame = () => 1;
            testGlobal.cancelAnimationFrame = () => undefined;
            const requests: Array<{
                offset: number;
                count: number;
                start?: number;
                columns?: number;
                purpose?: "viewport" | "authoritative";
            }> = [];
            const dataView = createFluentResultGridDataView({
                columnCount: 300,
                windowSize: 10,
                dataSource: {
                    kind: "windowed",
                    rowCount: 100,
                    columnWindowing: { minimumColumnCount: 64, overscanColumnCount: 8 },
                    getRows: (offset, count, columnWindow, readPurpose) => {
                        requests.push({
                            offset,
                            count,
                            start: columnWindow?.start,
                            columns: columnWindow?.count,
                            purpose: readPurpose,
                        });
                        return Array.from({ length: count }, () => []);
                    },
                },
            });
            dataView.setLength(100, true);
            dataView.refresh(0);
            // SlickGrid probes rows synchronously in its constructor, before
            // the data view receives the grid and can resolve column pixels.
            expect(dataView.getItem(0)).to.not.equal(undefined);
            expect(requests).to.deep.equal([]);
            let viewport = { top: 0, bottom: 5, leftPx: 0, rightPx: 648 };
            const grid = {
                onViewportChanged: new SlickEvent(),
                onScroll: new SlickEvent(),
                onColumnsResized: new SlickEvent(),
                onColumnsReordered: new SlickEvent(),
                getViewport: () => viewport,
                getColumns: () => wideColumns,
                getOptions: () => ({ frozenColumn: -1 }),
                getActiveCell: () => undefined,
                invalidateAllRows: () => undefined,
                invalidateRows: () => undefined,
                updateRowCount: () => undefined,
                render: () => undefined,
            } as unknown as SlickGrid;

            dataView.setGrid(grid);
            await Promise.resolve();
            expect(requests.length).to.be.greaterThan(0);
            expect(
                requests.every(
                    (request) =>
                        request.start === 0 &&
                        request.columns === 14 &&
                        request.purpose === "viewport",
                ),
            ).to.equal(true);

            dataView.setLength(100, true);
            dataView.refresh(0);
            await Promise.resolve();
            expect(
                requests.every(
                    (request) => request.start !== undefined && request.purpose === "viewport",
                ),
            ).to.equal(true);

            viewport = { top: 0, bottom: 5, leftPx: 29_448, rightPx: 30_048 };
            dataView.ensureViewportLoaded();
            await Promise.resolve();
            expect(
                requests.some((request) => request.start === 286 && request.columns === 14),
            ).to.equal(true);

            await dataView.getRangeAsync(0, 1);
            expect(requests.at(-1)).to.deep.equal({
                offset: 0,
                count: 1,
                start: undefined,
                columns: undefined,
                purpose: "authoritative",
            });
            dataView.dispose();
            if (previousRequestAnimationFrame) {
                testGlobal.requestAnimationFrame = previousRequestAnimationFrame;
            } else {
                delete testGlobal.requestAnimationFrame;
            }
            if (previousCancelAnimationFrame) {
                testGlobal.cancelAnimationFrame = previousCancelAnimationFrame;
            } else {
                delete testGlobal.cancelAnimationFrame;
            }
        });

        test("fetches only the appended suffix when a streaming viewport grows", async () => {
            const requests: Array<{ offset: number; count: number }> = [];
            const dataView = createFluentResultGridDataView({
                columnCount: 1,
                windowSize: 50,
                dataSource: {
                    kind: "windowed",
                    rowCount: 1,
                    getRows: (offset, count) => {
                        requests.push({ offset, count });
                        return Array.from({ length: count }, (_value, index) => [
                            cell(`row-${offset + index}`),
                        ]);
                    },
                },
            });

            dataView.refresh(0);
            await new Promise<void>((resolve) => setImmediate(resolve));
            expect(requests).to.deep.equal([{ offset: 0, count: 1 }]);

            dataView.setLength(2);
            dataView.getItem(1);
            await new Promise<void>((resolve) => setImmediate(resolve));
            expect(requests).to.deep.equal([
                { offset: 0, count: 1 },
                { offset: 1, count: 1 },
            ]);
            expect(dataView.getLoadedRange(0, 2).map((row) => row.id)).to.deep.equal([0, 1]);

            // A real identity reset still invalidates and reloads the full
            // current window; suffix reuse is only for immutable growth.
            dataView.setLength(2, true);
            dataView.refresh(0);
            await new Promise<void>((resolve) => setImmediate(resolve));
            expect(requests.at(-1)).to.deep.equal({ offset: 0, count: 2 });
            dataView.dispose();
        });

        test("streaming row growth defers updateRowCount while the viewport scrolls", async () => {
            // SlickGrid's updateRowCount() reaches scrollTo(), which writes
            // the viewport scrollTop when the page/offset mapping shifts —
            // mid-drag that teleports the scrollbar thumb (block jumps,
            // sometimes against the drag direction). Streaming growth must
            // wait for a scroll-quiet window.
            const testGlobal = globalThis as unknown as Record<string, unknown>;
            const previousRequestAnimationFrame = testGlobal.requestAnimationFrame;
            const previousCancelAnimationFrame = testGlobal.cancelAnimationFrame;
            testGlobal.requestAnimationFrame = () => 1;
            testGlobal.cancelAnimationFrame = () => undefined;
            let updateRowCountCalls = 0;
            const dataView = createFluentResultGridDataView({
                columnCount: 1,
                dataSource: {
                    kind: "windowed",
                    rowCount: 1,
                    getRows: (offset, count) =>
                        Array.from({ length: count }, (_value, index) => [
                            cell(`row-${offset + index}`),
                        ]),
                },
            });
            const onScroll = new SlickEvent();
            const grid = {
                onViewportChanged: new SlickEvent(),
                onScroll,
                onColumnsResized: new SlickEvent(),
                onColumnsReordered: new SlickEvent(),
                getViewport: () => ({ top: 0, bottom: 5, leftPx: 0, rightPx: 100 }),
                getColumns: () => [],
                getOptions: () => ({ frozenColumn: -1 }),
                getActiveCell: () => undefined,
                invalidateAllRows: () => undefined,
                invalidateRows: () => undefined,
                updateRowCount: () => {
                    updateRowCountCalls++;
                },
                render: () => undefined,
            } as unknown as SlickGrid;
            dataView.setGrid(grid);

            // Quiet viewport: row growth relayouts immediately.
            dataView.setLength(5);
            expect(updateRowCountCalls).to.equal(1);

            // Scrolling viewport: growth arriving mid-scroll is deferred…
            onScroll.notify({} as never);
            dataView.setLength(10);
            expect(updateRowCountCalls).to.equal(1);

            // …and flushes once the viewport has been quiet long enough.
            await new Promise<void>((resolve) => setTimeout(resolve, 450));
            expect(updateRowCountCalls).to.equal(2);
            dataView.dispose();
            if (previousRequestAnimationFrame) {
                testGlobal.requestAnimationFrame = previousRequestAnimationFrame;
            } else {
                delete testGlobal.requestAnimationFrame;
            }
            if (previousCancelAnimationFrame) {
                testGlobal.cancelAnimationFrame = previousCancelAnimationFrame;
            } else {
                delete testGlobal.cancelAnimationFrame;
            }
        });

        test("retries an incomplete window instead of treating placeholders as loaded", async () => {
            let requests = 0;
            const dataView = createFluentResultGridDataView({
                columnCount: 1,
                dataSource: {
                    kind: "windowed",
                    rowCount: 1,
                    getRows: () => {
                        requests++;
                        return requests === 1 ? [] : [[cell("recovered")]];
                    },
                },
            });

            dataView.refresh(0);
            await new Promise<void>((resolve) => setImmediate(resolve));
            expect(dataView.getLoadedRange(0, 1)).to.deep.equal([]);

            dataView.getItem(0);
            await new Promise<void>((resolve) => setImmediate(resolve));
            expect(requests).to.equal(2);
            expect(dataView.getLoadedRange(0, 1)).to.have.length(1);
            dataView.dispose();
        });
    });

    suite("header state", () => {
        test("updates only the supplied header's filter and sort buttons", () => {
            const filterClasses = new Set<string>();
            const sortClasses = new Set<string>(["sorted-desc"]);
            const classList = (classes: Set<string>) =>
                ({
                    add: (...tokens: string[]) => tokens.forEach((token) => classes.add(token)),
                    remove: (...tokens: string[]) =>
                        tokens.forEach((token) => classes.delete(token)),
                    toggle: (token: string, force?: boolean) => {
                        const enabled = force ?? !classes.has(token);
                        if (enabled) {
                            classes.add(token);
                        } else {
                            classes.delete(token);
                        }
                        return enabled;
                    },
                }) as DOMTokenList;
            const filterButton = { classList: classList(filterClasses) } as HTMLButtonElement;
            const sortButton = { classList: classList(sortClasses) } as HTMLButtonElement;
            const headerNode = {
                setAttribute: (_name: string, _value: string) => undefined,
                querySelector: (selector: string) =>
                    selector === ".slick-header-filterbutton" ? filterButton : sortButton,
            } as unknown as HTMLElement;

            updateFluentResultGridHeaderButtonState({
                headerNode,
                columnId: "299",
                filters: {
                    "299": { columnDef: "299", filterValues: ["active"] },
                },
                sort: { columnId: "299", direction: SortProperties.ASC },
            });

            expect([...filterClasses]).to.deep.equal(["filtered"]);
            expect([...sortClasses]).to.deep.equal(["sorted-asc"]);
        });
    });

    suite("columns", () => {
        test("allows the row number column to be widened", () => {
            const rowNumberColumn = createFluentResultGridRowNumberColumn();

            expect(rowNumberColumn, "row-number column").to.exist;
            expect(rowNumberColumn).to.include({
                width: FLUENT_RESULT_GRID_ROW_NUMBER_COLUMN_WIDTH,
                minWidth: FLUENT_RESULT_GRID_ROW_NUMBER_COLUMN_WIDTH,
                resizable: true,
            });
            expect(rowNumberColumn).to.not.have.property("maxWidth");
        });

        test("shows the full row number in a tooltip", () => {
            const content = getFluentResultGridRowNumberContent("10000");

            expect(content.textContent).to.equal("10000");
            expect(content.title).to.equal("10000");
        });

        test("does not turn a resize-handle click into a header selection", () => {
            const resizeHandle = {};
            const closest = sandbox.stub();
            closest.withArgs(".slick-resizable-handle").returns(resizeHandle);

            expect(
                isFluentResultGridResizeHandleEvent({
                    target: { closest },
                } as unknown as MouseEvent),
            ).to.equal(true);
            expect(
                isFluentResultGridResizeHandleEvent({
                    target: { closest: sandbox.stub().returns(null) },
                } as unknown as MouseEvent),
            ).to.equal(false);
            expect(isFluentResultGridResizeHandleEvent(undefined)).to.equal(false);
        });

        test("publishes sort and filter state on data column headers", () => {
            function createHeader() {
                const attributes = new Map<string, string>();
                const sortClasses = new Set<string>();
                const filterClasses = new Set<string>();
                const classList = (classes: Set<string>) => ({
                    add: (...tokens: string[]) => tokens.forEach((token) => classes.add(token)),
                    remove: (...tokens: string[]) =>
                        tokens.forEach((token) => classes.delete(token)),
                    toggle: (token: string, force?: boolean) => {
                        if (force ?? !classes.has(token)) {
                            classes.add(token);
                            return true;
                        }
                        classes.delete(token);
                        return false;
                    },
                });
                const node = {
                    querySelector: (selector: string) => ({
                        classList: classList(
                            selector === ".slick-header-sortbutton" ? sortClasses : filterClasses,
                        ),
                    }),
                    setAttribute: (name: string, value: string) => attributes.set(name, value),
                } as unknown as HTMLElement;
                return { attributes, filterClasses, node, sortClasses };
            }

            const headers = [createHeader(), createHeader()];

            const grid = {
                getColumns: sandbox
                    .stub()
                    .returns([
                        { id: FLUENT_RESULT_GRID_ROW_NUMBER_COLUMN_ID },
                        { id: "0" },
                        { id: "1" },
                    ]),
                getColumnIndex: sandbox
                    .stub()
                    .callsFake((columnId: string) => (columnId === "0" ? 1 : 2)),
                getHeaderColumn: sandbox
                    .stub()
                    .callsFake((columnIndex: number) => headers[columnIndex - 1].node),
            } as unknown as SlickGrid;

            updateFluentResultGridHeaderButtonStates({
                grid,
                filters: { "0": { columnDef: "0", filterValues: ["red"] } },
                sort: { columnId: "0", direction: SortProperties.ASC },
            });

            expect(headers[0].attributes.get("data-sort-direction")).to.equal("asc");
            expect(headers[0].attributes.get("data-filtered")).to.equal("true");
            expect(headers[0].sortClasses).to.contain("sorted-asc");
            expect(headers[0].filterClasses).to.contain("filtered");
            expect(headers[1].attributes.get("data-sort-direction")).to.equal("none");
            expect(headers[1].attributes.get("data-filtered")).to.equal("false");

            updateFluentResultGridHeaderButtonStates({
                grid,
                filters: {},
                sort: { columnId: "1", direction: SortProperties.DESC },
            });

            expect(headers[0].attributes.get("data-sort-direction")).to.equal("none");
            expect(headers[0].attributes.get("data-filtered")).to.equal("false");
            expect(headers[1].attributes.get("data-sort-direction")).to.equal("desc");
            expect(headers[1].sortClasses).to.contain("sorted-desc");
        });

        test("retains column definitions when a result update contains the same schema", () => {
            const first = stabilizeFluentResultGridColumnInfo(undefined, [column("name")]);
            const repeatedSchema = stabilizeFluentResultGridColumnInfo(first, [column("name")]);
            const changedSchema = stabilizeFluentResultGridColumnInfo(first, [column("new_name")]);

            expect(repeatedSchema).to.equal(first);
            expect(repeatedSchema.value).to.equal(first.value);
            expect(changedSchema).to.not.equal(first);
            expect(changedSchema.value).to.not.equal(first.value);
        });
    });

    suite("data view", () => {
        test("reuses loaded or in-flight windows until a reload is explicitly requested", async () => {
            const getRows = sandbox
                .stub()
                .callsFake(async (offset: number, count: number) =>
                    Array.from({ length: count }, (_value, index) => [
                        cell((offset + index).toString()),
                    ]),
                );
            const dataView = createFluentResultGridDataView({
                dataSource: {
                    kind: "windowed",
                    rowCount: 100,
                    getRows,
                },
                columnCount: 1,
                windowSize: 50,
            });

            dataView.getItem(0);
            expect(getRows).to.have.callCount(2);

            dataView.setLength(101, false);
            dataView.getItem(0);
            expect(getRows).to.have.callCount(2);

            await Promise.resolve();
            await Promise.resolve();
            dataView.setLength(102, false);
            dataView.getItem(0);
            expect(getRows).to.have.callCount(2);

            dataView.refresh(0);
            expect(getRows).to.have.callCount(4);
            dataView.dispose();
        });

        const incompleteResponses: Array<{
            name: string;
            response: DbCellValue[][] | Error | undefined;
        }> = [
            { name: "an empty response", response: [] },
            { name: "a partial response", response: [[cell("partial")]] },
            { name: "a malformed response", response: undefined },
            { name: "a rejected request", response: new Error("load failed") },
        ];

        for (const { name, response } of incompleteResponses) {
            test(`retries an unchanged window through getItem after ${name}`, async () => {
                let firstWindowRequestCount = 0;
                const getRows = sandbox.stub().callsFake(async (offset: number, count: number) => {
                    if (offset === 0 && firstWindowRequestCount++ === 0) {
                        if (response instanceof Error) {
                            throw response;
                        }

                        return response as DbCellValue[][];
                    }

                    return Array.from({ length: count }, (_value, index) => [
                        cell((offset + index).toString()),
                    ]);
                });
                const dataView = createFluentResultGridDataView({
                    dataSource: {
                        kind: "windowed",
                        rowCount: 100,
                        getRows,
                    },
                    columnCount: 1,
                    windowSize: 50,
                });

                dataView.getItem(0);
                expect(getRows).to.have.callCount(2);

                await Promise.resolve();
                await Promise.resolve();
                dataView.getItem(0);
                expect(getRows).to.have.callCount(3);

                await Promise.resolve();
                await Promise.resolve();
                const loadedRow = dataView.getItem(0);
                expect(getRows).to.have.callCount(3);
                expect(loadedRow["0"]).to.include({ displayValue: "0" });
                dataView.dispose();
            });
        }
    });

    suite("transforms", () => {
        test("preserves row IDs while filtering and sorting source rows", () => {
            const rows: SourceRow[] = [
                { rowId: 3, cells: [cell("keep"), cell("2")] },
                { rowId: 1, cells: [cell("drop"), cell("1")] },
                { rowId: 2, cells: [cell("keep"), cell("1")] },
            ];
            const filters: ColumnFilterMap = {
                "0": {
                    columnDef: "0",
                    filterValues: ["keep"],
                },
            };

            const result = applyFluentResultGridTransformsToSourceRows({
                rows,
                filters,
                sort: { columnId: "1", direction: SortProperties.ASC },
            });

            expect(result.map((row) => row.rowId)).to.deep.equal([2, 3]);
        });

        test("sorts nulls, numbers, blanks, and strings with existing ordering", () => {
            const rows: SourceRow[] = [
                { rowId: 10, cells: [cell("10")] },
                { rowId: 2, cells: [cell("2")] },
                { rowId: 30, cells: [cell("abc")] },
                { rowId: 0, cells: [cell(null)] },
                { rowId: 40, cells: [cell("")] },
            ];

            const result = applyFluentResultGridTransformsToSourceRows({
                rows,
                filters: {},
                sort: { columnId: "0", direction: SortProperties.ASC },
            });

            expect(result.map((row) => row.rowId)).to.deep.equal([0, 2, 10, 40, 30]);
        });

        test("normalizes all selected filter values to no active filter", () => {
            const result = normalizeFluentResultGridSelectedFilterValues(
                ["a", "b"],
                [{ value: "a" }, { value: "b" }],
            );

            expect(result).to.deep.equal([]);
        });

        test("narrows filter-menu rows by other filters but ignores the menu's own filter", () => {
            const rows: SourceRow[] = [
                { rowId: 0, cells: [cell("red"), cell("north")] },
                { rowId: 1, cells: [cell("blue"), cell("north")] },
                { rowId: 2, cells: [cell("red"), cell("south")] },
                { rowId: 3, cells: [cell("blue"), cell("south")] },
            ];
            const filters: ColumnFilterMap = {
                "0": { columnDef: "0", filterValues: ["red"] },
                "1": { columnDef: "1", filterValues: ["north"] },
            };

            expect(
                getFluentResultGridRowsForFilterMenu({ rows, filters, columnId: "0" }).map(
                    (row) => row.rowId,
                ),
                "color menu keeps both colors that survive the region filter",
            ).to.deep.equal([0, 1]);
            expect(
                getFluentResultGridRowsForFilterMenu({ rows, filters, columnId: "1" }).map(
                    (row) => row.rowId,
                ),
                "region menu keeps both regions that survive the color filter",
            ).to.deep.equal([0, 2]);
        });
    });

    suite("column autosize", () => {
        test("resolves the clicked column and grid from SlickGrid's resize event", () => {
            const grid = {} as SlickGrid;

            expect(
                getFluentResultGridColumnResizeDoubleClickTarget({
                    args: { grid, triggeredByColumn: "0" },
                }),
            ).to.deep.equal({ grid, columnId: "0" });
            expect(
                getFluentResultGridColumnResizeDoubleClickTarget({
                    args: { triggeredByColumn: "0" },
                }),
            ).to.be.undefined;
        });

        test("measures fetched rows, preserves concurrent column changes, and publishes growth", async () => {
            let currentColumns = [
                { id: "rowNumbers", field: "rowNumbers", width: 36 },
                { id: "target", field: "0", name: "Target", width: 70 },
                { id: "other", field: "1", name: "Other", width: 120 },
            ];
            const onColumnsResized = new SlickEvent();
            const notify = sandbox.stub(onColumnsResized, "notify");
            const setColumns = sandbox.stub().callsFake((columns) => {
                currentColumns = columns;
            });
            const invalidate = sandbox.stub();
            const grid = {
                getColumns: sandbox.stub().callsFake(() => currentColumns),
                setColumns,
                invalidate,
                onColumnsResized,
            } as unknown as SlickGrid;
            let resolveRows!: (rows: Array<Record<string, string>>) => void;
            const getSampleRows = sandbox.stub().returns(
                new Promise<Array<Record<string, string>>>((resolve) => {
                    resolveRows = resolve;
                }),
            );

            const resize = autoSizeFluentResultGridColumnByContent({
                grid,
                columnId: "target",
                getSampleRows,
                getCellText: (row, columnDataIndex) => row[columnDataIndex.toString()],
                measureText: (text) => text.length * 10,
            });
            currentColumns = [
                { id: "rowNumbers", field: "rowNumbers", width: 36 },
                { id: "other", field: "1", name: "Other", width: 222 },
                { id: "target", field: "0", name: "Target", width: 80 },
            ];
            resolveRows([{ "0": "abcdefghij" }]);
            await resize;

            expect(getSampleRows).to.have.been.called;
            expect(setColumns).to.have.been.called;
            expect(currentColumns).to.deep.equal([
                { id: "rowNumbers", field: "rowNumbers", width: 36 },
                { id: "other", field: "1", name: "Other", width: 222 },
                { id: "target", field: "0", name: "Target", width: 121 },
            ]);
            expect(invalidate).to.have.been.called;
            expect(notify).to.have.been.calledWithMatch({
                grid,
                triggeredByColumn: "target",
            });
        });

        test("shrinks a widened column to its fitted content width", async () => {
            let columns = [
                { id: "rowNumbers", field: "rowNumbers", width: 36 },
                { id: "target", field: "0", name: "Target", width: 300 },
            ];
            const onColumnsResized = new SlickEvent();
            const notify = sandbox.stub(onColumnsResized, "notify");
            const setColumns = sandbox.stub().callsFake((resizedColumns) => {
                columns = resizedColumns;
            });
            const invalidate = sandbox.stub();
            const grid = {
                getColumns: sandbox.stub().callsFake(() => columns),
                setColumns,
                invalidate,
                onColumnsResized,
            } as unknown as SlickGrid;

            await autoSizeFluentResultGridColumnByContent({
                grid,
                columnId: "target",
                getSampleRows: sandbox.stub().resolves([{ "0": "short" }]),
                getCellText: (row, columnDataIndex) => row[columnDataIndex.toString()],
                measureText: (text) => text.length * 10,
            });

            expect(setColumns).to.have.been.calledOnce;
            expect(columns[1].width).to.equal(116);
            expect(invalidate).to.have.been.calledOnce;
            expect(notify).to.have.been.calledWithMatch({
                grid,
                triggeredByColumn: "target",
            });
        });
    });

    suite("state helpers", () => {
        test("counts large overlapping row selections without row expansion", () => {
            expect(
                countFluentResultGridSelectedRows([
                    { fromRow: 0, toRow: 99_999_999, fromCell: 0, toCell: 0 },
                    { fromRow: 25, toRow: 50, fromCell: 3, toCell: 5 },
                    { fromRow: 100_000_001, toRow: 100_000_005, fromCell: 1, toCell: 1 },
                    { fromRow: 100_000_000, toRow: 100_000_000, fromCell: 2, toCell: 2 },
                    { fromRow: 9, toRow: 8, fromCell: 0, toCell: 0 },
                ]),
            ).to.equal(100_000_006);
        });

        test("recognizes an already-restored full-grid selection", () => {
            expect(
                isFluentResultGridAllCellsSelected([new SlickRange(0, 1, 99_999, 4)], 100_000, 5),
            ).to.equal(true);
            expect(
                isFluentResultGridAllCellsSelected([new SlickRange(0, 1, 99_998, 4)], 100_000, 5),
            ).to.equal(false);
            expect(isFluentResultGridAllCellsSelected([], 100_000, 5)).to.equal(false);
        });

        test("applies autosize widths without replacing column identities", () => {
            const columns = [
                { id: "0", width: 100 },
                { id: "1", width: 100, rerenderOnResize: true },
                { id: "2", width: 80 },
            ] as unknown as Parameters<typeof applyFluentResultGridColumnWidths>[0];

            expect(applyFluentResultGridColumnWidths(columns, [100, 140, 90])).to.deep.equal({
                changed: true,
                rerender: true,
            });
            expect(columns.map((column) => column.width)).to.deep.equal([100, 140, 90]);
            expect(applyFluentResultGridColumnWidths(columns, [100, 140, 90])).to.deep.equal({
                changed: false,
                rerender: false,
            });
        });

        test("skips an already-applied initial frozen-column configuration", () => {
            expect(
                shouldApplyFluentResultGridFrozenOptions(
                    {
                        alwaysShowVerticalScroll: false,
                        enableMouseWheelScrollHandler: false,
                        frozenColumn: -1,
                        skipFreezeColumnValidation: true,
                    },
                    -1,
                ),
            ).to.equal(false);
            expect(
                shouldApplyFluentResultGridFrozenOptions(
                    {
                        alwaysShowVerticalScroll: false,
                        enableMouseWheelScrollHandler: false,
                        frozenColumn: -1,
                        skipFreezeColumnValidation: true,
                    },
                    4,
                ),
            ).to.equal(true);
        });
        test("compares the column layout fields that require a SlickGrid reset", () => {
            const columns = [
                { id: "rowNumbers", field: "rowNumbers", width: 36 },
                { id: "0", field: "0", width: 120, hidden: false },
            ];

            expect(
                areFluentResultGridColumnLayoutsEqual(columns, [
                    { ...columns[0] },
                    { ...columns[1], hidden: undefined },
                ]),
            ).to.equal(true);
            expect(
                areFluentResultGridColumnLayoutsEqual(columns, [
                    columns[0],
                    { ...columns[1], width: 160 },
                ]),
            ).to.equal(false);
            expect(
                areFluentResultGridColumnLayoutsEqual(columns, [columns[1], columns[0]]),
            ).to.equal(false);
        });

        test("persists and restores the row number column width", () => {
            const currentColumns = [
                { ...createFluentResultGridRowNumberColumn(), width: 80 },
                { id: "0", field: "0", width: 160 },
            ];
            const grid = {
                getColumns: () => currentColumns,
                getOptions: () => ({}),
                getSelectionModel: () => undefined,
            } as unknown as SlickGrid;

            const viewState = getFluentResultGridCurrentViewState({
                grid,
                frozenColumnIndex: FLUENT_RESULT_GRID_DEFAULT_FROZEN_COLUMN_INDEX,
            });
            const restoredColumns = restoreFluentResultGridColumnWidths(
                [createFluentResultGridRowNumberColumn(), { id: "0", field: "0", width: 120 }],
                {
                    columnWidths: [160],
                    rowNumberColumnWidth: viewState.rowNumberColumnWidth,
                },
            );

            expect(viewState.rowNumberColumnWidth).to.equal(80);
            expect(restoredColumns[0].width).to.equal(80);
            expect(restoredColumns[1].width).to.equal(160);
        });

        test("persists the pixel offset within the top visible row", () => {
            const columns = [{ id: "0", field: "0", width: 120 }];
            const grid = {
                getCellNodeBox: sandbox.stub().withArgs(10, 0).returns({ top: 260 }),
                getColumns: sandbox.stub().returns(columns),
                getOptions: sandbox.stub().returns({ frozenColumn: 0, rowHeight: 26 }),
                getSelectionModel: sandbox.stub().returns(undefined),
                getViewport: sandbox.stub().returns({ top: 10, leftPx: 40 }),
                getViewportNode: sandbox.stub().withArgs(0, 10).returns({ scrollTop: 285.5 }),
            } as unknown as SlickGrid;

            const state = getFluentResultGridStateForEmit({
                grid,
                columnCount: 1,
                frozenColumnIndex: FLUENT_RESULT_GRID_DEFAULT_FROZEN_COLUMN_INDEX,
                filters: {},
                sort: undefined,
            });

            expect(state.scrollPosition).to.deep.equal({
                scrollLeft: 40,
                scrollTop: 10,
                scrollTopOffset: 25.5,
            });
        });

        test("restores the top row and its pixel offset when available", () => {
            const scrollRowToTop = sandbox.stub();
            const scrollTo = sandbox.stub();
            const render = sandbox.stub();
            const grid = {
                getOptions: sandbox.stub().returns({ rowHeight: 26 }),
                render,
                scrollRowToTop,
                scrollTo,
            } as unknown as SlickGrid;

            restoreFluentResultGridVerticalScrollPosition(grid, {
                scrollLeft: 0,
                scrollTop: 10,
                scrollTopOffset: 25.5,
            });

            expect(scrollTo).to.have.been.calledWith(285.5);
            expect(render).to.have.been.called;
            expect(scrollRowToTop).not.to.have.been.called;

            restoreFluentResultGridVerticalScrollPosition(grid, {
                scrollLeft: 0,
                scrollTop: 4,
            });
            expect(scrollRowToTop).to.have.been.calledWith(4);
        });

        test("persists selection columns by source identity after a reorder", () => {
            const columns = selectionColumns([2, 0, 1]);
            const grid = {
                getColumns: sandbox.stub().returns(columns),
                getOptions: sandbox.stub().returns({}),
                getSelectionModel: sandbox.stub().returns({
                    getSelectedRanges: () => [new SlickRange(1, 1, 2, 2)],
                }),
            } as unknown as SlickGrid;

            const viewState = getFluentResultGridCurrentViewState({
                grid,
                frozenColumnIndex: FLUENT_RESULT_GRID_DEFAULT_FROZEN_COLUMN_INDEX,
            });

            expect(viewState.selection).to.deep.equal([
                { fromRow: 1, fromCell: 2, toRow: 2, toCell: 2 },
                { fromRow: 1, fromCell: 0, toRow: 2, toCell: 0 },
            ]);
            expect(
                getFluentResultGridSlickRangesFromDataSelections(viewState.selection, 3, columns),
            ).to.deep.equal([new SlickRange(1, 1, 2, 2)]);
        });

        test("uses the optional freeze-first-column default only when no saved state exists", () => {
            expect(getFluentResultGridInitialFrozenColumnIndex(undefined, false)).to.equal(0);
            expect(getFluentResultGridInitialFrozenColumnIndex(undefined, true)).to.equal(1);
            expect(getFluentResultGridInitialFrozenColumnIndex(0, true)).to.equal(0);
            expect(getFluentResultGridInitialFrozenColumnIndex(3, false)).to.equal(3);
        });

        test("clamps frozen column index to the valid column range", () => {
            expect(normalizeFluentResultGridFrozenColumnIndex(undefined, 5)).to.equal(
                FLUENT_RESULT_GRID_DEFAULT_FROZEN_COLUMN_INDEX,
            );
            expect(normalizeFluentResultGridFrozenColumnIndex(Number.NaN, 5)).to.equal(
                FLUENT_RESULT_GRID_DEFAULT_FROZEN_COLUMN_INDEX,
            );
            expect(normalizeFluentResultGridFrozenColumnIndex(-3, 5)).to.equal(
                FLUENT_RESULT_GRID_DEFAULT_FROZEN_COLUMN_INDEX,
            );
            expect(normalizeFluentResultGridFrozenColumnIndex(2.8, 5)).to.equal(2);
            expect(normalizeFluentResultGridFrozenColumnIndex(20, 5)).to.equal(4);
            expect(normalizeFluentResultGridFrozenColumnIndex(20, 0)).to.equal(
                FLUENT_RESULT_GRID_DEFAULT_FROZEN_COLUMN_INDEX,
            );
        });
    });

    suite("selection", () => {
        test("selection model owns Ctrl+click as one active-cell and range transaction", () => {
            let activeCell = { row: 1, cell: 1 };
            const setActiveCell = sandbox.stub().callsFake((row: number, cell: number) => {
                activeCell = { row, cell };
            });
            const grid = {
                canCellBeActive: sandbox.stub().returns(true),
                canCellBeSelected: sandbox.stub().returns(true),
                getActiveCell: sandbox.stub().callsFake(() => activeCell),
                getCellFromEvent: sandbox.stub().returns({ row: 4, cell: 2 }),
                getColumns: sandbox.stub().returns(selectionColumns([0, 1, 2])),
                getOptions: sandbox.stub().returns({ multiSelect: true }),
                setActiveCell,
            } as unknown as SlickGrid;
            const model = new TestableFluentResultGridSelectionModel({
                selectionType: "cell",
                enableMultiSelection: true,
            });
            model.setGridForTest(grid);
            model.setSelectedRanges([new SlickRange(1, 1)]);
            const nativeEvent = {
                ctrlKey: true,
                stopImmediatePropagation: sandbox.stub(),
            } as unknown as Event;

            expect(model.handleClickForTest(new SlickEventData(nativeEvent))).to.equal(true);
            expect(model.getSelectedRanges()).to.deep.equal([
                new SlickRange(1, 1),
                new SlickRange(4, 2),
            ]);
            expect(setActiveCell).to.have.been.calledWith(4, 2, false, false, true);
        });

        test("selection model resolves a hidden-column row-number click before activation checks", () => {
            const setActiveCell = sandbox.stub();
            const canCellBeActive = sandbox.stub().returns(false);
            const grid = {
                canCellBeActive,
                canCellBeSelected: sandbox.stub().returns(true),
                getActiveCell: sandbox.stub().returns({ row: 2, cell: 2 }),
                getCellFromEvent: sandbox.stub().returns({ row: 5, cell: 0 }),
                getColumns: sandbox
                    .stub()
                    .returns(selectionColumns([0, 1], { hiddenSourceColumns: [0] })),
                getOptions: sandbox.stub().returns({ multiSelect: true }),
                setActiveCell,
            } as unknown as SlickGrid;
            const model = new TestableFluentResultGridSelectionModel({ selectionType: "cell" });
            model.setGridForTest(grid);
            const nativeEvent = {
                stopImmediatePropagation: sandbox.stub(),
            } as unknown as Event;

            expect(model.handleClickForTest(new SlickEventData(nativeEvent))).to.equal(true);
            expect(model.getSelectedRanges()).to.deep.equal([new SlickRange(5, 2)]);
            expect(setActiveCell).to.have.been.calledWith(5, 2, false, false, true);
            expect(canCellBeActive).not.to.have.been.called;
        });

        test("leaves data-cell click selection to the SlickGrid selection model", () => {
            expect(
                getFluentResultGridRowNumberClickSelection(
                    [],
                    { row: 4, cell: 2 },
                    null,
                    {},
                    6,
                    true,
                ),
            ).to.equal(undefined);
        });

        test("selects the whole row for a plain row-number click", () => {
            expect(
                getFluentResultGridRowNumberClickSelection(
                    [],
                    { row: 4, cell: 0 },
                    null,
                    {},
                    6,
                    true,
                ),
            ).to.deep.equal({
                activeCell: { row: 4, cell: 1 },
                ranges: [new SlickRange(4, 1, 4, 5)],
            });
        });

        test("Ctrl+click on a row number adds the row, then carves it back out", () => {
            const added = getFluentResultGridRowNumberClickSelection(
                [new SlickRange(1, 1, 1, 5)],
                { row: 4, cell: 0 },
                null,
                { ctrlKey: true },
                6,
                true,
            );
            expect(added?.ranges).to.deep.equal([
                new SlickRange(1, 1, 1, 5),
                new SlickRange(4, 1, 4, 5),
            ]);

            const removed = getFluentResultGridRowNumberClickSelection(
                [new SlickRange(0, 1, 4, 5)],
                { row: 2, cell: 0 },
                null,
                { metaKey: true },
                6,
                true,
            );
            expect(removed?.ranges).to.deep.equal([
                new SlickRange(0, 1, 1, 5),
                new SlickRange(3, 1, 4, 5),
            ]);
        });

        test("Ctrl+click completes a partially selected row before toggling it off", () => {
            const completed = getFluentResultGridRowNumberClickSelection(
                [new SlickRange(2, 3), new SlickRange(7, 2)],
                { row: 2, cell: 0 },
                null,
                { ctrlKey: true },
                6,
                true,
            );
            expect(completed?.ranges).to.deep.equal([
                new SlickRange(7, 2),
                new SlickRange(2, 1, 2, 5),
            ]);

            const removed = getFluentResultGridRowNumberClickSelection(
                completed?.ranges ?? [],
                { row: 2, cell: 0 },
                null,
                { ctrlKey: true },
                6,
                true,
            );
            expect(removed?.ranges).to.deep.equal([new SlickRange(7, 2)]);
        });

        test("Shift+click on a row number extends from the active row", () => {
            expect(
                getFluentResultGridRowNumberClickSelection(
                    [],
                    { row: 6, cell: 0 },
                    { row: 2, cell: 3 },
                    { shiftKey: true },
                    6,
                    true,
                )?.ranges,
            ).to.deep.equal([new SlickRange(2, 1, 6, 5)]);
        });

        test("Shift takes precedence over Ctrl on row-number clicks", () => {
            expect(
                getFluentResultGridRowNumberClickSelection(
                    [new SlickRange(8, 1, 8, 5)],
                    { row: 6, cell: 0 },
                    { row: 2, cell: 3 },
                    { ctrlKey: true, shiftKey: true },
                    6,
                    true,
                )?.ranges,
            ).to.deep.equal([new SlickRange(2, 1, 6, 5)]);
        });

        test("focuses the first visible data cell after a row-number click", () => {
            expect(
                getFluentResultGridRowNumberClickSelection(
                    [],
                    { row: 4, cell: 0 },
                    null,
                    {},
                    6,
                    true,
                    [{}, { hidden: true }, { hidden: true }, {}, {}, {}],
                )?.activeCell,
            ).to.deep.equal({ row: 4, cell: 3 });
        });

        test("row-number clicks select only contiguous runs of visible cells", () => {
            expect(
                getFluentResultGridRowNumberClickSelection(
                    [],
                    { row: 4, cell: 0 },
                    null,
                    {},
                    7,
                    true,
                    [{}, {}, { hidden: true }, {}, {}, { hidden: true }, {}],
                ),
            ).to.deep.equal({
                activeCell: { row: 4, cell: 1 },
                ranges: [
                    new SlickRange(4, 1, 4, 1),
                    new SlickRange(4, 3, 4, 4),
                    new SlickRange(4, 6, 4, 6),
                ],
            });
        });

        test("builds multi-row ranges containing only visible columns", () => {
            expect(
                getFluentResultGridRangesForVisibleColumns(
                    [{}, { hidden: true }, {}, {}, { hidden: true }, {}],
                    2,
                    6,
                ),
            ).to.deep.equal([new SlickRange(2, 2, 6, 3), new SlickRange(2, 5, 6, 5)]);
        });

        test("does not create a rejected row range when every data column is hidden", () => {
            expect(
                getFluentResultGridRowNumberClickSelection(
                    [],
                    { row: 4, cell: 0 },
                    null,
                    {},
                    4,
                    true,
                    [{}, { hidden: true }, { hidden: true }, { hidden: true }],
                ),
            ).to.equal(undefined);
        });

        test("double-click selects all and only visible cells in the clicked row", () => {
            const setSelectedRanges = sandbox.stub();
            const setActiveCell = sandbox.stub();
            const grid = {
                getColumns: sandbox
                    .stub()
                    .returns([{}, { hidden: true }, {}, {}, { hidden: true }, {}]),
                getSelectionModel: sandbox.stub().returns({ setSelectedRanges }),
                setActiveCell,
            } as unknown as SlickGrid;

            handleFluentResultGridRowDoubleClick(
                { detail: { args: { grid, row: 7 } } } as CustomEvent,
                true,
            );

            expect(setActiveCell).to.have.been.calledWith(7, 2, false, false, true);
            expect(setSelectedRanges).to.have.been.calledWith([
                new SlickRange(7, 2, 7, 3),
                new SlickRange(7, 5, 7, 5),
            ]);
        });

        test("Ctrl+click on a column header toggles the whole column", () => {
            expect(
                getFluentResultGridRangesAfterHeaderClick([], 3, null, { ctrlKey: true }, 10),
            ).to.deep.equal([new SlickRange(0, 3, 9, 3)]);

            expect(
                getFluentResultGridRangesAfterHeaderClick(
                    [new SlickRange(0, 2, 9, 4)],
                    3,
                    null,
                    { ctrlKey: true },
                    10,
                ),
            ).to.deep.equal([new SlickRange(0, 2, 9, 2), new SlickRange(0, 4, 9, 4)]);
        });

        test("Shift+click on a column header extends from the active cell's column", () => {
            expect(
                getFluentResultGridRangesAfterHeaderClick(
                    [],
                    5,
                    { row: 3, cell: 2 },
                    { shiftKey: true },
                    10,
                ),
            ).to.deep.equal([new SlickRange(0, 2, 9, 5)]);
        });

        test("Shift takes precedence over Ctrl on column-header clicks", () => {
            expect(
                getFluentResultGridRangesAfterHeaderClick(
                    [new SlickRange(0, 1, 9, 1)],
                    5,
                    { row: 3, cell: 2 },
                    { ctrlKey: true, shiftKey: true },
                    10,
                ),
            ).to.deep.equal([new SlickRange(0, 2, 9, 5)]);
        });

        test("a plain column-header click replaces the selection", () => {
            expect(
                getFluentResultGridRangesAfterHeaderClick(
                    [new SlickRange(0, 1, 9, 1)],
                    4,
                    { row: 3, cell: 2 },
                    {},
                    10,
                ),
            ).to.deep.equal([new SlickRange(0, 4, 9, 4)]);
        });

        test("column-header Shift selection can anchor at cell zero without row numbers", () => {
            expect(
                getFluentResultGridRangesAfterHeaderClick(
                    [],
                    2,
                    { row: 3, cell: 0 },
                    { shiftKey: true },
                    5,
                    0,
                ),
            ).to.deep.equal([new SlickRange(0, 0, 4, 2)]);
        });

        test("restores the active cell without collapsing a multi-selection", () => {
            const calls: unknown[][] = [];
            const grid = {
                setActiveCell: (...args: unknown[]) => calls.push(args),
            };

            activateFluentResultGridCellWithoutChangingSelection(
                grid as unknown as Pick<SlickGrid, "setActiveCell">,
                {
                    row: 4,
                    cell: 2,
                },
            );

            expect(calls).to.deep.equal([[4, 2, false, false, true]]);
        });

        test("updates active cell and selected ranges as one transaction", () => {
            const calls: Array<{ type: string; args: unknown[] }> = [];
            const range = new SlickRange(4, 1, 4, 5);
            const grid = {
                getSelectionModel: () => ({
                    setSelectedRanges: (...args: unknown[]) => calls.push({ type: "ranges", args }),
                }),
                setActiveCell: (...args: unknown[]) => calls.push({ type: "active", args }),
            };

            setFluentResultGridSelection(
                grid as unknown as Pick<SlickGrid, "getSelectionModel" | "setActiveCell">,
                [range],
                { row: 4, cell: 1 },
            );

            expect(calls).to.deep.equal([
                { type: "active", args: [4, 1, false, false, true] },
                { type: "ranges", args: [[range]] },
            ]);
        });

        test("keeps every disjoint range in the selection-summary payload", () => {
            expect(
                getFluentResultGridDataSelectionsFromRanges(
                    [new SlickRange(1, 1), new SlickRange(3, 2, 4, 3), new SlickRange(7, 4)],
                    selectionColumns([0, 1, 2, 3]),
                ),
            ).to.deep.equal([
                { fromRow: 1, fromCell: 0, toRow: 1, toCell: 0 },
                { fromRow: 3, fromCell: 1, toRow: 4, toCell: 2 },
                { fromRow: 7, fromCell: 3, toRow: 7, toCell: 3 },
            ]);
        });

        test("maps visual ranges through reordered columns and excludes hidden columns", () => {
            const columns = selectionColumns([2, 0, 1, 3], { hiddenSourceColumns: [1] });

            expect(
                getFluentResultGridDataSelectionsFromRanges([new SlickRange(4, 1, 5, 4)], columns),
            ).to.deep.equal([
                { fromRow: 4, fromCell: 2, toRow: 5, toCell: 2 },
                { fromRow: 4, fromCell: 0, toRow: 5, toCell: 0 },
                { fromRow: 4, fromCell: 3, toRow: 5, toCell: 3 },
            ]);
        });

        test("maps ranges correctly when the row-number column is disabled", () => {
            const columns = selectionColumns([0, 1, 2], { showRowNumberColumn: false });

            expect(
                getFluentResultGridDataSelectionsFromRanges([new SlickRange(2, 0, 3, 2)], columns),
            ).to.deep.equal([{ fromRow: 2, fromCell: 0, toRow: 3, toCell: 2 }]);
            expect(getFluentResultGridDataColumnIndex(columns[0])).to.equal(0);
        });

        test("restores source-column selections into reordered visible column runs", () => {
            const columns = selectionColumns([2, 0, 1, 3], { hiddenSourceColumns: [1] });
            const restored = getFluentResultGridSlickRangesFromDataSelections(
                [{ fromRow: -5, fromCell: 0, toRow: 99, toCell: 2 }],
                6,
                columns,
            );

            expect(restored).to.deep.equal([new SlickRange(0, 1, 5, 2)]);
            expect(getFluentResultGridDataSelectionsFromRanges(restored, columns)).to.deep.equal([
                { fromRow: 0, fromCell: 2, toRow: 5, toCell: 2 },
                { fromRow: 0, fromCell: 0, toRow: 5, toCell: 0 },
            ]);
        });

        test("treats ranges that all cover the same one column as a single-column selection", () => {
            expect(
                isFluentResultGridSingleColumnSelection([
                    { fromRow: 0, fromCell: 2, toRow: 3, toCell: 2 },
                    { fromRow: 7, fromCell: 2, toRow: 7, toCell: 2 },
                ]),
            ).to.equal(true);
            expect(
                isFluentResultGridSingleColumnSelection([
                    { fromRow: 0, fromCell: 1, toRow: 3, toCell: 2 },
                ]),
            ).to.equal(false);
            expect(
                isFluentResultGridSingleColumnSelection([
                    { fromRow: 0, fromCell: 1, toRow: 0, toCell: 1 },
                    { fromRow: 2, fromCell: 3, toRow: 2, toCell: 3 },
                ]),
            ).to.equal(false);
            expect(isFluentResultGridSingleColumnSelection([])).to.equal(false);
            expect(isFluentResultGridSingleColumnSelection(undefined)).to.equal(false);
        });

        test("normalizes reversed saved rows and ignores unavailable source columns", () => {
            const columns = selectionColumns([0, 2], { showRowNumberColumn: false });

            expect(
                getFluentResultGridSlickRangesFromDataSelections(
                    [
                        { fromRow: 4, fromCell: 2, toRow: 1, toCell: 2 },
                        { fromRow: 0, fromCell: 99, toRow: 3, toCell: 100 },
                    ],
                    5,
                    columns,
                ),
            ).to.deep.equal([new SlickRange(1, 1, 4, 1)]);
        });

        test("finds a visible active cell with or without row numbers", () => {
            const grid = {
                getColumns: sandbox
                    .stub()
                    .returns(selectionColumns([0, 1, 2], { hiddenSourceColumns: [0] })),
            } as unknown as SlickGrid;

            expect(
                getFirstVisibleCellInFluentResultGridRange(grid, new SlickRange(3, 1, 3, 1)),
            ).to.deep.equal({ row: 3, cell: 2 });

            grid.getColumns = sandbox
                .stub()
                .returns(selectionColumns([0, 1], { showRowNumberColumn: false }));
            expect(
                getFirstVisibleCellInFluentResultGridRange(grid, new SlickRange(1, 0, 1, 1)),
            ).to.deep.equal({ row: 1, cell: 0 });
        });

        test("moves row edges and Shift+Arrow expansion only through visible data cells", () => {
            const columns = selectionColumns([0, 1, 2, 3], { hiddenSourceColumns: [1, 3] });

            expect(getFluentResultGridRowEdgeCell(columns, false)).to.equal(1);
            expect(getFluentResultGridRowEdgeCell(columns, true)).to.equal(3);
            expect(
                getFluentResultGridKeyboardExpansion({
                    selectedRanges: [new SlickRange(2, 1)],
                    activeCell: { row: 2, cell: 1 },
                    keyCode: "ArrowRight",
                    rowCount: 5,
                    columns,
                }),
            ).to.deep.equal({
                ranges: [new SlickRange(2, 1, 2, 3)],
                target: { row: 2, cell: 3 },
            });
        });

        test("Shift+Arrow expansion shrinks around its anchor and clamps row boundaries", () => {
            const columns = selectionColumns([0, 1, 2]);
            const priorRange = new SlickRange(0, 1);

            expect(
                getFluentResultGridKeyboardExpansion({
                    selectedRanges: [priorRange, new SlickRange(1, 1, 1, 3)],
                    activeCell: { row: 1, cell: 3 },
                    keyCode: "ArrowRight",
                    rowCount: 4,
                    columns,
                }),
            ).to.deep.equal({
                ranges: [priorRange, new SlickRange(1, 2, 1, 3)],
                target: { row: 1, cell: 2 },
            });

            expect(
                getFluentResultGridKeyboardExpansion({
                    selectedRanges: [new SlickRange(0, 1)],
                    activeCell: { row: 0, cell: 1 },
                    keyCode: "ArrowUp",
                    rowCount: 4,
                    columns,
                })?.target,
            ).to.deep.equal({ row: 0, cell: 1 });
        });

        test("supports keyboard expansion from cell zero without row numbers", () => {
            const columns = selectionColumns([0, 1, 2], { showRowNumberColumn: false });

            expect(
                getFluentResultGridKeyboardExpansion({
                    selectedRanges: [],
                    activeCell: { row: 0, cell: 0 },
                    keyCode: "ArrowRight",
                    rowCount: 2,
                    columns,
                }),
            ).to.deep.equal({
                ranges: [new SlickRange(0, 0, 0, 1)],
                target: { row: 0, cell: 1 },
            });
        });

        test("orders copied ranges by their displayed rows", () => {
            const grid = {
                getColumns: () => selectionColumns([0, 1, 2]),
                getSelectionModel: () => ({
                    getSelectedRanges: () => [
                        new SlickRange(3, 1, 3, 3),
                        new SlickRange(0, 1, 0, 2),
                        new SlickRange(2, 2, 2, 2),
                    ],
                }),
            };

            expect(
                getDisplayedFluentResultGridSelectionForCopy(grid as unknown as SlickGrid, 4),
            ).to.deep.equal([
                { fromRow: 0, fromCell: 0, toRow: 0, toCell: 1 },
                { fromRow: 2, fromCell: 1, toRow: 2, toCell: 1 },
                { fromRow: 3, fromCell: 0, toRow: 3, toCell: 2 },
            ]);
        });

        test("copies all visible columns when there is no explicit selection", () => {
            const getSelectedRanges = sandbox.stub().returns([]);
            const grid = {
                getColumns: sandbox
                    .stub()
                    .returns(selectionColumns([0, 1, 2, 3], { hiddenSourceColumns: [1, 3] })),
                getSelectionModel: sandbox.stub().returns({ getSelectedRanges }),
            } as unknown as SlickGrid;

            expect(getDisplayedFluentResultGridSelectionForCopy(grid, 3)).to.deep.equal([
                { fromRow: 0, fromCell: 0, toRow: 2, toCell: 0 },
                { fromRow: 0, fromCell: 2, toRow: 2, toCell: 2 },
            ]);
        });

        test("copies every column without an off-by-one when row numbers are disabled", () => {
            const grid = {
                getColumns: sandbox
                    .stub()
                    .returns(selectionColumns([0, 1, 2], { showRowNumberColumn: false })),
                getSelectionModel: sandbox.stub().returns({ getSelectedRanges: () => [] }),
            } as unknown as SlickGrid;

            expect(getDisplayedFluentResultGridSelectionForCopy(grid, 2)).to.deep.equal([
                { fromRow: 0, fromCell: 0, toRow: 1, toCell: 2 },
            ]);
            expect(getDisplayedFluentResultGridSelectionForCopy(grid, 0)).to.deep.equal([]);
        });

        test("copies the source columns represented by a reordered visual selection", () => {
            const grid = {
                getColumns: sandbox.stub().returns(selectionColumns([2, 0, 1])),
                getSelectionModel: sandbox.stub().returns({
                    getSelectedRanges: () => [new SlickRange(1, 1, 1, 2)],
                }),
            } as unknown as SlickGrid;

            expect(getDisplayedFluentResultGridSelectionForCopy(grid, 3)).to.deep.equal([
                { fromRow: 1, fromCell: 0, toRow: 1, toCell: 0 },
                { fromRow: 1, fromCell: 2, toRow: 1, toCell: 2 },
            ]);
        });

        test("maps sorted and filtered display rows to source rows for selection summaries", () => {
            const sourceRowsByDisplayRow = [8, 2, 5];

            expect(
                convertDisplayedSelectionRowsToActual(
                    [{ fromRow: 0, fromCell: 1, toRow: 2, toCell: 1 }],
                    (displayRow) => sourceRowsByDisplayRow[displayRow],
                ),
            ).to.deep.equal([
                { fromRow: 8, fromCell: 1, toRow: 8, toCell: 1 },
                { fromRow: 2, fromCell: 1, toRow: 2, toCell: 1 },
                { fromRow: 5, fromCell: 1, toRow: 5, toCell: 1 },
            ]);
        });

        test("coalesces contiguous source rows and splits around missing row mappings", () => {
            const sourceRowsByDisplayRow = [10, 11, undefined, 20, 21];

            expect(
                convertDisplayedSelectionRowsToActual(
                    [{ fromRow: 0, fromCell: 0, toRow: 4, toCell: 2 }],
                    (displayRow) => sourceRowsByDisplayRow[displayRow],
                ),
            ).to.deep.equal([
                { fromRow: 10, fromCell: 0, toRow: 11, toCell: 2 },
                { fromRow: 20, fromCell: 0, toRow: 21, toCell: 2 },
            ]);
        });

        test("builds source-row and displayed-row summary payloads from the same ranges", () => {
            const columns = selectionColumns([2, 0, 1], { hiddenSourceColumns: [0] });
            const sourceRows = [8, 2];

            expect(
                getFluentResultGridSelectionSummaryPayload(
                    [new SlickRange(0, 1, 1, 3)],
                    columns,
                    (displayRow) => sourceRows[displayRow],
                ),
            ).to.deep.equal({
                displaySelection: [
                    { fromRow: 0, fromCell: 2, toRow: 1, toCell: 2 },
                    { fromRow: 0, fromCell: 1, toRow: 1, toCell: 1 },
                ],
                selection: [
                    { fromRow: 8, fromCell: 1, toRow: 8, toCell: 1 },
                    { fromRow: 2, fromCell: 1, toRow: 2, toCell: 1 },
                    { fromRow: 8, fromCell: 2, toRow: 8, toCell: 2 },
                    { fromRow: 2, fromCell: 2, toRow: 2, toCell: 2 },
                ],
            });
        });

        test("maps Save As selections to source rows and keeps no-selection empty", () => {
            const selectedRanges = [new SlickRange(0, 1, 2, 2)];
            const getSelectedRanges = sandbox.stub().returns(selectedRanges);
            const grid = {
                getColumns: sandbox.stub().returns(selectionColumns([0, 1])),
                getDataLength: sandbox.stub().returns(3),
                getSelectionModel: sandbox.stub().returns({ getSelectedRanges }),
            } as unknown as SlickGrid;
            const sourceRowsByDisplayRow = [8, 2, 5];

            expect(
                getFluentResultGridSelectionForSave(
                    grid,
                    (displayRow) => sourceRowsByDisplayRow[displayRow],
                ),
            ).to.deep.equal([
                { fromRow: 8, fromCell: 0, toRow: 8, toCell: 1 },
                { fromRow: 2, fromCell: 0, toRow: 2, toCell: 1 },
                { fromRow: 5, fromCell: 0, toRow: 5, toCell: 1 },
            ]);

            getSelectedRanges.returns([]);
            expect(getFluentResultGridSelectionForSave(grid)).to.deep.equal([]);
        });

        test("clears selected ranges when sort or filter transforms change displayed rows", () => {
            const calls: SlickRange[][] = [];
            let activeCellWasReset = false;
            const grid = {
                getSelectionModel: () => ({
                    setSelectedRanges: (ranges: SlickRange[]) => calls.push(ranges),
                }),
                resetActiveCell: () => {
                    activeCellWasReset = true;
                },
            };

            clearFluentResultGridSelection(
                grid as unknown as Pick<SlickGrid, "getSelectionModel" | "resetActiveCell">,
            );

            expect(calls).to.deep.equal([[]]);
            expect(activeCellWasReset).to.equal(true);
        });

        test("merges adjacent appended blocks like the Production Grid", () => {
            expect(
                insertFluentResultGridSelectionRange(
                    [new SlickRange(1, 1, 2, 2)],
                    new SlickRange(1, 3, 2, 4),
                ),
            ).to.deep.equal([new SlickRange(1, 1, 2, 4)]);
            expect(
                insertFluentResultGridSelectionRange(
                    [new SlickRange(1, 1, 2, 2)],
                    new SlickRange(3, 1, 4, 2),
                ),
            ).to.deep.equal([new SlickRange(1, 1, 4, 2)]);
        });

        test("does not merge diagonal or gapped selection blocks", () => {
            const first = new SlickRange(1, 1, 2, 2);
            const diagonal = new SlickRange(3, 3, 4, 4);
            const gapped = new SlickRange(1, 4, 2, 5);

            expect(insertFluentResultGridSelectionRange([first], diagonal)).to.deep.equal([
                first,
                diagonal,
            ]);
            expect(insertFluentResultGridSelectionRange([first], gapped)).to.deep.equal([
                first,
                gapped,
            ]);
        });
    });

    suite("selection summary publication", () => {
        function createPublisher() {
            return Object.assign(sandbox.stub(), { cancel: sandbox.stub() });
        }

        test("cancels stale work and queues nonempty source-row summaries", () => {
            const publishSelectionSummary = createPublisher();
            const onSelectionChange = sandbox.stub();
            const onSelectionSummaryChange = sandbox.stub();

            dispatchFluentResultGridSelectionChange({
                ranges: [new SlickRange(0, 1, 1, 2)],
                columns: selectionColumns([2, 0]),
                transformedRows: [
                    { rowId: 8, cells: [] },
                    { rowId: 2, cells: [] },
                ],
                shouldSuppress: false,
                onSelectionChange,
                onSelectionSummaryChange,
                publishSelectionSummary,
            });

            expect(publishSelectionSummary.cancel).to.have.been.called;
            expect(onSelectionChange).to.have.been.calledWith([
                { fromRow: 0, fromCell: 2, toRow: 1, toCell: 2 },
                { fromRow: 0, fromCell: 0, toRow: 1, toCell: 0 },
            ]);
            expect(publishSelectionSummary).to.have.been.calledWith(
                [
                    { fromRow: 8, fromCell: 0, toRow: 8, toCell: 0 },
                    { fromRow: 2, fromCell: 0, toRow: 2, toCell: 0 },
                    { fromRow: 8, fromCell: 2, toRow: 8, toCell: 2 },
                    { fromRow: 2, fromCell: 2, toRow: 2, toCell: 2 },
                ],
                [
                    { fromRow: 0, fromCell: 2, toRow: 1, toCell: 2 },
                    { fromRow: 0, fromCell: 0, toRow: 1, toCell: 0 },
                ],
            );
            expect(onSelectionSummaryChange).not.to.have.been.called;
        });

        test("publishes an empty summary immediately when selection is cleared", () => {
            const publishSelectionSummary = createPublisher();
            const onSelectionChange = sandbox.stub();
            const onSelectionSummaryChange = sandbox.stub();

            dispatchFluentResultGridSelectionChange({
                ranges: [],
                columns: selectionColumns([0, 1]),
                transformedRows: undefined,
                shouldSuppress: false,
                onSelectionChange,
                onSelectionSummaryChange,
                publishSelectionSummary,
            });

            expect(publishSelectionSummary.cancel).to.have.been.called;
            expect(onSelectionChange).to.have.been.calledWith([]);
            expect(onSelectionSummaryChange).to.have.been.calledWith([], []);
            expect(publishSelectionSummary).not.to.have.been.called;
        });

        test("cancels pending summaries but suppresses callbacks while restoring state", () => {
            const publishSelectionSummary = createPublisher();
            const onSelectionChange = sandbox.stub();
            const onSelectionSummaryChange = sandbox.stub();

            dispatchFluentResultGridSelectionChange({
                ranges: [new SlickRange(0, 1)],
                columns: selectionColumns([0]),
                transformedRows: undefined,
                shouldSuppress: true,
                onSelectionChange,
                onSelectionSummaryChange,
                publishSelectionSummary,
            });

            expect(publishSelectionSummary.cancel).to.have.been.called;
            expect(publishSelectionSummary).not.to.have.been.called;
            expect(onSelectionChange).not.to.have.been.called;
            expect(onSelectionSummaryChange).not.to.have.been.called;
        });
    });

    suite("commands", () => {
        test("keeps local grid commands out of host command forwarding", () => {
            expect(isFluentResultGridHostCommand(FluentResultGridCommand.SelectAll)).to.equal(
                false,
            );
            expect(isFluentResultGridHostCommand(FluentResultGridCommand.ToggleSort)).to.equal(
                false,
            );
            expect(isFluentResultGridHostCommand(FluentResultGridCommand.CopySelection)).to.equal(
                true,
            );
            expect(isFluentResultGridHostCommand("custom.export")).to.equal(true);
        });
    });

    suite("keyboard", () => {
        test("matches structured shortcuts exactly and compares character keys case-insensitively", () => {
            const binding = {
                keyCombination: { key: "C", ctrlKey: true },
            };

            expect(
                fluentResultGridEventMatchesShortcut(
                    keyboardEvent({ key: "c", ctrlKey: true }),
                    binding,
                ),
            ).to.equal(true);
            expect(
                fluentResultGridEventMatchesShortcut(
                    keyboardEvent({ key: "c", ctrlKey: true, shiftKey: true }),
                    binding,
                ),
            ).to.equal(false);
            expect(
                fluentResultGridEventMatchesShortcut(
                    keyboardEvent({ key: "c", metaKey: true }),
                    binding,
                ),
            ).to.equal(false);
            expect(
                fluentResultGridEventMatchesShortcut(keyboardEvent({ key: "c", ctrlKey: true }), {
                    keyCombination: "Ctrl+C",
                }),
            ).to.equal(false);
        });

        test("maps configured shortcuts to command actions", () => {
            const keyBindings: FluentResultGridKeyBindingMap = {
                [FluentResultGridCommand.CopySelection]: {
                    keyCombination: { code: "KeyC", ctrlKey: true },
                },
            };

            const action = getFluentResultGridKeyboardAction(
                keyboardEvent({ code: "KeyC", ctrlKey: true }),
                keyBindings,
            );

            expect(action).to.deep.equal({
                kind: "command",
                commandId: FluentResultGridCommand.CopySelection,
            });
        });

        test("maps every configurable command family", () => {
            const commandIds = [
                FluentResultGridCommand.CopySelection,
                FluentResultGridCommand.CopyWithHeaders,
                FluentResultGridCommand.CopyHeaders,
                FluentResultGridCommand.CopyAsCsv,
                FluentResultGridCommand.CopyAsJson,
                FluentResultGridCommand.CopyAsInsertInto,
                FluentResultGridCommand.CopyAsInClause,
                FluentResultGridCommand.SaveAsJson,
                FluentResultGridCommand.SaveAsCsv,
                FluentResultGridCommand.SaveAsExcel,
                FluentResultGridCommand.SaveAsInsert,
                FluentResultGridCommand.SelectAll,
                FluentResultGridCommand.ExpandSelectionLeft,
                FluentResultGridCommand.ExpandSelectionRight,
                FluentResultGridCommand.ExpandSelectionUp,
                FluentResultGridCommand.ExpandSelectionDown,
                FluentResultGridCommand.OpenColumnMenu,
                FluentResultGridCommand.OpenFilter,
                FluentResultGridCommand.MoveToRowStart,
                FluentResultGridCommand.MoveToRowEnd,
                FluentResultGridCommand.SelectColumn,
                FluentResultGridCommand.SelectRow,
                FluentResultGridCommand.ToggleSort,
            ] as const;

            for (const commandId of commandIds) {
                const keyBindings: FluentResultGridKeyBindingMap = {
                    [commandId]: { keyCombination: { code: "F8", altKey: true } },
                };
                expect(
                    getFluentResultGridKeyboardAction(
                        keyboardEvent({ code: "F8", altKey: true }),
                        keyBindings,
                    ),
                    commandId,
                ).to.deep.equal(
                    commandId === FluentResultGridCommand.OpenColumnMenu
                        ? { kind: "openColumnMenu" }
                        : { kind: "command", commandId },
                );
            }
        });

        test("maps Ctrl+Insert to Copy selection", () => {
            const action = getFluentResultGridKeyboardAction(
                keyboardEvent({ code: "Insert", ctrlKey: true, key: "Insert" }),
                {},
            );

            expect(action).to.deep.equal({
                kind: "command",
                commandId: FluentResultGridCommand.CopySelection,
            });
        });

        test("maps fallback select-all and shift-arrow shortcuts", () => {
            expect(
                getFluentResultGridKeyboardAction(
                    keyboardEvent({ code: "KeyA", ctrlKey: true }),
                    {},
                ),
            ).to.deep.equal({
                kind: "command",
                commandId: FluentResultGridCommand.SelectAll,
            });

            expect(
                getFluentResultGridKeyboardAction(
                    keyboardEvent({ code: "ArrowRight", shiftKey: true }),
                    {},
                ),
            ).to.deep.equal({
                kind: "command",
                commandId: FluentResultGridCommand.ExpandSelectionRight,
            });

            expect(
                getFluentResultGridKeyboardAction(
                    keyboardEvent({ code: "KeyA", metaKey: true }),
                    {},
                ),
            ).to.deep.equal({
                kind: "command",
                commandId: FluentResultGridCommand.SelectAll,
            });
        });

        test("maps select-all to the layout's A key on AZERTY keyboards", () => {
            const selectAllBinding: FluentResultGridKeyBindingMap = {
                [FluentResultGridCommand.SelectAll]: {
                    keyCombination: { key: "a", code: "KeyA", ctrlKey: true },
                },
            };
            // On AZERTY the key labelled A reports code KeyQ, and the key labelled Q reports KeyA.
            const azertyA = keyboardEvent({ key: "a", code: "KeyQ", ctrlKey: true });
            const azertyQ = keyboardEvent({ key: "q", code: "KeyA", ctrlKey: true });

            for (const keyBindings of [selectAllBinding, {}]) {
                expect(getFluentResultGridKeyboardAction(azertyA, keyBindings)).to.deep.equal({
                    kind: "command",
                    commandId: FluentResultGridCommand.SelectAll,
                });
                expect(getFluentResultGridKeyboardAction(azertyQ, keyBindings)).to.equal(undefined);
            }
        });

        test("does not intercept workbench modifier combinations", () => {
            const events = [
                keyboardEvent({ code: "Tab", ctrlKey: true }),
                keyboardEvent({ code: "Tab", metaKey: true }),
                keyboardEvent({ code: "Tab", altKey: true }),
                keyboardEvent({ code: "Tab", ctrlKey: true, shiftKey: true }),
                keyboardEvent({ code: "KeyA", ctrlKey: true, shiftKey: true }),
                keyboardEvent({ code: "ArrowRight", altKey: true, shiftKey: true }),
                keyboardEvent({ code: "F10", ctrlKey: true, shiftKey: true }),
            ];

            for (const event of events) {
                expect(getFluentResultGridKeyboardAction(event, {})).to.equal(undefined);
            }
        });

        test("recognizes either platform command modifier", () => {
            expect(
                isFluentResultGridMetaOrCtrlKeyPressed(keyboardEvent({ ctrlKey: true })),
            ).to.equal(true);
            expect(
                isFluentResultGridMetaOrCtrlKeyPressed(keyboardEvent({ metaKey: true })),
            ).to.equal(true);
            expect(isFluentResultGridMetaOrCtrlKeyPressed(keyboardEvent({}))).to.equal(false);
        });

        test("maps column-menu and focus traversal actions", () => {
            expect(
                getFluentResultGridKeyboardAction(keyboardEvent({ code: "ContextMenu" }), {}),
            ).to.deep.equal({ kind: "openColumnMenu" });

            expect(
                getFluentResultGridKeyboardAction(keyboardEvent({ code: "Tab" }), {}),
            ).to.deep.equal({ kind: "moveFocus", forward: true });

            expect(
                getFluentResultGridKeyboardAction(
                    keyboardEvent({ code: "Tab", shiftKey: true }),
                    {},
                ),
            ).to.deep.equal({ kind: "moveFocus", forward: false });
        });

        test("only keyboard-visible container focus reveals the active cell", () => {
            expect(shouldRevealFluentResultGridActiveCell(true, true)).to.equal(true);
            expect(shouldRevealFluentResultGridActiveCell(true, false)).to.equal(false);
            expect(shouldRevealFluentResultGridActiveCell(false, true)).to.equal(false);
        });
    });
});
