/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { PlatformInfo } from "../common/platform";
import { SqlReadOptions } from "../common/sqlReader";
import { AnyQuery, CatalogRows } from "./catalog";
import { Context, Step, Target, viewDefinition } from "./context";
import { dataReads, dataScript } from "./data";
import { dataverseScript } from "./dataverse";
import { dialectOf } from "./dialect";
import { quote } from "./format";
import { isOnServer, kinds } from "./kinds";
import { isClr } from "./kinds/moduleStep";
import { operations } from "./operations";
import { dropInTransaction, stopWhenDropFails } from "./operations/ddl";
import { Operation } from "./operations/operation";
import { orderNotes, orderReads, sortTargets } from "./order";
import { replaceParts } from "./queries";
import { batches, notesText, renderSteps } from "./render";
import { displayName, nameOf } from "./resolve";
import { ScriptCatalog } from "./source";
import { database } from "./table/columns";
import {
    ScriptDataOptions,
    ScriptObjectRef,
    ScriptOperation,
    ScriptOptions,
    ScriptResult,
    ScriptObjectType,
} from "./types";

/** `dataverse` takes plain SELECT statements only. */
export type ScriptEndpoint = "sql" | "dataverse";

export interface ScripterOptions {
    /** The host knows the server by its name. Default: `sql`. */
    readonly endpoint?: ScriptEndpoint;
}

/** Whether there is a script of this kind for this type of object. Needs no connection. */
export const canScript = (type: ScriptObjectType, operation: ScriptOperation): boolean =>
    operations[operation].reads(type, {}) !== undefined;

/** The objects of SQL Server itself, which nobody can change. */
const isSystemObject = ({ ids, ref }: Target): boolean =>
    (ids.object ?? 0) < 0 ||
    ["sys", "information_schema"].includes(ref.schema?.toLowerCase() ?? "");

const emptyContext = (options: ScriptOptions): Context =>
    new Context(new CatalogRows(), dialectOf({ platform: "unknown", engineEdition: 0 }), options);

/** Writes T-SQL scripts of the objects of one database. The facts come from the catalog. */
export class Scripter {
    constructor(
        private readonly catalog: ScriptCatalog,
        private readonly options: ScripterOptions = {},
    ) {}

    public async platform(options?: SqlReadOptions): Promise<PlatformInfo> {
        return this.options.endpoint === "dataverse"
            ? { platform: "unknown", engineEdition: 0 }
            : this.catalog.platform(options);
    }

    /** The script of one or more objects. Things of the server and of a database need two scripts. */
    public async script(
        objects: readonly ScriptObjectRef[],
        name: ScriptOperation,
        scriptOptions: ScriptOptions = {},
        readOptions?: SqlReadOptions,
    ): Promise<ScriptResult> {
        const operation = operations[name];
        const inMaster = objects.some(({ type }) => isOnServer(type));
        if (inMaster && !objects.every(({ type }) => isOnServer(type))) {
            throw new RangeError("Things of the server and of a database need two scripts.");
        }
        if (this.options.endpoint === "dataverse") {
            return this.scriptDataverse(objects, name, scriptOptions, readOptions);
        }
        const options: ScriptOptions = {
            ...scriptOptions,
            ...(operation.replaces ? { parts: { ...replaceParts, ...scriptOptions.parts } } : {}),
            ...(operation.changes ? { ifNotExists: false } : {}),
        };
        const queries = new Set<AnyQuery>(options.useDatabase ? [database] : []);
        for (const { type } of objects) {
            operation.reads(type, options)?.forEach((query) => queries.add(query));
        }
        const isOrdered = objects.length > 1 && operation.order !== undefined;
        if (isOrdered) {
            orderReads.forEach((query) => queries.add(query));
        }
        const { ctx, targets } = await this.read([...queries], objects, options, readOptions);
        const present = targets.filter((target) => this.isPresent(ctx, target));
        const { sorted, circles } = isOrdered
            ? sortTargets(ctx, present, operation.order === "drop")
            : { sorted: present, circles: new Map<Target, Step>() };
        const steps = sorted.map((target) => {
            const own = this.objectSteps(ctx, target, operation);
            const unlink = circles.get(target);
            if (sorted.length === 1) {
                return stopWhenDropFails(target, dropInTransaction(ctx, own));
            }
            return unlink && own.some((step) => step.stage === "drop") ? [unlink, ...own] : own;
        });
        return this.result(ctx, steps, operation.isQuery, inMaster);
    }

