/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// Local comparison for an extracted browser ZIP, before package installation.
// A receipt can be edited alongside the files. A match is not an attestation.
import { createHash } from "crypto";
import { constants, type BigIntStats } from "fs";
import * as fs from "fs/promises";
import * as path from "path";
import { boardProject } from "../sharedInterfaces/sqlApp/browser.generated";
import { boardStarter } from "./boardStarter.generated";
import type {
    BoardComparison,
    BoardBrief,
    BoardStarterComparison,
} from "../sharedInterfaces/sqlApp/sqlApp";

const directories = new Set([
    ".azuresql",
    ".azuresql/requests",
    ".devcontainer",
    ".github",
    ".github/workflows",
    "dab",
    "dab/host",
    "dab/ui",
    "dab/ui/src",
    "dab/ui/src/components",
    "dab/ui/src/screens",
    "dab/ui/src/data",
    "dab/ui/src/generated",
    "db",
    "db/generated",
    "db/migrations",
    "model",
    "scripts",
    "tests",
    "tests/sql",
]);

// Only inspect source paths supported by the task board. In particular,
// don't walk Git metadata, editor settings, dependencies or user dotfiles.
const sources = [
    /^(?:\.gitignore|\.gitattributes|LICENSE|NOTICE\.md|README\.md|AGENTS\.md|BRIEF\.md|builder\.yaml|package(?:-lock)?\.json)$/,
    /^\.azuresql\/(?:project|quickstart|requests\/rq_[0-9a-f]{32})\.json$/,
    /^\.devcontainer\/(?:devcontainer\.json|compose\.yaml|setup\.sh)$/,
    /^\.github\/workflows\/(?:deploy|verify)\.yml$/,
    /^dab\/(?:DabBackend\.csproj|dab-config\.json|start-dab\.sh|host\/(?:BoardCommandStartupFilter\.cs|DabHost\.csproj|Program\.cs))$/,
    /^dab\/ui\/(?:package(?:-lock)?\.json|tsconfig\.json|index\.html|build-verify\.mjs)$/,
    /^dab\/ui\/src\/(?:(?:components|screens|generated|data)\/)?[A-Za-z][A-Za-z0-9_-]{0,59}\.(?:ts|tsx|json|css)$/,
    /^model\/app\.json$/,
    /^db\/(?:migrations\/[0-9]{4}_[A-Za-z][A-Za-z0-9_]{0,59}|generated\/(?:task-command|views)|seed|grants)\.sql$/,
    /^scripts\/(?:dev|dev-server|local-sql|local-dab|migrate|package-dab|snapshot)\.ts$/,
    /^tests\/(?:sql\/)?[a-zA-Z0-9.-]+\.ts$/,
];

const hash = (input: Buffer | string) =>
    "sha256:" + createHash("sha256").update(input).digest("hex");
const maxFile = 512 * 1024;
type Entry = { digest: string; mode: "100644"; path: string; size: number };

// Use file identity and last content modification time. On Windows ctime can
// change when an application opens a file without modifying its contents.
function unchanged(left: BigIntStats, right: BigIntStats) {
    return (
        left.ino === right.ino &&
        left.dev === right.dev &&
        left.mtimeNs === right.mtimeNs &&
        left.size === right.size &&
        left.nlink === right.nlink &&
        left.mode === right.mode
    );
}

export async function readBoardBytes(file: string, limit: number): Promise<Buffer> {
    const before = await fs.lstat(file, { bigint: true });
    if (!before.isFile() || before.nlink !== 1n || before.size > limit)
        throw new Error("Unsupported project file");
    const handle = await fs.open(
        file,
        constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0),
    );
    try {
        if (!unchanged(before, await handle.stat({ bigint: true })))
            throw new Error("Project file changed");
        const bytes = Buffer.alloc(Number(before.size) + 1);
        let size = 0;
        while (size < bytes.length) {
            const { bytesRead } = await handle.read(bytes, size, bytes.length - size, size);
            if (!bytesRead) break;
            size += bytesRead;
        }
        if (
            size !== Number(before.size) ||
            !unchanged(before, await handle.stat({ bigint: true })) ||
            !unchanged(before, await fs.lstat(file, { bigint: true }))
        )
            throw new Error("Project file changed");
        return bytes.subarray(0, size);
    } finally {
        await handle.close();
    }
}

type Snapshot = { comparison: BoardComparison; brief?: BoardBrief };
type Request = { name: string; digest: string; scope: "ui" | "add-field" };

