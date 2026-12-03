/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as fs from "fs";
import * as path from "path";
import * as vscode from "vscode";

import { SqlApps as Loc } from "../constants/locConstants";
import {
    SqlAppAgentId,
    SqlAppDeployTarget,
    SqlAppLayoutId,
    SqlAppStackId,
} from "../sharedInterfaces/sqlAppsNewApp";
import { isCommandOnPath, SQL_APP_AGENTS } from "./sqlAppsAgents";
import { hostLabel, stackLabel } from "./sqlAppsCatalog";

/** Relative to the app folder; both live in the Git-ignored .sqlapps folder. */
export const BUILD_INSTRUCTIONS_REL_PATH = ".sqlapps/build-prompt.md";
export const CLI_LAUNCHER_REL_PATH = ".sqlapps/sqlapps.cjs";

/**
 * What agents are started with. Terminals start in the app folder and get the relative path:
 * plain words only, so no shell needs quoting rules. Agents that work in this window's workspace,
 * which is usually not the app folder, get the full path.
 */
const agentPrompt = (instructionsPath: string) =>
    `Read ${instructionsPath} and build the app it describes.`;
const TERMINAL_PROMPT = agentPrompt(BUILD_INSTRUCTIONS_REL_PATH);

export interface SqlAppAgentBuildInput {
    appDir: string;
    prompt: string;
    stack: SqlAppStackId;
    deployTarget: SqlAppDeployTarget;
    agent: SqlAppAgentId;
    /** The layout picked on the New app page; "auto" (or none) leaves it to the agent. */
    layout?: SqlAppLayoutId;
}

/** How the agent works in this window: in the chat, in a terminal, or elsewhere. */
export type SqlAppAgentSurface = "chat" | "terminal" | "other";

export interface SqlAppAgentSession {
    surface: SqlAppAgentSurface;
    /** Brings the agent to the front (the chat or the terminal). */
    show(): void;
}

/** What the React + Data API builder template has, so the agent does not read it. */
const REACT_FILES = [
    "```text",
    "app/                        React + Vite UI. Packages install for you.",
    "  src/App.tsx               Renders the kit's AppShell. Do not edit.",
    "  src/theme.ts              { layout, accent }: the app's layout and accent color.",
    "  src/kit/                  The layout kit (frame, navigation, table pages, light and dark). Do not edit.",
    "  src/api.ts                apiFetch(url, init): fetch for the API that waits through a cold start.",
    "  src/screens/index.tsx     Your screens: add each one to the `screens` list. They come first in the navigation.",
    "  src/styles.css            Your own styles; use the kit's tokens (var(--k-accent), var(--k-surface), ...).",
    "  src/generated/            Written by the schema tool. Do not edit anything here.",
    "    api.ts                  <entity>Api clients, e.g. itemsApi (see below), and `registry`.",
    "    schema.ts               <Entity>Row and <Entity>Input types.",
    "    components.tsx          EntityTable, EntityForm, useRows, useLookups, formatValue.",
    "dab/dab-config.json         Data API builder config. The schema tool keeps it in step.",
    "db/migrations/              SQL migrations. The schema tool writes them.",
    "```",
    "",
    "After the schema is applied, every table already has a page in the app (list, grid, board, calendar; add, edit, delete). Use the clients and the kit in your screens:",
    "",
    "```tsx",
    'import { itemsApi } from "../generated/api";',
    'import type { ItemsRow } from "../generated/schema";',
    'import { EntityTable, useRows } from "../generated/components";',
    'import { Badge, PageHeader, useTable } from "../kit";   // also Icon, Empty, Drawer, RowDrawer',
    "",
    'const { rows, error, reload } = useRows(itemsApi, { filter: "Quantity lt ReorderLevel", orderBy: "Name" });',
    'await itemsApi.create({ Name: "Bolt", Quantity: 5 });   // also: get(key), update(key, changes), remove(key)',
    "return <EntityTable meta={itemsApi.meta} rows={rows} />;",
    "```",
    "",
    'A screen is `{ id: "low-stock", label: "Low stock", render: () => <LowStock /> }` in `app/src/screens/index.tsx`. The kit shows its title: start the screen with its content. Style it with the kit\'s classes (k-card, k-btn, k-btn-primary, k-badge, k-kpis, k-kpi) so it matches the app.',
];

