/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import {
    CustomDataView,
    ItemMetadata,
    OnRowCountChangedEventArgs,
    OnRowsChangedEventArgs,
    OnSelectedRowIdsChangedEventArgs,
    OnSetItemsCalledEventArgs,
    SlickDataView,
    SlickEvent,
    SlickEventHandler,
    SlickGrid,
} from "@slickgrid-universal/common";
import type { DbCellValue } from "../../../../sharedInterfaces/queryResult";
import type {
    FluentResultGridColumnWindow,
    FluentResultGridColumnWindowingOptions,
    FluentResultGridDataSource,
    FluentResultGridReadPurpose,
    FluentResultGridRow,
} from "../types/fluentResultGridDataSource";
import type { MaybePromise } from "../types/fluentResultGridPrimitives";
import { resolveFluentResultGridColumnWindow } from "./fluentResultGridColumnWindow";
import {
    installFluentResultGridRenderer,
    type FluentResultGridRenderer,
} from "./fluentResultGridRenderer";

/** A grid row object: SlickGrid reads its cells by field name. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SlickData = { [key: string]: any };

export const FLUENT_RESULT_GRID_ROW_NUMBER_FIELD = "_fluentResultGridRowNumber";

/**
 * How long the viewport must be scroll-quiet before a streaming row-count
 * change may relayout the grid. SlickGrid's updateRowCount() reaches
 * scrollTo(), which writes the viewport's scrollTop when the virtual
 * page/offset mapping shifts — mid-drag that teleports the scrollbar thumb
 * (block jumps, sometimes against the drag direction).
 */
export const SCROLL_QUIET_ROW_COUNT_DEFER_MS = 200;

/**
 * Viewport requests that may be outstanding before a scroll waits for one to finish. Each reposition
 * issues up to three, so this allows two positions in flight. Dragging the scrollbar otherwise queues
 * a request for every position passed over, and the rows the user stops at arrive last.
 */
const MAX_PENDING_SCROLL_LOADS = 6;

/** Longest a scroll waits for one of them, in case a request never gets an answer. */
export const DEFERRED_SCROLL_LOAD_TIMEOUT_MS = 500;

/** Wait before a failed request is tried again. Doubles with each failure in a row. */
export const LOAD_RETRY_DELAY_MS = 250;
const MAX_LOAD_RETRIES = 3;

/** Rows SlickGrid may draw beyond the visible ones, on top of one extra screenful. */
const RENDERED_ROW_MARGIN = 6;

export interface FluentResultGridCellValue extends DbCellValue {
    ariaLabel: string;
    invariantCultureDisplayValue: string;
}

export interface FluentResultGridDataRow extends SlickData {
    id: number;
    [FLUENT_RESULT_GRID_ROW_NUMBER_FIELD]: string;
    [key: string]: FluentResultGridCellValue | number | string;
}

export interface FluentResultGridRowStore<T extends SlickData> {
    readonly isFullyInMemory: boolean;
    getLength(): number;
    at(index: number): T;
    /** The row if it is loaded. Never fetches and never moves the loaded windows. */
    peek(index: number): T | undefined;
    getPlaceholder(index: number): T;
    getRange(start: number, end: number): T[];
    getLoadedRange(start: number, end: number): T[];
    getRangeAsync(start: number, end: number): Promise<T[]>;
    setCollectionChangedCallback(callback: (startIndex: number, count: number) => void): void;
    setLength(length: number, resetData?: boolean): void;
    setRows?: (rows: FluentResultGridRow[], length?: number) => number;
    resetAroundIndex?: (index: number, forceReload?: boolean) => void;
    setColumnWindow?: (columnWindow: FluentResultGridColumnWindow | undefined) => boolean;
    /** Grow the fetch window so that it always covers what the grid draws. */
    ensureWindowSize?: (rowCount: number) => void;
    getPendingLoadCount?: () => number;
    setLoadSettledCallback?: (callback: (succeeded: boolean) => void) => void;
    getItems(): T[];
    dispose(): void;
}

export interface FluentResultGridRowFactory<T extends SlickData> {
    createRow: (cells: FluentResultGridRow, absoluteRowIndex: number, columnCount: number) => T;
    createPlaceholderRow: (absoluteRowIndex: number, columnCount: number) => T;
}

export interface FluentResultGridDataViewOptions<T extends SlickData> {
    dataSource: FluentResultGridDataSource;
    columnCount: number;
    windowSize?: number;
    rowFactory?: FluentResultGridRowFactory<T>;
}

interface Range {
    start: number;
    end: number;
}

const defaultWindowSize = 50;

function toInteger(value: number): number {
    return Number.isFinite(value) ? Math.floor(value) : 0;
}

function toNonNegativeInteger(value: number): number {
    return Math.max(0, toInteger(value));
}

function toPositiveInteger(value: number, fallback: number): number {
    const integer = toInteger(value);
    return integer > 0 ? integer : fallback;
}

function clamp(value: number, min: number, max: number): number {
    return Math.min(Math.max(value, min), max);
}

