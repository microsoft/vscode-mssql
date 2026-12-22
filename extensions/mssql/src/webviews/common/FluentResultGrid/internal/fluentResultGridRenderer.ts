/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import type { Column, SlickEvent, SlickGrid, SlickRange } from "@slickgrid-universal/common";
import {
    FLUENT_RESULT_GRID_NULL_CELL_CSS_CLASS,
    getFluentResultGridCellContentResolver,
    type FluentResultGridCellContent,
    type FluentResultGridCellContentResolver,
} from "./fluentResultGridCellContent";
import { FLUENT_RESULT_GRID_ROW_NUMBER_COLUMN_ID } from "./fluentResultGridConstants";

/**
 * Draws result cells faster than SlickGrid's general-purpose renderer.
 *
 * SlickGrid builds every cell from scratch: a formatter call, an event, several attribute writes and
 * a nested element. Result cells are almost all plain text, so here a row is one clone of a prepared
 * template whose cells only need their text filled in. Anything else, such as XML and JSON links,
 * still goes through SlickGrid.
 *
 * The methods are replaced on one grid instance, so other SlickGrid users are unaffected. They are
 * not public API: if a SlickGrid upgrade removes one, nothing is installed and SlickGrid draws.
 */
export interface FluentResultGridRenderer {
    /** True until the first draw. See {@link FIRST_DRAW_TIMEOUT_MS}. */
    readonly isAwaitingFirstDraw: boolean;
    releaseFirstDraw(): void;
    /** Redraw these rows, keeping their elements, the next time the grid renders. */
    markRowsChanged(startRow: number, endRowExclusive: number): void;
    /** Runs an action during which attempts to invalidate every row are ignored. */
    keepDrawnRows(action: () => void): void;
}

/** Returns the row if it is loaded. Must not fetch. */
export type FluentResultGridRowReader = (row: number) => Record<string, unknown> | undefined;

export const FLUENT_RESULT_GRID_TEXT_CELL_CSS_CLASS = "fluent-result-grid-text-cell";
const ROW_NUMBER_CSS_CLASS = "fluent-result-grid-row-number";

/**
 * A new grid used to draw blank rows, then values, then again with measured column widths. The first
 * draw instead waits for rows and widths, but never longer than this, so slow data still shows a grid.
 */
export const FIRST_DRAW_TIMEOUT_MS = 120;

/** Fraction of a viewport drawn off-screen on each side. SlickGrid draws a whole one. */
const HORIZONTAL_OVERSCAN = 1 / 3;

/** Rows are drawn ahead again this long after the last big jump or sideways movement. */
const SCROLL_SETTLE_MS = 100;

/** Rows kept above and below the screen while moving sideways, in case the next movement is vertical. */
const SIDEWAYS_ROW_MARGIN = 10;

const BLANK_CONTENT: FluentResultGridCellContent = { text: "", isNull: false, needsElement: false };

interface RenderedRange {
    top: number;
    bottom: number;
    leftPx: number;
    rightPx: number;
}

interface RowCacheEntry {
    cellColSpans: number[];
    cellNodesByColumnIdx: HTMLElement[];
    cellRenderQueue: number[];
}

interface FrameThrottle {
    enqueue(): void;
    dequeue(): void;
}

