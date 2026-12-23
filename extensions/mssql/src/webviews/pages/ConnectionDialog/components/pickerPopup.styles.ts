/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { makeStyles } from "@fluentui/react-components";

export const PICKER_ROW_HEIGHT = 24;
const MAX_VISIBLE_ROWS = 10;

/** The list below a picker field: the database picker and the connection group picker. */
export const usePickerPopupStyles = makeStyles({
    popup: {
        display: "flex",
        flexDirection: "column",
        boxSizing: "border-box",
        overflow: "hidden",
        zIndex: 1000,
        fontSize: "13px",
        color: "var(--vscode-editorWidget-foreground, var(--vscode-foreground))",
        backgroundColor: "var(--vscode-editorWidget-background)",
        border: "1px solid var(--vscode-editorWidget-border, var(--vscode-contrastBorder, transparent))",
        borderRadius: "4px",
        boxShadow: "0 4px 12px var(--vscode-widget-shadow)",
    },
    list: {
        position: "relative",
        flexShrink: 1,
        minHeight: `${PICKER_ROW_HEIGHT}px`,
        maxHeight: `${PICKER_ROW_HEIGHT * MAX_VISIBLE_ROWS}px`,
        overflowY: "auto",
        overflowX: "hidden",
    },
    rows: {
        position: "relative",
        width: "100%",
    },
    row: {
        position: "absolute",
        top: 0,
        left: 0,
        width: "100%",
        height: `${PICKER_ROW_HEIGHT}px`,
        lineHeight: `${PICKER_ROW_HEIGHT}px`,
        boxSizing: "border-box",
        padding: "0 10px",
        overflow: "hidden",
        textOverflow: "ellipsis",
        whiteSpace: "nowrap",
    },
    option: {
        cursor: "pointer",
        ":hover": {
            backgroundColor: "var(--vscode-list-hoverBackground)",
        },
    },
    selectedOption: {
        backgroundColor: "var(--vscode-list-inactiveSelectionBackground)",
        color: "var(--vscode-list-inactiveSelectionForeground, inherit)",
    },
    activeOption: {
        backgroundColor: "var(--vscode-list-activeSelectionBackground)",
        color: "var(--vscode-list-activeSelectionForeground)",
        outline: "1px solid var(--vscode-contrastActiveBorder, transparent)",
        outlineOffset: "-1px",
        ":hover": {
            backgroundColor: "var(--vscode-list-activeSelectionBackground)",
        },
    },
    match: {
        backgroundColor: "transparent",
        color: "var(--vscode-list-highlightForeground)",
        fontWeight: 600,
    },
    activeMatch: {
        color: "var(--vscode-list-focusHighlightForeground, inherit)",
    },
});
