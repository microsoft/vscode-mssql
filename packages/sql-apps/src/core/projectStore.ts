/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import type { EntityExposureSummary, MigrationSummary, SqlAppConfig } from "../types";
import { type DabConfigDocument, detectRiskySqlOperations } from "./schemaGenerator";

export const SQLAPP_CONFIG_FILE = "sqlapp.json";
export const DAB_CONFIG_REL_PATH = path.join("dab", "dab-config.json");
export const MIGRATIONS_REL_DIR = path.join("db", "migrations");

export function readSqlAppConfig(appDir: string): SqlAppConfig {
    const configPath = path.join(appDir, SQLAPP_CONFIG_FILE);
    if (!fs.existsSync(configPath)) {
        throw new Error(`Not a SQL App directory: missing ${SQLAPP_CONFIG_FILE} in "${appDir}".`);
    }
    return JSON.parse(fs.readFileSync(configPath, "utf8")) as SqlAppConfig;
}

export function writeSqlAppConfig(appDir: string, config: SqlAppConfig): void {
    const configPath = path.join(appDir, SQLAPP_CONFIG_FILE);
    fs.writeFileSync(configPath, `${JSON.stringify(config, undefined, 2)}\n`, "utf8");
}

export function readDabConfig(appDir: string): DabConfigDocument {
    const dabPath = path.join(appDir, DAB_CONFIG_REL_PATH);
    if (!fs.existsSync(dabPath)) {
        throw new Error(`Missing DAB config at "${dabPath}".`);
    }
    return JSON.parse(fs.readFileSync(dabPath, "utf8")) as DabConfigDocument;
}

export function writeDabConfig(appDir: string, dabConfig: DabConfigDocument): void {
    const dabPath = path.join(appDir, DAB_CONFIG_REL_PATH);
    fs.mkdirSync(path.dirname(dabPath), { recursive: true });
    fs.writeFileSync(dabPath, `${JSON.stringify(dabConfig, undefined, 2)}\n`, "utf8");
}

export function listMigrations(appDir: string): MigrationSummary[] {
    const migrationsDir = path.join(appDir, MIGRATIONS_REL_DIR);
    if (!fs.existsSync(migrationsDir)) {
        return [];
    }

    const entries = fs
        .readdirSync(migrationsDir)
        .filter((file) => /^\d+_.+\.sql$/i.test(file))
        .sort();

    return entries.map((fileName) => {
        const match = /^(\d+)_/.exec(fileName);
        const number = match ? Number.parseInt(match[1], 10) : 0;
        const filePath = path.join(migrationsDir, fileName);
        const sql = fs.readFileSync(filePath, "utf8");
        return {
            number,
            fileName,
            filePath,
            riskyOperations: detectRiskySqlOperations(sql),
        };
    });
}

export function getNextMigrationNumber(appDir: string): number {
    const existing = listMigrations(appDir);
    if (existing.length === 0) {
        return 1;
    }
    return Math.max(...existing.map((m) => m.number)) + 1;
}

export function listExposedEntities(appDir: string): EntityExposureSummary[] {
    const dabPath = path.join(appDir, DAB_CONFIG_REL_PATH);
    if (!fs.existsSync(dabPath)) {
        return [];
    }
    const dab = readDabConfig(appDir);
    const entities = dab.entities ?? {};
    return Object.entries(entities).map(([name, def]) => ({
        name,
        sourceObject: def.source.object,
        exposed: true,
        roles: (def.permissions ?? []).map((p) => p.role),
        restPath: def.rest?.path,
    }));
}

export function getCommitsSince(appDir: string, sinceCommit?: string): string[] {
    if (!sinceCommit) {
        return [];
    }
    try {
        const stdout = execFileSync(
            "git",
            ["--no-pager", "log", "--oneline", `${sinceCommit}..HEAD`],
            {
                cwd: appDir,
                encoding: "utf8",
                stdio: ["ignore", "pipe", "ignore"],
            },
        );
        return stdout
            .split(/\r?\n/)
            .map((line) => line.trim())
            .filter(Boolean);
    } catch {
        return [];
    }
}

/** Kept under this ref so Git does not prune the deployed tree. */
export const DEPLOYED_TREE_REF = "refs/sqlapps/deployed";

