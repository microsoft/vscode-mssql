/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as vscode from "vscode";
import * as fs from "fs/promises";
import * as path from "path";
import { RequestType } from "vscode-jsonrpc";
import type MainController from "../controllers/mainController";
import type { AgentPluginsInstaller } from "../agentPlugins/agentPluginsInstaller";
import {
    SqlAppCopyRequest,
    SqlAppGetBriefRequest,
    SqlAppOpenExternalRequest,
    SqlAppPickFileRequest,
    SqlAppRunToolRequest,
    SqlAppSendToCopilotRequest,
    SqlAppToolId,
    BuildTarget,
    DeepLinkArrival,
} from "../sharedInterfaces/sqlApp/sqlApp";
import type { SqlAppCatalogService } from "./sqlAppCatalogService";
import type { SqlAppConnections } from "./sqlAppConnections";
import type { SqlAppProject } from "./sqlAppProject";
import { bundledBriefFileName, recordFileName, recordFolder } from "./sqlAppModel";
import { boardFile, boardWorkspaceUrl } from "./sqlAppBoard";
import { sendToCopilot } from "./sqlAppCopilot";
import { cmdDeployNewDatabase } from "../constants/constants";
import { DeploymentType } from "../sharedInterfaces/deployment";
import { SchemaDesignerWebviewManager } from "../schemaDesigner/schemaDesignerWebviewManager";
import { SchemaDesigner } from "../sharedInterfaces/schemaDesigner";
import { SqlApp as Loc } from "../constants/locConstants";
import { TelemetryActions } from "../sharedInterfaces/telemetry";
import { sendSqlAppEvent } from "./sqlAppTelemetry";
import { logger } from "../models/logger";
import { getErrorMessage } from "../utils/utils";

/** What the panels need from the feature's coordinator (SqlAppManager). */
export interface SqlAppHost {
    readonly context: vscode.ExtensionContext;
    readonly mainController: MainController;
    readonly catalogService: SqlAppCatalogService;
    readonly connections: SqlAppConnections;
    readonly output: vscode.OutputChannel;
    skillsInstaller(): AgentPluginsInstaller | undefined;
    /** The open project, if this window has one. */
    project(): SqlAppProject | undefined;
    openGallery(options: {
        source: string;
        route?:
            | { page: "gallery" }
            | { page: "detail"; templateId: string }
            | { page: "build"; target: BuildTarget };
        deepLink?: DeepLinkArrival;
    }): void;
    openProject(options?: { focusPromptId?: string; source?: string }): Promise<void>;
    removeProject(): Promise<void>;
}

/** Reads a bundled brief by its Hub path ("build/crm-lite.md"). */
export async function readBundledBrief(
    context: vscode.ExtensionContext,
    briefPath: string,
): Promise<string | undefined> {
    const file = bundledBriefFileName(briefPath);
    if (!file) {
        return undefined;
    }
    try {
        return await fs.readFile(
            path.join(context.extensionPath, "media", "sqlApp", "briefs", file),
            "utf8",
        );
    } catch {
        return undefined;
    }
}

interface RequestTarget {
    onRequest<P, R, E>(type: RequestType<P, R, E>, handler: (params: P) => R | Promise<R>): void;
}

/** The requests both panels answer. */
export function registerSqlAppRequests(controller: RequestTarget, host: SqlAppHost): void {
    controller.onRequest(SqlAppCopyRequest.type, async ({ text, kind, id }) => {
        await vscode.env.clipboard.writeText(text);
        if (kind === "short" || kind === "full" || kind === "idea" || kind === "prompt") {
            sendSqlAppEvent(TelemetryActions.SqlAppAgentHandoff, {
                how: "copy",
                kind,
                ...(id && /^[a-z0-9-]{1,60}$/.test(id) ? { id } : {}),
            });
        }
        return true;
    });

    controller.onRequest(SqlAppOpenExternalRequest.type, async ({ url }) => {
        if (/^https?:\/\//i.test(url)) {
            await vscode.env.openExternal(vscode.Uri.parse(url));
        }
    });

    controller.onRequest(SqlAppGetBriefRequest.type, ({ path: briefPath }) =>
        readBundledBrief(host.context, briefPath),
    );

    controller.onRequest(SqlAppRunToolRequest.type, ({ tool, arg }) =>
        runSqlAppTool(host, tool, arg),
    );

    controller.onRequest(SqlAppSendToCopilotRequest.type, async ({ text, kind }) => {
        const sent = await sendToCopilot(text);
        sendSqlAppEvent(TelemetryActions.SqlAppAgentHandoff, {
            how: sent ? "run" : "copyFallback",
            kind,
        });
        return sent;
    });

    controller.onRequest(SqlAppPickFileRequest.type, async ({ filters }) => {
        const folder = host.project()?.folder ?? vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
        const picked = await vscode.window.showOpenDialog({
            canSelectFiles: true,
            canSelectFolders: false,
            canSelectMany: false,
            defaultUri: folder ? vscode.Uri.file(folder) : undefined,
            filters,
        });
        if (!picked?.[0]) {
            return undefined;
        }
        const relative = folder ? path.relative(folder, picked[0].fsPath) : picked[0].fsPath;
        return relative.split(path.sep).join("/");
    });
}

