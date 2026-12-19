/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { IConnectionDialogProfile } from "../../../sharedInterfaces/connectionDialog";

/** Elements the dialog moves focus to, marked with `data-focus-id`. */
export const FocusTargets = {
    browseSearch: "browse-search",
    formMessage: "form-message",
} as const;

export const ConnectButtonId = "connectButton";

const focusableSelector =
    "input:not([disabled]), textarea:not([disabled]), button:not([disabled]), [tabindex]:not([tabindex='-1'])";

/** Selects a form field's wrapper by property name (set by FormField). */
export function fieldSelector(field: keyof IConnectionDialogProfile): string {
    return `[data-form-field="${String(field)}"]`;
}

export function focusIdSelector(id: string): string {
    return `[data-focus-id="${id}"]`;
}

/** The control of a form field: the element its label points to, not the label's info button. */
function fieldControl(element: HTMLElement): HTMLElement | null {
    const label = element.querySelector<HTMLLabelElement>("label[for]");
    const control = label?.htmlFor ? document.getElementById(label.htmlFor) : null;
    return control && element.contains(control) ? control : null;
}

function focusTarget(element: HTMLElement): boolean {
    const target =
        // The attribute, not the property: tabIndex is -1 on any element that is not focusable.
        element.matches(focusableSelector) || element.getAttribute("tabindex") === "-1"
            ? element
            : (fieldControl(element) ?? element.querySelector<HTMLElement>(focusableSelector));
    if (!target) {
        return false;
    }
    target.focus();
    return document.activeElement === target;
}

/**
 * Focuses the first element matching `selector` once it renders, which can be a few frames or,
 * for content that loads, a few seconds later. Gives up if the user moves focus first, so the
 * dialog never takes focus away from something the user chose.
 */
export function focusWhenReady(selector: string, timeoutMs = 2000): void {
    const focusedAtRequest = document.activeElement;
    const start = performance.now();

    const tick = () => {
        // Focus falls back to the body when the focused element re-renders away; that is not a
        // choice the user made.
        const active = document.activeElement;
        if (active !== focusedAtRequest && active !== document.body) {
            return;
        }
        const element = document.querySelector<HTMLElement>(selector);
        if (element && focusTarget(element)) {
            return;
        }
        if (performance.now() - start < timeoutMs) {
            requestAnimationFrame(tick);
        }
    };

    requestAnimationFrame(tick);
}
