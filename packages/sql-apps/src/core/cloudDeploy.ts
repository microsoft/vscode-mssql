/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { execFile } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import * as fs from "node:fs";
import * as https from "node:https";
import * as os from "node:os";
import * as path from "node:path";
import { promisify } from "node:util";
import type { StackProvider } from "../providers/interfaces";
import type { DeployAppInput, SqlAppConfig, SqlAppOnlineState } from "../types";
import { createAppRegistration, deleteAppRegistration } from "./entraAccess";
import {
    deleteAutoCreatedWorkspace,
    deleteFabricItem,
    readActiveRayfinDeployment,
} from "./fabricAccess";
import {
    keepDeployedTree,
    listMigrations,
    readDabConfig,
    snapshotWorkingTree,
    writeSqlAppConfig,
} from "./projectStore";
import { azureCliEnv } from "./azCliConfig";
import { RunLogger } from "./runLog";
import { forgetDeployedSchema, saveDeployedSchema } from "./schemaState";

const execFileAsync = promisify(execFile);

const BUILDER_API_VERSION = "2026-09-01-preview";
/** Microsoft Data API builder version installed into Builder web components. */
export const DAB_VERSION = "2.1.7";

/**
 * Connection string DAB uses to reach Azure SQL as the app's managed identity.
 * The free database auto-pauses when idle and takes up to about a minute to resume. The default
 * 15 s Connect Timeout fails the first request after a pause, so allow 90 s.
 */
function managedIdentityConnectionString(sqlInfo: {
    sqlServerFqdn: string;
    databaseName: string;
    identityClientId: string;
}): string {
    return `Server=tcp:${sqlInfo.sqlServerFqdn},1433;Database=${sqlInfo.databaseName};Authentication=Active Directory Managed Identity;User Id=${sqlInfo.identityClientId};Encrypt=True;Connect Timeout=90;`;
}

export interface AzureContext {
    subscriptionId: string;
    tenantId: string;
    userObjectId: string;
    userUpn: string;
}