/** What the Rayfin template has, so the agent does not read it or search its docs. */
const RAYFIN_FILES = [
    "```text",
    "rayfin/data/<Entity>.ts     Entity classes. The schema tool writes them and rayfin/data/schema.ts.",
    "src/theme.ts                { layout, accent }: the app's layout and accent color.",
    "src/kit/                    The layout kit (frame, navigation, table pages, light and dark). Do not edit.",
    "src/pages/HomePage.tsx      Renders the kit's AppShell after sign-in. Do not edit.",
    "src/screens/index.tsx       Your screens: add each one to the `screens` list. They come first in the navigation.",
    "src/generated/              Written by the schema tool. Do not edit anything here.",
    "  api.ts                    <entity>Api clients, e.g. ticketApi, and `registry`.",
    "  schema.ts                 <Entity>Row and <Entity>Input types.",
    "  components.tsx            EntityTable, EntityForm, useRows, useLookups, formatValue.",
    "src/services/wake.ts        withWake('read' | 'write', fn): the generated clients already use it.",
    "src/App.tsx                 Routes and the sign-in guard.",
    "```",
    "",
    "After the schema is applied, every table already has a page in the app (list, grid, board, calendar; add, edit, delete). Use the generated clients and the kit in your screens:",
    "",
    "```tsx",
    "import { ticketApi } from '@/generated/api';",
    "import { useRows } from '@/generated/components';",
    "import { Badge, PageHeader, useTable } from '@/kit';",
    "",
    "const { rows, reload } = useRows(ticketApi, { filter: \"status eq 'Open'\", orderBy: 'createdAt desc' });",
    "await ticketApi.create({ title: 'Printer jam' });   // also get(id), update(id, changes), remove(id)",
    "```",
    "",
    "Only the `authenticated` role works on Fabric. Remove the Todo sample entity when the app does not need it.",
];

const LAYOUT_GUIDE = [
    "workspace (records you look up and edit)",
    "dashboard (tracking and monitoring: totals, breakdowns, what needs attention)",
    "board (work that moves through statuses: approvals, requests, tickets)",
    "calendar (things on dates: reservations, schedules, events)",
    "grid (dense tables for admins)",
].join(", ");

/** The layout step: keep the user's layout, or pick one. */
function layoutStep(input: SqlAppAgentBuildInput): string {
    const theme = `\`${input.stack === "fabric-rayfin" ? "src" : "app/src"}/theme.ts\``;
    if (input.layout && input.layout !== "auto") {
        return `   The user picked the "${input.layout}" layout in ${theme}: keep it.`;
    }
    return `   Pick the layout that fits the app and set it in ${theme} (it is "auto" now): ${LAYOUT_GUIDE}. Name a status column Status and a date column after what it is (DueAt, StartsAt) so the board and calendar find them.`;
}

/**
 * The instructions the agent gets (English: they are read by the agent, not shown in the UI).
 * Builds must be fast: the instructions have everything the agent needs, so it does not read the
 * template, and they tell it to skip work the run already does (installs, type checks).
 */
export function buildAgentInstructions(input: SqlAppAgentBuildInput): string {
    const usesMcp = input.agent === "copilot";
    const cli = `node ${CLI_LAUNCHER_REL_PATH}`;
    const rayfin = input.stack === "fabric-rayfin";
    const tool = (mcp: string, command: string) =>
        usesMcp ? `\`${mcp}\`` : `\`${cli} ${command}\``;
    const tools = usesMcp
        ? [
              "Use the `sqlapps_*` tools from the SQL Apps MCP server, with `appDir` set to the app folder.",
              `If those tools are not available, run the CLI from the app folder instead: \`${cli} <command> --json\`.`,
          ]
        : [`Run the SQL Apps CLI from the app folder: \`${cli} <command> --json\`.`];
    const deploysTo =
        input.deployTarget === "local"
            ? "Nowhere: the app runs on this machine only."
            : `${hostLabel(input.deployTarget)}. VS Code deploys it after your build: do not deploy.`;
    return [
        "# Build this app",
        "",
        "The user asked for:",
        "",
        ...input.prompt.split(/\r?\n/).map((line) => `> ${line}`),
        "",
        `- App folder: \`${input.appDir}\`. It was created from the template already: do not run create.`,
        "  It may not be the folder open in VS Code: keep every file you write in the app folder, and run every command from it.",
        `- Stack: ${stackLabel(input.stack)} (\`${input.stack}\`).`,
        `- Deploys to: ${deploysTo}`,
        "",
        "## What is already there",
        "",
        "This list has what you need. Do not read the template's files, its AGENTS.md, or its skills.",
        "",
        ...(rayfin ? RAYFIN_FILES : REACT_FILES),
        "",
        "## Steps",
        "",
        ...tools,
        "",
        `1. Define every table in one ${tool("sqlapps_apply_schema", "apply-schema --entities '<json>'")} call, so foreign keys resolve. Each entity is \`{ name, columns: [{ name, type, nullable?, primaryKey?, identity?, defaultSql?, unique?, check?, references?: { table, column } }] }\`. A table without a key gets an \`Id\` identity key. Put data rules in the schema (\`check\`, \`unique\`) when you can.`,
        `2. Build only the screens and rules the user asked for. The table pages already exist: do not rebuild them. Put each screen in \`${rayfin ? "src" : "app/src"}/screens/<Name>.tsx\` and add it to \`${rayfin ? "src" : "app/src"}/screens/index.tsx\`.`,
        layoutStep(input),
        `3. Run the app with ${tool("sqlapps_run", "run")}. It installs packages, applies migrations, ${rayfin ? "" : "checks types, "}and starts everything. Fix what it reports and run it again until it is healthy.`,
        `4. Report the result with ${tool("sqlapps_report_progress", "report-progress --done --message '<summary>' --screens 'A|B' --rules 'X|Y'")}: done set, the screens the user asked for, and the rules the app enforces.`,
        "",
        "## Keep it fast",
        "",
        `- Report progress (${tool("sqlapps_report_progress", "report-progress --message '<sentence>'")}) only when you start a new screen: one short sentence. The schema and the runs show on the build page without a report.`,
        "- Write each file in one go. Do not read files you just wrote.",
        `- Do not run npm, ${rayfin ? "" : "tsc, "}lint, tests, or a build: running the app does what is needed.`,
        "- Do not open a browser, call the API by hand, or search documentation.",
        "- Do not deploy, and do not create Azure or Fabric resources.",
        "",
    ].join("\n");
}

