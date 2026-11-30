/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { afterEach, suite, test } = require("node:test");
const { SqlAppsEngine } = require("../dist/index.js");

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
