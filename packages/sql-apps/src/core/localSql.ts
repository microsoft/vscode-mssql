/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { execFile, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import * as fs from "node:fs";
import * as net from "node:net";
import * as os from "node:os";
import * as path from "node:path";
import { promisify } from "node:util";
import { listMigrations } from "./projectStore";

const execFileAsync = promisify(execFile);

export const LOCAL_SQL_CONTAINER_NAME = "sqlapps-local-sql";
export const LOCAL_SQL_IMAGE = "mcr.microsoft.com/mssql/server:2025-latest";

function checkPortFree(port: number): Promise<boolean> {
    return new Promise((resolve) => {
        const srv = net.createServer();
        srv.once("error", () => resolve(false));
        srv.once("listening", () => {
            srv.close(() => resolve(true));
        });
        srv.listen(port, "127.0.0.1");
    });
}

async function pickFreeSqlPort(preferred: number): Promise<number> {
    for (let p = preferred; p < preferred + 50; p++) {
        if (await checkPortFree(p)) {
            return p;
        }
    }
    return preferred;
}

interface LocalSqlCredentials {
    saPassword: string;
    port: number;
    image: string;
}

function getLocalSqlCredPath(): string {
    return path.join(os.homedir(), ".sqlapps", "local-sql.json");
}

function generateStrongPassword(): string {
    return `SqlA!${randomBytes(12).toString("base64url")}9z`;
}

export function getOrCreateLocalSqlCredentials(preferredPort = 1433): LocalSqlCredentials {
    const credPath = getLocalSqlCredPath();
    if (fs.existsSync(credPath)) {
        try {
            const parsed = JSON.parse(fs.readFileSync(credPath, "utf8")) as LocalSqlCredentials;
            if (parsed.saPassword && parsed.port) {
                return parsed;
            }
        } catch {
            // Re-create if corrupted
        }
    }
    const creds: LocalSqlCredentials = {
        saPassword: process.env.SQLAPPS_LOCAL_SA_PASSWORD || generateStrongPassword(),
        port: preferredPort,
        image: process.env.SQLAPPS_LOCAL_SQL_IMAGE || LOCAL_SQL_IMAGE,
    };
    fs.mkdirSync(path.dirname(credPath), { recursive: true });
    fs.writeFileSync(credPath, `${JSON.stringify(creds, undefined, 2)}\n`, {
        encoding: "utf8",
        mode: 0o600,
    });
    return creds;
}

export function buildLocalSqlConnectionString(
    databaseName: string,
    creds: LocalSqlCredentials,
): string {
    return `Server=127.0.0.1,${creds.port};Database=${databaseName};User Id=sa;Password=${creds.saPassword};TrustServerCertificate=True;Encrypt=False;`;
}

async function runDocker(
    args: string[],
    timeoutMs = 60000,
): Promise<{ stdout: string; stderr: string }> {
    const { stdout, stderr } = await execFileAsync("docker", args, {
        timeout: timeoutMs,
        maxBuffer: 10 * 1024 * 1024,
    });
    return { stdout: stdout.trim(), stderr: stderr.trim() };
}

export async function isLocalSqlContainerRunning(): Promise<boolean> {
    try {
        const { stdout } = await runDocker(
            ["inspect", "-f", "{{.State.Running}}", LOCAL_SQL_CONTAINER_NAME],
            10000,
        );
        return stdout === "true";
    } catch {
        return false;
    }
}

async function execSqlInContainer(
    creds: LocalSqlCredentials,
    database: string,
    sqlText: string,
): Promise<string> {
    return new Promise((resolve, reject) => {
        const proc = spawn(
            "docker",
            [
                "exec",
                "-i",
                "-e",
                `SQLCMDPASSWORD=${creds.saPassword}`,
                LOCAL_SQL_CONTAINER_NAME,
                "/opt/mssql-tools18/bin/sqlcmd",
                "-S",
                "127.0.0.1,1433",
                "-U",
                "sa",
                "-d",
                database,
                "-C",
                "-b",
                "-h",
                "-1",
                "-W",
            ],
            { stdio: ["pipe", "pipe", "pipe"] },
        );

        let stdout = "";
        let stderr = "";
        proc.stdout.on("data", (chunk: Buffer) => {
            stdout += chunk.toString("utf8");
        });
        proc.stderr.on("data", (chunk: Buffer) => {
            stderr += chunk.toString("utf8");
        });
        proc.on("error", reject);
        proc.on("close", (code) => {
            if (code === 0) {
                resolve(stdout.trim());
            } else {
                reject(new Error(`sqlcmd exited with code ${code}: ${(stderr || stdout).trim()}`));
            }
        });
        proc.stdin.write(sqlText);
        proc.stdin.end();
    });
}

async function waitForLocalSqlReady(creds: LocalSqlCredentials, timeoutMs = 60000): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    let lastError = "";
    while (Date.now() < deadline) {
        try {
            await execSqlInContainer(creds, "master", "SELECT 1;\nGO\n");
            return;
        } catch (err) {
            lastError = err instanceof Error ? err.message : String(err);
            await new Promise((r) => setTimeout(r, 1500));
        }
    }
    throw new Error(`Local SQL container did not become ready within ${timeoutMs}ms: ${lastError}`);
}

