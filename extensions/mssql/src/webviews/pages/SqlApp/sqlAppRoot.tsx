/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { FluentProvider, makeStyles, PartialTheme, shorthands } from "@fluentui/react-components";
import React, {
    createContext,
    ReactNode,
    useCallback,
    useContext,
    useEffect,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
} from "react";
import { SqlAppWebviewState } from "../../../sharedInterfaces/sqlApp/sqlApp";
import core, { FilterState } from "../../../sharedInterfaces/sqlApp/sqlAppCore";
import { BuildPanel } from "./buildPanel";
import { DetailPage } from "./detailPage";
import { GalleryPage } from "./galleryPage";
import { ProjectPage } from "./projectPage";
import { TileSkeleton } from "./sqlAppParts";
import { useSqlAppSelector } from "./sqlAppSelector";
import { useSqlApp } from "./sqlAppStateProvider";
import { ColorThemeKind } from "../../../sharedInterfaces/webview";
import { useVscodeWebview } from "../../common/vscodeWebviewProvider";

const useStyles = makeStyles({
    root: {
        height: "100%",
        position: "relative",
        backgroundColor: "var(--vscode-editor-background)",
        color: "var(--vscode-foreground)",
        fontSize: "13px",
        lineHeight: "18px",
    },
    scroller: {
        height: "100%",
        overflowY: "auto",
        overflowX: "hidden",
    },
    highContrast: {
        height: "100%",
        backgroundColor: "transparent",
        "& .fui-Button:not(:disabled), & .fui-ToggleButton:not(:disabled)": {
            ...shorthands.borderColor("var(--vscode-contrastBorder)"),
        },
    },
    loading: {
        display: "grid",
        gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))",
        gap: "16px",
        padding: "24px",
    },
});

// ---------------------------------------------------------------------------------------------
// Gallery state lives above the router, so Back returns to the same filters and idea text.

interface GalleryStateValue {
    filters: FilterState;
    setFilters: (update: (prev: FilterState) => FilterState) => void;
    idea: string;
    setIdea: (idea: string) => void;
}

const GalleryStateContext = createContext<GalleryStateValue | undefined>(undefined);

export function useGalleryState(): GalleryStateValue {
    const value = useContext(GalleryStateContext);
    if (!value) {
        throw new Error("useGalleryState must be used within the gallery panel");
    }
    return value;
}

// ---------------------------------------------------------------------------------------------
// Router for the gallery panel: gallery and detail. The Build panel follows `state.build`.

export type GalleryRoute =
    | { page: "gallery" }
    | { page: "detail"; templateId: string; anchor?: "prompt" };

interface RouterValue {
    route: GalleryRoute;
    navigate: (route: GalleryRoute) => void;
}

const RouterContext = createContext<RouterValue | undefined>(undefined);

export function useRouter(): RouterValue {
    const value = useContext(RouterContext);
    if (!value) {
        throw new Error("useRouter must be used within the gallery panel");
    }
    return value;
}

