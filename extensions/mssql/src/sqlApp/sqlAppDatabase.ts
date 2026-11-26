/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// The project's local Azure SQL Database container: start it with the extension's existing
// provisioning commands, then create the app database and a least-privilege app user through
// sqlcmd inside the container. Passwords travel only in environment variables, never in
// command arguments or logs.

import {
    AzureSqlContainerForm,
    AzureSqlContainerProvisioningStep,
    ContainerEngine,
    ContainerEnginePrerequisite,
} from "../sharedInterfaces/azureSqlDatabase";
import {
    checkContainerEnginePrerequisite,
    getAzureSqlContainerProvisioningCommand,
    waitForAzureSqlContainer,
} from "../deployment/azureSqlHelpers";
import {
    ContainerEngineCommand,
    executeContainerEngineCommand,
    getContainerEngineExecutable,
    getContainerLifecycleCommand,
    inspectContainer,
    startContainer,
} from "../docker/containerEngine";
import { appDatabaseName, appUserName, EngineProbe } from "./sqlAppModel";
import { getErrorMessage } from "../utils/utils";

export type Execute = typeof executeContainerEngineCommand;
export type Log = (line: string) => void;

const sqlcmdPath = "/opt/mssql-tools18/bin/sqlcmd";
const appPasswordVariable = "SQLAPP_APP_PASSWORD";

export class SqlAppDatabaseError extends Error {
    constructor(
        message: string,
        public readonly detail?: string,
    ) {
        super(message);
    }
}

/** Replaces every secret in a text with asterisks. */
export function redact(text: string, secrets: (string | undefined)[]): string {
    let result = text;
    for (const secret of secrets
        .filter((s): s is string => !!s)
        .sort((a, b) => b.length - a.length)) {
        result = result.split(secret).join("******");
    }
    return result;
}

/** Docker and Podman: installed, and running. */
export async function probeEngines(
    check: typeof checkContainerEnginePrerequisite = checkContainerEnginePrerequisite,
): Promise<EngineProbe[]> {
    const engines: ("docker" | "podman")[] = ["docker", "podman"];
    return Promise.all(
        engines.map(async (engine) => {
            const id = engine === "docker" ? ContainerEngine.Docker : ContainerEngine.Podman;
            const installed = (await check(id, ContainerEnginePrerequisite.Installation)).success;
            const running = installed
                ? (await check(id, ContainerEnginePrerequisite.Running)).success
                : false;
            return { engine, installed, running };
        }),
    );
}

export function engineFromProbe(probe: EngineProbe): ContainerEngine {
    return probe.engine === "docker" ? ContainerEngine.Docker : ContainerEngine.Podman;
}

function containerForm(
    containerName: string,
    port: number,
    saPassword: string,
): AzureSqlContainerForm {
    return {
        password: saPassword,
        savePassword: false,
        profileName: containerName,
        groupId: "",
        containerName,
        port: String(port),
        hostname: "",
        acceptEula: true,
    };
}

export async function containerExists(
    engine: ContainerEngine,
    containerName: string,
    execute: Execute = executeContainerEngineCommand,
): Promise<boolean> {
    try {
        await execute(getContainerLifecycleCommand(engine, "inspect", containerName), 30_000);
        return true;
    } catch {
        return false;
    }
}

/** A container name not used by any container yet: base, base-2, ... */
export async function freeContainerName(
    engine: ContainerEngine,
    base: string,
    execute: Execute = executeContainerEngineCommand,
): Promise<string> {
    let candidate = base;
    for (let i = 2; i < 50 && (await containerExists(engine, candidate, execute)); i++) {
        candidate = `${base}-${i}`;
    }
    return candidate;
}

export async function removeContainer(
    engine: ContainerEngine,
    containerName: string,
    execute: Execute = executeContainerEngineCommand,
): Promise<void> {
    await execute(getContainerLifecycleCommand(engine, "delete", containerName), 60_000);
}

/**
 * Pulls the Azure SQL Database image (skipped when offline and the image is already present),
 * creates the container on the port, and waits until SQL answers.
 */
