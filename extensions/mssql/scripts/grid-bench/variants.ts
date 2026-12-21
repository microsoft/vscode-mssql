/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// Ideas the grid does not use, applied as patches from the benchmark page only, so their gain can be
// measured on top of the current code. For example: --variants base,base+noClip

import { SlickGrid } from "@slickgrid-universal/common";

/* eslint-disable @typescript-eslint/no-explicit-any */
const proto = SlickGrid.prototype as any;

function addCss(text: string): void {
    const style = document.createElement("style");
    style.textContent = text;
    document.head.appendChild(style);
}

/** Run after the grid's options are set but before it renders. */
function onInit(callback: (grid: any) => void): void {
    const init = proto.init;
    proto.init = function (...args: unknown[]) {
        callback(this);
        return init.apply(this, args);
    };
}

const variants: Record<string, () => void> = {
    /** Upper bound for not clipping cells whose text fits: clip none of them. */
    noClip() {
        addCss(
            ".fluent-result-grid .slick-cell.fluent-result-grid-text-cell{overflow:visible;text-overflow:clip}",
        );
    },
    /** No frozen column, so each row is one element instead of two. */
    noFrozen() {
        const setOptions = proto.setOptions;
        proto.setOptions = function (options: any, ...rest: unknown[]) {
            const next =
                options && "frozenColumn" in options ? { ...options, frozenColumn: -1 } : options;
            return setOptions.call(this, next, ...rest);
        };
        onInit((grid) => {
            grid._options.frozenColumn = -1;
        });
    },
    /** Position rows with transform instead of top. */
    transformRows() {
        onInit((grid) => (grid._options.rowTopOffsetRenderType = "transform"));
    },
    /** Isolate each row and cell so a change cannot invalidate the rest of the grid. */
    contain() {
        addCss(
            `.fluent-result-grid .slick-row{contain:layout style}
             .fluent-result-grid .slick-cell{contain:layout style paint}
             .fluent-result-grid .slick-viewport{contain:strict}`,
        );
    },
};

let applied = false;

export function applyVariants(names: string[]): void {
    if (applied) {
        return;
    }
    applied = true;
    for (const name of names) {
        const apply = variants[name];
        if (!apply) {
            throw new Error(`Unknown variant ${name}`);
        }
        apply();
    }
}
