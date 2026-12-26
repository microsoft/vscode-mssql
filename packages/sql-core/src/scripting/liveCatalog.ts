/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { PlatformInfo, classifyPlatform, platformDetectionQuery } from "../common/platform";
import {
    SqlReadError,
    SqlReadOptions,
    SqlReader,
    SqlResultSet,
    readNumber,
    readString,
    toRecords,
} from "../common/sqlReader";
import {
    AnyQuery,
    CatalogRows,
    CatalogSets,
    CatalogShape,
    Compare,
    PlannedQuery,
    buildQuery,
    isRefusal,
    lockTimeoutError,
    readCatalog,
    viewOf,
    viewsOf,
} from "./catalog";
import { Dialect, dialectOf } from "./dialect";
import { literal } from "./format";
import { allQueries } from "./queries";
import { displayName, findAll, findMany, findOne, findViews, found } from "./resolve";
import { CatalogAnswer, CatalogRequest, ScriptCatalog, knownObjects, targetOf } from "./source";
import { ScriptNote, ScriptObjectType } from "./types";

/**
 * How a batch treats the locks of other sessions. A change that is not committed, also one of another
 * object, can block any read of the catalog. `any` reads past such changes, so its facts may not be
 * final. The object itself can still be locked then.
 *
 * Settings inside sp_executesql end with it, so the session keeps its own. Without XACT_ABORT the batch
 * goes on after a lock timeout, and each of its queries waits for the same lock again.
 */
const lockSettings = {
    final: "SET LOCK_TIMEOUT 1000;\nSET XACT_ABORT ON;\n",
    any: "SET LOCK_TIMEOUT 4000;\nSET XACT_ABORT ON;\nSET TRANSACTION ISOLATION LEVEL READ UNCOMMITTED;\n",
};

/** What this code knows of a server. */
export interface Connection {
    readonly platform: PlatformInfo;
    readonly productVersion?: string;
    readonly dialect: Dialect;
    readonly shape: CatalogShape;
    /** The queries for one object. All objects of a type have the same text. */
    readonly queries: Map<ScriptObjectType, Map<AnyQuery, string | undefined>>;
    /** The queries that this server or login refused, with the message. They are not sent again. */
    readonly refused: Map<AnyQuery, string>;
}

/**
 * Reads the facts from a server, and new ones for each script.
 *
 * One object takes one round trip: all its catalog queries go in one batch. More objects take two: the
 * first one finds them. The first read also asks which catalog columns the server has, so use one
 * `LiveCatalog` for as long as the session lives.
 */
export class LiveCatalog implements ScriptCatalog {
    private connected: Promise<Connection> | undefined;

    constructor(public readonly reader: SqlReader) {}

    public async platform(options?: SqlReadOptions): Promise<PlatformInfo> {
        return (await this.connect(options)).platform;
    }

    public async read(request: CatalogRequest, options?: SqlReadOptions): Promise<CatalogAnswer> {
        const connection = await this.connect(options);
        if (!connection.dialect.lockSettings) {
            return this.readObjects(connection, request, "", options);
        }
        try {
            return await this.readObjects(connection, request, lockSettings.final, options);
        } catch (error) {
            if ((error as { errorNumber?: number }).errorNumber !== lockTimeoutError) {
                throw error;
            }
        }
        const answer = await this.readObjects(connection, request, lockSettings.any, options);
        const notes = answer.targets
            .filter((target) => target.isFound)
            .map((target): ScriptNote => ({ code: "openChanges", object: displayName(target) }));
        return { ...answer, notes: [...answer.notes, ...notes] };
    }

    private async readObjects(
        connection: Connection,
        { objects, queries }: CatalogRequest,
        settings: string,
        options: SqlReadOptions | undefined,
    ): Promise<CatalogAnswer> {
        const { dialect, refused, shape } = connection;
        const notes: ScriptNote[] = [];
        const failed = (query: AnyQuery, detail: string): void => {
            notes.push({ code: "queryFailed", object: `sys.${viewOf(query)}`, detail });
        };
        const allowed = queries.filter((query) => {
            const detail = refused.get(query);
            if (detail !== undefined) {
                failed(query, detail);
            }
            return detail === undefined;
        });
        const run = (part: readonly PlannedQuery[], wrap: (body: string) => string) =>
            this.run(part, wrap, options, (query, detail, isLasting) => {
                if (query === found) {
                    throw new SqlReadError(detail, "server");
                }
                failed(query, detail);
                if (isLasting) {
                    refused.set(query, detail);
                }
            });
        const known = knownObjects(objects, shape, notes);
        let sets: CatalogSets = new Map();
        let first = sets;
        if (known.length === 1) {
            const [ref] = known;
            const { sql, compare, wrap } = findOne(ref);
            let texts = connection.queries.get(ref.type);
            if (!texts) {
                connection.queries.set(ref.type, (texts = new Map()));
            }
            const all = [{ query: found, sql }, ...plan(allowed, shape, compare, texts)];
            first = sets = await run(all, (body) => wrap(settings, body));
        } else if (known.length > 1) {
            first = await run(
                [{ query: found, sql: findMany(known) }],
                (body) => `EXEC sys.sp_executesql ${literal(settings + body)}`,
            );
            const ids = new CatalogRows(first).all(found);
            const { compare, wrap } = findAll(ids, dialect.lockSettings);
            sets = await run(plan(allowed, shape, compare), (body) => wrap(settings, body));
        }
        const rows = new CatalogRows(first);
        return {
            dialect,
            targets: known.map((ref, position) =>
                targetOf(ref, rows.by(found, "position", position)[0]),
            ),
            rows: new CatalogRows(sets),
            notes,
        };
    }

