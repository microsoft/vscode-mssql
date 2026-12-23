/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { FormItemOptions } from "../../../sharedInterfaces/form";

export type DatabasePickerRow =
    | { kind: "header"; label: string }
    /** `optionIndex` counts only the rows that the user can pick. */
    | { kind: "option"; database: string; optionIndex: number }
    /** Offers the typed text when no database matches it. */
    | { kind: "typed"; database: string; optionIndex: number };

/** The rows of the database picker: the databases that contain `query`, under group headers. */
export function buildDatabaseRows(
    databases: FormItemOptions[],
    query: string,
): { rows: DatabasePickerRow[]; options: string[]; matchCount: number } {
    const text = query.trim();
    const matches = databases.filter((d) =>
        d.displayName.toLowerCase().includes(text.toLowerCase()),
    );
    if (matches.length === 0) {
        return text
            ? {
                  rows: [{ kind: "typed", database: text, optionIndex: 0 }],
                  options: [text],
                  matchCount: 0,
              }
            : { rows: [], options: [], matchCount: 0 };
    }

    const rows: DatabasePickerRow[] = [];
    let group: string | undefined;
    matches.forEach((match, optionIndex) => {
        if (match.groupName && match.groupName !== group) {
            group = match.groupName;
            rows.push({ kind: "header", label: group });
        }
        rows.push({ kind: "option", database: match.value, optionIndex });
    });
    return { rows, options: matches.map((m) => m.value), matchCount: matches.length };
}

/**
 * The option that an arrow key moves to. -1 means that no option is active. Returns undefined when
 * the move leaves the list.
 */
export function moveActiveOption(
    active: number,
    direction: 1 | -1,
    optionCount: number,
): number | undefined {
    const next = active + direction;
    return next >= 0 && next < optionCount ? next : undefined;
}
