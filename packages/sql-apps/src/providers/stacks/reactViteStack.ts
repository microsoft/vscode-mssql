/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { execFile } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { promisify } from "node:util";
import type { PrerequisiteCheck, StackProvider } from "../interfaces";
import type { UiTemplateId } from "../../types";

const execFileAsync = promisify(execFile);

async function probeCommand(
    name: string,
    command: string,
    args: string[],
    fix: string,
): Promise<PrerequisiteCheck> {
    try {
        const { stdout } = await execFileAsync(command, args, {
            shell: process.platform === "win32",
            timeout: 5000,
        });
        return {
            name,
            command,
            ok: true,
            version: stdout.trim().split(/\r?\n/)[0],
        };
    } catch {
        return {
            name,
            command,
            ok: false,
            fix,
        };
    }
}

export class ReactViteStackProvider implements StackProvider {
    public readonly id = "react-vite";
    public readonly label = "React + Vite (Static)";
    public readonly kind = "static" as const;
    public readonly defaultPort = 5173;
    public readonly buildOutputDir = "app/dist";
    public readonly supportedTemplates: UiTemplateId[] = [
        "auto",
        "workspace",
        "dashboard",
        "board",
        "calendar",
        "grid",
    ];
    public readonly templateRootDir: string;
    public readonly uiSourceDir = "app/src";

    constructor(templatesBaseDir?: string) {
        const baseDir = templatesBaseDir ?? path.resolve(__dirname, "..", "..", "..", "templates");
        this.templateRootDir = path.join(baseDir, "stacks", "react-vite");
    }

    public getInstallCommand(): { command: string; args: string[]; cwdSubdir: string } {
        const hasLock = fs.existsSync(path.join(this.templateRootDir, "app", "package-lock.json"));
        return {
            command: "npm",
            args: hasLock
                ? ["ci", "--no-audit", "--no-fund"]
                : ["install", "--no-audit", "--no-fund"],
            cwdSubdir: "app",
        };
    }

    public getDevCommand(
        port: number,
        dabPort: number,
    ): {
        command: string;
        args: string[];
        cwdSubdir: string;
        env: Record<string, string>;
    } {
        return {
            command: "npm",
            args: ["run", "dev", "--", "--port", String(port), "--strictPort"],
            cwdSubdir: "app",
            env: {
                SQLAPPS_DAB_URL: `http://127.0.0.1:${dabPort}`,
                SQLAPPS_LOCAL_AUTH: "simulator",
            },
        };
    }

    public getBuildCommand(): { command: string; args: string[]; cwdSubdir: string } {
        return {
            command: "npm",
            args: ["run", "build"],
            cwdSubdir: "app",
        };
    }

    public async checkPrerequisites(): Promise<PrerequisiteCheck[]> {
        const [nodeCheck, npmCheck] = await Promise.all([
            probeCommand("Node.js", "node", ["--version"], "Install Node.js 22 or newer."),
            probeCommand("npm", "npm", ["--version"], "Install npm (bundled with Node.js)."),
        ]);
        return [nodeCheck, npmCheck];
    }
}
