/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { expect } from "chai";
import * as sinon from "sinon";
import type { SlickGrid } from "slickgrid-react";
import {
    fitFluentResultGridMenuIntoViewport,
    getFluentResultGridPopupPosition,
    getFluentResultGridPopupSizeStyle,
} from "../../src/webviews/common/FluentResultGrid/internal/fluentResultGridViewport";
import { returnFocusToFluentResultGrid } from "../../src/webviews/common/FluentResultGrid/internal/fluentResultGridFocus";

const viewport = { top: 100, left: 0, right: 800, bottom: 300 };

/** A menu element SlickGrid has placed with its top at `top` (client and page coordinates match). */
function fakeMenu(top: number, height: number) {
    const style: Record<string, string> = { top: `${top}px`, minHeight: "150px" };
    const menu = {
        style,
        scrollHeight: height,
        getBoundingClientRect: () => {
            const currentTop = Number.parseFloat(style.top);
            return { top: currentTop, bottom: currentTop + height, height };
        },
    };
    return menu as unknown as HTMLElement & { style: Record<string, string> };
}

suite("FluentResultGrid viewport placement", () => {
    suite("fitFluentResultGridMenuIntoViewport", () => {
        test("keeps a menu that fits below its button where SlickGrid put it", () => {
            const menu = fakeMenu(130, 100);
            fitFluentResultGridMenuIntoViewport(menu, viewport, 110);
            expect(menu.style.top).to.equal("130px");
            expect(menu.style.maxHeight).to.equal("162px");
        });

        test("clears SlickGrid's min-height so the max-height can take effect", () => {
            const menu = fakeMenu(130, 100);
            fitFluentResultGridMenuIntoViewport(menu, viewport, 110);
            expect(menu.style.minHeight).to.equal("");
            expect(menu.style.overflowY).to.equal("auto");
        });

        test("flips a menu above its button when it fits only there", () => {
            const menu = fakeMenu(280, 100);
            fitFluentResultGridMenuIntoViewport(menu, viewport, 260);
            // 260 - 4 (gap) - 100 (height)
            expect(menu.style.top).to.equal("156px");
        });

        test("covers the button when the menu fits on neither side", () => {
            const menu = fakeMenu(200, 150);
            fitFluentResultGridMenuIntoViewport(menu, viewport, 180);
            // Bottom-aligned with the viewport: 300 - 8 (margin) - 150.
            expect(menu.style.top).to.equal("142px");
            expect(menu.style.maxHeight).to.equal("150px");
        });

        test("scrolls a menu that is taller than the whole viewport", () => {
            const menu = fakeMenu(200, 400);
            fitFluentResultGridMenuIntoViewport(menu, viewport, 180);
            expect(menu.style.top).to.equal("108px");
            expect(menu.style.maxHeight).to.equal("184px");
        });
    });

    suite("popup placement", () => {
        test("places a popup above the anchor when only that side fits", () => {
            const position = getFluentResultGridPopupPosition({
                anchorRect: { top: 250, bottom: 270, left: 10, right: 110, width: 100, height: 20 },
                popupWidth: 200,
                popupHeight: 120,
                viewport,
            });
            expect(position.top).to.equal(126);
        });

        test("limits the popup height to the viewport", () => {
            expect(getFluentResultGridPopupSizeStyle(viewport)).to.deep.equal({
                maxHeight: 184,
                overflowY: "auto",
                boxSizing: "border-box",
            });
            expect(getFluentResultGridPopupSizeStyle(undefined)).to.deep.equal({});
        });
    });

    suite("returnFocusToFluentResultGrid", () => {
        test("focuses without activating a cell when none is active", () => {
            const focus = sinon.stub();
            const grid = { getActiveCell: () => undefined, focus } as unknown as SlickGrid;
            returnFocusToFluentResultGrid(grid);
            expect(focus.calledOnceWithExactly("internal")).to.equal(true);
        });

        test("focuses the active cell when there is one", () => {
            const focus = sinon.stub();
            const grid = {
                getActiveCell: () => ({ row: 4, cell: 1 }),
                focus,
            } as unknown as SlickGrid;
            returnFocusToFluentResultGrid(grid);
            expect(focus.calledOnceWithExactly("cell")).to.equal(true);
        });
    });
});