function quoteForCmd(arg: string): string {
    if (!/[\s;&|<>^()"]/.test(arg)) {
        return arg;
    }
    return `"${arg.replace(/"/g, '\\"')}"`;
}

async function runCmd(
    command: string,
    args: string[],
    options: {
        cwd?: string;
        env?: NodeJS.ProcessEnv;
        timeoutMs?: number;
        shell?: boolean;
    } = {},
): Promise<{ stdout: string; stderr: string }> {
    const useShell = options.shell ?? process.platform === "win32";
    const finalArgs = useShell && process.platform === "win32" ? args.map(quoteForCmd) : args;
    const { stdout, stderr } = await execFileAsync(command, finalArgs, {
        cwd: options.cwd,
        // az runs with SQL Apps' own sign-in when one is set (see azCliConfig).
        env:
            options.env ?? (command === "az" || command === "sqlcmd" ? azureCliEnv() : process.env),
        timeout: options.timeoutMs ?? 300000,
        maxBuffer: 20 * 1024 * 1024,
        shell: useShell,
    });
    return { stdout: stdout.trim(), stderr: stderr.trim() };
}

async function getAzureContext(): Promise<AzureContext> {
    const { stdout: acctRaw } = await runCmd("az", ["account", "show", "-o", "json"]);
    const acct = JSON.parse(acctRaw) as { id: string; tenantId: string };

    const { stdout: userRaw } = await runCmd("az", ["ad", "signed-in-user", "show", "-o", "json"]);
    const user = JSON.parse(userRaw) as { id: string; userPrincipalName: string };

    return {
        subscriptionId: acct.id,
        tenantId: acct.tenantId,
        userObjectId: user.id,
        userUpn: user.userPrincipalName,
    };
}

async function getArmToken(): Promise<string> {
    const { stdout } = await runCmd("az", [
        "account",
        "get-access-token",
        "--resource",
        "https://management.azure.com",
        "--query",
        "accessToken",
        "-o",
        "tsv",
    ]);
    return stdout.trim();
}

async function getSqlToken(): Promise<string> {
    const { stdout } = await runCmd("az", [
        "account",
        "get-access-token",
        "--resource",
        "https://database.windows.net/",
        "--query",
        "accessToken",
        "-o",
        "tsv",
    ]);
    return stdout.trim();
}

async function getPublicIp(): Promise<string> {
    return new Promise((resolve, reject) => {
        https
            .get("https://api.ipify.org", (res) => {
                let data = "";
                res.on("data", (chunk: Buffer) => {
                    data += chunk.toString("utf8");
                });
                res.on("end", () => resolve(data.trim()));
            })
            .on("error", reject);
    });
}

function sanitizeToken(raw: string, maxLen = 10): string {
    const cleaned = raw.toLowerCase().replace(/[^a-z0-9]/g, "");
    const prefixed = /^[a-z]/.test(cleaned) ? cleaned : `a${cleaned}`;
    return prefixed.slice(0, maxLen);
}

function shortSuffix(): string {
    return randomBytes(3).toString("hex");
}

async function buildUiStaticBundle(
    appDir: string,
    stack: StackProvider,
    logger?: RunLogger,
): Promise<string> {
    const t0 = Date.now();
    const installCmd = stack.getInstallCommand();
    const installCwd = path.join(appDir, installCmd.cwdSubdir);
    if (!fs.existsSync(path.join(installCwd, "node_modules"))) {
        await runCmd(installCmd.command, installCmd.args, { cwd: installCwd, timeoutMs: 240000 });
    }
    const buildCmd = stack.getBuildCommand();
    await runCmd(buildCmd.command, buildCmd.args, {
        cwd: path.join(appDir, buildCmd.cwdSubdir),
        timeoutMs: 240000,
    });
    const outDir = path.join(appDir, stack.buildOutputDir);
    if (!fs.existsSync(outDir)) {
        throw new Error(`Expected static UI build output directory not found: ${outDir}`);
    }
    logger?.record("ui-build", true, Date.now() - t0, `Built static UI bundle at ${outDir}.`);
    return outDir;
}

async function provisionFreeAzureSqlAndIdentity(
    ctx: AzureContext,
    resourceGroup: string,
    region: string,
    workload: string,
    databaseName: string,
    sqlappsVersion: string,
    logger: RunLogger,
): Promise<{
    sqlServerName: string;
    sqlServerFqdn: string;
    databaseName: string;
    identityName: string;
    identityId: string;
    identityClientId: string;
    identityPrincipalId: string;
}> {
    const t0 = Date.now();
    await runCmd("az", [
        "group",
        "create",
        "--name",
        resourceGroup,
        "--location",
        region,
        "--tags",
        `sqlapps-version=${sqlappsVersion}`,
        "-o",
        "none",
    ]);

    const suffix = shortSuffix();
    const identityName = `id-${workload}-${suffix}`;
    const sqlServerName = `sql-${workload}-${suffix}`;

    const [idRes, sqlRes] = await Promise.all([
        runCmd("az", [
            "identity",
            "create",
            "--resource-group",
            resourceGroup,
            "--name",
            identityName,
            "--location",
            region,
            "--tags",
            `sqlapps-version=${sqlappsVersion}`,
            "-o",
            "json",
        ]),
        runCmd("az", [
            "sql",
            "server",
            "create",
            "--resource-group",
            resourceGroup,
            "--name",
            sqlServerName,
            "--location",
            region,
            "--enable-ad-only-auth",
            "--external-admin-principal-type",
            "User",
            "--external-admin-name",
            ctx.userUpn,
            "--external-admin-sid",
            ctx.userObjectId,
            "--minimal-tls-version",
            "1.2",
            "-o",
            "json",
        ]),
    ]);

    const identity = JSON.parse(idRes.stdout) as {
        id: string;
        clientId: string;
        principalId: string;
    };
    const sqlServer = JSON.parse(sqlRes.stdout) as { fullyQualifiedDomainName: string };

    // Firewall rule for Azure services + create free-offer serverless database
    await Promise.all([
        runCmd("az", [
            "sql",
            "server",
            "firewall-rule",
            "create",
            "--resource-group",
            resourceGroup,
            "--server",
            sqlServerName,
            "--name",
            "AllowAllAzureIps",
            "--start-ip-address",
            "0.0.0.0",
            "--end-ip-address",
            "0.0.0.0",
            "-o",
            "none",
        ]),
        runCmd("az", [
            "sql",
            "db",
            "create",
            "--resource-group",
            resourceGroup,
            "--server",
            sqlServerName,
            "--name",
            databaseName,
            "--compute-model",
            "Serverless",
            "--edition",
            "GeneralPurpose",
            "--family",
            "Gen5",
            "--min-capacity",
            "0.5",
            "--capacity",
            "2",
            "--auto-pause-delay",
            "60",
            "--use-free-limit",
            "true",
            "--free-limit-exhaustion-behavior",
            "AutoPause",
            "--backup-storage-redundancy",
            "Local",
            "--tags",
            `sqlapps-version=${sqlappsVersion}`,
            "-o",
            "none",
        ]),
    ]);

    logger.record(
        "provision-sql-and-identity",
        true,
        Date.now() - t0,
        `Provisioned Entra-only Azure SQL ${sqlServerName}/${databaseName} (Free offer) and UAMI ${identityName}.`,
    );

    return {
        sqlServerName,
        sqlServerFqdn: sqlServer.fullyQualifiedDomainName,
        databaseName,
        identityName,
        identityId: identity.id,
        identityClientId: identity.clientId,
        identityPrincipalId: identity.principalId,
    };
}

async function runOnlineSqlBatch(
    sqlServerFqdn: string,
    databaseName: string,
    sqlText: string,
): Promise<void> {
    const tmpFile = path.join(os.tmpdir(), `sqlapps-mig-${randomUUID().slice(0, 8)}.sql`);
    fs.writeFileSync(tmpFile, sqlText, "utf8");
    try {
        await runCmd(
            "sqlcmd",
            [
                "-S",
                sqlServerFqdn,
                "-d",
                databaseName,
                "--authentication-method=ActiveDirectoryAzCli",
                "-b",
                "-i",
                tmpFile,
            ],
            { timeoutMs: 120000 },
        );
    } finally {
        if (fs.existsSync(tmpFile)) {
            fs.unlinkSync(tmpFile);
        }
    }
}

async function grantIdentityAndApplyOnlineMigrations(
    appDir: string,
    resourceGroup: string,
    sqlServerName: string,
    sqlServerFqdn: string,
    databaseName: string,
    identityName: string,
    logger: RunLogger,
): Promise<{ appliedCount: number; lastMigrationNumber: number }> {
    const t0 = Date.now();
    const myIp = await getPublicIp();
    const ruleName = `sqlapps-op-${shortSuffix()}`;

    await runCmd("az", [
        "sql",
        "server",
        "firewall-rule",
        "create",
        "--resource-group",
        resourceGroup,
        "--server",
        sqlServerName,
        "--name",
        ruleName,
        "--start-ip-address",
        myIp,
        "--end-ip-address",
        myIp,
        "-o",
        "none",
    ]);

    try {
        // Ensure migration table and grant managed identity read/write access
        const safeIdName = identityName.replace(/\]/g, "]]");
        const bootstrapSql = [
            `IF NOT EXISTS (SELECT 1 FROM sys.database_principals WHERE name = N'${identityName.replace(/'/g, "''")}')`,
            `BEGIN`,
            `    CREATE USER [${safeIdName}] FROM EXTERNAL PROVIDER;`,
            `END;`,
            `GO`,
            `IF IS_ROLEMEMBER('db_datareader', '${identityName.replace(/'/g, "''")}') <> 1`,
            `    ALTER ROLE [db_datareader] ADD MEMBER [${safeIdName}];`,
            `IF IS_ROLEMEMBER('db_datawriter', '${identityName.replace(/'/g, "''")}') <> 1`,
            `    ALTER ROLE [db_datawriter] ADD MEMBER [${safeIdName}];`,
            `GO`,
            `IF OBJECT_ID(N'dbo.__sqlapps_migrations', N'U') IS NULL`,
            `BEGIN`,
            `    CREATE TABLE [dbo].[__sqlapps_migrations] (`,
            `        [MigrationNumber] int NOT NULL PRIMARY KEY,`,
            `        [FileName] nvarchar(260) NOT NULL,`,
            `        [AppliedAtUtc] datetime2 NOT NULL DEFAULT (SYSUTCDATETIME())`,
            `    );`,
            `END;`,
            `GO`,
        ].join("\n");
        await runOnlineSqlBatch(sqlServerFqdn, databaseName, bootstrapSql);

        const migrations = listMigrations(appDir);
        let lastMigrationNumber = 0;
        for (const migration of migrations) {
            const sqlContent = fs.readFileSync(migration.filePath, "utf8");
            const safeFile = migration.fileName.replace(/'/g, "''");
            const guarded = [
                `IF NOT EXISTS (SELECT 1 FROM [dbo].[__sqlapps_migrations] WHERE [MigrationNumber] = ${migration.number})`,
                `BEGIN`,
                `    PRINT N'Applying ${safeFile}';`,
                `END;`,
                `GO`,
                sqlContent,
                `GO`,
                `IF NOT EXISTS (SELECT 1 FROM [dbo].[__sqlapps_migrations] WHERE [MigrationNumber] = ${migration.number})`,
                `    INSERT INTO [dbo].[__sqlapps_migrations] ([MigrationNumber], [FileName]) VALUES (${migration.number}, N'${safeFile}');`,
                `GO`,
            ].join("\n");
            await runOnlineSqlBatch(sqlServerFqdn, databaseName, guarded);
            lastMigrationNumber = Math.max(lastMigrationNumber, migration.number);
        }

        logger.record(
            "online-migrations",
            true,
            Date.now() - t0,
            `Granted UAMI ${identityName} and applied ${migrations.length} migration(s) to ${sqlServerFqdn}/${databaseName}.`,
        );
        return { appliedCount: migrations.length, lastMigrationNumber };
    } finally {
        await runCmd("az", [
            "sql",
            "server",
            "firewall-rule",
            "delete",
            "--resource-group",
            resourceGroup,
            "--server",
            sqlServerName,
            "--name",
            ruleName,
            "-o",
            "none",
        ]).catch(() => undefined);
    }
}

function createOnlineDabConfig(
    appDir: string,
    authProvider: "AppService" | "StaticWebApps" | "Simulator",
): string {
    const dab = readDabConfig(appDir);
    dab.runtime.host.mode = "production";
    dab.runtime.host.authentication = { provider: authProvider as "AppService" | "Simulator" };
    return `${JSON.stringify(dab, undefined, 2)}\n`;
}

async function armFetch(
    url: string,
    token: string,
    options: { method?: string; body?: string | Buffer; contentType?: string } = {},
): Promise<{ status: number; headers: Headers; text: string }> {
    const headers: Record<string, string> = {
        Authorization: `Bearer ${token}`,
    };
    if (options.contentType) {
        headers["Content-Type"] = options.contentType;
    }
    const res = await fetch(url, {
        method: options.method ?? "GET",
        headers,
        body: options.body,
    });
    const text = await res.text();
    return { status: res.status, headers: res.headers, text };
}

async function pollAsyncOperation(opUrl: string, token: string, timeoutMs = 420000): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        const res = await armFetch(opUrl, token);
        if (res.status >= 400) {
            throw new Error(`Async operation poll failed (${res.status}): ${res.text}`);
        }
        const body = JSON.parse(res.text) as { status?: string; error?: { message?: string } };
        if (body.status === "Succeeded") {
            return;
        }
        if (body.status === "Failed" || body.status === "Canceled") {
            throw new Error(`Async operation ${body.status}: ${res.text}`);
        }
        const retryAfter = Number.parseInt(res.headers.get("retry-after") ?? "5", 10);
        await new Promise((r) => setTimeout(r, Math.max(3, Math.min(retryAfter, 15)) * 1000));
    }
    throw new Error(`Timed out waiting for async operation: ${opUrl}`);
}

async function zipDirectoryPosix(sourceDir: string, destZip: string): Promise<void> {
    const script = [
        "Add-Type -AssemblyName System.IO.Compression",
        "Add-Type -AssemblyName System.IO.Compression.FileSystem",
        `$src = [System.IO.Path]::GetFullPath('${sourceDir.replace(/'/g, "''")}')`,
        `$dst = '${destZip.replace(/'/g, "''")}'`,
        "if (Test-Path $dst) { Remove-Item -Force $dst }",
        "$zip = [System.IO.Compression.ZipFile]::Open($dst, [System.IO.Compression.ZipArchiveMode]::Create)",
        "try {",
        "  Get-ChildItem -Path $src -Recurse -File | ForEach-Object {",
        "    $rel = $_.FullName.Substring($src.Length).TrimStart('\\', '/').Replace('\\', '/')",
        "    [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $_.FullName, $rel, [System.IO.Compression.CompressionLevel]::Optimal) | Out-Null",
        "  }",
        "} finally { $zip.Dispose() }",
    ].join("\n");
    await runCmd("powershell", ["-NoProfile", "-Command", script], {
        shell: false,
        timeoutMs: 120000,
    });
}

