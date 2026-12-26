/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** The kinds of objects that the engine scripts. Each one has its definition in `kinds`. */
export const scriptObjectTypes = [
    "table",
    "view",
    "procedure",
    "function",
    "trigger",
    "databaseTrigger",
    "index",
    "key",
    "foreignKey",
    "check",
    "default",
    "statistic",
    "schema",
    "user",
    "role",
    "applicationRole",
    "synonym",
    "sequence",
    "dataType",
    "tableType",
    "xmlSchemaCollection",
    "partitionFunction",
    "partitionScheme",
    "securityPolicy",
    "boundDefault",
    "boundRule",
    "columnMasterKey",
    "columnEncryptionKey",
    "externalDataSource",
    "externalFileFormat",
    // These are on the server, not in the database.
    "cryptographicProvider",
    "credential",
    "login",
    "serverRole",
    "linkedServer",
    "endpoint",
    "errorMessage",
    "serverAudit",
    "serverAuditSpecification",
    "serverTrigger",
] as const;
export type ScriptObjectType = (typeof scriptObjectTypes)[number];

export type ScriptOperation =
    | "create"
    | "drop"
    /** Has no DROP when the script cannot make the whole object again. */
    | "dropAndCreate"
    | "alter"
    | "createOrAlter"
    | "select"
    | "insert"
    | "update"
    | "delete"
    | "merge"
    | "execute"
    /** Stored procedures that read, add, change and delete one row of a table. */
    | "crudProcedures"
    /** `sp_refreshview` or `sp_refreshsqlmodule`. */
    | "refresh";

export interface ScriptObjectRef {
    readonly type: ScriptObjectType;
    /** For an index, key, constraint, statistic or trigger: the schema of its table or view. */
    readonly schema?: string;
    readonly name: string;
    /** The table or view that has the index, key, constraint, statistic or trigger. */
    readonly parent?: string;
}

/** The parts of a script that can be left out. */
export interface ScriptParts {
    readonly indexes?: boolean;
    /** A key that the table cannot be made without stays in the script. */
    readonly primaryKeys?: boolean;
    readonly foreignKeys?: boolean;
    readonly checks?: boolean;
    readonly defaults?: boolean;
    readonly triggers?: boolean;
    readonly fullText?: boolean;
    readonly extendedProperties?: boolean;
    readonly classifications?: boolean;
    readonly changeTracking?: boolean;
    readonly collation?: boolean;
    readonly compression?: boolean;
    /** User-created statistics. Default: only for `dropAndCreate`. */
    readonly statistics?: boolean;
    /** GRANT and DENY statements, and the members of a role. Default: only for `dropAndCreate`. */
    readonly permissions?: boolean;
    /** The owner, when it is not the owner of the schema. Default: only for `dropAndCreate`. */
    readonly owners?: boolean;
}

export interface ScriptOptions {
    /** Every part is on, except the ones that say otherwise. */
    readonly parts?: ScriptParts;
    /** Make each thing only if it is not there, and never change a thing that is there. */
    readonly ifNotExists?: boolean;
    /** Write the names that the server made up for unnamed constraints. */
    readonly systemNames?: boolean;
    /** Write the base type in place of an alias type. */
    readonly baseTypes?: boolean;
    /** Start with `USE [database]`. */
    readonly useDatabase?: boolean;
    /** The rows of a SELECT script. Default: 1000. */
    readonly selectRows?: number;
    /** Text for a note, shown as a comment in the script. The host gives localized text. */
    readonly describeNote?: (note: ScriptNote) => string;
}

export interface ScriptDataOptions {
    readonly statement?: "insert" | "merge";
    /** Default: 10000. */
    readonly maxRows?: number;
    /** Put SET IDENTITY_INSERT around the rows. Default: true. */
    readonly keepIdentity?: boolean;
    readonly describeNote?: (note: ScriptNote) => string;
}