    /** The rows of a table as INSERT or MERGE statements. */
    public async scriptData(
        object: ScriptObjectRef,
        dataOptions: ScriptDataOptions = {},
        readOptions?: SqlReadOptions,
    ): Promise<ScriptResult> {
        const options: ScriptOptions = { describeNote: dataOptions.describeNote };
        if (this.options.endpoint === "dataverse") {
            const ctx = emptyContext(options);
            ctx.note({ code: "readOnlyEndpoint", object: nameOf(object).name });
            return this.result(ctx, [[]]);
        }
        const { ctx, targets } = await this.read(dataReads, [object], options, readOptions);
        const [target] = targets;
        if (!target || !this.isPresent(ctx, target)) {
            return this.result(ctx, []);
        }
        const { reader } = this.catalog;
        if (!reader) {
            ctx.note({ code: "needsConnection", object: target.name });
            return this.result(ctx, [[]]);
        }
        const script = dataScript(ctx, target, dataOptions);
        if (!script) {
            return this.result(ctx, [[]]);
        }
        const [set] = await reader.read(script.query, readOptions);
        return this.result(ctx, [[{ stage: "object", sql: script.write(set?.rows ?? []) }]]);
    }

    private isPresent(ctx: Context, target: Target): boolean {
        if (!target.isFound) {
            ctx.note({ code: "notFound", object: displayName(target) });
        }
        return target.isFound;
    }

    /** The steps of one object. What is not in the script gets a note. */
    private objectSteps(shared: Context, target: Target, operation: Operation): readonly Step[] {
        const ctx = shared.forObject(operation.replaces);
        const object = displayName(target);
        const { permissions, owners } = ctx.options.parts ?? {};
        // The things of the server need other permissions.
        const detail = isOnServer(target.ref.type) ? viewDefinition : undefined;
        const isSystem = isSystemObject(target);
        if (isSystem && (operation.hasDefinition || !operation.isForSystem)) {
            ctx.note({ code: "unsupported", object, feature: "systemObject" });
        }
        let steps: Step[] | undefined = [];
        if (isSystem && !operation.isForSystem) {
            steps = [];
        } else if (!operation.reads(target.ref.type, ctx.options)) {
            ctx.note({ code: "unsupported", object, feature: "operation" });
        } else {
            if (operation.hasDefinition && target.isVisible === false && !isSystem) {
                const [needed] = kinds[target.ref.type].serverPermissions ?? [];
                ctx.note({ code: "noPermission", object, detail: needed });
            }
            if (
                operation.hasDefinition &&
                (permissions || owners) &&
                target.seesPermissions === false
            ) {
                ctx.note({ code: "permissionsHidden", object, detail });
            }
            steps = operation.steps(ctx, target);
        }
        if (!steps && !isSystem) {
            ctx.note({ code: isClr(target.objectType) ? "clr" : "noPermission", object });
        }
        ctx.notes.forEach((note) => shared.note(note));
        return steps ?? [];
    }

    private result(
        ctx: Context,
        steps: readonly (readonly Step[])[],
        isQuery = false,
        inMaster = false,
    ): ScriptResult {
        const statements = renderSteps(ctx, steps);
        const current = inMaster ? "master" : ctx.rows.all(database)[0]?.name;
        // Only `master` takes the statements about the server, and Azure SQL Database has no USE.
        const usesMaster = inMaster && statements.length > 0 && ctx.dialect.crossDatabaseNames;
        const use =
            usesMaster || (ctx.options.useDatabase && !inMaster && current)
                ? batches([`USE ${quote(current)}`])
                : "";
        return {
            text: notesText(ctx) + use + (isQuery ? statements.join("\n\n") : batches(statements)),
            notes: ctx.notes,
            found: steps.length > 0,
        };
    }

    private async read(
        queries: readonly AnyQuery[],
        objects: readonly ScriptObjectRef[],
        options: ScriptOptions,
        readOptions?: SqlReadOptions,
    ): Promise<{ ctx: Context; targets: readonly Target[] }> {
        const request = { objects, queries };
        const { rows, dialect, targets, notes } = await this.catalog.read(request, readOptions);
        return { ctx: new Context(rows, dialect, options, orderNotes(rows, notes)), targets };
    }

    private async scriptDataverse(
        objects: readonly ScriptObjectRef[],
        operation: ScriptOperation,
        options: ScriptOptions,
        readOptions?: SqlReadOptions,
    ): Promise<ScriptResult> {
        const ctx = emptyContext(options);
        const { reader } = this.catalog;
        const scripts: Step[][] = [];
        for (const object of reader ? objects : []) {
            const target: Target = { ...nameOf(object), ids: {}, isFound: true };
            const sql = await dataverseScript(reader!, ctx, target, operation, readOptions);
            if (sql.length) {
                scripts.push([{ stage: "object", sql }]);
            }
        }
        return this.result(ctx, scripts, operation === "select");
    }
}