/**
 * Confirms a deployed app refuses anonymous visitors: a browser request must be redirected toward
 * Microsoft sign-in, and an API request must get 401. Hosts only redirect requests that look like
 * a browser (Accept: text/html plus a browser User-Agent); other clients get 401.
 */
async function verifySignInEnforced(
    liveUrl: string,
    timeoutMs: number,
): Promise<{ ok: boolean; uiStatus: number; detail: string }> {
    const base = liveUrl.replace(/\/$/, "");
    const probe = async (url: string, headers: Record<string, string>) => {
        try {
            const res = await fetch(url, { redirect: "manual", headers });
            return { status: res.status, location: res.headers.get("location") ?? "" };
        } catch {
            return { status: 0, location: "" };
        }
    };
    const browser = {
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36",
    };
    const deadline = Date.now() + timeoutMs;
    let ui = { status: 0, location: "" };
    let api = { status: 0, location: "" };
    while (Date.now() < deadline) {
        ui = await probe(`${base}/`, browser);
        api = await probe(`${base}/api`, {});
        const redirectsToSignIn =
            ui.status === 302 &&
            (ui.location.includes("/.auth/login") ||
                ui.location.includes("login.microsoftonline.com"));
        if (redirectsToSignIn && api.status === 401) {
            return {
                ok: true,
                uiStatus: ui.status,
                detail: `Sign-in enforced on ${base}: browsers are redirected to Microsoft sign-in; anonymous /api gets 401.`,
            };
        }
        await new Promise((r) => setTimeout(r, 4000));
    }
    return {
        ok: false,
        uiStatus: ui.status,
        detail: `Sign-in not confirmed on ${base}: browser / -> ${ui.status || "unreachable"}, /api -> ${api.status || "unreachable"}.`,
    };
}

/**
 * Best-effort fetch of the latest Builder deployment log tail from the regional Builder data plane.
 * The data plane accepts the same ARM token. Runtime (replica) logs are only served once a
 * deployment is active, so for build/health-check failures this log is the only signal.
 */
async function fetchBuilderDeploymentLogTail(
    region: string,
    subscriptionId: string,
    resourceGroup: string,
    appName: string,
    token: string,
    maxChars = 4000,
): Promise<string | undefined> {
    try {
        const base = `https://api.${region}.builderapps.dev/subscriptions/${subscriptionId}/resourceGroups/${resourceGroup}/builderApps/${appName}`;
        const list = await armFetch(`${base}/deployments?pageSize=1`, token);
        const latest = (
            JSON.parse(list.text) as {
                items?: { id: string; status?: string }[];
            }
        ).items?.[0];
        if (!latest) {
            return undefined;
        }
        const logRes = await armFetch(`${base}/deployments/${latest.id}/log`, token);
        const log = (JSON.parse(logRes.text) as { log?: string }).log ?? "";
        const tail = log.length > maxChars ? `...${log.slice(-maxChars)}` : log;
        return `Deployment ${latest.id} status=${latest.status ?? "unknown"}\n${tail}`;
    } catch {
        return undefined;
    }
}

async function deployToAppServiceBuilder(
    appDir: string,
    config: SqlAppConfig,
    stack: StackProvider,
    input: DeployAppInput,
    logger: RunLogger,
): Promise<SqlAppOnlineState> {
    const ctx = await getAzureContext();
    const region = "westus2";
    const workload = sanitizeToken(config.name, 8);
    const rg = input.resourceGroup ?? `rg-sqlapps-${workload}-${shortSuffix()}`;
    config.online = { host: "app-service-builder", region, resourceGroup: rg };
    writeSqlAppConfig(appDir, config);

    // Build UI static bundle in parallel with SQL + identity provisioning
    const [staticDir, sqlInfo] = await Promise.all([
        buildUiStaticBundle(appDir, stack, logger),
        provisionFreeAzureSqlAndIdentity(
            ctx,
            rg,
            region,
            workload,
            config.databaseName,
            config.sqlappsVersion,
            logger,
        ),
    ]);

    const migInfo = await grantIdentityAndApplyOnlineMigrations(
        appDir,
        rg,
        sqlInfo.sqlServerName,
        sqlInfo.sqlServerFqdn,
        sqlInfo.databaseName,
        sqlInfo.identityName,
        logger,
    );

    const t0 = Date.now();
    const token = await getArmToken();
    const builderAppName = `b-${workload}-${shortSuffix()}`;
    const appArmUrl = `https://management.azure.com/subscriptions/${ctx.subscriptionId}/resourceGroups/${rg}/providers/Microsoft.Web/builderApps/${builderAppName}?api-version=${BUILDER_API_VERSION}`;

    const connStr = managedIdentityConnectionString(sqlInfo);

    // Create Builder app with UAMI + runtime variables.
    // - Builder itself sets PORT=8080 and ASPNETCORE_URLS=http://*:8080 on the web replica.
    // - DAB 2.x refuses to start with host.mode=production + provider=AppService unless
    //   WEBSITE_AUTH_ENABLED=true, because it trusts X-MS-CLIENT-PRINCIPAL. Builder's front end
    //   strips client-supplied X-MS-CLIENT-PRINCIPAL* headers (verified live), so the header
    //   cannot be forged from outside and this guard can be satisfied safely.
    const createBody = {
        location: region,
        tags: { "sqlapps-version": config.sqlappsVersion },
        identity: {
            type: "UserAssigned",
            userAssignedIdentities: {
                [sqlInfo.identityId]: {},
            },
        },
        properties: {
            versionConfiguration: {
                variables: [
                    { name: "SQL_CONNECTION_STRING", value: connStr },
                    { name: "WEBSITE_AUTH_ENABLED", value: "true" },
                ],
            },
        },
    };
    const putRes = await armFetch(appArmUrl, token, {
        method: "PUT",
        contentType: "application/json",
        body: JSON.stringify(createBody),
    });
    if (putRes.status >= 400) {
        throw new Error(`Builder app create failed (${putRes.status}): ${putRes.text}`);
    }
    const putOp = putRes.headers.get("azure-asyncoperation");
    if (putOp) {
        await pollAsyncOperation(putOp, token);
    }
    logger.record(
        "provision-host",
        true,
        Date.now() - t0,
        `Created Builder app ${builderAppName} with UAMI.`,
    );

    // Visitor sign-in is configured before the first deployment, so the app is never live unprotected.
    const tAuth = Date.now();
    const authUrl = `https://management.azure.com/subscriptions/${ctx.subscriptionId}/resourceGroups/${rg}/providers/Microsoft.Web/builderApps/${builderAppName}/authConfigs/default?api-version=${BUILDER_API_VERSION}`;
    const authGet = await armFetch(authUrl, token);
    const callbackUrl = (JSON.parse(authGet.text) as { properties?: { entraCallbackUrl?: string } })
        .properties?.entraCallbackUrl;
    if (!callbackUrl) {
        throw new Error(`Builder did not report an Entra callback URL: ${authGet.text}`);
    }
    const entraApp = await createAppRegistration({
        displayName: `sqlapps-${builderAppName}`,
        tenantId: ctx.tenantId,
        redirectUris: [callbackUrl],
        managedIdentityPrincipalId: sqlInfo.identityPrincipalId,
        ownerObjectId: ctx.userObjectId,
    });
    config.online = {
        ...config.online,
        entraAppId: entraApp.appId,
        entraAppObjectId: entraApp.appObjectId,
        entraServicePrincipalId: entraApp.servicePrincipalId,
    };
    writeSqlAppConfig(appDir, config);
    // "customer" mode = our single-tenant app registration (not Builder's shared multi-tenant app),
    // so the registration's "assignment required" setting decides who may sign in.
    const authPut = await armFetch(authUrl, token, {
        method: "PUT",
        contentType: "application/json",
        body: JSON.stringify({
            properties: {
                mode: "required",
                primaryBrowserProvider: "entraId",
                entraId: {
                    state: "Enabled",
                    applicationMode: "customer",
                    customerApplication: {
                        clientId: entraApp.appId,
                        homeTenantId: ctx.tenantId,
                        workloadIdentityResourceId: sqlInfo.identityId,
                    },
                },
            },
        }),
    });
    const authState = JSON.parse(authPut.text) as {
        properties?: { entraSetup?: { readiness?: string; setupMessage?: string } };
    };
    if (authPut.status >= 400 || authState.properties?.entraSetup?.readiness !== "ready") {
        throw new Error(
            `Builder sign-in setup failed (${authPut.status}): ${authState.properties?.entraSetup?.setupMessage ?? authPut.text}`,
        );
    }
    logger.record(
        "configure-sign-in",
        true,
        Date.now() - tAuth,
        `Entra sign-in required; app registration ${entraApp.appId}; access granted to ${ctx.userUpn}.`,
    );

    const liveUrl = await uploadAndActivateBuilder(
        appDir,
        ctx.subscriptionId,
        rg,
        region,
        builderAppName,
        staticDir,
        token,
        logger,
        t0,
    );

    return {
        host: "app-service-builder",
        region,
        url: liveUrl,
        apiUrl: liveUrl ? `${liveUrl.replace(/\/$/, "")}/api` : undefined,
        resourceGroup: rg,
        entraAppId: entraApp.appId,
        entraAppObjectId: entraApp.appObjectId,
        entraServicePrincipalId: entraApp.servicePrincipalId,
        sqlServerFqdn: sqlInfo.sqlServerFqdn,
        builderAppName,
        identityName: sqlInfo.identityName,
        tenantId: ctx.tenantId,
        subscriptionId: ctx.subscriptionId,
        sqlAdminUpn: ctx.userUpn,
        lastDeployedMigration: migInfo.lastMigrationNumber,
        lastDeployedAt: new Date().toISOString(),
    };
}

