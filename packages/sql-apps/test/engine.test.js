/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { afterEach, suite, test } = require("node:test");
const {
    DEPLOYED_TREE_REF,
    SqlAppsEngine,
    checkPrerequisite,
    compareSchemas,
    findOnPath,
    formatSqlType,
    generateReactScreens,
    getSchemaState,
    normalizeSqlType,
    prerequisitesFor,
    readDabConfig,
    readSqlAppConfig,
    saveDeployedSchema,
    writeSqlAppConfig,
    humanize,
    getChangesNotOnline,
    keepDeployedTree,
    readSchemaSnapshot,
    snapshotWorkingTree,
} = require("../dist/index.js");

const tempDirs = [];

function createTempDir() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sql-apps-test-"));
    tempDirs.push(dir);
    return dir;
}

afterEach(() => {
    while (tempDirs.length > 0) {
        const dir = tempDirs.pop();
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

suite("SqlAppsEngine Phase 1 local loop & dry-run deploy plans", () => {
    test("creates an app, applies schema, inspects status, runs dry-run, and logs runs", async () => {
        const engine = new SqlAppsEngine();
        const appDir = path.join(createTempDir(), "field-inventory");

        const createRes = await engine.create({
            name: "field-inventory",
            targetDir: appDir,
            description: "Track warehouse stock",
        });
        assert.equal(createRes.ok, true);
        assert.ok(fs.existsSync(path.join(appDir, "sqlapp.json")));
        assert.ok(fs.existsSync(path.join(appDir, "dab", "dab-config.json")));
        assert.ok(fs.existsSync(path.join(appDir, "app", "vite.config.ts")));
        assert.ok(createRes.runLogPath && fs.existsSync(createRes.runLogPath));

        // Second create into non-empty folder must fail cleanly with fix guidance
        const duplicateRes = await engine.create({
            name: "field-inventory",
            targetDir: appDir,
        });
        assert.equal(duplicateRes.ok, false);
        assert.ok(duplicateRes.fix);

        // Apply schema atomically
        const schemaRes = await engine.applySchema({
            appDir,
            migrationName: "warehouse_items",
            dryRun: true,
            entities: [
                {
                    name: "Items",
                    columns: [
                        { name: "Sku", type: "nvarchar(64)", unique: true },
                        { name: "Quantity", type: "int", defaultSql: "0" },
                    ],
                },
                {
                    name: "SyncState",
                    internal: true,
                    columns: [{ name: "LastSyncUtc", type: "datetime2" }],
                },
            ],
        });
        assert.equal(schemaRes.ok, true);
        assert.ok(fs.existsSync(path.join(appDir, "db", "migrations", "0001_warehouse_items.sql")));

        // Status reflects migrations and exposed entities
        const statusRes = await engine.status({ appDir });
        assert.equal(statusRes.ok, true);
        assert.equal(statusRes.details.migrations.length, 1);
        assert.equal(statusRes.details.entities.length, 1);
        assert.equal(statusRes.details.entities[0].name, "Items");
        assert.deepEqual(statusRes.details.entities[0].roles, ["authenticated"]);
        assert.equal(statusRes.details.changesNotOnline.totalCount, 1);

        // Dry-run local run resolves ports without spawning
        const runRes = await engine.run({ appDir, dryRun: true });
        assert.equal(runRes.ok, true);
        assert.ok(runRes.details.ports.ui >= 5173);

        // Dry-run deploy plans for all swappable targets
        for (const host of ["app-service-builder", "container-apps", "fabric-rayfin"]) {
            const planRes = await engine.deployPlan({ appDir, host });
            assert.equal(planRes.ok, true, `Expected deployPlan ok for ${host}`);
            assert.equal(planRes.details.host, host);
            assert.equal(planRes.details.dryRun, true);
            assert.ok(planRes.details.resources.length > 0);
        }

        // Verify Builder renders valid builder.yaml with both components
        const builderTarget = engine.registry.getTarget("app-service-builder");
        const rendered = builderTarget.renderRecipeFiles(statusRes.details.config, "westus2");
        assert.match(rendered["builder.yaml"], /name: field-inventory/);
        assert.match(rendered["builder.yaml"], /role: static/);
        assert.match(rendered["builder.yaml"], /role: web/);
        assert.match(rendered["builder.yaml"], /path: \/api/);
    });

    test("keeps a schema snapshot and records progress reports for editors", async () => {
        const engine = new SqlAppsEngine();
        const appDir = path.join(createTempDir(), "stock");
        assert.equal((await engine.create({ name: "stock", targetDir: appDir })).ok, true);

        const items = {
            name: "Items",
            columns: [
                { name: "Id", type: "int", primaryKey: true, identity: true },
                { name: "Name", type: "nvarchar(100)" },
            ],
        };
        const first = await engine.applySchema({ appDir, dryRun: true, entities: [items] });
        assert.equal(first.ok, true);
        const second = await engine.applySchema({
            appDir,
            dryRun: true,
            entities: [
                // Already exists and the same: no SQL for it, and the snapshot keeps it.
                items,
                {
                    name: "Adjustments",
                    columns: [
                        { name: "Id", type: "int", primaryKey: true },
                        {
                            name: "ItemId",
                            type: "int",
                            references: { table: "Items", column: "Id" },
                        },
                    ],
                },
            ],
        });
        assert.equal(second.ok, true);

        const snapshot = readSchemaSnapshot(appDir);
        assert.deepEqual(
            snapshot.entities.map((e) => [e.name, e.migration, e.columns.map((c) => c.name)]),
            [
                ["Items", 1, ["Id", "Name"]],
                ["Adjustments", 2, ["Id", "ItemId"]],
            ],
        );
        assert.equal(snapshot.entities[0].columns[0].primaryKey, true);
        assert.equal(snapshot.entities[1].columns[1].references, "Items");

        const runsDir = path.join(appDir, ".sqlapps", "runs");
        const schemaLog = fs
            .readdirSync(runsDir)
            .filter((f) => f.endsWith("-apply_schema.jsonl"))
            .map((f) => JSON.parse(fs.readFileSync(path.join(runsDir, f), "utf8").trim()))
            .find((entry) => entry.details.migrationFile.startsWith("0002"));
        assert.deepEqual(schemaLog.details.addedEntities, ["Adjustments"]);

        assert.equal((await engine.reportProgress({ appDir, message: "  " })).ok, false);
        const progress = await engine.reportProgress({ appDir, message: "Adding the stock list" });
        assert.equal(progress.ok, true);
        const done = await engine.reportProgress({
            appDir,
            message: "The app is ready",
            done: true,
            screens: ["Stock list", " "],
            rules: ["Stock can't go below zero"],
        });
        assert.equal(done.ok, true);
        const doneEntry = JSON.parse(fs.readFileSync(done.runLogPath, "utf8").trim());
        assert.equal(doneEntry.tool, "progress");
        assert.equal(doneEntry.step, "done");
        assert.deepEqual(doneEntry.details, {
            screens: ["Stock list"],
            rules: ["Stock can't go below zero"],
        });
    });

    test("counts every file changed since the deployed tree, without touching Git state", async () => {
        const engine = new SqlAppsEngine();
        const appDir = path.join(createTempDir(), "orders");
        assert.equal((await engine.create({ name: "orders", targetDir: appDir })).ok, true);
        const git = (...args) =>
            execFileSync("git", args, { cwd: appDir, encoding: "utf8", stdio: "pipe" }).trim();
        git("init", "-q");
        const readConfig = () => JSON.parse(fs.readFileSync(path.join(appDir, "sqlapp.json")));

        // Without a deployed tree, only migrations count.
        assert.equal(getChangesNotOnline(appDir, readConfig()).totalCount, 0);

        const tree = snapshotWorkingTree(appDir);
        assert.match(tree, /^[0-9a-f]{40}$/);
        assert.equal(git("status", "--porcelain").length > 0, true, "nothing was staged");
        assert.equal(git("ls-files"), "", "the real index is untouched");
        keepDeployedTree(appDir, tree);
        assert.equal(git("rev-parse", `${DEPLOYED_TREE_REF}^{tree}`), tree);

        const config = readConfig();
        config.online = { host: "app-service-builder", region: "x", lastDeployedTree: tree };
        fs.writeFileSync(path.join(appDir, "sqlapp.json"), JSON.stringify(config));
        fs.mkdirSync(path.join(appDir, ".sqlapps", "runs"), { recursive: true });
        fs.writeFileSync(path.join(appDir, ".sqlapps", "runs", "x.jsonl"), "{}\n");
        assert.equal(
            getChangesNotOnline(appDir, readConfig()).totalCount,
            0,
            "deploy state and run logs are not changes",
        );

        fs.writeFileSync(path.join(appDir, "app", "NewScreen.tsx"), "export {};\n");
        const changes = getChangesNotOnline(appDir, readConfig());
        assert.deepEqual(changes.changedFiles, ["app/NewScreen.tsx"]);
        assert.equal(changes.totalCount, 1);
    });

    test("generates a typed client and list and form screens for every table", async () => {
        const engine = new SqlAppsEngine();
        const appDir = path.join(createTempDir(), "parts");
        const created = await engine.create({
            name: "parts",
            targetDir: appDir,
            description: 'Parts "and" {braces}',
        });
        assert.equal(created.ok, true);
        const app = (rel) => fs.readFileSync(path.join(appDir, "app", "src", rel), "utf8");
        assert.match(app("App.tsx"), /const description = "Parts \\"and\\" \{braces\}";/);
        assert.match(app("generated/screens.tsx"), /tableScreens: ScreenEntry\[\] = \[\];/);

        const applied = await engine.applySchema({
            appDir,
            dryRun: true,
            entities: [
                { name: "Suppliers", columns: [{ name: "Name", type: "nvarchar(100)" }] },
                {
                    name: "Parts",
                    columns: [
                        { name: "Sku", type: "nvarchar(40)" },
                        { name: "UnitPrice", type: "decimal(10,2)", defaultSql: "0" },
                        { name: "Notes", type: "nvarchar(max)", nullable: true },
                        {
                            name: "SupplierId",
                            type: "int",
                            references: { table: "Suppliers", column: "Id" },
                        },
                    ],
                },
            ],
        });
        assert.equal(applied.ok, true);
        assert.deepEqual(applied.details.generatedFiles, [
            "app/src/generated/schema.ts",
            "app/src/generated/api.ts",
            "app/src/generated/screens.tsx",
        ]);
        assert.match(applied.message, /list and form screen for every table/);

        // The snapshot has the columns the table gets, including the default Id key.
        const suppliers = readSchemaSnapshot(appDir).entities.find((e) => e.name === "Suppliers");
        assert.deepEqual(
            suppliers.columns.map((c) => [c.name, Boolean(c.primaryKey), Boolean(c.identity)]),
            [
                ["Id", true, true],
                ["Name", false, false],
            ],
        );
        assert.equal(suppliers.restPath, "/Suppliers");

        const schema = app("generated/schema.ts");
        assert.match(
            schema,
            /export type PartsRow = \{\n {4}Id: number;\n {4}Sku: string;\n {4}UnitPrice: number;\n {4}Notes: string \| null;/,
        );
        // Identity columns are not input; defaults and nullable columns are optional.
        assert.match(
            schema,
            /export type PartsInput = \{\n {4}Sku: string;\n {4}UnitPrice\?: number;\n {4}Notes\?: string \| null;\n {4}SupplierId: number;\n\};/,
        );
        assert.match(
            schema,
            /\{ name: "SupplierId", label: "Supplier", kind: "integer", required: true, references: "Suppliers" \}/,
        );
        assert.match(
            schema,
            /\{ name: "Notes", label: "Notes", kind: "longtext", required: false, nullable: true \}/,
        );
        assert.match(schema, /display: "Name"/);
        assert.match(
            app("generated/api.ts"),
            /export const partsApi = entityClient<PartsRow, PartsInput>\(partsMeta\);/,
        );
        assert.match(
            app("generated/screens.tsx"),
            /<EntityScreen entity="Parts" registry=\{registry\} \/>/,
        );
        assert.equal(humanize("ReorderLevel"), "Reorder level");
        assert.equal(humanize("SKUCode"), "SKU code");

        // Apps made before generated screens get nothing generated.
        fs.rmSync(path.join(appDir, "app", "src", "generated", "runtime.ts"));
        assert.equal(generateReactScreens(appDir), undefined);
    });

    test("logs a dry run as a dry run, not as a healthy app", async () => {
        const engine = new SqlAppsEngine();
        const appDir = path.join(createTempDir(), "dry");
        assert.equal((await engine.create({ name: "dry", targetDir: appDir })).ok, true);
        const result = await engine.run({ appDir, dryRun: true });
        assert.equal(result.ok, true);
        const runLog = fs
            .readdirSync(path.join(appDir, ".sqlapps", "runs"))
            .find((f) => f.endsWith("-run.jsonl"));
        const entry = JSON.parse(
            fs.readFileSync(path.join(appDir, ".sqlapps", "runs", runLog), "utf8").trim(),
        );
        assert.equal(entry.step, "dry-run");
    });

    test("changes and drops tables through migrations", async () => {
        const engine = new SqlAppsEngine();
        const appDir = path.join(createTempDir(), "shop");
        assert.equal((await engine.create({ name: "shop", targetDir: appDir })).ok, true);
        const migrations = () => fs.readdirSync(path.join(appDir, "db", "migrations")).sort();

        const first = await engine.applySchema({
            appDir,
            dryRun: true,
            entities: [
                {
                    name: "Items",
                    columns: [
                        { name: "Name", type: "nvarchar(100)" },
                        { name: "Price", type: "decimal(10,2)", defaultSql: "0" },
                    ],
                    permissions: [{ role: "anonymous", actions: ["read"] }],
                },
                {
                    name: "Orders",
                    columns: [
                        {
                            name: "ItemId",
                            type: "int",
                            references: { table: "Items", column: "Id" },
                        },
                    ],
                },
                { name: "Notes", columns: [{ name: "Text", type: "nvarchar(max)" }] },
            ],
        });
        assert.equal(first.ok, true, first.message);
        const before = migrations();

        // The same tables again: nothing changes, so there is no migration.
        const same = await engine.applySchema({
            appDir,
            dryRun: true,
            entities: [{ name: "Items", columns: [{ name: "Name", type: "NVARCHAR(100)" }] }],
        });
        assert.equal(same.ok, true, same.message);
        assert.match(same.message, /No table changes/);
        assert.deepEqual(migrations(), before);

        const change = await engine.applySchema({
            appDir,
            dryRun: true,
            entities: [
                {
                    name: "Items",
                    columns: [
                        { name: "Name", type: "nvarchar(200)" },
                        { name: "Sku", type: "nvarchar(20)", nullable: true },
                    ],
                    dropColumns: ["Price"],
                },
            ],
            dropEntities: ["Notes"],
        });
        assert.equal(change.ok, true, change.message);
        assert.deepEqual(
            [change.details.created, change.details.altered, change.details.dropped],
            [[], ["Items"], ["Notes"]],
        );
        const sql = fs.readFileSync(
            path.join(appDir, "db", "migrations", change.details.migrationFile),
            "utf8",
        );
        assert.match(
            sql,
            /ALTER TABLE \[dbo\]\.\[Items\] ALTER COLUMN \[Name\] nvarchar\(200\) NOT NULL;/,
        );
        assert.match(sql, /ALTER TABLE \[dbo\]\.\[Items\] ADD \[Sku\] nvarchar\(20\) NULL;/);
        assert.match(
            sql,
            /sys\.default_constraints[\s\S]*ALTER TABLE \[dbo\]\.\[Items\] DROP COLUMN \[Price\];/,
        );
        assert.match(sql, /sys\.foreign_keys[\s\S]*DROP TABLE \[dbo\]\.\[Notes\];/);

        // The API keeps the permissions the request left out, and loses the dropped table.
        const dab = readDabConfig(appDir);
        assert.deepEqual(Object.keys(dab.entities).sort(), ["Items", "Orders"]);
        assert.deepEqual(dab.entities.Items.permissions, [
            { role: "anonymous", actions: ["read"] },
        ]);

        const items = readSchemaSnapshot(appDir).entities.find((e) => e.name === "Items");
        assert.deepEqual(
            items.columns.map((c) => `${c.name} ${c.type}${c.nullable ? " null" : ""}`),
            ["Id int", "Name nvarchar(200)", "Sku nvarchar(20) null"],
        );
        assert.deepEqual([items.migration, items.changedInMigration], [1, 2]);
        assert.equal(
            readSchemaSnapshot(appDir).entities.some((e) => e.name === "Notes"),
            false,
        );
        const generatedSchema = fs.readFileSync(
            path.join(appDir, "app", "src", "generated", "schema.ts"),
            "utf8",
        );
        assert.match(generatedSchema, /Sku/);
        assert.doesNotMatch(generatedSchema, /Price/);

        // Requests that would fail on a table with rows, or lose the key, are refused.
        const refused = [
            [{ name: "Items", columns: [{ name: "Qty", type: "int" }] }, /defaultSql/],
            [{ name: "Items", columns: [{ name: "Id", type: "bigint" }] }, /key or an identity/],
            [{ name: "Items", columns: [], dropColumns: ["Id"] }, /key/],
            [
                {
                    name: "Tags",
                    columns: [{ name: "Label", type: "nvarchar(50)" }],
                    dropColumns: ["X"],
                },
                /new table/,
            ],
        ];
        for (const [entity, reason] of refused) {
            const result = await engine.applySchema({ appDir, dryRun: true, entities: [entity] });
            assert.equal(result.ok, false, entity.name);
            assert.match(result.message, reason);
        }
        assert.equal(
            (
                await engine.applySchema({
                    appDir,
                    dryRun: true,
                    entities: [],
                    dropEntities: ["Nope"],
                })
            ).ok,
            false,
        );
        assert.equal(migrations().length, before.length + 1, "refused requests write no migration");
    });

    test("refuses a redeploy that drops data online unless allowed", async () => {
        const engine = new SqlAppsEngine();
        const appDir = path.join(createTempDir(), "guard");
        assert.equal((await engine.create({ name: "guard", targetDir: appDir })).ok, true);
        const items = {
            name: "Items",
            columns: [
                { name: "Name", type: "nvarchar(50)" },
                { name: "Old", type: "int", nullable: true },
            ],
        };
        assert.equal(
            (await engine.applySchema({ appDir, dryRun: true, entities: [items] })).ok,
            true,
        );
        const config = readSqlAppConfig(appDir);
        config.online = {
            host: "app-service-builder",
            url: "https://guard.example",
            lastDeployedMigration: 1,
        };
        writeSqlAppConfig(appDir, config);
        saveDeployedSchema(appDir, config);
        assert.equal(
            (
                await engine.applySchema({
                    appDir,
                    dryRun: true,
                    entities: [{ name: "Items", columns: [], dropColumns: ["Old"] }],
                })
            ).ok,
            true,
        );
        const refused = await engine.deploy({ appDir, host: "app-service-builder" });
        assert.equal(refused.ok, false);
        assert.equal(refused.step, "data-loss");
        assert.deepEqual(refused.details.dropped, ["Items.Old"]);
        assert.match(refused.fix, /allowDataLoss/);
    });

    test("compares the tables on this machine with the tables online", async () => {
        assert.equal(normalizeSqlType("DATETIME2"), normalizeSqlType("datetime2(7)"));
        assert.equal(normalizeSqlType("decimal"), normalizeSqlType("decimal(18, 0)"));
        assert.equal(normalizeSqlType("nvarchar(MAX)"), "nvarchar(max)");
        assert.equal(normalizeSqlType("rowversion"), "timestamp");
        assert.notEqual(normalizeSqlType("nvarchar(100)"), normalizeSqlType("nvarchar(200)"));
        assert.equal(formatSqlType("nvarchar", 400, 0, 0), "nvarchar(200)");
        assert.equal(formatSqlType("decimal", 9, 10, 2), "decimal(10,2)");
        assert.equal(formatSqlType("datetime2", 8, 27, 7), "datetime2");

        const at = new Date().toISOString();
        const col = (name, type, extra = {}) => ({ name, type, ...extra });
        const online = [
            {
                name: "Items",
                columns: [
                    col("Id", "int", { primaryKey: true }),
                    col("Name", "nvarchar(100)"),
                    col("Price", "decimal(10,2)"),
                ],
                updatedAt: at,
            },
            { name: "Notes", columns: [col("Id", "int", { primaryKey: true })], updatedAt: at },
            {
                name: "Tags",
                columns: [col("Id", "int", { primaryKey: true }), col("When", "datetime2")],
                updatedAt: at,
            },
        ];
        const local = [
            {
                name: "Items",
                columns: [
                    col("Id", "int", { primaryKey: true }),
                    col("Name", "nvarchar(200)"),
                    col("Sku", "nvarchar(20)", { nullable: true }),
                ],
                updatedAt: at,
            },
            {
                name: "Tags",
                columns: [col("Id", "int", { primaryKey: true }), col("When", "datetime2(7)")],
                updatedAt: at,
            },
            { name: "Orders", columns: [col("Id", "int", { primaryKey: true })], updatedAt: at },
        ];
        const changes = compareSchemas(local, online);
        assert.deepEqual(
            changes.map((t) => [
                t.name,
                t.change ?? "same",
                t.columnChanges.map((c) => `${c.change} ${c.name}`),
            ]),
            [
                ["Items", "modified", ["modified Name", "added Sku", "deleted Price"]],
                ["Tags", "same", []],
                ["Orders", "added", []],
                ["Notes", "deleted", []],
            ],
        );

        // A Fabric app: the entity classes on this machine, the classes saved at deploy online.
        const engine = new SqlAppsEngine();
        const appDir = path.join(createTempDir(), "desk");
        assert.equal(
            (await engine.create({ name: "desk", targetDir: appDir, stack: "fabric-rayfin" })).ok,
            true,
        );
        const tickets = {
            name: "Ticket",
            columns: [
                { name: "Title", type: "nvarchar(200)" },
                { name: "Notes", type: "nvarchar(max)", nullable: true },
            ],
        };
        assert.equal((await engine.applySchema({ appDir, entities: [tickets] })).ok, true);
        const beforeDeploy = await getSchemaState(appDir, readSqlAppConfig(appDir));
        assert.equal(beforeDeploy.deployed, false);
        assert.equal(beforeDeploy.localSource, "rayfin");
        assert.ok(
            beforeDeploy.tables.every((t) => t.change === undefined),
            "no marks before a deploy",
        );
        const ticket = beforeDeploy.tables.find((t) => t.name === "Ticket");
        assert.deepEqual(
            ticket.columns.map((c) => `${c.name} ${c.type}${c.nullable ? "?" : ""}`),
            ["id uuid", "Title text(200)", "Notes text?"],
        );

        const config = readSqlAppConfig(appDir);
        config.online = { host: "fabric-rayfin", url: "https://app.example", lastDeployedAt: at };
        writeSqlAppConfig(appDir, config);
        saveDeployedSchema(appDir, config);
        assert.equal(
            (
                await engine.applySchema({
                    appDir,
                    entities: [
                        {
                            ...tickets,
                            columns: [...tickets.columns, { name: "Done", type: "bit" }],
                        },
                        { name: "Agent", columns: [{ name: "Email", type: "nvarchar(320)" }] },
                    ],
                })
            ).ok,
            true,
        );
        const afterChange = await getSchemaState(appDir, readSqlAppConfig(appDir));
        assert.equal(afterChange.deployed, true);
        const marks = Object.fromEntries(
            afterChange.tables.map((t) => [
                t.name,
                [t.change ?? "same", t.columnChanges.map((c) => c.name)],
            ]),
        );
        assert.deepEqual(marks.Ticket, ["modified", ["Done"]]);
        assert.deepEqual(marks.Agent, ["added", []]);

        const dropped = await engine.applySchema({
            appDir,
            entities: [],
            dropEntities: ["Ticket"],
        });
        assert.equal(dropped.ok, true, dropped.message);
        assert.equal(fs.existsSync(path.join(appDir, "rayfin", "data", "Ticket.ts")), false);
        assert.doesNotMatch(
            fs.readFileSync(path.join(appDir, "rayfin", "data", "schema.ts"), "utf8"),
            /Ticket/,
        );
        const afterDrop = await getSchemaState(appDir, readSqlAppConfig(appDir));
        assert.equal(afterDrop.tables.find((t) => t.name === "Ticket").change, "deleted");
    });

    test("lists the tools each app needs and finds them", async () => {
        assert.deepEqual(prerequisitesFor("react-vite", "container-apps"), [
            "node",
            "docker",
            "dotnet",
            "dab",
            "az",
        ]);
        assert.deepEqual(prerequisitesFor("react-vite", "local"), [
            "node",
            "docker",
            "dotnet",
            "dab",
        ]);
        assert.deepEqual(prerequisitesFor("fabric-rayfin", "fabric-rayfin"), ["node", "rayfin"]);
        assert.ok(findOnPath("node"), "node runs these tests, so it is on PATH");
        assert.equal(findOnPath("sqlapps-no-such-tool"), undefined);
        const node = await checkPrerequisite("node");
        assert.equal(node.ok, true);
        assert.match(node.version, /^\d+\.\d+\.\d+$/);
        assert.equal(node.installable, false);
        assert.match(node.link, /^https:/);
    });

    test("supports registering custom swappable stack, target, and agent providers", () => {
        const engine = new SqlAppsEngine();
        assert.ok(engine.registry.getStack("react-vite"));
        assert.ok(engine.registry.getTarget("app-service-builder"));
        assert.ok(engine.registry.getAgent("vscode-copilot"));

        engine.registry.registerAgent({
            id: "custom-agent",
            label: "Custom Agent",
            transport: "cli",
            buildLaunchInstruction: (dir, idea) => `${dir}: ${idea}`,
        });
        assert.equal(
            engine.registry.getAgent("custom-agent").buildLaunchInstruction("/tmp/app", "CRM"),
            "/tmp/app: CRM",
        );
    });
});
