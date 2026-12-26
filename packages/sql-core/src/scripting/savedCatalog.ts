/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { PlatformInfo } from "../common/platform";
import { SqlReadOptions, SqlResultSet } from "../common/sqlReader";
import {
    AnyQuery,
    CatalogRows,
    CatalogShape,
    Compare,
    Row,
    defineQuery,
    text,
    viewOf,
} from "./catalog";
import { Dialect, dialectOf } from "./dialect";
import { quote } from "./format";
import { isOnServer, kinds } from "./kinds";
import { LiveCatalog, plan } from "./liveCatalog";
import { databaseQueries, databaseTypes } from "./queries";
import { displayName, findEvery, found, hasType, nameOf } from "./resolve";
import { CatalogAnswer, CatalogRequest, ScriptCatalog, knownObjects, targetOf } from "./source";
import { database } from "./table/columns";
import { ScriptNote, ScriptObjectRef, ScriptObjectType } from "./types";

/**
 * All facts that scripts need, of one whole database, as plain JSON. It has the definitions of views and
 * procedures and the names of users, so it is as private as the database itself.
 */
export interface SavedDatabase {
    readonly format: 1;
    /** An ISO 8601 time. */
    readonly savedAt: string;
    readonly platform: PlatformInfo;
    readonly productVersion?: string;
    /** The catalog views and columns of the server. */
    readonly shape: readonly (readonly [view: string, column: string])[];
    readonly objects: Partial<Record<ScriptObjectType, SqlResultSet>>;
    /** By the text of the query: after a change of the engine, an old answer is not found. */
    readonly answers: Readonly<Record<string, SqlResultSet>>;
    /** The queries that the server refused, with its message. */
    readonly refused: Readonly<Record<string, string>>;
}

/** Every object of one type, with what `found` has. Each type has a query of its own, as a key. */
const listQuery = () =>
    defineQuery({
        ...found,
        columns: {
            ...found.columns,
            schemaName: text("schemaName"),
            objectName: text("objectName"),
            parentName: text("parentName"),
        },
    });
const listed = new Map(databaseTypes.map((type) => [type, listQuery()]));

const keyOf = ({ from, joins, columns, where, skip }: AnyQuery): string =>
    JSON.stringify([
        from,
        joins,
        Object.entries(columns).map(([name, { sql }]) => [name, sql]),
        where,
        skip,
    ]);

/**
 * Leaves out what belongs to the server: objects with negative IDs, system and internal tables, and the
 * first XML schema collection.
 */
const everyObject: Compare = (space, expression) => {
    switch (space) {
        case "object":
            return `(${expression} > 0 AND ${expression} NOT IN (SELECT object_id FROM sys.objects WHERE type IN ('S', 'IT')))`;
        case "xmlCollection":
            return `${expression} > 1`;
        default:
            return "1 = 1";
    }
};

/** Reads all facts of the database, for scripts without a connection. */
export async function saveDatabase(
    live: LiveCatalog,
    options?: SqlReadOptions,
): Promise<SavedDatabase> {
    const refused: Record<string, string> = {};
    const { connection, sets } = await live.readWhole(
        (shape) => [
            ...[...listed]
                .filter(([type]) => hasType(shape, type))
                .map(([type, query]) => ({ query, sql: findEvery(type) })),
            ...plan(databaseQueries, shape, everyObject),
        ],
        (query, message) => {
            refused[keyOf(query)] = message;
        },
        options,
    );
    const objects: Partial<Record<ScriptObjectType, SqlResultSet>> = {};
    for (const [type, query] of listed) {
        const set = sets.get(query);
        if (set) {
            objects[type] = set;
        }
    }
    const answers: Record<string, SqlResultSet> = {};
    for (const query of databaseQueries) {
        const set = sets.get(query);
        if (set) {
            answers[keyOf(query)] = set;
        }
    }
    return {
        format: 1,
        savedAt: new Date().toISOString(),
        platform: connection.platform,
        productVersion: connection.productVersion,
        shape: connection.shape.entries(),
        objects,
        answers,
        refused,
    };
}