/**
 * Packages the UI and Data API builder, uploads them to the Builder app, activates the new
 * version, and checks that sign-in is enforced. Returns the app's URL.
 */
async function uploadAndActivateBuilder(
    appDir: string,
    subscriptionId: string,
    rg: string,
    region: string,
    builderAppName: string,
    staticDir: string,
    token: string,
    logger: RunLogger,
    t0: number,
): Promise<string | undefined> {
    const appArmUrl = `https://management.azure.com/subscriptions/${subscriptionId}/resourceGroups/${rg}/providers/Microsoft.Web/builderApps/${builderAppName}?api-version=${BUILDER_API_VERSION}`;
    const ctx = { subscriptionId };
    const tPkg = Date.now();
    // Stage the ZIP:
    //   static/  pre-built UI, served by Builder at /
    //   dab/     Data API builder, served by Builder at /api (the prefix is NOT stripped, which
    //            matches runtime.rest.path=/api and runtime.graphql.path=/api/graphql)
    // The real Microsoft Data API builder engine is installed during the Oryx build with
    // `dotnet tool install` (the Builder build sandbox has NuGet access), so the upload stays tiny
    // and nothing has to be downloaded on this machine or at container start-up.
    // Oryx only detects the dotnet platform when a project file exists in the component root,
    // even with an explicit platform/platformVersion, so dab/ carries a stub csproj. The custom
    // build command replaces `dotnet publish`, so the stub is never compiled.
    const stageDir = fs.mkdtempSync(path.join(os.tmpdir(), "sqlapps-builder-stage-"));
    const zipPath = path.join(os.tmpdir(), `sqlapps-builder-${builderAppName}.zip`);
    try {
        fs.cpSync(staticDir, path.join(stageDir, "static"), { recursive: true });
        const stageDabRoot = path.join(stageDir, "dab");
        fs.mkdirSync(stageDabRoot, { recursive: true });
        fs.writeFileSync(
            path.join(stageDabRoot, "dab-config.json"),
            createOnlineDabConfig(appDir, "AppService"),
            "utf8",
        );
        fs.writeFileSync(
            path.join(stageDabRoot, "DataApiBuilder.csproj"),
            [
                '<Project Sdk="Microsoft.NET.Sdk">',
                "  <!-- Platform-detection marker for Oryx only; the custom build never compiles it. -->",
                "  <PropertyGroup>",
                "    <TargetFramework>net10.0</TargetFramework>",
                "  </PropertyGroup>",
                "</Project>",
                "",
            ].join("\n"),
            "utf8",
        );

        const builderYaml = [
            `name: ${builderAppName}`,
            "components:",
            "  - name: ui",
            "    role: static",
            "    rootDirectory: static",
            "    output: .",
            "    path: /",
            "  - name: dab",
            "    role: web",
            "    platform: dotnet",
            '    platformVersion: "10"',
            "    rootDirectory: dab",
            `    build: dotnet tool install Microsoft.DataApiBuilder --version ${DAB_VERSION} --tool-path "$DESTINATION_DIR/tools" && cp dab-config.json "$DESTINATION_DIR/dab-config.json"`,
            "    path: /api",
            "    run:",
            "      port: 8080",
            "      start: ./tools/dab start --config ./dab-config.json",
            "",
        ].join("\n");
        fs.writeFileSync(path.join(stageDir, "builder.yaml"), builderYaml, "utf8");

        await zipDirectoryPosix(stageDir, zipPath);

        const requestId = randomUUID();
        const beginRes = await armFetch(
            `https://management.azure.com/subscriptions/${ctx.subscriptionId}/resourceGroups/${rg}/providers/Microsoft.Web/builderApps/${builderAppName}/beginSourceUpload?api-version=${BUILDER_API_VERSION}`,
            token,
            {
                method: "POST",
                contentType: "application/json",
                body: JSON.stringify({
                    idempotencyKey: requestId,
                    manifestYaml: builderYaml,
                }),
            },
        );
        if (beginRes.status >= 400) {
            throw new Error(
                `Builder beginSourceUpload failed (${beginRes.status}): ${beginRes.text}`,
            );
        }
        const uploadInfo = JSON.parse(beginRes.text) as { artifactId: string; uploadUrl: string };
        const zipBytes = fs.readFileSync(zipPath);

        const uploadRes = await fetch(uploadInfo.uploadUrl, {
            method: "PUT",
            headers: {
                Authorization: `Bearer ${token}`,
                "Content-Type": "application/zip",
                "Content-Length": String(zipBytes.length),
            },
            body: zipBytes,
        });
        if (!uploadRes.ok) {
            throw new Error(
                `Builder ZIP upload failed (${uploadRes.status}): ${await uploadRes.text()}`,
            );
        }
        logger.record(
            "package-and-upload",
            true,
            Date.now() - tPkg,
            `Packaged and uploaded ZIP (${zipBytes.length} bytes) to Builder.`,
        );

        const tAct = Date.now();
        const deployRes = await armFetch(
            `https://management.azure.com/subscriptions/${ctx.subscriptionId}/resourceGroups/${rg}/providers/Microsoft.Web/builderApps/${builderAppName}/deploy?api-version=${BUILDER_API_VERSION}`,
            token,
            {
                method: "POST",
                contentType: "application/json",
                body: JSON.stringify({
                    idempotencyKey: requestId,
                    source: {
                        kind: "uploadedArtifact",
                        artifactId: uploadInfo.artifactId,
                    },
                }),
            },
        );
        if (deployRes.status >= 400) {
            throw new Error(`Builder deploy failed (${deployRes.status}): ${deployRes.text}`);
        }
        const deployOp = deployRes.headers.get("azure-asyncoperation");
        if (deployOp) {
            try {
                await pollAsyncOperation(deployOp, token, 480000);
            } catch (err) {
                const tail = await fetchBuilderDeploymentLogTail(
                    region,
                    ctx.subscriptionId,
                    rg,
                    builderAppName,
                    token,
                );
                throw new Error(
                    `${err instanceof Error ? err.message : String(err)}${tail ? `\n--- Builder deployment log ---\n${tail}` : ""}`,
                );
            }
        }
        logger.record(
            "activate-host",
            true,
            Date.now() - tAct,
            `Builder build & activation succeeded for ${builderAppName}.`,
        );

        const tHealth = Date.now();
        const showRes = await armFetch(appArmUrl, token);
        const showJson = JSON.parse(showRes.text) as {
            properties?: { runtime?: { url?: string } };
        };
        const liveUrl = showJson.properties?.runtime?.url;
        let healthOk = false;
        let healthDetail = `No runtime URL reported for ${builderAppName}.`;
        if (liveUrl) {
            // DAB start-up is proven by Builder's own deployment health check (the deploy only
            // succeeds once the web component answers). Here we prove sign-in is enforced.
            const signIn = await verifySignInEnforced(liveUrl, 90000);
            healthOk = signIn.ok;
            healthDetail = signIn.detail;
        }
        logger.record("health-verify", healthOk, Date.now() - tHealth, healthDetail);

        logger.record(
            "deploy-app-service-builder",
            true,
            Date.now() - t0,
            `Deployed to App Service Builder: ${liveUrl ?? builderAppName}`,
        );

        return liveUrl;
    } finally {
        fs.rmSync(stageDir, { recursive: true, force: true });
        if (fs.existsSync(zipPath)) {
            fs.unlinkSync(zipPath);
        }
    }
}