function getRange(startIndex: number, count: number): number[] {
    return Array.from({ length: count }, (_value, index) => startIndex + index);
}

function createDefaultCellValue(cell: DbCellValue | undefined, absoluteRowIndex: number) {
    const displayValue = cell?.isNull ? "NULL" : (cell?.displayValue ?? "");

    return {
        displayValue,
        ariaLabel: displayValue,
        isNull: cell?.isNull ?? false,
        invariantCultureDisplayValue: displayValue,
        // Preserve a source-supplied row id (SOURCE row space) so consumers
        // can resolve the original row after sort/filter reorders display
        // rows; fall back to the absolute display index.
        rowId: cell?.rowId ?? absoluteRowIndex,
        ...(cell?.languageId ? { languageId: cell.languageId } : {}),
    } satisfies FluentResultGridCellValue;
}

export function createFluentResultGridDataRow(
    cells: FluentResultGridRow,
    absoluteRowIndex: number,
    columnCount: number,
): FluentResultGridDataRow {
    const row: FluentResultGridDataRow = {
        id: absoluteRowIndex,
        [FLUENT_RESULT_GRID_ROW_NUMBER_FIELD]: (absoluteRowIndex + 1).toString(),
    };

    for (let columnIndex = 0; columnIndex < columnCount; columnIndex++) {
        row[columnIndex.toString()] = createDefaultCellValue(cells[columnIndex], absoluteRowIndex);
    }

    return row;
}

export function createFluentResultGridPlaceholderRow(
    absoluteRowIndex: number,
    columnCount: number,
): FluentResultGridDataRow {
    return createFluentResultGridDataRow([], absoluteRowIndex, columnCount);
}

function getDefaultRowFactory<T extends SlickData>(): FluentResultGridRowFactory<T> {
    return {
        createRow:
            createFluentResultGridDataRow as unknown as FluentResultGridRowFactory<T>["createRow"],
        createPlaceholderRow:
            createFluentResultGridPlaceholderRow as unknown as FluentResultGridRowFactory<T>["createPlaceholderRow"],
    };
}

class FluentResultGridInMemoryRowStore<T extends SlickData> implements FluentResultGridRowStore<T> {
    public readonly isFullyInMemory = true;
    private collectionChangedCallback?: (startIndex: number, count: number) => void;

    constructor(
        rows: FluentResultGridRow[],
        private readonly columnCount: number,
        private length: number,
        private readonly rowFactory: FluentResultGridRowFactory<T>,
    ) {
        this.rows = rows.map((row, index) => this.rowFactory.createRow(row, index, columnCount));
        this.length = toNonNegativeInteger(length);
    }

    private rows: T[];

    public getLength(): number {
        return this.length;
    }

    public at(index: number): T {
        const normalizedIndex = toInteger(index);
        if (normalizedIndex < 0 || normalizedIndex >= this.length) {
            return this.rowFactory.createPlaceholderRow(normalizedIndex, this.columnCount);
        }

        return (
            this.rows[normalizedIndex] ??
            this.rowFactory.createPlaceholderRow(normalizedIndex, this.columnCount)
        );
    }

    public peek(index: number): T | undefined {
        return index < this.length ? this.rows[index] : undefined;
    }

    public getPlaceholder(index: number): T {
        return this.rowFactory.createPlaceholderRow(index, this.columnCount);
    }

    public getRange(start: number, end: number): T[] {
        const range = normalizeRange(start, end, this.length);
        const rows: T[] = [];

        for (let index = range.start; index < range.end; index++) {
            rows.push(this.at(index));
        }

        return rows;
    }

    public getRangeAsync(start: number, end: number): Promise<T[]> {
        return Promise.resolve(this.getRange(start, end));
    }

    public getLoadedRange(start: number, end: number): T[] {
        return this.getRange(start, end);
    }

    public setCollectionChangedCallback(
        callback: (startIndex: number, count: number) => void,
    ): void {
        this.collectionChangedCallback = callback;
    }

    public setLength(length: number): void {
        const nextLength = toNonNegativeInteger(length);
        if (nextLength === this.length) {
            return;
        }

        const changedStart = Math.min(nextLength, this.length);
        const changedCount = Math.abs(nextLength - this.length);
        this.length = nextLength;
        this.collectionChangedCallback?.(changedStart, changedCount);
    }

    public setRows(rows: FluentResultGridRow[], length = rows.length): number {
        this.rows = rows.map((row, index) =>
            this.rowFactory.createRow(row, index, this.columnCount),
        );
        this.length = toNonNegativeInteger(length);
        return this.length;
    }

    public getItems(): T[] {
        return this.getRange(0, this.length);
    }

    public dispose(): void {
        this.collectionChangedCallback = undefined;
        this.rows = [];
    }
}

class FluentResultGridDataWindow<T extends SlickData> {
    private rows: T[] | undefined;
    private length = 0;
    private offset = -1;
    private requestId = 0;
    private loading = false;
    private complete = false;

