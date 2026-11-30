/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import type {
    ApplySchemaInput,
    AppStatusDetails,
    CreateAppInput,
    DeleteOnlineInput,
    ManageAccessInput,
    DeployAppInput,
    DeployPlan,
    DeployPlanInput,
    LogsInput,
    RunAppInput,
    SqlAppConfig,
    SqlAppOnlineState,
    StatusInput,
    StopAppInput,
    ToolResult,
} from "../types";
import { ProviderRegistry } from "../providers/registry";
import { FabricRayfinStackProvider } from "../providers/stacks/fabricRayfinStack";
import { ReactViteStackProvider } from "../providers/stacks/reactViteStack";
import {
    AppServiceBuilderTargetProvider,
    ContainerAppsTargetProvider,
    FabricRayfinTargetProvider,
} from "../providers/targets/dryRunTargets";
import {
    CliAgentAdapter,
    McpAgentAdapter,
    VsCodeLmAgentAdapter,
} from "../providers/agents/defaultAgents";
import { deleteAppOnline, deployAppOnline } from "./cloudDeploy";
import { grantAccess, listAccess, revokeAccess } from "./entraAccess";
import { applyPendingLocalMigrations, ensureLocalSqlContainer } from "./localSql";
import {
    DAB_CONFIG_REL_PATH,
    MIGRATIONS_REL_DIR,
    getCommitsSince,
    getNextMigrationNumber,
    listExposedEntities,
    listMigrations,
    readDabConfig,
    readSqlAppConfig,
    writeDabConfig,
    writeSqlAppConfig,
} from "./projectStore";
import { grantFabricAccess, listFabricAccess, revokeFabricAccess } from "./fabricAccess";
import { generateRayfinSchema, listRayfinEntities } from "./rayfinSchemaGenerator";
import { RunLogger } from "./runLog";
import { generateSchemaAndDab } from "./schemaGenerator";
import { copyTemplateDirectory } from "./templateEngine";
import {
    getLocalProcessStatus,
    readTailLines,
    startLocalHostRuntime,
    stopLocalHostRuntime,
} from "./localRuntime";

export const SQLAPPS_PACKAGE_VERSION = "0.0.1";

function isRayfinApp(appDir: string): boolean {
    try {
        return readSqlAppConfig(appDir).stack === "fabric-rayfin";
    } catch {
        return false;
    }
}

/** Tail of the newest `rayfin dev` diagnostic log (~/.rayfin/logs), without ANSI colour codes. */
function readLatestRayfinDevLog(lineCount: number): string[] {
    const dir = path.join(os.homedir(), ".rayfin", "logs");
    if (!fs.existsSync(dir)) {
        return [];
    }
    const latest = fs
        .readdirSync(dir)
        .filter((f) => /-dev-.*\.log$/.test(f))
        .map((f) => ({ f, t: fs.statSync(path.join(dir, f)).mtimeMs }))
        .sort((a, b) => b.t - a.t)[0];
    if (!latest) {
        return [];
    }
    return fs
        .readFileSync(path.join(dir, latest.f), "utf8")

        .replace(/\u001b\[[0-9;]*m/g, "")
        .split(/\r?\n/)
        .filter((l) => l.trim().length > 0)
        .slice(-lineCount);
}

function sanitizeAppName(rawName: string): string {
    const cleaned = rawName
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, "-")
        .replace(/^-+|-+$/g, "");
    if (!cleaned) {
        throw new Error(`Invalid app name "${rawName}". Use letters, digits, and hyphens.`);
    }
    return cleaned;
}

function toDatabaseName(appName: string): string {
    return `sqlapp_${appName.replace(/-/g, "_")}`;
}

export function createDefaultRegistry(templatesBaseDir?: string): ProviderRegistry {
    const registry = new ProviderRegistry();
    registry.registerStack(new ReactViteStackProvider(templatesBaseDir));
    registry.registerStack(new FabricRayfinStackProvider(templatesBaseDir));
    registry.registerTarget(new AppServiceBuilderTargetProvider(templatesBaseDir));
    registry.registerTarget(new ContainerAppsTargetProvider(templatesBaseDir));
    registry.registerTarget(new FabricRayfinTargetProvider());
    registry.registerAgent(new VsCodeLmAgentAdapter());
    registry.registerAgent(new McpAgentAdapter());
    registry.registerAgent(new CliAgentAdapter());
    return registry;
}