export type ScriptNoteCode =
    /** The module was created WITH ENCRYPTION, so the server does not give its text. */
    | "encrypted"
    /** The server hides a definition. `detail` has the permission, when it is not VIEW DEFINITION. */
    | "noPermission"
    /** The login cannot see who owns the object and who has permissions on it. `detail`: as above. */
    | "permissionsHidden"
    /** A CLR module or type. */
    | "clr"
    /** The object is not there, or the login cannot see it. */
    | "notFound"
    /** The engine does not script this. `feature` says what it is. */
    | "unsupported"
    /** The server refused one catalog query. `object` is its view, `detail` the server's message. */
    | "queryFailed"
    /** The database gives metadata only through a read-only endpoint, so the script cannot run there. */
    | "readOnlyEndpoint"
    /** The password is not in the catalog. */
    | "password"
    /** The database creates this object itself, with the ledger table. */
    | "createdByLedger"
    /** The server does not tell the login of a user. The script uses the name of the user. */
    | "loginUnknown"
    /** ALTER VIEW drops the indexes of the view, so the script makes them again. */
    | "viewIndexes"
    /** The DROP of this index also drops other ones, so the script makes them again. */
    | "otherIndexes"
    /** Another session has changes that are not committed. The script can have one of them. */
    | "openChanges"
    /** Drop and Create has no DROP, because the script cannot make the whole object again. */
    | "dropLeftOut"
    /** The login sees masked values, so there is no data in the script. */
    | "maskedData"
    /** The server writes the numbers of a vector with 8 digits, and some need 9. */
    | "roundedData"
    /** The facts are from a saved copy of the database. `object` is its name, `detail` the time. */
    | "savedCopy"
    /** The rows of a table and the things of the server are not in a saved copy. */
    | "needsConnection"
    /** The table is empty. */
    | "noRows"
    /** The table has more rows than the script. `detail` has the number of rows in the script. */
    | "rowLimit";

/** What a note of the kind `unsupported` is about. */
export type ScriptFeature =
    /** This operation, for this type of object. */
    | "operation"
    | "fileTable"
    /** `detail` has the type of the index. */
    | "indexType"
    /** An index on internal columns of a graph table that has no T-SQL form. */
    | "graphIndex"
    /** A disabled clustered index, in a script that makes only what is not there. */
    | "disabledIndex"
    /** Columns with and without ANSI_PADDING in one table. */
    | "ansiPadding"
    | "changeDataCapture"
    /** The table deletes its old rows by itself. */
    | "dataRetention"
    /** The login cannot see if the table has sensitivity classifications. */
    | "classification"
    /** A signature of a module. A change of the module removes it. */
    | "signature"
    /** A definition that does not start as T-SQL modules do. */
    | "moduleText"
    /** The statistic of an index, which has no statement of its own. */
    | "indexStatistic"
    /** A sequence that has given its last number. A new one would start again. */
    | "usedSequence"
    /** A user, role or schema that every database has. */
    | "systemPrincipal"
    /** A user for a certificate or an asymmetric key. */
    | "certificateUser"
    /** A login for a certificate or an asymmetric key. */
    | "certificateLogin"
    /** A login or role that every server has. */
    | "serverPrincipal"
    /** A part of SQL Server. Its definition is only to read. */
    | "systemObject"
    /** An audit has something that the engine does not know. */
    | "auditOption"
    /** The audit of a specification is not there. */
    | "missingAudit"
    /** A permission on something that the engine cannot name. */
    | "permission"
    /** The rows of a table with encrypted columns. */
    | "encryptedData"
    /** The rows of a graph edge table: the IDs of the nodes are different in every database. */
    | "edgeData"
    /** MERGE and the four procedures need a key that finds one row. */
    | "noKey";

export interface ScriptNote {
    readonly code: ScriptNoteCode;
    readonly object: string;
    readonly feature?: ScriptFeature;
    readonly detail?: string;
}

export interface ScriptResult {
    readonly text: string;
    readonly notes: readonly ScriptNote[];
    /** False when none of the objects was found. */
    readonly found: boolean;
}
