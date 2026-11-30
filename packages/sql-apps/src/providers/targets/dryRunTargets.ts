/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { promisify } from "node:util";
import type {
    DeployTargetCapabilities,
    DeployTargetProvider,
    PreflightResult,
    PrerequisiteCheck,
} from "../interfaces";
import type { DeployPlan, DeployPlanInput, SqlAppConfig } from "../../types";
import { substituteTokens } from "../../core/templateEngine";

const execFileAsync = promisify(execFile);

async function probeCli(
    name: string,
    command: string,
    args: string[],
    fix: string,
): Promise<PrerequisiteCheck> {
    try {
        const { stdout } = await execFileAsync(command, args, {
            shell: process.platform === "win32",
            timeout: 30000, // some CLIs (rayfin) take several seconds to start
        });
        return {
            name,
            command,
            ok: true,
            version: stdout.trim().split(/\r?\n/)[0],
        };
    } catch {
        return {
            name,
            command,
            ok: false,
            fix,
        };
    }
}

function loadRecipeTemplate(templatesBaseDir: string, targetId: string, fileName: string): string {
    const filePath = path.join(templatesBaseDir, "deploy", targetId, fileName);
    return fs.readFileSync(filePath, "utf8");
}

function sanitizeWorkloadToken(appName: string): string {
    const cleaned = appName
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "")
        .slice(0, 8);
    if (!cleaned || !/^[a-z]/.test(cleaned)) {
        return `a${cleaned}`.slice(0, 8);
    }
    return cleaned;
}

export class AppServiceBuilderTargetProvider implements DeployTargetProvider {
    public readonly id = "app-service-builder";
    public readonly label = "App Service Builder (Preview, recommended)";
    public readonly capabilities: DeployTargetCapabilities = {
        requiresStaticUi: true,
        managesOwnDatabase: false,
        authModes: ["entra", "github"],
        supportedRegions: ["westus2"],
        defaultRegion: "westus2",
        preview: true,
        limitsSummary: "Free during preview; West US 2 only; up to 15 apps per subscription.",
    };

    private readonly _templatesBaseDir: string;

    constructor(templatesBaseDir?: string) {
        this._templatesBaseDir =
            templatesBaseDir ?? path.resolve(__dirname, "..", "..", "..", "templates");
    }

    public async preflight(_config: SqlAppConfig, region?: string): Promise<PreflightResult> {
        const azCheck = await probeCli(
            "Azure CLI",
            "az",
            ["version", "--output", "tsv"],
            "Install Azure CLI (https://aka.ms/installazurecli) and run `az login`.",
        );
        const warnings: string[] = [];
        const targetRegion = region ?? this.capabilities.defaultRegion;
        if (targetRegion !== "westus2") {
            warnings.push(
                `App Service Builder preview is West US 2 only; requested region "${targetRegion}" will be overridden to "westus2".`,
            );
        }
        warnings.push(
            "Builder dotnet compute supports platformVersion 10/11 and does not strip /api mount prefix; verify DAB CLI startup on .NET 10 in live spike.",
        );
        return {
            ok: azCheck.ok,
            checks: [azCheck],
            warnings,
        };
    }

    public async plan(config: SqlAppConfig, input: DeployPlanInput): Promise<DeployPlan> {
        const region = "westus2";
        const authProvider = input.authProvider ?? "entra";
        const artifacts = Object.keys(this.renderRecipeFiles(config, region));
        const warnings: string[] = [
            "Preview host: free dev/test only, West US 2, max 15 apps per subscription.",
            "Managed Entra sign-in requires no app registration; DAB reads X-MS-CLIENT-PRINCIPAL via AppService provider.",
        ];
        if (input.region && input.region !== "westus2") {
            warnings.push(
                `Requested region "${input.region}" is not supported by Builder preview; using "westus2".`,
            );
        }

        return {
            planId: `plan-${randomUUID().slice(0, 8)}`,
            host: this.id,
            region,
            authProvider,
            dryRun: true,
            estimatedDurationSeconds: 180,
            resources: [
                {
                    type: "Microsoft.Sql/servers + databases (Free offer)",
                    name: `${config.name}-sql / ${config.databaseName}`,
                    action: "create",
                    cost: "Free (100,000 vCore-sec/mo, 32 GB, AutoPause)",
                    notes: "Entra-only authentication; tagged with sqlapps-version.",
                },
                {
                    type: "App Service Builder app",
                    name: config.name,
                    action: "create",
                    cost: "Free (Preview)",
                    notes: `Static UI at / + DAB dotnet web component at /api; ${authProvider} managed sign-in.`,
                },
            ],
            steps: [
                "Verify Azure sign-in, subscription, and free-SQL region lock",
                "Provision Entra-only Azure SQL server + free-offer database (parallel with Builder app)",
                "Create Builder app with managed identity and managed sign-in",
                "Package ZIP with builder.yaml, app/, and dab/dab-config.json and upload",
                "Grant managed identity contained DB user and apply db/migrations/*.sql",
                "Verify /health and UI URL",
            ],
            warnings,
            generatedArtifacts: artifacts,
        };
    }