/** Lets agents run the CLI that ships with the extension: `node .sqlapps/sqlapps.cjs status`. */
export function writeCliLauncher(appDir: string, cliPath: string): void {
    const filePath = path.join(appDir, CLI_LAUNCHER_REL_PATH);
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(
        filePath,
        [
            "// Written by the MSSQL extension: runs the SQL Apps CLI that ships with it.",
            `require(${JSON.stringify(cliPath)});`,
            "",
        ].join("\n"),
        "utf8",
    );
}

function writeInstructions(input: SqlAppAgentBuildInput): string {
    const filePath = path.join(input.appDir, BUILD_INSTRUCTIONS_REL_PATH);
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, buildAgentInstructions(input), "utf8");
    return filePath;
}

export function sqlAppAgentLabel(agent: SqlAppAgentId): string {
    switch (agent) {
        case "copilotCli":
            return Loc.agentCopilotCli;
        case "claudeCode":
            return Loc.agentClaudeCode;
        case "codex":
            return Loc.agentCodex;
        default:
            return Loc.agentCopilot;
    }
}

/**
 * Writes the instructions and starts the agent on them. Copilot gets them in the chat (agent
 * mode). Command-line agents start in a terminal in the app folder. When an agent cannot be
 * started, the prompt is copied so the user can paste it.
 */
export async function startSqlAppAgent(
    input: SqlAppAgentBuildInput,
    paths: { cliPath: string },
): Promise<SqlAppAgentSession> {
    writeCliLauncher(input.appDir, paths.cliPath);
    const instructionsPath = writeInstructions(input);
    const label = sqlAppAgentLabel(input.agent);

    if (input.agent === "copilot") {
        await vscode.commands.executeCommand("workbench.action.chat.open", {
            query: `${input.prompt}\n\n${Loc.copilotQuerySuffix(instructionsPath)}`,
            mode: "agent",
            attachFiles: [vscode.Uri.file(instructionsPath)],
        });
        return {
            surface: "chat",
            show: () => void vscode.commands.executeCommand("workbench.action.chat.open"),
        };
    }

    const agent = SQL_APP_AGENTS.find((a) => a.id === input.agent);
    const command = agent?.command;
    if (command && (await isCommandOnPath(command))) {
        const terminal = vscode.window.createTerminal({ name: label, cwd: input.appDir });
        terminal.show();
        const args =
            input.agent === "copilotCli"
                ? ["-i", `"${TERMINAL_PROMPT}"`]
                : [`"${TERMINAL_PROMPT}"`];
        terminal.sendText([command, ...args].join(" "));
        return { surface: "terminal", show: () => terminal.show() };
    }

    const fullPathPrompt = agentPrompt(instructionsPath);
    if (input.agent === "claudeCode" && agent?.extensionId) {
        // The Claude Code extension opens a new conversation with a prompt from this link.
        await vscode.env.openExternal(
            vscode.Uri.parse(
                `${vscode.env.uriScheme}://${agent.extensionId}/open?prompt=${encodeURIComponent(fullPathPrompt)}`,
            ),
        );
        return { surface: "other", show: () => undefined };
    }

    await vscode.env.clipboard.writeText(fullPathPrompt);
    void vscode.window.showInformationMessage(Loc.agentPromptCopied(label));
    return { surface: "other", show: () => undefined };
}