    constructor(
        private readonly loadRows: (offset: number, count: number) => MaybePromise<T[]>,
        private readonly createPlaceholderRow: (index: number) => T,
        private readonly loadCompleteCallback: (start: number, end: number) => void,
    ) {}

    public getStartIndex(): number {
        return this.offset;
    }

    public getEndIndex(): number {
        return this.offset + this.length;
    }

    public contains(index: number): boolean {
        return index >= this.getStartIndex() && index < this.getEndIndex();
    }

    public getItem(index: number): T {
        if (this.contains(index) && !this.rows?.[index - this.offset] && !this.loading) {
            this.positionWindow(this.offset, this.length, this.getEndIndex());
        }

        return this.rows?.[index - this.offset] ?? this.createPlaceholderRow(index);
    }

    public getLoadedItem(index: number): T | undefined {
        if (!this.rows || !this.contains(index)) {
            return undefined;
        }

        return this.rows[index - this.offset];
    }

    public invalidate(): void {
        this.rows = undefined;
        this.loading = false;
        this.complete = false;
        this.requestId++;
    }

    public positionWindow(
        offset: number,
        length: number,
        totalItems: number,
        forceReload = false,
    ): void {
        if (forceReload) {
            this.invalidate();
        }
        const totalLength = toNonNegativeInteger(totalItems);
        const nextOffset = clamp(toNonNegativeInteger(offset), 0, totalLength);
        const nextLength = clamp(toNonNegativeInteger(length), 0, totalLength - nextOffset);

        if (
            nextOffset === this.offset &&
            nextLength === this.length &&
            (this.complete || this.loading || nextLength === 0)
        ) {
            return;
        }

        const previousOffset = this.offset;
        const previousLength = this.length;
        const previousRows = this.rows;

        // Streaming result sets commonly grow inside the same viewport
        // window. Preserve the immutable prefix and request only the newly
        // appended suffix instead of retransferring 1, 2, ... N rows.
        if (
            nextOffset === previousOffset &&
            nextLength > previousLength &&
            previousRows !== undefined &&
            this.complete
        ) {
            this.offset = nextOffset;
            this.length = nextLength;
            const suffixOffset = previousOffset + previousLength;
            const suffixLength = nextLength - previousLength;
            const retainedRows = previousRows.slice(0, previousLength);
            const currentRequestId = ++this.requestId;
            this.loading = true;
            this.complete = false;
            Promise.resolve(this.loadRows(suffixOffset, suffixLength)).then(
                (rows) => {
                    if (currentRequestId !== this.requestId) {
                        return;
                    }
                    this.loading = false;
                    if (!Array.isArray(rows)) {
                        return;
                    }
                    const merged = new Array<T>(nextLength);
                    for (let index = 0; index < retainedRows.length; index++) {
                        merged[index] = retainedRows[index];
                    }
                    for (let index = 0; index < rows.length && index < suffixLength; index++) {
                        merged[previousLength + index] = rows[index];
                    }
                    this.rows = merged;
                    this.complete = rows.length >= suffixLength;
                    this.loadCompleteCallback(suffixOffset, suffixOffset + suffixLength);
                },
                () => {
                    if (currentRequestId === this.requestId) {
                        this.loading = false;
                    }
                },
            );
            return;
        }

        if (
            nextOffset === previousOffset &&
            nextLength < previousLength &&
            previousRows !== undefined &&
            this.complete
        ) {
            this.offset = nextOffset;
            this.length = nextLength;
            this.rows = previousRows.slice(0, nextLength);
            this.loading = false;
            this.complete = true;
            this.requestId++;
            return;
        }

        this.offset = nextOffset;
        this.length = nextLength;
        this.rows = undefined;
        this.complete = false;

        const currentRequestId = ++this.requestId;
        if (nextLength === 0) {
            this.loading = false;
            this.complete = true;
            return;
        }

        this.loading = true;
        Promise.resolve(this.loadRows(nextOffset, nextLength)).then(
            (rows) => {
                if (currentRequestId !== this.requestId) {
                    return;
                }

                this.loading = false;
                if (!Array.isArray(rows) || rows.length !== nextLength) {
                    return;
                }

                this.rows = rows;
                this.complete = rows.length >= this.length;
                this.loadCompleteCallback(this.offset, this.offset + this.length);
            },
            () => {
                if (currentRequestId === this.requestId) {
                    this.loading = false;
                }
            },
        );
    }

    public dispose(): void {
        this.invalidate();
        this.length = 0;
        this.offset = -1;
    }
}

class FluentResultGridWindowedRowStore<T extends SlickData> implements FluentResultGridRowStore<T> {
    public readonly isFullyInMemory = false;
    private windowSize: number;
    private pendingLoads = 0;
    private loadSettledCallback?: (succeeded: boolean) => void;
    private bufferWindowBefore: FluentResultGridDataWindow<T>;
    private window: FluentResultGridDataWindow<T>;
    private bufferWindowAfter: FluentResultGridDataWindow<T>;
    private lengthChanged = true;
    private windowSizeChanged = false;
    private disposed = false;
    private collectionChangedCallback?: (startIndex: number, count: number) => void;

