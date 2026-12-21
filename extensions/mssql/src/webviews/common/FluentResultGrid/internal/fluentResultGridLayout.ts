/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { useCallback, useEffect, useRef, type MutableRefObject, type RefObject } from "react";
import type { SlickGrid } from "slickgrid-react";
import { ResultsGridAutoSizeStyle } from "../../../../sharedInterfaces/queryResult";
import {
    FLUENT_RESULT_GRID_AUTO_SIZE_CELL_PADDING_WIDTH,
    FLUENT_RESULT_GRID_AUTO_SIZE_HEADER_EXTRA_WIDTH,
    FLUENT_RESULT_GRID_AUTO_SIZE_SAMPLE_ROWS,
    FLUENT_RESULT_GRID_DEFAULT_FONT_SIZE,
    FLUENT_RESULT_GRID_MAX_COLUMN_WIDTH,
    FLUENT_RESULT_GRID_MIN_COLUMN_WIDTH,
    FLUENT_RESULT_GRID_ROW_NUMBER_COLUMN_ID,
} from "./fluentResultGridConstants";
import type { ReactGridInstanceWithSharedService } from "./fluentResultGridControllerTypes";
import type { FluentResultGridDataView, FluentResultGridDataRow } from "./fluentResultGridDataView";
import { getFluentResultGridAutoSizeCellText } from "./fluentResultGridFormatters";
import {
    applyFluentResultGridColumnWidths,
    shouldApplyFluentResultGridFrozenOptions,
} from "./fluentResultGridState";
import { autoSizeFluentResultGridColumnByContent } from "./fluentResultGridColumnAutosize";

const initialAutoSizeRetryDelaysMs = [50, 100, 250, 500, 1000];

/** How long the first autosize waits to be told that rows arrived before it starts polling. */
const firstAutoSizeFallbackMs = 250;

export interface FluentResultGridLayoutController {
    applyFrozenColumnIndex: (grid: SlickGrid, columnIndex: number) => void;
    attachFrozenPaneWheelHandler: (grid: SlickGrid) => void;
    autoSizeColumnByContent: (grid: SlickGrid, columnId: string) => Promise<void>;
    cancelAutoSizeColumns: () => void;
    detachFrozenPaneWheelHandler: () => void;
    refreshFrozenColumnLayout: (grid: SlickGrid) => void;
    restoreHorizontalScrollPosition: (grid: SlickGrid, scrollLeft: number) => void;
    scheduleAutoSizeColumns: (attempt?: number) => void;
}

export function restoreFluentResultGridHorizontalScrollPosition(
    grid: SlickGrid,
    scrollLeft: number,
): void {
    const containerNode = grid.getContainerNode();
    const horizontalViewport =
        containerNode.querySelector<HTMLElement>(".slick-viewport-top.slick-viewport-right") ??
        containerNode.querySelector<HTMLElement>(".slick-viewport");
    if (horizontalViewport) {
        horizontalViewport.scrollLeft = scrollLeft;
    }
}

