/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { AnyQuery, CatalogRows, Ids } from "./catalog";
import { Dialect } from "./dialect";
import { literal } from "./format";
import { ScriptNote, ScriptNoteCode, ScriptObjectRef, ScriptOptions, ScriptParts } from "./types";

/** A requested object. */
export interface Target {
    readonly ref: ScriptObjectRef;
    /** `[schema].[name]`. */
    readonly name: string;
    /** `[schema].[parent]`, for a thing that belongs to a table or view. */
    readonly parent: string;
    readonly ids: Ids;
    readonly isFound: boolean;
    /** `sys.objects.type`. */
    readonly objectType?: string;
    /** False when the login cannot read the definition. */
    readonly isVisible?: boolean;
    /** False when the login cannot read who has permissions. */
    readonly seesPermissions?: boolean;
}

/**
 * The places in a script of more than one object. All steps of one stage come before the next. Objects
 * are dropped in the opposite order.
 */
export const stages = [
    /** What must go before any DROP: the members of a role, foreign keys between tables that need each other. */
    "unlink",
    "drop",
    "object",
    "index",
    "constraint",
    "trigger",
    "end",
    /** What a user or role may do with the other objects, after these have their owners. */
    "grant",
    "disable",
    /** Nothing can use a table after its clustered index is disabled. */
    "disableTable",
] as const;
export type Stage = (typeof stages)[number];

export interface Session {
    readonly ansiNulls: boolean;
    readonly quotedIdentifier: boolean;
}

/** Statements that belong together. */
export interface Step {
    readonly stage: Stage;
    readonly sql: readonly string[];
    /**
     * A query that finds the thing that this step makes. With `ifNotExists`, the step runs only when it
     * finds nothing. A step without a query of its own then belongs to the first step of the object, so
     * that a script never changes a thing that is already there.
     */
    readonly exists?: string;
    /** Makes one more each time that it runs: a constraint without a name. */
    readonly repeats?: boolean;
    /** The first statement must be alone in its batch, as CREATE VIEW must. */
    readonly alone?: boolean;
    /** The session settings that the object keeps. */
    readonly session?: Session;
}

/** These notes mean that the script does not have everything that the object has. */
const losses = new Set<ScriptNoteCode>([
    "encrypted",
    "noPermission",
    "permissionsHidden",
    "clr",
    "unsupported",
    "queryFailed",
    "readOnlyEndpoint",
    "password",
    "createdByLedger",
    "loginUnknown",
    // The object can have more by now, and a DROP would lose that.
    "savedCopy",
    "openChanges",
]);

export class Context {
    private readonly written: ScriptNote[];

    constructor(
        public readonly rows: CatalogRows,
        public readonly dialect: Dialect,
        public readonly options: ScriptOptions,
        /** Notes about the reading. They are about every object of the script. */
        private readonly reading: readonly ScriptNote[] = [],
        /** The script also drops the object, so it must keep what a new object does not have. */
        public readonly replaces = false,
    ) {
        this.written = [...reading];
    }

    public get notes(): readonly ScriptNote[] {
        return this.written;
    }

    public note(note: ScriptNote): void {
        const same = (other: ScriptNote): boolean =>
            other.code === note.code &&
            other.object === note.object &&
            other.feature === note.feature &&
            other.detail === note.detail;
        if (!this.written.some(same)) {
            this.written.push(note);
        }
    }

    public get isIncomplete(): boolean {
        return this.written.some((note) => losses.has(note.code));
    }

    /** The same rows for one object, with its own notes. */
    public forObject(replaces = false): Context {
        return new Context(this.rows, this.dialect, this.options, this.reading, replaces);
    }

    /** True unless the caller left the part out. */
    public has(part: keyof ScriptParts): boolean {
        return this.options.parts?.[part] !== false;
    }

    /** True when the caller asked for the part. */
    public wants(part: keyof ScriptParts): boolean {
        return this.options.parts?.[part] === true;
    }

    /** With `ifNotExists`, a constraint needs a name that the check can look for. */
    public namesConstraint(isSystemNamed: boolean | undefined): boolean {
        return !isSystemNamed || !!this.options.systemNames || !!this.options.ifNotExists;
    }
}

/** Shows a login everything on the server. */
export const viewDefinition = "VIEW ANY DEFINITION";
/** One of them shows everything about security. SQL Server 2022 has the second one. */
export const readDefinition = [viewDefinition, "VIEW ANY SECURITY DEFINITION"] as const;

/** The SQL expressions of the names of a requested object. */
export interface NameExpressions {
    /** `[schema].[name]`. */
    readonly full: string;
    readonly name: string;
    readonly schema: string;
    /** `[schema].[parent]`. */
    readonly parent: string;
}

/** SQL expressions that find an object. */
export type IdExpressions = Partial<Record<keyof Ids, string>>;

/**
 * Everything that the engine knows of one type of object. To add a type, write its definition and put
 * it in the list of `kinds/index.ts`.
 */
