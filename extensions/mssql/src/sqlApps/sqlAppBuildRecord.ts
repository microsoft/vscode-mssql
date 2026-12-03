/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as fs from "fs";
import * as path from "path";

import { SqlAppDeploySettings, SqlAppBuildSummary } from "../sharedInterfaces/sqlAppBuild";
import {
    SqlAppAgentId,
    SqlAppDeployTarget,
    SqlAppLayoutId,
    SqlAppStackId,
} from "../sharedInterfaces/sqlAppsNewApp";

/**
 * `.sqlapps/build.json`: what the New app page asked for. The window that creates the app writes
 * it; the app's own window reads it to run the build and keeps it up to date. The .sqlapps folder
 * is ignored by Git.
 */
export interface SqlAppBuildRecord {
    version: 1;
    prompt: string;
    stack: SqlAppStackId;
    agent: SqlAppAgentId;
    deployTarget: SqlAppDeployTarget;
    /** The layout picked on the New app page; "auto" leaves it to the agent. */
    layout?: SqlAppLayoutId;
    /** ISO time the New app page sent the request; the build is timed from here. */
    createdAt: string;
    /** How long copying the template took. */
    createDurationMs: number;
    /** Set once the agent has the instructions; a reopened window then skips set up. */
    agentStartedAt?: string;
    /** When the build reached each step, to measure where the time goes. */
    timeline?: SqlAppBuildTimeline;
    /** Where the app deploys, picked on the build page. */
    deploy?: SqlAppDeploySettings;
    /** Set when the app runs locally and the checks pass. */
    finishedAt?: string;
    summary?: SqlAppBuildSummary;
}

/** ISO times, each set the first time it happens. */
export interface SqlAppBuildTimeline {
    /** Packages installed and the local database ready. */
    setupDoneAt?: string;
    /** The agent's first SQL Apps tool call. */
    firstAgentActivityAt?: string;
    /** The first schema the agent applied. */
    firstSchemaAt?: string;
    /** The first time the agent's run of the app was healthy. */
    firstHealthyRunAt?: string;
    /** The agent reported that it is done. */
    agentDoneAt?: string;
    /** The latest checks of the app started, and passed. */
    checksStartedAt?: string;
    checksPassedAt?: string;
}

/** Milliseconds from the request to each step of the timeline, for telemetry. */
export function timelineMeasurements(record: SqlAppBuildRecord): Record<string, number> {
    const start = Date.parse(record.createdAt);
    const out: Record<string, number> = {};
    const add = (name: string, iso: string | undefined) => {
        if (iso && !Number.isNaN(Date.parse(iso))) {
            out[name] = Math.max(0, Date.parse(iso) - start);
        }
    };
    add("agentStartedMs", record.agentStartedAt);
    add("setupDoneMs", record.timeline?.setupDoneAt);
    add("firstAgentActivityMs", record.timeline?.firstAgentActivityAt);
    add("firstSchemaMs", record.timeline?.firstSchemaAt);
    add("firstHealthyRunMs", record.timeline?.firstHealthyRunAt);
    add("agentDoneMs", record.timeline?.agentDoneAt);
    add("finishedMs", record.finishedAt);
    return out;
}

export const BUILD_RECORD_REL_PATH = path.join(".sqlapps", "build.json");

export function readBuildRecord(appDir: string): SqlAppBuildRecord | undefined {
    try {
        const record = JSON.parse(
            fs.readFileSync(path.join(appDir, BUILD_RECORD_REL_PATH), "utf8"),
        ) as SqlAppBuildRecord;
        return record?.version === 1 && typeof record.prompt === "string" ? record : undefined;
    } catch {
        return undefined;
    }
}

export function writeBuildRecord(appDir: string, record: SqlAppBuildRecord): void {
    const filePath = path.join(appDir, BUILD_RECORD_REL_PATH);
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, `${JSON.stringify(record, undefined, 2)}\n`, "utf8");
}

/** Words that say little about what the app is, left out of its name. */
const NAME_STOP_WORDS = new Set(
    (
        "a an the app apps application website site tool page pages for to that which with and or of " +
        "in on at by from into across about my our your their his her its me we us you they it this " +
        "these those i want need would like could should can will please let lets build create make " +
        "simple small little basic new quick help people users user team where who what when how is " +
        "are be all each every some any so just also using use keep keeps track tracks tracking " +
        "manage manages managing list lists show shows see view add adds log logs"
    ).split(" "),
);

const MAX_NAME_LENGTH = 32;

/**
 * Names the app from the description: its first two telling words, e.g. "Track stock across our
 * warehouses" gives "stock-warehouses". `isTaken` checks a name against the apps folder; a taken
 * name gets a number ("stock-warehouses-2").
 */
export function suggestSqlAppName(prompt: string, isTaken: (name: string) => boolean): string {
    const words = prompt
        .toLowerCase()
        .normalize("NFKD")
        .replace(/[̀-ͯ]/g, "")
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length > 2 && !NAME_STOP_WORDS.has(w) && !/^\d+$/.test(w));
    let base = words.slice(0, 2).join("-").slice(0, MAX_NAME_LENGTH).replace(/-+$/, "");
    if (!base) {
        base = "my-app";
    }
    let name = base;
    for (let n = 2; isTaken(name); n++) {
        name = `${base}-${n}`;
    }
    return name;
}