/** The SlickGrid members used here, most of which it declares protected. */
interface SlickGridInternals {
    readonly initialized: boolean;
    readonly columns: Column[];
    readonly columnPosLeft: number[];
    readonly columnPosRight: number[];
    readonly _headers: HTMLElement[];
    readonly headerColumnWidthDiff: number;
    readonly _lastColumnGridMenuCompensation: number;
    readonly scrollbarDimensions: { width: number } | undefined;
    readonly rowsCache: Record<number, RowCacheEntry>;
    readonly cellCssClassesByCell: Record<number, Record<string, string> | undefined>;
    readonly onBeforeAppendCell: SlickEvent;
    readonly onSelectedRowsChanged: SlickEvent;
    readonly activeRow: number;
    readonly activeCell: number;
    readonly scrollTop: number;
    readonly lastRenderedScrollTop: number;
    readonly viewportW: number;
    readonly viewportH: number;
    readonly canvasWidth: number;
    activeCellNode: HTMLElement | null;
    selectedRanges: SlickRange[];
    selectionBottomRow: number;
    selectionRightCell: number;
    scrollThrottle: FrameThrottle;
    appendRowHtml(
        left: HTMLElement[],
        right: HTMLElement[],
        row: number,
        range: RenderedRange,
        dataLength: number,
    ): void;
    appendCellHtml(
        parent: HTMLElement,
        row: number,
        cell: number,
        colspan: number,
        rowspan: number,
        metadata: unknown,
        item: unknown,
    ): void;
    applyColumnHeaderWidths(): void;
    applyRowTopOffset(rowNode: HTMLElement, row: number): void;
    cleanUpAndRenderCells(range: RenderedRange): void;
    ensureCellNodesInRowsCache(row: number): void;
    getCellNode(row: number, cell: number): HTMLElement | null;
    getDataItem(row: number): unknown;
    getOptions(): ReturnType<SlickGrid["getOptions"]>;
    getRenderedRange(viewportTop?: number, viewportLeft?: number): RenderedRange;
    getSelectedRows(): number[];
    getUID(): string;
    getViewportInnerWidth(): number;
    getVisibleColumns(): Column[];
    getVisibleRange(viewportTop?: number, viewportLeft?: number): RenderedRange;
    handleSelectedRangesChanged(event: unknown, ranges: SlickRange[]): void;
    invalidateAllRows(): void;
    isFrozenRowIdx(row: number): boolean;
    readonly scrollLeft: number;
    readonly lastRenderedScrollLeft: number;
    removeRowFromCache(row: number): void;
    render(): void;
    updateColumnCaches(): void;
    renderRows(range: RenderedRange): void;
}

const requiredMethods = [
    "appendRowHtml",
    "appendCellHtml",
    "applyColumnHeaderWidths",
    "applyRowTopOffset",
    "cleanUpAndRenderCells",
    "ensureCellNodesInRowsCache",
    "getCellNode",
    "getDataItem",
    "getOptions",
    "getRenderedRange",
    "getSelectedRows",
    "getUID",
    "getViewportInnerWidth",
    "getVisibleColumns",
    "getVisibleRange",
    "handleSelectedRangesChanged",
    "invalidateAllRows",
    "isFrozenRowIdx",
    "removeRowFromCache",
    "render",
    "renderRows",
    "updateColumnCaches",
] as const satisfies ReadonlyArray<keyof SlickGridInternals>;

interface CellTemplate {
    column: Column;
    cssClass: string | undefined;
    isFrozen: boolean;
    className: string;
    node: HTMLElement;
    /** Undefined when only SlickGrid knows how to draw this column. */
    resolveContent: FluentResultGridCellContentResolver | undefined;
}

interface RowTemplate {
    cells: number[];
    cellTemplates: CellTemplate[];
    leftCellCount: number;
    left: HTMLElement;
    right: HTMLElement | undefined;
}

/** What cells of one row have in common, looked up once per row. */
interface RowState {
    row: number;
    item: Record<string, unknown> | undefined;
    selectedRanges: readonly SlickRange[];
    extraClasses: Record<string, string> | undefined;
}

/** The rows covered by any of the ranges, in ascending order without duplicates. */
export function getRowsInRanges(ranges: readonly SlickRange[]): number[] {
    const rows = new Set<number>();
    for (const range of ranges) {
        for (let row = range.fromRow; row <= range.toRow; row++) {
            rows.add(row);
        }
    }
    return Array.from(rows).sort((a, b) => a - b);
}

/** The columns to draw: frozen ones, plus those that intersect the horizontal range. */
export function getCellsInRange(
    columns: ReadonlyArray<Pick<Column, "hidden" | "alwaysRenderColumn">>,
    columnLeft: readonly number[],
    columnRight: readonly number[],
    frozenColumn: number,
    range: Pick<RenderedRange, "leftPx" | "rightPx">,
): number[] {
    const cells: number[] = [];
    for (let cell = 0; cell < columns.length; cell++) {
        const column = columns[cell];
        if (!column || column.hidden) {
            continue;
        }
        if (
            cell <= frozenColumn ||
            column.alwaysRenderColumn ||
            (columnRight[cell] > range.leftPx && columnLeft[cell] <= range.rightPx)
        ) {
            cells.push(cell);
        }
    }
    return cells;
}

