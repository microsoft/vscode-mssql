/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { useCallback, useMemo, type CSSProperties } from "react";
import {
    FluentResultGrid,
    FluentResultGridCommand,
    FluentResultGridCommandPlacement,
    type FluentResultGridCommandConfiguration,
    type FluentResultGridCommandContribution,
    type FluentResultGridCommandEvent,
    type FluentResultGridInMemoryDataSource,
} from "../../common/FluentResultGrid";
import { locConstants } from "../../common/locConstants";
import { getEOL } from "../../common/utils";
import {
    ResultsGridAutoSizeStyle,
    type DbCellValue,
    type IDbColumn,
    type ISlickRange,
    type ResultSetSummary,
} from "../../../sharedInterfaces/queryResult";
import {
    summarizeSelectionCells,
    type SelectionCell,
} from "../../../sharedInterfaces/selectionSummary";
import type {
    NotebookCopyAsCsvOptions,
    NotebookOpenCellMessage,
    NotebookSelectionSummaryMessage,
} from "../../../sharedInterfaces/notebookQueryResult";
import { formatNotebookSelection, type NotebookCopyFormat } from "./notebookResultCopy";
import { getNotebookGridHeight, NOTEBOOK_GRID_ROW_HEIGHT } from "./notebookGridSize";

export interface NotebookResultGridProps {
    columnInfo: IDbColumn[];
    rows: DbCellValue[][];
    rowCount: number;
    /** Zero-based position of this result set in the cell output. */
    resultSetIndex?: number;
    addBottomSpacing?: boolean;
    copyAsCsvOptions?: NotebookCopyAsCsvOptions;
    postMessage?: (message: unknown) => void;
}

const copyFormats: Partial<Record<string, NotebookCopyFormat>> = {
    [FluentResultGridCommand.CopySelection]: "text",
    [FluentResultGridCommand.CopyWithHeaders]: "textWithHeaders",
    [FluentResultGridCommand.CopyHeaders]: "headers",
    [FluentResultGridCommand.CopyAsCsv]: "csv",
    [FluentResultGridCommand.CopyAsJson]: "json",
    [FluentResultGridCommand.CopyAsInClause]: "inClause",
    [FluentResultGridCommand.CopyAsInsertInto]: "insertInto",
};

function cellMenuCommand(
    id: string,
    groupId: string,
    order: number,
    hasShortcut = false,
): FluentResultGridCommandContribution {
    const placement = FluentResultGridCommandPlacement;
    return {
        id,
        label: "",
        placements: hasShortcut
            ? [placement.CellContextMenu, placement.Keyboard]
            : [placement.CellContextMenu],
        groupId,
        order,
    };
}

/**
 * Commands for notebook grids: the copy commands of the query results grid. Save As stays in the
 * notebook's own toolbar above the grid, so the grid's toolbar is hidden.
 */
export function getNotebookGridCommandConfiguration(): FluentResultGridCommandConfiguration {
    return {
        contributions: [
            cellMenuCommand(FluentResultGridCommand.SelectAll, "selection", 100, true),
            cellMenuCommand(FluentResultGridCommand.CopySelection, "clipboard", 200, true),
            cellMenuCommand(FluentResultGridCommand.CopyWithHeaders, "clipboard", 210, true),
            cellMenuCommand(FluentResultGridCommand.CopyHeaders, "clipboard", 220),
            cellMenuCommand(FluentResultGridCommand.CopyAsCsv, "copyAs", 230),
            cellMenuCommand(FluentResultGridCommand.CopyAsJson, "copyAs", 240),
            cellMenuCommand(FluentResultGridCommand.CopyAsInClause, "copyAs", 250),
            cellMenuCommand(FluentResultGridCommand.CopyAsInsertInto, "copyAs", 260),
            {
                id: FluentResultGridCommand.CopyColumnName,
                label: "",
                placements: [FluentResultGridCommandPlacement.ColumnHeaderMenu],
                groupId: "clipboard",
                order: 700,
            },
        ],
    };
}

/** Counts row arrays, so each execution's results get their own grid. */
let nextResultsKey = 0;

async function writeClipboard(text: string): Promise<void> {
    try {
        await navigator.clipboard.writeText(text);
    } catch {
        const textarea = document.createElement("textarea");
        textarea.value = text;
        textarea.style.position = "fixed";
        textarea.style.opacity = "0";
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand("copy");
        textarea.remove();
    }
}

/**
 * Yield the selected cells for the selection summary. Ranges use result coordinates (source rows
 * and data columns), so values come straight from the result rows, whatever the sort or filter.
 */
