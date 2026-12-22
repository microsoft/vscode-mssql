/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import type { Formatter, FormatterResultWithHtml } from "slickgrid-react";
import { htmlEncode } from "@slickgrid-universal/utils";
import { isJson } from "../../jsonUtils";
import { locConstants } from "../../locConstants";
import { isXmlCell } from "../../xmlUtils";
import type { IDbColumn } from "../../../../sharedInterfaces/queryResult";
import {
    FLUENT_RESULT_GRID_NULL_CELL_CSS_CLASS,
    registerFluentResultGridCellContentResolver,
    type FluentResultGridCellContent,
    type FluentResultGridCellContentResolver,
} from "./fluentResultGridCellContent";
import type { FluentResultGridDataRow } from "./fluentResultGridDataView";

function isDbCellValue(value: unknown): value is { displayValue: string; isNull: boolean } {
    return (
        typeof value === "object" && value !== null && "displayValue" in value && "isNull" in value
    );
}

function hasDocumentLanguage(value: unknown): boolean {
    if (!isDbCellValue(value)) {
        return false;
    }
    const languageId = (value as { languageId?: unknown }).languageId;
    return languageId === "xml" || languageId === "json";
}

function getCellDisplayValue(cellValue: string): string {
    const valueToDisplay = cellValue.length > 250 ? `${cellValue.slice(0, 250)}...` : cellValue;
    return valueToDisplay.replace(/(\r\n|\n|\r)/g, "↵");
}

function getTextCellContent(value: unknown): FluentResultGridCellContent {
    if (isDbCellValue(value)) {
        return {
            text: value.isNull ? "NULL" : getCellDisplayValue(value.displayValue),
            isNull: value.isNull,
            needsElement: false,
        };
    }
    return {
        text: typeof value === "string" ? getCellDisplayValue(value) : "",
        isNull: false,
        needsElement: false,
    };
}

function createCellValueElement({
    tagName,
    valueToDisplay,
    titleValue = valueToDisplay,
    cellClasses,
}: {
    tagName: "a" | "span";
    valueToDisplay: string;
    titleValue?: string;
    cellClasses: string;
}): HTMLElement {
    const element = document.createElement(tagName);
    element.className = cellClasses;
    element.title = titleValue;
    element.textContent = valueToDisplay;
    return element;
}

function getTextCellFormatterResult({
    text,
    isNull,
}: FluentResultGridCellContent): FormatterResultWithHtml {
    return {
        html: createCellValueElement({
            tagName: "span",
            valueToDisplay: text,
            titleValue: isNull ? "" : text,
            cellClasses: isNull
                ? "grid-cell-value-container missing-value"
                : "grid-cell-value-container",
        }),
        addClasses: isNull ? FLUENT_RESULT_GRID_NULL_CELL_CSS_CLASS : undefined,
    };
}

function getHyperlinkCellFormatterResult(value: unknown): FormatterResultWithHtml {
    const isHyperlink = isDbCellValue(value);
    return {
        html: createCellValueElement({
            tagName: isHyperlink ? "a" : "span",
            valueToDisplay: isHyperlink ? getCellDisplayValue(value.displayValue) : "",
            cellClasses: "grid-cell-value-container",
        }),
    };
}

export function getFluentResultGridColumnName(columnInfo: IDbColumn): string {
    return columnInfo.columnName === "Microsoft SQL Server 2005 XML Showplan"
        ? htmlEncode(locConstants.queryResult.showplanXML)
        : htmlEncode(columnInfo.columnName);
}

/** A cheap test that most values fail, so that only the rest are parsed as XML or JSON. */
function mayBeDocument(displayValue: string): boolean {
    return /^\s*[<{[]/.test(displayValue);
}

/** Decides what each cell of a column shows, including whether it is an XML/JSON link. */
function createCellContentResolver(columnInfo: IDbColumn): FluentResultGridCellContentResolver {
    const isDocumentColumn = columnInfo.isXml || columnInfo.isJson;

    if (columnInfo.isVector && !isDocumentColumn) {
        return (_row, value) => getTextCellContent(value);
    }

    // Values that look like documents are parsed until one of them is. Later ones are then links
    // without being parsed. The limit is on parsed rows, not on every row seen, so that a document
    // is still found after many plain rows.
    let hasDocuments = false;
    const parsedRows = new Set<number>();
    const maxParsedRows = 20;

    return (row, value) => {
        const content = getTextCellContent(value);
        if (content.isNull) {
            return content;
        }
        if (isDocumentColumn || hasDocumentLanguage(value)) {
            content.needsElement = true;
            return content;
        }

        const displayValue = isDbCellValue(value) ? value.displayValue : undefined;
        if (!displayValue || !mayBeDocument(displayValue)) {
            return content;
        }

        if (
            !hasDocuments &&
            row !== undefined &&
            parsedRows.size < maxParsedRows &&
            !parsedRows.has(row)
        ) {
            parsedRows.add(row);
            hasDocuments = isXmlCell(displayValue) || isJson(displayValue);
        }
        content.needsElement = hasDocuments;
        return content;
    };
}

export function getFluentResultGridColumnFormatter(
    columnInfo: IDbColumn,
): Formatter<FluentResultGridDataRow> {
    const resolveContent = createCellContentResolver(columnInfo);
    const formatter = ((row, _cell, value) => {
        const content = resolveContent(row, value);
        return content.needsElement
            ? getHyperlinkCellFormatterResult(value)
            : getTextCellFormatterResult(content);
    }) as Formatter<FluentResultGridDataRow>;
    registerFluentResultGridCellContentResolver(formatter, resolveContent);
    return formatter;
}

export function getFluentResultGridAutoSizeCellText(value: unknown): string {
    if (typeof value === "string") {
        return value;
    }

    if (isDbCellValue(value)) {
        return value.isNull ? "NULL" : (value.displayValue ?? "");
    }

    return "";
}