export class SqlAppsEngine {
    public readonly registry: ProviderRegistry;

    constructor(registry?: ProviderRegistry) {
        this.registry = registry ?? createDefaultRegistry();
    }

    public async create(input: CreateAppInput): Promise<ToolResult> {
        const start = Date.now();
        const appName = sanitizeAppName(input.name);
        const stackId = input.stack ?? "react-vite";
        const uiTemplate = input.uiTemplate ?? "list-form";
        const targetDir = path.resolve(input.targetDir);

        const stack = this.registry.getStack(stackId);
        if (!stack) {
            return {
                ok: false,
                step: "resolve-stack",
                message: `Unknown stack "${stackId}". Available stacks: ${this.registry
                    .listStacks()
                    .map((s) => s.id)
                    .join(", ")}.`,
                fix: `Specify a registered stack id such as "react-vite".`,
            };
        }

        if (fs.existsSync(targetDir) && fs.readdirSync(targetDir).length > 0) {
            return {
                ok: false,
                step: "validate-target",
                message: `Target directory "${targetDir}" is not empty.`,
                fix: "Choose an empty directory or a new folder path for sqlapps_create.",
            };
        }

        const databaseName = toDatabaseName(appName);
        const createdFiles = copyTemplateDirectory(stack.templateRootDir, targetDir, {
            appName,
            databaseName,
            stack: stack.id,
            uiTemplate,
            host: input.host ?? "app-service-builder",
            sqlappsVersion: SQLAPPS_PACKAGE_VERSION,
            uiPort: String(stack.defaultPort),
            description: input.description ?? `${appName} SQL App`,
        });

        const logger = new RunLogger(targetDir, "create");
        logger.record(
            "copy-boilerplate",
            true,
            Date.now() - start,
            `Copied ${stack.id} boilerplate (${createdFiles.length} files).`,
            undefined,
            { stack: stack.id, uiTemplate, fileCount: createdFiles.length },
        );

        const config: SqlAppConfig = readSqlAppConfig(targetDir);
        return {
            ok: true,
            step: "create",
            message: `Created SQL App "${appName}" (${stack.label}) at ${targetDir}.`,
            details: {
                appDir: targetDir,
                config,
                createdFiles,
            },
            runLogPath: logger.filePath,
        };
    }

