/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import {
    Context,
    ObjectKind,
    Target,
    listObjects,
    objectExists,
    objectIds,
    objectProperties,
    objectSecurable,
} from "../context";
import { literal } from "../format";
import { isTemporal, tableReads, tableSteps, tables } from "../table/table";
import { tableTriggerSteps, triggerReads } from "./triggers";

export const table: ObjectKind = {
    ids: objectIds,
    list: listObjects("U", "ET"),
    key: "object",
    reads: (options) => [
        ...tableReads(options),
        ...(options.parts?.triggers === false ? [] : triggerReads),
    ],
    create: (ctx, { ids, name }) => {
        const steps = tableSteps(ctx, ids.object, name);
        return steps?.length ? [...steps, ...tableTriggerSteps(ctx, ids.object)] : steps;
    },
    drop: {
        reads: [tables],
        sql: (ctx, target) => {
            const { name } = target;
            const row = rowOf(ctx, target);
            const drop = `DROP ${row?.isExternal ? "EXTERNAL " : ""}TABLE ${name}`;
            const test = row?.isExternal
                ? `SELECT * FROM sys.external_tables WHERE object_id = OBJECT_ID(${literal(name)})`
                : `${objectExists(target)} AND type in (N'U')`;
            if (!row || !isTemporal(row)) {
                return [`IF  EXISTS (${test})\n${drop}`];
            }
            // When the DROP fails, the table must not stay without its history.
            const off = `ALTER TABLE ${name} SET ( SYSTEM_VERSIONING = OFF  )`;
            return [
                `IF  EXISTS (${test})\nBEGIN TRY\n\tBEGIN TRANSACTION\n\t${off}\n\t${drop}\n\tCOMMIT TRANSACTION\nEND TRY\n` +
                    "BEGIN CATCH\n\tIF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;\n\tTHROW\nEND CATCH",
            ];
        },
        exists: objectExists,
        hasOwnCheck: true,
    },
    securable: objectSecurable,
    properties: objectProperties,
};

const rowOf = (ctx: Context, { ids }: Target) => ctx.rows.by(tables, "id", ids.object)[0];
