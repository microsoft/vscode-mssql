/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { AnyQuery } from "../catalog";
import { Context, Step, Target } from "../context";
import { ScriptObjectType, ScriptOptions } from "../types";

/** One kind of script. To add one, write it and put it in the list of `operations/index.ts`. */
export interface Operation {
    /** The queries that it needs. Undefined when it is not for this type. */
    readonly reads: (
        type: ScriptObjectType,
        options: ScriptOptions,
    ) => readonly AnyQuery[] | undefined;
    /** Undefined when the server has the object, but gave no rows for it. */
    readonly steps: (ctx: Context, target: Target) => Step[] | undefined;
    /** The script has the definition of the object, so the login must be able to read all of it. */
    readonly hasDefinition?: boolean;
    /** Drops the object and makes it again. */
    readonly replaces?: boolean;
    /** Changes an object that is there, so `ifNotExists` has no meaning. */
    readonly changes?: boolean;
    /** The order of the objects matters. `drop` when it drops them. */
    readonly order?: "create" | "drop";
    /** Also for the objects of SQL Server itself, which nobody can change. */
    readonly isForSystem?: boolean;
    /** One query to run, so it has no `GO` at its end. */
    readonly isQuery?: boolean;
}