    public async applySchema(input: ApplySchemaInput): Promise<ToolResult> {
        const appDir = path.resolve(input.appDir);
        const start = Date.now();
        let logger: RunLogger | undefined;

        try {
            const config = readSqlAppConfig(appDir);
            logger = new RunLogger(appDir, "apply_schema");
            if (config.stack === "fabric-rayfin") {
                return this.applyRayfinSchema(appDir, input, logger, start);
            }
            const existingDab = readDabConfig(appDir);
            const dabPath = path.join(appDir, DAB_CONFIG_REL_PATH);
            const previousDabRaw = fs.readFileSync(dabPath, "utf8");
            const nextNumber = getNextMigrationNumber(appDir);

            const generated = generateSchemaAndDab(
                input.entities,
                existingDab,
                nextNumber,
                input.migrationName,
            );

            const migrationsDir = path.join(appDir, MIGRATIONS_REL_DIR);
            fs.mkdirSync(migrationsDir, { recursive: true });
            const migrationPath = path.join(migrationsDir, generated.migrationFileName);

            try {
                fs.writeFileSync(migrationPath, generated.sql, "utf8");
                writeDabConfig(appDir, generated.dabConfig);
                if (!input.dryRun) {
                    const creds = await ensureLocalSqlContainer(config.ports.sql);
                    await applyPendingLocalMigrations(appDir, config.databaseName, creds);
                }
            } catch (writeErr) {
                // Atomic rollback of both outputs if writing or SQL execution fails
                if (fs.existsSync(migrationPath)) {
                    fs.unlinkSync(migrationPath);
                }
                fs.writeFileSync(dabPath, previousDabRaw, "utf8");
                throw writeErr;
            }

            logger.record(
                "write-schema-and-dab",
                true,
                Date.now() - start,
                `Wrote ${generated.migrationFileName} and updated ${DAB_CONFIG_REL_PATH}.`,
                undefined,
                {
                    migrationFile: generated.migrationFileName,
                    exposedEntities: generated.exposedEntities,
                    internalEntities: generated.internalEntities,
                    dryRun: Boolean(input.dryRun),
                },
            );

            return {
                ok: true,
                step: "apply_schema",
                message: `Applied schema migration ${generated.migrationFileName} (${generated.exposedEntities.length} exposed, ${generated.internalEntities.length} internal).`,
                details: {
                    migrationFile: generated.migrationFileName,
                    migrationNumber: generated.migrationNumber,
                    exposedEntities: generated.exposedEntities,
                    internalEntities: generated.internalEntities,
                    dabConfigPath: dabPath,
                    dryRun: Boolean(input.dryRun),
                },
                runLogPath: logger.filePath,
            };
        } catch (err) {
            const errorMessage = err instanceof Error ? err.message : String(err);
            logger?.record(
                "apply_schema",
                false,
                Date.now() - start,
                errorMessage,
                "Fix the entity specification and re-run sqlapps_apply_schema.",
            );
            return {
                ok: false,
                step: "apply_schema",
                message: errorMessage,
                fix: "Fix the entity specification (identifiers, SQL types, or permissions) and re-run sqlapps_apply_schema.",
                runLogPath: logger?.filePath,
            };
        }
    }

    /**
     * Fabric (Rayfin) apps keep their data model as TypeScript classes in rayfin/data. Rayfin creates
     * and migrates the tables itself on `rayfin up`, so this writes the classes and no SQL.
     */
    private applyRayfinSchema(
        appDir: string,
        input: ApplySchemaInput,
        logger: RunLogger,
        start: number,
    ): ToolResult {
        const generated = generateRayfinSchema(appDir, input.entities);
        if (!input.dryRun) {
            for (const [rel, content] of Object.entries(generated.files)) {
                const target = path.join(appDir, rel);
                fs.mkdirSync(path.dirname(target), { recursive: true });
                fs.writeFileSync(target, content, "utf8");
            }
        }
        const fileList = Object.keys(generated.files);
        logger.record(
            "write-rayfin-model",
            true,
            Date.now() - start,
            `Wrote ${fileList.join(", ")}.`,
            undefined,
            {
                entities: generated.entities,
                warnings: generated.warnings,
                dryRun: Boolean(input.dryRun),
            },
        );
        const warningText = generated.warnings.length
            ? ` Warnings: ${generated.warnings.join(" ")}`
            : "";
        return {
            ok: true,
            step: "apply_schema",
            message: `Wrote Rayfin data model for ${generated.entities.join(", ")}. sqlapps_deploy (rayfin up) creates or migrates the tables in Fabric.${warningText}`,
            details: {
                files: fileList,
                exposedEntities: generated.entities,
                warnings: generated.warnings,
                dryRun: Boolean(input.dryRun),
            },
            runLogPath: logger.filePath,
        };
    }

