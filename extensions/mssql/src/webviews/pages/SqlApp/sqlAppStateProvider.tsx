/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { makeStyles } from "@fluentui/react-components";
import React, {
    createContext,
    ReactNode,
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useRef,
    useState,
} from "react";
import {
    SqlAppCopyRequest,
    SqlAppGetBriefRequest,
    SqlAppOpenExternalRequest,
    SqlAppReducers,
    SqlAppRunToolRequest,
    SqlAppSendToCopilotRequest,
    SqlAppToolId,
    SqlAppWebviewState,
} from "../../../sharedInterfaces/sqlApp/sqlApp";
import { WebviewRpc } from "../../common/rpc";
import { locConstants } from "../../common/locConstants";
import { useVscodeWebview } from "../../common/vscodeWebviewProvider";

/** Editor widths from the spec: Wide 1100, Standard 760, Narrow 480. */
export type SqlAppLayout = "wide" | "standard" | "narrow";

/** The `kind` of a copy request, for telemetry. */
export type CopyKind = "short" | "full" | "prompt" | "block" | "idea" | "command" | "url";

export interface SqlAppContextValue {
    extensionRpc: WebviewRpc<SqlAppReducers>;
    action<K extends keyof SqlAppReducers>(method: K, payload: SqlAppReducers[K]): void;
    /** Copies text through the host and announces the result. */
    copy(text: string, kind: CopyKind, id?: string, confirmation?: string): Promise<boolean>;
    sendToCopilot(text: string, kind: "build" | "idea" | "prompt"): Promise<boolean>;
    runTool(tool: SqlAppToolId, arg?: string): void;
    openExternal(url: string): void;
    /** The Markdown of a brief, cached per path. */
    getBrief(path: string): Promise<string | undefined>;
    /** Polite live region for copy confirmations, counts, progress and check results. */
    announce(message: string): void;
    layout: SqlAppLayout;
    /** Remembers the control that opened a panel, so focus can return to it on close. */
    rememberOpener(): void;
    restoreOpener(): void;
}

const SqlAppContext = createContext<SqlAppContextValue | undefined>(undefined);

const useStyles = makeStyles({
    liveRegion: {
        position: "absolute",
        width: "1px",
        height: "1px",
        margin: "-1px",
        padding: 0,
        overflow: "hidden",
        clip: "rect(0 0 0 0)",
        whiteSpace: "nowrap",
        border: 0,
    },
});

function layoutFor(width: number): SqlAppLayout {
    if (width >= 940) {
        return "wide";
    }
    if (width >= 620) {
        return "standard";
    }
    return "narrow";
}

export const SqlAppStateProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
    const classes = useStyles();
    const { extensionRpc } = useVscodeWebview<SqlAppWebviewState, SqlAppReducers>();
    const [message, setMessage] = useState("");
    const [layout, setLayout] = useState<SqlAppLayout>(() => layoutFor(window.innerWidth));
    const briefCache = useRef(new Map<string, Promise<string | undefined>>());
    const opener = useRef<HTMLElement | undefined>(undefined);

    useEffect(() => {
        const onResize = () => setLayout(layoutFor(window.innerWidth));
        window.addEventListener("resize", onResize);
        return () => window.removeEventListener("resize", onResize);
    }, []);

    const announce = useCallback((text: string) => {
        // Clear first so the same message is announced again.
        setMessage("");
        requestAnimationFrame(() => setMessage(text));
    }, []);

    const value = useMemo<SqlAppContextValue>(
        () => ({
            extensionRpc,
            action: (method, payload) => extensionRpc.action(method, payload),
            copy: async (text, kind, id, confirmation) => {
                let ok = false;
                try {
                    ok = await extensionRpc.sendRequest(SqlAppCopyRequest.type, {
                        text,
                        kind,
                        id,
                    });
                } catch {
                    ok = false;
                }
                const loc = locConstants.sqlApp;
                announce(ok ? (confirmation ?? loc.promptCopied) : loc.copyFailed);
                return ok;
            },
            sendToCopilot: async (text, kind) => {
                try {
                    return await extensionRpc.sendRequest(SqlAppSendToCopilotRequest.type, {
                        text,
                        kind,
                    });
                } catch {
                    return false;
                }
            },
            runTool: (tool, arg) => {
                void extensionRpc.sendRequest(SqlAppRunToolRequest.type, { tool, arg });
            },
            openExternal: (url) => {
                void extensionRpc.sendRequest(SqlAppOpenExternalRequest.type, { url });
            },
            getBrief: (path) => {
                let pending = briefCache.current.get(path);
                if (!pending) {
                    pending = extensionRpc
                        .sendRequest(SqlAppGetBriefRequest.type, { path })
                        .catch(() => undefined);
                    briefCache.current.set(path, pending);
                    // A failed read is tried again next time.
                    void pending.then((text) => {
                        if (text === undefined) {
                            briefCache.current.delete(path);
                        }
                    });
                }
                return pending;
            },
            announce,
            layout,
            rememberOpener: () => {
                const active = document.activeElement;
                opener.current =
                    active instanceof HTMLElement && active !== document.body ? active : undefined;
            },
            restoreOpener: () => {
                const target = opener.current;
                opener.current = undefined;
                if (target && target.isConnected) {
                    requestAnimationFrame(() => target.focus());
                }
            },
        }),
        [extensionRpc, announce, layout],
    );

    return (
        <SqlAppContext.Provider value={value}>
            {children}
            <div className={classes.liveRegion} role="status" aria-live="polite">
                {message}
            </div>
        </SqlAppContext.Provider>
    );
};

export function useSqlApp(): SqlAppContextValue {
    const context = useContext(SqlAppContext);
    if (!context) {
        throw new Error("useSqlApp must be used within a SqlAppStateProvider");
    }
    return context;
}