async function buildContainerImagesInAcr(
    appDir: string,
    staticDir: string,
    resourceGroup: string,
    region: string,
    workload: string,
    suffix: string,
    dabInternalHost: string,
    sqlappsVersion: string,
    logger: RunLogger,
    /** Build into this registry instead of creating one (a redeploy). */
    existingAcrName?: string,
): Promise<{
    acrName: string;
    acrServer: string;
    acrUser: string;
    acrPassword: string;
    webImage: string;
    dabImage: string;
}> {
    const t0 = Date.now();
    const acrName =
        existingAcrName ?? `acr${workload}${suffix}`.replace(/[^a-z0-9]/g, "").slice(0, 40);
    if (!existingAcrName) {
        await runCmd("az", [
            "acr",
            "create",
            "--resource-group",
            resourceGroup,
            "--name",
            acrName,
            "--location",
            region,
            "--sku",
            "Basic",
            "--admin-enabled",
            "true",
            "--tags",
            `sqlapps-version=${sqlappsVersion}`,
            "-o",
            "none",
        ]);
    }
    const acrServer = `${acrName}.azurecr.io`;
    const webImage = `${acrServer}/web:${suffix}`;
    const dabImage = `${acrServer}/dab:${suffix}`;
    const stageDir = fs.mkdtempSync(path.join(os.tmpdir(), "sqlapps-acr-stage-"));
    try {
        fs.cpSync(staticDir, path.join(stageDir, "www"), { recursive: true });
        fs.writeFileSync(
            path.join(stageDir, "dab-config.json"),
            createOnlineDabConfig(appDir, "AppService"),
            "utf8",
        );
        // nginx forwards request headers unchanged, including the X-MS-CLIENT-PRINCIPAL* headers
        // that Container Apps authentication adds for the signed-in user.
        const nginxConf = [
            "server {",
            "  listen 8080;",
            "  root /usr/share/nginx/html;",
            "  index index.html;",
            "  location /api {",
            `    proxy_pass ${dabInternalHost};`,
            "    proxy_http_version 1.1;",
            "    proxy_set_header Host $proxy_host;",
            "    proxy_ssl_server_name on;",
            // DAB scales to zero. The first request after idle waits for a cold start, which
            // includes resuming the auto-paused free database. The nginx default of 60 s returns 504.
            "    proxy_connect_timeout 180s;",
            "    proxy_read_timeout 180s;",
            "  }",
            "  location / {",
            "    try_files $uri $uri/ /index.html;",
            "  }",
            "}",
            "",
        ].join("\n");
        fs.writeFileSync(path.join(stageDir, "default.conf"), nginxConf, "utf8");
        fs.writeFileSync(
            path.join(stageDir, "Dockerfile.web"),
            [
                "FROM nginx:1.27-alpine",
                "COPY www /usr/share/nginx/html",
                "COPY default.conf /etc/nginx/conf.d/default.conf",
                "EXPOSE 8080",
            ].join("\n") + "\n",
            "utf8",
        );
        fs.writeFileSync(
            path.join(stageDir, "Dockerfile.dab"),
            [
                `FROM mcr.microsoft.com/azure-databases/data-api-builder:${DAB_VERSION}`,
                "COPY dab-config.json /App/dab-config.json",
                "ENV ASPNETCORE_URLS=http://+:5000",
                "EXPOSE 5000",
            ].join("\n") + "\n",
            "utf8",
        );
        // Build in Azure (ACR Tasks), so no local Docker is needed.
        const acrBuild = (file: string, image: string) =>
            runCmd(
                "az",
                [
                    "acr",
                    "build",
                    "--registry",
                    acrName,
                    "--image",
                    image.slice(acrServer.length + 1),
                    "--file",
                    path.join(stageDir, file),
                    "--no-logs",
                    "-o",
                    "none",
                    stageDir,
                ],
                { timeoutMs: 900000 },
            );
        await Promise.all([
            acrBuild("Dockerfile.web", webImage),
            acrBuild("Dockerfile.dab", dabImage),
        ]);
        const { stdout: credRaw } = await runCmd("az", [
            "acr",
            "credential",
            "show",
            "--name",
            acrName,
            "-o",
            "json",
        ]);
        const cred = JSON.parse(credRaw) as {
            username: string;
            passwords: Array<{ value: string }>;
        };
        logger.record(
            "build-images",
            true,
            Date.now() - t0,
            `Built ${webImage} and ${dabImage} (DAB ${DAB_VERSION}) with ACR Tasks.`,
        );
        return {
            acrName,
            acrServer,
            acrUser: cred.username,
            acrPassword: cred.passwords[0].value,
            webImage,
            dabImage,
        };
    } finally {
        fs.rmSync(stageDir, { recursive: true, force: true });
    }
}

/** Container Apps authentication reads the managed identity's client ID from this secret (MI as FIC). */
const ACA_MI_FIC_SECRET = "override-use-mi-fic-assertion-client-id";

async function deployToContainerApps(
    appDir: string,
    config: SqlAppConfig,
    stack: StackProvider,
    input: DeployAppInput,
    logger: RunLogger,
): Promise<SqlAppOnlineState> {
    const ctx = await getAzureContext();
    const region = input.region ?? "westus2";
    const workload = sanitizeToken(config.name, 8);
    const suffix = shortSuffix();
    const rg = input.resourceGroup ?? `rg-sqlapps-${workload}-${suffix}`;
    config.online = { host: "container-apps", region, resourceGroup: rg };
    writeSqlAppConfig(appDir, config);

    const envName = `env-${workload}-${suffix}`;
    const dabAppName = `dab-${workload}-${suffix}`;
    const webAppName = `web-${workload}-${suffix}`;

    const [staticDir, sqlInfo] = await Promise.all([
        buildUiStaticBundle(appDir, stack, logger),
        provisionFreeAzureSqlAndIdentity(
            ctx,
            rg,
            region,
            workload,
            config.databaseName,
            config.sqlappsVersion,
            logger,
        ),
    ]);

    const t0 = Date.now();
    // Container Apps env, SQL migrations, and image builds run in parallel.
    const [migInfo, defaultDomain, acrInfo] = await Promise.all([
        grantIdentityAndApplyOnlineMigrations(
            appDir,
            rg,
            sqlInfo.sqlServerName,
            sqlInfo.sqlServerFqdn,
            sqlInfo.databaseName,
            sqlInfo.identityName,
            logger,
        ),
        (async () => {
            const tEnv = Date.now();
            const { stdout } = await runCmd("az", [
                "containerapp",
                "env",
                "create",
                "--resource-group",
                rg,
                "--name",
                envName,
                "--location",
                region,
                "--logs-destination",
                "none",
                "--tags",
                `sqlapps-version=${config.sqlappsVersion}`,
                "--query",
                "properties.defaultDomain",
                "-o",
                "tsv",
            ]);
            logger.record(
                "provision-host",
                true,
                Date.now() - tEnv,
                `Created Container Apps Consumption environment ${envName}.`,
            );
            return stdout.trim();
        })(),
        buildContainerImagesInAcr(
            appDir,
            staticDir,
            rg,
            region,
            workload,
            suffix,
            `http://${dabAppName}`,
            config.sqlappsVersion,
            logger,
        ),
    ]);

    // Sign-in app registration. The web app's public URL is known before it exists.
    const tAuthApp = Date.now();
    const webFqdn = `${webAppName}.${defaultDomain}`;
    const entraApp = await createAppRegistration({
        displayName: `sqlapps-${webAppName}`,
        tenantId: ctx.tenantId,
        redirectUris: [`https://${webFqdn}/.auth/login/aad/callback`],
        managedIdentityPrincipalId: sqlInfo.identityPrincipalId,
        ownerObjectId: ctx.userObjectId,
    });
    config.online = {
        ...config.online,
        entraAppId: entraApp.appId,
        entraAppObjectId: entraApp.appObjectId,
        entraServicePrincipalId: entraApp.servicePrincipalId,
    };
    writeSqlAppConfig(appDir, config);
    logger.record(
        "create-sign-in-app",
        true,
        Date.now() - tAuthApp,
        `Created app registration ${entraApp.appId}; access granted to ${ctx.userUpn}.`,
    );

    const connStr = managedIdentityConnectionString(sqlInfo);
    const registryArgs = [
        "--registry-server",
        acrInfo.acrServer,
        "--registry-username",
        acrInfo.acrUser,
        "--registry-password",
        acrInfo.acrPassword,
    ];

    const tAct = Date.now();
    await Promise.all([
        // DAB: internal ingress only, so it is reachable only from inside the environment (the web
        // app). WEBSITE_AUTH_ENABLED satisfies DAB's production guard for the AppService provider;
        // the identity headers it trusts come from Container Apps authentication on the web app.
        runCmd("az", [
            "containerapp",
            "create",
            "--resource-group",
            rg,
            "--environment",
            envName,
            "--name",
            dabAppName,
            "--image",
            acrInfo.dabImage,
            ...registryArgs,
            "--ingress",
            "internal",
            "--target-port",
            "5000",
            // The 0.5 vCPU default makes DAB start too slowly after scale-to-zero.
            "--cpu",
            "1.0",
            "--memory",
            "2Gi",
            "--user-assigned",
            sqlInfo.identityId,
            "--env-vars",
            `SQL_CONNECTION_STRING=${connStr}`,
            "WEBSITE_AUTH_ENABLED=true",
            "--tags",
            `sqlapps-version=${config.sqlappsVersion}`,
            "-o",
            "none",
        ]),
        // Web: created with internal ingress; it only goes public after sign-in is enforced.
        runCmd("az", [
            "containerapp",
            "create",
            "--resource-group",
            rg,
            "--environment",
            envName,
            "--name",
            webAppName,
            "--image",
            acrInfo.webImage,
            ...registryArgs,
            "--ingress",
            "internal",
            "--target-port",
            "8080",
            "--user-assigned",
            sqlInfo.identityId,
            "--secrets",
            `${ACA_MI_FIC_SECRET}=${sqlInfo.identityClientId}`,
            "--tags",
            `sqlapps-version=${config.sqlappsVersion}`,
            "-o",
            "none",
        ]),
    ]);
    logger.record(
        "activate-host",
        true,
        Date.now() - tAct,
        `Created internal DAB (${dabAppName}) and Web (${webAppName}) Container Apps.`,
    );

    const tAuth = Date.now();
    await runCmd("az", [
        "containerapp",
        "auth",
        "microsoft",
        "update",
        "--resource-group",
        rg,
        "--name",
        webAppName,
        "--client-id",
        entraApp.appId,
        "--client-secret-name",
        ACA_MI_FIC_SECRET,
        "--issuer",
        `https://login.microsoftonline.com/${ctx.tenantId}/v2.0`,
        "--yes",
        "-o",
        "none",
    ]);
    await runCmd("az", [
        "containerapp",
        "auth",
        "update",
        "--resource-group",
        rg,
        "--name",
        webAppName,
        "--enabled",
        "true",
        "--unauthenticated-client-action",
        "RedirectToLoginPage",
        "--redirect-provider",
        "azureactivedirectory",
        "-o",
        "none",
    ]);
    await runCmd("az", [
        "containerapp",
        "ingress",
        "update",
        "--resource-group",
        rg,
        "--name",
        webAppName,
        "--type",
        "external",
        "-o",
        "none",
    ]);
    logger.record(
        "configure-sign-in",
        true,
        Date.now() - tAuth,
        "Entra sign-in required on the web app; then switched its ingress to external.",
    );

    const tHealth = Date.now();
    const liveUrl = `https://${webFqdn}`;
    const signIn = await verifySignInEnforced(liveUrl, 120000);
    const signInEnforced = signIn.ok;
    const status = signIn.uiStatus;
    logger.record("health-verify", signInEnforced, Date.now() - tHealth, signIn.detail);
    if (!signInEnforced) {
        throw new Error(
            `Sign-in is not enforced on ${liveUrl} (status ${status || "none"}); the app was left deployed for inspection.`,
        );
    }

    logger.record(
        "deploy-container-apps",
        true,
        Date.now() - t0,
        `Deployed to Container Apps: ${liveUrl}`,
    );

    return {
        host: "container-apps",
        region,
        url: liveUrl,
        apiUrl: `${liveUrl}/api`,
        resourceGroup: rg,
        sqlServerFqdn: sqlInfo.sqlServerFqdn,
        tenantId: ctx.tenantId,
        subscriptionId: ctx.subscriptionId,
        sqlAdminUpn: ctx.userUpn,
        containerAppNames: [webAppName, dabAppName],
        acrName: acrInfo.acrName,
        identityName: sqlInfo.identityName,
        entraAppId: entraApp.appId,
        entraAppObjectId: entraApp.appObjectId,
        entraServicePrincipalId: entraApp.servicePrincipalId,
        lastDeployedMigration: migInfo.lastMigrationNumber,
        lastDeployedAt: new Date().toISOString(),
    };
}

