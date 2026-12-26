/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { AnyQuery } from "./catalog";
import { dataReads } from "./data";
import { isOnServer } from "./kinds";
import { operations } from "./operations";
import { orderReads } from "./order";
import { ScriptObjectType, scriptObjectTypes } from "./types";

/** The parts that a script needs to replace an object without a loss. */
export const replaceParts = { permissions: true, owners: true, statistics: true };

const queriesOf = (types: readonly ScriptObjectType[]): AnyQuery[] =>
    types.flatMap((type) =>
        Object.values(operations).flatMap((operation) => [
            ...(operation.reads(type, { parts: replaceParts }) ?? []),
        ]),
    );

export const databaseTypes = scriptObjectTypes.filter((type) => !isOnServer(type));
/** Every query about a database that a script can need: a new type or operation is in it by itself. */
export const databaseQueries: readonly AnyQuery[] = [
    ...new Set([...queriesOf(databaseTypes), ...orderReads, ...dataReads]),
];
export const allQueries: readonly AnyQuery[] = [
    ...databaseQueries,
    ...new Set(queriesOf(scriptObjectTypes.filter(isOnServer))),
];