    public async run(input: RunAppInput): Promise<ToolResult> {
        const appDir = path.resolve(input.appDir);
        const start = Date.now();
        const mode = input.mode ?? "host";

        try {
            const config = readSqlAppConfig(appDir);
            const logger = new RunLogger(appDir, "run");
            const stack = this.registry.getStack(config.stack);
            if (!stack) {
                return {
                    ok: false,
                    step: "resolve-stack",
                    message: `Stack "${config.stack}" is not registered.`,
                    fix: `Check sqlapp.json "stack" field.`,
                    runLogPath: logger.filePath,
                };
            }

            if (mode === "devcontainer") {
                logger.record(
                    "run-devcontainer",
                    false,
                    Date.now() - start,
                    "Dev container mode is not yet implemented in Phase 1.",
                    "Use mode: 'host' for Phase 1 local execution.",
                );
                return {
                    ok: false,
                    step: "run-devcontainer",
                    message: "Dev container mode is not yet implemented in Phase 1.",
                    fix: "Re-run with mode 'host' (default).",
                    runLogPath: logger.filePath,
                };
            }

            const result = await startLocalHostRuntime(appDir, config, stack, {
                dryRun: input.dryRun,
            });

            if (
                result.ports.sql !== config.ports.sql ||
                result.ports.dab !== config.ports.dab ||
                result.ports.ui !== config.ports.ui
            ) {
                config.ports = result.ports;
                writeSqlAppConfig(appDir, config);
            }

            logger.record(
                result.ok ? "healthy" : `start-${result.part ?? "local"}`,
                result.ok,
                Date.now() - start,
                result.message,
                result.fix,
                { ports: result.ports, dryRun: Boolean(input.dryRun) },
            );

            return {
                ok: result.ok,
                step: result.ok ? "run" : `run:${result.part ?? "local"}`,
                message: result.message,
                fix: result.fix,
                details: {
                    mode,
                    ports: result.ports,
                    url: `http://localhost:${result.ports.ui}`,
                    apiUrl: `http://127.0.0.1:${result.ports.dab}/api`,
                    logs: result.logs,
                },
                runLogPath: logger.filePath,
            };
        } catch (err) {
            return {
                ok: false,
                step: "run",
                message: err instanceof Error ? err.message : String(err),
                fix: "Verify sqlapp.json exists and local prerequisites (Docker, DAB CLI, Node) are installed.",
            };
        }
    }

    public async stop(input: StopAppInput): Promise<ToolResult> {
        const appDir = path.resolve(input.appDir);
        const start = Date.now();
        try {
            readSqlAppConfig(appDir);
            const logger = new RunLogger(appDir, "stop");
            const { stoppedPids } = stopLocalHostRuntime(appDir);
            logger.record(
                "stop",
                true,
                Date.now() - start,
                `Stopped ${stoppedPids.length} local process(es).`,
                undefined,
                { stoppedPids },
            );
            return {
                ok: true,
                step: "stop",
                message: `Stopped ${stoppedPids.length} local process(es).`,
                details: { stoppedPids },
                runLogPath: logger.filePath,
            };
        } catch (err) {
            return {
                ok: false,
                step: "stop",
                message: err instanceof Error ? err.message : String(err),
                fix: "Ensure appDir points to a valid SQL App directory.",
            };
        }
    }

    public async status(input: StatusInput): Promise<ToolResult<AppStatusDetails>> {
        const appDir = path.resolve(input.appDir);
        try {
            const config = readSqlAppConfig(appDir);
            const local = await getLocalProcessStatus(appDir, config);
            if (config.stack === "fabric-rayfin") {
                return this.rayfinStatus(appDir, config, local);
            }
            const migrations = listMigrations(appDir);
            const entities = listExposedEntities(appDir);

            const lastDeployedMigration = config.online?.lastDeployedMigration ?? 0;
            const pendingMigrations = config.online
                ? migrations.filter((m) => m.number > lastDeployedMigration)
                : migrations;
            const pendingCommits = getCommitsSince(appDir, config.online?.lastDeployedCommit);

            const details: AppStatusDetails = {
                config,
                local,
                migrations,
                entities,
                changesNotOnline: {
                    pendingMigrations,
                    pendingCommits,
                    totalCount: pendingMigrations.length + pendingCommits.length,
                },
                online: config.online,
            };

            return {
                ok: true,
                step: "status",
                message: `App "${config.name}": ${migrations.length} migration(s), ${entities.length} exposed entity/entities, ${details.changesNotOnline.totalCount} change(s) not online.`,
                details,
            };
        } catch (err) {
            return {
                ok: false,
                step: "status",
                message: err instanceof Error ? err.message : String(err),
                fix: "Ensure appDir contains a valid sqlapp.json file.",
            };
        }
    }