    public renderRecipeFiles(config: SqlAppConfig, region: string): Record<string, string> {
        const builderYaml = substituteTokens(
            loadRecipeTemplate(this._templatesBaseDir, "app-service-builder", "builder.yaml"),
            {
                appName: config.name,
                region,
                sqlappsVersion: config.sqlappsVersion,
            },
        );
        return {
            "builder.yaml": builderYaml,
        };
    }
}

export class ContainerAppsTargetProvider implements DeployTargetProvider {
    public readonly id = "container-apps";
    public readonly label = "Azure Container Apps";
    public readonly capabilities: DeployTargetCapabilities = {
        requiresStaticUi: true,
        managesOwnDatabase: false,
        authModes: ["entra"],
        supportedRegions: ["westus2", "eastus", "eastus2", "westus3", "westeurope"],
        defaultRegion: "westus2",
        preview: false,
        limitsSummary:
            "Consumption environment; public UI container + internal-only DAB container; GHCR by default.",
    };

    private readonly _templatesBaseDir: string;

    constructor(templatesBaseDir?: string) {
        this._templatesBaseDir =
            templatesBaseDir ?? path.resolve(__dirname, "..", "..", "..", "templates");
    }

    public async preflight(_config: SqlAppConfig): Promise<PreflightResult> {
        const [azCheck, dockerCheck, bicepCheck] = await Promise.all([
            probeCli("Azure CLI", "az", ["version", "--output", "tsv"], "Install Azure CLI."),
            probeCli("Docker", "docker", ["--version"], "Install Docker Desktop or Podman."),
            probeCli("Bicep CLI", "az", ["bicep", "version"], "Run `az bicep install`."),
        ]);
        return {
            ok: azCheck.ok && dockerCheck.ok && bicepCheck.ok,
            checks: [azCheck, dockerCheck, bicepCheck],
            warnings: [
                "Uses GitHub Container Registry (GHCR) by default so no Azure Container Registry cost is incurred.",
            ],
        };
    }

    public async plan(config: SqlAppConfig, input: DeployPlanInput): Promise<DeployPlan> {
        const region = input.region ?? this.capabilities.defaultRegion;
        const artifacts = Object.keys(this.renderRecipeFiles(config, region));
        return {
            planId: `plan-${randomUUID().slice(0, 8)}`,
            host: this.id,
            region,
            authProvider: "entra",
            dryRun: true,
            estimatedDurationSeconds: 260,
            resources: [
                {
                    type: "Microsoft.Sql/servers + databases (Free offer)",
                    name: `${config.name}-sql / ${config.databaseName}`,
                    action: "create",
                    cost: "Free (100,000 vCore-sec/mo, 32 GB, AutoPause)",
                },
                {
                    type: "Microsoft.App/managedEnvironments (Consumption)",
                    name: `env-${sanitizeWorkloadToken(config.name)}`,
                    action: "create",
                    cost: "Metered allowance (free monthly grant)",
                },
                {
                    type: "Microsoft.App/containerApps (web + internal dab)",
                    name: `web-${sanitizeWorkloadToken(config.name)} + dab-${sanitizeWorkloadToken(config.name)}`,
                    action: "create",
                    cost: "Included in Consumption allowance",
                    notes: "DAB has internal-only ingress; UI proxies /api to DAB.",
                },
            ],
            steps: [
                "Build and push UI and DAB container images (GHCR by default, digest-pinned)",
                "Stage 1: deploy SQL server, free database, and user-assigned managed identity",
                "Grant managed identity contained DB user and apply db/migrations/*.sql",
                "Stage 2: deploy public web container app and internal-only DAB container app",
                "Verify health endpoints and record online state in sqlapp.json",
            ],
            warnings: ["Requires Entra app registration permission (or an existing client ID)."],
            generatedArtifacts: artifacts,
        };
    }

