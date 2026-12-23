/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import {
    ConnectionGroupOption,
    CREATE_NEW_GROUP_ID,
} from "../../../sharedInterfaces/connectionGroup";

export interface ConnectionGroupRow {
    id: string;
    name: string;
    /** The names of the parents, for example "Production > ". Empty for a top-level group. */
    path: string;
    /** 0 for a top-level group. */
    depth: number;
    color?: string;
}

/** The groups in tree order: each group is followed by its children, sorted by name. */
export function buildConnectionGroupRows(options: ConnectionGroupOption[]): ConnectionGroupRow[] {
    const groups = options.filter((o) => o.value !== CREATE_NEW_GROUP_ID);
    const ids = new Set(groups.map((g) => g.value));
    const childrenByParent = new Map<string | undefined, ConnectionGroupOption[]>();
    for (const group of groups) {
        // A group whose parent is gone is shown at the top level.
        const parent = group.parentId && ids.has(group.parentId) ? group.parentId : undefined;
        childrenByParent.set(parent, [...(childrenByParent.get(parent) ?? []), group]);
    }

    const rows: ConnectionGroupRow[] = [];
    const added = new Set<string>();
    const add = (group: ConnectionGroupOption, path: string, depth: number) => {
        if (added.has(group.value)) {
            return;
        }
        added.add(group.value);
        const name = group.name ?? group.displayName;
        rows.push({ id: group.value, name, path, depth, color: group.color });
        addAll(childrenByParent.get(group.value), `${path}${name} > `, depth + 1);
    };
    const addAll = (siblings: ConnectionGroupOption[] = [], path: string, depth: number) =>
        [...siblings]
            // The default entry has no name of its own and stays first.
            .sort(
                (a, b) =>
                    Number(!!a.name) - Number(!!b.name) ||
                    (a.name ?? "").localeCompare(b.name ?? ""),
            )
            .forEach((group) => add(group, path, depth));

    addAll(childrenByParent.get(undefined), "", 0);
    // Groups that are each other's parent are not below any top-level group.
    groups.forEach((group) => add(group, "", 0));
    return rows;
}

/** The first row after `active` whose name starts with `letter`, going around at the end. */
export function findRowByLetter(
    rows: ConnectionGroupRow[],
    active: number,
    letter: string,
): number | undefined {
    for (let step = 1; step <= rows.length; step++) {
        const index = (Math.max(active, -1) + step) % rows.length;
        if (rows[index].name.toLowerCase().startsWith(letter.toLowerCase())) {
            return index;
        }
    }
    return undefined;
}
