/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/*
 * A fake SqlReader for the scripting tests: a small database in memory. A test gives only the objects,
 * and the rows and columns that it needs, by the names that the engine gives them.
 */

const { SqlReadError } = require("../dist/index.js");
/** The columns of the catalog views of SQL Server 2025, as far as the engine uses these views. */
const catalogColumns = require("./catalogColumns.json");

const editions = {
    sqlServer: [3, "17.0.1000.7", null],
    sqlServer2016: [3, "13.0.1601.5", null],
    azure: [5, "12.0.2000.8", null],
    synapse: [6, "12.0.2000.8", null],
    fabricWarehouse: [11, "12.0.2000.8", "AUTO"],
    fabricLakehouse: [11, "12.0.2000.8", "UNSUPPORTED"],
};

const named = (list) =>
    [...list.matchAll(/([^]*?) AS \[([^\]]+)\](?:, |$)/g)].map(([, sql, name]) => ({ sql, name }));

/**
 * `objects`: the IDs by the name of the object, such as `{ "[dbo].[T]": { object: 1 } }`.
 * `rows`: the rows by view, such as `{ tables: [{ id: 1 }] }`.
 * `without`: views or `view.column` that the server does not have.
 * `fail`: gets each batch, and gives an error to throw.
 */
function catalogReader({
    objects = {},
    rows = {},
    data = [],
    edition = "sqlServer",
    without = [],
    fail,
}) {
    const calls = [];
    const find = (names, name, position) => {
        const row = { isVisible: 1, seesPermissions: 1, ...objects[name], position };
        return names.map((column) => row[column] ?? null);
    };
    const answer = (query, batch) => {
        const list = /SELECT ([^]*?)(?=\nFROM |$)/.exec(query)[1];
        const names = named(list).map((column) => column.name);
        if (names.includes("isVisible") && names.includes("objectName")) {
            // Every object of a type, for a saved copy. Only for the types of `sys.objects`.
            const [, types = ""] = /o\.type IN \(([^)]*)\)\) AS r/.exec(query) ?? [];
            return {
                columns: names,
                rows: Object.entries(objects)
                    .filter(([, { objectType }]) => types.includes(`'${objectType}'`))
                    .map(([name, row]) => {
                        const [, schemaName, objectName] = /\[(.*)\]\.\[(.*)\]/.exec(name);
                        const all = { isVisible: 1, seesPermissions: 1, ...row };
                        return names.map((c) => ({ ...all, schemaName, objectName })[c] ?? null);
                    }),
            };
        }
        if (names.includes("isVisible")) {
            const [, one] = /@full = N'((?:[^']|'')*)'/.exec(batch) ?? [];
            const all = [...query.matchAll(/SELECT (\d+) AS position, N'((?:[^']|'')*)'/g)];
            return {
                columns: names,
                rows: one
                    ? [find(names, one.replaceAll("''", "'"), 0)]
                    : all.map(([, position, name]) => find(names, name, Number(position))),
            };
        }
        const [, view] = /\nFROM sys\.(\w+)/.exec(query) ?? [];
        if (!view) {
            return { columns: names, rows: data };
        }
        return {
            columns: names,
            // `all_columns` has the rows of `columns`.
            rows: (rows[view] ?? rows[view.replace("all_", "")] ?? []).map((row) =>
                names.map((name) => row[name] ?? null),
            ),
        };
    };
    return {
        calls,
        read: async (sql, options) => {
            calls.push(sql);
            const error = await fail?.(sql, options);
            if (error) {
                throw error;
            }
            if (sql.includes("AS view_name")) {
                const columns = Object.entries(catalogColumns).flatMap(([view, list]) =>
                    list.split(" ").map((column) => [view, column]),
                );
                return [
                    {
                        columns: ["engine_edition", "product_version", "data_lake_log_publishing"],
                        rows: [editions[edition]],
                    },
                    {
                        columns: ["view_name", "column_name"],
                        rows: columns.filter(
                            ([view, column]) =>
                                !without.includes(view) && !without.includes(`${view}.${column}`),
                        ),
                    },
                ];
            }
            if (!sql.startsWith("EXEC sys.sp_executesql N'")) {
                return [{ columns: [], rows: data }];
            }
            const body = /^EXEC sys\.sp_executesql N'((?:[^']|'')*)'/.exec(sql)[1];
            return body
                .replaceAll("''", "'")
                .split(/;(?:\n|$)/)
                .filter((statement) => statement.startsWith("SELECT "))
                .map((query) => answer(query, sql));
        },
    };
}

const serverError = (message, number) => new SqlReadError(message, "server", number);

module.exports = { catalogReader, serverError };
