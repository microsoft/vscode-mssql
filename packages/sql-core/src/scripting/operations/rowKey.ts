/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { AnyQuery } from "../catalog";
import { Context } from "../context";
import { columns } from "../table/columns";
import { columnsOf, indexColumns, indexes, keysOf } from "../table/indexes";

export const keyReads: readonly AnyQuery[] = [columns, indexes, indexColumns];

/**
 * The columns that find one row: the primary key, or a unique index without a filter and without
 * nullable columns. A disabled index does not check its rows, and neither does a key that is NOT
 * ENFORCED. `enforced: false` also takes a primary key that the server does not check.
 */
export function rowKey(ctx: Context, id: number | undefined, { enforced = true } = {}): string[] {
    const usable = ctx.rows.by(indexes, "objectId", id).flatMap((index) => {
        const keys = keysOf(columnsOf(ctx, index));
        const isChecked = !ctx.dialect.keysNotEnforced && index.isEnforced !== false;
        const isKey =
            !!index.isUnique &&
            !index.isDisabled &&
            !index.hasFilter &&
            keys.length > 0 &&
            keys.every((c) => !c.isNullable && !c.graphType) &&
            (isChecked || (!enforced && !!index.isPrimaryKey));
        return isKey ? [{ index, names: keys.map((c) => c.name ?? "") }] : [];
    });
    const key = usable.find(({ index }) => index.isPrimaryKey) ?? usable[0];
    if (key) {
        return key.names;
    }
    // `$node_id` or `$edge_id`, by its name in this database.
    return ctx.rows
        .by(columns, "objectId", id)
        .flatMap((column) => (column.graphType === 2 ? [column.name ?? ""] : []));
}
