/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import type { SqlAppsEngine } from "../core/sqlAppsEngine";
import type {
    ApplySchemaInput,
    CreateAppInput,
    DeleteOnlineInput,
    ManageAccessInput,
    DeployAppInput,
    DeployPlanInput,
    LogsInput,
    ReportProgressInput,
    RunAppInput,
    StatusInput,
    StopAppInput,
    ToolResult,
} from "../types";

/** MCP tool annotations (protocol 2025-03-26+). Clients use them to decide when to ask the user. */
export interface SqlAppToolAnnotations {
    readOnlyHint: boolean;
    destructiveHint?: boolean;
    idempotentHint?: boolean;
    openWorldHint: boolean;
}

export interface SqlAppToolDefinition {
    name: string;
    title: string;
    description: string;
    annotations: SqlAppToolAnnotations;
    inputSchema: Record<string, unknown>;
}

/**
 * Tools that can take longer than an MCP client waits for one call. Over MCP they run as jobs:
 * see SqlAppJobManager in core/jobs.ts and `sqlapps_job_status`.
 */
export const LONG_RUNNING_SQLAPPS_TOOLS: ReadonlySet<string> = new Set([
    "sqlapps_apply_schema",
    "sqlapps_run",
    "sqlapps_deploy",
    "sqlapps_delete_online",
]);

export const SQLAPPS_JOB_STATUS_TOOL = "sqlapps_job_status";

