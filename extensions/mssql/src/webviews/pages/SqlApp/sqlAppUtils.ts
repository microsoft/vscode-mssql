/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { useEffect, useState } from "react";
import core, {
    Catalog,
    FollowUpPrompt,
    Template,
    TemplateOptions,
} from "../../../sharedInterfaces/sqlApp/sqlAppCore";

/**
 * The prompt a person copies from the gallery or a detail page. It is meant for another agent,
 * so it is the web form that points at the brief on the Developer Hub. Build with Copilot uses
 * the VS Code form instead, which points at BRIEF.md in the new project.
 */
export function copyablePrompt(
    catalog: Catalog,
    item: Template,
    options?: Partial<TemplateOptions> | null,
): string {
    return core.renderAppPrompt(catalog, item, options ?? {}, { form: "short", host: "web" }).text;
}

/** The full prompt (options and the whole brief) for another agent, or undefined offline. */
export async function copyableFullPrompt(
    catalog: Catalog,
    item: Template,
    getBrief: (path: string) => Promise<string | undefined>,
    options?: Partial<TemplateOptions> | null,
): Promise<string | undefined> {
    const briefText = await getBrief(core.briefPath(catalog, item));
    if (!briefText) {
        return undefined;
    }
    return core.renderAppPrompt(catalog, item, options ?? {}, {
        form: "full",
        host: "web",
        briefText,
    }).text;
}

/** "04:12" for elapsed time, "1:02:03" past an hour. */
export function formatDuration(ms: number): string {
    const total = Math.max(0, Math.floor(ms / 1000));
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const seconds = total % 60;
    const pad = (n: number) => String(n).padStart(2, "0");
    return hours > 0
        ? `${hours}:${pad(minutes)}:${pad(seconds)}`
        : `${pad(minutes)}:${pad(seconds)}`;
}

/** The current time, ticking once a second while `active`. */
export function useNow(active: boolean): number {
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        if (!active) {
            return;
        }
        setNow(Date.now());
        const timer = window.setInterval(() => setNow(Date.now()), 1000);
        return () => window.clearInterval(timer);
    }, [active]);
    return now;
}

/** Rounds a word count for "About 3,000 words". */
export function roundedWords(text: string): string {
    const words = text.split(/\s+/).filter(Boolean).length;
    const step = words >= 1000 ? 500 : 100;
    const rounded = Math.max(step, Math.round(words / step) * step);
    return rounded.toLocaleString();
}

/** A prompt's inputs prefilled with nothing, so the preview shows the bracketed labels. */
export function emptyValues(prompt: FollowUpPrompt): Record<string, string> {
    const values: Record<string, string> = {};
    for (const input of prompt.inputs) {
        values[input.id] = "";
    }
    return values;
}

/** Moves focus between the items of a group with the arrow keys (roving tab index). */
export function handleArrowKeys(
    event: React.KeyboardEvent<HTMLElement>,
    selector: string,
    orientation: "horizontal" | "vertical" | "both" = "horizontal",
): void {
    const keys =
        orientation === "horizontal"
            ? ["ArrowLeft", "ArrowRight"]
            : orientation === "vertical"
              ? ["ArrowUp", "ArrowDown"]
              : ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"];
    if (![...keys, "Home", "End"].includes(event.key)) {
        return;
    }
    const items = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(selector)).filter(
        (el) => !el.hasAttribute("disabled") && el.getAttribute("aria-disabled") !== "true",
    );
    const index = items.indexOf(document.activeElement as HTMLElement);
    if (items.length === 0) {
        return;
    }
    let next = index;
    if (event.key === "Home") {
        next = 0;
    } else if (event.key === "End") {
        next = items.length - 1;
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
        next = index <= 0 ? items.length - 1 : index - 1;
    } else {
        next = index >= items.length - 1 ? 0 : index + 1;
    }
    event.preventDefault();
    items[next].focus();
}