    constructor(
        windowSize: number,
        private readonly createPlaceholderRow: (index: number) => T,
        private length: number,
        private readonly loadRows: (
            offset: number,
            count: number,
            columnWindow?: FluentResultGridColumnWindow,
            readPurpose?: FluentResultGridReadPurpose,
        ) => MaybePromise<T[]>,
        private readonly columnWindowingEnabled: boolean,
    ) {
        this.windowSize = toPositiveInteger(windowSize, 1);
        this.columnWindowInitialized = !columnWindowingEnabled;

        const loadCompleteCallback = (start: number, end: number) => {
            if (!this.disposed) {
                this.collectionChangedCallback?.(start, end - start);
            }
        };

        this.bufferWindowBefore = this.createDataWindow(loadCompleteCallback);
        this.window = this.createDataWindow(loadCompleteCallback);
        this.bufferWindowAfter = this.createDataWindow(loadCompleteCallback);
        this.length = toNonNegativeInteger(length);
    }

    private createDataWindow(
        loadCompleteCallback: (start: number, end: number) => void,
    ): FluentResultGridDataWindow<T> {
        return new FluentResultGridDataWindow(
            (offset, count) => {
                const rows = this.loadRows(offset, count, this.columnWindow, "viewport");
                this.pendingLoads++;
                const settle = (succeeded: boolean) => {
                    this.pendingLoads--;
                    // After the window has taken its rows, whether or not the request succeeded.
                    queueMicrotask(() => this.loadSettledCallback?.(succeeded));
                };
                void Promise.resolve(rows).then(
                    // Sources also answer with too few rows when they cannot read them just now.
                    (loaded) => settle(Array.isArray(loaded) && loaded.length >= count),
                    () => settle(false),
                );
                return rows;
            },
            this.createPlaceholderRow,
            loadCompleteCallback,
        );
    }

    private columnWindow: FluentResultGridColumnWindow | undefined;
    private columnWindowInitialized: boolean;

    private createPlaceholderRange(start: number, end: number): T[] {
        return Array.from({ length: end - start }, (_value, index) =>
            this.createPlaceholderRow(start + index),
        );
    }

    public setColumnWindow(columnWindow: FluentResultGridColumnWindow | undefined): boolean {
        if (!this.columnWindowingEnabled) {
            return false;
        }
        const unchanged =
            this.columnWindowInitialized &&
            this.columnWindow?.start === columnWindow?.start &&
            this.columnWindow?.count === columnWindow?.count;
        this.columnWindowInitialized = true;
        if (unchanged) {
            return false;
        }
        this.columnWindow = columnWindow;
        this.invalidateWindows();
        this.lengthChanged = true;
        return true;
    }

    public ensureWindowSize(rowCount: number): void {
        const required = toNonNegativeInteger(rowCount);
        if (required > this.windowSize) {
            this.windowSize = required;
            this.windowSizeChanged = true;
        }
    }

    public getPendingLoadCount(): number {
        return this.pendingLoads;
    }

    public setLoadSettledCallback(callback: (succeeded: boolean) => void): void {
        this.loadSettledCallback = callback;
    }

    public getLength(): number {
        return this.length;
    }

    public setCollectionChangedCallback(
        callback: (startIndex: number, count: number) => void,
    ): void {
        this.collectionChangedCallback = callback;
    }

    public setLength(length: number, resetData = true): void {
        const nextLength = toNonNegativeInteger(length);
        const shouldResetWindows = resetData || nextLength < this.length;
        if (shouldResetWindows) {
            this.invalidateWindows();
        }
        this.lengthChanged = this.lengthChanged || shouldResetWindows;
        this.length = nextLength;
    }

    private invalidateWindows(): void {
        this.bufferWindowBefore.invalidate();
        this.window.invalidate();
        this.bufferWindowAfter.invalidate();
    }

    public at(index: number): T {
        const normalizedIndex = toInteger(index);

        if (normalizedIndex < 0 || normalizedIndex >= this.length) {
            return this.createPlaceholderRow(normalizedIndex);
        }

        return this.getRange(normalizedIndex, normalizedIndex + 1)[0];
    }

    public peek(index: number): T | undefined {
        return this.getLoadedDataFromCurrentWindows(index);
    }

    public getPlaceholder(index: number): T {
        return this.createPlaceholderRow(index);
    }