export const SQLAPPS_TOOL_DEFINITIONS: SqlAppToolDefinition[] = [
    {
        name: "sqlapps_create",
        title: "Create SQL App",
        annotations: {
            readOnlyHint: false,
            destructiveHint: false,
            idempotentHint: false,
            openWorldHint: false,
        },
        description:
            "Copies a bundled SQL Apps boilerplate into an empty directory and initializes sqlapp.json, db/migrations/, dab/dab-config.json, and app/.",
        inputSchema: {
            type: "object",
            required: ["name", "targetDir"],
            properties: {
                name: { type: "string", description: "Short app name (letters, digits, hyphens)." },
                targetDir: {
                    type: "string",
                    description: "Absolute or relative empty folder path.",
                },
                stack: {
                    type: "string",
                    description: "Swappable UI stack id (default: react-vite).",
                },
                uiTemplate: {
                    type: "string",
                    enum: ["auto", "workspace", "dashboard", "board", "calendar", "grid"],
                    description:
                        "The app's layout (default: auto, which the agent then sets in theme.ts).",
                },
                accent: {
                    type: "string",
                    description: 'The accent color, a CSS color such as "#2563eb".',
                },
                host: {
                    type: "string",
                    description: "Preferred deploy target id (default: app-service-builder).",
                },
                description: { type: "string", description: "Short description of the app." },
            },
        },
    },
    {
        name: "sqlapps_apply_schema",
        title: "Apply schema",
        annotations: {
            readOnlyHint: false,
            destructiveHint: true,
            idempotentHint: false,
            openWorldHint: false,
        },
        description:
            "Applies entity descriptions to the app. Azure stacks: generates a numbered forward-only SQL migration in db/migrations/ and matching dab/dab-config.json entities atomically. A new entity creates its table. An existing entity changes its table: columns it does not have are added (NOT NULL needs defaultSql), listed columns change type or NULL, columns left out stay, and dropColumns are dropped. dropEntities drops tables. Dropping loses data online at the next deploy. fabric-rayfin: writes Rayfin data model classes in rayfin/data (send the full entity: the class is rewritten; Rayfin creates and migrates the tables on deploy; roles are limited to anonymous and authenticated).",
        inputSchema: {
            type: "object",
            required: ["appDir", "entities"],
            properties: {
                appDir: { type: "string", description: "SQL App project directory." },
                migrationName: { type: "string", description: "Short migration slug." },
                dryRun: {
                    type: "boolean",
                    description: "Skip live database/DAB execution (default: false).",
                },
                dropEntities: {
                    type: "array",
                    items: { type: "string" },
                    description: "Entities whose tables are dropped (their data is lost).",
                },
                entities: {
                    type: "array",
                    description:
                        "Entities to create or change, and optionally expose via DAB. May be empty when only dropping tables.",
                    items: {
                        type: "object",
                        required: ["name", "columns"],
                        properties: {
                            name: { type: "string" },
                            schema: { type: "string" },
                            tableName: { type: "string" },
                            internal: { type: "boolean" },
                            restPath: { type: "string" },
                            graphqlEnabled: { type: "boolean" },
                            dropColumns: {
                                type: "array",
                                items: { type: "string" },
                                description:
                                    "Existing table only: columns to drop (their data is lost).",
                            },
                            columns: {
                                type: "array",
                                items: {
                                    type: "object",
                                    required: ["name", "type"],
                                    properties: {
                                        name: { type: "string" },
                                        type: { type: "string" },
                                        nullable: { type: "boolean" },
                                        primaryKey: { type: "boolean" },
                                        identity: { type: "boolean" },
                                        defaultSql: { type: "string" },
                                        unique: { type: "boolean" },
                                        check: { type: "string" },
                                        references: {
                                            type: "object",
                                            required: ["table", "column"],
                                            properties: {
                                                table: { type: "string" },
                                                schema: { type: "string" },
                                                column: { type: "string" },
                                            },
                                        },
                                    },
                                },
                            },
                            permissions: {
                                type: "array",
                                items: {
                                    type: "object",
                                    required: ["role", "actions"],
                                    properties: {
                                        role: { type: "string" },
                                        actions: { type: "array", items: { type: "string" } },
                                    },
                                },
                            },
                        },
                    },
                },
            },
        },
    },
    {
        name: "sqlapps_run",
        title: "Run app locally",
        annotations: {
            readOnlyHint: false,
            destructiveHint: false,
            idempotentHint: true,
            openWorldHint: true,
        },
        description:
            "Runs the app locally and waits until healthy. react-vite: local SQL container + Data API builder (simulated signed-in user) + Vite. fabric-rayfin: runs `rayfin dev` (needs `rayfin login`); the first run creates a Fabric workspace named <app>-<timestamp> with the app's backend and database, which the deployed app later shares.",
        inputSchema: {
            type: "object",
            required: ["appDir"],
            properties: {
                appDir: { type: "string", description: "SQL App project directory." },
                mode: {
                    type: "string",
                    enum: ["host", "devcontainer"],
                    description: "Local execution mode (default: host).",
                },
                dryRun: {
                    type: "boolean",
                    description: "Resolve ports without spawning processes.",
                },
            },
        },
    },
    {
        name: "sqlapps_stop",
        title: "Stop local app",
        annotations: {
            readOnlyHint: false,
            destructiveHint: false,
            idempotentHint: true,
            openWorldHint: false,
        },
        description: "Stops this SQL App's local DAB and UI processes.",
        inputSchema: {
            type: "object",
            required: ["appDir"],
            properties: {
                appDir: { type: "string", description: "SQL App project directory." },
            },
        },
    },
    {
        name: "sqlapps_status",
        title: "App status",
        annotations: {
            readOnlyHint: true,
            openWorldHint: false,
        },
        description:
            "Reports local process health, migrations, DAB API entity exposure, online state, and changes not online.",
        inputSchema: {
            type: "object",
            required: ["appDir"],
            properties: {
                appDir: { type: "string", description: "SQL App project directory." },
            },
        },
    },
    {
        name: "sqlapps_logs",
        title: "App logs",
        annotations: {
            readOnlyHint: true,
            openWorldHint: true,
        },
        description:
            "Returns recent log lines for one part (db, api, ui, host), locally or online.",
        inputSchema: {
            type: "object",
            required: ["appDir", "part"],
            properties: {
                appDir: { type: "string", description: "SQL App project directory." },
                part: { type: "string", enum: ["db", "api", "ui", "host"] },
                where: { type: "string", enum: ["local", "online"] },
                lines: { type: "number" },
            },
        },
    },
    {
        name: "sqlapps_deploy_plan",
        title: "Deployment plan",
        annotations: {
            readOnlyHint: true,
            openWorldHint: false,
        },
        description:
            "Produces a dry-run deployment plan listing resources, costs, warnings, and generated target artifacts without modifying Azure.",
        inputSchema: {
            type: "object",
            required: ["appDir", "host"],
            properties: {
                appDir: { type: "string", description: "SQL App project directory." },
                host: {
                    type: "string",
                    description:
                        "Deploy target id (app-service-builder, app-service, container-apps, fabric-rayfin).",
                },
                region: { type: "string", description: "Azure region (e.g., westus2)." },
                authProvider: { type: "string", enum: ["entra", "github"] },
            },
        },
    },
    {
        name: "sqlapps_deploy",
        title: "Deploy app",
        annotations: {
            readOnlyHint: false,
            destructiveHint: true,
            idempotentHint: false,
            openWorldHint: true,
        },
        description:
            "Deploys the app. Azure hosts (app-service-builder, container-apps): provisions free-tier Azure SQL (Entra-only, managed identity), applies migrations, runs Data API builder, and requires Entra sign-in (only the deployer by default). fabric-rayfin: runs `rayfin up` into a Fabric workspace, which creates or migrates the tables from rayfin/data and requires Fabric sign-in. Needs `rayfin login` first.",
        inputSchema: {
            type: "object",
            required: ["appDir", "host"],
            properties: {
                appDir: { type: "string", description: "SQL App project directory." },
                host: {
                    type: "string",
                    enum: ["app-service-builder", "container-apps", "fabric-rayfin"],
                },
                region: { type: "string", description: "Azure region (default: westus2)." },
                resourceGroup: { type: "string", description: "Optional rg-sqlapps-* name." },
                fabricWorkspace: {
                    type: "string",
                    description:
                        "Fabric workspace display name. Default: the workspace sqlapps_run created for the app, else My workspace. Use a shared workspace (not My workspace) so sqlapps_access can add people.",
                },
                fabricTenant: {
                    type: "string",
                    description:
                        "Entra tenant ID for Fabric, only when the account spans several tenants (default: the `rayfin login` tenant).",
                },
                allowDataLoss: {
                    type: "boolean",
                    description:
                        "Required for a redeploy that drops tables or columns online (their data is lost). Ask the user first.",
                },
                dryRun: { type: "boolean" },
            },
        },
    },
    {
        name: "sqlapps_access",
        title: "Manage app access",
        annotations: {
            readOnlyHint: false,
            destructiveHint: true,
            idempotentHint: false,
            openWorldHint: true,
        },
        description:
            "Lists, grants, or revokes who may use the deployed app (Entra users or groups). Azure hosts: only assigned people can sign in; the deployer is assigned by default. fabric-rayfin: adds or removes Viewers on the Fabric workspace (personal My workspace cannot be shared this way). No redeploy needed.",
        inputSchema: {
            type: "object",
            required: ["appDir", "action"],
            properties: {
                appDir: { type: "string", description: "SQL App project directory." },
                action: { type: "string", enum: ["list", "add", "remove"] },
                principal: {
                    type: "string",
                    description:
                        "For add/remove: user email, UPN, or object ID, or group:<name or object ID>. External people must be invited as tenant guests first.",
                },
            },
        },
    },
    {
        name: "sqlapps_delete_online",
        title: "Delete online resources",
        annotations: {
            readOnlyHint: false,
            destructiveHint: true,
            idempotentHint: true,
            openWorldHint: true,
        },
        description:
            "Deletes all online Azure or Fabric resources created by this SQL App (requires confirm: true).",
        inputSchema: {
            type: "object",
            required: ["appDir", "confirm"],
            properties: {
                appDir: { type: "string", description: "SQL App project directory." },
                confirm: { type: "boolean", description: "Must be true to delete." },
            },
        },
    },
    {
        name: "sqlapps_report_progress",
        title: "Report build progress",
        annotations: {
            readOnlyHint: false,
            destructiveHint: false,
            idempotentHint: true,
            openWorldHint: false,
        },
        description:
            'Tells the user what you are doing while you build the app; VS Code shows it on the app\'s build page. Call it each time you start a new piece of work, with one short sentence in plain words (for example "Adding the stock list screen"). When the app is built and runs locally (sqlapps_run is healthy), call it once more with done: true, the screens the app has, and the rules it enforces.',
        inputSchema: {
            type: "object",
            required: ["appDir", "message"],
            properties: {
                appDir: { type: "string", description: "SQL App project directory." },
                message: {
                    type: "string",
                    description: "One short sentence about the work you are starting.",
                },
                done: {
                    type: "boolean",
                    description: "True when the app is built and runs locally.",
                },
                screens: {
                    type: "array",
                    items: { type: "string" },
                    description:
                        'With done: the screens (pages or views) the app has, for example "Stock list".',
                },
                rules: {
                    type: "array",
                    items: { type: "string" },
                    description:
                        'With done: the rules the app enforces, for example "Stock can\'t go below zero".',
                },
            },
        },
    },
    {
        name: SQLAPPS_JOB_STATUS_TOOL,
        title: "Wait for a SQL Apps job",
        annotations: {
            readOnlyHint: true,
            openWorldHint: false,
        },
        description:
            'Waits for a long SQL Apps tool call (deploy, run, delete online, apply schema) that returned state "running" and a jobId. Returns the tool\'s final result when the job is done, or the steps completed so far if it is still running; call it again until state is not "running". Deploys usually take 1-5 minutes, Fabric deploys up to 15.',
        inputSchema: {
            type: "object",
            required: ["jobId"],
            properties: {
                jobId: { type: "string", description: "The jobId from the running tool result." },
                waitSeconds: {
                    type: "number",
                    description:
                        "How long to wait for the job before returning (default 25, max 50).",
                },
            },
        },
    },
];

