/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { makeStyles } from "@fluentui/react-components";

/** Height of the search row at the top of each explorer pane. Both panes use it so they line up. */
export const PANE_HEADER_HEIGHT = 36;
/** Height of one row in the collection list and the contents grid. */
export const EXPLORER_ROW_HEIGHT = 26;
/** Height of the area that holds both panes. */
export const EXPLORER_HEIGHT = 400;

export const useSqlExplorerStyles = makeStyles({
    sqlExplorerWrapper: {
        width: "100%",
        boxSizing: "border-box",
    },
    /** The one bordered panel: the account toolbar on top, the two panes below. */
    frame: {
        display: "flex",
        flexDirection: "column",
        border: "1px solid var(--vscode-panel-border)",
        borderRadius: "4px",
        overflow: "hidden",
        minWidth: 0,
    },
    sqlExplorerTitle: {
        display: "block",
        marginBottom: "6px",
        fontWeight: "600",
    },
    /** Account and Tenant, above the two panes. */
    toolbar: {
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        gap: "6px 16px",
        minHeight: `${PANE_HEADER_HEIGHT}px`,
        boxSizing: "border-box",
        padding: "6px",
        borderBottom: "1px solid var(--vscode-panel-border)",
    },
    toolbarField: {
        display: "flex",
        alignItems: "center",
        gap: "8px",
        flex: "1 1 220px",
        minWidth: 0,
    },
    toolbarLabel: {
        flexShrink: 0,
        whiteSpace: "nowrap",
    },
    toolbarControl: {
        flex: 1,
        minWidth: 0,
        "& .fui-Dropdown__button": {
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
        },
    },
    workspaceExplorer: {
        display: "flex",
        height: `${EXPLORER_HEIGHT}px`,
        width: "100%",
        minWidth: 0,
        overflow: "hidden",
    },
    paneHeader: {
        display: "flex",
        alignItems: "center",
        gap: "4px",
        height: `${PANE_HEADER_HEIGHT}px`,
        minHeight: `${PANE_HEADER_HEIGHT}px`,
        boxSizing: "border-box",
        padding: "0 6px",
        flexShrink: 0,
        borderBottom: "1px solid var(--vscode-panel-border)",
    },
    paneSearch: {
        flex: 1,
        minWidth: 0,
        maxWidth: "100%",
    },
    workspaceList: {
        display: "flex",
        flexDirection: "column",
        height: "100%",
        minWidth: 0,
        overflow: "hidden",
        backgroundColor: "var(--vscode-sideBar-background)",
        flexShrink: 0,
    },
    workspaceListCollapsed: {
        display: "flex",
        flexDirection: "column",
        width: "36px",
        minWidth: "36px",
        alignItems: "center",
        backgroundColor: "var(--vscode-sideBar-background)",
        flexShrink: 0,
    },
    dragHandle: {
        width: "4px",
        cursor: "ew-resize",
        flexShrink: 0,
        backgroundColor: "var(--vscode-panel-border)",
        transition: "background-color 0.15s",
        "&:hover": {
            backgroundColor: "var(--vscode-sash-hoverBorder, var(--vscode-focusBorder))",
        },
    },
    workspaceContentList: {
        flex: "1 1 0",
        minWidth: 0,
        height: "100%",
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
    },
    workspaceContentBody: {
        flex: "1 1 0",
        minHeight: 0,
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
    },
    workspaceListContainer: {
        flex: "1 1 0",
        minHeight: 0,
        overflowY: "auto",
        overflowX: "hidden",
        padding: "4px",
        position: "relative",
    },
    workspaceItem: {
        display: "flex",
        alignItems: "center",
        gap: "6px",
        height: `${EXPLORER_ROW_HEIGHT}px`,
        minHeight: `${EXPLORER_ROW_HEIGHT}px`,
        boxSizing: "border-box",
        padding: "0 4px 0 6px",
        cursor: "pointer",
        borderRadius: "4px",
        fontSize: "13px",
        "&:hover": {
            backgroundColor: "var(--vscode-list-hoverBackground)",
        },
    },
    workspaceItemSelected: {
        backgroundColor: "var(--vscode-list-activeSelectionBackground)",
        color: "var(--vscode-list-activeSelectionForeground)",
        "@media (forced-colors:active)": {
            background: "Highlight",
            color: "HighlightText",
        },
        "&:hover": {
            backgroundColor: "var(--vscode-list-activeSelectionBackground)",
        },
    },
    itemName: {
        flex: 1,
        minWidth: 0,
        overflow: "hidden",
        textOverflow: "ellipsis",
        whiteSpace: "nowrap",
    },
    collapseButtonIcon: {
        fontSize: "12px",
    },
    collapseWorkspaceListButton: {
        flexShrink: 0,
        minWidth: "24px",
    },
    selectedDataGridRow: {
        backgroundColor: "var(--vscode-list-activeSelectionBackground)",
        color: "var(--vscode-list-activeSelectionForeground)",
        "&:hover": {
            backgroundColor: "var(--vscode-list-activeSelectionBackground)",
        },
    },
    gridHeaderCell: {
        whiteSpace: "nowrap",
        overflow: "hidden",
        textOverflow: "ellipsis",
    },
    workspaceListMessageContainer: {
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: "12px",
        padding: "16px",
        height: "100%",
        boxSizing: "border-box",
        color: "var(--vscode-descriptionForeground)",
        textAlign: "center",
    },
    workspaceContentMessageContainer: {
        padding: "16px",
        color: "var(--vscode-descriptionForeground)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        gap: "12px",
        flexDirection: "column",
        textAlign: "center",
        minHeight: 0,
        flex: "1 1 0",
    },
    iconContainer: {
        width: "16px",
        height: "16px",
        flexShrink: 0,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        color: "var(--vscode-icon-foreground)",
    },
    itemIcon: {
        width: "16px",
        height: "16px",
        flexShrink: 0,
    },
    errorIcon: {
        width: "20px",
        height: "20px",
        flexShrink: 0,
    },
    messageText: {
        textAlign: "center",
        maxWidth: "100%",
        overflowWrap: "break-word",
    },
    hideTextOverflowCell: {
        overflow: "hidden",
        whiteSpace: "nowrap",
        textOverflow: "ellipsis",
    },
    starButton: {
        flexShrink: 0,
        padding: "0",
        width: "20px",
        height: "20px",
        minWidth: "20px",
        cursor: "pointer",
        background: "transparent",
        border: "none",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        color: "inherit",
        borderRadius: "4px",
        "&:hover": {
            backgroundColor: "var(--vscode-toolbar-hoverBackground)",
        },
        "&:focus-visible": {
            outline: "1px solid var(--vscode-focusBorder)",
        },
    },
    starFilled: {
        color: "var(--vscode-charts-yellow)",
    },
    skeletonRow: {
        display: "flex",
        alignItems: "center",
        gap: "8px",
        height: `${EXPLORER_ROW_HEIGHT}px`,
        // Same side padding as the pane header, so the bars line up with the search box.
        padding: "0 6px",
        boxSizing: "border-box",
    },
    skeletonCell: {
        flex: 1,
        minWidth: 0,
    },
});
