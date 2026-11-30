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
