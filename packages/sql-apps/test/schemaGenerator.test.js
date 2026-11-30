/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

const assert = require("node:assert/strict");
const { suite, test } = require("node:test");
const { detectRiskySqlOperations, generateSchemaAndDab } = require("../dist/index.js");

function baseDabConfig() {
    return {
        $schema:
            "https://github.com/Azure/data-api-builder/releases/latest/download/dab.draft.schema.json",
        "data-source": {
            "database-type": "mssql",
            "connection-string": "@env('SQL_CONNECTION_STRING')",
        },
        runtime: {
            rest: { enabled: true, path: "/api" },
            graphql: { enabled: true, path: "/api/graphql" },
            host: {
                mode: "development",
                authentication: { provider: "Simulator" },
            },
        },
        entities: {},
    };
}

suite("schemaGenerator", () => {
    test("generates numbered SQL migration and matching DAB entity with default PK and authenticated role", () => {
        const result = generateSchemaAndDab(
            [
                {
                    name: "Tasks",
                    columns: [
                        { name: "Title", type: "nvarchar(200)" },
                        { name: "IsDone", type: "bit", defaultSql: "0" },
                    ],
                },
            ],
            baseDabConfig(),
            1,
            "initial tasks",
        );

        assert.equal(result.migrationFileName, "0001_initial_tasks.sql");
        assert.equal(result.migrationNumber, 1);
        assert.match(result.sql, /CREATE TABLE \[dbo\]\.\[Tasks\]/);
        assert.match(result.sql, /\[Id\] int IDENTITY\(1,1\) NOT NULL/);
        assert.match(result.sql, /PRIMARY KEY CLUSTERED \(\[Id\]\)/);
        assert.deepEqual(result.exposedEntities, ["Tasks"]);
        assert.deepEqual(result.internalEntities, []);

        const dabEntity = result.dabConfig.entities.Tasks;
        assert.ok(dabEntity);
        assert.equal(dabEntity.source.object, "dbo.Tasks");
        assert.deepEqual(dabEntity.source["key-fields"], ["Id"]);
        assert.deepEqual(dabEntity.permissions, [{ role: "authenticated", actions: ["*"] }]);
    });

    test("omits internal tables from DAB config while still generating SQL", () => {
        const result = generateSchemaAndDab(
            [
                {
                    name: "AuditSecrets",
                    internal: true,
                    columns: [
                        { name: "Id", type: "int", primaryKey: true, identity: true },
                        { name: "Payload", type: "nvarchar(max)" },
                    ],
                },
            ],
            baseDabConfig(),
            2,
            "add audit table",
        );

        assert.match(result.sql, /CREATE TABLE \[dbo\]\.\[AuditSecrets\]/);
        assert.equal(result.dabConfig.entities.AuditSecrets, undefined);
        assert.deepEqual(result.exposedEntities, []);
        assert.deepEqual(result.internalEntities, ["AuditSecrets"]);
    });

    test("rejects unsafe SQL identifiers and types", () => {
        assert.throws(
            () =>
                generateSchemaAndDab(
                    [
                        {
                            name: "Bad;DROP TABLE Users",
                            columns: [{ name: "Title", type: "nvarchar(100)" }],
                        },
                    ],
                    baseDabConfig(),
                    1,
                ),
            /Invalid entity name/,
        );

        assert.throws(
            () =>
                generateSchemaAndDab(
                    [
                        {
                            name: "Items",
                            columns: [{ name: "Title", type: "nvarchar(100); DROP TABLE x" }],
                        },
                    ],
                    baseDabConfig(),
                    1,
                ),
            /Invalid SQL type/,
        );
    });

    test("detects risky SQL migration operations", () => {
        const risks = detectRiskySqlOperations(
            "ALTER TABLE dbo.Items DROP COLUMN Notes;\nALTER TABLE dbo.Items ALTER COLUMN Price decimal(8,2);",
        );
        assert.ok(risks.includes("DROP COLUMN"));
        assert.ok(risks.includes("ALTER COLUMN (possible type narrowing)"));
    });
});