    public getRange(start: number, end: number): T[] {
        const range = normalizeRange(start, end, this.length);

        if (range.end <= range.start) {
            return [];
        }

        // SlickGrid reads its data synchronously during construction, before
        // setGrid() gives us the horizontal viewport. Keep those reads as
        // placeholders so a wide source never starts an unprojected row
        // generation that competes with the first projected viewport load.
        if (!this.columnWindowInitialized) {
            return this.createPlaceholderRange(range.start, range.end);
        }

        const currentRows = this.getRangeFromCurrentWindows(range.start, range.end);

        if (
            this.lengthChanged ||
            this.windowSizeChanged ||
            range.start < this.bufferWindowBefore.getStartIndex() ||
            range.end > this.bufferWindowAfter.getEndIndex()
        ) {
            const forceReload = this.lengthChanged;
            this.lengthChanged = false;
            this.resetAroundIndex(range.start, forceReload);
        } else if (range.end <= this.bufferWindowBefore.getEndIndex()) {
            const recycledWindow = this.bufferWindowAfter;
            this.bufferWindowAfter = this.window;
            this.window = this.bufferWindowBefore;
            this.bufferWindowBefore = recycledWindow;

            const windowOffset = Math.max(0, this.window.getStartIndex() - this.windowSize);
            this.bufferWindowBefore.positionWindow(
                windowOffset,
                this.window.getStartIndex() - windowOffset,
                this.length,
            );
        } else if (range.start >= this.bufferWindowAfter.getStartIndex()) {
            const recycledWindow = this.bufferWindowBefore;
            this.bufferWindowBefore = this.window;
            this.window = this.bufferWindowAfter;
            this.bufferWindowAfter = recycledWindow;

            // Not a whole window size further on: a window positioned while the result was still short
            // ends early, and nothing would ever load the rows in between.
            const windowOffset = Math.min(this.window.getEndIndex(), this.length);
            this.bufferWindowAfter.positionWindow(
                windowOffset,
                Math.min(this.length - windowOffset, this.windowSize),
                this.length,
            );
        }

        return currentRows;
    }

    public getLoadedRange(start: number, end: number): T[] {
        const range = normalizeRange(start, end, this.length);

        if (range.end <= range.start) {
            return [];
        }

        return this.getPartialLoadedRangeFromCurrentWindows(range.start, range.end);
    }

    public async getRangeAsync(start: number, end: number): Promise<T[]> {
        const range = normalizeRange(start, end, this.length);

        if (range.end <= range.start) {
            return [];
        }

        // A projected viewport row is deliberately sparse. Explicit async
        // reads (autosize/commands) retain the historical full-row contract.
        if (!this.columnWindowingEnabled) {
            const loadedRows = this.getLoadedRangeFromCurrentWindows(range.start, range.end);
            if (loadedRows) {
                return loadedRows;
            }
        }

        const rows = await Promise.resolve(
            this.loadRows(range.start, range.end - range.start, undefined, "authoritative"),
        ).catch(() => []);
        return Array.from(
            { length: range.end - range.start },
            (_value, index) => rows[index] ?? this.createPlaceholderRow(range.start + index),
        );
    }

    public resetAroundIndex(index: number, forceReload = false): void {
        this.lengthChanged = false;
        this.windowSizeChanged = false;
        const targetIndex = clamp(toNonNegativeInteger(index), 0, this.length);
        const halfWindow = Math.floor(this.windowSize / 2);
        const beforeEnd = Math.max(0, targetIndex - halfWindow);
        const beforeStart = Math.max(0, beforeEnd - this.windowSize);

        // The window holding the target row goes first: it is the one on screen.
        const windowStart = beforeEnd;
        const windowEnd = Math.min(windowStart + this.windowSize, this.length);
        this.window.positionWindow(windowStart, windowEnd - windowStart, this.length, forceReload);

        const afterStart = windowEnd;
        const afterEnd = Math.min(afterStart + this.windowSize, this.length);
        this.bufferWindowAfter.positionWindow(
            afterStart,
            afterEnd - afterStart,
            this.length,
            forceReload,
        );
        this.bufferWindowBefore.positionWindow(
            beforeStart,
            beforeEnd - beforeStart,
            this.length,
            forceReload,
        );
    }

    public getItems(): T[] {
        return [];
    }

    public dispose(): void {
        this.disposed = true;
        this.collectionChangedCallback = undefined;
        this.loadSettledCallback = undefined;
        this.bufferWindowBefore.dispose();
        this.window.dispose();
        this.bufferWindowAfter.dispose();
    }

    private getLoadedRangeFromCurrentWindows(start: number, end: number): T[] | undefined {
        const rows: T[] = [];
        for (let index = start; index < end; index++) {
            const row = this.getLoadedDataFromCurrentWindows(index);
            if (!row) {
                return undefined;
            }

            rows.push(row);
        }

        return rows;
    }

    private getPartialLoadedRangeFromCurrentWindows(start: number, end: number): T[] {
        const rows: T[] = [];
        for (let index = start; index < end; index++) {
            const row = this.getLoadedDataFromCurrentWindows(index);
            if (row) {
                rows.push(row);
            }
        }

        return rows;
    }

    private getRangeFromCurrentWindows(start: number, end: number): T[] {
        const rows: T[] = [];
        for (let index = start; index < end; index++) {
            rows.push(this.getDataFromCurrentWindows(index));
        }
        return rows;
    }

    private getLoadedDataFromCurrentWindows(index: number): T | undefined {
        return (
            this.bufferWindowBefore.getLoadedItem(index) ??
            this.bufferWindowAfter.getLoadedItem(index) ??
            this.window.getLoadedItem(index)
        );
    }

