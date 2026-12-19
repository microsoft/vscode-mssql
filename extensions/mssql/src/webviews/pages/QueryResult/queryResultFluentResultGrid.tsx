/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import {
    forwardRef,
    useCallback,
    useContext,
    useEffect,
    useImperativeHandle,
    useMemo,
    useRef,
    useState,
} from "react";
import {
    FluentResultGrid,
    FluentResultGridCommand,
    FluentResultGridCommandPlacement,
    FluentResultGridProvider,
    type FluentResultGridCommandConfiguration,
    type FluentResultGridCommandEvent,
    type FluentResultGridHandle,
    type FluentResultGridState,
    type FluentResultGridTheme,
} from "../../common/FluentResultGrid";
import "../../common/FluentResultGrid/FluentResultGrid.vscode.css";
import { useVscodeWebview } from "../../common/vscodeWebviewProvider";
import {
    getFluentResultGridKeyBindings,
    getQueryResultFluentGridStrings,
    toFluentThemeKind,
} from "./queryResultFluentGridConfig";
import * as qr from "../../../sharedInterfaces/queryResult";
import {
    QueryResultsGridView,
    type ResultGridHandle,
    type ResultGridProps,
} from "./queryResultsGridView";
import { QueryResultCommandsContext } from "./queryResultStateProvider";
import { useQueryResultSelector } from "./queryResultSelector";
import { getFluentResultGridInitialFrozenColumnIndex } from "../../common/FluentResultGrid/internal/fluentResultGridState";
import { isFluentResultGridSingleColumnSelection } from "../../common/FluentResultGrid/internal/fluentResultGridSelection";

const DEFAULT_FONT_SIZE = 12;
const BASE_ROW_PADDING = 12;
const vscodeOverlayRootProps = {
    "data-vscode-context": JSON.stringify({ preventDefaultContextMenuItems: true }),
};

function normalizeRowPadding(rowPadding: number | null | undefined): number {
    return typeof rowPadding === "number" && Number.isFinite(rowPadding)
        ? Math.max(0, rowPadding)
        : 0;
}

function getRowHeight(fontSize: number | undefined, rowPadding: number): number {
    return (fontSize ?? DEFAULT_FONT_SIZE) + BASE_ROW_PADDING + rowPadding * 2;
}

function getQueryResultFluentGridCommandConfiguration(): FluentResultGridCommandConfiguration {
    const placement = FluentResultGridCommandPlacement;

    return {
        contributions: [
            {
                id: FluentResultGridCommand.SelectAll,
                label: "",
                placements: [placement.CellContextMenu, placement.Keyboard],
                groupId: "selection",
                order: 100,
            },
            {
                id: FluentResultGridCommand.CopySelection,
                label: "",
                placements: [placement.CellContextMenu, placement.Keyboard],
                groupId: "clipboard",
                order: 200,
            },
            {
                id: FluentResultGridCommand.CopyWithHeaders,
                label: "",
                placements: [placement.CellContextMenu, placement.Keyboard],
                groupId: "clipboard",
                order: 210,
            },
            {
                id: FluentResultGridCommand.CopyHeaders,
                label: "",
                placements: [placement.CellContextMenu],
                groupId: "clipboard",
                order: 220,
            },
            {
                id: FluentResultGridCommand.CopyAsCsv,
                label: "",
                placements: [placement.CellContextMenu],
                groupId: "copyAs",
                order: 230,
            },
            {
                id: FluentResultGridCommand.CopyAsJson,
                label: "",
                placements: [placement.CellContextMenu],
                groupId: "copyAs",
                order: 240,
            },
            {
                id: FluentResultGridCommand.CopyAsInClause,
                label: "",
                placements: [placement.CellContextMenu],
                groupId: "copyAs",
                order: 250,
                isEnabled: (context) => isFluentResultGridSingleColumnSelection(context.selection),
            },
            {
                id: FluentResultGridCommand.CopyAsInsertInto,
                label: "",
                placements: [placement.CellContextMenu],
                groupId: "copyAs",
                order: 260,
            },
            {
                id: FluentResultGridCommand.CopyColumnName,
                label: "",
                placements: [placement.ColumnHeaderMenu],
                groupId: "clipboard",
                order: 700,
            },
            {
                id: FluentResultGridCommand.SaveAsCsv,
                label: "",
                placements: [placement.Toolbar, placement.Keyboard],
                groupId: "export",
                order: 300,
            },
            {
                id: FluentResultGridCommand.SaveAsJson,
                label: "",
                placements: [placement.Toolbar, placement.Keyboard],
                groupId: "export",
                order: 310,
            },
            {
                id: FluentResultGridCommand.SaveAsExcel,
                label: "",
                placements: [placement.Toolbar, placement.Keyboard],
                groupId: "export",
                order: 320,
            },
            {
                id: FluentResultGridCommand.SaveAsInsert,
                label: "",
                placements: [placement.Toolbar, placement.Keyboard],
                groupId: "export",
                order: 330,
            },
            {
                id: FluentResultGridCommand.SwitchToGridView,
                label: "",
                placements: [placement.Toolbar],
                groupId: "view",
                order: 100,
                isVisible: (context) => !!context.canToggleViewMode && context.viewMode === "text",
            },
            {
                id: FluentResultGridCommand.SwitchToTextView,
                label: "",
                placements: [placement.Toolbar],
                groupId: "view",
                order: 100,
                isVisible: (context) => !!context.canToggleViewMode && context.viewMode !== "text",
            },
            {
                id: FluentResultGridCommand.Maximize,
                label: "",
                placements: [placement.Toolbar],
                groupId: "view",
                order: 200,
                isVisible: (context) => !!context.canToggleMaximize && !context.isMaximized,
            },
            {
                id: FluentResultGridCommand.Restore,
                label: "",
                placements: [placement.Toolbar],
                groupId: "view",
                order: 200,
                isVisible: (context) => !!context.canToggleMaximize && !!context.isMaximized,
            },
        ],
    };
}

