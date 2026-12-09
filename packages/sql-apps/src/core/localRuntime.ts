/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { execFile, execFileSync, spawn } from "node:child_process";
import * as fs from "node:fs";
import * as http from "node:http";
import * as net from "node:net";
import * as path from "node:path";
import { promisify } from "node:util";
import type { StackProvider } from "../providers/interfaces";
import type { AppPart, ProcessState, SqlAppConfig } from "../types";
import {
    applyPendingLocalMigrations,
    buildLocalSqlConnectionString,
    ensureLocalSqlContainer,
} from "./localSql";
import { DAB_CONFIG_REL_PATH } from "./projectStore";

const execFileAsync = promisify(execFile);

interface LocalRuntimeState {
    dabPid?: number;
    uiPid?: number;
    proxyPid?: number;
    dabPort?: number;
    uiPort?: number;
    sqlPort?: number;
    startedAt?: string;
}

function getStateFilePath(appDir: string): string {
    return path.join(appDir, ".sqlapps", "local-state.json");
}

function getPartLogFilePath(appDir: string, part: AppPart): string {
    return path.join(appDir, ".sqlapps", "logs", `${part}.log`);
}

function readLocalState(appDir: string): LocalRuntimeState {
    const filePath = getStateFilePath(appDir);
    if (!fs.existsSync(filePath)) {
        return {};
    }
    try {
        return JSON.parse(fs.readFileSync(filePath, "utf8")) as LocalRuntimeState;
    } catch {
        return {};
    }
}

function writeLocalState(appDir: string, state: LocalRuntimeState): void {
    const filePath = getStateFilePath(appDir);
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, `${JSON.stringify(state, undefined, 2)}\n`, "utf8");
}

export function isProcessAlive(pid?: number): boolean {
    if (!pid || pid <= 0) {
        return false;
    }
    try {
        process.kill(pid, 0);
        return true;
    } catch {
        return false;
    }
}

export async function isPortInUse(port: number): Promise<boolean> {
    return new Promise((resolve) => {
        const socket = new net.Socket();
        socket.setTimeout(500);
        socket.once("connect", () => {
            socket.destroy();
            resolve(true);
        });
        socket.once("timeout", () => {
            socket.destroy();
            resolve(false);
        });
        socket.once("error", () => {
            socket.destroy();
            resolve(false);
        });
        socket.connect(port, "127.0.0.1");
    });
}

export async function findAvailablePort(preferredPort: number, maxOffset = 20): Promise<number> {
    for (let offset = 0; offset <= maxOffset; offset++) {
        const candidate = preferredPort + offset;
        const inUse = await isPortInUse(candidate);
        if (!inUse) {
            return candidate;
        }
    }
    throw new Error(
        `No available port found in range ${preferredPort}-${preferredPort + maxOffset}.`,
    );
}

/**
 * The local UI's URL for health checks. Vite listens on `localhost`, which is ::1 only on some
 * Linux machines (dev containers, Codespaces), so the check must not use 127.0.0.1; Node tries
 * both address families for `localhost`.
 */
export function localUiUrl(port: number): string {
    return `http://localhost:${port}`;
}

export async function checkHttpHealth(url: string, timeoutMs = 2000): Promise<boolean> {
    return new Promise((resolve) => {
        const req = http.get(url, { timeout: timeoutMs }, (res) => {
            res.resume();
            resolve((res.statusCode ?? 500) < 500);
        });
        req.on("error", () => resolve(false));
        req.on("timeout", () => {
            req.destroy();
            resolve(false);
        });
    });
}

async function waitForHealth(
    checkFn: () => Promise<boolean>,
    timeoutMs: number,
    intervalMs = 500,
): Promise<boolean> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        if (await checkFn()) {
            return true;
        }
        await new Promise((r) => setTimeout(r, intervalMs));
    }
    return false;
}

/** True when `command` resolves on PATH, without running it (some CLIs take seconds to start). */
export async function isCommandOnPath(command: string): Promise<boolean> {
    try {
        await execFileAsync(process.platform === "win32" ? "where" : "which", [command], {
            timeout: 5000,
        });
        return true;
    } catch {
        return false;
    }
}