    private getDataFromCurrentWindows(index: number): T {
        if (this.bufferWindowBefore.contains(index)) {
            return this.bufferWindowBefore.getItem(index);
        }

        if (this.bufferWindowAfter.contains(index)) {
            return this.bufferWindowAfter.getItem(index);
        }

        if (this.window.contains(index)) {
            return this.window.getItem(index);
        }

        return this.createPlaceholderRow(index);
    }
}

export class FluentResultGridDataView<T extends SlickData> implements CustomDataView<T> {
    public readonly onRowCountChanged = new SlickEvent<OnRowCountChangedEventArgs>(
        "onRowCountChanged",
    );
    public readonly onRowsChanged = new SlickEvent<OnRowsChangedEventArgs>("onRowsChanged");
    public readonly onSelectedRowIdsChanged = new SlickEvent<OnSelectedRowIdsChangedEventArgs>(
        "onSelectedRowIdsChanged",
    );
    public readonly onSetItemsCalled = new SlickEvent<OnSetItemsCalledEventArgs>(
        "onSetItemsCalled",
    );

    private grid: SlickGrid | undefined;
    private renderer: FluentResultGridRenderer | undefined;
    private rowsLoadedListeners: Array<() => void> = [];
    private deferredLoadTimer: ReturnType<typeof setTimeout> | undefined;
    private loadRetryTimer: ReturnType<typeof setTimeout> | undefined;
    private loadRetries = 0;
    private columnsSized = false;
    private gridEventHandler = new SlickEventHandler();
    private disposed = false;
    private pendingAnimationFrame: number | undefined;
    private columnWindow: FluentResultGridColumnWindow | undefined;
    /** Last grid onScroll timestamp — streaming row-count relayouts wait it out. */
    private lastScrollAt = 0;
    private pendingRowCountTimer: ReturnType<typeof setTimeout> | undefined;

    constructor(
        private readonly rowStore: FluentResultGridRowStore<T>,
        private readonly columnWindowing?: FluentResultGridColumnWindowingOptions,
        private readonly sourceColumnCount = 0,
    ) {
        this.rowStore.setCollectionChangedCallback((startIndex, count) => {
            if (this.disposed) {
                return;
            }

            const rows = getRange(startIndex, count);
            this.onRowsChanged.notify({
                rows,
                itemCount: this.getLength(),
                dataView: this as unknown as SlickDataView,
                calledOnRowCountChanged: false,
            });

            const listeners = this.rowsLoadedListeners;
            this.rowsLoadedListeners = [];
            listeners.forEach((listener) => listener());

            if (this.renderer) {
                // Fill the rows in place. invalidateRows() would throw their elements away, and
                // also forget the scroll direction that decides which rows are drawn ahead.
                this.renderer.markRowsChanged(startIndex, startIndex + count);
            } else {
                this.grid?.invalidateRows(rows);
            }
            this.drawFirstTimeIfReady();
            this.scheduleRender();
        });
        this.rowStore.setLoadSettledCallback?.((succeeded) => {
            if (succeeded) {
                this.loadRetries = 0;
            } else {
                this.retryLoad();
            }
            if (this.deferredLoadTimer !== undefined) {
                this.loadViewportWhileScrolling();
            }
        });
    }

    /** Calls back once, as soon as rows arrive and before they are drawn. */
    public onceRowsLoaded(listener: () => void): void {
        this.rowsLoadedListeners.push(listener);
    }

    /** True while a new grid waits for rows and column widths, so that it can draw them at once. */
    public get isAwaitingFirstDraw(): boolean {
        return this.renderer?.isAwaitingFirstDraw ?? false;
    }

    /** Column widths are final, so the grid can draw as soon as it has rows. */
    public markColumnsSized(): void {
        this.columnsSized = true;
        this.drawFirstTimeIfReady();
    }

    private drawFirstTimeIfReady(): void {
        if (!this.renderer?.isAwaitingFirstDraw || !this.columnsSized || !this.grid) {
            return;
        }
        const top = Math.max(0, this.grid.getViewport().top);
        if (this.getLength() === 0 || this.rowStore.peek(top)) {
            this.renderer.releaseFirstDraw();
        }
    }

    public get isFullyInMemory(): boolean {
        return this.rowStore.isFullyInMemory;
    }

    public get hasColumnWindowing(): boolean {
        return this.columnWindowing !== undefined;
    }

    public setGrid(grid: SlickGrid): void {
        this.gridEventHandler.unsubscribeAll();
        this.grid = grid;
        this.renderer = installFluentResultGridRenderer(grid, (index) => this.rowStore.peek(index));
        this.gridEventHandler.subscribe(grid.onViewportChanged, () =>
            this.loadViewportWhileScrolling(),
        );
        this.gridEventHandler.subscribe(grid.onScroll, () => {
            this.lastScrollAt = performance.now();
            this.loadViewportWhileScrolling();
        });
        this.gridEventHandler.subscribe(grid.onColumnsResized, () => this.ensureViewportLoaded());
        this.gridEventHandler.subscribe(grid.onColumnsReordered, () => this.ensureViewportLoaded());
        this.ensureViewportLoaded();
        requestAnimationFrame(() => this.ensureViewportLoaded());
    }

