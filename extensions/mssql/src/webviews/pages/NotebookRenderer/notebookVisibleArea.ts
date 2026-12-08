/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { useEffect, useMemo, useState, useSyncExternalStore, type RefObject } from "react";
import type { FluentResultGridViewportRect } from "../../common/FluentResultGrid";

/*
 * Where a notebook output's menus and popups can be seen.
 *
 * VS Code renders all notebook outputs in one webview that is as tall as the whole notebook plus
 * 5000px above and below it (NOTEBOOK_WEBVIEW_BOUNDARY), and moves that webview as the notebook
 * scrolls. Inside it, window.innerHeight and document.body describe that huge surface, not what is
 * on screen, so menus placed against them can open below the bottom of the editor.
 *
 * An IntersectionObserver with no root reports how much of an element is visible in the top-level
 * window, clipped by every ancestor frame and scroll container. Observing an element that covers
 * the whole webview gives the visible part of the webview in its own client coordinates. Its
 * callback is asynchronous, so the area is refreshed on every pointer and key press: those always
 * come before a menu opens.
 *
 * The webview is also drawn behind the notebook's cells: a code cell's editor covers whatever the
 * webview shows at that position. Only the cell's own output area shows through, so a popup must
 * stay inside that area as well.
 */

type Listener = () => void;

const listeners = new Set<Listener>();
let visibleArea: FluentResultGridViewportRect | undefined;
let sentinel: HTMLDivElement | undefined;
let observer: IntersectionObserver | undefined;

const refreshEvents = ["pointerdown", "keydown", "contextmenu"] as const;

function isSameArea(
    left: FluentResultGridViewportRect | undefined,
    right: FluentResultGridViewportRect | undefined,
): boolean {
    return (
        left === right ||
        (!!left &&
            !!right &&
            left.top === right.top &&
            left.left === right.left &&
            left.right === right.right &&
            left.bottom === right.bottom)
    );
}

function setVisibleArea(next: FluentResultGridViewportRect | undefined): void {
    if (isSameArea(next, visibleArea)) {
        return;
    }
    visibleArea = next;
    for (const listener of listeners) {
        listener();
    }
}

function handleIntersection(entries: IntersectionObserverEntry[]): void {
    const entry = entries[entries.length - 1];
    if (!entry) {
        return;
    }
    const rect = entry.intersectionRect;
    // An empty intersection means the webview is not on screen; fall back to the window.
    setVisibleArea(
        entry.isIntersecting && rect.width > 0 && rect.height > 0
            ? { top: rect.top, left: rect.left, right: rect.right, bottom: rect.bottom }
            : undefined,
    );
}

/** Ask the observer for a fresh measurement. The result arrives asynchronously. */
function refreshNotebookVisibleArea(): void {
    if (!observer || !sentinel) {
        return;
    }
    // Observing again always produces a new entry, even when visibility thresholds are unchanged.
    observer.unobserve(sentinel);
    observer.observe(sentinel);
}

function start(): void {
    if (typeof IntersectionObserver === "undefined" || observer) {
        return;
    }
    sentinel = document.createElement("div");
    sentinel.setAttribute("aria-hidden", "true");
    sentinel.className = "notebook-visible-area-sentinel";
    Object.assign(sentinel.style, {
        position: "fixed",
        inset: "0",
        visibility: "hidden",
        pointerEvents: "none",
    });
    document.body.appendChild(sentinel);
    observer = new IntersectionObserver(handleIntersection);
    for (const eventName of refreshEvents) {
        document.addEventListener(eventName, refreshNotebookVisibleArea, true);
    }
    refreshNotebookVisibleArea();
}

function stop(): void {
    for (const eventName of refreshEvents) {
        document.removeEventListener(eventName, refreshNotebookVisibleArea, true);
    }
    observer?.disconnect();
    observer = undefined;
    sentinel?.remove();
    sentinel = undefined;
    visibleArea = undefined;
}

function subscribe(listener: Listener): () => void {
    listeners.add(listener);
    start();
    return () => {
        listeners.delete(listener);
        if (listeners.size === 0) {
            stop();
        }
    };
}

function getSnapshot(): FluentResultGridViewportRect | undefined {
    return visibleArea;
}

/**
 * The part of the notebook output webview that is visible in the editor, in client coordinates,
 * or undefined until it has been measured.
 */
function useNotebookVisibleArea(): FluentResultGridViewportRect | undefined {
    return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

function intersect(
    left: FluentResultGridViewportRect,
    right: FluentResultGridViewportRect,
): FluentResultGridViewportRect {
    const top = Math.max(left.top, right.top);
    const leftEdge = Math.max(left.left, right.left);
    return {
        top,
        left: leftEdge,
        right: Math.max(leftEdge, Math.min(left.right, right.right)),
        bottom: Math.max(top, Math.min(left.bottom, right.bottom)),
    };
}

/**
 * The area VS Code gives this cell's outputs: the union of the output containers in the element's
 * cell. Outside VS Code's output structure, the element's own box.
 */
function getNotebookOutputArea(element: HTMLElement): FluentResultGridViewportRect {
    const cell = element.closest(".cell_container");
    const containers = cell
        ? Array.from(cell.querySelectorAll<HTMLElement>(":scope > .output_container"))
        : [];
    const boxes = (containers.length > 0 ? containers : [element])
        .map((container) => container.getBoundingClientRect())
        .filter((box) => box.height > 0 && box.width > 0);
    if (boxes.length === 0) {
        const box = element.getBoundingClientRect();
        return { top: box.top, left: box.left, right: box.right, bottom: box.bottom };
    }
    return {
        top: Math.min(...boxes.map((box) => box.top)),
        left: Math.min(...boxes.map((box) => box.left)),
        right: Math.max(...boxes.map((box) => box.right)),
        bottom: Math.max(...boxes.map((box) => box.bottom)),
    };
}

/**
 * The area where the menus and popups of the output that contains `hostRef` can be seen: the
 * cell's output area, clipped to the part of the webview that is on screen.
 */
export function useNotebookOverlayViewport(
    hostRef: RefObject<HTMLElement | null>,
): FluentResultGridViewportRect | undefined {
    const visibleArea = useNotebookVisibleArea();
    const [outputArea, setOutputArea] = useState<FluentResultGridViewportRect>();

    useEffect(() => {
        // Outputs move when cells above them change size, so measure again before each menu.
        const update = () => {
            if (hostRef.current) {
                const next = getNotebookOutputArea(hostRef.current);
                setOutputArea((current) => (isSameArea(current, next) ? current : next));
            }
        };
        update();
        for (const eventName of refreshEvents) {
            document.addEventListener(eventName, update, true);
        }
        return () => {
            for (const eventName of refreshEvents) {
                document.removeEventListener(eventName, update, true);
            }
        };
    }, [hostRef]);

    return useMemo(() => {
        if (!outputArea) {
            return visibleArea;
        }
        const screen = visibleArea ?? {
            top: 0,
            left: 0,
            right: window.innerWidth,
            bottom: window.innerHeight,
        };
        return intersect(outputArea, screen);
    }, [outputArea, visibleArea]);
}
