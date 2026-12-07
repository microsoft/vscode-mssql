/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { FluentProvider } from "@fluentui/react-components";
import { useMemo, useRef, useSyncExternalStore, type ReactNode } from "react";
import {
    FluentResultGridProvider,
    type FluentResultGridTheme,
} from "../../common/FluentResultGrid";
import "../../common/FluentResultGrid/FluentResultGrid.vscode.css";
import { parseWebviewKeyboardShortcutConfig } from "../../common/keyboardUtils";
import { webviewTheme } from "../../common/theme";
import { ColorThemeKind } from "../../../sharedInterfaces/webview";
import {
    getFluentResultGridKeyBindings,
    getQueryResultFluentGridStrings,
    toFluentThemeKind,
} from "../QueryResult/queryResultFluentGridConfig";
import { getNotebookGridCommandConfiguration } from "./notebookResultGrid";
import { useNotebookOverlayViewport } from "./notebookVisibleArea";

const overlayRootProps = {
    "data-vscode-context": JSON.stringify({ preventDefaultContextMenuItems: true }),
};

/** VS Code marks the webview body with the current theme's kind. */
function readThemeKind(): ColorThemeKind {
    const classes = document.body.classList;
    if (classes.contains("vscode-high-contrast-light")) {
        return ColorThemeKind.HighContrastLight;
    }
    if (classes.contains("vscode-high-contrast")) {
        return ColorThemeKind.HighContrast;
    }
    if (classes.contains("vscode-light")) {
        return ColorThemeKind.Light;
    }
    return ColorThemeKind.Dark;
}

function subscribeToThemeKind(listener: () => void): () => void {
    const observer = new MutationObserver(listener);
    observer.observe(document.body, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
}

function useNotebookThemeKind(): ColorThemeKind {
    return useSyncExternalStore(subscribeToThemeKind, readThemeKind, readThemeKind);
}

/**
 * Fluent theme and result grid configuration for one notebook output. The notebook output webview
 * has no VS Code webview bootstrap, so the theme comes from the body classes and the shortcuts
 * are the defaults (Ctrl/Cmd+C to copy, Ctrl/Cmd+A to select all).
 */
export function NotebookGridHost({ children }: { children: ReactNode }) {
    const themeKind = useNotebookThemeKind();
    const hostRef = useRef<HTMLDivElement>(null);
    const overlayViewport = useNotebookOverlayViewport(hostRef);
    const fluentTheme = useMemo(() => webviewTheme(themeKind), [themeKind]);
    const gridTheme = useMemo<FluentResultGridTheme>(
        () => ({ kind: toFluentThemeKind(themeKind) }),
        [themeKind],
    );
    const strings = useMemo(() => getQueryResultFluentGridStrings(), []);
    const keyBindings = useMemo(
        () => getFluentResultGridKeyBindings(parseWebviewKeyboardShortcutConfig()),
        [],
    );
    const defaultCommands = useMemo(() => getNotebookGridCommandConfiguration(), []);

    return (
        <FluentProvider
            ref={hostRef}
            theme={fluentTheme}
            style={{ backgroundColor: "transparent" }}>
            <FluentResultGridProvider
                strings={strings}
                keyBindings={keyBindings}
                theme={gridTheme}
                overlayRootProps={overlayRootProps}
                overlayViewport={overlayViewport}
                defaultCommands={defaultCommands}>
                {children}
            </FluentResultGridProvider>
        </FluentProvider>
    );
}
