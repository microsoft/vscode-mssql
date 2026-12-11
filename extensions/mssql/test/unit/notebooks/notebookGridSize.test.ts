/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { expect } from "chai";
import {
    getNotebookGridHeight,
    NOTEBOOK_GRID_MIN_HEIGHT,
} from "../../../src/webviews/pages/NotebookRenderer/notebookGridSize";

suite("Notebook grid size", () => {
    test("keeps room for the filter popup when there are few rows", () => {
        expect(getNotebookGridHeight(0)).to.equal(NOTEBOOK_GRID_MIN_HEIGHT);
        expect(getNotebookGridHeight(1)).to.equal(NOTEBOOK_GRID_MIN_HEIGHT);
        expect(getNotebookGridHeight(9)).to.equal(NOTEBOOK_GRID_MIN_HEIGHT);
    });

    test("grows with the rows above the minimum", () => {
        // 12 rows * 24 + header 24 + scrollbar 16
        expect(getNotebookGridHeight(12)).to.equal(328);
    });

    test("caps the height so long results scroll", () => {
        expect(getNotebookGridHeight(1000)).to.equal(500);
    });
});
