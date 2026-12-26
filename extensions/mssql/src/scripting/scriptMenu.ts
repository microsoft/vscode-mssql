/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import type { ScriptObjectType } from "sql-core/scripting";
import * as Constants from "../constants/constants";
import { ScriptOperation } from "../models/contracts/scripting/scriptingRequest";
import type { OeV2Node } from "../objectExplorer/v2/tree/oeV2Node";
import type { OeV2ObjectKind, OeV2Path } from "../objectExplorer/v2/tree/oeV2Path";

const { Create, Alter, CreateOrAlter, Delete: Drop, DropAndCreate } = ScriptOperation;
const { Select, Insert, Update, DeleteRows, Merge, Data, CrudProcedures } = ScriptOperation;
const { Execute, Refresh } = ScriptOperation;

const whole = [Create, Drop, DropAndCreate];
const code = [Create, Alter, CreateOrAlter, Drop, DropAndCreate];

/**
 * The things of the server: the type of their nodes in the first Object Explorer, which the metadata of
 * a node does not have, with their type in the engine and their folder in Object Explorer v2.
 */
export const serverTypes: Readonly<
    Record<string, { readonly type: ScriptObjectType; readonly folder: string }>
> = {
    ServerLevelLogin: { type: "login", folder: "security/logins" },
    ServerLevelServerRole: { type: "serverRole", folder: "security/serverRoles" },
    ServerLevelCredential: { type: "credential", folder: "security/credentials" },
    ServerLevelCryptographicProvider: {
        type: "cryptographicProvider",
        folder: "security/cryptographicProviders",
    },
    ServerLevelServerAudit: { type: "serverAudit", folder: "security/serverAudits" },
    ServerLevelServerAuditSpecification: {
        type: "serverAuditSpecification",
        folder: "security/serverAuditSpecifications",
    },
    ServerLevelEndpoint: { type: "endpoint", folder: "serverObjects/endpoints" },
    ServerLevelLinkedServer: { type: "linkedServer", folder: "serverObjects/linkedServers" },
    ServerLevelServerTrigger: { type: "serverTrigger", folder: "serverObjects/serverTriggers" },
    // In the first Object Explorer, these nodes have no name, so only Object Explorer v2 has the menu.
    ServerLevelErrorMessage: { type: "errorMessage", folder: "serverObjects/errorMessages" },
};

/** The scripts of the server are for this database. Azure SQL Database shows its logins only there. */
export const serverDatabase = Constants.defaultDatabase;

/**
 * The scripts of the Generate Script menu, by the type of the node in Object Explorer. Object Explorer
 * v2 uses the same types. The menus in package.json have the same lists, and a test compares them.
 */
export const scriptMenu: Readonly<Record<string, readonly ScriptOperation[]>> = {
    Table: [...whole, Select, Insert, Update, DeleteRows, Merge, Data, CrudProcedures],
    HistoryTable: [Create, Select, Data],
    View: [...code, Select, Insert, Update, DeleteRows, Refresh],
    StoredProcedure: [...code, Execute, Refresh],
    ScalarValuedFunction: [...code, Execute, Refresh],
    TableValuedFunction: [...code, Execute, Refresh],
    Trigger: code,
    DatabaseTrigger: code,
    // SQL Tools Service writes the scripts of aggregates and the ALTER of a partition function.
    AggregateFunction: [Create, Alter, Drop],
    PartitionFunction: [Create, Alter, Drop, DropAndCreate],
    ...Object.fromEntries(Object.keys(serverTypes).map((type) => [type, whole])),
    ServerLevelServerTrigger: code,
    ...Object.fromEntries(
        [
            "Index",
            "Key",
            "Statistic",
            "Schema",
            "User",
            "DatabaseRole",
            "ApplicationRole",
            "Synonym",
            "Sequence",
            "UserDefinedDataType",
            "UserDefinedTableType",
            "XmlSchemaCollection",
            "PartitionScheme",
            "SecurityPolicy",
            "Rule",
            "Default",
            "ColumnMasterKey",
            "ColumnEncryptionKey",
            "ExternalDataSource",
        ].map((type) => [type, whole]),
    ),
};

/** The types that Object Explorer v2 uses for the objects of its tree. */
export const oeV2ScriptTypes: Readonly<Record<OeV2ObjectKind, string>> = {
    table: "Table",
    view: "View",
    procedure: "StoredProcedure",
    scalarFunction: "ScalarValuedFunction",
    tableFunction: "TableValuedFunction",
    synonym: "Synonym",
};

const folderTypes = new Map(
    Object.entries(serverTypes).map(([type, { folder }]) => [folder, type]),
);

/** The name of what a node of Object Explorer v2 has a script for. */
export type OeV2ScriptPath = Extract<OeV2Path, { kind: "object" | "serverObjectItem" }>;
export const hasOeV2Script = (path: OeV2Path): path is OeV2ScriptPath =>
    path.kind === "object" || (path.kind === "serverObjectItem" && folderTypes.has(path.folder));

/** The type of a node of Object Explorer v2, or undefined when it has no script. */
export function oeV2ScriptType({ path, icon }: OeV2Node): string | undefined {
    if (path.kind === "serverObjectItem") {
        return folderTypes.get(path.folder);
    }
    if (path.kind !== "object") {
        return undefined;
    }
    // Its path says that a history table is a table, but the server does not let you change its rows.
    return icon === "HistoryTable" ? icon : oeV2ScriptTypes[path.objectKind];
}

/** The commands that write one script to an editor. Both Object Explorers use them. */
export const scriptCommands: readonly [string, ScriptOperation, { readonly run: boolean }?][] = [
    [Constants.cmdScriptSelect, ScriptOperation.Select, { run: true }],
    [Constants.cmdScriptAsSelect, ScriptOperation.Select, { run: false }],
    [Constants.cmdScriptCreate, ScriptOperation.Create],
    [Constants.cmdScriptDelete, ScriptOperation.Delete],
    [Constants.cmdScriptExecute, ScriptOperation.Execute],
    [Constants.cmdScriptAlter, ScriptOperation.Alter],
    [Constants.cmdScriptInsert, ScriptOperation.Insert],
    [Constants.cmdScriptUpdate, ScriptOperation.Update],
    [Constants.cmdScriptDeleteRows, ScriptOperation.DeleteRows],
    [Constants.cmdScriptDropAndCreate, ScriptOperation.DropAndCreate],
    [Constants.cmdScriptCreateOrAlter, ScriptOperation.CreateOrAlter],
    [Constants.cmdScriptData, ScriptOperation.Data],
    [Constants.cmdScriptMerge, ScriptOperation.Merge],
    [Constants.cmdScriptCrudProcedures, ScriptOperation.CrudProcedures],
    [Constants.cmdScriptRefresh, ScriptOperation.Refresh],
];
