/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { useRef } from "react";
import {
    TableDesignerReducers,
    TableDesignerWebviewState,
} from "../../../sharedInterfaces/tableDesigner";
import { useVscodeSelector } from "../../common/useVscodeSelector";
import { replaceEqualDeep } from "./designerUtils";

export function useTableDesignerSelector<T>(
    selector: (state: TableDesignerWebviewState) => T,
    equals?: (a: T, b: T) => boolean,
) {
    return useVscodeSelector<TableDesignerWebviewState, TableDesignerReducers, T>(selector, equals);
}

/**
 * Selects part of the state and keeps object identity for everything in it that did not
 * change. The component renders again only when the selected part changes, and child
 * components that receive unchanged objects can skip rendering.
 */
export function useTableDesignerSlice<T>(selector: (state: TableDesignerWebviewState) => T): T {
    const previous = useRef<T | undefined>(undefined);
    return useTableDesignerSelector((state) => {
        const next = replaceEqualDeep(previous.current, selector(state));
        previous.current = next;
        return next;
    });
}
