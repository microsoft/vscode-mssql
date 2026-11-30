/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import type { AgentAdapter } from "../interfaces";

export class VsCodeLmAgentAdapter implements AgentAdapter {
    public readonly id = "vscode-copilot";
    public readonly label = "VS Code Chat Agent (Copilot)";
    public readonly transport = "vscode-lm" as const;

    public buildLaunchInstruction(appDir: string, ideaPrompt: string): string {
        return [
            `Build the SQL App in "${appDir}" using the sqlapps_* tools.`,
            `User idea: ${ideaPrompt}`,
            "1. Call sqlapps_apply_schema to define tables and DAB API exposure.",
            "2. Update the static UI in app/src/ to call /api.",
            "3. Call sqlapps_run and verify the app is healthy.",
        ].join("\n");
    }
}

export class McpAgentAdapter implements AgentAdapter {
    public readonly id = "mcp-agent";
    public readonly label = "MCP Agent (Claude Code, Codex, Cursor)";
    public readonly transport = "mcp-stdio" as const;

    public buildLaunchInstruction(appDir: string, ideaPrompt: string): string {
        return [
            `Connect to the sql-apps MCP server (command: "sqlapps mcp") and build the app in "${appDir}".`,
            `User idea: ${ideaPrompt}`,
            "Use sqlapps_apply_schema, edit app/src/, and run sqlapps_run.",
        ].join("\n");
    }
}

export class CliAgentAdapter implements AgentAdapter {
    public readonly id = "cli";
    public readonly label = "CLI / Terminal Agent";
    public readonly transport = "cli" as const;

    public buildLaunchInstruction(appDir: string, ideaPrompt: string): string {
        return [
            `Work in "${appDir}" using the sqlapps CLI:`,
            `Goal: ${ideaPrompt}`,
            "Commands: sqlapps apply-schema, sqlapps run, sqlapps status, sqlapps logs, sqlapps deploy-plan.",
        ].join("\n");
    }
}
