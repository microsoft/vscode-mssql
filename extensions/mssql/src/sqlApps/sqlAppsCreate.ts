/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as fs from "fs";
import * as path from "path";
import { SqlAppsEngine } from "sql-apps";

import { SqlApps as Loc } from "../constants/locConstants";
import { SqlAppsCreateAppParams, SqlAppsCreateAppResult } from "../sharedInterfaces/sqlAppsNewApp";
import { suggestSqlAppName, writeBuildRecord } from "./sqlAppBuildRecord";
import { SqlAppsCatalog, stackLabel } from "./sqlAppsCatalog";
import { initAppRepository } from "./sqlAppsGit";

/**
 * Send on the New app page: creates the app in the apps folder from the stack's template and
 * records what to build. The caller opens the app's build page in this window, which sets up the
 * app, hands the description to the agent, and follows the build.
 */
export async function createSqlAppFromPrompt(
    engine: SqlAppsEngine,
    catalog: SqlAppsCatalog,
    params: SqlAppsCreateAppParams,
): Promise<SqlAppsCreateAppResult & { appDir?: string }> {
    const prompt = params.prompt.trim();
    if (!prompt) {
        return { error: Loc.createNeedsDescription };
    }
    const startedAt = Date.now();
    const parent = params.parentFolder ?? catalog.appsFolder;
    try {
        fs.mkdirSync(parent, { recursive: true });
    } catch (err) {
        return { error: Loc.createFailed(err instanceof Error ? err.message : String(err)) };
    }
    const appDir = suggestAppFolder(prompt, parent);

    const result = await engine.create({
        name: path.basename(appDir),
        targetDir: appDir,
        stack: params.stack,
        host: params.deployTarget,
        uiTemplate: params.layout,
        accent: params.accent,
        description: prompt,
    });
    if (!result.ok) {
        return { error: Loc.createFailed(result.message) };
    }
    writeBuildRecord(appDir, {
        version: 1,
        prompt,
        stack: params.stack,
        agent: params.agent,
        deployTarget: params.deployTarget,
        layout: params.layout,
        createdAt: new Date(startedAt).toISOString(),
        createDurationMs: Date.now() - startedAt,
    });
    await initAppRepository(appDir, Loc.initialCommitMessage(stackLabel(params.stack)));

    // An app made outside the apps folder is listed like an added one.
    if (path.resolve(parent).toLowerCase() !== path.resolve(catalog.appsFolder).toLowerCase()) {
        await catalog.addApp(appDir);
    }
    catalog.refresh();
    return { appDir };
}

/** The new app's folder in `parent`: named from the description, not taken yet. */
export function suggestAppFolder(prompt: string, parent: string): string {
    const name = suggestSqlAppName(prompt, (n) => fs.existsSync(path.join(parent, n)));
    return path.join(parent, name);
}