async function deployToFabricRayfin(
    appDir: string,
    input: DeployAppInput,
    logger: RunLogger,
): Promise<SqlAppOnlineState> {
    // Rayfin signs in with its own MSAL cache (`rayfin login`), separate from az.
    const tLogin = Date.now();
    let loginTenant: string | undefined;
    try {
        const { stdout } = await runCmd("rayfin", ["login", "status", "--json"], {
            cwd: appDir,
            timeoutMs: 60000,
        });
        const status = JSON.parse(lastJsonLine(stdout) ?? "{}") as {
            status?: string;
            tenant?: string;
        };
        if (status.status !== "ok") {
            throw new Error(stdout);
        }
        loginTenant = status.tenant;
    } catch {
        logger.record(
            "rayfin-login",
            false,
            Date.now() - tLogin,
            "Not signed in to Rayfin.",
            "Run `rayfin login` (add --tenant <id> if your account spans tenants), then deploy again.",
        );
        throw new Error("Not signed in to Rayfin. Run `rayfin login`, then deploy again.");
    }
    logger.record(
        "rayfin-login",
        true,
        Date.now() - tLogin,
        `Signed in to Rayfin (tenant ${loginTenant ?? "unknown"}).`,
    );

    // `rayfin up` runs the app build, which needs dependencies.
    if (!fs.existsSync(path.join(appDir, "node_modules"))) {
        const tInstall = Date.now();
        await runCmd("npm", ["ci", "--no-audit", "--no-fund"], { cwd: appDir, timeoutMs: 600000 });
        logger.record(
            "install-dependencies",
            true,
            Date.now() - tInstall,
            "Installed npm dependencies.",
        );
    }

    const t0 = Date.now();
    const args = ["up", "--yes", "--json"];
    if (input.fabricWorkspaceId) {
        args.push("--workspace-id", input.fabricWorkspaceId);
    } else if (input.fabricWorkspace) {
        args.push("--workspace", input.fabricWorkspace);
    }
    if (input.fabricTenant) {
        args.push("--tenant", input.fabricTenant);
    }
    // rayfin up refuses schema changes that lose data unless forced.
    if (input.allowDataLoss) {
        args.push("--force");
    }
    let upOutput: string;
    try {
        const { stdout, stderr } = await runCmd("rayfin", args, { cwd: appDir, timeoutMs: 900000 });
        upOutput = [stdout, stderr].join("\n");
    } catch (err) {
        const e = err as { stdout?: string; stderr?: string; message?: string };
        const detail = (e.stdout || e.stderr || e.message || String(err)).slice(-3000);
        logger.record(
            "rayfin-up",
            false,
            Date.now() - t0,
            detail,
            "Fix the reported problem and deploy again.",
        );
        throw new Error(`rayfin up failed: ${detail}`);
    }

    // rayfin/.deployments.json is the source of truth for what was deployed where.
    const record = readActiveRayfinDeployment(appDir);
    if (!record?.fabricItemId || !record.fabricWorkspaceId) {
        throw new Error(
            `rayfin up finished but rayfin/.deployments.json has no deployment record. Output: ${upOutput.slice(-2000)}`,
        );
    }
    logger.record(
        "rayfin-up",
        true,
        Date.now() - t0,
        `Deployed Fabric item ${record.itemName ?? record.fabricItemId} to workspace ${record.fabricWorkspaceId}: ${record.hostingUrl ?? "(no hosting URL)"}.`,
    );

    // Fabric serves Rayfin static assets as "protected": anonymous visitors must be refused.
    if (record.hostingUrl) {
        const tVerify = Date.now();
        let status = 0;
        for (let i = 0; i < 12 && status !== 401 && status !== 403 && status !== 302; i++) {
            try {
                status = (await fetch(record.hostingUrl, { redirect: "manual" })).status;
            } catch {
                status = 0;
            }
            if (status !== 401 && status !== 403 && status !== 302) {
                await new Promise((r) => setTimeout(r, 5000));
            }
        }
        const enforced = status === 401 || status === 403 || status === 302;
        logger.record(
            "health-verify",
            enforced,
            Date.now() - tVerify,
            enforced
                ? `Sign-in enforced on ${record.hostingUrl}: anonymous visitors get ${status}.`
                : `Expected ${record.hostingUrl} to refuse anonymous visitors, got ${status}.`,
        );
        if (!enforced) {
            throw new Error(
                `${record.hostingUrl} answered ${status} to an anonymous visitor; Fabric sign-in is not enforced. The app was left deployed for inspection.`,
            );
        }
    }

    return {
        host: "fabric-rayfin",
        region: "fabric",
        url: record.hostingUrl,
        apiUrl: record.fabricApiUrl,
        fabricWorkspaceId: record.fabricWorkspaceId,
        fabricItemId: record.fabricItemId,
        fabricTenantId: record.fabricTenantId ?? loginTenant,
        fabricPortalUrl: record.fabricDeepLink,
        lastDeployedAt: new Date().toISOString(),
    };
}

