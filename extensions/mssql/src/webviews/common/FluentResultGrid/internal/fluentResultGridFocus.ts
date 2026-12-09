/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import type { SlickGrid } from "slickgrid-react";

/**
 * Give keyboard focus back to the grid after a popup closes, without moving it. With no active
 * cell, SlickGrid's default focus makes the first cell active and scrolls to it, which jumped the
 * grid to the top (and selected that cell) every time a filter or resize popup closed.
 */
export function returnFocusToFluentResultGrid(grid: SlickGrid): void {
    grid.focus(grid.getActiveCell() ? "cell" : "internal");
}
