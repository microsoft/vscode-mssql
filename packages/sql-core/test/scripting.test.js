/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

const assert = require("node:assert/strict");
const { test } = require("node:test");
const { SqlReadError } = require("../dist/index.js");
const {
    LiveCatalog,
    SavedCatalog,
    Scripter,
    saveDatabase,
    scriptObjectTypes,
} = require("../dist/scripting/index.js");
const { kinds } = require("../dist/scripting/kinds/index.js");
const { rewriteModule } = require("../dist/scripting/moduleText.js");
const { findOne } = require("../dist/scripting/resolve.js");
const { catalogReader, serverError } = require("../test-fixtures/fakeCatalog.js");

let nextColumn = 1;
const column = (name, typeName, extra = {}) => ({
    objectId: 1,
    columnId: nextColumn++,
    name,
    typeName,
    typeSchema: "sys",
    isAnsiPadded: true,
    ...extra,
});
const keyIndex = {
    objectId: 1,
    indexId: 1,
    name: "PK_Item",
    type: 1,
    typeName: "CLUSTERED",
    isUnique: true,
    isPrimaryKey: true,
};
const keyColumn = { objectId: 1, indexId: 1, keyOrdinal: 1, name: "Id" };

/** `sales.Item (Id int, Name nvarchar(50))` with a clustered primary key. */
const itemRows = (more = {}) => ({
    tables: [{ id: 1, ansiNulls: true }],
    columns: [
        column("Id", "int"),
        column("Name", "nvarchar", { maxLength: 100, isNullable: true }),
    ],
    indexes: [keyIndex],
    index_columns: [keyColumn],
    ...more,
});
const itemObjects = { "[sales].[Item]": { object: 1, objectType: "U" } };
const item = { type: "table", schema: "sales", name: "Item" };
const itemReader = (rows, more) =>
    catalogReader({ objects: itemObjects, rows: itemRows(rows), ...more });
const scriptItem = (reader, operation, options) =>
    new Scripter(new LiveCatalog(reader)).script([item], operation, options);

const view = { type: "view", schema: "dbo", name: "V" };
const viewReader = (row, found = {}) =>
    catalogReader({
        objects: { "[dbo].[V]": { object: 5, objectType: "V", ...found } },
        rows: { sql_modules: [{ id: 5, type: "V", ...row }] },
    });
const codes = ({ notes }) => notes.map((note) => note.code);
/** What goes before a DROP comes back when the DROP fails. */
const inTransaction = (...statements) =>
    [
        "BEGIN TRY",
        ...["BEGIN TRANSACTION", ...statements, "COMMIT"].map((sql) => `    ${sql};`),
        "END TRY",
        "BEGIN CATCH",
        "    IF @@TRANCOUNT > 0 ROLLBACK;",
        "    THROW;",
        "END CATCH",
    ].join("\n");