    public getItem(index: number): T {
        // SlickGrid reads one row at a time over everything it draws, which is a wider range than
        // the viewport. Only ensureViewportLoaded() may position the row windows: if these reads
        // moved them too, the two would keep discarding and refetching each other's rows.
        return this.renderer
            ? (this.rowStore.peek(index) ?? this.rowStore.getPlaceholder(index))
            : this.rowStore.at(index);
    }

    public getItemMetadata(_row: number): ItemMetadata | null {
        return null;
    }

    public getLength(): number {
        return this.rowStore.getLength();
    }

    public getItemCount(): number {
        return this.getLength();
    }

    public getFilteredItemCount(): number {
        return this.getLength();
    }

    public getAllSelectedIds(): Array<string | number> {
        return [];
    }

    public getAllSelectedFilteredIds(): Array<string | number> {
        return [];
    }

    public getItems(): T[] {
        return this.rowStore.getItems();
    }

    public getRangeAsync(startIndex: number, length: number): Promise<T[]> {
        const start = toNonNegativeInteger(startIndex);
        return this.rowStore.getRangeAsync(start, start + toNonNegativeInteger(length));
    }

    public getLoadedRange(startIndex: number, length: number): T[] {
        const start = toNonNegativeInteger(startIndex);
        return this.rowStore.getLoadedRange(start, start + toNonNegativeInteger(length));
    }

    public setLength(length: number, resetData = false): void {
        const previous = this.getLength();
        const nextLength = toNonNegativeInteger(length);
        if (previous === nextLength && !resetData) {
            return;
        }

        this.rowStore.setLength(nextLength, resetData);
        if (previous !== nextLength) {
            const notify = () =>
                this.onRowCountChanged.notify({
                    previous,
                    current: nextLength,
                    itemCount: nextLength,
                    dataView: this as unknown as SlickDataView,
                    callingOnRowsChanged: false,
                });
            if (this.renderer && nextLength > previous && !resetData) {
                // SlickgridReact answers by invalidating the grid. Rows added at the end, as results
                // stream in, change nothing that is already drawn.
                this.renderer.keepDrawnRows(notify);
            } else {
                notify();
            }
            this.scheduleRowCountUpdate();
        } else {
            this.grid?.invalidateAllRows();
            this.scheduleRender();
        }

        this.ensureViewportLoaded();
    }

    public setRows(rows: FluentResultGridRow[], length = rows.length): boolean {
        const previous = this.getLength();
        const nextLength = this.rowStore.setRows?.(rows, length);
        if (nextLength === undefined) {
            return false;
        }

        if (previous !== nextLength) {
            this.onRowCountChanged.notify({
                previous,
                current: nextLength,
                itemCount: nextLength,
                dataView: this as unknown as SlickDataView,
                callingOnRowsChanged: false,
            });
            this.scheduleRowCountUpdate();
        }

        if (nextLength > 0) {
            this.onRowsChanged.notify({
                rows: getRange(0, nextLength),
                itemCount: nextLength,
                dataView: this as unknown as SlickDataView,
                calledOnRowCountChanged: previous !== nextLength,
            });
        }
        this.grid?.invalidateAllRows();
        this.scheduleRender();
        this.ensureViewportLoaded();
        return true;
    }

    public refresh(startIndex = 0): void {
        if (this.columnWindowing) {
            if (!this.grid) {
                return;
            }
            this.grid.invalidateAllRows();
            this.grid.updateRowCount();
            this.scheduleRender();
            this.ensureViewportLoaded();
            return;
        }
        this.rowStore.resetAroundIndex?.(toNonNegativeInteger(startIndex), true);

        this.grid?.invalidateAllRows();
        this.grid?.updateRowCount();
        this.scheduleRender();
        this.ensureViewportLoaded();
    }

    private loadViewportWhileScrolling(): void {
        if ((this.rowStore.getPendingLoadCount?.() ?? 0) >= MAX_PENDING_SCROLL_LOADS) {
            // Once a request finishes, load whatever is on screen by then.
            this.deferredLoadTimer ??= setTimeout(
                () => this.ensureViewportLoaded(),
                DEFERRED_SCROLL_LOAD_TIMEOUT_MS,
            );
            return;
        }
        this.ensureViewportLoaded();
    }

    /** Drawing never loads rows, so without this a failed request leaves blank rows until a scroll. */
    private retryLoad(): void {
        if (
            this.disposed ||
            this.loadRetryTimer !== undefined ||
            this.loadRetries >= MAX_LOAD_RETRIES
        ) {
            return;
        }
        this.loadRetryTimer = setTimeout(
            () => {
                this.loadRetryTimer = undefined;
                this.ensureViewportLoaded();
            },
            LOAD_RETRY_DELAY_MS * 2 ** this.loadRetries++,
        );
    }

    private clearDeferredLoad(): void {
        clearTimeout(this.deferredLoadTimer);
        this.deferredLoadTimer = undefined;
    }