/**
 * Runs the action at most once per frame, and always before that frame is painted: browsers send scroll
 * events ahead of animation frame callbacks.
 */
export function createFrameThrottle(action: () => void): FrameThrottle {
    let frame: number | undefined;
    return {
        enqueue: () => {
            frame ??= requestAnimationFrame(() => {
                frame = undefined;
                action();
            });
        },
        dequeue: () => {
            if (frame !== undefined) {
                cancelAnimationFrame(frame);
                frame = undefined;
            }
        },
    };
}

class Renderer implements FluentResultGridRenderer {
    public isAwaitingFirstDraw = true;

    private readonly grid: SlickGridInternals;
    private readonly drawCellWithSlickGrid: SlickGridInternals["appendCellHtml"];
    private readonly renderWithSlickGrid: () => void;
    private readonly cellTemplates: CellTemplate[] = [];
    private readonly drawnItems = new WeakMap<RowCacheEntry, unknown>();
    private rowTemplate: RowTemplate | undefined;
    private rowTemplateRange: RenderedRange | undefined;
    private selectedRanges: readonly SlickRange[] = [];
    private changedRows: Array<{ start: number; end: number }> = [];
    private isKeepingRows = false;
    private lastJumpAt = Number.NEGATIVE_INFINITY;
    private jumpSettleTimer: ReturnType<typeof setTimeout> | undefined;
    private offscreenActiveRow: number | undefined;
    private isJumping = false;
    private isMovingSideways = false;
    private sidewaysSettleTimer: ReturnType<typeof setTimeout> | undefined;
    private outlineImage = "";
    private outlineRow: HTMLElement | undefined;
    /** The column positions that the drawn rows were last completed for. */
    private completedColumnPositions: readonly number[] | undefined;
    /** Rows drawn without cells because the scrollbar is being dragged past them. */
    private readonly outlineRows = new WeakSet<RowCacheEntry>();

    constructor(
        slickGrid: SlickGrid,
        public readRow: FluentResultGridRowReader,
    ) {
        const grid = slickGrid as unknown as SlickGridInternals;
        this.grid = grid;

        this.renderWithSlickGrid = grid.render.bind(grid);
        grid.render = () => this.render();
        // SlickGrid delays big jumps with a timer that can fire after the frame is painted, which shows
        // an empty grid for that frame.
        grid.scrollThrottle = createFrameThrottle(() => grid.render());

        grid.applyColumnHeaderWidths = () => this.applyColumnHeaderWidths();

        const getRenderedRange = grid.getRenderedRange.bind(grid);
        grid.getRenderedRange = (top, left) =>
            this.trimRenderedRange(getRenderedRange(top, left), grid.getVisibleRange(top, left));

        const appendRowHtml = grid.appendRowHtml.bind(grid);
        grid.appendRowHtml = (left, right, row, range, dataLength) => {
            if (row >= dataLength || !this.canUseTemplates()) {
                appendRowHtml(left, right, row, range, dataLength);
                return;
            }
            this.appendRow(left, right, row, range);
        };

        this.drawCellWithSlickGrid = grid.appendCellHtml.bind(grid);
        grid.appendCellHtml = (parent, row, cell, colspan, rowspan, metadata, item) => {
            if (colspan !== 1 || rowspan !== 1 || metadata || !this.canUseTemplates()) {
                this.drawCellWithSlickGrid(parent, row, cell, colspan, rowspan, metadata, item);
                return;
            }
            parent.appendChild(this.createCell(this.getRowState(row), cell));
            grid.rowsCache[row].cellRenderQueue.push(cell);
            grid.rowsCache[row].cellColSpans[cell] = 1;
        };

        const invalidateAllRows = grid.invalidateAllRows.bind(grid);
        grid.invalidateAllRows = () => {
            if (!this.isKeepingRows) {
                invalidateAllRows();
            }
        };

        const getCellNode = grid.getCellNode.bind(grid);
        grid.getCellNode = (row, cell) => {
            // Activating or measuring a cell needs its element, so it cannot wait.
            this.releaseFirstDraw();
            if (grid.rowsCache[row] && this.outlineRows.has(grid.rowsCache[row])) {
                const wasJumping = this.isJumping;
                this.isJumping = false;
                grid.removeRowFromCache(row);
                grid.renderRows({ ...grid.getRenderedRange(), top: row, bottom: row });
                this.isJumping = wasJumping;
            }
            return getCellNode(row, cell);
        };

        const handleSelectedRangesChanged = grid.handleSelectedRangesChanged.bind(grid);
        const getSelectedRows = grid.getSelectedRows.bind(grid);
        let slickGridOwnsSelection = false;
        grid.handleSelectedRangesChanged = (event, ranges) => {
            // onSelectedRowsChanged reports every selected row, which takes a second for 100,000 of
            // them. Nothing here listens to it. If that changes, let SlickGrid do all the work.
            slickGridOwnsSelection = grid.onSelectedRowsChanged.subscriberCount > 0;
            if (slickGridOwnsSelection) {
                this.selectedRanges = [];
                handleSelectedRangesChanged(event, ranges);
                return;
            }
            this.selectRanges(ranges);
        };
        grid.getSelectedRows = () =>
            slickGridOwnsSelection ? getSelectedRows() : getRowsInRanges(this.selectedRanges);

        setTimeout(() => this.releaseFirstDraw(), FIRST_DRAW_TIMEOUT_MS);
    }

