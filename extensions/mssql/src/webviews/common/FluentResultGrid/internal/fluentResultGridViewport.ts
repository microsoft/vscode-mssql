/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import type {
    FluentResultGridAnchorRect,
    FluentResultGridViewportRect,
} from "../types/fluentResultGridPrimitives";

const popupMargin = 8;
const popupGap = 4;

/** The browser viewport, which is where overlays may be placed unless the host says otherwise. */
export function getFluentResultGridWindowViewport(): FluentResultGridViewportRect {
    return {
        top: 0,
        left: 0,
        right: window.innerWidth,
        bottom: window.innerHeight,
    };
}

/**
 * Place a popup next to an anchor so that it stays inside the viewport: below the anchor when it
 * fits, above it when only that fits, and otherwise clamped to the viewport.
 */
export function getFluentResultGridPopupPosition({
    anchorRect,
    popupWidth,
    popupHeight,
    viewport = getFluentResultGridWindowViewport(),
}: {
    anchorRect: FluentResultGridAnchorRect;
    popupWidth: number;
    popupHeight: number;
    viewport?: FluentResultGridViewportRect;
}): { left: number; top: number } {
    const minLeft = viewport.left + popupMargin;
    const maxLeft = viewport.right - popupWidth - popupMargin;
    let left = anchorRect.left;
    if (viewport.right - anchorRect.left < popupWidth + popupMargin) {
        left = anchorRect.right - popupWidth;
    }
    left = Math.max(minLeft, Math.min(left, maxLeft));

    const spaceBelow = viewport.bottom - anchorRect.bottom;
    const spaceAbove = anchorRect.top - viewport.top;
    let top: number;
    if (spaceBelow >= popupHeight + popupGap) {
        top = anchorRect.bottom + popupGap;
    } else if (spaceAbove >= popupHeight + popupGap) {
        top = anchorRect.top - popupHeight - popupGap;
    } else {
        top = Math.min(anchorRect.bottom + popupGap, viewport.bottom - popupHeight - popupMargin);
        top = Math.max(top, viewport.top + popupMargin);
    }

    return { left, top };
}

/**
 * Keep a menu that SlickGrid has already placed below its button inside the viewport. SlickGrid
 * caps the menu height using the window height, which can be far larger than the visible area.
 * Keep the menu below the button when it fits, otherwise above it. When it fits on neither side,
 * let it cover the button so it can use the whole viewport, and scroll only if that is too small.
 */
export function fitFluentResultGridMenuIntoViewport(
    menu: HTMLElement,
    viewport: FluentResultGridViewportRect,
    anchorTop?: number,
): void {
    // SlickGrid also sets a min-height, which would win over a smaller max-height.
    menu.style.maxHeight = "";
    menu.style.minHeight = "";
    menu.style.boxSizing = "border-box";
    menu.style.overflowY = "auto";
    const rect = menu.getBoundingClientRect();
    const naturalHeight = Math.max(rect.height, menu.scrollHeight);
    const minTop = viewport.top + popupMargin;
    const maxBottom = viewport.bottom - popupMargin;
    const flipTop = anchorTop ?? rect.top;

    let top: number;
    if (naturalHeight <= maxBottom - rect.top) {
        top = rect.top;
    } else if (naturalHeight <= flipTop - popupGap - minTop) {
        top = flipTop - popupGap - naturalHeight;
    } else {
        top = Math.max(minTop, maxBottom - naturalHeight);
    }
    // The menu is absolutely positioned in page coordinates, so move it by the client-space delta.
    if (top !== rect.top) {
        const currentTop = Number.parseFloat(menu.style.top) || rect.top;
        menu.style.top = `${currentTop + (top - rect.top)}px`;
    }
    menu.style.maxHeight = `${Math.max(0, maxBottom - top)}px`;
}

/**
 * Size limits for a popup placed inside a host viewport, so a viewport smaller than the popup
 * scrolls its content instead of hiding part of it. None without a host viewport.
 */
export function getFluentResultGridPopupSizeStyle(
    viewport: FluentResultGridViewportRect | undefined,
): { maxHeight?: number; overflowY?: "auto"; boxSizing?: "border-box" } {
    if (!viewport) {
        return {};
    }
    return {
        maxHeight: Math.max(0, viewport.bottom - viewport.top - popupMargin * 2),
        overflowY: "auto",
        // Count the popup's padding and border in the limit.
        boxSizing: "border-box",
    };
}