/**
 * Not app content: the run state and the deploy state, which a deploy itself rewrites. Diffs
 * against the deployed tree leave them out.
 */
const DEPLOY_DIFF_EXCLUDES = [":(exclude).sqlapps", `:(exclude)${SQLAPP_CONFIG_FILE}`];

function git(appDir: string, args: string[], env?: NodeJS.ProcessEnv): string {
    return execFileSync("git", args, {
        cwd: appDir,
        encoding: "utf8",
        env: env ? { ...process.env, ...env } : process.env,
        stdio: ["ignore", "pipe", "ignore"],
        windowsHide: true,
    }).trim();
}

/**
 * The app folder as it is now (committed or not, without ignored files), as a Git tree. It is
 * built in a temporary index, so the user's index and history do not change. Undefined when the
 * folder is not a Git repository.
 */
export function snapshotWorkingTree(appDir: string): string | undefined {
    const gitDir = path.join(appDir, ".git");
    if (!fs.existsSync(path.join(gitDir, "HEAD"))) {
        return undefined;
    }
    const indexFile = path.join(gitDir, `sqlapps-index-${process.pid}-${Date.now()}`);
    try {
        // Starting from the real index lets Git skip files whose stat data did not change.
        const realIndex = path.join(gitDir, "index");
        if (fs.existsSync(realIndex)) {
            fs.copyFileSync(realIndex, indexFile);
        }
        const env = { GIT_INDEX_FILE: indexFile };
        git(appDir, ["add", "-A", "--", "."], env);
        return git(appDir, ["write-tree"], env) || undefined;
    } catch {
        return undefined;
    } finally {
        fs.rmSync(indexFile, { force: true });
    }
}

/** Records the deployed tree under {@link DEPLOYED_TREE_REF}. Best effort. */
export function keepDeployedTree(appDir: string, tree: string): void {
    try {
        const commit = git(appDir, ["commit-tree", tree, "-m", "Deployed with SQL Apps"], {
            GIT_AUTHOR_NAME: "SQL Apps",
            GIT_AUTHOR_EMAIL: "sqlapps@localhost",
            GIT_COMMITTER_NAME: "SQL Apps",
            GIT_COMMITTER_EMAIL: "sqlapps@localhost",
        });
        git(appDir, ["update-ref", DEPLOYED_TREE_REF, commit]);
    } catch {
        // Without the ref the tree can be pruned later; changes then count schema only.
    }
}

/**
 * Files that differ between the deployed tree and the app folder now. Undefined when that cannot
 * be told (no Git, or the tree is gone).
 */
/** A file changed since the deployed tree, with how it changed. */
export interface ChangedFile {
    path: string;
    status: "added" | "modified" | "deleted";
}

/** Like {@link getFilesChangedSince}, with each file's status; renames count as added. */
export function getFileChangesSince(appDir: string, tree: string): ChangedFile[] | undefined {
    const now = snapshotWorkingTree(appDir);
    if (!now) {
        return undefined;
    }
    if (now === tree) {
        return [];
    }
    try {
        return git(appDir, [
            "diff",
            "--name-status",
            "--no-renames",
            tree,
            now,
            "--",
            ".",
            ...DEPLOY_DIFF_EXCLUDES,
        ])
            .split(/\r?\n/)
            .map((line) => line.trim())
            .filter(Boolean)
            .map((line) => {
                const [code, ...rest] = line.split("\t");
                const status: ChangedFile["status"] = code.startsWith("A")
                    ? "added"
                    : code.startsWith("D")
                      ? "deleted"
                      : "modified";
                return { path: rest.join("\t"), status };
            });
    } catch {
        return undefined;
    }
}

export function getFilesChangedSince(appDir: string, tree: string): string[] | undefined {
    const now = snapshotWorkingTree(appDir);
    if (!now) {
        return undefined;
    }
    if (now === tree) {
        return [];
    }
    try {
        return git(appDir, ["diff", "--name-only", tree, now, "--", ".", ...DEPLOY_DIFF_EXCLUDES])
            .split(/\r?\n/)
            .map((line) => line.trim())
            .filter(Boolean);
    } catch {
        return undefined;
    }
}