    public releaseFirstDraw(): void {
        if (this.isAwaitingFirstDraw) {
            this.isAwaitingFirstDraw = false;
            this.grid.render();
        }
    }

    public markRowsChanged(startRow: number, endRowExclusive: number): void {
        this.changedRows.push({ start: startRow, end: endRowExclusive });
    }

    public keepDrawnRows(action: () => void): void {
        this.isKeepingRows = true;
        try {
            action();
        } finally {
            this.isKeepingRows = false;
        }
    }

    private render(): void {
        const { grid } = this;
        // False before init() and after destroy(), when a timer here may still fire.
        if (this.isAwaitingFirstDraw || !grid.initialized) {
            return;
        }

        if (Math.abs(grid.scrollTop - grid.lastRenderedScrollTop) > grid.viewportH) {
            this.lastJumpAt = performance.now();
            clearTimeout(this.jumpSettleTimer);
            this.isJumping = true;
            this.jumpSettleTimer = setTimeout(() => {
                this.isJumping = false;
                grid.render();
            }, SCROLL_SETTLE_MS);
        }
        // SlickGrid replaces this array whenever a width changes.
        const haveColumnsMoved = grid.columnPosRight !== this.completedColumnPositions;
        if (
            !this.isJumping ||
            haveColumnsMoved ||
            grid.scrollLeft !== grid.lastRenderedScrollLeft
        ) {
            this.removeOutlineRows();
        }
        this.trackSidewaysMovement();
        this.redrawChangedRows();
        if (haveColumnsMoved) {
            // SlickGrid adds cells to drawn rows only after a sideways scroll. Narrower columns bring
            // others into view without one.
            this.completedColumnPositions = grid.columnPosRight;
            grid.cleanUpAndRenderCells(grid.getRenderedRange());
        }
        this.renderWithSlickGrid();
        this.completeActiveRow();
    }

    /**
     * SlickGrid's version measures each header before setting its width, so the browser lays the page
     * out again for every column. This one measures at most once, before changing anything.
     */
    private applyColumnHeaderWidths(): void {
        const { grid } = this;
        if (!grid.initialized) {
            return;
        }
        const options = grid.getOptions();
        const columns = grid.getVisibleColumns();
        let menuWidth = 0;
        if (options.enableGridMenu) {
            // Room for the menu button and the resize handle, needed once the columns fill the grid.
            const total = columns.reduce((sum, column) => sum + (column.width || 0), 0);
            if (total >= grid.getViewportInnerWidth()) {
                menuWidth =
                    grid._lastColumnGridMenuCompensation +
                    (grid.scrollbarDimensions?.width ? 0 : (options.gridMenu?.menuWidth ?? 18));
            }
        }

        let index = 0;
        for (const { children } of grid._headers) {
            for (let i = 0; i < children.length; i++) {
                const width = (columns[index++]?.width || 0) - grid.headerColumnWidthDiff;
                (children[i] as HTMLElement).style.width =
                    `${i === children.length - 1 ? width - menuWidth : width}px`;
            }
        }
        grid.updateColumnCaches();
    }