export async function checkCommandAvailable(command: string, args: string[]): Promise<boolean> {
    try {
        await execFileAsync(command, args, {
            shell: process.platform === "win32",
            timeout: 5000,
        });
        return true;
    } catch {
        return false;
    }
}

export function readTailLines(appDir: string, part: AppPart, lineCount = 50): string[] {
    const logPath = getPartLogFilePath(appDir, part);
    if (!fs.existsSync(logPath)) {
        return [];
    }
    const content = fs.readFileSync(logPath, "utf8");
    const lines = content.split(/\r?\n/).filter((l) => l.length > 0);
    return lines.slice(-lineCount);
}

export async function getLocalProcessStatus(
    appDir: string,
    config: SqlAppConfig,
): Promise<{ db: ProcessState; api: ProcessState; ui: ProcessState }> {
    const state = readLocalState(appDir);
    const sqlPort = state.sqlPort ?? config.ports.sql;
    const dabPort = state.dabPort ?? config.ports.dab;
    const uiPort = state.uiPort ?? config.ports.ui;

    const [sqlListening, dabHealthy, uiHealthy] = await Promise.all([
        isPortInUse(sqlPort),
        checkHttpHealth(`http://127.0.0.1:${dabPort}/health`),
        checkHttpHealth(localUiUrl(uiPort)),
    ]);

    // Apps share default ports (5173, 5000): a port that answers is this app only while the
    // process this app started is alive. Otherwise another app's server would count.
    const dabAlive = isProcessAlive(state.dabPid);
    const uiAlive = isProcessAlive(state.uiPid);
    return {
        db: {
            running: sqlListening,
            port: sqlPort,
            healthy: sqlListening,
        },
        api: {
            running: dabAlive,
            pid: dabAlive ? state.dabPid : undefined,
            port: dabPort,
            url: `http://127.0.0.1:${dabPort}/api`,
            healthy: dabAlive && dabHealthy,
        },
        ui: {
            running: uiAlive,
            pid: uiAlive ? state.uiPid : undefined,
            port: uiPort,
            url: `http://localhost:${uiPort}`,
            healthy: uiAlive && uiHealthy,
        },
    };
}

async function ensureStackInstalled(appDir: string, stack: StackProvider): Promise<void> {
    const installCmd = stack.getInstallCommand();
    const cwd = path.join(appDir, installCmd.cwdSubdir);
    if (fs.existsSync(path.join(cwd, "node_modules"))) {
        return;
    }
    await execFileAsync(installCmd.command, installCmd.args, {
        cwd,
        shell: process.platform === "win32",
        timeout: 180000,
        maxBuffer: 10 * 1024 * 1024,
    });
}

/**
 * Type-checks the UI with its own TypeScript. Returns the compiler's output when there are errors,
 * and undefined when the types are correct or TypeScript is not installed.
 */
async function typeCheckUi(uiDir: string): Promise<string[] | undefined> {
    const tsc = path.join(uiDir, "node_modules", "typescript", "bin", "tsc");
    if (!fs.existsSync(tsc) || !fs.existsSync(path.join(uiDir, "tsconfig.json"))) {
        return undefined;
    }
    try {
        await execFileAsync("node", [tsc, "--noEmit", "-p", uiDir], {
            cwd: uiDir,
            timeout: 120000,
            maxBuffer: 10 * 1024 * 1024,
            windowsHide: true,
        });
        return undefined;
    } catch (err) {
        const { stdout, stderr } = err as { stdout?: string; stderr?: string };
        const lines = `${stdout ?? ""}\n${stderr ?? ""}`
            .split(/\r?\n/)
            .map((line) => line.trimEnd())
            .filter(Boolean);
        return lines.length > 0 ? lines : [err instanceof Error ? err.message : String(err)];
    }
}