    public renderRecipeFiles(config: SqlAppConfig, region: string): Record<string, string> {
        const tokens = {
            appName: config.name,
            workload: sanitizeWorkloadToken(config.name),
            region,
            databaseName: config.databaseName,
            sqlappsVersion: config.sqlappsVersion,
        };
        return {
            "infra/main.bicep": substituteTokens(
                loadRecipeTemplate(this._templatesBaseDir, "container-apps", "main.bicep"),
                tokens,
            ),
            "Dockerfile.web": substituteTokens(
                loadRecipeTemplate(this._templatesBaseDir, "container-apps", "Dockerfile.web"),
                tokens,
            ),
            "Dockerfile.dab": substituteTokens(
                loadRecipeTemplate(this._templatesBaseDir, "container-apps", "Dockerfile.dab"),
                tokens,
            ),
        };
    }
}

export class FabricRayfinTargetProvider implements DeployTargetProvider {
    public readonly id = "fabric-rayfin";
    public readonly label = "Microsoft Fabric (Rayfin, Preview)";
    public readonly capabilities: DeployTargetCapabilities = {
        requiresStaticUi: false,
        managesOwnDatabase: true,
        authModes: ["entra"],
        supportedRegions: ["fabric-capacity-region"],
        defaultRegion: "fabric-capacity-region",
        preview: true,
        limitsSummary:
            "Requires a Fabric capacity with Fabric Apps enabled; Rayfin manages its own SQL DB and GraphQL API.",
    };

    public async preflight(config: SqlAppConfig): Promise<PreflightResult> {
        const rayfinCheck = await probeCli(
            "Rayfin CLI",
            "rayfin",
            ["--version"],
            "Install the Rayfin CLI for Fabric Apps.",
        );
        const warnings: string[] = [];
        if (config.stack !== "fabric-rayfin") {
            warnings.push(
                `App "${config.name}" uses stack "${config.stack}". Fabric (Rayfin) apps must be created with the Rayfin boilerplate because Rayfin generates its own database and GraphQL API.`,
            );
        }
        return {
            ok: rayfinCheck.ok && config.stack === "fabric-rayfin",
            checks: [rayfinCheck],
            warnings,
        };
    }

    public async plan(config: SqlAppConfig, input: DeployPlanInput): Promise<DeployPlan> {
        const warnings: string[] = [
            "Needs `rayfin login` and a Fabric workspace with capacity. My workspace cannot be shared with other people.",
        ];
        if (config.stack !== "fabric-rayfin") {
            warnings.push(
                `Incompatible stack "${config.stack}": DAB-based apps cannot be deployed directly to Fabric without recreating with the Rayfin boilerplate.`,
            );
        }
        // rayfin/.env names the backend item `sqlapps run` or an earlier deploy created.
        const envFile = path.join(input.appDir, "rayfin", ".env");
        const envText = fs.existsSync(envFile) ? fs.readFileSync(envFile, "utf8") : "";
        const itemId = /^RAYFIN_PUBLIC_ITEM_ID=(.+)$/m.exec(envText)?.[1].trim();
        const workspaceId = /^RAYFIN_PUBLIC_WORKSPACE_ID=(.+)$/m.exec(envText)?.[1].trim();
        const dataDir = path.join(input.appDir, "rayfin", "data");
        const entities = fs.existsSync(dataDir)
            ? fs
                  .readdirSync(dataDir)
                  .filter((f) => f.endsWith(".ts") && f !== "schema.ts")
                  .map((f) => f.slice(0, -3))
            : [];
        return {
            planId: `plan-${randomUUID().slice(0, 8)}`,
            host: this.id,
            region: this.capabilities.defaultRegion,
            authProvider: "entra",
            dryRun: true,
            estimatedDurationSeconds: 60,
            resources: [
                {
                    type: "Fabric app backend (Rayfin: SQL database, data API, static hosting)",
                    name: config.name,
                    action: itemId ? "update" : "create",
                    cost: "Covered by Fabric capacity",
                    notes: itemId
                        ? `Existing item ${itemId} in workspace ${workspaceId ?? "(unknown)"} (shared with local runs). Fabric sign-in required.`
                        : "New item in My workspace unless --workspace is given. Fabric sign-in required.",
                },
                {
                    type: "Data model",
                    name: entities.join(", ") || "(none)",
                    action: itemId ? "update" : "create",
                    cost: "Included",
                    notes: "rayfin up creates or migrates these tables; destructive changes are refused.",
                },
            ],
            steps: [
                "Check `rayfin login`",
                "Install npm dependencies if missing",
                "Run `rayfin up`: build the UI, apply the data model, publish the static site",
                "Verify anonymous visitors are refused (401)",
                "Record the app URL in sqlapp.json",
            ],
            warnings,
            generatedArtifacts: [],
        };
    }

    public renderRecipeFiles(): Record<string, string> {
        return {};
    }
}
