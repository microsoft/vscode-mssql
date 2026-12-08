/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import {
    FluentResultGridCommand,
    type FluentResultGridKeyBindingMap,
    type FluentResultGridStrings,
    type FluentResultGridTheme,
} from "../../common/FluentResultGrid";
import { locConstants } from "../../common/locConstants";
import {
    ColorThemeKind,
    WebviewAction,
    type WebviewKeyBindings,
} from "../../../sharedInterfaces/webview";

// Fluent result grid configuration shared by the query results webview and the SQL notebook
// renderer, so both grids use the same labels and shortcuts.

export function toFluentThemeKind(themeKind: ColorThemeKind): FluentResultGridTheme["kind"] {
    switch (themeKind) {
        case ColorThemeKind.Dark:
            return "dark";
        case ColorThemeKind.HighContrast:
            return "highContrast";
        case ColorThemeKind.HighContrastLight:
            return "highContrastLight";
        default:
            return "light";
    }
}

function mapKeyBinding(
    keyBindings: WebviewKeyBindings,
    command: string,
    action: WebviewAction,
): [string, FluentResultGridKeyBindingMap[string]] {
    return [command, keyBindings[action]];
}

export function getFluentResultGridKeyBindings(
    keyBindings: WebviewKeyBindings,
): FluentResultGridKeyBindingMap {
    return Object.fromEntries([
        mapKeyBinding(
            keyBindings,
            FluentResultGridCommand.SelectAll,
            WebviewAction.ResultGridSelectAll,
        ),
        mapKeyBinding(
            keyBindings,
            FluentResultGridCommand.CopySelection,
            WebviewAction.ResultGridCopySelection,
        ),
        mapKeyBinding(
            keyBindings,
            FluentResultGridCommand.CopyWithHeaders,
            WebviewAction.ResultGridCopyWithHeaders,
        ),
        mapKeyBinding(
            keyBindings,
            FluentResultGridCommand.CopyHeaders,
            WebviewAction.ResultGridCopyAllHeaders,
        ),
        mapKeyBinding(
            keyBindings,
            FluentResultGridCommand.CopyAsCsv,
            WebviewAction.ResultGridCopyAsCsv,
        ),
        mapKeyBinding(
            keyBindings,
            FluentResultGridCommand.CopyAsJson,
            WebviewAction.ResultGridCopyAsJson,
        ),
        mapKeyBinding(
            keyBindings,
            FluentResultGridCommand.CopyAsInsertInto,
            WebviewAction.ResultGridCopyAsInsert,
        ),
        mapKeyBinding(
            keyBindings,
            FluentResultGridCommand.CopyAsInClause,
            WebviewAction.ResultGridCopyAsInClause,
        ),
        mapKeyBinding(
            keyBindings,
            FluentResultGridCommand.SaveAsJson,
            WebviewAction.QueryResultSaveAsJson,
        ),
        mapKeyBinding(
            keyBindings,
            FluentResultGridCommand.SaveAsCsv,
            WebviewAction.QueryResultSaveAsCsv,
        ),
        mapKeyBinding(
            keyBindings,
            FluentResultGridCommand.SaveAsExcel,
            WebviewAction.QueryResultSaveAsExcel,
        ),
        mapKeyBinding(
            keyBindings,
            FluentResultGridCommand.SaveAsInsert,
            WebviewAction.QueryResultSaveAsInsert,
        ),
        mapKeyBinding(
            keyBindings,
            FluentResultGridCommand.SwitchToGridView,
            WebviewAction.QueryResultSwitchToTextView,
        ),
        mapKeyBinding(
            keyBindings,
            FluentResultGridCommand.SwitchToTextView,
            WebviewAction.QueryResultSwitchToTextView,
        ),
        mapKeyBinding(
            keyBindings,
            FluentResultGridCommand.Maximize,
            WebviewAction.QueryResultMaximizeGrid,
        ),
        mapKeyBinding(
            keyBindings,
            FluentResultGridCommand.Restore,
            WebviewAction.QueryResultMaximizeGrid,
        ),
        mapKeyBinding(
            keyBindings,
            FluentResultGridCommand.ToggleSort,
            WebviewAction.ResultGridToggleSort,
        ),
        mapKeyBinding(
            keyBindings,
            FluentResultGridCommand.OpenFilter,
            WebviewAction.ResultGridOpenFilterMenu,
        ),
        mapKeyBinding(
            keyBindings,
            FluentResultGridCommand.OpenResizeDialog,
            WebviewAction.ResultGridChangeColumnWidth,
        ),
        mapKeyBinding(
            keyBindings,
            FluentResultGridCommand.ExpandSelectionLeft,
            WebviewAction.ResultGridExpandSelectionLeft,
        ),
        mapKeyBinding(
            keyBindings,
            FluentResultGridCommand.ExpandSelectionRight,
            WebviewAction.ResultGridExpandSelectionRight,
        ),
        mapKeyBinding(
            keyBindings,
            FluentResultGridCommand.ExpandSelectionUp,
            WebviewAction.ResultGridExpandSelectionUp,
        ),
        mapKeyBinding(
            keyBindings,
            FluentResultGridCommand.ExpandSelectionDown,
            WebviewAction.ResultGridExpandSelectionDown,
        ),
        mapKeyBinding(
            keyBindings,
            FluentResultGridCommand.OpenColumnMenu,
            WebviewAction.ResultGridOpenColumnMenu,
        ),
        mapKeyBinding(
            keyBindings,
            FluentResultGridCommand.MoveToRowStart,
            WebviewAction.ResultGridMoveToRowStart,
        ),
        mapKeyBinding(
            keyBindings,
            FluentResultGridCommand.MoveToRowEnd,
            WebviewAction.ResultGridMoveToRowEnd,
        ),
        mapKeyBinding(
            keyBindings,
            FluentResultGridCommand.SelectColumn,
            WebviewAction.ResultGridSelectColumn,
        ),
        mapKeyBinding(
            keyBindings,
            FluentResultGridCommand.SelectRow,
            WebviewAction.ResultGridSelectRow,
        ),
    ]) as FluentResultGridKeyBindingMap;
}