export async function dispatchSqlAppTool(
    engine: SqlAppsEngine,
    toolName: string,
    args: Record<string, unknown>,
): Promise<ToolResult<unknown>> {
    switch (toolName) {
        case "sqlapps_create":
            return engine.create(args as unknown as CreateAppInput);
        case "sqlapps_apply_schema":
            return engine.applySchema(args as unknown as ApplySchemaInput);
        case "sqlapps_run":
            return engine.run(args as unknown as RunAppInput);
        case "sqlapps_stop":
            return engine.stop(args as unknown as StopAppInput);
        case "sqlapps_status":
            return engine.status(args as unknown as StatusInput);
        case "sqlapps_logs":
            return engine.logs(args as unknown as LogsInput);
        case "sqlapps_deploy_plan":
            return engine.deployPlan(args as unknown as DeployPlanInput);
        case "sqlapps_deploy":
            return engine.deploy(args as unknown as DeployAppInput);
        case "sqlapps_access":
            return engine.manageAccess(args as unknown as ManageAccessInput);
        case "sqlapps_delete_online":
            return engine.deleteOnline(args as unknown as DeleteOnlineInput);
        case "sqlapps_report_progress":
            return engine.reportProgress(args as unknown as ReportProgressInput);
        default:
            return {
                ok: false,
                step: "dispatch",
                message: `Unknown SQL Apps tool "${toolName}".`,
                fix: `Use one of: ${SQLAPPS_TOOL_DEFINITIONS.map((t) => t.name).join(", ")}.`,
            };
    }
}