    /**
     * Fabric apps have no local SQL or DAB: the local UI talks to a Fabric development backend,
     * and the data model is the entity files in rayfin/data (Rayfin migrates them on deploy).
     */
    private rayfinStatus(
        appDir: string,
        config: SqlAppConfig,
        local: AppStatusDetails["local"],
    ): ToolResult<AppStatusDetails> {
        const envFile = path.join(appDir, "rayfin", ".env");
        const envText = fs.existsSync(envFile) ? fs.readFileSync(envFile, "utf8") : "";
        const devApiUrl = /^RAYFIN_PUBLIC_API_URL=(.+)$/m.exec(envText)?.[1].trim();
        const rayfinEntities = listRayfinEntities(appDir);
        const deployedAt = config.online?.lastDeployedAt
            ? new Date(config.online.lastDeployedAt)
            : undefined;
        const changed = rayfinEntities.filter((e) => !deployedAt || e.modifiedAt > deployedAt);
        const pendingCommits = getCommitsSince(appDir, config.online?.lastDeployedCommit);
        const details: AppStatusDetails = {
            config,
            local: {
                db: { running: false },
                // The backend the local UI uses (Fabric development item, not the deployed one).
                api: { running: Boolean(devApiUrl), url: devApiUrl, healthy: Boolean(devApiUrl) },
                ui: local.ui,
            },
            migrations: [],
            entities: rayfinEntities.map((e) => ({
                name: e.name,
                sourceObject: path.relative(appDir, e.file),
                exposed: true,
                roles: e.roles,
            })),
            changesNotOnline: {
                // Rayfin has no numbered migrations; report entity files changed since deploy.
                pendingMigrations: changed.map((e, i) => ({
                    number: i + 1,
                    fileName: path.relative(appDir, e.file),
                    filePath: e.file,
                    riskyOperations: [],
                })),
                pendingCommits,
                totalCount: changed.length + pendingCommits.length,
            },
            online: config.online,
        };
        return {
            ok: true,
            step: "status",
            message: `App "${config.name}" (Fabric): ${rayfinEntities.length} entity/entities; local UI ${local.ui.healthy ? "running" : "stopped"}; ${details.changesNotOnline.totalCount} change(s) not online${config.online?.url ? `; online at ${config.online.url}` : ""}.`,
            details,
        };
    }

    public async logs(input: LogsInput): Promise<ToolResult> {
        const appDir = path.resolve(input.appDir);
        const where = input.where ?? "local";
        const lineCount = input.lines ?? 50;

        if (where === "online") {
            return {
                ok: false,
                step: "logs",
                message: "Online log streaming is planned for Phase 2 (First deploy).",
                fix: "Use where: 'local' in Phase 1.",
            };
        }

        let lines = readTailLines(appDir, input.part, lineCount);
        if (lines.length === 0 && input.part !== "db" && isRayfinApp(appDir)) {
            // `rayfin dev` writes nothing to a non-terminal stdout; its own diagnostic log holds
            // the backend, schema-apply and Vite output.
            lines = readLatestRayfinDevLog(lineCount);
        }
        return {
            ok: true,
            step: "logs",
            message: `Retrieved ${lines.length} log line(s) for local ${input.part}.`,
            details: {
                part: input.part,
                where,
                lines,
            },
        };
    }