    public ensureViewportLoaded(): void {
        this.clearDeferredLoad();
        if (!this.grid || this.disposed) {
            return;
        }

        const viewport = this.grid.getViewport();
        const length = this.getLength();
        if (length <= 0) {
            return;
        }

        const start = Math.max(0, viewport.top);
        const end = Math.min(length, Math.max(start + 1, viewport.bottom + 1));
        if (this.columnWindowing) {
            const nextColumnWindow = resolveFluentResultGridColumnWindow({
                columns: this.grid.getColumns(),
                sourceColumnCount: this.sourceColumnCount,
                viewport,
                frozenColumnIndex: this.grid.getOptions().frozenColumn,
                activeCellIndex: this.grid.getActiveCell()?.cell,
                options: this.columnWindowing,
                currentWindow: this.columnWindow,
            });
            if (this.rowStore.setColumnWindow?.(nextColumnWindow)) {
                this.columnWindow = nextColumnWindow;
                this.grid.invalidateAllRows();
                this.scheduleRender();
            }
        }
        this.rowStore.ensureWindowSize?.(2 * (end - start) + RENDERED_ROW_MARGIN);
        this.rowStore.getRange(start, end);
    }

    public destroy(): void {
        this.dispose();
    }

    public dispose(): void {
        this.disposed = true;
        if (this.pendingAnimationFrame !== undefined) {
            cancelAnimationFrame(this.pendingAnimationFrame);
            this.pendingAnimationFrame = undefined;
        }
        if (this.pendingRowCountTimer !== undefined) {
            clearTimeout(this.pendingRowCountTimer);
            this.pendingRowCountTimer = undefined;
        }
        this.gridEventHandler.unsubscribeAll();
        this.clearDeferredLoad();
        clearTimeout(this.loadRetryTimer);
        this.grid = undefined;
        this.renderer = undefined;
        this.rowsLoadedListeners = [];
        this.rowStore.dispose();
    }

    private scheduleRowCountUpdate(): void {
        if (!this.grid || this.disposed) {
            return;
        }

        // SlickGrid's updateRowCount() reaches scrollTo(), which WRITES the
        // viewport's scrollTop whenever the virtual page/offset mapping
        // shifts. Doing that while the user is scrolling teleports the
        // scrollbar thumb mid-drag: block jumps, sometimes OPPOSITE to the
        // drag direction (streaming runs made grids jerky until the run
        // finished). Streaming row growth therefore waits for a scroll-quiet
        // window; the deferred update also coalesces the relayout burst.
        if (performance.now() - this.lastScrollAt < SCROLL_QUIET_ROW_COUNT_DEFER_MS) {
            if (this.pendingRowCountTimer === undefined) {
                this.pendingRowCountTimer = setTimeout(() => {
                    this.pendingRowCountTimer = undefined;
                    this.scheduleRowCountUpdate();
                }, SCROLL_QUIET_ROW_COUNT_DEFER_MS);
            }
            return;
        }

        this.grid.updateRowCount();
        this.scheduleRender();
    }

    private scheduleRender(): void {
        if (!this.grid || this.disposed || this.pendingAnimationFrame !== undefined) {
            return;
        }

        this.pendingAnimationFrame = requestAnimationFrame(() => {
            this.pendingAnimationFrame = undefined;
            if (!this.disposed) {
                this.grid?.render();
            }
        });
    }
}

export function createFluentResultGridDataView<T extends SlickData = FluentResultGridDataRow>(
    options: FluentResultGridDataViewOptions<T>,
): FluentResultGridDataView<T> {
    const rowFactory = options.rowFactory ?? getDefaultRowFactory<T>();
    const columnCount = toNonNegativeInteger(options.columnCount);

    const { dataSource } = options;

    if (dataSource.kind === "rows") {
        return new FluentResultGridDataView(
            new FluentResultGridInMemoryRowStore(
                dataSource.rows,
                columnCount,
                dataSource.rowCount ?? dataSource.rows.length,
                rowFactory,
            ),
        );
    }

    return new FluentResultGridDataView(
        new FluentResultGridWindowedRowStore(
            options.windowSize ?? defaultWindowSize,
            (index) => rowFactory.createPlaceholderRow(index, columnCount),
            dataSource.rowCount,
            async (offset, count, columnWindow, readPurpose) => {
                const rows = await dataSource.getRows(offset, count, columnWindow, readPurpose);
                if (!Array.isArray(rows)) {
                    return rows;
                }

                return rows.map((row, rowOffset) =>
                    rowFactory.createRow(row, offset + rowOffset, columnCount),
                );
            },
            dataSource.columnWindowing !== undefined,
        ),
        dataSource.columnWindowing,
        columnCount,
    );
}

function normalizeRange(start: number, end: number, length: number): Range {
    const normalizedLength = toNonNegativeInteger(length);
    const normalizedStart = clamp(toNonNegativeInteger(start), 0, normalizedLength);
    const normalizedEnd = clamp(toNonNegativeInteger(end), normalizedStart, normalizedLength);
    return { start: normalizedStart, end: normalizedEnd };
}
