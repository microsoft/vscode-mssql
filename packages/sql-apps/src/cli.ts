#!/usr/bin/env node
/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as fs from "node:fs";
import * as path from "node:path";
import { SqlAppsEngine } from "./core/sqlAppsEngine";
import { startMcpStdioServer } from "./mcp/mcpServer";
import type { AppPart, EntitySpec, RunMode, ToolResult, UiTemplateId } from "./types";

interface ParsedFlags {
    positional: string[];
    flags: Record<string, string | boolean>;
}

export function parseCliArgs(argv: string[]): ParsedFlags {
    const positional: string[] = [];
    const flags: Record<string, string | boolean> = {};

    for (let i = 0; i < argv.length; i++) {
        const token = argv[i];
        if (!token.startsWith("--")) {
            positional.push(token);
            continue;
        }
        const eqIdx = token.indexOf("=");
        if (eqIdx > 2) {
            flags[token.slice(2, eqIdx)] = token.slice(eqIdx + 1);
            continue;
        }
        const key = token.slice(2);
        const next = argv[i + 1];
        if (next && !next.startsWith("--")) {
            flags[key] = next;
            i++;
        } else {
            flags[key] = true;
        }
    }

    return { positional, flags };
}

function getStringFlag(flags: Record<string, string | boolean>, key: string): string | undefined {
    const val = flags[key];
    return typeof val === "string" ? val : undefined;
}

/** A list flag is a JSON array or items separated by "|". */
export function parseListFlag(value: string | undefined): string[] | undefined {
    if (!value) {
        return undefined;
    }
    if (value.trim().startsWith("[")) {
        try {
            const parsed: unknown = JSON.parse(value);
            if (Array.isArray(parsed)) {
                return parsed.map(String);
            }
        } catch {
            // Not JSON after all: fall back to "|".
        }
    }
    return value.split("|").map((item) => item.trim());
}

function printResult(result: ToolResult<unknown>, asJson: boolean): void {
    if (asJson) {
        process.stdout.write(`${JSON.stringify(result, undefined, 2)}\n`);
        return;
    }
    const prefix = result.ok ? "OK" : "ERROR";
    process.stdout.write(`[${prefix}] (${result.step}) ${result.message}\n`);
    if (result.fix) {
        process.stdout.write(`Fix: ${result.fix}\n`);
    }
    if (result.runLogPath) {
        process.stdout.write(`Run log: ${result.runLogPath}\n`);
    }
}

