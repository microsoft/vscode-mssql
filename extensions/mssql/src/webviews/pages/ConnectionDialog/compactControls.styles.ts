/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { makeStyles } from "@fluentui/react-components";

/** Height of every input, dropdown, and search box in the connection dialog. */
export const CONTROL_HEIGHT = 24;

/**
 * Gives every text input, dropdown, combobox, and search box in the subtree the same small
 * height.
 *
 * The controls already ask for Fluent's small size, but `index.css` adds a border and a minimum
 * height to some of them (a dropdown gets a border on its wrapper and on its inner button), so
 * they render at different heights. These rules undo that inside the dialog only.
 */
export const useCompactControlStyles = makeStyles({
    root: {
        "& .fui-Input, & .fui-Combobox, & .fui-Dropdown, & .fui-SearchBox": {
            height: `${CONTROL_HEIGHT}px`,
            minHeight: `${CONTROL_HEIGHT}px`,
            boxSizing: "border-box",
        },
        "& .fui-Input__input, & .fui-Combobox__input": {
            height: `${CONTROL_HEIGHT - 2}px`,
        },
        // The dropdown's wrapper already has the border; drop the inner button's.
        "& .fui-Dropdown .fui-Dropdown__button": {
            height: `${CONTROL_HEIGHT - 2}px`,
            minHeight: `${CONTROL_HEIGHT - 2}px !important`,
            border: "none !important",
            paddingTop: 0,
            paddingBottom: 0,
        },
        // Searchable dropdowns render a plain button as their trigger.
        "& button[role='combobox']:not(.fui-Dropdown__button), & button[aria-haspopup='listbox']": {
            height: `${CONTROL_HEIGHT}px`,
            minHeight: `${CONTROL_HEIGHT}px !important`,
            paddingTop: 0,
            paddingBottom: 0,
        },
        "& button[aria-haspopup='listbox'] .fui-Button__icon": {
            width: "16px",
            height: "16px",
            fontSize: "16px",
        },
        // A checkbox row is as tall as an input row, and the box lines up with the inputs.
        "& .fui-Checkbox": {
            height: `${CONTROL_HEIGHT}px`,
            alignItems: "center",
        },
        "& .fui-Checkbox__indicator": {
            margin: "0 8px 0 0",
        },
        // Center the label on the checkbox; the label's default top padding suits taller inputs.
        "& .fui-Field:has(.fui-Checkbox)": {
            alignItems: "center",
        },
        "& .fui-Field:has(.fui-Checkbox) > .fui-Field__label": {
            paddingTop: 0,
            paddingBottom: 0,
            alignSelf: "center",
        },
        // Segmented controls: the group draws a 1px border around the buttons.
        "& [role='radiogroup'] > .fui-ToggleButton": {
            height: `${CONTROL_HEIGHT - 2}px`,
            minHeight: `${CONTROL_HEIGHT - 2}px`,
            paddingTop: 0,
            paddingBottom: 0,
        },
        "& .fui-Textarea": {
            minHeight: `${CONTROL_HEIGHT * 3}px`,
        },
    },
});