    private trackSidewaysMovement(): void {
        const { grid } = this;
        if (grid.scrollTop !== grid.lastRenderedScrollTop) {
            this.isMovingSideways = false;
        } else if (grid.scrollLeft !== grid.lastRenderedScrollLeft) {
            this.isMovingSideways = true;
            clearTimeout(this.sidewaysSettleTimer);
            this.sidewaysSettleTimer = setTimeout(() => {
                this.isMovingSideways = false;
                grid.render();
            }, SCROLL_SETTLE_MS);
        }
    }

    /**
     * SlickGrid keeps the active row in the page while it is scrolled out of view, but does not add
     * the columns that are scrolled into view meanwhile. They are missing when the row comes back.
     */
    private completeActiveRow(): void {
        const { grid } = this;
        const { activeRow } = grid;
        const range = grid.getRenderedRange();
        if (activeRow < range.top || activeRow > range.bottom) {
            this.offscreenActiveRow = activeRow;
            return;
        }
        if (this.offscreenActiveRow === activeRow) {
            grid.cleanUpAndRenderCells({ ...range, top: activeRow, bottom: activeRow });
        }
        this.offscreenActiveRow = undefined;
    }

    /** SlickGrid then draws them again, with cells. */
    private removeOutlineRows(): void {
        const { grid } = this;
        for (const key of Object.keys(grid.rowsCache)) {
            if (this.outlineRows.has(grid.rowsCache[Number(key)])) {
                grid.removeRowFromCache(Number(key));
            }
        }
    }

    /** Looks like a row of empty cells, but is a single element. */
    private createOutlineRow(template: RowTemplate): HTMLElement {
        const { grid } = this;
        const line = "var(--fluent-result-grid-vertical-gridline-color)";
        const stops = template.cells
            .slice(template.leftCellCount)
            .map((cell) => grid.columnPosRight[cell])
            .map((x) => `transparent ${x - 1}px,${line} ${x - 1}px ${x}px,transparent ${x}px`);
        const image = `linear-gradient(to right,${stops.join(",")})`;
        if (this.outlineImage !== image || !this.outlineRow) {
            this.outlineImage = image;
            this.outlineRow = document.createElement("div");
            this.outlineRow.setAttribute("role", "row");
            this.outlineRow.style.setProperty("--fluent-result-grid-column-lines", image);
        }
        return this.outlineRow;
    }

    private trimRenderedRange(range: RenderedRange, visible: RenderedRange): RenderedRange {
        const { grid } = this;
        const overscan = Math.round(grid.viewportW * HORIZONTAL_OVERSCAN);
        range.leftPx = Math.max(0, visible.leftPx - overscan);
        range.rightPx = Math.min(grid.canvasWidth, visible.rightPx + overscan);

        let margin = Number.POSITIVE_INFINITY;
        if (performance.now() - this.lastJumpAt < SCROLL_SETTLE_MS) {
            // The scrollbar is being dragged past whole screens. Rows drawn ahead would be thrown
            // away unseen.
            margin = grid.getOptions().minRowBuffer ?? 0;
        } else if (this.isMovingSideways) {
            // Every row drawn ahead needs the new columns too.
            margin = SIDEWAYS_ROW_MARGIN;
        }
        range.top = Math.max(range.top, visible.top - margin);
        range.bottom = Math.min(range.bottom, visible.bottom + margin);
        return range;
    }

    /** False when an option or listener is in use that the templates do not support. */
    private canUseTemplates(): boolean {
        const options = this.grid.getOptions();
        return (
            !options.enableCellRowSpan &&
            !options.enableVariableRowHeight &&
            !options.dataItemColumnValueExtractor &&
            this.grid.onBeforeAppendCell.subscriberCount === 0
        );
    }