/** Settings in rayfin/.env and the frontend .env.local that point at one specific Fabric item. */
const RAYFIN_ITEM_ENV_KEYS =
    /^(?:VITE_)?RAYFIN_PUBLIC_(?:API_URL|PUBLISHABLE_KEY|ITEM_ID|WORKSPACE_ID)=/;

function readRayfinEnv(appDir: string): Record<string, string> {
    const envFile = path.join(appDir, "rayfin", ".env");
    const values: Record<string, string> = {};
    if (fs.existsSync(envFile)) {
        for (const line of fs.readFileSync(envFile, "utf8").split(/\r?\n/)) {
            const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
            if (m) {
                values[m[1]] = m[2].trim();
            }
        }
    }
    return values;
}

/**
 * True when the app has a Fabric backend: deployed, or made by its first local run (`rayfin dev`),
 * which only rayfin/.env records. `deleteAppOnline` deletes it in both cases.
 */
export function hasFabricBackend(appDir: string, config: SqlAppConfig): boolean {
    if (config.online?.host === "fabric-rayfin") {
        return true;
    }
    if (config.online || config.stack !== "fabric-rayfin") {
        return false;
    }
    const env = readRayfinEnv(appDir);
    return Boolean(env.RAYFIN_PUBLIC_ITEM_ID && env.RAYFIN_PUBLIC_WORKSPACE_ID);
}

/** The files `deleteAppOnline` reads, relative to the app folder. */
export const ONLINE_RECORD_FILES = ["sqlapp.json", path.join("rayfin", ".env")];

/**
 * Forgets a deleted Fabric item, so the next `rayfin dev` or `rayfin up` provisions a new one
 * instead of calling the deleted backend.
 */
function forgetRayfinBackend(appDir: string): void {
    const deploymentsFile = path.join(appDir, "rayfin", ".deployments.json");
    if (fs.existsSync(deploymentsFile)) {
        fs.rmSync(deploymentsFile);
    }
    for (const envFile of [path.join(appDir, "rayfin", ".env"), path.join(appDir, ".env.local")]) {
        if (!fs.existsSync(envFile)) {
            continue;
        }
        const kept = fs
            .readFileSync(envFile, "utf8")
            .split(/\r?\n/)
            .filter((line) => !RAYFIN_ITEM_ENV_KEYS.test(line.trim()));
        fs.writeFileSync(envFile, kept.join("\n"), "utf8");
    }
}

function lastJsonLine(text: string): string | undefined {
    return text
        .split(/\r?\n/)
        .reverse()
        .find((line) => line.trim().startsWith("{"));
}

/**
 * A redeploy updates the app where it is: same resource group, database (with its data),
 * identity, and host. Only a finished deploy to the same host, in the same group, is updated.
 */
function canUpdateOnline(config: SqlAppConfig, input: DeployAppInput): boolean {
    const online = config.online;
    return Boolean(
        online &&
            online.host === input.host &&
            online.url &&
            online.resourceGroup &&
            online.sqlServerFqdn &&
            (!input.resourceGroup || input.resourceGroup === online.resourceGroup),
    );
}

async function firstName(args: string[]): Promise<string> {
    const { stdout } = await runCmd("az", [...args, "--query", "[0].name", "-o", "tsv"]);
    const name = stdout.trim();
    if (!name) {
        throw new Error(`Nothing found: az ${args.join(" ")}`);
    }
    return name;
}

/** The managed identity the app uses; deploys before it was recorded have one per group. */
async function appIdentityName(online: SqlAppOnlineState): Promise<string> {
    return (
        online.identityName ??
        firstName(["identity", "list", "--resource-group", online.resourceGroup!])
    );
}

async function updateAppServiceBuilder(
    appDir: string,
    config: SqlAppConfig,
    stack: StackProvider,
    logger: RunLogger,
): Promise<SqlAppOnlineState> {
    const online = config.online!;
    const ctx = await getAzureContext();
    const rg = online.resourceGroup!;
    const sqlServerFqdn = online.sqlServerFqdn!;
    const token = await getArmToken();
    const t0 = Date.now();
    const builderAppName =
        online.builderAppName ??
        (await (async () => {
            const res = await armFetch(
                `https://management.azure.com/subscriptions/${ctx.subscriptionId}/resourceGroups/${rg}/providers/Microsoft.Web/builderApps?api-version=${BUILDER_API_VERSION}`,
                token,
            );
            const name = (JSON.parse(res.text) as { value?: { name: string }[] }).value?.[0]?.name;
            if (!name) {
                throw new Error(`No Builder app found in resource group ${rg}.`);
            }
            return name;
        })());
    const identityName = await appIdentityName(online);
    const [staticDir, migInfo] = await Promise.all([
        buildUiStaticBundle(appDir, stack, logger),
        grantIdentityAndApplyOnlineMigrations(
            appDir,
            rg,
            sqlServerFqdn.split(".")[0],
            sqlServerFqdn,
            config.databaseName,
            identityName,
            logger,
        ),
    ]);
    const liveUrl = await uploadAndActivateBuilder(
        appDir,
        ctx.subscriptionId,
        rg,
        online.region,
        builderAppName,
        staticDir,
        token,
        logger,
        t0,
    );
    return {
        ...online,
        url: liveUrl ?? online.url,
        apiUrl: liveUrl ? `${liveUrl.replace(/\/$/, "")}/api` : online.apiUrl,
        builderAppName,
        identityName,
        tenantId: ctx.tenantId,
        subscriptionId: ctx.subscriptionId,
        lastDeployedMigration: migInfo.lastMigrationNumber,
        lastDeployedAt: new Date().toISOString(),
    };
}

async function updateContainerApps(
    appDir: string,
    config: SqlAppConfig,
    stack: StackProvider,
    logger: RunLogger,
): Promise<SqlAppOnlineState> {
    const online = config.online!;
    const ctx = await getAzureContext();
    const rg = online.resourceGroup!;
    const sqlServerFqdn = online.sqlServerFqdn!;
    const t0 = Date.now();
    const appNames =
        online.containerAppNames ??
        (await containerApps(online, ctx.subscriptionId)).map((a) => a.name);
    const webAppName = appNames.find((n) => n.startsWith("web-"));
    const dabAppName = appNames.find((n) => n.startsWith("dab-"));
    if (!webAppName || !dabAppName) {
        throw new Error(`The app's container apps were not found in resource group ${rg}.`);
    }
    const acrName = online.acrName ?? (await firstName(["acr", "list", "--resource-group", rg]));
    const identityName = await appIdentityName(online);
    const staticDir = await buildUiStaticBundle(appDir, stack, logger);
    const [migInfo, acrInfo] = await Promise.all([
        grantIdentityAndApplyOnlineMigrations(
            appDir,
            rg,
            sqlServerFqdn.split(".")[0],
            sqlServerFqdn,
            config.databaseName,
            identityName,
            logger,
        ),
        buildContainerImagesInAcr(
            appDir,
            staticDir,
            rg,
            online.region,
            sanitizeToken(config.name, 8),
            shortSuffix(),
            `http://${dabAppName}`,
            config.sqlappsVersion,
            logger,
            acrName,
        ),
    ]);
    const tAct = Date.now();
    await Promise.all(
        [
            [dabAppName, acrInfo.dabImage],
            [webAppName, acrInfo.webImage],
        ].map(([name, image]) =>
            runCmd("az", [
                "containerapp",
                "update",
                "--resource-group",
                rg,
                "--name",
                name,
                "--image",
                image,
                "-o",
                "none",
            ]),
        ),
    );
    logger.record(
        "activate-host",
        true,
        Date.now() - tAct,
        `Updated ${dabAppName} and ${webAppName} to the new images.`,
    );
    logger.record(
        "deploy-container-apps",
        true,
        Date.now() - t0,
        `Updated the app on Container Apps: ${online.url}`,
    );
    return {
        ...online,
        containerAppNames: [webAppName, dabAppName],
        acrName,
        identityName,
        tenantId: ctx.tenantId,
        subscriptionId: ctx.subscriptionId,
        lastDeployedMigration: migInfo.lastMigrationNumber,
        lastDeployedAt: new Date().toISOString(),
    };
}