    /** Runs queries about the whole database, for a saved copy. */
    public async readWhole(
        queriesOf: (shape: CatalogShape) => readonly PlannedQuery[],
        refused: (query: AnyQuery, message: string) => void,
        options?: SqlReadOptions,
    ): Promise<{ readonly connection: Connection; readonly sets: CatalogSets }> {
        const connection = await this.connect(options);
        const settings = connection.dialect.lockSettings ? lockSettings.final : "";
        const sets = await this.run(
            queriesOf(connection.shape),
            (body) => `EXEC sys.sp_executesql ${literal(settings + body)}`,
            options,
            refused,
        );
        return { connection, sets };
    }

    private run(
        queries: readonly PlannedQuery[],
        wrap: (body: string) => string,
        options: SqlReadOptions | undefined,
        refused: (query: AnyQuery, message: string, isLasting: boolean) => void,
    ): Promise<CatalogSets> {
        return readCatalog(this.reader, queries, wrap, refused, options);
    }

    /**
     * All scripts share the first read of the server. So it does not stop when one of them is canceled,
     * but the canceled one does not wait for it.
     */
    private connect({ signal, timeoutMs }: SqlReadOptions = {}): Promise<Connection> {
        this.connected ??= this.probe({ timeoutMs }).catch((error) => {
            this.connected = undefined;
            throw error;
        });
        return untilCanceled(this.connected, signal);
    }

    private async probe(options: SqlReadOptions): Promise<Connection> {
        // The names of the server's own views do not change, so this does not wait for other sessions.
        const system = `EXEC sys.sp_executesql ${literal(lockSettings.any + shapeQuery("system"))};`;
        const read = (shape: string): Promise<SqlResultSet[]> =>
            this.reader.read(`${platformDetectionQuery}\n${shape}`, options);
        let sets = await read(system).catch((error: unknown) => {
            if (isRefusal(error, options)) {
                return undefined;
            }
            throw error;
        });
        if (!sets?.[1]?.rows.length) {
            // Not every server has these settings or shows these views.
            sets = await read(shapeQuery("all"));
        }
        const [detected = {}] = toRecords(sets[0]);
        const productVersion = readString(detected, "product_version");
        const platform = classifyPlatform({
            engineEdition: readNumber(detected, "engine_edition") ?? 0,
            productVersion,
            dataLakeLogPublishing: readString(detected, "data_lake_log_publishing"),
        });
        const hasLogins = ["sqlServer", "azureSqlManagedInstance"].includes(platform.platform);
        const shape = new CatalogShape(
            (sets[1]?.rows ?? []).map(([view, column]) => [String(view), String(column)]),
            hasLogins ? [] : ["SUSER_SNAME"],
        );
        if (shape.isEmpty) {
            throw new SqlReadError("The server does not show its catalog views.", "server");
        }
        return {
            platform,
            productVersion,
            shape,
            dialect: dialectOf(platform, productVersion),
            queries: new Map(),
            refused: new Map(),
        };
    }
}

/** The columns of the catalog views that the queries use. */
function shapeQuery(kind: "system" | "all"): string {
    const views = new Set([...findViews, ...allQueries.flatMap(viewsOf)]);
    // Azure SQL Database has this view only in `master`, and not as an object of the system.
    return `SELECT v.name AS view_name, c.name AS column_name
FROM sys.${kind}_objects AS v JOIN sys.${kind}_columns AS c ON c.object_id = v.object_id
WHERE v.schema_id = 4 AND v.name IN (${[...views].map((view) => `N'${view}'`).join(", ")})
UNION ALL SELECT N'sql_logins', c.name FROM sys.all_columns AS c WHERE c.object_id = OBJECT_ID(N'sys.sql_logins');`;
}

/** The text of the queries, without those that the server cannot run. */
export function plan(
    queries: readonly AnyQuery[],
    shape: CatalogShape,
    compare: Compare,
    texts = new Map<AnyQuery, string | undefined>(),
): PlannedQuery[] {
    return queries.flatMap((query) => {
        if (!texts.has(query)) {
            texts.set(query, buildQuery(query, shape, compare));
        }
        const sql = texts.get(query);
        return sql ? [{ query, sql }] : [];
    });
}

function untilCanceled<T>(work: Promise<T>, signal: AbortSignal | undefined): Promise<T> {
    if (!signal) {
        return work;
    }
    return new Promise((resolve, reject) => {
        const cancel = (): void => reject(new SqlReadError("Canceled.", "canceled"));
        if (signal.aborted) {
            cancel();
        }
        signal.addEventListener("abort", cancel, { once: true });
        work.then(resolve, reject).finally(() => signal.removeEventListener("abort", cancel));
    });
}
