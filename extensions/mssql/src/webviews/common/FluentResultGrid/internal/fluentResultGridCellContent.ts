/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

export const FLUENT_RESULT_GRID_NULL_CELL_CSS_CLASS = "cell-null";

/** What a cell shows, independent of how it is drawn. */
export interface FluentResultGridCellContent {
    text: string;
    isNull: boolean;
    /** The cell needs an element of its own inside it, such as a link. */
    needsElement: boolean;
}

export type FluentResultGridCellContentResolver = (
    row: number | undefined,
    value: unknown,
) => FluentResultGridCellContent;

// Keyed by formatter because SlickGrid and this grid both clone column objects, but keep the
// formatter's identity.
const cellContentResolvers = new WeakMap<object, FluentResultGridCellContentResolver>();

export function registerFluentResultGridCellContentResolver(
    formatter: object,
    resolver: FluentResultGridCellContentResolver,
): void {
    cellContentResolvers.set(formatter, resolver);
}

export function getFluentResultGridCellContentResolver(
    formatter: unknown,
): FluentResultGridCellContentResolver | undefined {
    return typeof formatter === "function" ? cellContentResolvers.get(formatter) : undefined;
}