export async function startLocalHostRuntime(
    appDir: string,
    config: SqlAppConfig,
    stack: StackProvider,
    options: { dryRun?: boolean } = {},
): Promise<{
    ok: boolean;
    part?: AppPart;
    message: string;
    fix?: string;
    ports: { sql: number; dab: number; ui: number };
    logs?: string[];
}> {
    if (stack.id === "fabric-rayfin") {
        return startRayfinLocalRuntime(appDir, config, stack, options);
    }
    const sqlPort = config.ports.sql;
    const dabPort = (await isPortInUse(config.ports.dab))
        ? await findAvailablePort(config.ports.dab)
        : config.ports.dab;
    const uiPort = (await isPortInUse(config.ports.ui))
        ? await findAvailablePort(config.ports.ui)
        : config.ports.ui;

    if (options.dryRun) {
        return {
            ok: true,
            message: `Dry run succeeded. Resolved ports: SQL ${sqlPort}, DAB ${dabPort}, UI ${uiPort}.`,
            ports: { sql: sqlPort, dab: dabPort, ui: uiPort },
        };
    }

    const dockerOk = await checkCommandAvailable("docker", [
        "info",
        "--format",
        "{{.ServerVersion}}",
    ]);
    if (!dockerOk) {
        return {
            ok: false,
            part: "db",
            message: "Docker daemon is not running or not installed.",
            fix: "Start Docker Desktop (or Podman) and re-run `sqlapps run`.",
            ports: { sql: sqlPort, dab: dabPort, ui: uiPort },
        };
    }

    const dabOk = await checkCommandAvailable("dab", ["--version"]);
    if (!dabOk) {
        return {
            ok: false,
            part: "api",
            message: "Data API builder CLI (`dab`) was not found on PATH.",
            fix: "Install DAB CLI with `dotnet tool install -g Microsoft.DataApiBuilder` and re-run `sqlapps run`.",
            ports: { sql: sqlPort, dab: dabPort, ui: uiPort },
        };
    }

    let connectionString: string;
    let resolvedSqlPort = sqlPort;
    try {
        const creds = await ensureLocalSqlContainer(sqlPort);
        resolvedSqlPort = creds.port;
        await applyPendingLocalMigrations(appDir, config.databaseName, creds);
        connectionString = buildLocalSqlConnectionString(config.databaseName, creds);
    } catch (err) {
        return {
            ok: false,
            part: "db",
            message: `Local SQL setup or migration failed: ${err instanceof Error ? err.message : String(err)}`,
            fix: "Verify Docker is running and fix any SQL errors in db/migrations/*.sql.",
            ports: { sql: resolvedSqlPort, dab: dabPort, ui: uiPort },
        };
    }

    try {
        await ensureStackInstalled(appDir, stack);
    } catch (err) {
        return {
            ok: false,
            part: "ui",
            message: `Failed to install UI dependencies: ${err instanceof Error ? err.message : String(err)}`,
            fix: `Run "${stack.getInstallCommand().command} ${stack.getInstallCommand().args.join(" ")}" in app/.`,
            ports: { sql: resolvedSqlPort, dab: dabPort, ui: uiPort },
        };
    }

    const typeErrors = await typeCheckUi(path.join(appDir, stack.getInstallCommand().cwdSubdir));
    if (typeErrors) {
        return {
            ok: false,
            part: "ui",
            message: `The app has TypeScript errors:\n${typeErrors.slice(0, 40).join("\n")}`,
            fix: "Fix these errors, then run the app again. Each run checks types, so no separate build is needed.",
            ports: { sql: resolvedSqlPort, dab: dabPort, ui: uiPort },
            logs: typeErrors.slice(0, 40),
        };
    }

    const logsDir = path.join(appDir, ".sqlapps", "logs");
    fs.mkdirSync(logsDir, { recursive: true });

    const dabLogFd = fs.openSync(getPartLogFilePath(appDir, "api"), "a");
    const dabConfigPath = path.join(appDir, DAB_CONFIG_REL_PATH);
    const dabProc = spawn("dab", ["start", "--config", dabConfigPath], {
        cwd: appDir,
        detached: true,
        stdio: ["ignore", dabLogFd, dabLogFd],
        shell: process.platform === "win32",
        env: {
            ...process.env,
            ASPNETCORE_URLS: `http://127.0.0.1:${dabPort}`,
            SQL_CONNECTION_STRING: connectionString,
        },
    });
    dabProc.unref();
    // The child has its own copy of the handle. Keeping ours would hold the app's log file open
    // for as long as this process runs (the extension host), so the app folder couldn't be deleted.
    fs.closeSync(dabLogFd);

    const dabReady = await waitForHealth(
        () => checkHttpHealth(`http://127.0.0.1:${dabPort}/health`),
        20000,
    );
    if (!dabReady) {
        return {
            ok: false,
            part: "api",
            message: `DAB failed health check on port ${dabPort}.`,
            fix: "Inspect DAB logs with `sqlapps logs --part api` and verify dab/dab-config.json.",
            ports: { sql: resolvedSqlPort, dab: dabPort, ui: uiPort },
            logs: readTailLines(appDir, "api", 50),
        };
    }

    const uiLogFd = fs.openSync(getPartLogFilePath(appDir, "ui"), "a");
    const devCmd = stack.getDevCommand(uiPort, dabPort);
    const uiProc = spawn(devCmd.command, devCmd.args, {
        cwd: path.join(appDir, devCmd.cwdSubdir),
        detached: true,
        stdio: ["ignore", uiLogFd, uiLogFd],
        shell: process.platform === "win32",
        env: {
            ...process.env,
            ...devCmd.env,
        },
    });
    uiProc.unref();
    fs.closeSync(uiLogFd);

    const uiReady = await waitForHealth(() => checkHttpHealth(localUiUrl(uiPort)), 45000);
    writeLocalState(appDir, {
        dabPid: dabProc.pid,
        uiPid: uiProc.pid,
        sqlPort: resolvedSqlPort,
        dabPort,
        uiPort,
        startedAt: new Date().toISOString(),
    });

    if (!uiReady) {
        return {
            ok: false,
            part: "ui",
            message: `UI dev server did not respond on port ${uiPort}.`,
            fix: "Inspect logs with `sqlapps logs --part ui`.",
            ports: { sql: resolvedSqlPort, dab: dabPort, ui: uiPort },
            logs: readTailLines(appDir, "ui", 50),
        };
    }

    return {
        ok: true,
        message: `Local app is running at http://localhost:${uiPort} (API: http://127.0.0.1:${dabPort}/api).`,
        ports: { sql: resolvedSqlPort, dab: dabPort, ui: uiPort },
    };
}