async function openSchemaDesigner(
    host: SqlAppHost,
    view: SchemaDesigner.SchemaDesignerActiveView,
): Promise<boolean> {
    const project = host.project();
    const connectionId = project?.database.connectionId;
    if (!project || !connectionId) {
        return false;
    }
    const node = await host.connections.reveal(connectionId);
    if (!node) {
        return false;
    }
    const designer = await SchemaDesignerWebviewManager.getInstance().getSchemaDesigner(
        host.context,
        host.mainController,
        host.mainController.schemaDesignerService,
        project.database.databaseName ?? "appdb",
        node,
    );
    designer.showView(view);
    designer.revealToForeground();
    return true;
}

/** Opens an existing extension feature or VS Code surface for the panels. */
export async function runSqlAppTool(
    host: SqlAppHost,
    tool: SqlAppToolId,
    arg?: string,
): Promise<void> {
    const project = host.project();
    try {
        switch (tool) {
            case "schemaDesigner":
            case "dataApiBuilder":
                if (
                    !(await openSchemaDesigner(
                        host,
                        tool === "schemaDesigner"
                            ? SchemaDesigner.SchemaDesignerActiveView.SchemaDesigner
                            : SchemaDesigner.SchemaDesignerActiveView.Dab,
                    ))
                ) {
                    await vscode.commands.executeCommand("objectExplorer.focus");
                    void vscode.window.showInformationMessage(Loc.noProjectConnection);
                }
                return;
            case "performanceDashboard": {
                const id = project?.database.connectionId;
                const node = id ? await host.connections.reveal(id) : undefined;
                if (node) {
                    host.mainController.onOpenPerformanceDashboard(node);
                } else {
                    void vscode.window.showInformationMessage(Loc.noProjectConnection);
                }
                return;
            }
            case "connections": {
                const id = project?.database.connectionId;
                if (id && (await host.connections.reveal(id))) {
                    return;
                }
                await vscode.commands.executeCommand("objectExplorer.focus");
                return;
            }
            case "deploymentWizard":
                await vscode.commands.executeCommand(cmdDeployNewDatabase);
                return;
            case "localToCloud":
                sendSqlAppEvent(TelemetryActions.SqlAppDeployStarted, { step: "deployDb" });
                await vscode.commands.executeCommand(cmdDeployNewDatabase, {
                    deploymentType: DeploymentType.LocalToCloud,
                });
                return;
            case "openWorkspace": {
                const url = boardWorkspaceUrl(arg ?? "");
                if (url) {
                    await vscode.env.openExternal(vscode.Uri.parse(url));
                    sendSqlAppEvent(TelemetryActions.SqlAppOpened, {
                        source: "browser",
                        template: "task-board",
                    });
                }
                return;
            }
            case "boardBrief":
            case "boardGuide":
            case "boardModel": {
                if (project?.board?.kind !== "ready") return;
                const { receipt } = project.board;
                if (
                    tool === "boardBrief" &&
                    (receipt.kind !== "record" || !receipt.brief || receipt.brief === "unmatched")
                )
                    return;
                const names = {
                    boardGuide: "README.md",
                    boardModel: "model/app.json",
                    boardBrief: "BRIEF.md",
                };
                try {
                    const file = await boardFile(project.folder, names[tool]);
                    await vscode.window.showTextDocument(vscode.Uri.file(file));
                } catch {
                    // File errors can include the path to a private project.
                    void vscode.window.showErrorMessage(Loc.toolFailed);
                }
                return;
            }
            case "openTerminal": {
                const cwd = project?.folder ?? vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
                vscode.window.createTerminal({ name: Loc.outputChannelName, cwd }).show();
                return;
            }
            case "openBrief":
            case "openRecord": {
                if (!project) {
                    return;
                }
                const file =
                    tool === "openBrief"
                        ? path.join(project.folder, "BRIEF.md")
                        : path.join(project.folder, recordFolder, recordFileName);
                await vscode.window.showTextDocument(vscode.Uri.file(file));
                return;
            }
            case "openFolder": {
                const folder = project?.folder;
                if (folder) {
                    await vscode.commands.executeCommand("revealFileInOS", vscode.Uri.file(folder));
                }
                return;
            }
            case "showOutput":
                host.output.show(true);
                return;
            case "openHub": {
                const base = host.catalogService.catalog.hubBaseUrl.replace(/\/$/, "");
                const id = arg && /^[a-z0-9-]{1,60}$/.test(arg) ? `${arg}/` : "";
                await vscode.env.openExternal(vscode.Uri.parse(`${base}/templates/${id}`));
                return;
            }
            case "openGallery":
                host.openGallery({ source: "project" });
                return;
            case "removeProject":
                await host.removeProject();
                return;
        }
    } catch (error) {
        logger.error(`SQL app: ${tool} failed: ${getErrorMessage(error)}`);
        host.output.appendLine(`${tool}: ${getErrorMessage(error)}`);
        void vscode.window.showErrorMessage(Loc.toolFailed);
    }
}
