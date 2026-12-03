/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

export type AppPart = "db" | "api" | "ui" | "host";

export type RunMode = "host" | "devcontainer";

/**
 * The app's layout (see the layout kit, kit/AppShell.tsx). "auto" leaves the choice to the agent;
 * "list-form" and "admin-table" are older names for "workspace" and "grid".
 */
export type UiTemplateId =
    | "auto"
    | "workspace"
    | "dashboard"
    | "board"
    | "calendar"
    | "grid"
    | "list-form"
    | "admin-table";

/** The layouts an app can have, without the older names. */
export const APP_LAYOUTS = ["auto", "workspace", "dashboard", "board", "calendar", "grid"] as const;

export type AppLayout = (typeof APP_LAYOUTS)[number];

/** The accent a new app gets when none is given. */
export const DEFAULT_ACCENT = "#2563eb";

export type SqlAppVersionTag = string;

export interface ToolResult<TDetails = Record<string, unknown>> {
    ok: boolean;
    step: string;
    message: string;
    fix?: string;
    details?: TDetails;
    runLogPath?: string;
}

export interface RunLogEntry {
    timestamp: string;
    tool: string;
    step: string;
    ok: boolean;
    durationMs: number;
    message: string;
    fix?: string;
    details?: Record<string, unknown>;
}

export interface SqlAppPorts {
    sql: number;
    dab: number;
    ui: number;
}

export interface SqlAppOnlineState {
    host: string;
    region: string;
    url?: string;
    apiUrl?: string;
    resourceGroup?: string;
    sqlServerFqdn?: string;
    /** Entra tenant of the Azure resources (Azure hosts). */
    tenantId?: string;
    /** Azure subscription of the resources (Azure hosts). */
    subscriptionId?: string;
    /** The container apps that serve the app (Container Apps host). */
    containerAppNames?: string[];
    /** The container registry with the app's images (Container Apps host). */
    acrName?: string;
    /** The Builder app (App Service Builder host). */
    builderAppName?: string;
    /** The managed identity the app reads the database with (Azure hosts). */
    identityName?: string;
    /** Who deployed the app: the Entra admin of the Azure SQL server (Azure hosts). */
    sqlAdminUpn?: string;
    fabricWorkspaceId?: string;
    fabricItemId?: string;
    /** Entra tenant the Fabric item lives in (from rayfin/.deployments.json). */
    fabricTenantId?: string;
    /** The Fabric data app's SQL database (a child item), saved after a deploy. */
    fabricSqlDatabaseId?: string;
    fabricSqlServerFqdn?: string;
    fabricSqlDatabaseName?: string;
    /** Fabric portal link to the item, where people can also manage sharing. */
    fabricPortalUrl?: string;
    /** Per-app Entra app registration used for visitor sign-in (Azure hosts). */
    entraAppId?: string;
    entraAppObjectId?: string;
    entraServicePrincipalId?: string;
    lastDeployedMigration?: number;
    lastDeployedCommit?: string;
    /** Git tree of the app folder when it was deployed; changes are counted against it. */
    lastDeployedTree?: string;
    lastDeployedAt?: string;
}

export interface SqlAppConfig {
    schemaVersion: number;
    sqlappsVersion: SqlAppVersionTag;
    name: string;
    databaseName: string;
    stack: string;
    uiTemplate: UiTemplateId;
    host?: string;
    ports: SqlAppPorts;
    online?: SqlAppOnlineState;
}

export interface ColumnSpec {
    name: string;
    type: string;
    nullable?: boolean;
    primaryKey?: boolean;
    identity?: boolean;
    defaultSql?: string;
    unique?: boolean;
    check?: string;
    references?: {
        table: string;
        schema?: string;
        column: string;
    };
}

export type DabAction = "create" | "read" | "update" | "delete" | "*";

export interface EntityPermissionSpec {
    role: string;
    actions: DabAction[];
}

export interface EntitySpec {
    name: string;
    schema?: string;
    tableName?: string;
    columns: ColumnSpec[];
    /**
     * When true, the table is created in SQL but not exposed through DAB.
     */
    internal?: boolean;
    /**
     * Roles & actions exposed via DAB. Defaults to authenticated full CRUD.
     */
    permissions?: EntityPermissionSpec[];
    restPath?: string;
    graphqlEnabled?: boolean;
    /**
     * Columns to drop from an existing table (their data is lost). An existing table keeps the
     * columns a request leaves out.
     */
    dropColumns?: string[];
}