const GalleryPanel: React.FC = () => {
    const classes = useStyles();
    const { layout, restoreOpener } = useSqlApp();
    const initialRoute = useSqlAppSelector((s) => s.initialRoute);
    const routeNonce = useSqlAppSelector((s) => s.routeNonce);
    const deepLink = useSqlAppSelector((s) => s.deepLink);
    const hasBuild = useSqlAppSelector((s) => !!s.build);
    const buildTarget = useSqlAppSelector((s) => s.build?.target);

    const [filters, setFiltersState] = useState<FilterState>(() => core.emptyFilterState());
    const [idea, setIdea] = useState("");
    const [route, setRoute] = useState<GalleryRoute>(() => routeFrom(initialRoute, deepLink));
    // eslint-disable-next-line no-restricted-syntax -- React refs start as null
    const scroller = useRef<HTMLDivElement>(null);
    const galleryScroll = useRef(0);

    const returnTo = useRef<string | undefined>(undefined);
    const navigate = useCallback((next: GalleryRoute) => {
        setRoute((prev) => {
            if (prev.page === "gallery" && scroller.current) {
                galleryScroll.current = scroller.current.scrollTop;
            }
            returnTo.current = prev.page === "detail" ? prev.templateId : undefined;
            return next;
        });
    }, []);

    // The host asks to navigate (command, side bar, deep link): apply each request once.
    const appliedNonce = useRef(routeNonce);
    useEffect(() => {
        if (appliedNonce.current === routeNonce) {
            return;
        }
        appliedNonce.current = routeNonce;
        navigate(routeFrom(initialRoute, deepLink));
    }, [routeNonce]);

    // Restore the gallery's scroll position on Back; start other pages at the top.
    useLayoutEffect(() => {
        if (!scroller.current) {
            return;
        }
        scroller.current.scrollTop = route.page === "gallery" ? galleryScroll.current : 0;
        // Back to the gallery: focus returns to the tile that was opened.
        if (route.page === "gallery" && returnTo.current) {
            scroller.current
                .querySelector<HTMLElement>(`[data-tile="${CSS.escape(returnTo.current)}"]`)
                ?.focus({ preventScroll: true });
        }
    }, [route]);

    // Focus returns to the control that opened the Build panel when it closes.
    const hadBuild = useRef(hasBuild);
    useEffect(() => {
        if (hadBuild.current && !hasBuild) {
            restoreOpener();
        }
        hadBuild.current = hasBuild;
    }, [hasBuild]);

    // Opening a template build from the gallery keeps the gallery behind the panel; opening it
    // from a route request shows the detail behind it.
    useEffect(() => {
        if (initialRoute?.page === "build" && buildTarget?.kind === "template") {
            setRoute((prev) =>
                prev.page === "detail" && prev.templateId === buildTarget.templateId
                    ? prev
                    : { page: "detail", templateId: buildTarget.templateId },
            );
        }
    }, [initialRoute, buildTarget]);

    const galleryValue = useMemo<GalleryStateValue>(
        () => ({
            filters,
            setFilters: (update) => setFiltersState((prev) => update(prev)),
            idea,
            setIdea,
        }),
        [filters, idea],
    );
    const routerValue = useMemo(() => ({ route, navigate }), [route, navigate]);

    const fullPageBuild = hasBuild && layout !== "wide";
    return (
        <GalleryStateContext.Provider value={galleryValue}>
            <RouterContext.Provider value={routerValue}>
                <div className={classes.root}>
                    <div
                        className={classes.scroller}
                        ref={scroller}
                        style={{ display: fullPageBuild ? "none" : undefined }}
                        aria-hidden={hasBuild && !fullPageBuild ? true : undefined}
                        inert={hasBuild}>
                        {route.page === "detail" ? (
                            <DetailPage templateId={route.templateId} anchor={route.anchor} />
                        ) : (
                            <GalleryPage />
                        )}
                    </div>
                    {hasBuild && <BuildPanel variant={fullPageBuild ? "page" : "side"} />}
                </div>
            </RouterContext.Provider>
        </GalleryStateContext.Provider>
    );
};

function routeFrom(
    initial: SqlAppWebviewState["initialRoute"],
    deepLink: SqlAppWebviewState["deepLink"],
): GalleryRoute {
    if (initial?.page === "detail") {
        return { page: "detail", templateId: initial.templateId };
    }
    if (initial?.page === "build" && initial.target.kind === "template") {
        return { page: "detail", templateId: initial.target.templateId };
    }
    if (!initial && deepLink?.kind === "template") {
        return { page: "detail", templateId: deepLink.templateId };
    }
    return { page: "gallery" };
}

const LoadingPage: React.FC = () => {
    const classes = useStyles();
    return (
        <div className={classes.root}>
            <div className={classes.loading}>
                {[0, 1, 2, 3, 4, 5].map((n) => (
                    <TileSkeleton key={n} />
                ))}
            </div>
        </div>
    );
};

/** High contrast: controls with a transparent border (primary and subtle buttons) get the contrast border. */
const highContrastTheme: PartialTheme = {
    colorTransparentStroke: "var(--vscode-contrastBorder)",
    colorTransparentStrokeInteractive: "var(--vscode-contrastActiveBorder)",
};

export const SqlAppRoot: React.FC<{ children?: ReactNode }> = () => {
    const mode = useSqlAppSelector((s) => s.mode);
    const hasCatalog = useSqlAppSelector((s) => !!s.catalog?.items);
    const classes = useStyles();
    const { themeKind } = useVscodeWebview<SqlAppWebviewState, unknown>();
    const highContrast =
        themeKind === ColorThemeKind.HighContrast || themeKind === ColorThemeKind.HighContrastLight;
    const page = !hasCatalog ? (
        <LoadingPage />
    ) : mode === "project" ? (
        <ProjectPage />
    ) : (
        <GalleryPanel />
    );
    return highContrast ? (
        <FluentProvider theme={highContrastTheme} className={classes.highContrast}>
            {page}
        </FluentProvider>
    ) : (
        page
    );
};
