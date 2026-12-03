/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The tools an app needs on this machine, how to check them, and how to install the ones that
 * need no admin rights (Data API builder CLI, Rayfin CLI).
 */

import { exec, execFile } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { promisify } from "node:util";
import { DAB_VERSION } from "./cloudDeploy";

const execFileAsync = promisify(execFile);
const execAsync = promisify(exec);

export type PrerequisiteId = "node" | "docker" | "dotnet" | "dab" | "az" | "rayfin";

export interface PrerequisiteState {
    id: PrerequisiteId;
    ok: boolean;
    version?: string;
    /** Installed, but the version is too old. */
    tooOld?: boolean;
    /** Installed, but not running (Docker). */
    notRunning?: boolean;
    /** SQL Apps can install it without admin rights. */
    installable: boolean;
    /** Where to get it. */
    link: string;
}

/** The oldest Node.js the templates build with. */
export const MIN_NODE_MAJOR = 20;

export const PREREQUISITE_LINKS: Record<PrerequisiteId, string> = {
    node: "https://nodejs.org/en/download",
    docker: "https://www.docker.com/products/docker-desktop/",
    dotnet: "https://dotnet.microsoft.com/download",
    dab: "https://learn.microsoft.com/azure/data-api-builder/command-line/install-cli",
    az: "https://learn.microsoft.com/cli/azure/install-azure-cli",
    rayfin: "https://www.npmjs.com/package/@microsoft/rayfin-cli",
};

const INSTALLABLE = new Set<PrerequisiteId>(["dab", "rayfin"]);

/**
 * What an app needs, in the order to show them. Azure hosts need the Azure CLI only to deploy;
 * Fabric apps need no Docker or .NET (Rayfin runs the backend in Fabric).
 */
export function prerequisitesFor(stack: string, host?: string): PrerequisiteId[] {
    if (stack === "fabric-rayfin") {
        return ["node", "rayfin"];
    }
    const ids: PrerequisiteId[] = ["node", "docker", "dotnet", "dab"];
    if (host === "app-service-builder" || host === "container-apps") {
        ids.push("az");
    }
    return ids;
}

/** Runs a command (fixed arguments only); Windows needs a shell for .cmd shims. */
async function output(
    command: string,
    args: string[],
    timeoutMs: number,
): Promise<string | undefined> {
    try {
        const options = { timeout: timeoutMs, windowsHide: true };
        const { stdout } =
            process.platform === "win32"
                ? await execAsync([command, ...args].join(" "), options)
                : await execFileAsync(command, args, options);
        return stdout;
    } catch {
        return undefined;
    }
}

/**
 * Finds a program on PATH without running it. Some CLIs take seconds to print their version
 * (Rayfin about 7, Azure about 3); that they are there is enough.
 */
export function findOnPath(command: string): string | undefined {
    const key = Object.keys(process.env).find((k) => k.toUpperCase() === "PATH") ?? "PATH";
    const dirs = (process.env[key] ?? "").split(path.delimiter).filter(Boolean);
    const extensions =
        process.platform === "win32"
            ? (process.env.PATHEXT ?? ".EXE;.CMD;.BAT").split(";").filter(Boolean)
            : [""];
    for (const dir of dirs) {
        for (const ext of extensions) {
            const candidate = path.join(dir, command + ext.toLowerCase());
            try {
                if (fs.statSync(candidate).isFile()) {
                    return candidate;
                }
            } catch {
                // Not here.
            }
        }
    }
    return undefined;
}

function firstVersion(text: string | undefined): string | undefined {
    return text ? /\d+\.\d+(?:\.\d+)?/.exec(text)?.[0] : undefined;
}

export async function checkPrerequisite(id: PrerequisiteId): Promise<PrerequisiteState> {
    const base = { id, installable: INSTALLABLE.has(id), link: PREREQUISITE_LINKS[id] };
    switch (id) {
        case "node": {
            const version = firstVersion(await output("node", ["--version"], 10_000));
            const tooOld = version !== undefined && Number(version.split(".")[0]) < MIN_NODE_MAJOR;
            return { ...base, ok: version !== undefined && !tooOld, version, tooOld };
        }
        case "docker": {
            const version = firstVersion(await output("docker", ["--version"], 10_000));
            if (!version) {
                return { ...base, ok: false };
            }
            const server = await output(
                "docker",
                ["info", "--format", "{{.ServerVersion}}"],
                20_000,
            );
            const running = Boolean(server?.trim());
            return { ...base, ok: running, version, notRunning: !running };
        }
        case "dotnet": {
            // Installing a .NET tool needs an SDK, not only a runtime.
            const sdks = (await output("dotnet", ["--list-sdks"], 15_000))
                ?.split(/\r?\n/)
                .map((line) => firstVersion(line))
                .filter((v): v is string => Boolean(v));
            const version = sdks?.at(-1);
            return { ...base, ok: version !== undefined, version };
        }
        case "dab": {
            const version = firstVersion(await output("dab", ["--version"], 20_000));
            return { ...base, ok: version !== undefined, version };
        }
        case "az":
        case "rayfin":
            return { ...base, ok: findOnPath(id) !== undefined };
    }
}

export function checkPrerequisites(ids: PrerequisiteId[]): Promise<PrerequisiteState[]> {
    return Promise.all(ids.map((id) => checkPrerequisite(id)));
}

/** Where `dotnet tool install -g` puts tools. */
function dotnetToolsDir(): string {
    return path.join(os.homedir(), ".dotnet", "tools");
}

/** Lets this process find a tool installed after it started (PATH is read at start). */
function addToPath(dir: string): void {
    const key = Object.keys(process.env).find((k) => k.toUpperCase() === "PATH") ?? "PATH";
    const parts = (process.env[key] ?? "").split(path.delimiter);
    const norm = (p: string) => (process.platform === "win32" ? p.toLowerCase() : p);
    if (fs.existsSync(dir) && !parts.some((p) => norm(p) === norm(dir))) {
        process.env[key] = [dir, ...parts].join(path.delimiter);
    }
}

/**
 * Installs the Data API builder CLI (a global .NET tool; needs the .NET SDK) or the Rayfin CLI (a
 * global npm package). Returns the state after the install; throws with the tool's message when
 * the install fails.
 */
export async function installPrerequisite(id: "dab" | "rayfin"): Promise<PrerequisiteState> {
    const command =
        id === "dab"
            ? {
                  file: "dotnet",
                  args: [
                      "tool",
                      "install",
                      "-g",
                      "Microsoft.DataApiBuilder",
                      "--version",
                      DAB_VERSION,
                  ],
              }
            : { file: "npm", args: ["install", "-g", "@microsoft/rayfin-cli@latest"] };
    try {
        const options = { timeout: 5 * 60_000, windowsHide: true, maxBuffer: 10 * 1024 * 1024 };
        await (process.platform === "win32"
            ? execAsync([command.file, ...command.args].join(" "), options)
            : execFileAsync(command.file, command.args, options));
    } catch (err) {
        const text = `${(err as { stderr?: string }).stderr ?? ""}${(err as { stdout?: string }).stdout ?? ""}`;
        // Installed before but not on this process's PATH: finding it below is enough.
        if (!/already installed/i.test(text)) {
            const reason = text.trim().split(/\r?\n/).slice(-3).join(" ") || String(err);
            throw new Error(`${command.file} ${command.args.join(" ")} failed: ${reason}`);
        }
    }
    if (id === "dab") {
        addToPath(dotnetToolsDir());
    }
    return checkPrerequisite(id);
}