export interface CreateAppInput {
    name: string;
    targetDir: string;
    stack?: string;
    uiTemplate?: UiTemplateId;
    /** The app's accent color, a CSS color such as "#2563eb". */
    accent?: string;
    host?: string;
    description?: string;
}

export interface ApplySchemaInput {
    appDir: string;
    migrationName?: string;
    /**
     * New tables, and changes to existing ones: new columns are added, listed columns change type
     * or NULL, `dropColumns` are dropped. May be empty when only dropping tables.
     */
    entities: EntitySpec[];
    /** Entities whose tables are dropped (their data is lost). */
    dropEntities?: string[];
    /**
     * When true, skips executing against the live local SQL container and DAB reload.
     * Useful for dry runs, offline authoring, and tests.
     */
    dryRun?: boolean;
}

export interface RunAppInput {
    appDir: string;
    mode?: RunMode;
    /**
     * When true, validates prerequisites and resolves ports without spawning processes.
     */
    dryRun?: boolean;
}

export interface StopAppInput {
    appDir: string;
}

export interface StatusInput {
    appDir: string;
}

export interface LogsInput {
    appDir: string;
    part: AppPart;
    where?: "local" | "online";
    lines?: number;
}

export interface DeployPlanInput {
    appDir: string;
    host: string;
    region?: string;
    authProvider?: "entra" | "github";
}

export interface DeployAppInput {
    appDir: string;
    host: string;
    region?: string;
    planId?: string;
    resourceGroup?: string;
    authProvider?: "entra" | "github";
    fabricWorkspace?: string;
    /** Fabric workspace GUID; wins over fabricWorkspace. Without both, the app's own workspace. */
    fabricWorkspaceId?: string;
    /** Entra tenant for Fabric when the account spans several (default: the `rayfin login` tenant). */
    fabricTenant?: string;
    /**
     * A redeploy that drops tables or columns online runs only with this set: their data is lost.
     * Ask the user first.
     */
    allowDataLoss?: boolean;
    dryRun?: boolean;
}

export interface ReportProgressInput {
    appDir: string;
    /** One short sentence about the work starting now, for example "Adding the stock list screen". */
    message: string;
    /** True when the app is built and runs locally. */
    done?: boolean;
    /** With done: the screens (pages or views) the app has, in plain words. */
    screens?: string[];
    /** With done: the rules the app enforces, in plain words. */
    rules?: string[];
}

export interface UpdateOnlineInput {
    appDir: string;
    approveRiskyChanges?: boolean;
    dryRun?: boolean;
}

export interface DeleteOnlineInput {
    appDir: string;
    confirm: boolean;
}

export interface ManageAccessInput {
    appDir: string;
    action: "list" | "add" | "remove";
    /** User UPN, email, or object ID; or `group:<name or object ID>`. Required for add/remove. */
    principal?: string;
}

export interface MigrationSummary {
    number: number;
    fileName: string;
    filePath: string;
    riskyOperations: string[];
}

export interface EntityExposureSummary {
    name: string;
    sourceObject: string;
    exposed: boolean;
    roles: string[];
    restPath?: string;
}

export interface ProcessState {
    running: boolean;
    pid?: number;
    port?: number;
    url?: string;
    healthy?: boolean;
}

export interface AppStatusDetails {
    config: SqlAppConfig;
    local: {
        db: ProcessState;
        api: ProcessState;
        ui: ProcessState;
    };
    migrations: MigrationSummary[];
    entities: EntityExposureSummary[];
    changesNotOnline: {
        pendingMigrations: MigrationSummary[];
        pendingCommits: string[];
        /** Files changed since the deployed tree; empty when no tree was recorded. */
        changedFiles: string[];
        /** The same files, each with how it changed. */
        fileChanges: { path: string; status: "added" | "modified" | "deleted" }[];
        totalCount: number;
    };
    online?: SqlAppOnlineState;
}

export interface DeployPlanResource {
    type: string;
    name: string;
    action: "create" | "update" | "reuse";
    cost: string;
    notes?: string;
}

export interface DeployPlan {
    planId: string;
    host: string;
    region: string;
    authProvider: "entra" | "github";
    dryRun: true;
    estimatedDurationSeconds: number;
    resources: DeployPlanResource[];
    steps: string[];
    warnings: string[];
    generatedArtifacts: string[];
}
