/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { PlatformInfo } from "../common/platform";
import { SqlReadOptions, SqlReader } from "../common/sqlReader";
import { AnyQuery, CatalogRows, CatalogShape, Row } from "./catalog";
import { Target } from "./context";
import { Dialect } from "./dialect";
import { kinds } from "./kinds";
import { displayName, found, hasType, nameOf } from "./resolve";
import { ScriptNote, ScriptObjectRef } from "./types";

export interface CatalogRequest {
    readonly objects: readonly ScriptObjectRef[];
    readonly queries: readonly AnyQuery[];
}

export interface CatalogAnswer {
    readonly dialect: Dialect;
    /** The requested objects, without those of a type that the server does not have. */
    readonly targets: readonly Target[];
    /** Can have the rows of other objects too. */
    readonly rows: CatalogRows;
    /** What could not be read, and what the script must say about its source. */
    readonly notes: readonly ScriptNote[];
}

/**
 * Where the engine gets its facts. The engine does not know if the answer comes from a server or from
 * a saved copy of a database.
 */
export interface ScriptCatalog {
    platform(options?: SqlReadOptions): Promise<PlatformInfo>;
    read(request: CatalogRequest, options?: SqlReadOptions): Promise<CatalogAnswer>;
    /** Reads the rows of tables. Undefined without a connection. */
    readonly reader?: SqlReader;
}

/** Leaves out the objects of a type that the server does not have, with a note. */
export function knownObjects(
    objects: readonly ScriptObjectRef[],
    shape: CatalogShape,
    notes: ScriptNote[],
): ScriptObjectRef[] {
    return objects.filter((ref) => {
        const isKnown = hasType(shape, ref.type);
        if (!isKnown) {
            const object = displayName(nameOf(ref));
            notes.push({ code: "unsupported", object, feature: "operation" });
        }
        return isKnown;
    });
}

/** `row`: what the server found for the object. */
export function targetOf(ref: ScriptObjectRef, row: Row<typeof found> = {}): Target {
    return { ...row, ...nameOf(ref), ids: row, isFound: row[kinds[ref.type].key] !== undefined };
}