export interface ObjectKind {
    /** How the server finds the object, as SQL expressions that give its IDs. */
    readonly ids: (names: NameExpressions) => IdExpressions;
    /** A query that gives the `schemaName`, `objectName` and `parentName` of every object of this type. */
    readonly list: string;
    /** The ID that is NULL when the object is not there. */
    readonly key: keyof Ids;
    /** The object has a schema. Default: true. */
    readonly inSchema?: boolean;
    /**
     * Only for the things of the server: the permissions that show a login all of the definition. One of
     * them is enough, and a note names the first. Their scripts run in `master`.
     */
    readonly serverPermissions?: readonly [string, ...string[]];
    /** The queries of a CREATE script. */
    readonly reads: (options: ScriptOptions) => readonly AnyQuery[];
    /**
     * The steps that make the object. Empty when a note says why there are none. Undefined when the
     * server has the object, but gave no rows for it.
     */
    readonly create: (ctx: Context, target: Target) => Step[] | undefined;
    readonly drop: DropWriter;
    /** ALTER and CREATE OR ALTER. */
    readonly alter?: {
        readonly reads: (options: ScriptOptions) => readonly AnyQuery[];
        readonly steps: (ctx: Context, target: Target, verb: AlterVerb) => Step[] | undefined;
    };
    /** Has permissions, and can have an owner of its own. */
    readonly securable?: Securable;
    readonly properties?: PropertyPath;
}

export type AlterVerb = "ALTER" | "CREATE OR ALTER";

export interface DropWriter {
    /** For the types that need to know more than the name. */
    readonly reads?: readonly AnyQuery[];
    /** Statements that go before the DROP statements of all objects. */
    readonly before?: (ctx: Context, target: Target) => readonly string[];
    /** `ifExists` is `IF EXISTS ` or nothing. */
    readonly sql: (ctx: Context, target: Target, ifExists: string) => readonly string[];
    /** A query that finds the object by its name. */
    readonly exists: (target: Target) => string;
    /** False for the statements that have no `IF EXISTS`. */
    readonly hasIfExists?: boolean;
    /** `sql` always has a check, as the script of SSMS for a table does. */
    readonly hasOwnCheck?: boolean;
}

/** `DROP VIEW [dbo].[v]`. */
export const dropBy = (
    keyword: string,
    exists: (target: Target) => string,
    hasIfExists = true,
): DropWriter => ({
    sql: (_, { name }, ifExists) => [`DROP ${keyword} ${ifExists}${name}`],
    exists,
    hasIfExists,
});

export interface Securable {
    /** `sys.database_permissions.class`. */
    readonly class: number;
    /** `TYPE::`. Objects have no prefix in a GRANT. */
    readonly prefix: string;
    readonly id: keyof Ids;
    /** The class for HAS_PERMS_BY_NAME. */
    readonly permissionClass: string;
}

export interface PropertyPath {
    /** `sys.extended_properties.class`. */
    readonly class: number;
    readonly id: keyof Ids;
    readonly levels: (target: Target) => readonly (readonly [string, string])[];
}

/** For the kinds that are in `sys.objects`. */
export const objectIds = (names: NameExpressions): IdExpressions => ({
    object: `OBJECT_ID(${names.full})`,
});
/** `types` of `sys.objects`. */
export const listObjects = (...types: readonly string[]): string =>
    "SELECT s.name AS schemaName, o.name AS objectName, NULL AS parentName FROM sys.objects AS o " +
    "JOIN sys.schemas AS s ON s.schema_id = o.schema_id " +
    `WHERE o.is_ms_shipped = 0 AND o.type IN (${types.map(literal).join(", ")})`;
/** The things of tables and views that are in this view, by the column with the ID of their table. */
export const listParts = (view: string, owner: string, filter = "1 = 1"): string =>
    "SELECT s.name AS schemaName, f.name AS objectName, o.name AS parentName " +
    `FROM sys.${view} AS f JOIN sys.objects AS o ON o.object_id = f.${owner} ` +
    "JOIN sys.schemas AS s ON s.schema_id = o.schema_id " +
    `WHERE o.is_ms_shipped = 0 AND o.type IN ('U', 'V') AND f.name IS NOT NULL AND ${filter}`;
/** The things that have no schema. */
export const listNames = (view: string, filter = "1 = 1"): string =>
    `SELECT NULL AS schemaName, f.name AS objectName, NULL AS parentName FROM sys.${view} AS f WHERE ${filter}`;
/** The things that have a schema, but are not in `sys.objects`. */
export const listInSchema = (view: string, filter = "1 = 1"): string =>
    "SELECT s.name AS schemaName, f.name AS objectName, NULL AS parentName " +
    `FROM sys.${view} AS f JOIN sys.schemas AS s ON s.schema_id = f.schema_id WHERE ${filter}`;
export const objectExists = ({ name }: Target): string =>
    `SELECT * FROM sys.objects WHERE object_id = OBJECT_ID(${literal(name)})`;
export const objectSecurable: Securable = {
    class: 1,
    prefix: "",
    id: "object",
    permissionClass: "OBJECT",
};
/** The rows have the names of an object, its columns and its constraints. */
export const objectProperties: PropertyPath = { class: 1, id: "object", levels: () => [] };
