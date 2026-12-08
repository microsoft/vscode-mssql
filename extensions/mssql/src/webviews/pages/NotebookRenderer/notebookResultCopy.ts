/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import type { DbCellValue, IDbColumn, ISlickRange } from "../../../sharedInterfaces/queryResult";
import type { NotebookCopyAsCsvOptions } from "../../../sharedInterfaces/notebookQueryResult";

/**
 * Copy formats for notebook results. The notebook renderer has every row in memory and no query
 * service to ask, so it builds the clipboard text itself.
 *
 * Selections use result coordinates: rows are indexes into `rows` and cells are data column
 * indexes into `columnInfo` (the row-number column is not part of them). Rows are emitted in the
 * order they first appear in the selection, which is the order they are displayed. A row selected
 * by several ranges is emitted once, with blank (or NULL) values for the columns it does not have
 * selected.
 */
export interface NotebookCopySource {
    columnInfo: readonly IDbColumn[];
    rows: readonly (readonly DbCellValue[])[];
    eol: string;
    copyAsCsvOptions?: NotebookCopyAsCsvOptions;
}

export type NotebookCopyFormat =
    | "text"
    | "textWithHeaders"
    | "headers"
    | "csv"
    | "json"
    | "inClause"
    | "insertInto";

const NUMERIC_SQL_TYPES = new Set([
    "int",
    "bigint",
    "smallint",
    "tinyint",
    "decimal",
    "numeric",
    "float",
    "real",
    "money",
    "smallmoney",
    "bit",
]);

const JSON_NUMBER_TYPES = new Set([
    "int",
    "bigint",
    "smallint",
    "tinyint",
    "decimal",
    "numeric",
    "float",
    "real",
    "money",
    "smallmoney",
]);

const JSON_NUMBER_PATTERN = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/;
const SQL_NUMBER_PATTERN = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/;
const NOTEBOOK_INSERT_ROW_LIMIT = 1000;

function getSelectedColumns(source: NotebookCopySource, ranges: readonly ISlickRange[]): number[] {
    const columns = new Set<number>();
    for (const range of ranges) {
        const from = Math.max(0, Math.min(range.fromCell, range.toCell));
        const to = Math.min(source.columnInfo.length - 1, Math.max(range.fromCell, range.toCell));
        for (let cell = from; cell <= to; cell++) {
            columns.add(cell);
        }
    }
    return [...columns].sort((a, b) => a - b);
}

function getSelectedRows(source: NotebookCopySource, ranges: readonly ISlickRange[]): number[] {
    const seen = new Set<number>();
    const rows: number[] = [];
    for (const range of ranges) {
        const from = Math.max(0, Math.min(range.fromRow, range.toRow));
        const to = Math.min(source.rows.length - 1, Math.max(range.fromRow, range.toRow));
        for (let row = from; row <= to; row++) {
            if (!seen.has(row)) {
                seen.add(row);
                rows.push(row);
            }
        }
    }
    return rows;
}

function isCellSelected(ranges: readonly ISlickRange[], row: number, cell: number): boolean {
    return ranges.some(
        (range) =>
            row >= Math.min(range.fromRow, range.toRow) &&
            row <= Math.max(range.fromRow, range.toRow) &&
            cell >= Math.min(range.fromCell, range.toCell) &&
            cell <= Math.max(range.fromCell, range.toCell),
    );
}

function getCell(source: NotebookCopySource, row: number, cell: number): DbCellValue | undefined {
    return source.rows[row]?.[cell];
}

function getCellText(source: NotebookCopySource, row: number, cell: number): string {
    const value = getCell(source, row, cell);
    if (!value) {
        return "";
    }
    return value.isNull ? "NULL" : (value.displayValue ?? "");
}

function getColumnName(source: NotebookCopySource, cell: number): string {
    return source.columnInfo[cell]?.columnName ?? "";
}

function getDataType(source: NotebookCopySource, cell: number): string | undefined {
    return source.columnInfo[cell]?.dataTypeName?.toLowerCase();
}

function isNumericSqlColumn(source: NotebookCopySource, cell: number): boolean {
    const type = getDataType(source, cell);
    return !!type && NUMERIC_SQL_TYPES.has(type);
}