export async function ensureLocalSqlContainer(preferredPort = 1433): Promise<LocalSqlCredentials> {
    const creds = getOrCreateLocalSqlCredentials(preferredPort);

    let exists = false;
    let running = false;
    try {
        const { stdout } = await runDocker(
            ["inspect", "-f", "{{.State.Running}}", LOCAL_SQL_CONTAINER_NAME],
            10000,
        );
        exists = true;
        running = stdout === "true";
    } catch {
        exists = false;
    }

    if (!exists) {
        const freePort = await pickFreeSqlPort(creds.port);
        if (freePort !== creds.port) {
            creds.port = freePort;
            fs.writeFileSync(getLocalSqlCredPath(), `${JSON.stringify(creds, undefined, 2)}\n`, {
                encoding: "utf8",
                mode: 0o600,
            });
        }
        await runDocker(
            [
                "run",
                "-d",
                "--name",
                LOCAL_SQL_CONTAINER_NAME,
                "-e",
                "ACCEPT_EULA=Y",
                "-e",
                `SA_PASSWORD=${creds.saPassword}`,
                "-e",
                `MSSQL_SA_PASSWORD=${creds.saPassword}`,
                "-p",
                `${creds.port}:1433`,
                creds.image,
            ],
            180000,
        );
    } else if (!running) {
        try {
            await runDocker(["start", LOCAL_SQL_CONTAINER_NAME], 30000);
        } catch {
            // Container was created with an occupied port; remove and recreate on a free port
            await runDocker(["rm", "-f", LOCAL_SQL_CONTAINER_NAME], 15000).catch(() => undefined);
            creds.port = await pickFreeSqlPort(creds.port + 1);
            fs.writeFileSync(getLocalSqlCredPath(), `${JSON.stringify(creds, undefined, 2)}\n`, {
                encoding: "utf8",
                mode: 0o600,
            });
            await runDocker(
                [
                    "run",
                    "-d",
                    "--name",
                    LOCAL_SQL_CONTAINER_NAME,
                    "-e",
                    "ACCEPT_EULA=Y",
                    "-e",
                    `MSSQL_SA_PASSWORD=${creds.saPassword}`,
                    "-p",
                    `${creds.port}:1433`,
                    creds.image,
                ],
                180000,
            );
        }
    }

    await waitForLocalSqlReady(creds);
    return creds;
}

export async function ensureLocalAppDatabase(
    databaseName: string,
    creds: LocalSqlCredentials,
): Promise<void> {
    const safeDb = databaseName.replace(/\]/g, "]]");
    const createDbSql = `IF DB_ID(N'${databaseName.replace(/'/g, "''")}') IS NULL CREATE DATABASE [${safeDb}];\nGO\n`;
    await execSqlInContainer(creds, "master", createDbSql);

    const ensureTrackingSql = [
        "IF OBJECT_ID(N'dbo.__sqlapps_migrations', N'U') IS NULL",
        "BEGIN",
        "    CREATE TABLE [dbo].[__sqlapps_migrations] (",
        "        [MigrationNumber] int NOT NULL PRIMARY KEY,",
        "        [FileName] nvarchar(260) NOT NULL,",
        "        [AppliedAtUtc] datetime2 NOT NULL DEFAULT (SYSUTCDATETIME())",
        "    );",
        "END;",
        "GO",
    ].join("\n");
    await execSqlInContainer(creds, databaseName, ensureTrackingSql);
}

export async function applyPendingLocalMigrations(
    appDir: string,
    databaseName: string,
    creds: LocalSqlCredentials,
): Promise<{ applied: string[]; skipped: string[] }> {
    await ensureLocalAppDatabase(databaseName, creds);

    const migrations = listMigrations(appDir);
    if (migrations.length === 0) {
        return { applied: [], skipped: [] };
    }

    const appliedRaw = await execSqlInContainer(
        creds,
        databaseName,
        "SET NOCOUNT ON; SELECT MigrationNumber FROM dbo.__sqlapps_migrations ORDER BY MigrationNumber;\nGO\n",
    );
    const appliedSet = new Set(
        appliedRaw
            .split(/\r?\n/)
            .map((line) => Number.parseInt(line.trim(), 10))
            .filter((n) => Number.isFinite(n)),
    );

    const applied: string[] = [];
    const skipped: string[] = [];

    for (const migration of migrations) {
        if (appliedSet.has(migration.number)) {
            skipped.push(migration.fileName);
            continue;
        }
        const sqlContent = fs.readFileSync(migration.filePath, "utf8");
        const safeFileName = migration.fileName.replace(/'/g, "''");
        const batch = [
            sqlContent,
            "",
            "GO",
            `INSERT INTO [dbo].[__sqlapps_migrations] ([MigrationNumber], [FileName]) VALUES (${migration.number}, N'${safeFileName}');`,
            "GO",
        ].join("\n");
        await execSqlInContainer(creds, databaseName, batch);
        applied.push(migration.fileName);
    }

    return { applied, skipped };
}