function getSortStateFromFilters(filters?: qr.ColumnFilterMap): FluentResultGridState["sort"] {
    for (const [columnId, filterState] of Object.entries(filters ?? {})) {
        if (filterState.sorted && filterState.sorted !== qr.SortProperties.NONE) {
            return {
                columnId,
                direction: filterState.sorted,
            };
        }
    }

    return undefined;
}

function getGridViewStateSignature(state: FluentResultGridState): string {
    return JSON.stringify({
        hiddenColumnIds: state.hiddenColumnIds ?? [],
        frozenColumnIndex: state.frozenColumnIndex,
        selection: state.selection ?? [],
        rowNumberColumnWidth: state.rowNumberColumnWidth,
    });
}

function getResultSetSummaryColumnSignature(summary: qr.ResultSetSummary | undefined): string {
    return (
        summary?.columnInfo
            .map((column) =>
                [
                    column.columnName,
                    column.dataType,
                    column.isXml ? "xml" : "",
                    column.isJson ? "json" : "",
                    column.isVector ? "vector" : "",
                ].join(","),
            )
            .join("|") ?? ""
    );
}

function areResultSetSummariesEquivalent(
    left: qr.ResultSetSummary | undefined,
    right: qr.ResultSetSummary | undefined,
): boolean {
    if (left === right) {
        return true;
    }

    if (!left || !right) {
        return false;
    }

    return (
        left.batchId === right.batchId &&
        left.id === right.id &&
        left.rowCount === right.rowCount &&
        getResultSetSummaryColumnSignature(left) === getResultSetSummaryColumnSignature(right)
    );
}

