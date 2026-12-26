/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { ScriptOperation } from "../types";
import { alter, create, createOrAlter, drop, dropAndCreate } from "./ddl";
import { execute, refresh } from "./execute";
import { Operation } from "./operation";
import { crudProcedures, deleteRows, insert, merge, select, update } from "./templates";

export const operations: Readonly<Record<ScriptOperation, Operation>> = {
    create,
    drop,
    dropAndCreate,
    alter,
    createOrAlter,
    select,
    insert,
    update,
    delete: deleteRows,
    merge,
    crudProcedures,
    execute,
    refresh,
};