    public async deployPlan(input: DeployPlanInput): Promise<ToolResult<DeployPlan>> {
        const appDir = path.resolve(input.appDir);
        const start = Date.now();
        try {
            const config = readSqlAppConfig(appDir);
            const logger = new RunLogger(appDir, "deploy_plan");
            const target = this.registry.getTarget(input.host);
            if (!target) {
                return {
                    ok: false,
                    step: "resolve-target",
                    message: `Unknown deploy target "${input.host}". Available targets: ${this.registry
                        .listTargets()
                        .map((t) => t.id)
                        .join(", ")}.`,
                    fix: `Choose one of: ${this.registry
                        .listTargets()
                        .map((t) => t.id)
                        .join(", ")}.`,
                    runLogPath: logger.filePath,
                };
            }

            const plan = await target.plan(config, input);
            logger.record(
                "deploy_plan",
                true,
                Date.now() - start,
                `Generated dry-run deploy plan ${plan.planId} for ${target.id} (${plan.region}).`,
                undefined,
                { planId: plan.planId, host: target.id, region: plan.region },
            );

            return {
                ok: true,
                step: "deploy_plan",
                message: `Dry-run plan ${plan.planId} ready for ${target.label} (${plan.region}).`,
                details: plan,
                runLogPath: logger.filePath,
            };
        } catch (err) {
            return {
                ok: false,
                step: "deploy_plan",
                message: err instanceof Error ? err.message : String(err),
                fix: "Ensure appDir contains sqlapp.json and target host is valid.",
            };
        }
    }