const QueryResultFluentResultGrid = forwardRef<ResultGridHandle, ResultGridProps>((props, ref) => {
    const fluentGridRef = useRef<FluentResultGridHandle | null>(null);
    useImperativeHandle(
        ref,
        () => ({
            focusGrid: () => fluentGridRef.current?.focusGrid(),
            clearSelection: () => fluentGridRef.current?.clearSelection?.(),
        }),
        [],
    );
    const context = useContext(QueryResultCommandsContext);
    const extensionRpc = context?.extensionRpc;
    const uri = useQueryResultSelector((state) => state.uri);
    const fontSettings = useQueryResultSelector((state) => state.fontSettings);
    const gridSettings = useQueryResultSelector((state) => state.gridSettings);
    const autoSizeColumnsMode =
        useQueryResultSelector((state) => state.autoSizeColumnsMode) ??
        qr.ResultsGridAutoSizeStyle.HeadersAndData;
    const inMemoryDataProcessingThreshold =
        useQueryResultSelector((state) => state.inMemoryDataProcessingThreshold) ?? 5000;
    const resultSetSummary = useQueryResultSelector(
        (state) => state.resultSetSummaries[props.batchId]?.[props.resultId],
        areResultSetSummariesEquivalent,
    );
    const [initialState, setInitialState] = useState<FluentResultGridState | undefined>();
    const [isInitialStateLoaded, setIsInitialStateLoaded] = useState(false);
    const isInitialStateLoadedRef = useRef(false);
    const latestDataSourceRowCountRef = useRef(resultSetSummary?.rowCount ?? 0);
    latestDataSourceRowCountRef.current = resultSetSummary?.rowCount ?? 0;
    const columnWidthsSignatureRef = useRef<string | undefined>(undefined);
    const filtersSignatureRef = useRef<string | undefined>(undefined);
    const gridViewStateSignatureRef = useRef<string | undefined>(undefined);
    const scrollPositionSignatureRef = useRef<string | undefined>(undefined);
    const freezeFirstColumnByDefaultRef = useRef(gridSettings?.freezeFirstColumnByDefault ?? false);
    freezeFirstColumnByDefaultRef.current = gridSettings?.freezeFirstColumnByDefault ?? false;

    useEffect(() => {
        if (!extensionRpc || !uri) {
            return;
        }

        let disposed = false;
        isInitialStateLoadedRef.current = false;
        setIsInitialStateLoaded(false);
        void (async () => {
            const [filters, columnWidths, gridViewState, scrollPosition] = await Promise.all([
                extensionRpc.sendRequest(qr.GetFiltersRequest.type, {
                    uri,
                    gridId: props.gridId,
                }),
                extensionRpc.sendRequest(qr.GetColumnWidthsRequest.type, {
                    uri,
                    gridId: props.gridId,
                }),
                extensionRpc.sendRequest(qr.GetGridViewStateRequest.type, {
                    uri,
                    gridId: props.gridId,
                }),
                extensionRpc.sendRequest(qr.GetGridScrollPositionRequest.type, {
                    uri,
                    gridId: props.gridId,
                }),
            ]);

            if (disposed) {
                return;
            }

            const nextInitialState: FluentResultGridState = {
                ...(gridViewState ?? {}),
                frozenColumnIndex: getFluentResultGridInitialFrozenColumnIndex(
                    gridViewState?.frozenColumnIndex,
                    freezeFirstColumnByDefaultRef.current,
                ),
                columnWidths,
                filters: filters ?? {},
                sort: getSortStateFromFilters(filters),
                scrollPosition,
            };
            columnWidthsSignatureRef.current = JSON.stringify(columnWidths ?? []);
            filtersSignatureRef.current = JSON.stringify(filters ?? {});
            gridViewStateSignatureRef.current = getGridViewStateSignature(nextInitialState);
            scrollPositionSignatureRef.current = JSON.stringify(scrollPosition ?? {});
            setInitialState(nextInitialState);
            isInitialStateLoadedRef.current = true;
            setIsInitialStateLoaded(true);
        })();

        return () => {
            disposed = true;
        };
    }, [extensionRpc, props.gridId, uri]);

    const dataSource = useMemo(
        () => ({
            kind: "windowed" as const,
            rowCount: latestDataSourceRowCountRef.current,
            getRows: async (offset: number, count: number) => {
                if (!extensionRpc || !uri) {
                    return [];
                }

                const response = await extensionRpc.sendRequest(qr.GetRowsRequest.type, {
                    uri,
                    batchId: props.batchId,
                    resultId: props.resultId,
                    rowStart: offset,
                    numberOfRows: count,
                });
                return response?.rows ?? [];
            },
        }),
        [extensionRpc, props.batchId, props.resultId, uri],
    );

    const handleStateChange = useCallback(
        (state: FluentResultGridState) => {
            if (!context || !uri || !isInitialStateLoadedRef.current) {
                return;
            }

            const columnWidthsSignature = JSON.stringify(state.columnWidths ?? []);
            if (columnWidthsSignature !== columnWidthsSignatureRef.current) {
                columnWidthsSignatureRef.current = columnWidthsSignature;
                void context.extensionRpc.sendRequest(qr.SetColumnWidthsRequest.type, {
                    uri,
                    gridId: props.gridId,
                    columnWidths: state.columnWidths ?? [],
                });
            }

            const filtersSignature = JSON.stringify(state.filters ?? {});
            if (filtersSignature !== filtersSignatureRef.current) {
                filtersSignatureRef.current = filtersSignature;
                void context.extensionRpc.sendRequest(qr.SetFiltersRequest.type, {
                    uri,
                    gridId: props.gridId,
                    filters: state.filters ?? {},
                });
            }

            const gridViewStateSignature = getGridViewStateSignature(state);
            if (gridViewStateSignature !== gridViewStateSignatureRef.current) {
                gridViewStateSignatureRef.current = gridViewStateSignature;
                void context.extensionRpc.sendRequest(qr.SetGridViewStateRequest.type, {
                    uri,
                    gridId: props.gridId,
                    gridViewState: {
                        hiddenColumnIds: state.hiddenColumnIds,
                        frozenColumnIndex: state.frozenColumnIndex,
                        selection: state.selection,
                        rowNumberColumnWidth: state.rowNumberColumnWidth,
                    },
                });
            }

            const scrollPositionSignature = JSON.stringify(state.scrollPosition ?? {});
            if (
                state.scrollPosition &&
                scrollPositionSignature !== scrollPositionSignatureRef.current
            ) {
                scrollPositionSignatureRef.current = scrollPositionSignature;
                void context.extensionRpc.sendNotification(
                    qr.SetGridScrollPositionNotification.type,
                    {
                        uri,
                        gridId: props.gridId,
                        scrollLeft: state.scrollPosition.scrollLeft,
                        scrollTop: state.scrollPosition.scrollTop,
                        scrollTopOffset: state.scrollPosition.scrollTopOffset,
                    },
                );
            }
        },
        [context, props.gridId, uri],
    );

    const handleSelectionSummaryChange = useCallback(
        (
            selection: readonly qr.ISlickRange[],
            displaySelection: readonly qr.ISlickRange[] = selection,
        ) => {
            if (!context || !uri || !resultSetSummary) {
                return;
            }

            void context.extensionRpc.sendNotification(qr.SetSelectionSummaryRequest.type, {
                selection: [...selection],
                displaySelection: [...displaySelection],
                uri,
                gridId: props.gridId,
                batchId: resultSetSummary.batchId,
                resultId: resultSetSummary.id,
            });
        },
        [context, props.gridId, resultSetSummary, uri],
    );

    const handleSelectionChange = useCallback(
        (selection: readonly qr.ISlickRange[]) => {
            props.onSelectionChange?.(selection.length > 0);
        },
        [props.onSelectionChange],
    );

    const handleCommand = useCallback(
        async (event: FluentResultGridCommandEvent) => {
            if (!context || !uri) {
                return;
            }

            const selection = [...(event.selection ?? [])];
            switch (event.commandId) {
                case FluentResultGridCommand.CopySelection:
                    await context.extensionRpc.sendRequest(qr.CopySelectionRequest.type, {
                        uri,
                        batchId: event.batchId,
                        resultId: event.resultId,
                        selection,
                        includeHeaders: undefined,
                        preserveSelectionLayout: true,
                    });
                    context.showCopyIndicator();
                    break;
                case FluentResultGridCommand.CopyWithHeaders:
                    await context.extensionRpc.sendRequest(qr.CopySelectionRequest.type, {
                        uri,
                        batchId: event.batchId,
                        resultId: event.resultId,
                        selection,
                        includeHeaders: true,
                        preserveSelectionLayout: true,
                    });
                    context.showCopyIndicator();
                    break;
                case FluentResultGridCommand.CopyHeaders:
                    await context.extensionRpc.sendRequest(qr.CopyHeadersRequest.type, {
                        uri,
                        batchId: event.batchId,
                        resultId: event.resultId,
                        selection,
                    });
                    context.showCopyIndicator();
                    break;
                case FluentResultGridCommand.CopyAsCsv:
                    await context.extensionRpc.sendRequest(qr.CopyAsCsvRequest.type, {
                        uri,
                        batchId: event.batchId,
                        resultId: event.resultId,
                        selection,
                    });
                    context.showCopyIndicator();
                    break;
                case FluentResultGridCommand.CopyAsJson:
                    await context.extensionRpc.sendRequest(qr.CopyAsJsonRequest.type, {
                        uri,
                        batchId: event.batchId,
                        resultId: event.resultId,
                        selection,
                        includeHeaders: true,
                    });
                    context.showCopyIndicator();
                    break;
                case FluentResultGridCommand.CopyAsInClause:
                    // A keyboard shortcut reaches here without the menu's isEnabled check.
                    if (!isFluentResultGridSingleColumnSelection(selection)) {
                        break;
                    }
                    await context.extensionRpc.sendRequest(qr.CopyAsInClauseRequest.type, {
                        uri,
                        batchId: event.batchId,
                        resultId: event.resultId,
                        selection,
                    });
                    context.showCopyIndicator();
                    break;
                case FluentResultGridCommand.CopyAsInsertInto:
                    await context.extensionRpc.sendRequest(qr.CopyAsInsertIntoRequest.type, {
                        uri,
                        batchId: event.batchId,
                        resultId: event.resultId,
                        selection,
                    });
                    context.showCopyIndicator();
                    break;
                case FluentResultGridCommand.CopyColumnName: {
                    const rawName = event.column?.columnName ?? event.columnId ?? "";
                    await context.extensionRpc.sendRequest(qr.CopyColumnNameRequest.type, {
                        columnName: `[${rawName.replace(/\]/g, "]]")}]`,
                    });
                    context.showCopyIndicator();
                    break;
                }
                case FluentResultGridCommand.SaveAsCsv:
                case FluentResultGridCommand.SaveAsJson:
                case FluentResultGridCommand.SaveAsExcel:
                case FluentResultGridCommand.SaveAsInsert: {
                    let format = "csv";
                    if (event.commandId === FluentResultGridCommand.SaveAsJson) {
                        format = "json";
                    } else if (event.commandId === FluentResultGridCommand.SaveAsExcel) {
                        format = "excel";
                    } else if (event.commandId === FluentResultGridCommand.SaveAsInsert) {
                        format = "insert";
                    }

                    await context.extensionRpc.sendRequest(qr.SaveResultsWebviewRequest.type, {
                        uri,
                        batchId: event.batchId,
                        resultId: event.resultId,
                        selection,
                        format,
                        origin: qr.QueryResultSaveAsTrigger.Toolbar,
                    });
                    break;
                }
                case FluentResultGridCommand.OpenCell:
                    if (event.cell?.languageId) {
                        context.openFileThroughLink(
                            event.cell.value.displayValue,
                            event.cell.languageId,
                        );
                    }
                    break;
                case FluentResultGridCommand.SwitchToGridView:
                    context.setResultViewMode(qr.QueryResultViewMode.Grid);
                    break;
                case FluentResultGridCommand.SwitchToTextView:
                    context.setResultViewMode(qr.QueryResultViewMode.Text);
                    break;
                case FluentResultGridCommand.Maximize:
                case FluentResultGridCommand.Restore:
                    props.onToggleMaximize?.();
                    break;
                default:
                    break;
            }
        },
        [context, props, uri],
    );

    const handleThresholdExceeded = useCallback(async () => {
        if (!context) {
            return;
        }

        await context.extensionRpc.sendRequest(qr.ShowFilterDisabledMessageRequest.type);
    }, [context]);

    useEffect(() => {
        isInitialStateLoadedRef.current = false;
        setIsInitialStateLoaded(false);
        setInitialState(undefined);
    }, [props.gridId, uri]);

    if (!context || !uri || !resultSetSummary) {
        return null;
    }

    return (
        <FluentResultGrid
            ref={fluentGridRef}
            gridId={props.gridId}
            resultSetSummary={resultSetSummary}
            dataSource={dataSource}
            heightMode={{ kind: "fill" }}
            showRowNumberColumn
            autoSizeColumnsMode={autoSizeColumnsMode}
            inMemoryDataProcessingThreshold={inMemoryDataProcessingThreshold}
            gridSettings={gridSettings}
            rowHeight={getRowHeight(
                fontSettings?.fontSize,
                normalizeRowPadding(gridSettings?.rowPadding),
            )}
            toolbar={{ visible: true }}
            viewMode={props.viewMode === qr.QueryResultViewMode.Text ? "text" : "grid"}
            canToggleViewMode
            canToggleMaximize={props.canToggleMaximize}
            isMaximized={props.isMaximized}
            initialState={initialState}
            initialStateReady={isInitialStateLoaded}
            onCommand={handleCommand}
            onStateChange={handleStateChange}
            onSelectionChange={handleSelectionChange}
            onSelectionSummaryChange={handleSelectionSummaryChange}
            onInMemoryDataProcessingThresholdExceeded={handleThresholdExceeded}
        />
    );
});

QueryResultFluentResultGrid.displayName = "QueryResultFluentResultGrid";

export function QueryResultFluentResultGridView() {
    const { keyBindings, themeKind } = useVscodeWebview<
        qr.QueryResultWebviewState,
        qr.QueryResultReducers
    >();
    const providerKeyBindings = useMemo(
        () => getFluentResultGridKeyBindings(keyBindings),
        [keyBindings],
    );
    const strings = useMemo(() => getQueryResultFluentGridStrings(), []);
    const defaultCommands = useMemo(() => getQueryResultFluentGridCommandConfiguration(), []);
    const theme = useMemo<FluentResultGridTheme>(
        () => ({
            kind: toFluentThemeKind(themeKind),
        }),
        [themeKind],
    );

    return (
        <FluentResultGridProvider
            strings={strings}
            keyBindings={providerKeyBindings}
            theme={theme}
            overlayRootProps={vscodeOverlayRootProps}
            defaultCommands={defaultCommands}>
            <QueryResultsGridView GridComponent={QueryResultFluentResultGrid} />
        </FluentResultGridProvider>
    );
}