function readRayfinEnvValue(appDir: string, key: string): string | undefined {
    const envFile = path.join(appDir, "rayfin", ".env");
    if (!fs.existsSync(envFile)) {
        return undefined;
    }
    const match = new RegExp(`^${key}=(.*)$`, "m").exec(fs.readFileSync(envFile, "utf8"));
    return match?.[1].trim() || undefined;
}

/**
 * Fabric (Rayfin) apps run locally with `rayfin dev`: the UI runs in Vite on this machine and
 * talks to the app's Fabric backend. On first run, `rayfin dev` creates a workspace named
 * `<app>-<timestamp>` with a backend item and SQL database. `rayfin up` later publishes to that
 * same item, so local runs and the deployed app share one backend and one database.
 */
async function startRayfinLocalRuntime(
    appDir: string,
    config: SqlAppConfig,
    stack: StackProvider,
    options: { dryRun?: boolean },
): Promise<{
    ok: boolean;
    part?: AppPart;
    message: string;
    fix?: string;
    ports: { sql: number; dab: number; ui: number };
    logs?: string[];
}> {
    // Sign-in redirects are registered for this exact port (rayfin.yml allowedRedirectUris).
    const uiPort = config.ports.ui;
    const ports = { sql: config.ports.sql, dab: config.ports.dab, ui: uiPort };
    if (options.dryRun) {
        return { ok: true, message: `Dry run succeeded. UI port ${uiPort}.`, ports };
    }
    if (!(await isCommandOnPath("rayfin"))) {
        return {
            ok: false,
            part: "host",
            message: "The Rayfin CLI (`rayfin`) was not found on PATH.",
            fix: "Install it with `npm install -g @microsoft/rayfin-cli`, run `rayfin login`, then re-run `sqlapps run`.",
            ports,
        };
    }
    const running = readLocalState(appDir);
    if (running.uiPid && isProcessAlive(running.uiPid)) {
        return {
            ok: true,
            message: `Already running at http://localhost:${running.uiPort ?? uiPort}.`,
            ports: { ...ports, ui: running.uiPort ?? uiPort },
        };
    }
    if (await isPortInUse(uiPort)) {
        return {
            ok: false,
            part: "ui",
            message: `Port ${uiPort} is in use. Rayfin sign-in only accepts this port for local runs.`,
            fix: `Stop whatever is using port ${uiPort} (or run \`sqlapps stop\` in the other app), then re-run.`,
            ports,
        };
    }
    try {
        await ensureStackInstalled(appDir, stack);
    } catch (err) {
        return {
            ok: false,
            part: "ui",
            message: `Failed to install dependencies: ${err instanceof Error ? err.message : String(err)}`,
            fix: "Run `npm ci` in the app folder.",
            ports,
        };
    }

    fs.mkdirSync(path.join(appDir, ".sqlapps", "logs"), { recursive: true });
    const logFd = fs.openSync(getPartLogFilePath(appDir, "ui"), "a");
    const proc = spawn("rayfin", ["dev", "--yes"], {
        cwd: appDir,
        detached: true,
        stdio: ["ignore", logFd, logFd],
        shell: process.platform === "win32",
        env: { ...process.env, FORCE_COLOR: "0", NO_COLOR: "1" },
    });
    let exitCode: number | null | undefined;
    proc.on("exit", (code) => {
        exitCode = code;
    });
    proc.unref();
    fs.closeSync(logFd);
    writeLocalState(appDir, { uiPid: proc.pid, uiPort, startedAt: new Date().toISOString() });

    // The first run provisions a Fabric workspace, backend and database (about a minute).
    const ready = await waitForHealth(
        async () => exitCode !== undefined || (await checkHttpHealth(localUiUrl(uiPort))),
        300000,
        1000,
    );
    if (!ready || exitCode !== undefined) {
        stopLocalHostRuntime(appDir);
        return {
            ok: false,
            part: "host",
            message:
                exitCode !== undefined
                    ? `rayfin dev exited with code ${exitCode} before the UI started.`
                    : `The UI did not start on port ${uiPort} within 5 minutes.`,
            fix: "Read the log lines below. If it asks you to sign in, run `rayfin login` and re-run `sqlapps run`.",
            ports,
            logs: readTailLines(appDir, "ui", 40),
        };
    }
    const workspaceId = readRayfinEnvValue(appDir, "RAYFIN_PUBLIC_WORKSPACE_ID");
    return {
        ok: true,
        message: `Local app is running at http://localhost:${uiPort}. Sign in with your Microsoft account. It uses the app's Fabric backend${workspaceId ? ` in workspace ${workspaceId}` : ""}, the same backend and data that sqlapps deploy publishes to.`,
        ports,
    };
}

export function stopLocalHostRuntime(appDir: string): { stoppedPids: number[] } {
    const state = readLocalState(appDir);
    const stoppedPids: number[] = [];

    for (const pid of [state.proxyPid, state.uiPid, state.dabPid]) {
        if (pid && isProcessAlive(pid)) {
            try {
                if (process.platform === "win32") {
                    execFileSync("taskkill", ["/PID", String(pid), "/T", "/F"], {
                        stdio: "ignore",
                    });
                } else {
                    process.kill(pid, "SIGTERM");
                }
                stoppedPids.push(pid);
            } catch {
                // Ignore if already exited
            }
        }
    }

    writeLocalState(appDir, {});
    return { stoppedPids };
}