test("one object takes one round trip, and the server facts are read once", async () => {
    const reader = itemReader();
    const scripter = new Scripter(new LiveCatalog(reader));
    const { text, found, notes } = await scripter.script([item], "create");
    assert.ok(found);
    assert.deepEqual(notes, []);
    assert.match(
        text,
        /CREATE TABLE \[sales\]\.\[Item\]\(\n\t\[Id\] \[int\] NOT NULL,\n\t\[Name\] \[nvarchar\]\(50\) NULL/,
    );
    assert.equal(reader.calls.length, 2);
    await scripter.script([item], "create");
    assert.equal(reader.calls.length, 3);
});

test("many objects take two round trips, and other objects do not change the text of the queries", async () => {
    const names = ["A", "B", "C", "D"];
    const reader = catalogReader({
        objects: Object.fromEntries(
            names.map((name, index) => [`[dbo].[${name}]`, { object: index + 1 }]),
        ),
        rows: { tables: names.map((_, index) => ({ id: index + 1 })) },
    });
    const scripter = new Scripter(new LiveCatalog(reader));
    const refs = names.map((name) => ({ type: "table", schema: "dbo", name }));
    await scripter.script(refs.slice(0, 2), "create");
    assert.equal(reader.calls.length, 3);
    await scripter.script(refs.slice(2), "create");
    assert.equal(reader.calls.length, 5);
    // The server keeps a plan by its text. A new plan for these queries takes half a second.
    const [first, second] = [reader.calls[2], reader.calls[4]].map((sql) => sql.split(", N'@ids"));
    assert.equal(first[0], second[0]);
    assert.match(first[1], /<object>1<\/object><object>2<\/object>/);
    assert.match(second[1], /<object>3<\/object><object>4<\/object>/);
});

test("the object name is a parameter, so a quote in it cannot end the query", async () => {
    const reader = itemReader();
    await new Scripter(new LiveCatalog(reader)).script([{ ...item, name: "It'em]" }], "create");
    assert.match(reader.calls[1], /@full = N'\[sales\]\.\[It''em\]\]\]'/);
});

test("an object that is not there gets a note", async () => {
    const result = await new Scripter(new LiveCatalog(itemReader())).script(
        [{ ...item, name: "Other" }],
        "create",
    );
    assert.equal(result.found, false);
    assert.deepEqual(codes(result), ["notFound"]);
});

test("every type has a DROP, and a CREATE that is never empty without a note", async () => {
    assert.deepEqual(Object.keys(kinds).sort(), [...scriptObjectTypes].sort());
    for (const type of scriptObjectTypes) {
        const name = kinds[type].inSchema === false ? "[X]" : "[dbo].[X]";
        const reader = catalogReader({
            objects: { [name]: { [kinds[type].key]: 70000, object: 5 } },
        });
        const result = await new Scripter(new LiveCatalog(reader)).script(
            [{ type, schema: "dbo", name: "X", parent: "P" }],
            "drop",
            { ifNotExists: true },
        );
        assert.match(result.text, /DROP|sp_drop|sp_unbind/, type);
        assert.match(result.text, /IF\s+EXISTS/, type);
        const made = await new Scripter(new LiveCatalog(reader)).script(
            [{ type, schema: "dbo", name: "X", parent: "P" }],
            "create",
        );
        assert.ok(made.notes.length || /CREATE|ADD/.test(made.text), type);
    }
});

test("Fabric keys are added after the table and are not enforced", async () => {
    // Fabric has only nonclustered keys.
    const reader = itemReader(
        { indexes: [{ ...keyIndex, type: 2, typeName: "NONCLUSTERED", isEnforced: false }] },
        { edition: "fabricWarehouse" },
    );
    const { text, notes } = await scriptItem(reader, "create");
    assert.match(
        text,
        /ALTER TABLE \[sales\]\.\[Item\] ADD[^;]*PRIMARY KEY NONCLUSTERED[^;]*NOT ENFORCED/,
    );
    assert.doesNotMatch(text, /PAD_INDEX|ON \[PRIMARY\]/);
    assert.deepEqual(notes, []);
    assert.doesNotMatch(reader.calls[1], /LOCK_TIMEOUT/);
});

test("a lakehouse table script says that the endpoint is read-only", async () => {
    const result = await scriptItem(itemReader({}, { edition: "fabricLakehouse" }), "create");
    assert.deepEqual(codes(result), ["readOnlyEndpoint"]);
    assert.match(result.text, /^-- .*read-only/);
});

test("Dataverse gets one plain SELECT without functions or variables", async () => {
    const calls = [];
    const reader = {
        read: async (sql) => {
            calls.push(sql);
            return [
                {
                    columns: ["name", "type_name", "max_length", "is_nullable"],
                    rows: [["accountid", "uniqueidentifier", 16, false]],
                },
            ];
        },
    };
    const scripter = new Scripter(new LiveCatalog(reader), { endpoint: "dataverse" });
    const account = { type: "table", schema: "dbo", name: "account" };
    const { text } = await scripter.script([account], "select");
    assert.match(text, /SELECT TOP \(1000\) \[accountid\]\s+FROM \[dbo\]\.\[account\]/);
    assert.equal(calls.length, 1);
    assert.doesNotMatch(calls[0], /EXEC|DECLARE|@|OBJECT_ID\(|;/);
    // The endpoint is read-only: no script that changes it, and no queries for one.
    assert.deepEqual(codes(await scripter.script([account], "dropAndCreate")), [
        "readOnlyEndpoint",
    ]);
    assert.deepEqual(codes(await scripter.scriptData(account)), ["readOnlyEndpoint"]);
    assert.equal(calls.length, 1);
});

test("a query that the server refuses becomes a note, and is not sent again", async () => {
    const reader = itemReader(
        {},
        {
            fail: (sql) =>
                sql.includes("sys.check_constraints")
                    ? serverError("SELECT permission was denied", 229)
                    : undefined,
        },
    );
    const scripter = new Scripter(new LiveCatalog(reader));
    const { notes, found } = await scripter.script([item], "create");
    assert.ok(found);
    assert.deepEqual(notes, [
        {
            code: "queryFailed",
            object: "sys.check_constraints",
            detail: "SELECT permission was denied",
        },
    ]);
    const before = reader.calls.length;
    const again = await scripter.script([item], "dropAndCreate");
    assert.equal(reader.calls.length, before + 1);
    assert.doesNotMatch(again.text, /DROP TABLE/);
});

test("errors that pass end the script, and the next script reads everything again", async () => {
    // After a lock timeout the engine tries once more, and reads past the changes of other sessions.
    for (const [number, tries] of [
        [1222, 2],
        [1205, 1],
    ]) {
        let isBusy = true;
        const reader = itemReader(
            {},
            { fail: () => (isBusy ? serverError("Try again.", number) : undefined) },
        );
        const scripter = new Scripter(new LiveCatalog(reader));
        await assert.rejects(
            scripter.script([item], "create"),
            (error) => error instanceof SqlReadError && error.errorNumber === number,
        );
        assert.equal(reader.calls.length, 1);
        isBusy = false;
        await scripter.platform();
        isBusy = true;
        await assert.rejects(scripter.script([item], "create"));
        assert.equal(reader.calls.length, 2 + tries);
        isBusy = false;
        assert.deepEqual((await scripter.script([item], "create")).notes, []);
    }
});

test("the first read does not touch the names of the user's own columns", async () => {
    const reader = itemReader();
    await new Scripter(new LiveCatalog(reader)).platform();
    assert.equal(reader.calls.length, 1);
    // One view of Azure SQL Database is not an object of the system.
    const call = reader.calls[0].replace(/UNION ALL .* = OBJECT_ID\(N''sys\.sql_logins''\)/, "");
    assert.notEqual(call, reader.calls[0]);
    assert.doesNotMatch(call, /sys\.(all_)?(objects|columns)/);
});

test("a server without the system views still gives the names of its columns", async () => {
    const reader = itemReader(undefined, {
        fail: (sql) =>
            sql.includes("sys.system_columns")
                ? serverError("Invalid object name 'sys.system_columns'.", 208)
                : undefined,
    });
    const { notes, text } = await new Scripter(new LiveCatalog(reader)).script([item], "create");
    assert.deepEqual(notes, []);
    assert.match(text, /CREATE TABLE/);
});

test("an error about one value does not take a part away from the next scripts", async () => {
    let isBad = true;
    const reader = itemReader(undefined, {
        fail: (sql) =>
            isBad && sql.includes("sys.extended_properties")
                ? serverError("Arithmetic overflow", 8115)
                : undefined,
    });
    const scripter = new Scripter(new LiveCatalog(reader));
    const first = await scripter.script([item], "dropAndCreate");
    assert.deepEqual(codes(first), ["queryFailed", "dropLeftOut"]);
    isBad = false;
    const second = await scripter.script([item], "dropAndCreate");
    assert.deepEqual(second.notes, []);
    assert.match(second.text, /DROP TABLE/);
});

test("a value that is too long ends one script, and not the ones after it", async () => {
    let isLong = false;
    const reader = itemReader(undefined, {
        fail: () => (isLong ? serverError("Too long.") : undefined),
    });
    const scripter = new Scripter(new LiveCatalog(reader));
    await scripter.platform();
    isLong = true;
    await assert.rejects(scripter.script([item], "dropAndCreate"), /Too long/);
    isLong = false;
    assert.deepEqual((await scripter.script([item], "create")).notes, []);
});

test("a script does not wait for more than a few seconds for a lock", async () => {
    const reader = itemReader();
    await scriptItem(reader, "create");
    assert.match(reader.calls[1], /SET LOCK_TIMEOUT \d+;\nSET XACT_ABORT ON/);
});

test("the first read does not wait for a change that another session did not commit", async () => {
    const reader = itemReader();
    await new Scripter(new LiveCatalog(reader)).platform();
    const inner = /EXEC sys\.sp_executesql N'([^]*)';$/.exec(reader.calls[0])[1];
    assert.match(inner, /^SET LOCK_TIMEOUT \d+;[^]*READ UNCOMMITTED;\nSELECT/);
});

test("a change of another object does not stop a script, and there is no DROP then", async () => {
    const reader = itemReader(undefined, {
        fail: (sql) =>
            sql.includes("READ UNCOMMITTED") || !sql.includes("LOCK_TIMEOUT")
                ? undefined
                : serverError("Lock request time out period exceeded.", 1222),
    });
    const result = await scriptItem(reader, "dropAndCreate");
    assert.deepEqual(codes(result), ["openChanges", "dropLeftOut"]);
    assert.match(result.text, /CREATE TABLE/);
    assert.doesNotMatch(result.text, /DROP TABLE/);
});

test("canceling one script does not cancel another one that waits for the same connection", async () => {
    let release;
    const waiting = new Promise((resolve) => (release = resolve));
    const reader = itemReader({}, { fail: () => waiting });
    const scripter = new Scripter(new LiveCatalog(reader));
    const abort = new AbortController();
    const canceled = scripter.script([item], "create", {}, { signal: abort.signal });
    const other = scripter.script([item], "create");
    abort.abort();
    await assert.rejects(canceled, (error) => error.kind === "canceled");
    release();
    assert.ok((await other).found);
});

test("a module without text is encrypted, CLR or hidden, and the script says which", async () => {
    const result = async (row, found) => {
        const { notes, text } = await new Scripter(new LiveCatalog(viewReader(row, found))).script(
            [view],
            "create",
        );
        assert.equal(notes.length, 1);
        assert.doesNotMatch(text, /CREATE/);
        return notes[0].code;
    };
    assert.equal(await result({ isEncrypted: true }), "encrypted");
    assert.equal(await result({ type: "PC" }), "clr");
    assert.equal(await result({}), "noPermission");
});

test("ALTER keeps the comments and changes only the verb and an old name", () => {
    const definition =
        "/* CREATE VIEW x */\nCREATE   VIEW dbo.OldName -- CREATE VIEW\nAS SELECT 1 AS a";
    assert.equal(
        rewriteModule(definition, "ALTER", "[dbo].[V]"),
        "/* CREATE VIEW x */\nALTER   VIEW [dbo].[V] -- CREATE VIEW\nAS SELECT 1 AS a",
    );
});

test("CREATE OR ALTER is not for a server that does not have it", async () => {
    const definition = "CREATE VIEW dbo.V AS SELECT 1 AS a";
    const reader = (edition) =>
        catalogReader({
            edition,
            objects: { "[dbo].[V]": { object: 5, objectType: "V" } },
            rows: { sql_modules: [{ id: 5, type: "V", definition }] },
        });
    const old = await new Scripter(new LiveCatalog(reader("sqlServer2016"))).script(
        [view],
        "createOrAlter",
    );
    assert.deepEqual(codes(old), ["unsupported"]);
    const current = await new Scripter(new LiveCatalog(reader("sqlServer"))).script(
        [view],
        "createOrAlter",
    );
    assert.match(current.text, /CREATE OR ALTER VIEW \[dbo\]\.\[V\]/);
});

test("Drop and Create keeps the permissions, the owner and the statistics", async () => {
    const reader = itemReader({
        database_permissions: [
            { class: 1, majorId: 1, minorId: 0, permission: "SELECT", state: "G", grantee: "app" },
        ],
        objects: [{ id: 1, owner: "Ana" }],
        stats: [
            { id: 1, statsId: 3, name: "ST_Name", isUser: 1, isAuto: 0 },
            { id: 1, statsId: 4, name: "_WA_Sys_1", isUser: 0, isAuto: 1 },
        ],
        stats_columns: [{ id: 1, statsId: 3, name: "Name" }],
    });
    const { text } = await scriptItem(reader, "dropAndCreate");
    assert.match(text, /CREATE STATISTICS \[ST_Name\] ON \[sales\]\.\[Item\]\(\[Name\]\)/);
    assert.doesNotMatch(text, /_WA_Sys_1/);
    assert.match(text, /ALTER AUTHORIZATION ON \[sales\]\.\[Item\] TO \[Ana\]/);
    const [drop, create, grant] = ["DROP TABLE", "CREATE TABLE", "GRANT SELECT"].map((part) =>
        text.indexOf(part),
    );
    assert.ok(drop >= 0 && drop < create && create < grant, text);
    assert.doesNotMatch((await scriptItem(reader, "create")).text, /GRANT/);
});

const permission = (state, grantee, more = {}) => ({
    class: 1,
    majorId: 1,
    minorId: 0,
    permission: "SELECT",
    state,
    grantee,
    grantor: "dbo",
    ...more,
});

test("the permissions of a table are in an order that keeps all of them", async () => {
    const reader = itemReader({
        database_permissions: [
            permission("D", "app", { minorId: 2, columnName: "Name" }),
            permission("G", "Ana", { grantor: "Zoe" }),
            permission("G", "app"),
            permission("W", "Zoe"),
        ],
    });
    const { text } = await scriptItem(reader, "dropAndCreate");
    assert.deepEqual(text.match(/^(GRANT|DENY).*$/gm), [
        "GRANT SELECT ON [sales].[Item] TO [app]",
        "GRANT SELECT ON [sales].[Item] TO [Zoe] WITH GRANT OPTION ",
        "GRANT SELECT ON [sales].[Item] TO [Ana] AS [Zoe]",
        // A GRANT on the table removes a DENY on its columns.
        "DENY SELECT ON [sales].[Item]([Name]) TO [app]",
    ]);
});

const principalReader = (principal, rows = {}) =>
    catalogReader({
        objects: { "[X]": { principal: principal.id } },
        rows: { database_principals: [principal], ...rows },
    });
const members = [{ roleId: 7, memberId: 9, role: "X", member: "Ana" }];

test("Drop and Create of a role keeps its members and what it may do", async () => {
    const own = (more) => ({
        granteeId: 7,
        permission: "SELECT",
        state: "G",
        grantee: "X",
        ...more,
    });
    const reader = principalReader(
        { id: 7, type: "R", isFixedRole: 0 },
        {
            database_role_members: members,
            database_permissions: [
                own({ class: 0 }),
                own({ class: 1, name: "Item", schemaName: "sales", minorId: 2, columnName: "Id" }),
                own({ class: 3, name: "sales", permission: "EXECUTE" }),
            ],
        },
    );
    const { text } = await new Scripter(new LiveCatalog(reader)).script(
        [{ type: "role", name: "X" }],
        "dropAndCreate",
    );
    assert.deepEqual(
        text
            .trim()
            .split(/\nGO\n?/)
            .filter(Boolean),
        [
            inTransaction("ALTER ROLE [X] DROP MEMBER [Ana]", "DROP ROLE [X]"),
            "CREATE ROLE [X]",
            "ALTER ROLE [X] ADD MEMBER [Ana]",
            "GRANT SELECT TO [X]",
            "GRANT SELECT ON [sales].[Item]([Id]) TO [X]",
            "GRANT EXECUTE ON SCHEMA::[sales] TO [X]",
        ],
    );
});

test("a user that may not connect stays so after Drop and Create", async () => {
    const user = { id: 7, type: "S", authentication: "NONE" };
    const connect = { class: 0, granteeId: 7, permission: "CONNECT", grantee: "X" };
    const cases = [
        [[], /REVOKE CONNECT TO \[X\]/],
        [[{ ...connect, state: "D" }], /DENY CONNECT TO \[X\]/],
        [[{ ...connect, state: "G" }], /^(?![^]*CONNECT)/],
    ];
    for (const [database_permissions, expected] of cases) {
        const reader = principalReader(user, { database_permissions });
        const script = await new Scripter(new LiveCatalog(reader)).script(
            [{ type: "user", name: "X" }],
            "dropAndCreate",
        );
        assert.match(script.text, expected);
    }
});

test("a role that every database has keeps its members", async () => {
    const reader = principalReader(
        { id: 7, type: "R", isFixedRole: 1 },
        { database_role_members: members },
    );
    for (const operation of ["drop", "dropAndCreate"]) {
        const result = await new Scripter(new LiveCatalog(reader)).script(
            [{ type: "role", name: "X" }],
            operation,
        );
        assert.equal(result.notes[0].feature, "systemPrincipal");
        assert.doesNotMatch(result.text, /DROP (MEMBER|ROLE)/);
    }
});

test("a system name is in the script when a property needs it", async () => {
    const reader = (rows) =>
        itemReader({
            indexes: [{ ...keyIndex, name: "PK__1", isSystemNamed: 1 }],
            default_constraints: [
                {
                    id: 8,
                    tableId: 1,
                    name: "DF__1",
                    column: "Id",
                    definition: "(1)",
                    isSystemNamed: 1,
                },
            ],
            extended_properties: rows,
        });
    assert.doesNotMatch((await scriptItem(reader([]), "create")).text, /PK__1|DF__1/);
    const property = (majorId, objectType, objectName, more) => ({
        class: 1,
        majorId,
        parentId: 1,
        schemaName: "sales",
        parentName: "Item",
        parentType: "U",
        name: "MS_Description",
        value: "nvarchar;;;x",
        objectType,
        objectName,
        ...more,
    });
    const { text } = await scriptItem(
        reader([property(8, "D", "DF__1"), property(9, "PK", "PK__1", { constraintIndexId: 1 })]),
        "create",
    );
    assert.match(text, /CONSTRAINT \[PK__1\] PRIMARY KEY/);
    assert.match(text, /CONSTRAINT \[DF__1\]\s+DEFAULT/);
});

test("all bodies of a numbered procedure are in the script", async () => {
    const reader = catalogReader({
        objects: { "[dbo].[P]": { object: 5, objectType: "P" } },
        rows: {
            sql_modules: [{ id: 5, type: "P", definition: "CREATE PROC P AS SELECT 1" }],
            numbered_procedures: [{ id: 5, number: 2, definition: "CREATE PROC P;2 AS SELECT 2" }],
        },
    });
    const procedure = { type: "procedure", schema: "dbo", name: "P" };
    const { text } = await new Scripter(new LiveCatalog(reader)).script(
        [procedure],
        "dropAndCreate",
    );
    assert.match(text, /DROP PROCEDURE[^]*PROC \[dbo\]\.\[P\] AS[^]*PROC \[dbo\]\.\[P\];2 AS/);
});

test("a temporal table that cannot be dropped keeps its history", async () => {
    const reader = itemReader({
        tables: [{ id: 1, temporalType: 2, history: "ItemOld", historySchema: "sales" }],
    });
    const { text } = await scriptItem(reader, "drop");
    assert.match(
        text,
        /BEGIN TRANSACTION\s+ALTER TABLE .*SYSTEM_VERSIONING = OFF[^]*DROP TABLE[^]*COMMIT[^]*ROLLBACK[^]*THROW/,
    );
    assert.equal(text.match(/^GO$/gm).length, 1);
});

test("a statistic of an index is not scripted, one that the server made is", async () => {
    const reader = (isAuto) =>
        catalogReader({
            objects: {
                "[sales].[S]": { object: 1, child: 4 },
                "[dbo].[S]": { object: 1, child: 4 },
            },
            rows: {
                stats: [{ id: 1, statsId: 4, name: "S", isUser: 0, isAuto }],
                stats_columns: [{ id: 1, statsId: 4, name: "Name" }],
            },
        });
    const statistic = { type: "statistic", schema: "dbo", name: "S", parent: "Item" };
    const made = await new Scripter(new LiveCatalog(reader(1))).script(
        [statistic],
        "dropAndCreate",
    );
    assert.match(made.text, /DROP STATISTICS[^]*CREATE STATISTICS/);
    for (const operation of ["create", "drop"]) {
        const result = await new Scripter(new LiveCatalog(reader(0))).script(
            [statistic],
            operation,
        );
        assert.equal(result.notes[0].feature, "indexStatistic");
        assert.doesNotMatch(result.text, /(CREATE|DROP) STATISTICS/);
    }
});

test("a FILESTREAM table has the key that it needs in CREATE TABLE", async () => {
    const reader = itemReader({
        columns: [
            column("Id", "uniqueidentifier", { isRowGuid: 1 }),
            column("Body", "varbinary", { maxLength: -1, isFilestream: 1 }),
        ],
    });
    const { text } = await scriptItem(reader, "create");
    assert.match(text, /CREATE TABLE[^;]*?FILESTREAM[^]*?PRIMARY KEY CLUSTERED[^]*?\nGO/);
    assert.doesNotMatch(text, /ALTER TABLE/);
});

test("the key of a memory-optimized table type has no options of a disk table", async () => {
    const reader = catalogReader({
        objects: { "[dbo].[T]": { type: 300, object: 1 } },
        rows: {
            types: [{ id: 300, isTableType: 1, isMemoryOptimized: 1 }],
            columns: [column("Id", "int")],
            indexes: [{ ...keyIndex, type: 2, isMemoryOptimized: 1 }],
            index_columns: [keyColumn],
            extended_properties: [
                { class: 8, majorId: 300, name: "P", value: "nvarchar;;;x", columnName: "Id" },
            ],
        },
    });
    const type = { type: "tableType", schema: "dbo", name: "T" };
    const { text } = await new Scripter(new LiveCatalog(reader)).script([type], "create");
    assert.doesNotMatch(text, /IGNORE_DUP_KEY/);
    assert.match(
        text,
        /@level1type=N'TYPE',@level1name=N'T', @level2type=N'COLUMN',@level2name=N'Id'/,
    );
});

test("Drop and Create has no DROP when it cannot make all of the object again", async () => {
    const hidden = [
        // The text of a constraint is hidden from a login without VIEW DEFINITION.
        itemReader({ check_constraints: [{ id: 9, tableId: 1, name: "CK" }] }),
        itemReader({
            indexes: [keyIndex, { objectId: 1, indexId: 2, name: "IX", type: 2, hasFilter: true }],
        }),
        itemReader({ columns: [column("Id", "int"), column("Sum", "int", { isComputed: true })] }),
        catalogReader({
            objects: { "[sales].[Item]": { object: 1, objectType: "U", isVisible: 0 } },
            rows: itemRows(),
        }),
        catalogReader({
            objects: { "[sales].[Item]": { object: 1, objectType: "U", seesPermissions: 0 } },
            rows: itemRows(),
        }),
    ];
    for (const reader of hidden) {
        const result = await scriptItem(reader, "dropAndCreate");
        assert.ok(codes(result).includes("dropLeftOut"), result.text);
        assert.doesNotMatch(result.text, /DROP TABLE/);
    }
});

test("a filtered index whose filter is hidden is not scripted as a plain one", async () => {
    const reader = itemReader({
        indexes: [
            keyIndex,
            {
                objectId: 1,
                indexId: 2,
                name: "UX",
                type: 2,
                typeName: "NONCLUSTERED",
                isUnique: true,
                hasFilter: true,
            },
        ],
        index_columns: [keyColumn, { objectId: 1, indexId: 2, keyOrdinal: 1, name: "Name" }],
    });
    const result = await scriptItem(reader, "create");
    assert.deepEqual(codes(result), ["noPermission"]);
    assert.doesNotMatch(result.text, /UX\][^:]*ON \[sales\]\.\[Item\]\n/);
});

test("only a key that finds one row is a filter of UPDATE and DELETE", async () => {
    const unique = { ...keyIndex, isPrimaryKey: false };
    const cases = [
        [{ indexes: [keyIndex] }, true],
        [{ indexes: [unique] }, true],
        [{ indexes: [{ ...unique, isDisabled: true }] }, false],
        [{ indexes: [{ ...unique, hasFilter: true }] }, false],
        [{ indexes: [unique], index_columns: [{ ...keyColumn, isNullable: true }] }, false],
    ];
    for (const [rows, hasKey] of cases) {
        const { text } = await scriptItem(itemReader(rows), "delete");
        assert.match(text, hasKey ? /WHERE \[Id\] = \/\*/ : /WHERE \/\* add a filter \*\//);
    }
});

test("ifNotExists changes nothing that is there", async () => {
    const reader = itemReader({
        indexes: [
            keyIndex,
            {
                objectId: 1,
                indexId: 2,
                name: "IX",
                type: 2,
                typeName: "NONCLUSTERED",
                isDisabled: true,
            },
        ],
        index_columns: [keyColumn, { objectId: 1, indexId: 2, keyOrdinal: 1, name: "Name" }],
        database_permissions: [
            { class: 1, majorId: 1, minorId: 0, permission: "SELECT", state: "D", grantee: "app" },
        ],
    });
    const { text } = await scriptItem(reader, "create", {
        ifNotExists: true,
        parts: { permissions: true },
    });
    const statements = text.split("\nGO\n").filter((sql) => sql && !sql.startsWith("SET "));
    assert.equal(statements.length, 4);
    for (const sql of statements) {
        assert.match(sql, /^IF NOT EXISTS \([^]*\)\nBEGIN\n[^]*\nEND$/);
    }
    assert.match(statements[1] + statements[2], /BEGIN\nCREATE NONCLUSTERED INDEX[^]*DISABLE\nEND/);
});

test("ALTER is for an object that is there, so ifNotExists does nothing", async () => {
    const reader = viewReader({ definition: "CREATE VIEW V AS SELECT 1 AS a" });
    const { text } = await new Scripter(new LiveCatalog(reader)).script([view], "alter", {
        ifNotExists: true,
    });
    assert.match(text, /ALTER VIEW \[dbo\]\.\[V\]/);
    assert.doesNotMatch(text, /IF NOT EXISTS/);
});

test("DISABLE TRIGGER in a block starts a new statement", async () => {
    const reader = catalogReader({
        objects: { "[T]": { object: 7, objectType: "TR" } },
        rows: {
            triggers: [
                {
                    id: 7,
                    name: "T",
                    parentClass: 0,
                    type: "TR",
                    isDisabled: true,
                    definition: "CREATE TRIGGER T ON DATABASE FOR DROP_TABLE AS SELECT 1",
                },
            ],
        },
    });
    const { text } = await new Scripter(new LiveCatalog(reader)).script(
        [{ type: "databaseTrigger", name: "T" }],
        "create",
        { ifNotExists: true },
    );
    assert.match(text, /'\n;DISABLE TRIGGER \[T\] ON DATABASE\nEND/);
});

test("objects are made after the ones that they use, and dropped before them", async () => {
    const reader = catalogReader({
        objects: {
            "[dbo].[A]": { object: 1 },
            "[dbo].[B]": { object: 2 },
            "[dbo].[C]": { object: 3 },
        },
        rows: {
            sql_modules: [
                { id: 1, type: "V", definition: "CREATE VIEW dbo.A AS SELECT x FROM dbo.B" },
                { id: 2, type: "V", definition: "CREATE VIEW dbo.B AS SELECT x FROM dbo.C" },
                { id: 3, type: "V", definition: "CREATE VIEW dbo.C AS SELECT 1 AS x" },
            ],
            sql_expression_dependencies: [
                { from: 1, to: 2 },
                { from: 2, to: 3 },
            ],
        },
    });
    const refs = ["B", "A", "C"].map((name) => ({ type: "view", schema: "dbo", name }));
    const { text } = await new Scripter(new LiveCatalog(reader)).script(refs, "dropAndCreate");
    const order = [...text.matchAll(/(DROP|CREATE) VIEW \[dbo\]\.\[(\w)\]/g)];
    assert.equal(
        order.map(([, verb, name]) => `${verb} ${name}`).join(", "),
        "DROP A, DROP B, DROP C, CREATE C, CREATE B, CREATE A",
    );
});

test("tables that need each other lose the foreign key before the first DROP", async () => {
    const key = (tableId, targetId, name) => ({
        id: tableId + 10,
        name,
        tableId,
        targetId,
        targetSchema: "dbo",
    });
    const reader = catalogReader({
        objects: { "[dbo].[A]": { object: 1 }, "[dbo].[B]": { object: 2 } },
        rows: {
            tables: [{ id: 1 }, { id: 2 }],
            columns: [column("Id", "int"), { ...column("Id", "int"), objectId: 2 }],
            foreign_keys: [
                { ...key(1, 2, "FK_A_B"), target: "B" },
                { ...key(2, 1, "FK_B_A"), target: "A" },
            ],
        },
    });
    const refs = ["A", "B"].map((name) => ({ type: "table", schema: "dbo", name }));
    const { text } = await new Scripter(new LiveCatalog(reader)).script(refs, "drop");
    assert.equal(text.match(/DROP CONSTRAINT/g).length, 1);
    assert.ok(text.indexOf("DROP CONSTRAINT") < text.indexOf("DROP TABLE"));
});

/** A table whose check calls a function. With `reads`, the function reads the table. */
const checkedReader = ({ reads = false, fail } = {}) =>
    catalogReader({
        objects: { "[dbo].[T]": { object: 1 }, "[dbo].[F]": { object: 2 } },
        rows: {
            tables: [{ id: 1 }],
            columns: [column("Id", "int")],
            sql_modules: [
                {
                    id: 2,
                    type: "FN",
                    definition: "CREATE FUNCTION dbo.F() RETURNS int AS BEGIN RETURN 1 END",
                },
            ],
            sql_dependencies: [
                { from: 9, to: 2, tableId: 1, constraint: "CK_T" },
                ...(reads ? [{ from: 2, to: 1 }] : []),
            ],
        },
        fail,
    });
const checkedRefs = [
    { type: "function", schema: "dbo", name: "F" },
    { type: "table", schema: "dbo", name: "T" },
];

test("a table is dropped before the function that its check calls", async () => {
    const { text } = await new Scripter(new LiveCatalog(checkedReader())).script(
        checkedRefs,
        "drop",
    );
    assert.ok(text.indexOf("DROP TABLE") < text.indexOf("DROP FUNCTION"));
    assert.doesNotMatch(text, /DROP CONSTRAINT/);
});

test("a check goes first when its function reads the table", async () => {
    const { text } = await new Scripter(new LiveCatalog(checkedReader({ reads: true }))).script(
        checkedRefs,
        "drop",
    );
    const order = [...text.matchAll(/DROP (CONSTRAINT|TABLE|FUNCTION)/g)].map((match) => match[1]);
    assert.deepEqual(order, ["CONSTRAINT", "FUNCTION", "TABLE"]);
});

test("the old view gives the order to a login that may not read the new one", async () => {
    const reader = checkedReader({
        fail: (sql) =>
            sql.includes("sys.sql_expression_dependencies")
                ? serverError("SELECT permission was denied", 229)
                : undefined,
    });
    const result = await new Scripter(new LiveCatalog(reader)).script(checkedRefs, "drop");
    assert.deepEqual(result.notes, []);
    assert.ok(result.text.indexOf("DROP TABLE") < result.text.indexOf("DROP FUNCTION"));
});

test("a part that is left out takes its extended properties with it", async () => {
    const property = (more) => ({
        class: 1,
        majorId: 8,
        parentId: 1,
        schemaName: "sales",
        parentName: "Item",
        parentType: "U",
        name: "MS_Description",
        ...more,
    });
    const reader = itemReader({
        extended_properties: [
            property({ objectType: "C", objectName: "CK", value: "nvarchar;;;aCheck" }),
            property({ objectType: "TR", objectName: "TR", value: "nvarchar;;;aTrigger" }),
            property({
                class: 7,
                majorId: 1,
                minorId: 2,
                parentId: undefined,
                objectType: "U",
                objectName: "Item",
                indexName: "IX",
                value: "nvarchar;;;anIndex",
            }),
        ],
    });
    const written = async (parts) =>
        (await scriptItem(reader, "create", { parts })).text.match(/aCheck|aTrigger|anIndex/g);
    assert.deepEqual(await written({}), ["aTrigger", "aCheck", "anIndex"].sort());
    assert.deepEqual(await written({ checks: false }), ["aTrigger", "anIndex"]);
    assert.deepEqual(await written({ triggers: false }), ["aCheck", "anIndex"]);
    assert.deepEqual(await written({ indexes: false }), ["aCheck", "aTrigger"]);
});

test("Drop and Create of the clustered index of a view makes the other indexes again", async () => {
    const own = { objectId: 5, isOnView: true, typeName: "NONCLUSTERED" };
    const reader = catalogReader({
        objects: { "[dbo].[CX]": { object: 5, child: 1 } },
        rows: {
            indexes: [
                { ...own, indexId: 1, name: "CX", type: 1, typeName: "CLUSTERED", isUnique: true },
                { ...own, indexId: 2, name: "IX", type: 2 },
            ],
            index_columns: [
                { objectId: 5, indexId: 1, keyOrdinal: 1, name: "a" },
                { objectId: 5, indexId: 2, keyOrdinal: 1, name: "b" },
            ],
            stats: [{ id: 5, statsId: 3, name: "ST_V", isUser: true }],
            stats_columns: [{ id: 5, statsId: 3, name: "a" }],
        },
    });
    const script = (operation) =>
        new Scripter(new LiveCatalog(reader)).script(
            [{ type: "index", schema: "dbo", parent: "V", name: "CX" }],
            operation,
        );
    const replaced = await script("dropAndCreate");
    assert.deepEqual(codes(replaced), ["otherIndexes"]);
    assert.match(
        replaced.text,
        /DROP INDEX[^]*INDEX \[CX\][^]*INDEX \[IX\][^]*STATISTICS \[ST_V\]/,
    );
    const made = await script("create");
    assert.deepEqual(codes(made), []);
    assert.doesNotMatch(made.text, /\[IX\]|ST_V/);
});

test("an old server without a column still gives a script", async () => {
    const reader = itemReader(
        {},
        { without: ["indexes.optimize_for_sequential_key", "masked_columns"] },
    );
    const { text, notes } = await scriptItem(reader, "create");
    assert.deepEqual(notes, []);
    assert.doesNotMatch(reader.calls[1], /optimize_for_sequential_key|masked_columns/);
    assert.match(text, /PRIMARY KEY CLUSTERED/);
});

const dataColumns = [
    column("Id", "int", { isIdentity: true }),
    column("Note", "nvarchar", { maxLength: 100, isNullable: true }),
    column("Raw", "varbinary", { maxLength: 50, isNullable: true }),
];

test("rows are written in full: identity, NULL, quotes and empty binary", async () => {
    const reader = itemReader(
        { columns: dataColumns },
        {
            data: [
                ["1", "it's", ""],
                ["2", null, "0x01"],
            ],
        },
    );
    const { text } = await new Scripter(new LiveCatalog(reader)).scriptData(item);
    assert.equal(
        text,
        [
            "SET IDENTITY_INSERT [sales].[Item] ON",
            "INSERT INTO [sales].[Item] ([Id], [Note], [Raw])\nVALUES\n    (1, N'it''s', 0x),\n    (2, NULL, 0x01)",
            "SET IDENTITY_INSERT [sales].[Item] OFF",
            "",
        ].join("\nGO\n"),
    );
});

test("data that would be wrong gets a note and no rows", async () => {
    const scriptData = (rows, options, more) =>
        new Scripter(
            new LiveCatalog(itemReader(rows, { data: [["1", "a", "0x"]], ...more })),
        ).scriptData(item, options);
    const empty = await scriptData({}, {}, { data: [] });
    assert.ok(empty.found);
    assert.deepEqual(codes(empty), ["noRows"]);
    const encrypted = [column("Id", "int"), column("Ssn", "char", { encryptionType: 1 })];
    const cases = [
        [await scriptData({ columns: encrypted }), "encryptedData"],
        [await scriptData({ tables: [{ id: 1, isEdge: true }] }), "edgeData"],
        // The key is not in the rows, so MERGE cannot find a row.
        [
            await scriptData({ columns: dataColumns }, { statement: "merge", keepIdentity: false }),
            "noKey",
        ],
    ];
    for (const [result, feature] of cases) {
        assert.equal(result.notes[0].feature, feature);
        assert.doesNotMatch(result.text, /INSERT/);
    }
});

test("masked values are not data", async () => {
    const reader = itemReader({ columns: [column("Id", "int")] }, { data: [["1"]] });
    const { read } = reader;
    reader.read = async (sql, options) => {
        const sets = await read(sql, options);
        // The query of the masked columns also reads sys.columns.
        return sets.map((set) =>
            set.columns.includes("canRead")
                ? {
                      ...set,
                      rows: [
                          set.columns.map((name) => ({ id: 1, name: "Email", canRead: 0 })[name]),
                      ],
                  }
                : set,
        );
    };
    const result = await new Scripter(new LiveCatalog(reader)).scriptData(item);
    assert.deepEqual(codes(result), ["maskedData"]);
    assert.doesNotMatch(result.text, /INSERT/);
});

test("there are no rows when the server does not tell if they are masked", async () => {
    const reader = itemReader(undefined, {
        data: [["1", "a"]],
        fail: (sql) => (sql.includes("canRead") ? serverError("Refused.", 229) : undefined),
    });
    const result = await new Scripter(new LiveCatalog(reader)).scriptData(item);
    assert.deepEqual(codes(result), ["queryFailed", "maskedData"]);
    assert.doesNotMatch(result.text, /INSERT/);
});

test("a column set is not written together with its sparse columns", async () => {
    const reader = itemReader({
        columns: [
            column("Id", "int"),
            column("S1", "int", { isSparse: true, isNullable: true }),
            column("Cs", "xml", { isColumnSet: true, isNullable: true }),
        ],
    });
    for (const operation of ["insert", "merge"]) {
        const { text } = await scriptItem(reader, operation);
        assert.match(text, /\[S1\]/);
        assert.doesNotMatch(text, /\[Cs\]/);
    }
});

test("a new edge row gets the two nodes that it connects", async () => {
    const graph = (name, graphType) => column(name, "nvarchar", { graphType, maxLength: 2000 });
    const reader = itemReader({
        columns: [
            column("graph_id_1", "bigint", { graphType: 1 }),
            graph("$edge_id_1", 2),
            graph("$from_id_1", 5),
            graph("$to_id_1", 8),
            column("Since", "date"),
        ],
        indexes: [],
    });
    const { text } = await scriptItem(reader, "insert");
    assert.match(text, /\(\[\$from_id_1\]\s+,\[\$to_id_1\]\s+,\[Since\]\)/);
});

test("a table with only an identity key gets DEFAULT VALUES and no Update procedure", async () => {
    const reader = itemReader({ columns: [column("Id", "int", { isIdentity: true })] });
    const { text } = await scriptItem(reader, "crudProcedures");
    assert.equal(text.match(/CREATE PROCEDURE/g).length, 3);
    assert.match(text, /INSERT INTO \[sales\]\.\[Item\]\n {4}DEFAULT VALUES;/);
    assert.match((await scriptItem(reader, "merge")).text, /INSERT DEFAULT VALUES;/);
});

test("the parameters of the procedures have different names, and Update has no defaults", async () => {
    const reader = itemReader({
        columns: [
            column("Id", "int"),
            column("Unit Price", "money", { isNullable: true }),
            column("Unit_Price", "money", { isNullable: true }),
        ],
    });
    const { text } = await scriptItem(reader, "crudProcedures");
    const [, , insert, update] = text.split("CREATE PROCEDURE");
    assert.match(insert, /@Unit_Price money = NULL,\n {4}@Unit_Price_2 money = NULL/);
    assert.match(update, /@Unit_Price money,\n {4}@Unit_Price_2 money\n/);
    const noKey = await scriptItem(itemReader({ indexes: [] }), "crudProcedures");
    assert.equal(noKey.notes[0].feature, "noKey");
});

test("USE is in a SELECT script too", async () => {
    const reader = itemReader({ databases: [{ name: "Shop" }] });
    const { text } = await scriptItem(reader, "select", { useDatabase: true, selectRows: 5 });
    assert.equal(
        text,
        "USE [Shop]\nGO\nSELECT TOP (5) [Id]\n      ,[Name]\n  FROM [Shop].[sales].[Item]",
    );
});

test("a negative float is read as text that the server can make", async () => {
    const reader = itemReader(
        { columns: [column("Id", "int"), column("F", "float"), column("V", "sql_variant")] },
        { data: [["1", "-1.5000000000000000e+000", "float|53|0|8||-1.5000000000000000e+000"]] },
    );
    const { text } = await new Scripter(new LiveCatalog(reader)).scriptData(item);
    // With style 3, nvarchar(max) is error 8115 for every number below zero.
    assert.match(reader.calls.at(-1), /CONVERT\(nvarchar\(30\), \[F\], 3\)/);
    assert.doesNotMatch(
        reader.calls.join("\n"),
        /CONVERT\(nvarchar\(max\), (CONVERT\(float, )?\[\w+\]\)?, 3\)/,
    );
    assert.match(text, /\(1, -1\.5000000000000000e\+000, CAST\(CAST\(/);
});

test("vector data has a note, because the server rounds it", async () => {
    const codesOf = async (vectorBase) => {
        const vector = column("V", "vector", { vectorDimensions: 2, vectorBase });
        const reader = itemReader(
            { columns: [column("Id", "int"), vector] },
            { data: [["1", "[1.0000000e+000,2.0000000e+000]"]] },
        );
        return codes(await new Scripter(new LiveCatalog(reader)).scriptData(item));
    };
    assert.deepEqual(await codesOf("float32"), ["roundedData"]);
    assert.deepEqual(await codesOf("float16"), []);
});

test("SELECT and EXECUTE work for the objects of the server", async () => {
    const reader = catalogReader({
        objects: {
            "[sys].[tables]": { object: -5, objectType: "V" },
            "[sys].[sp_help]": { object: -6, objectType: "P" },
        },
        rows: {
            all_columns: [{ objectId: -5, name: "object_id" }],
            all_objects: [{ id: -6, type: "P" }],
            all_parameters: [
                { id: -6, position: 1, name: "@objname", typeName: "nvarchar", maxLength: 1552 },
            ],
        },
    });
    const scripter = new Scripter(new LiveCatalog(reader));
    const select = await scripter.script(
        [{ type: "view", schema: "sys", name: "tables" }],
        "select",
    );
    assert.match(select.text, /SELECT TOP \(1000\) \[object_id\]\n  FROM \[sys\]\.\[tables\]/);
    const execute = await scripter.script(
        [{ type: "procedure", schema: "sys", name: "sp_help" }],
        "execute",
    );
    assert.match(execute.text, /DECLARE @objname nvarchar\(776\)/);
    assert.deepEqual([...select.notes, ...execute.notes], []);
});

test("Drop and Create has no DROP when the login cannot see the classifications", async () => {
    const run = async (canSee, operation) =>
        scriptItem(itemReader({ tables: [{ id: 1, canSee }] }), operation);
    const blind = await run(false, "dropAndCreate");
    assert.equal(blind.notes[0].feature, "classification");
    assert.doesNotMatch(blind.text, /DROP TABLE/);
    assert.deepEqual((await run(false, "create")).notes, []);
    for (const canSee of [true, undefined]) {
        const { notes, text } = await run(canSee, "dropAndCreate");
        assert.deepEqual(notes, []);
        assert.match(text, /DROP TABLE/);
    }
});

test("a type that the login cannot see is not left out of the script", async () => {
    const hidden = [
        column("Code", undefined, { baseType: "varchar" }),
        column("Doc", "xml", { xmlCollectionId: 65536 }),
        column("Plain", "xml", { xmlCollectionId: 0 }),
    ];
    const { text, notes } = await scriptItem(itemReader({ columns: hidden }), "create");
    assert.match(text, /\[Code\] \/\* hidden from your login \*\/ NOT NULL/);
    assert.match(text, /\[Doc\] \[xml\]\(CONTENT \/\* hidden from your login \*\/\) NOT NULL/);
    assert.match(text, /\[Plain\] \[xml\] NOT NULL/);
    assert.deepEqual(
        notes.map((note) => [note.code, note.object]),
        [
            ["noPermission", "[sales].[Item].[Code]"],
            ["noPermission", "[sales].[Item].[Doc]"],
        ],
    );
    const reader = itemReader({ columns: hidden }, { data: [["abc", "<a/>", "<b/>"]] });
    assert.match(
        (await new Scripter(new LiveCatalog(reader)).scriptData(item)).text,
        /N'abc', N'<a\/>', N'<b\/>'/,
    );
});

test("XML and spatial indexes keep their compression", async () => {
    const index = (indexId, name, type, more) => ({ objectId: 1, indexId, name, type, ...more });
    const { text } = await scriptItem(
        itemReader({
            indexes: [
                keyIndex,
                index(256000, "XI", 3, { xmlType: 0 }),
                index(384000, "SI", 4, { tessellation: "GEOGRAPHY_AUTO_GRID", cellsPerObject: 12 }),
            ],
            index_columns: [
                keyColumn,
                { objectId: 1, indexId: 256000, name: "Doc" },
                { objectId: 1, indexId: 384000, name: "Place" },
            ],
            internal_tables: [
                { objectId: 1, indexId: 256000, partition: 1, isXml: true },
                { objectId: 1, indexId: 384000, partition: 1, kind: "PAGE" },
            ],
        }),
        "create",
    );
    assert.match(text, /XML INDEX \[XI\][^;]*?XML_COMPRESSION = ON\)/);
    assert.match(text, /SPATIAL INDEX \[SI\][^;]*?DATA_COMPRESSION = PAGE\)/);
});

test("the rest of the script does not run when the DROP fails", async () => {
    const check = (more) => ({
        check_constraints: [
            {
                id: 9,
                tableId: 1,
                name: "CK__1",
                definition: "([Id]>(0))",
                isSystemNamed: true,
                ...more,
            },
        ],
    });
    const statements = (text) => text.split(/\nGO\n/);
    const { text } = await scriptItem(itemReader(check()), "dropAndCreate");
    const all = statements(text);
    const stop = all.findIndex((sql) => sql.endsWith("SET NOEXEC ON"));
    assert.match(all[stop - 1], /DROP TABLE/);
    assert.match(all[stop], /IF EXISTS \(SELECT \* FROM sys\.objects .* SET NOEXEC ON$/);
    assert.equal(all.filter(Boolean).at(-1), "SET NOEXEC OFF");
    // A second one with the same name cannot be made, so this script needs no check.
    const named = await scriptItem(itemReader(check({ isSystemNamed: false })), "dropAndCreate");
    assert.doesNotMatch(named.text, /NOEXEC/);
    assert.doesNotMatch((await scriptItem(itemReader(check()), "create")).text, /NOEXEC/);
});

test("with ifNotExists, a role gets its permissions after the tables are made", async () => {
    const reader = catalogReader({
        objects: { ...itemObjects, "[X]": { principal: 7 } },
        rows: itemRows({
            database_principals: [{ id: 7, type: "R" }],
            database_permissions: [
                {
                    granteeId: 7,
                    class: 1,
                    permission: "SELECT",
                    state: "G",
                    grantee: "X",
                    name: "Item",
                    schemaName: "sales",
                },
            ],
        }),
    });
    const { text } = await new Scripter(new LiveCatalog(reader)).script(
        [{ type: "role", name: "X" }, item],
        "create",
        {
            ifNotExists: true,
            parts: { permissions: true },
        },
    );
    const [role, table, grant] = ["CREATE ROLE [X]", "CREATE TABLE", "GRANT SELECT"].map((part) =>
        text.indexOf(part),
    );
    assert.ok(role >= 0 && role < table && table < grant);
    assert.match(
        text,
        /IF NOT EXISTS \(SELECT \* FROM sys\.database_permissions WHERE class = 1 AND major_id = OBJECT_ID\(N'\[sales\]\.\[Item\]'\)[^\n]*\nBEGIN\nGRANT SELECT ON \[sales\]\.\[Item\] TO \[X\]\nEND/,
    );
});

test("ALTER VIEW makes the indexes and the statistics of the view again", async () => {
    const reader = catalogReader({
        objects: { "[dbo].[V]": { object: 5, objectType: "V" } },
        rows: {
            sql_modules: [{ id: 5, type: "V", definition: "CREATE VIEW dbo.V AS SELECT 1 AS a" }],
            stats: [{ id: 5, statsId: 2, name: "ST_V", isUser: true }],
            stats_columns: [{ id: 5, statsId: 2, name: "a" }],
        },
    });
    const { text, notes } = await new Scripter(new LiveCatalog(reader)).script([view], "alter");
    assert.match(text, /ALTER VIEW[^]*CREATE STATISTICS \[ST_V\] ON \[dbo\]\.\[V\]\(\[a\]\)/);
    assert.deepEqual(
        notes.map((note) => note.code),
        ["viewIndexes"],
    );
});

const saveItem = async (collation) => {
    const reader = itemReader({ databases: [{ name: "Shop", collation }] });
    const live = new LiveCatalog(reader);
    const saved = JSON.parse(JSON.stringify(await saveDatabase(live)));
    return { live, reader, saved, offline: new Scripter(new SavedCatalog(saved)) };
};

test("a saved copy gives the same scripts without a connection, and says so", async () => {
    const { live, reader, saved, offline } = await saveItem("SQL_Latin1_General_CP1_CI_AS");
    const calls = reader.calls.length;
    const names = [item, { ...item, schema: "SALES", name: "ITEM" }];
    const scripts = [];
    for (const name of names) {
        for (const operation of ["create", "drop", "select", "merge"]) {
            scripts.push(await offline.script([name], operation));
        }
    }
    assert.equal(reader.calls.length, calls);
    const note = `-- This script is from a saved copy of [Shop] (${saved.savedAt}). The database can be different now.\n`;
    const { text } = await new Scripter(live).script([item], "create");
    assert.equal(scripts[0].text, note + text);
    for (const script of scripts) {
        assert.ok(script.found);
        assert.deepEqual(codes(script), ["savedCopy"]);
    }
    assert.deepEqual(codes(await offline.script([{ ...item, name: "Other" }], "create")), [
        "savedCopy",
        "notFound",
    ]);
});

test("a saved copy has no rows of tables, and never gives a DROP before a CREATE", async () => {
    const { offline } = await saveItem("Latin1_General_CI_AS");
    assert.deepEqual(codes(await offline.scriptData(item)), ["savedCopy", "needsConnection"]);
    const { text, notes } = await offline.script([item], "dropAndCreate");
    assert.deepEqual(codes({ notes }), ["savedCopy", "dropLeftOut"]);
    assert.doesNotMatch(text, /^DROP/m);
});

test("a saved copy compares names as the collation of the database does", async () => {
    for (const collation of ["Latin1_General_CS_AS", "Latin1_General_BIN2"]) {
        const { offline } = await saveItem(collation);
        assert.ok((await offline.script([item], "drop")).found);
        const other = await offline.script([{ ...item, name: "ITEM" }], "drop");
        assert.deepEqual(codes(other), ["savedCopy", "notFound"]);
    }
});

const serverScript = (type, name, operation, { found = {}, rows, options, ...more } = {}) => {
    const key = `[${name.replaceAll("]", "]]")}]`;
    const objects = { [key]: { [kinds[type].key]: 70000, ...found } };
    const reader = catalogReader({ objects, rows, ...more });
    return new Scripter(new LiveCatalog(reader)).script([{ type, name }], operation, options);
};

test("things of the server have a script that runs in master", async () => {
    const id = 70000;
    const cases = [
        [
            "login",
            { server_principals: [{ id, type: "U", database: "Shop", language: "French" }] },
            "CREATE LOGIN [X] FROM WINDOWS WITH DEFAULT_DATABASE=[Shop], DEFAULT_LANGUAGE=[French]",
        ],
        [
            "login",
            { server_principals: [{ id, type: "X" }] },
            "CREATE LOGIN [X] FROM EXTERNAL PROVIDER",
        ],
        ["serverRole", { server_principals: [{ id, type: "R" }] }, "CREATE SERVER ROLE [X]"],
        [
            "credential",
            { credentials: [{ id, identity: "Managed Identity" }] },
            "CREATE CREDENTIAL [X] WITH IDENTITY = N'Managed Identity'",
        ],
        [
            "cryptographicProvider",
            { cryptographic_providers: [{ id, file: "C:\\a.dll", isOn: true }] },
            "CREATE CRYPTOGRAPHIC PROVIDER [X] FROM FILE = N'C:\\a.dll'",
        ],
        [
            "endpoint",
            {
                endpoints: [
                    {
                        id,
                        type: "DATABASE_MIRRORING",
                        protocol: "TCP",
                        state: "STARTED",
                        port: 5022,
                        role: "ALL",
                        authentication: "NEGOTIATE, CERTIFICATE",
                        certificate: "C",
                        encryption: "NONE, AES",
                    },
                ],
            },
            "CREATE ENDPOINT [X]\nSTATE = STARTED\nAS TCP (LISTENER_PORT = 5022, LISTENER_IP = ALL)\n" +
                "FOR DATABASE_MIRRORING (AUTHENTICATION = WINDOWS NEGOTIATE CERTIFICATE [C], ENCRYPTION = SUPPORTED ALGORITHM AES, ROLE = ALL)",
        ],
        [
            "serverAudit",
            {
                server_audits: [{ id, guid: "G", type: "AL", delay: 0, onFailure: 1 }],
            },
            "CREATE SERVER AUDIT [X]\nTO APPLICATION_LOG\nWITH (QUEUE_DELAY = 0, ON_FAILURE = SHUTDOWN, AUDIT_GUID = 'G')",
        ],
        [
            "serverAuditSpecification",
            {
                server_audit_specifications: [{ id, audit: "A", isOn: true }],
                server_audit_specification_details: [{ id, action: "FAILED_LOGIN_GROUP" }],
            },
            "CREATE SERVER AUDIT SPECIFICATION [X]\nFOR SERVER AUDIT [A]\nADD (FAILED_LOGIN_GROUP)\nWITH (STATE = ON)",
        ],
    ];
    for (const [type, rows, sql] of cases) {
        const { text, notes } = await serverScript(type, "X", "create", { rows });
        assert.equal(text, `USE [master]\nGO\n${sql}\nGO\n`, type);
        assert.deepEqual(notes, [], type);
        const replaced = await serverScript(type, "X", "dropAndCreate", { rows });
        assert.match(replaced.text, /^DROP /m, type);
        assert.ok(replaced.text.includes(sql), type);
    }
});

test("a login with a password has a placeholder for it, and is never dropped to make it again", async () => {
    const rows = {
        server_principals: [{ id: 70000, type: "S" }],
        sql_logins: [{ id: 70000, type: "S", checksPolicy: true, checksExpiration: false }],
    };
    const { text } = await serverScript("login", "o'x", "create", { rows });
    assert.match(
        text,
        /CREATE LOGIN \[o'x\] WITH PASSWORD=N'<password>', CHECK_EXPIRATION=OFF, CHECK_POLICY=ON\n/,
    );
    const replaced = await serverScript("login", "o'x", "dropAndCreate", { rows });
    assert.deepEqual(codes(replaced), ["password", "dropLeftOut"]);
    assert.doesNotMatch(replaced.text, /DROP LOGIN/);
    const credential = await serverScript("credential", "X", "dropAndCreate", {
        rows: { credentials: [{ id: 70000, identity: "o'x" }] },
    });
    assert.match(credential.text, /IDENTITY = N'o''x', SECRET = N'<password>'/);
    assert.doesNotMatch(credential.text, /DROP CREDENTIAL/);
    const hidden = await serverScript("credential", "X", "create", {
        rows: { credentials: [{ id: 70000, identity: "x", isForProvider: true }] },
    });
    assert.deepEqual(codes(hidden), ["password", "noPermission"]);
    assert.doesNotMatch(hidden.text, /CREATE CREDENTIAL/);
});

test("Azure SQL Database keeps its logins with a password in another view", async () => {
    const { text } = await serverScript("login", "X", "create", {
        edition: "azure",
        rows: {
            sql_logins: [{ id: 70000, type: "S", database: "master", checksPolicy: true }],
            server_role_members: [{ memberId: 70000, role: "##MS_LoginManager##", member: "X" }],
        },
    });
    assert.equal(
        text.replace(/^--.*\n/, ""),
        "CREATE LOGIN [X] WITH PASSWORD=N'<password>'\nGO\n" +
            "ALTER SERVER ROLE [##MS_LoginManager##] ADD MEMBER [X]\nGO\n",
    );
});

test("the logins, roles and endpoints of every server are never dropped", async () => {
    for (const [type, name, id, row] of [
        ["login", "sa", 1, { type: "S" }],
        ["login", "##MS_PolicyEventProcessingLogin##", 256, { type: "S" }],
        ["serverRole", "sysadmin", 3, { type: "R", isFixedRole: true }],
        ["endpoint", "TSQL Default TCP", 4, { type: "TSQL", protocol: "TCP" }],
    ]) {
        for (const operation of ["create", "drop", "dropAndCreate"]) {
            const rows = { server_principals: [{ id, ...row }], endpoints: [{ id, ...row }] };
            const found = { [kinds[type].key]: id };
            const { text, notes } = await serverScript(type, name, operation, { rows, found });
            assert.doesNotMatch(text, /^(USE|CREATE|DROP|ALTER)/m, `${operation} ${name}`);
            assert.equal(notes[0].code, "unsupported");
        }
    }
});

test("Drop and Create of a login and a server role keeps what they have", async () => {
    const id = 70000;
    const rows = {
        server_principals: [{ id, type: "G", isDisabled: true }],
        server_role_members: [
            { memberId: id, roleId: 9, role: "R", member: "X" },
            { memberId: 8, roleId: id, role: "X", member: "M" },
        ],
        server_principal_credentials: [
            { loginId: id, name: "A", isMain: true },
            { loginId: id, name: "B", isMain: false },
        ],
        server_permissions: [
            {
                class: 100,
                granteeId: id,
                permission: "VIEW SERVER STATE",
                state: "W",
                grantee: "X",
                grantorId: 1,
                grantor: "sa",
            },
            {
                class: 101,
                majorId: id,
                granteeId: 8,
                permission: "ALTER",
                state: "D",
                grantee: "M",
                grantorId: 7,
                grantor: "G",
                principal: "X",
                principalType: "R",
            },
        ],
    };
    const login = await serverScript("login", "X", "dropAndCreate", { rows });
    const order = [
        inTransaction("ALTER LOGIN [X] DROP CREDENTIAL [B]", "DROP LOGIN [X]"),
        "CREATE LOGIN [X] FROM WINDOWS",
        "ALTER LOGIN [X] WITH CREDENTIAL = [A]",
        "ALTER LOGIN [X] ADD CREDENTIAL [B]",
        "ALTER SERVER ROLE [R] ADD MEMBER [X]",
        "GRANT VIEW SERVER STATE TO [X] WITH GRANT OPTION",
        "REVOKE CONNECT SQL TO [X]",
        "DENY ALTER ON SERVER ROLE::[X] TO [M] AS [G]",
        "ALTER LOGIN [X] DISABLE",
    ];
    assert.deepEqual(login.text.split("\nGO\n").slice(1, -1), order);
    const role = await serverScript("serverRole", "X", "dropAndCreate", {
        rows: { ...rows, server_principals: [{ id, type: "R", owner: "O" }] },
    });
    assert.deepEqual(role.text.split("\nGO\n").slice(1, 5), [
        inTransaction("ALTER SERVER ROLE [X] DROP MEMBER [M]", "DROP SERVER ROLE [X]"),
        "CREATE SERVER ROLE [X] AUTHORIZATION [O]",
        "ALTER SERVER ROLE [R] ADD MEMBER [X]",
        "ALTER SERVER ROLE [X] ADD MEMBER [M]",
    ]);
});

test("a linked server has only the options that a new one does not have", async () => {
    const id = 70000;
    const same = {
        "data access": true,
        "use remote collation": true,
        "remote proc transaction promotion": true,
    };
    const off = Object.fromEntries(
        [
            "collation compatible",
            "dist",
            "pub",
            "rpc",
            "rpc out",
            "sub",
            "lazy schema validation",
        ].map((name) => [name, false]),
    );
    const row = { id, ...same, ...off, "connect timeout": 0, "query timeout": 0 };
    const rows = {
        servers: [
            { ...row, product: "", provider: "MSOLEDBSQL", source: "other", "rpc out": true },
        ],
        linked_logins: [
            { serverId: id, server: "X", loginId: 0, usesOwn: true },
            { serverId: id, server: "X", loginId: 9, login: "L", usesOwn: false, remoteName: "r" },
        ],
    };
    const { text, notes } = await serverScript("linkedServer", "X", "create", { rows });
    assert.deepEqual(codes({ notes }), ["password"]);
    assert.deepEqual(text.split("\nGO\n").slice(1, -1), [
        "EXEC master.dbo.sp_addlinkedserver @server=N'X', @srvproduct=N'', @provider=N'MSOLEDBSQL', @datasrc=N'other'",
        // A server that has this login already keeps its password.
        "IF NOT EXISTS (SELECT * FROM sys.linked_logins AS l JOIN sys.servers AS s ON s.server_id = l.server_id " +
            "WHERE s.name = N'X' AND l.local_principal_id = SUSER_ID(N'L') AND l.remote_name = N'r')\n" +
            "    EXEC master.dbo.sp_addlinkedsrvlogin @rmtsrvname=N'X', @useself=N'False', @locallogin=N'L', @rmtuser=N'r', @rmtpassword=N'<password>'",
        "EXEC master.dbo.sp_serveroption @server=N'X', @optname=N'rpc out', @optvalue=N'true'",
    ]);
    // Without a row for every login, only the ones with a row of their own can use it.
    const none = await serverScript("linkedServer", "X", "dropAndCreate", {
        rows: { servers: [{ ...row, product: "SQL Server", provider: "P", source: "X" }] },
    });
    assert.deepEqual(none.text.split("\nGO\n").slice(1, -1), [
        "EXEC master.dbo.sp_dropserver @server=N'X', @droplogins='droplogins'",
        "EXEC master.dbo.sp_addlinkedserver @server=N'X', @srvproduct=N'SQL Server'",
        "EXEC master.dbo.sp_droplinkedsrvlogin @rmtsrvname=N'X', @locallogin=NULL",
    ]);
});

test("a linked server never gives the mapping of one login to every login", async () => {
    const rows = {
        servers: [{ id: 70000, product: "SQL Server" }],
        linked_logins: [
            { serverId: 70000, server: "X", loginId: 9, usesOwn: true },
            { serverId: 70000, server: "X", loginId: 10, login: "L", usesOwn: true },
        ],
    };
    const result = await serverScript("linkedServer", "X", "dropAndCreate", { rows });
    assert.deepEqual(codes(result), ["noPermission", "dropLeftOut"]);
    assert.equal(result.notes[0].detail, "VIEW ANY DEFINITION");
    assert.deepEqual(result.text.match(/sp_addlinkedsrvlogin.*/g), [
        "sp_addlinkedsrvlogin @rmtsrvname=N'X', @useself=N'True', @locallogin=N'L'",
    ]);
    // The script of a login has its mappings too.
    const login = await serverScript("login", "X", "dropAndCreate", {
        rows: {
            server_principals: [{ id: 70000, type: "U" }],
            linked_logins: [{ serverId: 5, server: "S", loginId: 70000, usesOwn: true }],
        },
    });
    assert.deepEqual(codes(login), ["noPermission", "dropLeftOut"]);
    assert.doesNotMatch(login.text, /sp_addlinkedsrvlogin/);
});

test("a login that is made again keeps its SID, so the users of databases find it", async () => {
    const rows = { sql_logins: [{ id: 70000, type: "S", sid: "0x0A" }] };
    const replaced = await serverScript("login", "X", "dropAndCreate", { rows });
    assert.match(replaced.text, /^CREATE LOGIN \[X\] WITH PASSWORD=N'<password>', SID=0x0A$/m);
    const created = await serverScript("login", "X", "create", { rows });
    assert.doesNotMatch(created.text, /SID/);
});

test("a permission goes after the one that its grantor needs", async () => {
    const connect = { class: 105, majorId: 70000, permission: "CONNECT", endpoint: "X" };
    const rows = {
        endpoints: [{ id: 70000, type: "TSQL", protocol: "TCP", state: "STARTED", port: 1500 }],
        server_permissions: [
            { ...connect, state: "G", grantee: "A", grantorId: 9, grantor: "Z" },
            { ...connect, state: "W", grantee: "Z", grantorId: 1, grantor: "sa" },
        ],
    };
    const { text } = await serverScript("endpoint", "X", "dropAndCreate", { rows });
    assert.deepEqual(text.match(/^GRANT.*/gm), [
        "GRANT CONNECT ON ENDPOINT::[X] TO [Z] WITH GRANT OPTION",
        "GRANT CONNECT ON ENDPOINT::[X] TO [A] AS [Z]",
    ]);
});

test("Refresh tells that a module loses its signature", async () => {
    const signed = catalogReader({
        objects: { "[dbo].[P]": { object: 7, objectType: "P" } },
        rows: { crypt_properties: [{ id: 7 }] },
    });
    const { notes } = await new Scripter(new LiveCatalog(signed)).script(
        [{ type: "procedure", schema: "dbo", name: "P" }],
        "refresh",
    );
    assert.deepEqual(
        notes.map((note) => note.feature),
        ["signature"],
    );
});

test("a login or a role takes back what it gave on itself before its DROP", async () => {
    const id = 70000;
    const given = { class: 101, majorId: id, granteeId: 8, grantee: "M", principal: "X" };
    const rows = {
        server_permissions: [
            { ...given, permission: "IMPERSONATE", state: "W", grantorId: id, grantor: "X" },
            { ...given, permission: "ALTER", state: "G", grantorId: 7, grantor: "G" },
            { ...given, class: 105, permission: "CONNECT", state: "G", grantorId: id },
        ],
    };
    const login = await serverScript("login", "X", "drop", {
        rows: { ...rows, server_principals: [{ id, type: "U" }] },
    });
    assert.deepEqual(login.text.split("\nGO\n").slice(1, -1), [
        inTransaction("REVOKE IMPERSONATE ON LOGIN::[X] TO [M] CASCADE AS [X]", "DROP LOGIN [X]"),
    ]);
    // A login that cannot see the others gets only their IDs.
    const role = await serverScript("serverRole", "X", "drop", {
        rows: {
            server_principals: [{ id, type: "R" }],
            server_role_members: [
                { memberId: 8, roleId: id, role: "X", member: "M" },
                { memberId: 9, roleId: id, role: "X" },
            ],
        },
    });
    assert.deepEqual(codes(role), ["noPermission"]);
    assert.deepEqual(role.text.split("\nGO\n").slice(1, -1), [
        // The DROP fails because of the other member, and M comes back.
        inTransaction("ALTER SERVER ROLE [X] DROP MEMBER [M]", "DROP SERVER ROLE [X]"),
    ]);
});

test("Drop and Create of a T-SQL endpoint keeps the first one open for everybody", async () => {
    const row = { id: 70000, type: "TSQL", protocol: "TCP", state: "STARTED", port: 1500 };
    const open = "GRANT CONNECT ON ENDPOINT::[TSQL Default TCP] TO [public]";
    for (const [isOpen, operation, expected] of [
        [true, "dropAndCreate", true],
        [undefined, "dropAndCreate", false],
        [true, "create", false],
    ]) {
        const rows = { endpoints: [{ ...row, isOpen }] };
        const { text } = await serverScript("endpoint", "X", operation, { rows });
        assert.equal(text.includes(open), expected, `${isOpen} ${operation}`);
    }
});

test("no other permission than CONNECT means that the first endpoint is open", async () => {
    const batches = [];
    const row = { id: 70000, type: "TSQL", protocol: "TCP", state: "STARTED", port: 1500 };
    const rows = { endpoints: [row] };
    await serverScript("endpoint", "X", "create", { rows, fail: (sql) => void batches.push(sql) });
    assert.match(batches.join(), /f\.major_id = 4 [^)]*f\.permission_name = N''CONNECT''/);
});

test("one of several permissions is enough to read a thing of the server", () => {
    const { sql } = findOne({ type: "credential", name: "X" });
    assert.match(sql, /'VIEW ANY DEFINITION'\) = 0 AND ISNULL\(HAS_PERMS_BY_NAME/);
    assert.match(sql, /'ALTER ANY CREDENTIAL'\), 0\) = 0 THEN 0 ELSE 1 END AS \[isVisible\]/);
});

test("an error message has all of its languages, and a name that is no number is not found", async () => {
    const rows = {
        messages: [
            {
                id: 50001,
                languageId: 1033,
                language: "us_english",
                severity: 16,
                isLogged: true,
                text: "It's",
            },
            { id: 50001, languageId: 1036, language: "Français", severity: 16, text: "C'est" },
        ],
    };
    const found = { message: 50001 };
    const { text } = await serverScript("errorMessage", "50001", "create", { rows, found });
    assert.match(
        text,
        /@msgnum=50001, @severity=16, @msgtext=N'It''s', @lang=N'us_english', @with_log=N'TRUE'/,
    );
    assert.match(text, /@msgtext=N'C''est', @lang=N'Français', @with_log=N'FALSE'/);
    const other = await serverScript("errorMessage", "x", "drop", { found: { message: null } });
    assert.deepEqual(codes(other), ["notFound"]);
});

test("a server trigger is a module for the whole server", async () => {
    const definition = "CREATE TRIGGER T ON ALL SERVER FOR LOGON AS RETURN";
    const rows = {
        server_triggers: [{ id: 70000, type: "TR", definition, isDisabled: true }],
        server_trigger_events: [{ id: 70000, event: "LOGON", isFirst: true }],
    };
    const made = await serverScript("serverTrigger", "T", "dropAndCreate", { rows });
    assert.match(made.text, /DROP TRIGGER \[T\] ON ALL SERVER\nGO/);
    assert.match(
        made.text,
        /CREATE TRIGGER \[T\] ON ALL SERVER FOR LOGON AS RETURN\nGO\nEXEC sys\.sp_settriggerorder .*@namespace=N'SERVER'\nGO\nDISABLE TRIGGER \[T\] ON ALL SERVER\nGO\n$/,
    );
    const changed = await serverScript("serverTrigger", "T", "alter", { rows });
    assert.match(changed.text, /ALTER TRIGGER \[T\]/);
    assert.doesNotMatch(changed.text, /DISABLE/);
    const hidden = { rows: { server_triggers: [{ id: 70000, type: "TR" }] } };
    const encrypted = await serverScript("serverTrigger", "T", "create", hidden);
    assert.deepEqual(codes(encrypted), ["encrypted"]);
    const refused = await serverScript("serverTrigger", "T", "create", {
        ...hidden,
        found: { isVisible: 0 },
    });
    assert.deepEqual(
        codes(refused),
        ["noPermission", "noPermission"].slice(0, codes(refused).length),
    );
    assert.match(refused.text, /It needs VIEW ANY DEFINITION/);
});

test("things of the server are not in the copy of a database, or in a script with its objects", async () => {
    const { offline, saved } = await saveItem("Latin1_General_CI_AS");
    assert.ok(
        !saved.shape.length ||
            !Object.keys(saved.answers).some((key) => key.includes("sql_logins")),
    );
    const result = await offline.script([{ type: "login", name: "X" }], "create");
    assert.deepEqual(codes(result), ["savedCopy", "needsConnection"]);
    await assert.rejects(
        new Scripter(new LiveCatalog(itemReader())).script(
            [item, { type: "login", name: "X" }],
            "create",
        ),
        /two scripts/,
    );
});

test("an object of SQL Server can be read and used, but not changed or dropped", async () => {
    const definition = "CREATE VIEW sys.objects AS SELECT 1 AS a";
    const reader = catalogReader({
        objects: {
            "[sys].[objects]": { object: -385, objectType: "V" },
            "[SYS].[sp_x]": { object: 9, objectType: "X", isVisible: 0 },
        },
        rows: { sql_modules: [{ id: -385, type: "V", definition }] },
    });
    const scripter = new Scripter(new LiveCatalog(reader));
    const script = (operation, name = "objects", schema = "sys", type = "view") =>
        scripter.script([{ type, schema, name }], operation);
    const made = await script("create");
    assert.match(made.text, /CREATE VIEW \[sys\]\.\[objects\] AS SELECT 1 AS a/);
    assert.deepEqual(made.notes, [
        { code: "unsupported", object: "[sys].[objects]", feature: "systemObject" },
    ]);
    for (const operation of [
        "alter",
        "createOrAlter",
        "drop",
        "dropAndCreate",
        "insert",
        "refresh",
    ]) {
        const { text, notes } = await script(operation);
        assert.equal(text.replace(/^--.*\n/, ""), "", operation);
        assert.equal(notes[0].feature, "systemObject", operation);
    }
    const extended = await script("create", "sp_x", "SYS", "procedure");
    assert.deepEqual(codes(extended), ["unsupported"]);
});