    private getRowState(row: number): RowState {
        return {
            row,
            item: this.readRow(row),
            selectedRanges: this.selectedRanges.filter(
                (range) => row >= range.fromRow && row <= range.toRow,
            ),
            extraClasses: this.grid.cellCssClassesByCell[row],
        };
    }

    private getCellTemplate(cell: number): CellTemplate {
        const { grid } = this;
        const column = grid.columns[cell];
        const isFrozen = cell <= (grid.getOptions().frozenColumn ?? -1);
        const cached = this.cellTemplates[cell];
        if (
            cached?.column === column &&
            cached.cssClass === column.cssClass &&
            cached.isFrozen === isFrozen
        ) {
            return cached;
        }

        const className =
            `slick-cell l${cell} r${cell}` +
            (column.cssClass ? ` ${column.cssClass}` : "") +
            (column.id === FLUENT_RESULT_GRID_ROW_NUMBER_COLUMN_ID
                ? ` ${ROW_NUMBER_CSS_CLASS}`
                : "") +
            (isFrozen ? " frozen" : "") +
            ` ${FLUENT_RESULT_GRID_TEXT_CELL_CSS_CLASS}`;
        const node = document.createElement("div");
        node.className = className;
        node.setAttribute("role", "gridcell");
        node.setAttribute("aria-describedby", `${grid.getUID()}${column.id}`);
        node.tabIndex = -1;
        node.appendChild(document.createTextNode(""));

        const template: CellTemplate = {
            column,
            cssClass: column.cssClass,
            isFrozen,
            className,
            node,
            resolveContent: getFluentResultGridCellContentResolver(column.formatter),
        };
        this.cellTemplates[cell] = template;
        return template;
    }

    private getRowTemplate(range: RenderedRange): RowTemplate {
        // SlickGrid passes the same range object for every row of one render.
        if (this.rowTemplate && this.rowTemplateRange === range) {
            return this.rowTemplate;
        }

        const { grid } = this;
        const frozenColumn = grid.getOptions().frozenColumn ?? -1;
        const cells = getCellsInRange(
            grid.columns,
            grid.columnPosLeft,
            grid.columnPosRight,
            frozenColumn,
            range,
        );
        const cellTemplates = cells.map((cell) => this.getCellTemplate(cell));
        const hasRightPane = frozenColumn >= 0;
        const current = this.rowTemplate;
        this.rowTemplateRange = range;
        if (
            current &&
            (current.right !== undefined) === hasRightPane &&
            current.cellTemplates.length === cellTemplates.length &&
            current.cellTemplates.every((template, index) => template === cellTemplates[index])
        ) {
            return current;
        }

        const createRow = () => {
            const node = document.createElement("div");
            node.setAttribute("role", "row");
            return node;
        };
        const left = createRow();
        const right = hasRightPane ? createRow() : undefined;
        let leftCellCount = 0;
        cells.forEach((cell, index) => {
            const isRight = right !== undefined && cell > frozenColumn;
            (isRight ? right : left).appendChild(cellTemplates[index].node.cloneNode(true));
            leftCellCount += isRight ? 0 : 1;
        });
        this.rowTemplate = { cells, cellTemplates, leftCellCount, left, right };
        return this.rowTemplate;
    }