function* gatherSelectedCells(
    rows: readonly (readonly DbCellValue[])[],
    ranges: readonly ISlickRange[],
): Generator<SelectionCell> {
    for (const range of ranges) {
        for (let row = range.fromRow; row <= range.toRow; row++) {
            for (let cell = range.fromCell; cell <= range.toCell; cell++) {
                const value = rows[row]?.[cell];
                if (!value) {
                    continue;
                }
                yield {
                    isNull: Boolean(value.isNull),
                    text: value.isNull ? "" : (value.displayValue ?? ""),
                };
            }
        }
    }
}

export function NotebookResultGrid({
    columnInfo,
    rows,
    resultSetIndex = 0,
    addBottomSpacing,
    copyAsCsvOptions,
    postMessage,
}: NotebookResultGridProps) {
    const resultSetSummary = useMemo<ResultSetSummary>(
        () => ({
            id: resultSetIndex,
            batchId: 0,
            rowCount: rows.length,
            columnInfo,
            complete: true,
        }),
        [columnInfo, resultSetIndex, rows.length],
    );
    const dataSource = useMemo<FluentResultGridInMemoryDataSource>(
        () => ({ kind: "rows", rows, rowCount: rows.length }),
        [rows],
    );
    // A re-run renders into the same React root, so without a new key the grid would keep the
    // previous run's cached rows, filters and sort whenever the columns are unchanged.
    const resultsKey = useMemo(() => ++nextResultsKey, [rows]);

    const handleCommand = useCallback(
        async (event: FluentResultGridCommandEvent) => {
            const format = copyFormats[event.commandId];
            if (format) {
                const text = formatNotebookSelection(
                    format,
                    { columnInfo, rows, eol: getEOL(), copyAsCsvOptions },
                    event.selection ?? [],
                );
                if (text === undefined) {
                    postMessage?.({
                        type: "showError",
                        message: locConstants.queryResult.copyAsInClauseRequiresSingleColumn,
                    });
                    return;
                }
                await writeClipboard(text);
                return;
            }

            if (event.commandId === FluentResultGridCommand.CopyColumnName) {
                const name = event.column?.columnName ?? event.columnId ?? "";
                await writeClipboard(`[${name.replace(/\]/g, "]]")}]`);
                return;
            }

            const languageId = event.cell?.languageId;
            if (
                event.commandId === FluentResultGridCommand.OpenCell &&
                (languageId === "xml" || languageId === "json")
            ) {
                const message: NotebookOpenCellMessage = {
                    type: "openCell",
                    content: event.cell?.value.displayValue ?? "",
                    format: languageId,
                };
                postMessage?.(message);
            }
        },
        [columnInfo, copyAsCsvOptions, postMessage, rows],
    );

    // The status bar belongs to the extension host, so the renderer sends it the summary.
    const handleSelectionSummaryChange = useCallback(
        (selection: readonly ISlickRange[]) => {
            if (!postMessage) {
                return;
            }
            const message: NotebookSelectionSummaryMessage = {
                type: "selectionSummary",
                metrics: summarizeSelectionCells(gatherSelectedCells(rows, selection)),
            };
            postMessage(message);
        },
        [postMessage, rows],
    );

    // A fixed height keeps the output the same size from the first frame. VS Code measures the
    // output as soon as the renderer returns, before SlickGrid has rendered any rows.
    const style = useMemo<CSSProperties>(
        () => ({ height: getNotebookGridHeight(rows.length) }),
        [rows.length],
    );

    if (columnInfo.length === 0) {
        return null;
    }

    const className = addBottomSpacing
        ? "notebook-result-grid-container notebook-result-grid-container-spaced"
        : "notebook-result-grid-container";

    return (
        <div className={className} style={style}>
            <FluentResultGrid
                key={resultsKey}
                gridId={`notebook-result-grid-${resultSetIndex}`}
                resultSetSummary={resultSetSummary}
                dataSource={dataSource}
                heightMode={{ kind: "fill" }}
                showRowNumberColumn
                // Every row is already in the renderer, so sort and filter at any size.
                inMemoryDataProcessingThreshold={Number.POSITIVE_INFINITY}
                autoSizeColumnsMode={ResultsGridAutoSizeStyle.HeadersAndData}
                rowHeight={NOTEBOOK_GRID_ROW_HEIGHT}
                toolbar={{ visible: false }}
                ariaLabel={locConstants.queryResult.resultSet(1, resultSetIndex + 1)}
                onCommand={handleCommand}
                onSelectionSummaryChange={handleSelectionSummaryChange}
            />
        </div>
    );
}
