/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { execFile } from "node:child_process";
import * as path from "node:path";
import { promisify } from "node:util";
import type { PrerequisiteCheck, StackProvider } from "../interfaces";
import type { UiTemplateId } from "../../types";

const execFileAsync = promisify(execFile);

async function probe(
    name: string,
    cmd: string,
    args: string[],
    fix: string,
): Promise<PrerequisiteCheck> {
    try {
        const { stdout } = await execFileAsync(cmd, args, {
            shell: process.platform === "win32",
            timeout: 30000, // the rayfin CLI takes several seconds to start
        });
        return {
            name,
            command: cmd,
            ok: true,
            version: stdout.trim().split(/\r?\n/)[0],
        };
    } catch {
        return { name, command: cmd, ok: false, fix };
    }
}

export class FabricRayfinStackProvider implements StackProvider {
    public readonly id = "fabric-rayfin";
    public readonly label = "Fabric Apps (Rayfin TypeScript)";
    public readonly kind = "integrated" as const;
    public readonly defaultPort = 5173;
    public readonly buildOutputDir = "dist";
    public readonly supportedTemplates: UiTemplateId[] = [
        "auto",
        "workspace",
        "dashboard",
        "board",
        "calendar",
        "grid",
    ];
    public readonly templateRootDir: string;
    public readonly uiSourceDir = "src";

    constructor(templatesBaseDir?: string) {
        const baseDir = templatesBaseDir ?? path.resolve(__dirname, "..", "..", "..", "templates");
        this.templateRootDir = path.join(baseDir, "stacks", "fabric-rayfin");
    }

    public getInstallCommand(): { command: string; args: string[]; cwdSubdir: string } {
        return {
            command: "npm",
            args: ["ci", "--no-audit", "--no-fund"],
            cwdSubdir: ".",
        };
    }

    public getDevCommand(
        port: number,
        _dabPort: number,
    ): {
        command: string;
        args: string[];
        cwdSubdir: string;
        env: Record<string, string>;
    } {
        return {
            command: "npm",
            args: ["run", "dev", "--", "--port", String(port)],
            cwdSubdir: ".",
            env: {},
        };
    }

    public getBuildCommand(): { command: string; args: string[]; cwdSubdir: string } {
        return {
            command: "npm",
            args: ["run", "build"],
            cwdSubdir: ".",
        };
    }

    public async checkPrerequisites(): Promise<PrerequisiteCheck[]> {
        return Promise.all([
            probe("Node.js", "node", ["--version"], "Install Node.js 22+."),
            probe(
                "Rayfin CLI",
                "rayfin",
                ["--version"],
                "Install `@microsoft/rayfin-cli` (`npm install -g @microsoft/rayfin-cli@latest`).",
            ),
        ]);
    }
}