type FoundRow = Row<ReturnType<typeof listQuery>>;

/** Gives the facts of a saved copy, so it needs no connection. It has no rows of tables. */
export class SavedCatalog implements ScriptCatalog {
    private readonly shape: CatalogShape;
    private readonly dialect: Dialect;
    private readonly rows: CatalogRows;
    private readonly names = new Map<ScriptObjectType, Map<string, FoundRow[]>>();
    private readonly isCaseSensitive: boolean;

    constructor(private readonly saved: SavedDatabase) {
        this.shape = new CatalogShape(saved.shape);
        this.dialect = dialectOf(saved.platform, saved.productVersion);
        const sets = new Map<AnyQuery, SqlResultSet>();
        for (const query of databaseQueries) {
            const set = saved.answers[keyOf(query)];
            if (set) {
                sets.set(query, set);
            }
        }
        this.rows = new CatalogRows(sets);
        this.isCaseSensitive = /_(CS|BIN2?)(_|$)/i.test(this.current?.collation ?? "");
    }

    public platform(): Promise<PlatformInfo> {
        return Promise.resolve(this.saved.platform);
    }

    public read({ objects, queries }: CatalogRequest): Promise<CatalogAnswer> {
        const notes: ScriptNote[] = [
            {
                code: "savedCopy",
                object: quote(this.current?.name),
                detail: this.saved.savedAt,
            },
        ];
        for (const query of queries) {
            const detail = this.saved.refused[keyOf(query)];
            if (detail !== undefined) {
                notes.push({ code: "queryFailed", object: `sys.${viewOf(query)}`, detail });
            }
        }
        // The copy is of one database, so it has nothing of the server.
        for (const ref of objects.filter(({ type }) => isOnServer(type))) {
            notes.push({ code: "needsConnection", object: displayName(nameOf(ref)) });
        }
        const inDatabase = objects.filter(({ type }) => !isOnServer(type));
        return Promise.resolve({
            dialect: this.dialect,
            targets: knownObjects(inDatabase, this.shape, notes).map((ref) =>
                targetOf(ref, this.find(ref)),
            ),
            rows: this.rows.only(queries),
            notes,
        });
    }

    private get current() {
        return this.rows.all(database)[0];
    }

    /** The name in its exact case first, then as the collation of the database compares it. */
    private find(ref: ScriptObjectRef): FoundRow | undefined {
        const { type, name, parent } = ref;
        const { schema } = nameOf(ref).ref;
        const rows = this.namesOf(type).get(this.fold(keyOfName(type, schema, name, parent))) ?? [];
        return (
            rows.find((row) => {
                const { schemaName, objectName } = row;
                return objectName === name && (schema === undefined || schemaName === schema);
            }) ?? rows[0]
        );
    }

    private namesOf(type: ScriptObjectType): Map<string, FoundRow[]> {
        let names = this.names.get(type);
        if (!names) {
            this.names.set(type, (names = new Map()));
            const set = this.saved.objects[type];
            const query = listed.get(type);
            for (const row of set && query
                ? new CatalogRows(new Map([[query, set]])).all(query)
                : []) {
                const { schemaName, objectName = "", parentName } = row;
                const key = this.fold(keyOfName(type, schemaName, objectName, parentName));
                const same = names.get(key);
                if (same) {
                    same.push(row);
                } else {
                    names.set(key, [row]);
                }
            }
        }
        return names;
    }

    private fold(name: string): string {
        return this.isCaseSensitive ? name : name.toLowerCase();
    }
}

/** Only a thing of a table needs the name of its table. */
const keyOfName = (
    type: ScriptObjectType,
    schema: string | undefined,
    name: string,
    parent: string | undefined,
): string =>
    JSON.stringify([
        kinds[type].inSchema === false ? undefined : schema,
        kinds[type].key === "child" ? parent : undefined,
        name,
    ]);
