/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// End-to-end check of the local database part of the build pipeline against a real container
// engine. Skipped unless SQLAPP_E2E=1 (it pulls the Azure SQL Database image and starts a
// container). SQLAPP_E2E_ROOT sets the parent folder; SQLAPP_E2E_KEEP=1 keeps the container.

import { expect } from "chai";
import * as fs from "fs/promises";
import * as os from "os";
import * as path from "path";
import { catalogSnapshot } from "../../../src/sharedInterfaces/sqlApp/catalog.generated";
import sqlAppCore from "../../../src/sharedInterfaces/sqlApp/sqlAppCore";
import { BuildPipeline } from "../../../src/sqlApp/sqlAppPipeline";
import { choosePort } from "../../../src/sqlApp/sqlAppReadyCheck";
import {
    containerState,
    parseEngine,
    queryTables,
    removeContainer,
    sqlcmdCommand,
} from "../../../src/sqlApp/sqlAppDatabase";
import { executeContainerEngineCommand } from "../../../src/docker/containerEngine";
import * as dockerUtils from "../../../src/docker/dockerUtils";

const enabled = process.env.SQLAPP_E2E === "1";

(enabled ? suite : suite.skip)("SQL app e2e: local database", function () {
    this.timeout(30 * 60_000);

    test("creates the container, appdb and app_user, and writes .env and the record", async () => {
        const catalog = catalogSnapshot;
        const item = sqlAppCore.getItem(catalog, "crm-lite")!;
        const root = process.env.SQLAPP_E2E_ROOT || os.tmpdir();
        const folder = path.join(root, `sqlapp-e2e-${Date.now()}`);
        const logLines: string[] = [];
        const port = await choosePort({
            isPortFree: (p) => dockerUtils.isHostPortAvailable(p),
            findFreePort: (p) => dockerUtils.findAvailablePortWithoutDocker(p),
        });
        const pipeline = new BuildPipeline(
            {
                catalog,
                target: { kind: "template", templateId: item.id },
                item,
                options: sqlAppCore.normalizeOptions(catalog, item, { businessName: "Northwind" }),
                folderPath: folder,
                port,
            },
            {
                log: (line) => logLines.push(line),
                readBrief: async (briefPath) => {
                    try {
                        return await fs.readFile(
                            path.join(
                                __dirname,
                                "..",
                                "..",
                                "..",
                                "..",
                                "media",
                                "sqlApp",
                                "briefs",
                                briefPath.replace(/\//g, "__"),
                            ),
                            "utf8",
                        );
                    } catch {
                        return undefined;
                    }
                },
                isPortFree: (p) => dockerUtils.isHostPortAvailable(p),
                findFreePort: (p) => dockerUtils.findAvailablePortWithoutDocker(p),
                saveContainerProfile: async () => "e2e-profile",
                readConnectionForEnv: async () => undefined,
                saveResume: async () => undefined,
                openFolder: async () => undefined,
            },
            () => undefined,
        );
        const status = await pipeline.run();
        await fs.writeFile(path.join(root, "sqlapp-e2e-log.txt"), logLines.join("\n"), "utf8");
        expect(status, logLines.join("\n")).to.equal("done");

        const record = JSON.parse(
            await fs.readFile(path.join(folder, ".azuresql", "quickstart.json"), "utf8"),
        );
        const env = await fs.readFile(path.join(folder, ".env"), "utf8");
        const appPassword = /DB_PASSWORD=(.*)/.exec(env)![1];
        const engine = parseEngine(record.database.engine)!;
        const containerName = record.database.containerName as string;

        try {
            expect(await containerState(engine, containerName)).to.equal("running");
            expect(record.database.port).to.equal(pipeline.port);
            expect(env).to.contain(`DB_PORT=${pipeline.port}`);

            // Sign in as app_user with the password from .env and check its roles on appdb.
            const roles = await executeContainerEngineCommand(
                sqlcmdCommand(
                    engine,
                    containerName,
                    { user: "app_user", password: appPassword },
                    "SET NOCOUNT ON; SELECT DB_NAME(), IS_ROLEMEMBER('db_ddladmin'), IS_ROLEMEMBER('db_datareader'), IS_ROLEMEMBER('db_datawriter'), IS_SRVROLEMEMBER('sysadmin');",
                    { database: "appdb", quiet: true },
                ),
                60_000,
            );
            const [db, ddl, reader, writer, sysadmin] = roles.stdout.trim().split(/\s+/);
            expect([db, ddl, reader, writer, sysadmin]).to.deep.equal([
                "appdb",
                "1",
                "1",
                "1",
                "0",
            ]);

            // app_user can create a table, and the project page finds it.
            await executeContainerEngineCommand(
                sqlcmdCommand(
                    engine,
                    containerName,
                    { user: "app_user", password: appPassword },
                    "CREATE TABLE dbo.Contacts (Id int IDENTITY PRIMARY KEY, Name nvarchar(100) NOT NULL);",
                    { database: "appdb" },
                ),
                60_000,
            );
            expect(await queryTables(engine, containerName)).to.deep.equal(["Contacts"]);

            await fs.writeFile(
                path.join(root, "sqlapp-e2e-result.json"),
                JSON.stringify(
                    {
                        folder,
                        containerName,
                        engine,
                        port: pipeline.port,
                        roles: { db, ddl, reader, writer, sysadmin },
                        files: await fs.readdir(folder),
                    },
                    undefined,
                    2,
                ),
                "utf8",
            );
        } finally {
            if (process.env.SQLAPP_E2E_KEEP !== "1") {
                await removeContainer(engine, containerName).catch(() => undefined);
                await fs.rm(folder, { recursive: true, force: true });
            }
        }
    });
});
