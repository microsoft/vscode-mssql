/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import type { HTMLAttributes, ReactNode } from "react";
import type {
    FluentResultGridCommandConfiguration,
    FluentResultGridKeyBindingMap,
} from "../types/fluentResultGridCommands";
import type { FluentResultGridStrings } from "../types/fluentResultGridStrings";
import type { FluentResultGridTheme } from "../types/fluentResultGridTheme";
import type { FluentResultGridViewportRect } from "../types/fluentResultGridPrimitives";
import type {
    FluentResultGridActiveOverlayState,
    FluentResultGridOverlayState,
} from "./fluentResultGridOverlays";

export interface FluentResultGridCloseOverlayOptions {
    /**
     * Controls whether a dismissible overlay's onDismiss callback runs while closing.
     *
     * Successful submit paths usually close without dismiss notification.
     */
    notifyDismiss?: boolean;
}

export interface FluentResultGridProviderProps {
    children: ReactNode;
    strings: FluentResultGridStrings;
    keyBindings?: FluentResultGridKeyBindingMap;
    theme?: FluentResultGridTheme;
    /**
     * Host-specific attributes applied to provider-owned overlay roots.
     */
    overlayRootProps?: FluentResultGridOverlayRootProps;

    /**
     * Visible part of the document, in client coordinates, that menus and popups must stay
     * inside. Defaults to the browser viewport. Pass it when the document is larger than what is
     * on screen, as in a VS Code notebook output webview, which is as tall as the whole notebook
     * and is clipped by the editor.
     */
    overlayViewport?: FluentResultGridViewportRect;

    /**
     * Defaults inherited by child grids.
     */
    defaultCommands?: FluentResultGridCommandConfiguration;
}

export type FluentResultGridOverlayRootProps = Omit<HTMLAttributes<HTMLDivElement>, "children"> & {
    [dataAttribute: `data-${string}`]: string | number | boolean | undefined;
};

export interface FluentResultGridProviderContextValue {
    strings: FluentResultGridStrings;
    keyBindings: FluentResultGridKeyBindingMap;
    theme?: FluentResultGridTheme;
    defaultCommands?: FluentResultGridCommandConfiguration;
    overlayViewport?: FluentResultGridViewportRect;
    overlay: FluentResultGridOverlayState;
    openOverlay: (overlay: FluentResultGridActiveOverlayState) => void;
    closeOverlay: (options?: FluentResultGridCloseOverlayOptions) => void;
}