export function useFluentResultGridLayout({
    autoSizeColumnsMode,
    autosizeSampleRows,
    autosizeMaxColumnWidth,
    containerRef,
    dataView,
    dataViewRef,
    latestRowCountRef,
    reactGridRef,
}: {
    autoSizeColumnsMode: ResultsGridAutoSizeStyle;
    /** Autosize data sample bound (QO-7b); default FLUENT_RESULT_GRID_AUTO_SIZE_SAMPLE_ROWS. */
    autosizeSampleRows?: number;
    /** Autosize width ceiling in px; default FLUENT_RESULT_GRID_MAX_COLUMN_WIDTH. */
    autosizeMaxColumnWidth?: number;
    containerRef: RefObject<HTMLDivElement | null>;
    dataView: FluentResultGridDataView<FluentResultGridDataRow>;
    dataViewRef: MutableRefObject<FluentResultGridDataView<FluentResultGridDataRow> | undefined>;
    latestRowCountRef: MutableRefObject<number>;
    reactGridRef: MutableRefObject<ReactGridInstanceWithSharedService | undefined>;
}): FluentResultGridLayoutController {
    const frozenPaneWheelCleanupRef = useRef<(() => void) | undefined>(undefined);
    const autoSizeRequestIdRef = useRef(0);
    const autoSizeCanvasContextRef = useRef<CanvasRenderingContext2D | null | undefined>(undefined);

    const getAutoSizeCanvasContext = useCallback(() => {
        if (autoSizeCanvasContextRef.current === undefined) {
            autoSizeCanvasContextRef.current = document.createElement("canvas").getContext("2d");
        }

        const canvasContext = autoSizeCanvasContextRef.current;
        if (!canvasContext) {
            return undefined;
        }

        const computedStyle = containerRef.current
            ? window.getComputedStyle(containerRef.current)
            : undefined;
        const fontSize =
            parseInt(computedStyle?.fontSize ?? "", 10) || FLUENT_RESULT_GRID_DEFAULT_FONT_SIZE;
        const fontFamily = computedStyle?.fontFamily || "monospace";
        canvasContext.font = `${fontSize}px ${fontFamily}`;
        return canvasContext;
    }, [containerRef]);

    const refreshFrozenColumnLayout = useCallback(
        (grid: SlickGrid) => {
            grid.resizeCanvas();
            grid.invalidate();
            dataViewRef.current?.ensureViewportLoaded();
        },
        [dataViewRef],
    );

    const syncFrozenColumnState = useCallback(
        (grid: SlickGrid, columnIndex: number) => {
            const reactGrid = reactGridRef.current;
            if (reactGrid?.sharedService?.gridOptions) {
                reactGrid.sharedService.gridOptions.frozenColumn = columnIndex;
                reactGrid.sharedService.gridOptions.enableMouseWheelScrollHandler = false;
                reactGrid.sharedService.gridOptions.alwaysShowVerticalScroll = false;
                reactGrid.sharedService.gridOptions.skipFreezeColumnValidation = true;
            }

            const gridWithFrozenColumnId = grid as SlickGrid & {
                getFrozenColumnId?: () => string | number | null;
            };
            if (reactGrid?.sharedService) {
                reactGrid.sharedService.frozenVisibleColumnId =
                    gridWithFrozenColumnId.getFrozenColumnId?.() ?? null;
            }
        },
        [reactGridRef],
    );

    const applyFrozenColumnIndex = useCallback(
        (grid: SlickGrid, columnIndex: number) => {
            if (shouldApplyFluentResultGridFrozenOptions(grid.getOptions(), columnIndex)) {
                grid.setOptions({
                    alwaysShowVerticalScroll: false,
                    enableMouseWheelScrollHandler: false,
                    frozenColumn: columnIndex,
                    skipFreezeColumnValidation: true,
                });
                syncFrozenColumnState(grid, columnIndex);
                refreshFrozenColumnLayout(grid);
                return;
            }
            syncFrozenColumnState(grid, columnIndex);
        },
        [refreshFrozenColumnLayout, syncFrozenColumnState],
    );

    const detachFrozenPaneWheelHandler = useCallback(() => {
        frozenPaneWheelCleanupRef.current?.();
        frozenPaneWheelCleanupRef.current = undefined;
    }, []);

    const attachFrozenPaneWheelHandler = useCallback(
        (grid: SlickGrid) => {
            detachFrozenPaneWheelHandler();

            const containerNode = grid.getContainerNode();
            const handleFrozenPaneWheel = (event: WheelEvent) => {
                if (
                    (grid.getOptions().frozenColumn ?? -1) < 0 ||
                    event.ctrlKey ||
                    (event.deltaX === 0 && event.deltaY === 0)
                ) {
                    return;
                }

                const scrollViewport = containerNode.querySelector<HTMLElement>(
                    ".slick-viewport-top.slick-viewport-right",
                );
                if (!scrollViewport) {
                    return;
                }

                // The frozen pane cannot scroll itself. Forward Chromium's
                // pixel deltas without the legacy wheel handler's rescaling.
                scrollViewport.scrollLeft += event.deltaX || (event.shiftKey ? event.deltaY : 0);
                if (!event.shiftKey) {
                    scrollViewport.scrollTop += event.deltaY;
                }
                dataViewRef.current?.ensureViewportLoaded();
                requestAnimationFrame(() => {
                    dataViewRef.current?.ensureViewportLoaded();
                    grid.render();
                });
                event.preventDefault();
                event.stopPropagation();
            };

            // Only on the frozen pane. A listener that may cancel the event makes the browser wait
            // for script before it scrolls, so one on the container would delay every scroll.
            const frozenPanes = Array.from(
                containerNode.querySelectorAll<HTMLElement>(".slick-viewport-left"),
            );
            frozenPanes.forEach((pane) =>
                pane.addEventListener("wheel", handleFrozenPaneWheel, {
                    capture: true,
                    passive: false,
                }),
            );
            frozenPaneWheelCleanupRef.current = () => {
                frozenPanes.forEach((pane) =>
                    pane.removeEventListener("wheel", handleFrozenPaneWheel, { capture: true }),
                );
            };
        },
        [dataViewRef, detachFrozenPaneWheelHandler],
    );

    useEffect(() => detachFrozenPaneWheelHandler, [detachFrozenPaneWheelHandler]);

    const restoreHorizontalScrollPosition = useCallback(
        restoreFluentResultGridHorizontalScrollPosition,
        [],
    );

    const applyAutoSizeColumns = useCallback(
        async (requestId?: number, options?: { useLoadedRowsOnly?: boolean }): Promise<boolean> => {
            const grid = reactGridRef.current?.slickGrid;
            if (!grid || autoSizeColumnsMode === ResultsGridAutoSizeStyle.Off) {
                return true;
            }

            const includeHeaders =
                autoSizeColumnsMode === ResultsGridAutoSizeStyle.HeadersAndData ||
                autoSizeColumnsMode === ResultsGridAutoSizeStyle.HeaderOnly;
            const includeData =
                autoSizeColumnsMode === ResultsGridAutoSizeStyle.HeadersAndData ||
                autoSizeColumnsMode === ResultsGridAutoSizeStyle.DataOnly;
            if (!includeHeaders && !includeData) {
                return true;
            }

            const currentRowCount = latestRowCountRef.current;
            let sampleRows: FluentResultGridDataRow[] = [];
            if (includeData && currentRowCount > 0) {
                const sampleRowCount = Math.min(
                    autosizeSampleRows ?? FLUENT_RESULT_GRID_AUTO_SIZE_SAMPLE_ROWS,
                    currentRowCount,
                );
                sampleRows = options?.useLoadedRowsOnly
                    ? dataView.getLoadedRange(0, sampleRowCount)
                    : await dataView.getRangeAsync(0, sampleRowCount);

                if (options?.useLoadedRowsOnly && sampleRows.length === 0) {
                    return false;
                }
            }

            if (requestId !== undefined && autoSizeRequestIdRef.current !== requestId) {
                return true;
            }

            const canvasContext = getAutoSizeCanvasContext();
            if (!canvasContext) {
                return true;
            }

            const computedStyle = containerRef.current
                ? window.getComputedStyle(containerRef.current)
                : undefined;
            const fontSize =
                parseInt(computedStyle?.fontSize ?? "", 10) || FLUENT_RESULT_GRID_DEFAULT_FONT_SIZE;
            const fontFamily = computedStyle?.fontFamily ?? "monospace";
            canvasContext.font = `${fontSize}px ${fontFamily}`;

            const currentColumns = grid.getColumns();
            const resizedWidths = currentColumns.map((column, columnIndex) => {
                if (column.id === FLUENT_RESULT_GRID_ROW_NUMBER_COLUMN_ID || columnIndex === 0) {
                    return column.width ?? FLUENT_RESULT_GRID_MIN_COLUMN_WIDTH;
                }

                const headerWidth = includeHeaders
                    ? canvasContext.measureText(String(column.name ?? "")).width +
                      FLUENT_RESULT_GRID_AUTO_SIZE_HEADER_EXTRA_WIDTH
                    : 0;
                const dataWidth = includeData
                    ? sampleRows.reduce((maxWidth, row) => {
                          const columnDataIndex = Number(column.field);
                          const value = Number.isInteger(columnDataIndex)
                              ? row[columnDataIndex.toString()]
                              : undefined;
                          const text = getFluentResultGridAutoSizeCellText(value);
                          return Math.max(
                              maxWidth,
                              canvasContext.measureText(text).width +
                                  FLUENT_RESULT_GRID_AUTO_SIZE_CELL_PADDING_WIDTH,
                          );
                      }, 0)
                    : 0;

                return Math.max(
                    FLUENT_RESULT_GRID_MIN_COLUMN_WIDTH,
                    Math.min(
                        autosizeMaxColumnWidth ?? FLUENT_RESULT_GRID_MAX_COLUMN_WIDTH,
                        Math.ceil(Math.max(headerWidth, dataWidth)) + 1,
                    ),
                );
            });

            if (requestId !== undefined && autoSizeRequestIdRef.current !== requestId) {
                return true;
            }

            const applied = applyFluentResultGridColumnWidths(currentColumns, resizedWidths);
            if (applied.changed) {
                // Width-only autosize must not destroy/recreate every header.
                // SlickGrid's supported reRenderColumns path updates header
                // widths, canvas CSS, and rerenders cells only when a column
                // explicitly declares rerenderOnResize. The render adds the
                // columns that narrower ones bring into view.
                grid.reRenderColumns(applied.rerender);
                grid.render();
            }
            return true;
        },
        [
            autoSizeColumnsMode,
            autosizeSampleRows,
            autosizeMaxColumnWidth,
            containerRef,
            dataView,
            latestRowCountRef,
            reactGridRef,
        ],
    );

    /**
     * A running query can report its result set before it has rows, so only the headers could be
     * fitted. Fits the data too once there is some, unless a width was changed in the meantime.
     */
    const autoSizeWhenRowsArrive = useCallback(
        (requestId: number) => {
            const getWidths = () =>
                reactGridRef.current?.slickGrid
                    ?.getColumns()
                    .map((column) => column.width)
                    .join();
            const fittedWidths = getWidths();
            dataView.onceRowsLoaded(() => {
                if (autoSizeRequestIdRef.current === requestId && getWidths() === fittedWidths) {
                    void applyAutoSizeColumns(requestId, { useLoadedRowsOnly: true });
                }
            });
        },
        [applyAutoSizeColumns, dataView, reactGridRef],
    );

    const scheduleAutoSizeColumns = useCallback(
        (attempt = 0) => {
            const requestId = ++autoSizeRequestIdRef.current;
            if (dataView.isAwaitingFirstDraw) {
                autoSizeBeforeFirstDrawRef.current(requestId);
                return;
            }
            requestAnimationFrame(() => {
                requestAnimationFrame(() => {
                    queueMicrotask(() => {
                        if (autoSizeRequestIdRef.current !== requestId) {
                            return;
                        }

                        // Automatic autosize must never defeat a wide source's
                        // viewport projection. Explicit user autosize still
                        // calls applyAutoSizeColumns without this restriction
                        // and therefore retains authoritative full-row reads.
                        const useLoadedRowsOnly =
                            dataView.hasColumnWindowing ||
                            attempt < initialAutoSizeRetryDelaysMs.length;
                        const hasRows = latestRowCountRef.current > 0;
                        void applyAutoSizeColumns(requestId, { useLoadedRowsOnly }).then(
                            (applied) => {
                                if (applied && !hasRows) {
                                    autoSizeWhenRowsArrive(requestId);
                                }
                                if (
                                    applied ||
                                    autoSizeRequestIdRef.current !== requestId ||
                                    attempt >= initialAutoSizeRetryDelaysMs.length
                                ) {
                                    return;
                                }

                                window.setTimeout(() => {
                                    if (autoSizeRequestIdRef.current === requestId) {
                                        scheduleAutoSizeColumns(attempt + 1);
                                    }
                                }, initialAutoSizeRetryDelaysMs[attempt]);
                            },
                        );
                    });
                });
            });
        },
        [applyAutoSizeColumns, autoSizeWhenRowsArrive, dataView, latestRowCountRef],
    );

    /** Sizes columns as soon as rows arrive, so that the grid's first draw already has them. */
    const autoSizeBeforeFirstDraw = (requestId: number) => {
        const isCurrent = () => autoSizeRequestIdRef.current === requestId;
        const tryAutoSize = async () => {
            const hasRows = latestRowCountRef.current > 0;
            const applied =
                (await applyAutoSizeColumns(requestId, { useLoadedRowsOnly: true })) && hasRows;
            if (applied && isCurrent()) {
                window.clearTimeout(fallbackTimer);
                dataView.markColumnsSized();
            }
            return applied;
        };
        const fallbackTimer = window.setTimeout(() => {
            if (isCurrent()) {
                scheduleAutoSizeColumns(1);
            }
        }, firstAutoSizeFallbackMs);

        void tryAutoSize().then((applied) => {
            if (!applied && isCurrent()) {
                dataView.onceRowsLoaded(() => {
                    if (isCurrent()) {
                        void tryAutoSize();
                    }
                });
            }
        });
    };
    const autoSizeBeforeFirstDrawRef = useRef(autoSizeBeforeFirstDraw);
    autoSizeBeforeFirstDrawRef.current = autoSizeBeforeFirstDraw;

    const cancelAutoSizeColumns = useCallback(() => {
        autoSizeRequestIdRef.current++;
    }, []);

    /**
     * Fits a single column to its content, for a double-click on that column's resize handle.
     *
     * SlickGrid Universal binds this gesture to its own resize-by-content, but that path measures
     * `dataView.getItems()`, which is empty for this grid's windowed row store — it would shrink the
     * column to its minimum. `enableColumnResizeOnDoubleClick` is therefore off and the measurement
     * happens here against rows fetched through the data view. The result is a true fit-to-content
     * operation, so the gesture works for both narrower and wider content.
     */
    const autoSizeColumnByContent = useCallback(
        async (grid: SlickGrid, columnId: string): Promise<void> => {
            const canvasContext = getAutoSizeCanvasContext();
            if (!canvasContext) {
                return;
            }

            await autoSizeFluentResultGridColumnByContent({
                grid,
                columnId,
                getSampleRows: async () => {
                    const rowCount = latestRowCountRef.current;
                    return rowCount > 0
                        ? dataView.getRangeAsync(
                              0,
                              Math.min(FLUENT_RESULT_GRID_AUTO_SIZE_SAMPLE_ROWS, rowCount),
                          )
                        : [];
                },
                getCellText: (row, columnDataIndex) =>
                    getFluentResultGridAutoSizeCellText(row[columnDataIndex.toString()]),
                measureText: (text) => canvasContext.measureText(text).width,
            });
        },
        [dataView, getAutoSizeCanvasContext, latestRowCountRef],
    );

    return {
        applyFrozenColumnIndex,
        autoSizeColumnByContent,
        attachFrozenPaneWheelHandler,
        cancelAutoSizeColumns,
        detachFrozenPaneWheelHandler,
        refreshFrozenColumnLayout,
        restoreHorizontalScrollPosition,
        scheduleAutoSizeColumns,
    };
}