export function getQueryResultFluentGridStrings(): FluentResultGridStrings {
    const command = (label: string) => ({ label, tooltip: label, ariaLabel: label });

    return {
        commands: {
            [FluentResultGridCommand.SelectAll]: command(locConstants.queryResult.selectAll),
            [FluentResultGridCommand.CopySelection]: command(locConstants.queryResult.copy),
            [FluentResultGridCommand.CopyWithHeaders]: command(
                locConstants.queryResult.copyWithHeaders,
            ),
            [FluentResultGridCommand.CopyHeaders]: command(locConstants.queryResult.copyHeaders),
            [FluentResultGridCommand.CopyAsCsv]: command(locConstants.queryResult.copyAsCsv),
            [FluentResultGridCommand.CopyAsJson]: command(locConstants.queryResult.copyAsJson),
            [FluentResultGridCommand.CopyAsInClause]: command(
                locConstants.queryResult.copyAsInClause,
            ),
            [FluentResultGridCommand.CopyAsInsertInto]: command(
                locConstants.queryResult.copyAsInsertInto,
            ),
            [FluentResultGridCommand.CopyColumnName]: command(
                locConstants.queryResult.copyColumnName,
            ),
            [FluentResultGridCommand.SaveAsCsv]: command(locConstants.queryResult.saveAsCSV),
            [FluentResultGridCommand.SaveAsJson]: command(locConstants.queryResult.saveAsJSON),
            [FluentResultGridCommand.SaveAsExcel]: command(
                locConstants.queryResult.saveAsExcelLabel,
            ),
            [FluentResultGridCommand.SaveAsInsert]: command(
                locConstants.queryResult.saveAsInsert(""),
            ),
            [FluentResultGridCommand.SwitchToGridView]: command(
                locConstants.queryResult.toggleToGridView(""),
            ),
            [FluentResultGridCommand.SwitchToTextView]: command(
                locConstants.queryResult.toggleToTextView(""),
            ),
            [FluentResultGridCommand.Maximize]: command(locConstants.queryResult.maximize("")),
            [FluentResultGridCommand.Restore]: command(locConstants.queryResult.restore("")),
            [FluentResultGridCommand.ToggleSort]: command(locConstants.queryResult.sort),
            [FluentResultGridCommand.OpenFilter]: command(locConstants.queryResult.filter),
            [FluentResultGridCommand.OpenResizeDialog]: command(locConstants.queryResult.resize),
            [FluentResultGridCommand.FreezeColumn]: command(locConstants.slickGrid.freezeColumns),
            [FluentResultGridCommand.UnfreezeColumn]: command(
                locConstants.slickGrid.unfreezeColumns,
            ),
            [FluentResultGridCommand.ClearAllFilters]: command(
                locConstants.slickGrid.clearAllFilters,
            ),
            [FluentResultGridCommand.ClearSort]: command(locConstants.queryResult.clearSort),
            [FluentResultGridCommand.ShowAllColumns]: command(
                locConstants.slickGrid.showAllColumns,
            ),
        },
        menus: {
            copyAs: locConstants.queryResult.copyAs,
            moreActions: locConstants.queryResult.moreQueryActions,
            filterOptions: locConstants.queryResult.filterOptions,
        },
        filter: {
            nullValue: locConstants.queryResult.null,
            blankValue: locConstants.queryResult.blankString,
            search: locConstants.queryResult.search,
            apply: locConstants.queryResult.apply,
            clear: locConstants.queryResult.clear,
            close: locConstants.queryResult.close,
            noResultsToDisplay: locConstants.queryResult.noResultsToDisplay,
        },
        resizeDialog: {
            title: locConstants.queryResult.resizeColumn,
            widthLabel: locConstants.queryResult.enterDesiredColumnWidth,
            validationError: (minWidth) => locConstants.queryResult.resizeValidationError(minWidth),
            submit: locConstants.queryResult.resize,
            cancel: locConstants.common.cancel,
        },
        accessibility: {
            selectedCount: locConstants.queryResult.selectedCount,
            gridAriaLabel: locConstants.queryResult.resultSet,
            toolbarAriaLabel: locConstants.queryResult.moreQueryActions,
        },
    };
}