export async function runCli(
    argv: string[],
    engine: SqlAppsEngine = new SqlAppsEngine(),
): Promise<number> {
    const { positional, flags } = parseCliArgs(argv);
    const command = positional[0];
    const asJson = Boolean(flags.json);

    if (!command || command === "help" || flags.help) {
        process.stdout.write(
            [
                "sqlapps - SQL Apps Phase 1 CLI",
                "",
                "Commands:",
                "  sqlapps create <name> [--dir <path>] [--stack react-vite] [--template auto|workspace|dashboard|board|calendar|grid] [--accent <color>] [--host app-service-builder]",
                "  sqlapps apply-schema --entities <json-or-file> [--drop <Entity,Entity>] [--dir <path>] [--name <slug>] [--dry-run]",
                "  sqlapps run [--dir <path>] [--mode host|devcontainer] [--dry-run]",
                "  sqlapps stop [--dir <path>]",
                "  sqlapps status [--dir <path>]",
                "  sqlapps logs --part db|api|ui|host [--dir <path>] [--lines 50]",
                "  sqlapps deploy-plan --host <target> [--region <region>] [--dir <path>]",
                "  sqlapps deploy --host <target> [--region <region>] [--workspace <name>] [--tenant <id>] [--dir <path>] [--dry-run]",
                "  sqlapps access list|add|remove [<email|upn|objectId|group:name>] [--dir <path>]",
                "  sqlapps delete-online --confirm [--dir <path>]",
                '  sqlapps report-progress --message "<what you are doing>" [--done --screens "A|B" --rules "X|Y"] [--dir <path>]',
                "  sqlapps stacks",
                "  sqlapps targets",
                "  sqlapps mcp",
                "",
                "Global flags: --json",
            ].join("\n") + "\n",
        );
        return 0;
    }

    const appDir = path.resolve(getStringFlag(flags, "dir") ?? process.cwd());

    if (command === "mcp") {
        startMcpStdioServer(engine);
        return 0;
    }

    if (command === "stacks") {
        const stacks = engine.registry.listStacks().map((s) => ({
            id: s.id,
            label: s.label,
            kind: s.kind,
            defaultPort: s.defaultPort,
            supportedTemplates: s.supportedTemplates,
        }));
        process.stdout.write(`${JSON.stringify(stacks, undefined, 2)}\n`);
        return 0;
    }

    if (command === "targets") {
        const targets = engine.registry.listTargets().map((t) => ({
            id: t.id,
            label: t.label,
            capabilities: t.capabilities,
        }));
        process.stdout.write(`${JSON.stringify(targets, undefined, 2)}\n`);
        return 0;
    }

    let result: ToolResult<unknown>;
    switch (command) {
        case "create": {
            const name = positional[1] ?? getStringFlag(flags, "name");
            if (!name) {
                result = {
                    ok: false,
                    step: "args",
                    message: "Missing required app name.",
                    fix: "Run `sqlapps create <name> --dir <empty-folder>`.",
                };
                break;
            }
            const targetDir = getStringFlag(flags, "dir") ?? path.join(process.cwd(), name);
            result = await engine.create({
                name,
                targetDir,
                stack: getStringFlag(flags, "stack"),
                uiTemplate: getStringFlag(flags, "template") as UiTemplateId | undefined,
                accent: getStringFlag(flags, "accent"),
                host: getStringFlag(flags, "host"),
                description: getStringFlag(flags, "description"),
            });
            break;
        }
        case "apply-schema": {
            const entitiesArg = getStringFlag(flags, "entities");
            const dropEntities = (getStringFlag(flags, "drop") ?? "")
                .split(",")
                .map((name) => name.trim())
                .filter(Boolean);
            if (!entitiesArg && dropEntities.length === 0) {
                result = {
                    ok: false,
                    step: "args",
                    message: "Missing --entities <json-or-file> (or --drop <Entity,Entity>).",
                    fix: "Pass a JSON array or path to a JSON file containing entity specifications.",
                };
                break;
            }
            const rawJson = !entitiesArg
                ? "[]"
                : fs.existsSync(entitiesArg)
                  ? fs.readFileSync(entitiesArg, "utf8")
                  : entitiesArg;
            const entities = JSON.parse(rawJson) as EntitySpec[];
            result = await engine.applySchema({
                appDir,
                migrationName: getStringFlag(flags, "name"),
                entities,
                dropEntities,
                dryRun: Boolean(flags["dry-run"]),
            });
            break;
        }
        case "run": {
            result = await engine.run({
                appDir,
                mode: (getStringFlag(flags, "mode") as RunMode | undefined) ?? "host",
                dryRun: Boolean(flags["dry-run"]),
            });
            break;
        }
        case "stop": {
            result = await engine.stop({ appDir });
            break;
        }
        case "status": {
            result = await engine.status({ appDir });
            break;
        }
        case "logs": {
            const part = (getStringFlag(flags, "part") as AppPart | undefined) ?? "api";
            const linesFlag = getStringFlag(flags, "lines");
            result = await engine.logs({
                appDir,
                part,
                where: (getStringFlag(flags, "where") as "local" | "online" | undefined) ?? "local",
                lines: linesFlag ? Number.parseInt(linesFlag, 10) : 50,
            });
            break;
        }
        case "deploy-plan": {
            const host = getStringFlag(flags, "host") ?? "app-service-builder";
            result = await engine.deployPlan({
                appDir,
                host,
                region: getStringFlag(flags, "region"),
                authProvider: getStringFlag(flags, "auth") as "entra" | "github" | undefined,
            });
            break;
        }
        case "deploy": {
            const host = getStringFlag(flags, "host") ?? "app-service-builder";
            result = await engine.deploy({
                appDir,
                host,
                region: getStringFlag(flags, "region"),
                resourceGroup: getStringFlag(flags, "resource-group"),
                fabricWorkspace: getStringFlag(flags, "workspace"),
                fabricTenant: getStringFlag(flags, "tenant"),
                authProvider: getStringFlag(flags, "auth") as "entra" | "github" | undefined,
                allowDataLoss: Boolean(flags["allow-data-loss"]),
                dryRun: Boolean(flags["dry-run"]),
            });
            break;
        }
        case "access": {
            const action = positional[1] as "list" | "add" | "remove" | undefined;
            if (action !== "list" && action !== "add" && action !== "remove") {
                result = {
                    ok: false,
                    step: "args",
                    message:
                        "Usage: sqlapps access list|add|remove [<email|upn|objectId|group:name>]",
                    fix: "Example: sqlapps access add alice@contoso.com",
                };
                break;
            }
            result = await engine.manageAccess({ appDir, action, principal: positional[2] });
            break;
        }
        case "delete-online": {
            result = await engine.deleteOnline({
                appDir,
                confirm: Boolean(flags.confirm),
            });
            break;
        }
        case "report-progress": {
            result = await engine.reportProgress({
                appDir,
                message: getStringFlag(flags, "message") ?? positional.slice(1).join(" "),
                done: Boolean(flags.done),
                screens: parseListFlag(getStringFlag(flags, "screens")),
                rules: parseListFlag(getStringFlag(flags, "rules")),
            });
            break;
        }
        default: {
            result = {
                ok: false,
                step: "args",
                message: `Unknown command "${command}".`,
                fix: "Run `sqlapps --help` to see available commands.",
            };
        }
    }

    printResult(result, asJson);
    return result.ok ? 0 : 1;
}

if (require.main === module) {
    void runCli(process.argv.slice(2)).then((code) => {
        if (code !== 0) {
            process.exitCode = code;
        }
    });
}
