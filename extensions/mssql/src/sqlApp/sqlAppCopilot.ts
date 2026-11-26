/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as vscode from "vscode";
import { cmdOpenGithubChat } from "../constants/constants";
import { logger } from "../models/logger";
import { getErrorMessage } from "../utils/utils";

export const copilotChatExtensionId = "github.copilot-chat";

/** Whether the chat command is registered yet (it can lag behind activation after a reload). */
export async function isChatAvailable(): Promise<boolean> {
    const commands = await vscode.commands.getCommands(true);
    return commands.includes(cmdOpenGithubChat);
}

/** Waits up to `timeoutMs` for the chat command to be registered. */
export async function waitForChat(timeoutMs = 8_000): Promise<boolean> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
        if (await isChatAvailable()) {
            return true;
        }
        if (Date.now() > deadline) {
            return false;
        }
        await new Promise((resolve) => setTimeout(resolve, 500));
    }
}

/**
 * The Copilot handoff (D8), the same as the Query Performance Dashboard's: the text goes to the
 * clipboard first, then to Copilot agent mode, which sends it at once. A click on Build or Run
 * is the consent. Returns false when chat is not available (the text is still copied).
 */
export async function sendToCopilot(text: string): Promise<boolean> {
    await vscode.env.clipboard.writeText(text);
    if (!(await isChatAvailable())) {
        return false;
    }
    try {
        await vscode.commands.executeCommand(cmdOpenGithubChat, { query: text, mode: "agent" });
        return true;
    } catch (error) {
        logger.warn(`SQL app: could not open Copilot chat: ${getErrorMessage(error)}`);
        return false;
    }
}

/** Copilot Chat installed, and a Copilot language model available (which needs sign-in). */
export async function probeCopilot(
    timeoutMs = 5_000,
): Promise<{ installed: boolean; signedIn: boolean }> {
    const installed = !!vscode.extensions.getExtension(copilotChatExtensionId);
    if (!installed) {
        return { installed, signedIn: false };
    }
    try {
        const models = await Promise.race([
            vscode.lm.selectChatModels({ vendor: "copilot" }),
            new Promise<vscode.LanguageModelChat[]>((resolve) =>
                setTimeout(() => resolve([]), timeoutMs),
            ),
        ]);
        return { installed, signedIn: models.length > 0 };
    } catch {
        return { installed, signedIn: false };
    }
}

/** Opens Copilot's own setup and sign-in flow. */
export async function signInToCopilot(): Promise<void> {
    for (const command of ["workbench.action.chat.triggerSetup", "github.copilot.signIn"]) {
        try {
            await vscode.commands.executeCommand(command);
            return;
        } catch {
            // Try the next one.
        }
    }
    await vscode.commands.executeCommand(cmdOpenGithubChat);
}
