/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { makeStyles, shorthands } from "@fluentui/react-components";

/** Height of one row in the collection list. */
export const LIST_ROW_HEIGHT = 30;
/** Height of one row in the contents grid. */
export const GRID_ROW_HEIGHT = 32;
/** Height of the area that holds both panes. */
export const EXPLORER_HEIGHT = 380;
/** Width of the collection list until the user drags the divider. */
export const DEFAULT_LIST_WIDTH = 250;

const smallCaps = {
    fontSize: "11px",
    fontWeight: 600,
    letterSpacing: "0.06em",
    textTransform: "uppercase" as const,
    color: "var(--vscode-descriptionForeground)",
};

export const useSqlExplorerStyles = makeStyles({
    sqlExplorerWrapper: {
        width: "100%",
        boxSizing: "border-box",
        marginBottom: "12px",
    },

    //#region Header: section label, account and tenant

    headerRow: {
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        justifyContent: "space-between",
        gap: "8px 12px",
        marginBottom: "10px",
    },
    sectionLabel: {
        ...smallCaps,
        fontSize: "12px",
    },
    pickers: {
        display: "flex",
        flexWrap: "wrap",
        gap: "8px",
        flex: "0 1 auto",
        minWidth: 0,
        justifyContent: "flex-end",
    },
    accountPicker: {
        width: "290px",
        maxWidth: "100%",
    },
    tenantPicker: {
        width: "220px",
        maxWidth: "100%",
    },
    pickerValue: {
        display: "flex",
        alignItems: "center",
        gap: "8px",
        minWidth: 0,
        overflow: "hidden",
        textOverflow: "ellipsis",
        whiteSpace: "nowrap",
    },
    pickerIcon: {
        flexShrink: 0,
    },

    //#endregion

    frame: {
        display: "flex",
        height: `${EXPLORER_HEIGHT}px`,
        width: "100%",
        minWidth: 0,
        overflow: "hidden",
        border: "1px solid var(--vscode-panel-border)",
        borderRadius: "6px",
    },

    //#region Collection list (subscriptions, workspaces)

    listPane: {
        display: "flex",
        flexDirection: "column",
        height: "100%",
        minWidth: 0,
        flexShrink: 0,
        backgroundColor: "var(--vscode-sideBar-background)",
    },
    listPaneCollapsed: {
        width: "36px",
        alignItems: "center",
        paddingTop: "8px",
        boxSizing: "border-box",
    },
    listHeader: {
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        padding: "10px 8px 6px 10px",
        flexShrink: 0,
    },
    listTitle: {
        ...smallCaps,
        whiteSpace: "nowrap",
        overflow: "hidden",
        textOverflow: "ellipsis",
    },
    listSearch: {
        margin: "0 8px 6px",
        maxWidth: "none",
        flexShrink: 0,
    },
    listScroll: {
        flex: "1 1 0",
        minHeight: 0,
        overflowY: "auto",
        overflowX: "hidden",
        padding: "0 6px 6px",
    },
    groupLabel: {
        fontSize: "11px",
        color: "var(--vscode-descriptionForeground)",
        padding: "6px 4px 2px",
    },
    listItem: {
        display: "flex",
        alignItems: "center",
        gap: "8px",
        height: `${LIST_ROW_HEIGHT}px`,
        minHeight: `${LIST_ROW_HEIGHT}px`,
        boxSizing: "border-box",
        padding: "0 4px 0 8px",
        borderRadius: "4px",
        cursor: "pointer",
        "& [data-star]": {
            visibility: "hidden",
        },
        "&:hover": {
            backgroundColor: "var(--vscode-list-hoverBackground)",
        },
        "&:hover [data-star], &:focus-within [data-star]": {
            visibility: "visible",
        },
    },
    listItemSelected: {
        backgroundColor: "var(--vscode-list-activeSelectionBackground)",
        color: "var(--vscode-list-activeSelectionForeground)",
        "&:hover": {
            backgroundColor: "var(--vscode-list-activeSelectionBackground)",
        },
        "@media (forced-colors:active)": {
            background: "Highlight",
            color: "HighlightText",
        },
    },
    itemName: {
        flex: 1,
        minWidth: 0,
        overflow: "hidden",
        textOverflow: "ellipsis",
        whiteSpace: "nowrap",
    },
    iconSlot: {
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
    starButton: {
        flexShrink: 0,
        padding: 0,
        width: "22px",
        height: "22px",
        minWidth: "22px",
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
    collapseButton: {
        flexShrink: 0,
        minWidth: "22px",
    },

    //#endregion

    dragHandle: {
        width: "1px",
        cursor: "ew-resize",
        flexShrink: 0,
        backgroundColor: "var(--vscode-panel-border)",
        position: "relative",
        // A wider invisible grab area around the 1px line.
        "::after": {
            content: '""',
            position: "absolute",
            top: 0,
            bottom: 0,
            left: "-3px",
            right: "-3px",
        },
        "&:hover": {
            backgroundColor: "var(--vscode-sash-hoverBorder, var(--vscode-focusBorder))",
        },
    },

    //#region Contents (servers, databases)

    contentPane: {
        flex: "1 1 0",
        minWidth: 0,
        height: "100%",
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
    },
    contentHeader: {
        display: "flex",
        flexDirection: "column",
        gap: "8px",
        padding: "10px 12px",
        flexShrink: 0,
        borderBottom: "1px solid var(--vscode-panel-border)",
    },
    contentTitleRow: {
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        gap: "8px 12px",
    },
    contentTitle: {
        display: "flex",
        alignItems: "baseline",
        gap: "8px",
        flex: "1 1 160px",
        minWidth: 0,
    },
    contentName: {
        fontWeight: 600,
        overflow: "hidden",
        textOverflow: "ellipsis",
        whiteSpace: "nowrap",
    },
    contentCount: {
        fontSize: "12px",
        whiteSpace: "nowrap",
        color: "var(--vscode-descriptionForeground)",
    },
    contentSearch: {
        flex: "0 1 280px",
        minWidth: "160px",
        maxWidth: "280px",
    },
    chips: {
        display: "flex",
        flexWrap: "wrap",
        gap: "6px",
    },
    chip: {
        minWidth: 0,
        height: "24px",
        padding: "0 12px",
        borderRadius: "12px",
        fontWeight: 400,
        ...shorthands.border("1px", "solid", "var(--vscode-panel-border)"),
    },
    chipSelected: {
        ...shorthands.borderColor("var(--vscode-focusBorder)"),
    },
    gridHeader: {
        display: "flex",
        alignItems: "center",
        height: "30px",
        padding: "0 12px 0 14px",
        flexShrink: 0,
        fontSize: "12px",
        color: "var(--vscode-descriptionForeground)",
        borderBottom: "1px solid var(--vscode-panel-border)",
    },
    gridScroll: {
        flex: "1 1 0",
        minHeight: 0,
        overflowY: "auto",
        overflowX: "hidden",
        position: "relative",
    },
    gridRow: {
        display: "flex",
        alignItems: "center",
        height: `${GRID_ROW_HEIGHT}px`,
        boxSizing: "border-box",
        padding: "0 12px",
        cursor: "pointer",
        borderLeft: "2px solid transparent",
        outline: "none",
        "&:hover": {
            backgroundColor: "var(--vscode-list-hoverBackground)",
        },
        "&:focus-visible": {
            outline: "1px solid var(--vscode-focusBorder)",
            outlineOffset: "-1px",
        },
    },
    gridRowSelected: {
        backgroundColor: "var(--vscode-list-activeSelectionBackground)",
        color: "var(--vscode-list-activeSelectionForeground)",
        ...shorthands.borderColor("var(--vscode-focusBorder)"),
        "&:hover": {
            backgroundColor: "var(--vscode-list-activeSelectionBackground)",
        },
    },
    nameColumn: {
        flex: "1.4 1 0",
        minWidth: 0,
        display: "flex",
        alignItems: "center",
        gap: "8px",
    },
    secondColumn: {
        flex: "1 1 0",
        minWidth: 0,
        overflow: "hidden",
        textOverflow: "ellipsis",
        whiteSpace: "nowrap",
        paddingLeft: "12px",
    },
    serverName: {
        fontWeight: 600,
        // Size to the name so the database count sits right after it.
        flex: "0 1 auto",
    },
    countBadge: {
        flexShrink: 0,
        fontSize: "11px",
        lineHeight: "16px",
        padding: "0 6px",
        borderRadius: "8px",
        backgroundColor: "var(--vscode-badge-background)",
        color: "var(--vscode-badge-foreground)",
    },
    chevron: {
        flexShrink: 0,
        width: "16px",
        height: "16px",
    },

    //#endregion

    messageContainer: {
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: "12px",
        padding: "16px",
        flex: "1 1 0",
        minHeight: 0,
        textAlign: "center",
        color: "var(--vscode-descriptionForeground)",
    },
    errorIcon: {
        width: "20px",
        height: "20px",
        flexShrink: 0,
    },
    skeletonRow: {
        display: "flex",
        alignItems: "center",
        gap: "8px",
        height: `${GRID_ROW_HEIGHT}px`,
        padding: "0 12px",
        boxSizing: "border-box",
    },
    skeletonCell: {
        flex: 1,
        minWidth: 0,
    },
});