export async function provisionContainer(
    engine: ContainerEngine,
    containerName: string,
    port: number,
    saPassword: string,
    log: Log,
    signal?: AbortSignal,
    execute: Execute = executeContainerEngineCommand,
): Promise<void> {
    const form = containerForm(containerName, port, saPassword);
    const pull = getAzureSqlContainerProvisioningCommand(
        engine,
        AzureSqlContainerProvisioningStep.PullImage,
        form,
    );
    log(`> ${pull.executable} ${pull.args.join(" ")}`);
    try {
        await execute(pull, 900_000, signal);
    } catch (error) {
        const image = pull.args[pull.args.length - 1];
        log(redact(getErrorMessage(error), [saPassword]));
        try {
            await execute(
                { executable: pull.executable, args: ["image", "inspect", image] },
                30_000,
                signal,
            );
            log("The image is already on this machine; continuing.");
        } catch {
            throw new SqlAppDatabaseError("pull", redact(getErrorMessage(error), [saPassword]));
        }
    }

    const create = getAzureSqlContainerProvisioningCommand(
        engine,
        AzureSqlContainerProvisioningStep.CreateContainer,
        form,
    );
    // The SA password is passed through the MSSQL_SA_PASSWORD environment variable.
    log(`> ${create.executable} ${create.args.join(" ")}`);
    try {
        const result = await execute(create, 120_000, signal);
        log(result.stdout.trim());
    } catch (error) {
        throw new SqlAppDatabaseError("create", redact(getErrorMessage(error), [saPassword]));
    }

    log("Waiting for the database to accept connections.");
    const ready = await waitForAzureSqlContainer(engine, form, signal, execute);
    if (!ready.success) {
        throw new SqlAppDatabaseError(
            "notReady",
            redact(ready.fullErrorText ?? ready.error ?? "", [saPassword]),
        );
    }
}

/** sqlcmd inside the container. Passwords go in environment variables only. */
export function sqlcmdCommand(
    engine: ContainerEngine,
    containerName: string,
    login: { user: string; password: string },
    query: string,
    opts: { database?: string; env?: Record<string, string>; quiet?: boolean } = {},
): ContainerEngineCommand {
    const passEnv = Object.keys(opts.env ?? {}).flatMap((name) => ["--env", name]);
    return {
        executable: getContainerEngineExecutable(engine),
        args: [
            "exec",
            "--env",
            "SQLCMDPASSWORD",
            ...passEnv,
            containerName,
            sqlcmdPath,
            "-S",
            "localhost",
            "-U",
            login.user,
            "-C",
            "-b",
            "-l",
            "10",
            "-t",
            "60",
            ...(opts.database ? ["-d", opts.database] : []),
            ...(opts.quiet ? ["-h", "-1", "-W"] : []),
            "-Q",
            query,
        ],
        env: { SQLCMDPASSWORD: login.password, ...(opts.env ?? {}) },
    };
}

/** The T-SQL for the app login and user. The password comes from a sqlcmd variable. */
export const createLoginSql =
    `IF NOT EXISTS (SELECT 1 FROM sys.sql_logins WHERE name = N'${appUserName}') ` +
    `CREATE LOGIN [${appUserName}] WITH PASSWORD = N'$(${appPasswordVariable})' ` +
    `ELSE ALTER LOGIN [${appUserName}] WITH PASSWORD = N'$(${appPasswordVariable})';`;

export const createUserSql =
    `IF NOT EXISTS (SELECT 1 FROM sys.database_principals WHERE name = N'${appUserName}') ` +
    `CREATE USER [${appUserName}] FOR LOGIN [${appUserName}]; ` +
    `ALTER ROLE db_ddladmin ADD MEMBER [${appUserName}]; ` +
    `ALTER ROLE db_datareader ADD MEMBER [${appUserName}]; ` +
    `ALTER ROLE db_datawriter ADD MEMBER [${appUserName}];`;

async function delay(ms: number, signal?: AbortSignal): Promise<void> {
    await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, ms);
        signal?.addEventListener("abort", () => {
            clearTimeout(timer);
            resolve();
        });
    });
}

/**
 * Creates database appdb, a login and user app_user with db_ddladmin, db_datareader and
 * db_datawriter on it, and confirms app_user can sign in. Safe to run again.
 */
