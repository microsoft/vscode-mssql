/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { useCallback, useEffect, useRef, type MutableRefObject } from "react";
import { SlickRange } from "@slickgrid-universal/common";
import type { Column, SlickGrid } from "slickgrid-react";
import type {
    ColumnFilterMap,
    ResultSetSummary,
    SortProperties,
} from "../../../../sharedInterfaces/queryResult";
import {
    FluentResultGridCommandPlacement,
    type FluentResultGridCommandConfiguration,
    type FluentResultGridCommandContext,
    type FluentResultGridCommandEvent,
} from "../types/fluentResultGridCommands";
import { FluentResultGridCommand } from "../types/fluentResultGridCommandIds";
import type { FluentResultGridStrings } from "../types/fluentResultGridStrings";
import type { FluentResultGridProviderContextValue } from "./fluentResultGridProviderTypes";
import {
    FLUENT_RESULT_GRID_FIRST_DATA_CELL_INDEX,
    FLUENT_RESULT_GRID_ROW_NUMBER_COLUMN_ID,
} from "./fluentResultGridConstants";
import { returnFocusToFluentResultGrid } from "./fluentResultGridFocus";
import {
    getFluentResultGridRangesAfterHeaderClick,
    getFluentResultGridRangesForVisibleColumns,
} from "./fluentResultGridSelection";
import type { FluentResultGridActiveDataColumn } from "./fluentResultGridControllerTypes";
import type { FluentResultGridDataRow } from "./fluentResultGridDataView";

export function updateFluentResultGridHeaderButtonState({
    headerNode,
    columnId,
    filters,
    sort,
}: {
    headerNode: HTMLElement | null | undefined;
    columnId: string;
    filters: ColumnFilterMap;
    sort: { columnId: string; direction: SortProperties } | undefined;
}): void {
    applyFluentResultGridHeaderButtonState({
        headerNode,
        filterButton:
            headerNode?.querySelector<HTMLButtonElement>(".slick-header-filterbutton") ?? null,
        sortButton:
            headerNode?.querySelector<HTMLButtonElement>(".slick-header-sortbutton") ?? null,
        columnId,
        filters,
        sort,
    });
}

export function isFluentResultGridResizeHandleEvent(eventData: MouseEvent | undefined): boolean {
    const eventTarget = eventData?.target as Element | null;
    return !!eventTarget?.closest?.(".slick-resizable-handle");
}
export function updateFluentResultGridHeaderButtonStates({
    grid,
    filters,
    sort,
}: {
    grid: SlickGrid;
    filters: ColumnFilterMap;
    sort: { columnId: string; direction: SortProperties } | undefined;
}): void {
    for (const column of grid.getColumns()) {
        const columnId = column.id?.toString();
        if (!columnId || columnId === FLUENT_RESULT_GRID_ROW_NUMBER_COLUMN_ID) {
            continue;
        }

        const headerNode = grid.getHeaderColumn(grid.getColumnIndex(column.id));
        if (headerNode) {
            updateFluentResultGridHeaderButtonState({
                headerNode,
                columnId,
                filters,
                sort,
            });
        }
    }
}

function applyFluentResultGridHeaderButtonState({
    headerNode,
    filterButton,
    sortButton,
    columnId,
    filters,
    sort,
}: {
    headerNode: HTMLElement | null | undefined;
    filterButton: HTMLButtonElement | null;
    sortButton: HTMLButtonElement | null;
    columnId: string;
    filters: ColumnFilterMap;
    sort: { columnId: string; direction: SortProperties } | undefined;
}): void {
    const isFiltered = (filters[columnId]?.filterValues?.length ?? 0) > 0;
    filterButton?.classList.toggle("filtered", isFiltered);

    sortButton?.classList.remove("sorted-asc", "sorted-desc");
    let sortDirection = "none";
    if (sort?.columnId === columnId) {
        if (sort.direction === "ASC") {
            sortButton?.classList.add("sorted-asc");
            sortDirection = "asc";
        } else if (sort.direction === "DESC") {
            sortButton?.classList.add("sorted-desc");
            sortDirection = "desc";
        }
    }
    headerNode?.setAttribute("data-sort-direction", sortDirection);
    headerNode?.setAttribute("data-filtered", String(isFiltered));
}

export interface FluentResultGridHeaderController {
    handleBeforeHeaderCellDestroy: (event: CustomEvent) => void;
    handleHeaderCellRendered: (event: CustomEvent) => void;
    handleHeaderClick: (event: CustomEvent) => void;
    handleHeaderContextMenu: (event: CustomEvent) => void;
    openHeaderContextMenuForActiveColumn: (grid: SlickGrid) => void;
    openHeaderContextMenuForColumn: (
        grid: SlickGrid,
        column: Column<FluentResultGridDataRow>,
        x: number,
        y: number,
    ) => void;
}