    private appendRow(
        leftRows: HTMLElement[],
        rightRows: HTMLElement[],
        row: number,
        range: RenderedRange,
    ): void {
        const { grid } = this;
        const template = this.getRowTemplate(range);
        const state = this.getRowState(row);
        const entry = grid.rowsCache[row];
        const isActive = row === grid.activeRow && grid.getOptions().showCellSelection;
        const className =
            "ui-widget-content slick-row" +
            (grid.isFrozenRowIdx(row) ? " frozen" : "") +
            (isActive ? " active" : "") +
            (row % 2 === 1 ? " odd" : " even");

        const cloneRow = (source: HTMLElement) => {
            const node = source.cloneNode(true) as HTMLElement;
            node.className = className;
            node.dataset.row = row.toString();
            grid.applyRowTopOffset(node, row);
            return node;
        };
        const left = cloneRow(template.left);
        leftRows.push(left);
        const isOutline =
            this.isJumping &&
            template.right !== undefined &&
            !state.item &&
            !isActive &&
            state.selectedRanges.length === 0 &&
            !state.extraClasses;
        const right =
            template.right &&
            cloneRow(isOutline ? this.createOutlineRow(template) : template.right);
        if (right) {
            rightRows.push(right);
        }
        if (isOutline) {
            right!.classList.add("fluent-result-grid-outline-row");
            this.outlineRows.add(entry);
        }
        const cellCount = isOutline ? template.leftCellCount : template.cells.length;

        let node = left.firstElementChild as HTMLElement | null;
        for (let index = 0; index < cellCount; index++) {
            if (index === template.leftCellCount) {
                node = right!.firstElementChild as HTMLElement | null;
            }
            const next = node!.nextElementSibling as HTMLElement | null;
            const cell = template.cells[index];
            entry.cellNodesByColumnIdx[cell] = this.drawCell(node!, state, cell);
            entry.cellColSpans[cell] = 1;
            node = next;
        }
        if (row === grid.activeRow) {
            this.appendActiveCell(entry, state, right ?? left);
        }
        this.drawnItems.set(entry, state.item);
    }

    /**
     * SlickGrid keeps the active cell in the page while it is scrolled out of view sideways, but only
     * finds it again after a full redraw if its column is drawn. Without it the arrow keys do nothing
     * until the next click.
     */
    private appendActiveCell(entry: RowCacheEntry, state: RowState, parent: HTMLElement): void {
        const { activeCell, columns } = this.grid;
        const column = columns[activeCell];
        if (!column || column.hidden || entry.cellNodesByColumnIdx[activeCell]) {
            return;
        }
        const node = this.createCell(state, activeCell);
        parent.appendChild(node);
        entry.cellNodesByColumnIdx[activeCell] = node;
        entry.cellColSpans[activeCell] = 1;
    }

    private createCell(state: RowState, cell: number): HTMLElement {
        const node = this.getCellTemplate(cell).node.cloneNode(true) as HTMLElement;
        return this.drawCell(node, state, cell);
    }

    /**
     * Puts the current value into a cell element. Returns the element now holding it, which is a
     * different one when the cell changes between plain text and a link.
     */
    private drawCell(node: HTMLElement, state: RowState, cell: number): HTMLElement {
        const template = this.getCellTemplate(cell);
        const content = this.getContent(state, template);

        if (!content || content.needsElement) {
            const replacement = this.createCellWithSlickGrid(state, cell);
            node.replaceWith(replacement);
            return replacement;
        }

        if (!node.classList.contains(FLUENT_RESULT_GRID_TEXT_CELL_CSS_CLASS)) {
            const replacement = this.createCell(state, cell);
            node.replaceWith(replacement);
            return replacement;
        }

        const { grid } = this;
        let className = template.className;
        if (content.isNull) {
            className += ` ${FLUENT_RESULT_GRID_NULL_CELL_CSS_CLASS}`;
        }
        if (
            state.row === grid.activeRow &&
            cell === grid.activeCell &&
            grid.getOptions().showCellSelection
        ) {
            className += " active";
        }
        if (this.isSelected(state.selectedRanges, cell)) {
            className += ` ${grid.getOptions().selectedCellCssClass}`;
        }
        const extraClasses = state.extraClasses?.[template.column.id];
        if (extraClasses) {
            className += ` ${extraClasses}`;
        }

        if (node.className !== className) {
            node.className = className;
        }
        const text = node.firstChild as Text;
        if (text.data !== content.text) {
            text.data = content.text;
        }
        if (content.text && !content.isNull) {
            node.title = content.text;
        } else {
            node.removeAttribute("title");
        }
        return node;
    }

    private getContent(
        { row, item }: RowState,
        { column, resolveContent }: CellTemplate,
    ): FluentResultGridCellContent | undefined {
        if (!resolveContent) {
            return undefined;
        }
        if (item) {
            return resolveContent(row, item[column.field]);
        }
        // Not loaded yet. The row number is the only thing known about it.
        return column.id === FLUENT_RESULT_GRID_ROW_NUMBER_COLUMN_ID
            ? { ...BLANK_CONTENT, text: (row + 1).toString() }
            : BLANK_CONTENT;
    }

