/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { Context, Step } from "../context";
import { ModuleVerb, rewriteModule } from "../moduleText";

/** What the catalog has of a view, procedure, function, trigger, default or rule. */
export interface ModuleRow {
    readonly type?: string;
    readonly definition?: string;
    readonly ansiNulls?: boolean;
    readonly quotedIdentifier?: boolean;
    readonly isEncrypted?: boolean;
}

const clrTypes = new Set(["PC", "FS", "FT", "AF", "TA"]);
export const isClr = (type: string | undefined): boolean => clrTypes.has(type ?? "");

/** The statement that makes or changes a module. Without its text, gives a note and no step. */
export function moduleStep(
    ctx: Context,
    row: ModuleRow,
    name: string,
    verb: ModuleVerb,
    parent?: string,
): Step | undefined {
    const { definition, type } = row;
    if (definition === undefined) {
        const code = isClr(type) ? "clr" : row.isEncrypted ? "encrypted" : "noPermission";
        ctx.note({ code, object: name });
        return undefined;
    }
    const written = rewriteModule(definition, verb, name, parent);
    if (written === undefined && verb !== "CREATE") {
        ctx.note({ code: "unsupported", object: name, feature: "moduleText" });
        return undefined;
    }
    // Old-style defaults and rules do not keep the session settings.
    const isBound = type === "D" || type === "R";
    return {
        stage: "object",
        alone: true,
        session: isBound
            ? undefined
            : {
                  ansiNulls: row.ansiNulls !== false,
                  quotedIdentifier: row.quotedIdentifier !== false,
              },
        sql: [written ?? definition],
    };
}