export function useFluentResultGridHeaderController({
    closeOverlay,
    commands,
    commandContext,
    filterStateRef,
    frozenColumnIndex,
    getActiveDataColumn,
    gridId,
    handleCommand,
    openFilterMenuForColumn,
    openOverlay,
    resultSetSummary,
    selectRangesAndActivate,
    sortStateRef,
    strings,
    toggleSortForColumn,
}: {
    closeOverlay: FluentResultGridProviderContextValue["closeOverlay"];
    commands?: FluentResultGridCommandConfiguration;
    commandContext: FluentResultGridCommandContext;
    filterStateRef: MutableRefObject<ColumnFilterMap>;
    frozenColumnIndex: number;
    getActiveDataColumn: (grid: SlickGrid) => FluentResultGridActiveDataColumn | undefined;
    gridId: string;
    handleCommand: (event: FluentResultGridCommandEvent) => Promise<void>;
    openFilterMenuForColumn: (
        grid: SlickGrid,
        column: Column<FluentResultGridDataRow>,
    ) => Promise<void>;
    openOverlay: FluentResultGridProviderContextValue["openOverlay"];
    resultSetSummary: ResultSetSummary;
    selectRangesAndActivate: (
        grid: SlickGrid,
        ranges: SlickRange[],
        row: number,
        cell: number,
    ) => void;
    sortStateRef: MutableRefObject<{ columnId: string; direction: SortProperties } | undefined>;
    strings: FluentResultGridStrings;
    toggleSortForColumn: (
        grid: SlickGrid,
        column: Column<FluentResultGridDataRow>,
    ) => Promise<void>;
}): FluentResultGridHeaderController {
    const headerActionCallbacksRef = useRef({ openFilterMenuForColumn, toggleSortForColumn });
    headerActionCallbacksRef.current = { openFilterMenuForColumn, toggleSortForColumn };
    const delegatedHeaderContainersRef = useRef(new WeakSet<HTMLElement>());
    const ensureDelegatedHeaderActions = useCallback((grid: SlickGrid) => {
        const container = grid.getContainerNode();
        if (delegatedHeaderContainersRef.current.has(container)) {
            return;
        }
        delegatedHeaderContainersRef.current.add(container);

        const actionButton = (event: Event) => {
            const target = event.target;
            if (!(target instanceof Element)) {
                return undefined;
            }
            return target.closest<HTMLButtonElement>("button[data-fluent-header-action]");
        };
        container.addEventListener(
            "mousedown",
            (event) => {
                if (!actionButton(event)) {
                    return;
                }
                event.preventDefault();
                event.stopPropagation();
            },
            true,
        );
        container.addEventListener(
            "click",
            (event) => {
                const button = actionButton(event);
                const columnId = button?.dataset.columnId;
                if (!button || !columnId) {
                    return;
                }
                event.preventDefault();
                event.stopPropagation();
                const columnIndex = grid.getColumnIndex(columnId);
                const column = grid.getColumns()[columnIndex];
                if (!column) {
                    return;
                }
                if (button.dataset.fluentHeaderAction === "sort") {
                    void headerActionCallbacksRef.current.toggleSortForColumn(grid, column);
                } else if (button.dataset.fluentHeaderAction === "filter") {
                    void headerActionCallbacksRef.current.openFilterMenuForColumn(grid, column);
                }
            },
            true,
        );
    }, []);

    const materializeHeaderButtons = useCallback(
        (node: HTMLElement, column: Column<FluentResultGridDataRow>) => {
            const columnId = column.id.toString();
            const existingFilter = node.querySelector<HTMLButtonElement>(
                ".slick-header-filterbutton",
            );
            const existingSort = node.querySelector<HTMLButtonElement>(".slick-header-sortbutton");
            if (existingFilter && existingSort) {
                applyFluentResultGridHeaderButtonState({
                    headerNode: node,
                    filterButton: existingFilter,
                    sortButton: existingSort,
                    columnId,
                    filters: filterStateRef.current,
                    sort: sortStateRef.current,
                });
                return;
            }

            const sortTitle =
                strings.commands[FluentResultGridCommand.ToggleSort]?.tooltip ??
                strings.commands[FluentResultGridCommand.ToggleSort]?.label ??
                "";
            const sortButton = document.createElement("button");
            sortButton.type = "button";
            sortButton.className = "slick-header-sortbutton";
            sortButton.tabIndex = -1;
            sortButton.setAttribute("aria-label", sortTitle);
            sortButton.title = sortTitle;
            sortButton.dataset.fluentHeaderAction = "sort";
            sortButton.dataset.columnId = columnId;

            const filterTitle =
                strings.commands[FluentResultGridCommand.OpenFilter]?.tooltip ??
                strings.commands[FluentResultGridCommand.OpenFilter]?.label ??
                "";
            const filterButton = document.createElement("button");
            filterButton.type = "button";
            filterButton.className = "slick-header-filterbutton";
            filterButton.tabIndex = -1;
            filterButton.setAttribute("aria-label", filterTitle);
            filterButton.title = filterTitle;
            filterButton.dataset.fluentHeaderAction = "filter";
            filterButton.dataset.columnId = columnId;

            const resizableHandle = node.querySelector(".slick-resizable-handle");
            node.insertBefore(sortButton, resizableHandle);
            node.insertBefore(filterButton, resizableHandle);
            applyFluentResultGridHeaderButtonState({
                headerNode: node,
                filterButton,
                sortButton,
                columnId,
                filters: filterStateRef.current,
                sort: sortStateRef.current,
            });
        },
        [filterStateRef, sortStateRef, strings.commands],
    );
    const removeHeaderButtons = useCallback((node: HTMLElement) => {
        node.querySelector(".slick-header-sortbutton")?.remove();
        node.querySelector(".slick-header-filterbutton")?.remove();
    }, []);
    const headerObserversRef = useRef(new WeakMap<SlickGrid, IntersectionObserver>());
    const liveHeaderObserversRef = useRef(new Set<IntersectionObserver>());
    const observeHeaderVisibility = useCallback(
        (grid: SlickGrid, node: HTMLElement, column: Column<FluentResultGridDataRow>) => {
            node.dataset.fluentColumnId = column.id.toString();
            if (typeof IntersectionObserver === "undefined") {
                materializeHeaderButtons(node, column);
                return;
            }

            let observer = headerObserversRef.current.get(grid);
            if (!observer) {
                observer = new IntersectionObserver(
                    (entries) => {
                        for (const entry of entries) {
                            const header = entry.target as HTMLElement;
                            const columnId = header.dataset.fluentColumnId;
                            const columnIndex = columnId ? grid.getColumnIndex(columnId) : -1;
                            const observedColumn = grid.getColumns()[columnIndex];
                            if (entry.isIntersecting && observedColumn) {
                                materializeHeaderButtons(header, observedColumn);
                            } else {
                                removeHeaderButtons(header);
                            }
                        }
                    },
                    { root: grid.getContainerNode(), threshold: 0 },
                );
                headerObserversRef.current.set(grid, observer);
                liveHeaderObserversRef.current.add(observer);
            }
            observer.observe(node);
        },
        [materializeHeaderButtons, removeHeaderButtons],
    );
    useEffect(
        () => () => {
            for (const observer of liveHeaderObserversRef.current) {
                observer.disconnect();
            }
            liveHeaderObserversRef.current.clear();
        },
        [],
    );
    const openHeaderContextMenuForColumn = useCallback(
        (grid: SlickGrid, column: Column<FluentResultGridDataRow>, x: number, y: number) => {
            const columnId = column.id?.toString();
            const columnIndex = grid.getColumnIndex(column.id);
            if (!columnId || column.id === FLUENT_RESULT_GRID_ROW_NUMBER_COLUMN_ID) {
                return;
            }

            const activeFrozenColumnIndex = grid.getOptions().frozenColumn ?? frozenColumnIndex;
            openOverlay({
                kind: "menu",
                gridId,
                placement: FluentResultGridCommandPlacement.ColumnHeaderMenu,
                x,
                y,
                commandContext: {
                    ...commandContext,
                    column: resultSetSummary.columnInfo[Number(column.field)],
                    columnId,
                    isColumnFrozen: activeFrozenColumnIndex >= columnIndex,
                },
                commands,
                onCommand: handleCommand,
            });
        },
        [
            commandContext,
            commands,
            frozenColumnIndex,
            gridId,
            handleCommand,
            openOverlay,
            resultSetSummary.columnInfo,
        ],
    );

    const openHeaderContextMenuForActiveColumn = useCallback(
        (grid: SlickGrid) => {
            const activeColumn = getActiveDataColumn(grid);
            if (!activeColumn) {
                return;
            }

            const columnIndex = grid.getColumnIndex(activeColumn.column.id);
            const headerNode = grid.getHeaderColumn(columnIndex);
            const headerRect = headerNode?.getBoundingClientRect();
            openHeaderContextMenuForColumn(
                grid,
                activeColumn.column,
                headerRect ? headerRect.left : window.innerWidth / 2,
                headerRect ? headerRect.bottom : window.innerHeight / 2,
            );
        },
        [getActiveDataColumn, openHeaderContextMenuForColumn],
    );

    const handleHeaderContextMenu = useCallback(
        (event: CustomEvent) => {
            const eventData = event.detail?.eventData as MouseEvent | undefined;
            const args = event.detail?.args;
            const grid = args?.grid as SlickGrid | undefined;
            const column = args?.column as Column<FluentResultGridDataRow> | undefined;
            if (
                !eventData ||
                !grid ||
                !column ||
                column.id === FLUENT_RESULT_GRID_ROW_NUMBER_COLUMN_ID
            ) {
                return;
            }

            eventData.preventDefault();
            eventData.stopPropagation();
            openHeaderContextMenuForColumn(grid, column, eventData.clientX, eventData.clientY);
        },
        [openHeaderContextMenuForColumn],
    );

    const handleHeaderCellRendered = useCallback(
        (event: CustomEvent) => {
            const args = event.detail?.args;
            const grid = args?.grid as SlickGrid | undefined;
            const column = args?.column as Column<FluentResultGridDataRow> | undefined;
            const node = args?.node as HTMLElement | undefined;
            if (
                !grid ||
                !column ||
                !node ||
                column.id === FLUENT_RESULT_GRID_ROW_NUMBER_COLUMN_ID
            ) {
                if (node) {
                    node.tabIndex = -1;
                }
                return;
            }

            ensureDelegatedHeaderActions(grid);
            node.tabIndex = -1;
            node.classList.add("slick-header-with-filter");
            node.classList.remove("slick-header-sortable", "slick-header-column-sorted");
            node.querySelector(".slick-sort-indicator")?.remove();
            node.querySelector(".slick-sort-indicator-numbered")?.remove();
            observeHeaderVisibility(grid, node, column);
        },
        [ensureDelegatedHeaderActions, observeHeaderVisibility],
    );

    const handleBeforeHeaderCellDestroy = useCallback(
        (event: CustomEvent) => {
            const args = event.detail?.args;
            const grid = args?.grid as SlickGrid | undefined;
            const node = args?.node as HTMLElement | undefined;
            if (!node) {
                return;
            }

            if (grid) {
                headerObserversRef.current.get(grid)?.unobserve(node);
            }
            removeHeaderButtons(node);
            delete node.dataset.fluentColumnId;
            node.classList.remove("slick-header-with-filter");
        },
        [removeHeaderButtons],
    );

    const handleHeaderClick = useCallback(
        (event: CustomEvent) => {
            const eventData = event.detail?.eventData as MouseEvent | undefined;
            if (isFluentResultGridResizeHandleEvent(eventData)) {
                return;
            }

            closeOverlay();
            const args = event.detail?.args;
            const grid = args?.grid as SlickGrid | undefined;
            const column = args?.column as Column<FluentResultGridDataRow> | undefined;
            if (!grid || !column || grid.getDataLength() <= 0) {
                return;
            }

            const columnIndex = grid.getColumnIndex(column.id);
            const lastRow = grid.getDataLength() - 1;
            const firstVisibleRow = grid.getViewport()?.top ?? 0;
            const firstDataCell =
                grid.getColumns()[0]?.id === FLUENT_RESULT_GRID_ROW_NUMBER_COLUMN_ID
                    ? FLUENT_RESULT_GRID_FIRST_DATA_CELL_INDEX
                    : 0;

            // The corner cell above the row numbers always selects the whole grid.
            if (column.id === FLUENT_RESULT_GRID_ROW_NUMBER_COLUMN_ID) {
                const ranges = getFluentResultGridRangesForVisibleColumns(
                    grid.getColumns(),
                    0,
                    lastRow,
                );
                if (ranges.length === 0) {
                    return;
                }

                selectRangesAndActivate(grid, ranges, firstVisibleRow, ranges[0].fromCell);
                returnFocusToFluentResultGrid(grid);
                return;
            }

            if (columnIndex < firstDataCell) {
                return;
            }

            const ranges = getFluentResultGridRangesAfterHeaderClick(
                grid.getSelectionModel()?.getSelectedRanges() ?? [],
                columnIndex,
                grid.getActiveCell(),
                {
                    ctrlKey: eventData?.ctrlKey,
                    metaKey: eventData?.metaKey,
                    shiftKey: eventData?.shiftKey,
                },
                grid.getDataLength(),
                firstDataCell,
            );

            // Anchor the next Shift+click on the column that was just clicked, the way the
            // production grid does.
            selectRangesAndActivate(grid, ranges, firstVisibleRow, columnIndex);
            // The click left focus on the header, where shortcuts such as copy do not reach the grid.
            returnFocusToFluentResultGrid(grid);
        },
        [closeOverlay, selectRangesAndActivate],
    );

    return {
        handleBeforeHeaderCellDestroy,
        handleHeaderCellRendered,
        handleHeaderClick,
        handleHeaderContextMenu,
        openHeaderContextMenuForActiveColumn,
        openHeaderContextMenuForColumn,
    };
}