    private createCellWithSlickGrid(state: RowState, cell: number): HTMLElement {
        const { grid } = this;
        const holder = document.createElement("div");
        const item = state.item ?? grid.getDataItem(state.row);
        this.drawCellWithSlickGrid(holder, state.row, cell, 1, 1, undefined, item);
        // SlickGrid queues cells to index them later, by position. These are indexed directly.
        grid.rowsCache[state.row].cellRenderQueue.pop();
        const node = holder.firstElementChild as HTMLElement;
        if (this.isSelected(state.selectedRanges, cell)) {
            node.classList.add(grid.getOptions().selectedCellCssClass ?? "");
        }
        return node;
    }

    private redrawChangedRows(): void {
        if (this.changedRows.length === 0) {
            return;
        }
        const { grid, changedRows } = this;
        this.changedRows = [];
        const range = grid.getRenderedRange();

        for (const key of Object.keys(grid.rowsCache)) {
            const row = Number(key);
            const entry = grid.rowsCache[row];
            const isDrawn = (row >= range.top && row <= range.bottom) || row === grid.activeRow;
            if (!isDrawn || !changedRows.some(({ start, end }) => row >= start && row < end)) {
                continue;
            }

            const state = this.getRowState(row);
            if (!state.item || this.drawnItems.get(entry) === state.item) {
                continue;
            }
            if (this.outlineRows.has(entry)) {
                grid.removeRowFromCache(row);
                continue;
            }
            this.drawnItems.set(entry, state.item);

            grid.ensureCellNodesInRowsCache(row);
            for (const cellKey of Object.keys(entry.cellNodesByColumnIdx)) {
                const cell = Number(cellKey);
                const previous = entry.cellNodesByColumnIdx[cell];
                const node = this.drawCell(previous, state, cell);
                entry.cellNodesByColumnIdx[cell] = node;
                if (grid.activeCellNode === previous) {
                    grid.activeCellNode = node;
                }
            }
        }
    }

    private isSelected(ranges: readonly SlickRange[], cell: number): boolean {
        return (
            ranges.some((range) => cell >= range.fromCell && cell <= range.toCell) &&
            !!this.grid.columns[cell]?.selectable
        );
    }

    /** Marks the selected cells that are drawn. Others are marked when they are drawn. */
    private selectRanges(ranges: SlickRange[]): void {
        const { grid } = this;
        const previousRanges = this.selectedRanges;
        const selectedCssClass = grid.getOptions().selectedCellCssClass ?? "";
        this.selectedRanges = ranges.slice();
        grid.selectedRanges = ranges;
        // Where SlickGrid would put its fill handle, which this grid does not support.
        grid.selectionBottomRow = -1;
        grid.selectionRightCell = -1;

        for (const key of Object.keys(grid.rowsCache)) {
            const row = Number(key);
            const isOnRow = (range: SlickRange) => row >= range.fromRow && row <= range.toRow;
            const rowRanges = ranges.filter(isOnRow);
            if (rowRanges.length === 0 && !previousRanges.some(isOnRow)) {
                continue;
            }

            grid.ensureCellNodesInRowsCache(row);
            const nodes = grid.rowsCache[row].cellNodesByColumnIdx;
            for (const cellKey of Object.keys(nodes)) {
                const cell = Number(cellKey);
                nodes[cell].classList.toggle(selectedCssClass, this.isSelected(rowRanges, cell));
            }
        }
    }
}

const renderers = new WeakMap<SlickGrid, Renderer>();

/**
 * Installs the renderer on a grid, before its first render. Calling it again for the same grid only
 * changes where rows are read from. Returns undefined if this SlickGrid cannot be extended.
 */
export function installFluentResultGridRenderer(
    grid: SlickGrid,
    readRow: FluentResultGridRowReader,
): FluentResultGridRenderer | undefined {
    const existing = renderers.get(grid);
    if (existing) {
        existing.readRow = readRow;
        return existing;
    }

    const members = grid as unknown as Record<string, unknown>;
    if (!requiredMethods.every((method) => typeof members[method] === "function")) {
        return undefined;
    }

    const renderer = new Renderer(grid, readRow);
    renderers.set(grid, renderer);
    return renderer;
}