function sqlString(value: string): string {
    return "'" + value.replace(/'/g, "''") + "'";
}

function sqlIdentifier(value: string): string {
    return `[${value.replaceAll("]", "]]")}]`;
}

function formatText(
    source: NotebookCopySource,
    ranges: readonly ISlickRange[],
    includeHeaders: boolean,
): string {
    const columns = getSelectedColumns(source, ranges);
    if (columns.length === 0) {
        return "";
    }
    const lines: string[] = [];
    if (includeHeaders) {
        lines.push(columns.map((cell) => getColumnName(source, cell)).join("\t"));
    }
    for (const row of getSelectedRows(source, ranges)) {
        lines.push(
            columns
                .map((cell) =>
                    isCellSelected(ranges, row, cell) ? getCellText(source, row, cell) : "",
                )
                .join("\t"),
        );
    }
    return lines.join(source.eol);
}

function formatHeaders(source: NotebookCopySource, ranges: readonly ISlickRange[]): string {
    return getSelectedColumns(source, ranges)
        .map((cell) => getColumnName(source, cell))
        .join("\t");
}

function formatCsv(source: NotebookCopySource, ranges: readonly ISlickRange[]): string {
    const {
        delimiter = ",",
        includeHeaders = true,
        lineSeparator = source.eol,
        textIdentifier = '"',
    } = source.copyAsCsvOptions ?? {};
    const quote = (value: string): string =>
        value.includes(textIdentifier) ||
        value.includes(delimiter) ||
        value.includes("\n") ||
        value.includes("\r")
            ? textIdentifier +
              value.replaceAll(textIdentifier, textIdentifier + textIdentifier) +
              textIdentifier
            : value;

    const columns = getSelectedColumns(source, ranges);
    const lines: string[] = [];
    if (includeHeaders) {
        lines.push(columns.map((cell) => quote(getColumnName(source, cell))).join(delimiter));
    }
    for (const row of getSelectedRows(source, ranges)) {
        lines.push(
            columns
                .map((cell) =>
                    isCellSelected(ranges, row, cell) ? quote(getCellText(source, row, cell)) : "",
                )
                .join(delimiter),
        );
    }
    return lines.join(lineSeparator);
}

function formatJson(source: NotebookCopySource, ranges: readonly ISlickRange[]): string {
    const eol = source.eol;
    const columns = getSelectedColumns(source, ranges).map((cell) => {
        const type = getDataType(source, cell);
        return {
            cell,
            key: JSON.stringify(getColumnName(source, cell)),
            isJsonNumber: !!type && JSON_NUMBER_TYPES.has(type),
        };
    });

    const objects = getSelectedRows(source, ranges).map((row) => {
        const pairs = columns.map(({ cell, key, isJsonNumber }) => {
            const value = getCell(source, row, cell);
            if (!isCellSelected(ranges, row, cell) || !value || value.isNull) {
                return `    ${key}: null`;
            }
            const text = value.displayValue ?? "";
            const json =
                isJsonNumber && JSON_NUMBER_PATTERN.test(text) ? text : JSON.stringify(text);
            return `    ${key}: ${json}`;
        });
        return `  {${eol}${pairs.join(`,${eol}`)}${eol}  }`;
    });
    return `[${eol}${objects.join(`,${eol}`)}${eol}]`;
}

/** Returns undefined when the selection covers more than one column. */
function formatInClause(
    source: NotebookCopySource,
    ranges: readonly ISlickRange[],
): string | undefined {
    const columns = getSelectedColumns(source, ranges);
    if (columns.length !== 1) {
        return undefined;
    }
    const [cell] = columns;
    const isNumeric = isNumericSqlColumn(source, cell);
    const values = getSelectedRows(source, ranges).map((row) => {
        const value = getCell(source, row, cell);
        if (value?.isNull) {
            return "NULL";
        }
        const text = value?.displayValue ?? "";
        return isNumeric && SQL_NUMBER_PATTERN.test(text) ? text : sqlString(text);
    });
    const indented = values.map((value, i) => `    ${value}${i < values.length - 1 ? "," : ""}`);
    return ["IN", "(", ...indented, ")"].join(source.eol);
}

function formatInsertInto(source: NotebookCopySource, ranges: readonly ISlickRange[]): string {
    const columns = getSelectedColumns(source, ranges).map((cell) => ({
        cell,
        isNumeric: isNumericSqlColumn(source, cell),
    }));
    const rows = getSelectedRows(source, ranges);
    if (columns.length === 0 || rows.length === 0) {
        return "";
    }

    const valueRows = rows.map((row) => {
        const values = columns.map(({ cell, isNumeric }) => {
            const value = getCell(source, row, cell);
            if (!isCellSelected(ranges, row, cell) || !value || value.isNull) {
                return "NULL";
            }
            const text = value.displayValue ?? "";
            return isNumeric && SQL_NUMBER_PATTERN.test(text) ? text : sqlString(text);
        });
        return `    (${values.join(", ")})`;
    });

    const columnList = columns
        .map(({ cell }) => sqlIdentifier(getColumnName(source, cell)))
        .join(", ");
    const statements: string[] = [];
    for (let start = 0; start < valueRows.length; start += NOTEBOOK_INSERT_ROW_LIMIT) {
        const batch = valueRows.slice(start, start + NOTEBOOK_INSERT_ROW_LIMIT);
        const lines = batch.map((line, i) => line + (i < batch.length - 1 ? "," : ";"));
        statements.push(
            [`INSERT INTO TableName (${columnList})`, "VALUES", ...lines].join(source.eol),
        );
    }
    return statements.join(source.eol + source.eol);
}

/**
 * Build the clipboard text for a selection. Returns undefined only for an IN clause over more
 * than one column, which has no valid text.
 */
export function formatNotebookSelection(
    format: NotebookCopyFormat,
    source: NotebookCopySource,
    ranges: readonly ISlickRange[],
): string | undefined {
    switch (format) {
        case "text":
            return formatText(source, ranges, false);
        case "textWithHeaders":
            return formatText(source, ranges, true);
        case "headers":
            return formatHeaders(source, ranges);
        case "csv":
            return formatCsv(source, ranges);
        case "json":
            return formatJson(source, ranges);
        case "inClause":
            return formatInClause(source, ranges);
        case "insertInto":
            return formatInsertInto(source, ranges);
    }
}