// Match the exported brief to a local record. Never forward its text, account,
// prompt, provider details or project identifiers to the webview or telemetry.
function requestRecord(name: string, bytes: Buffer, repoId: string): Request | undefined {
    if (bytes.length > 32768) return;
    try {
        const r = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
        if (
            r?.schema === 1 &&
            Object.keys(r).length === 12 &&
            r.costDisclosure === "1" &&
            typeof r.actor === "string" &&
            /^[1-9][0-9]{0,19}$/.test(r.actor) &&
            typeof r.baseSha === "string" &&
            /^[a-f0-9]{40}$/.test(r.baseSha) &&
            typeof r.baseBranch === "string" &&
            r.baseBranch.length <= 180 &&
            /^[a-zA-Z0-9_][a-zA-Z0-9_.-]*(?:\/[a-zA-Z0-9_][a-zA-Z0-9_.-]*)*$/.test(r.baseBranch) &&
            typeof r.confirmedAt === "string" &&
            /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(r.confirmedAt) &&
            new Date(r.confirmedAt).toISOString() === r.confirmedAt &&
            ["github", "github-copilot", "claude", "codex", "manual"].includes(r.provider) &&
            r.release === boardProject.release &&
            r.repoId === repoId &&
            typeof r.requestId === "string" &&
            name === ".azuresql/requests/" + r.requestId + ".json" &&
            typeof r.briefDigest === "string" &&
            /^sha256:[a-f0-9]{64}$/.test(r.briefDigest) &&
            (r.scope === "ui" || r.scope === "add-field")
        )
            return { name: r.requestId, digest: r.briefDigest, scope: r.scope };
    } catch {
        // Inconsistent records do not change the independent file comparison.
    }
    return;
}

function compareBrief(
    requests: (Request | undefined)[],
    brief?: { heading: string; digest: string },
): BoardBrief | undefined {
    if (!requests.length && !brief?.heading.startsWith("# Task board change · rq_")) return;
    if (!brief || requests.includes(undefined)) return "unmatched";
    const matching = requests.filter((r) => r?.digest === brief.digest);
    const request = matching[0];
    return matching.length === 1 &&
        request &&
        brief.heading === "# Task board change · " + request.name
        ? request.scope
        : "unmatched";
}

// Both comparisons use the same path and size limits. Only a recorded
// revision needs the request documents. An original starter comparison
// merely counts supported additions and never opens their contents.
async function scanFiles(folder: string, repoId?: string) {
    const original = repoId === undefined;
    let extra = 0;
    const requests: (Request | undefined)[] = [];
    let brief: { heading: string; digest: string } | undefined;
    const entries: Entry[] = [];
    const names = new Set<string>();
    let total = 0;
    // A starter has no receipt. The caller rechecks the metadata after the scan.
    let receipt = false;
    async function visit(relative: string): Promise<boolean> {
        const current = path.join(folder, relative);
        const info = await fs.lstat(current, { bigint: true });
        if (!info.isDirectory() || info.isSymbolicLink()) return false;
        const dir = await fs.opendir(current);
        for await (const entry of dir) {
            const name = relative ? relative + "/" + entry.name : entry.name;
            const key = name.toLowerCase();
            if (name.length > 180 || names.has(key) || entry.isSymbolicLink()) return false;
            names.add(key);
            if (entry.isDirectory()) {
                if (!directories.has(name) || !(await visit(name))) return false;
                continue;
            }
            if (!entry.isFile()) return false;
            const file = path.join(folder, name);
            if (name === ".azuresql/receipt.json") {
                if (original) return false;
                receipt = true;
                continue;
            }
            if (!sources.some((pattern) => pattern.test(name)) || entries.length + extra >= 200)
                return false;
            const limit = Math.min(maxFile, 5 * 1024 * 1024 - total);
            if (original && !Object.prototype.hasOwnProperty.call(boardStarter, name)) {
                const stat = await fs.lstat(file);
                if (!stat.isFile() || stat.nlink !== 1 || stat.size > limit) return false;
                total += stat.size;
                extra++;
                continue;
            }
            const bytes = await readBoardBytes(file, limit);
            total += bytes.length;
            const digest = hash(bytes);
            if (repoId !== undefined && relative === ".azuresql/requests")
                requests.push(requestRecord(name, bytes, repoId));
            if (!original && name === "BRIEF.md")
                brief = {
                    heading: bytes.subarray(0, 128).toString("utf8").split("\n", 1)[0],
                    digest,
                };
            entries.push({
                digest,
                mode: "100644",
                path: name,
                size: bytes.length,
            });
        }
        return unchanged(info, await fs.lstat(current, { bigint: true }));
    }
    try {
        if (!(await visit("")) || (!original && !receipt) || !entries.length) return;
        return { entries, extra, requests, brief };
    } catch {
        return;
    }
}

export async function compareBoardStarter(folder: string): Promise<BoardStarterComparison> {
    const result = await scanFiles(folder);
    if (!result) return { comparison: "unavailable" };
    const { entries, extra } = result;
    const same = entries.filter(({ path, digest }) => boardStarter[path] === digest).length;
    const changed = entries.length - same;
    const missing = Object.keys(boardStarter).length - entries.length;
    return {
        comparison: changed || missing || extra ? "different" : "match",
        same,
        changed,
        missing,
        extra,
    };
}

export async function compareBoardSnapshot(
    folder: string,
    expected: string,
    repoId: string,
): Promise<Snapshot> {
    const scan = await scanFiles(folder, repoId);
    if (!scan) return { comparison: "unavailable" };
    const { entries, requests, brief } = scan;
    // The browser sorts ASCII paths and canonical object keys. ZIP
    // entries use the regular Git mode regardless of extraction platform.
    entries.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
    const digest = hash(JSON.stringify({ files: entries, release: boardProject.release }));
    const result: Snapshot = { comparison: digest === expected ? "match" : "different" };
    const match = compareBrief(requests, brief);
    if (match) result.brief = match;
    return result;
}
