/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** Same row height as the query results grid at the default 12px font and no row padding. */
export const NOTEBOOK_GRID_ROW_HEIGHT = 24;
const HEADER_HEIGHT = 24;
const HORIZONTAL_SCROLLBAR_HEIGHT = 16;
const MAX_GRID_HEIGHT = 500;

/**
 * Smallest grid height. VS Code draws outputs behind the notebook cells, so popups can't extend
 * past the output. Even a one-row result needs room for the tallest popup, the column filter
 * (234px), below the header: header 24 + gap 4 + popup 234 + margin 8.
 */
export const NOTEBOOK_GRID_MIN_HEIGHT = 270;

/**
 * Grid height for a result: every row, but no less than NOTEBOOK_GRID_MIN_HEIGHT and no more than
 * MAX_GRID_HEIGHT, after which the grid scrolls.
 */
export function getNotebookGridHeight(rowCount: number): number {
    const contentHeight =
        Math.max(rowCount, 1) * NOTEBOOK_GRID_ROW_HEIGHT +
        HEADER_HEIGHT +
        HORIZONTAL_SCROLLBAR_HEIGHT;
    return Math.min(Math.max(contentHeight, NOTEBOOK_GRID_MIN_HEIGHT), MAX_GRID_HEIGHT);
}
