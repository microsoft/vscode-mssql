/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import {
    SlickHybridSelectionModel,
    type HybridSelectionModelOption,
    type SlickEventData,
    type SlickGrid,
    type SlickRange,
} from "@slickgrid-universal/common";
import { getFluentResultGridRowNumberClickSelection } from "./fluentResultGridSelection";
import { FLUENT_RESULT_GRID_ROW_NUMBER_COLUMN_ID } from "./fluentResultGridConstants";

/** On the SlickGrid container while a block selection is being dragged. */
const SELECTING_CSS_CLASS = "fluent-result-grid-selecting";

/**
 * Adds row-number gutter selection and focus after a completed range gesture.
 *
 * Everything else this class used to override — Shift-click ranges, Ctrl/Cmd append, keeping the
 * active cell in sync with the selected range, and multi-range drags — is handled by
 * SlickHybridSelectionModel itself as of slickgrid-universal 10.10.0.
 */
export class FluentResultGridSelectionModel extends SlickHybridSelectionModel {
    constructor(options?: Partial<HybridSelectionModelOption>) {
        super(options);
    }

    public override init(grid: SlickGrid): void {
        super.init(grid);

        // The decorator outlines the block, so it is shown exactly while one is being dragged.
        // CSS could look for its element with :has(), but then hovering another row restyles every
        // cell in the grid.
        const decorator = this._selector?.getCellDecorator();
        if (decorator) {
            const container = grid.getContainerNode();
            const show = decorator.show.bind(decorator);
            const hide = decorator.hide.bind(decorator);
            decorator.show = (...args) => {
                container.classList.add(SELECTING_CSS_CLASS);
                return show(...args);
            };
            decorator.hide = () => {
                container.classList.remove(SELECTING_CSS_CLASS);
                hide();
            };
        }
    }

    protected override handleCellRangeSelected(
        eventData: SlickEventData,
        args: {
            range: SlickRange;
            selectionMode: string;
            allowAutoEdit?: boolean;
            addToSelection?: boolean;
            caller: "onCellRangeSelecting" | "onCellRangeSelected";
        },
    ): boolean {
        const handled = super.handleCellRangeSelected(eventData, args);
        if (handled && args.caller === "onCellRangeSelected") {
            // The click following a drag restores the browser's text selection.
            // A stale selection in Monaco's native edit context steals focus back
            // from the grid. Cell ranges supersede that DOM selection; clearing
            // it leaves Monaco's model selection and the grid range intact.
            this._grid.getContainerNode().ownerDocument.getSelection()?.removeAllRanges();
            this._grid.focus();
        }
        return handled;
    }

    protected override handleClick(eventData: SlickEventData): boolean | void {
        if (this._activeSelectionIsRow) {
            return super.handleClick(eventData);
        }

        const cell = this._grid.getCellFromEvent(eventData);
        if (!cell) {
            return super.handleClick(eventData);
        }

        const columns = this._grid.getColumns();

        /**
         * The row-number column is not a data cell, so it never passes canCellBeActive. Resolve it
         * before delegating: a click there selects whole rows, honouring Ctrl/Cmd and Shift.
         *
         * The base model routes this kind of click through `rowSelectColumnIds`, but that option is
         * only consulted when `selectionType` is not "cell" (see `rowSelectionModelIsActive`), and
         * this grid is deliberately cell-selection only.
         */
        const rowNumberSelection = getFluentResultGridRowNumberClickSelection(
            this.getSelectedRanges(),
            cell,
            this._grid.getActiveCell(),
            {
                ctrlKey: eventData.ctrlKey,
                metaKey: eventData.metaKey,
                shiftKey: eventData.shiftKey,
            },
            columns.length,
            columns[0]?.id === FLUENT_RESULT_GRID_ROW_NUMBER_COLUMN_ID,
            columns,
        );
        if (rowNumberSelection) {
            this.setSelectedRanges(rowNumberSelection.ranges, undefined, "");
            this._grid.setActiveCell(
                rowNumberSelection.activeCell.row,
                rowNumberSelection.activeCell.cell,
                false,
                false,
                true,
            );
            eventData.stopImmediatePropagation();
            return true;
        }

        return super.handleClick(eventData);
    }
}
