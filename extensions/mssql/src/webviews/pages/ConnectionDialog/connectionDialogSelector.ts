/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { useContext } from "react";
import {
    ConnectionDialogContext,
    ConnectionDialogContextValue,
    ConnectionDialogViewState,
} from "./connectionDialogStateProvider";
import { BrowseViewState } from "./browseState";
import { useStoreSelector } from "./store";

function useDialogContext(): ConnectionDialogContextValue {
    const context = useContext(ConnectionDialogContext);
    if (!context) {
        throw new Error(
            "Connection dialog hooks must be used within ConnectionDialogStateProvider",
        );
    }
    return context;
}

/** Reads a slice of the dialog's local state. Renders again only when the slice changes. */
export function useConnectionDialogSelector<T>(
    selector: (state: ConnectionDialogViewState) => T,
    equals?: (a: T, b: T) => boolean,
): T {
    return useStoreSelector(useDialogContext().store, selector, equals);
}

/** Reads a slice of the Azure and Fabric browse state. */
export function useBrowseSelector<T>(
    selector: (state: BrowseViewState) => T,
    equals?: (a: T, b: T) => boolean,
): T {
    return useStoreSelector(useDialogContext().browseStore, selector, equals);
}