export async function createAppDatabase(
    engine: ContainerEngine,
    containerName: string,
    saPassword: string,
    appPassword: string,
    log: Log,
    signal?: AbortSignal,
    execute: Execute = executeContainerEngineCommand,
): Promise<void> {
    const sa = { user: "sa", password: saPassword };
    const secrets = [saPassword, appPassword];
    const run = async (label: string, command: ContainerEngineCommand, timeout = 90_000) => {
        log(`> sqlcmd: ${label}`);
        try {
            return await execute(command, timeout, signal);
        } catch (error) {
            throw new SqlAppDatabaseError(label, redact(getErrorMessage(error), secrets));
        }
    };

    const exists = await run(
        "check for appdb",
        sqlcmdCommand(
            engine,
            containerName,
            sa,
            `SET NOCOUNT ON; SELECT CASE WHEN DB_ID(N'${appDatabaseName}') IS NULL THEN 0 ELSE 1 END;`,
            { quiet: true },
        ),
    );
    if (exists.stdout.trim() !== "1") {
        // CREATE DATABASE stays alone in its batch, as Azure SQL Database requires.
        await run(
            `create database ${appDatabaseName}`,
            sqlcmdCommand(engine, containerName, sa, `CREATE DATABASE [${appDatabaseName}];`),
            180_000,
        );
    }

    // A new database can take a moment to come online.
    const deadline = Date.now() + 120_000;
    for (;;) {
        try {
            await execute(
                sqlcmdCommand(engine, containerName, sa, "SELECT 1;", {
                    database: appDatabaseName,
                }),
                30_000,
                signal,
            );
            break;
        } catch (error) {
            if (Date.now() > deadline || signal?.aborted) {
                throw new SqlAppDatabaseError(
                    "appdb not online",
                    redact(getErrorMessage(error), secrets),
                );
            }
            await delay(2_000, signal);
        }
    }

    await run(
        `create login ${appUserName}`,
        sqlcmdCommand(engine, containerName, sa, createLoginSql, {
            env: { [appPasswordVariable]: appPassword },
        }),
    );
    await run(
        `create user ${appUserName} in ${appDatabaseName}`,
        sqlcmdCommand(engine, containerName, sa, createUserSql, { database: appDatabaseName }),
    );
    await run(
        `sign in as ${appUserName}`,
        sqlcmdCommand(
            engine,
            containerName,
            { user: appUserName, password: appPassword },
            "SELECT 1;",
            { database: appDatabaseName },
        ),
    );
    log(`Database ${appDatabaseName} and user ${appUserName} are ready.`);
}

/**
 * Runs a query as sa without knowing the password: the container keeps it in MSSQL_SA_PASSWORD,
 * the same way the extension's start command checks readiness.
 */
function saShellCommand(
    engine: ContainerEngine,
    containerName: string,
    database: string,
    query: string,
): ContainerEngineCommand {
    if (/["$`\\]/.test(query)) {
        throw new Error("Unsupported characters in query");
    }
    return {
        executable: getContainerEngineExecutable(engine),
        args: [
            "exec",
            containerName,
            "/bin/sh",
            "-c",
            `SQLCMDPASSWORD="$MSSQL_SA_PASSWORD" ${sqlcmdPath} -S localhost -U sa -C -b -l 5 -t 15 -d ${database} -h -1 -W -Q "${query}"`,
        ],
    };
}

/** User tables in the app database, by name. */
export async function queryTables(
    engine: ContainerEngine,
    containerName: string,
    database = appDatabaseName,
    execute: Execute = executeContainerEngineCommand,
): Promise<string[]> {
    if (!/^[A-Za-z0-9_]+$/.test(database)) {
        return [];
    }
    const result = await execute(
        saShellCommand(
            engine,
            containerName,
            database,
            "SET NOCOUNT ON; SELECT name FROM sys.tables WHERE is_ms_shipped = 0 ORDER BY name;",
        ),
        30_000,
    );
    return result.stdout
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line && !/^\(\d+ rows? affected\)$/.test(line));
}

export type ContainerState = "running" | "stopped" | "missing" | "error";

export async function containerState(
    engine: ContainerEngine,
    containerName: string,
    execute: Execute = executeContainerEngineCommand,
): Promise<ContainerState> {
    try {
        return (await inspectContainer(engine, containerName, undefined, execute))
            ? "running"
            : "stopped";
    } catch (error) {
        return /no such|not found|no container/i.test(getErrorMessage(error)) ? "missing" : "error";
    }
}

export async function startProjectContainer(
    engine: ContainerEngine,
    containerName: string,
    execute: Execute = executeContainerEngineCommand,
): Promise<void> {
    await startContainer(engine, containerName, undefined, execute);
}

/** Parses an engine id stored in a run record. */
export function parseEngine(value: unknown): ContainerEngine | undefined {
    return Object.values(ContainerEngine).find((engine) => engine === value);
}
