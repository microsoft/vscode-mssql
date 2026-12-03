/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as vscode from "vscode";
import which = require("which");

import { SqlAppAgentId, SqlAppAgentOption } from "../sharedInterfaces/sqlAppsNewApp";

/**
 * How each coding agent is found: its VS Code extension, its command-line tool, or both. An agent
 * is available when either one is installed.
 */
export const SQL_APP_AGENTS: {
    id: SqlAppAgentId;
    extensionId?: string;
    command?: string;
}[] = [
    { id: "copilot", extensionId: "GitHub.copilot-chat" },
    { id: "copilotCli", command: "copilot" },
    { id: "claudeCode", extensionId: "anthropic.claude-code", command: "claude" },
    { id: "codex", extensionId: "openai.chatgpt", command: "codex" },
];

export const defaultSqlAppAgent: SqlAppAgentId = "copilot";

export async function isCommandOnPath(command: string): Promise<boolean> {
    try {
        return (await which(command, { nothrow: true })) !== null;
    } catch {
        return false;
    }
}

export interface AgentLookups {
    hasExtension: (extensionId: string) => boolean;
    isOnPath: (command: string) => Promise<boolean>;
}

const defaultLookups: AgentLookups = {
    hasExtension: (extensionId) => vscode.extensions.getExtension(extensionId) !== undefined,
    isOnPath: isCommandOnPath,
};

/** Detects which agents are installed. Never throws: an agent that cannot be checked is unavailable. */
export async function detectSqlAppAgents(
    lookups: AgentLookups = defaultLookups,
): Promise<SqlAppAgentOption[]> {
    return Promise.all(
        SQL_APP_AGENTS.map(async (agent) => {
            const hasExtension =
                agent.extensionId !== undefined && lookups.hasExtension(agent.extensionId);
            const available =
                hasExtension ||
                (agent.command !== undefined && (await lookups.isOnPath(agent.command)));
            return { id: agent.id, available };
        }),
    );
}
