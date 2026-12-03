/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import type { DeployPlan, DeployPlanInput, SqlAppConfig, UiTemplateId } from "../types";

export interface PrerequisiteCheck {
    name: string;
    command: string;
    ok: boolean;
    version?: string;
    fix?: string;
}

/**
 * Swappable UI framework / boilerplate contract.
 * Everything outside `app/` (db/, dab/, /api proxy, auth) is stack-agnostic.
 */
export interface StackProvider {
    readonly id: string;
    readonly label: string;
    readonly kind: "static" | "integrated";
    readonly defaultPort: number;
    readonly buildOutputDir: string;
    readonly supportedTemplates: UiTemplateId[];
    readonly templateRootDir: string;
    /**
     * The folder (in the app) that holds the UI source: the layout kit and the shared generated
     * components are copied into it. Undefined when the stack has no shared UI.
     */
    readonly uiSourceDir?: string;
    getInstallCommand(): { command: string; args: string[]; cwdSubdir: string };
    getDevCommand(
        port: number,
        dabPort: number,
    ): {
        command: string;
        args: string[];
        cwdSubdir: string;
        env: Record<string, string>;
    };
    getBuildCommand(): { command: string; args: string[]; cwdSubdir: string };
    checkPrerequisites(): Promise<PrerequisiteCheck[]>;
}

export interface DeployTargetCapabilities {
    requiresStaticUi: boolean;
    managesOwnDatabase: boolean;
    authModes: Array<"entra" | "github">;
    supportedRegions: string[];
    defaultRegion: string;
    preview: boolean;
    limitsSummary: string;
}

export interface PreflightResult {
    ok: boolean;
    checks: PrerequisiteCheck[];
    warnings: string[];
}

/**
 * Swappable cloud deployment target contract.
 * Phase 1 provides dry-run preflight & plan() across targets; later phases add live deploy/update/delete.
 */
export interface DeployTargetProvider {
    readonly id: string;
    readonly label: string;
    readonly capabilities: DeployTargetCapabilities;
    preflight(config: SqlAppConfig, region?: string): Promise<PreflightResult>;
    plan(config: SqlAppConfig, input: DeployPlanInput): Promise<DeployPlan>;
    renderRecipeFiles(config: SqlAppConfig, region: string): Record<string, string>;
}

/**
 * Swappable coding-agent integration descriptor.
 * All agents call the same core tools via VS Code LM tools, MCP, or CLI.
 */
export interface AgentAdapter {
    readonly id: string;
    readonly label: string;
    readonly transport: "vscode-lm" | "mcp-stdio" | "cli";
    buildLaunchInstruction(appDir: string, ideaPrompt: string): string;
}
