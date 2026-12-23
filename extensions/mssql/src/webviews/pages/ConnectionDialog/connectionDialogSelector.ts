/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { useContext, useEffect, useRef } from "react";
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

/**
 * Reads the message to screen readers once it stops changing, for example a list's count after
 * it loads or after the user stops typing a search. Does not repeat a message.
 */
export function useAnnouncement(message: string | undefined, delayMs = 600): void {
    const { announce } = useDialogContext();
    const lastAnnounced = useRef<string | undefined>(undefined);

    useEffect(() => {
        if (!message || message === lastAnnounced.current) {
            return;
        }
        const timer = setTimeout(() => {
            lastAnnounced.current = message;
            announce(message);
        }, delayMs);
        return () => clearTimeout(timer);
    }, [message, announce, delayMs]);
}