export async function deployAppOnline(
    appDir: string,
    config: SqlAppConfig,
    stack: StackProvider,
    input: DeployAppInput,
    logger: RunLogger,
): Promise<SqlAppOnlineState> {
    let online: SqlAppOnlineState;
    switch (input.host) {
        case "app-service-builder":
            online = canUpdateOnline(config, input)
                ? await updateAppServiceBuilder(appDir, config, stack, logger)
                : await deployToAppServiceBuilder(appDir, config, stack, input, logger);
            break;
        case "container-apps":
            online = canUpdateOnline(config, input)
                ? await updateContainerApps(appDir, config, stack, logger)
                : await deployToContainerApps(appDir, config, stack, input, logger);
            break;
        case "fabric-rayfin":
            online = await deployToFabricRayfin(appDir, input, logger);
            break;
        default:
            throw new Error(`Unsupported deploy target "${input.host}".`);
    }

    // After the deploy, which rewrites some files itself (rayfin.yml), so they are not counted as
    // changes not online.
    const tree = snapshotWorkingTree(appDir);
    if (tree) {
        online.lastDeployedTree = tree;
        keepDeployedTree(appDir, tree);
    }
    config.host = input.host;
    config.online = online;
    writeSqlAppConfig(appDir, config);
    // What is online now, to show the tables changed after this deploy.
    saveDeployedSchema(appDir, config);
    return online;
}

/** Deploy errors with a known cause, in words the user can act on. */
export interface KnownDeployError {
    code: "freeDatabaseLimit" | "authorization";
    message: string;
    fix: string;
}

export function explainDeployError(error: string): KnownDeployError | undefined {
    // The failed command is in the error text; its own flags mention the free limit.
    const text = error.replace(/--use-free-limit|--free-limit-exhaustion-behavior/gi, "");
    if (
        /FreeDatabase\w*(Limit|Exceeded|Count)|(maximum|limit)[^.]{0,80}free (database|offer)|free (database|offer)s?[^.]{0,80}(limit|maximum|exceed)/i.test(
            text,
        )
    ) {
        return {
            code: "freeDatabaseLimit",
            message:
                "The subscription has used all its free Azure SQL databases (10 per subscription).",
            fix: "Delete an app you no longer need online (Apps view, Delete Deployment), or deploy to another subscription.",
        };
    }
    if (/AuthorizationFailed/i.test(text)) {
        return {
            code: "authorization",
            message: "Your account can't create resources in this subscription.",
            fix: "Pick a subscription where you can create resource groups (Contributor or Owner), or ask its owner for access.",
        };
    }
    return undefined;
}

export async function deleteAppOnline(
    appDir: string,
    config: SqlAppConfig,
    logger: RunLogger,
): Promise<{ deleted: string }> {
    const t0 = Date.now();
    const online = config.online;

    // Fabric: `sqlapps run` (rayfin dev) creates the backend even before any deploy, so the
    // item can be known only from rayfin/.env.
    if (online?.host === "fabric-rayfin" || (!online && config.stack === "fabric-rayfin")) {
        const env = readRayfinEnv(appDir);
        const itemId = online?.fabricItemId ?? env.RAYFIN_PUBLIC_ITEM_ID;
        const workspaceId = online?.fabricWorkspaceId ?? env.RAYFIN_PUBLIC_WORKSPACE_ID;
        const tenantId = online?.fabricTenantId ?? env.RAYFIN_PUBLIC_TENANT_ID;
        if (!itemId || !workspaceId) {
            return { deleted: "nothing (no Fabric backend recorded for this app)" };
        }
        await deleteFabricItem(tenantId, workspaceId, itemId);
        const workspaceName = await deleteAutoCreatedWorkspace(tenantId, workspaceId, config.name);
        forgetRayfinBackend(appDir);
        delete config.online;
        forgetDeployedSchema(appDir);
        writeSqlAppConfig(appDir, config);
        const deleted = `Fabric item ${itemId}${workspaceName ? ` and its workspace "${workspaceName}"` : ` (workspace ${workspaceId} kept)`}`;
        logger.record("delete-online", true, Date.now() - t0, `Deleted ${deleted}.`);
        return { deleted };
    }

    if (!online) {
        return { deleted: "nothing (app has no recorded online state)" };
    }

    const rg = online.resourceGroup;
    if (!rg || !rg.startsWith("rg-sqlapps-")) {
        throw new Error(
            `Refusing to delete resource group "${rg ?? ""}" because it does not have the owned "rg-sqlapps-" prefix.`,
        );
    }

    // Delete the free SQL DB synchronously first to immediately release the 10-DB subscription quota,
    // then delete the rest of the resource group asynchronously.
    if (online.sqlServerFqdn) {
        const serverName = online.sqlServerFqdn.split(".")[0];
        await runCmd("az", [
            "sql",
            "db",
            "delete",
            "--resource-group",
            rg,
            "--server",
            serverName,
            "--name",
            config.databaseName,
            "--yes",
            "-o",
            "none",
        ]).catch(() => undefined);
    }

    await runCmd("az", ["group", "delete", "--name", rg, "--yes", "--no-wait", "-o", "none"], {
        timeoutMs: 60000,
    });
    // The sign-in app registration lives in Entra, not in the resource group.
    let entraNote = "";
    if (online.entraAppObjectId) {
        await deleteAppRegistration(online.entraAppObjectId);
        entraNote = ` and app registration ${online.entraAppId ?? online.entraAppObjectId}`;
    }
    delete config.online;
    forgetDeployedSchema(appDir);
    writeSqlAppConfig(appDir, config);
    logger.record(
        "delete-online",
        true,
        Date.now() - t0,
        `Deleted Azure resource group ${rg}${entraNote}.`,
    );
    return { deleted: `Azure resource group ${rg}${entraNote}` };
}

export { getSqlToken };

/** Whether the online app serves requests. Only Container Apps can be stopped and started. */
export type OnlineRunState = "running" | "stopped" | "changing" | "unknown";

/** The hosts whose online app can be stopped and started. */
export function canStopOnline(config: SqlAppConfig): boolean {
    return config.online?.host === "container-apps" && Boolean(config.online.resourceGroup);
}

async function azSubscription(online: SqlAppOnlineState): Promise<string> {
    if (online.subscriptionId) {
        return online.subscriptionId;
    }
    const { stdout } = await runCmd("az", ["account", "show", "--query", "id", "-o", "tsv"]);
    return stdout;
}

/** The app's container apps: recorded at deploy, or listed from its resource group. */
async function containerApps(
    online: SqlAppOnlineState,
    subscriptionId: string,
): Promise<{ name: string; runningStatus?: string }[]> {
    const { stdout } = await runCmd("az", [
        "containerapp",
        "list",
        "--resource-group",
        online.resourceGroup!,
        "--subscription",
        subscriptionId,
        "--query",
        "[].{name:name, runningStatus:properties.runningStatus}",
        "-o",
        "json",
    ]);
    const all = JSON.parse(stdout || "[]") as { name: string; runningStatus?: string }[];
    const names = online.containerAppNames;
    return names ? all.filter((a) => names.includes(a.name)) : all;
}

export async function getOnlineRunState(config: SqlAppConfig): Promise<OnlineRunState> {
    const online = config.online;
    if (!online || !canStopOnline(config)) {
        return "unknown";
    }
    const apps = await containerApps(online, await azSubscription(online));
    const states = apps.map((a) => (a.runningStatus ?? "").toLowerCase());
    if (states.length === 0) {
        return "unknown";
    }
    if (states.every((s) => s === "running")) {
        return "running";
    }
    if (states.every((s) => s === "stopped")) {
        return "stopped";
    }
    return "changing";
}

/**
 * Stops or starts the app's container apps (Container Apps host only). Stopped apps serve no
 * requests and cost nothing for compute; the database pauses by itself when idle.
 */
export async function setOnlineRunning(
    config: SqlAppConfig,
    running: boolean,
    logger: RunLogger,
): Promise<void> {
    const online = config.online;
    if (!online || !canStopOnline(config)) {
        throw new Error("Only apps on Container Apps can be stopped and started.");
    }
    const t0 = Date.now();
    const subscriptionId = await azSubscription(online);
    const apps = await containerApps(online, subscriptionId);
    if (apps.length === 0) {
        throw new Error(`No container apps found in resource group ${online.resourceGroup}.`);
    }
    const action = running ? "start" : "stop";
    for (const app of apps) {
        await runCmd("az", [
            "rest",
            "--method",
            "post",
            "--url",
            `https://management.azure.com/subscriptions/${subscriptionId}/resourceGroups/${online.resourceGroup}/providers/Microsoft.App/containerApps/${app.name}/${action}?api-version=2024-03-01`,
        ]);
    }
    logger.record(
        running ? "start-online" : "stop-online",
        true,
        Date.now() - t0,
        `${running ? "Started" : "Stopped"} ${apps.map((a) => a.name).join(", ")}.`,
    );
}