    public async deploy(input: DeployAppInput): Promise<ToolResult<unknown>> {
        const appDir = path.resolve(input.appDir);
        const start = Date.now();
        let logger: RunLogger | undefined;
        try {
            const config = readSqlAppConfig(appDir);
            logger = new RunLogger(appDir, "deploy");
            const stack = this.registry.getStack(config.stack);
            if (!stack && input.host !== "fabric-rayfin") {
                return {
                    ok: false,
                    step: "resolve-stack",
                    message: `Stack "${config.stack}" is not registered.`,
                    fix: "Check sqlapp.json stack id.",
                    runLogPath: logger.filePath,
                };
            }

            if (input.dryRun) {
                return this.deployPlan({
                    appDir,
                    host: input.host,
                    region: input.region,
                    authProvider: input.authProvider,
                });
            }

            const online = await deployAppOnline(
                appDir,
                config,
                stack ?? this.registry.listStacks()[0],
                input,
                logger,
            );

            logger.record(
                "deploy-complete",
                true,
                Date.now() - start,
                `Deployed "${config.name}" to ${online.host} (${online.url ?? online.fabricItemId ?? "online"}).`,
            );

            return {
                ok: true,
                step: "deploy",
                message: `Deployed "${config.name}" to ${online.host}: ${online.url ?? "online"}.`,
                details: { online },
                runLogPath: logger.filePath,
            };
        } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            logger?.record("deploy", false, Date.now() - start, msg);
            return {
                ok: false,
                step: "deploy",
                message: msg,
                fix: "Inspect the run log and Azure CLI/Rayfin authentication, then re-run sqlapps_deploy.",
                runLogPath: logger?.filePath,
            };
        }
    }

    /**
     * Lists, grants, or revokes who may sign in to the deployed app. Changes take effect on the
     * next sign-in; no redeploy is needed.
     */
    public async manageAccess(input: ManageAccessInput): Promise<ToolResult> {
        const appDir = path.resolve(input.appDir);
        const start = Date.now();
        let logger: RunLogger | undefined;
        try {
            const config = readSqlAppConfig(appDir);
            if (input.action !== "list" && !input.principal) {
                return {
                    ok: false,
                    step: "access",
                    message: `access ${input.action} needs a user (email, UPN or object ID) or group:<name>.`,
                    fix: `Example: sqlapps access ${input.action} alice@contoso.com`,
                };
            }
            if (config.online?.host === "fabric-rayfin") {
                logger = new RunLogger(appDir, "access");
                return await this.manageFabricAccess(config.online, input, logger, start);
            }
            const spId = config.online?.entraServicePrincipalId;
            if (!spId) {
                return {
                    ok: false,
                    step: "access",
                    message: "This app has no deployed sign-in to manage.",
                    fix: "Deploy it with `sqlapps deploy` first.",
                };
            }
            if (input.action !== "list" && !input.principal) {
                return {
                    ok: false,
                    step: "access",
                    message: `access ${input.action} needs a user (email, UPN or object ID) or group:<name>.`,
                    fix: `Example: sqlapps access ${input.action} alice@contoso.com`,
                };
            }
            logger = new RunLogger(appDir, "access");
            let message: string;
            if (input.action === "add") {
                const entry = await grantAccess(spId, input.principal as string);
                message = `${entry.displayName} can now sign in.`;
            } else if (input.action === "remove") {
                const entry = await revokeAccess(spId, input.principal as string);
                message = entry
                    ? `${entry.displayName} can no longer sign in (existing sessions end when they expire).`
                    : `${input.principal} did not have access.`;
            } else {
                message = "Current access list.";
            }
            const entries = await listAccess(spId);
            logger.record("access", true, Date.now() - start, `${input.action}: ${message}`);
            return {
                ok: true,
                step: "access",
                message,
                details: {
                    appUrl: config.online?.url,
                    entraAppId: config.online?.entraAppId,
                    access: entries.map((e) => ({
                        name: e.displayName,
                        type: e.principalType,
                        id: e.principalId,
                    })),
                },
                runLogPath: logger.filePath,
            };
        } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            logger?.record("access", false, Date.now() - start, msg);
            return {
                ok: false,
                step: "access",
                message: msg,
                fix: "Azure hosts: you must own the app registration (the deployer does); check `az login`. Fabric: you need Admin on the workspace and an `az login` in the Fabric tenant.",
                runLogPath: logger?.filePath,
            };
        }
    }

    /** Fabric apps: workspace members can run the app, so access = Viewer role on the workspace. */
    private async manageFabricAccess(
        online: SqlAppOnlineState,
        input: ManageAccessInput,
        logger: RunLogger,
        start: number,
    ): Promise<ToolResult> {
        const workspaceId = online.fabricWorkspaceId;
        if (!workspaceId) {
            throw new Error("This Fabric app has no recorded workspace; deploy it again.");
        }
        const tenant = online.fabricTenantId;
        const portal = online.fabricPortalUrl;
        let message: string;
        if (input.action === "add") {
            const entry = await grantFabricAccess(
                tenant,
                workspaceId,
                input.principal as string,
                portal,
            );
            message =
                entry.role === "Viewer"
                    ? `${entry.displayName} can now use the app (workspace Viewer).`
                    : `${entry.displayName} already has access (workspace ${entry.role}).`;
        } else if (input.action === "remove") {
            const entry = await revokeFabricAccess(
                tenant,
                workspaceId,
                input.principal as string,
                portal,
            );
            message = entry
                ? `${entry.displayName} was removed from the workspace and can no longer use the app.`
                : `${input.principal} did not have access.`;
        } else {
            message = "Current access list (Fabric workspace roles).";
        }
        const entries = await listFabricAccess(tenant, workspaceId, portal);
        logger.record("access", true, Date.now() - start, `${input.action}: ${message}`);
        return {
            ok: true,
            step: "access",
            message,
            details: {
                appUrl: online.url,
                fabricPortalUrl: portal,
                access: entries.map((e) => ({
                    name: e.displayName,
                    type: e.principalType,
                    id: e.principalId,
                    role: e.role,
                })),
            },
            runLogPath: logger.filePath,
        };
    }

    public async deleteOnline(input: DeleteOnlineInput): Promise<ToolResult> {
        const appDir = path.resolve(input.appDir);
        const start = Date.now();
        if (!input.confirm) {
            return {
                ok: false,
                step: "confirm",
                message: "Refusing to delete online resources without confirm=true.",
                fix: "Re-run with confirm: true (--confirm).",
            };
        }
        let logger: RunLogger | undefined;
        try {
            const config = readSqlAppConfig(appDir);
            logger = new RunLogger(appDir, "delete_online");
            const res = await deleteAppOnline(appDir, config, logger);
            return {
                ok: true,
                step: "delete_online",
                message: `Deleted ${res.deleted}.`,
                details: res,
                runLogPath: logger.filePath,
            };
        } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            logger?.record("delete_online", false, Date.now() - start, msg);
            return {
                ok: false,
                step: "delete_online",
                message: msg,
                fix: "Check Azure/Fabric permissions and re-run sqlapps_delete_online.",
                runLogPath: logger?.filePath,
            };
        }
    }
}
