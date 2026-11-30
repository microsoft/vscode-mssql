/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

export type AppPart = "db" | "api" | "ui" | "host";

export type RunMode = "host" | "devcontainer";

export type UiTemplateId = "list-form" | "dashboard" | "admin-table";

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
    fabricWorkspaceId?: string;
    fabricItemId?: string;
    /** Entra tenant the Fabric item lives in (from rayfin/.deployments.json). */
    fabricTenantId?: string;
    /** Fabric portal link to the item, where people can also manage sharing. */
    fabricPortalUrl?: string;
    /** Per-app Entra app registration used for visitor sign-in (Azure hosts). */
    entraAppId?: string;
    entraAppObjectId?: string;
    entraServicePrincipalId?: string;
    lastDeployedMigration?: number;
    lastDeployedCommit?: string;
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
}

export interface CreateAppInput {
    name: string;
    targetDir: string;
    stack?: string;
    uiTemplate?: UiTemplateId;
    host?: string;
    description?: string;
}

export interface ApplySchemaInput {
    appDir: string;
    migrationName?: string;
    entities: EntitySpec[];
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
    /** Entra tenant for Fabric when the account spans several (default: the `rayfin login` tenant). */
    fabricTenant?: string;
    dryRun?: boolean;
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
