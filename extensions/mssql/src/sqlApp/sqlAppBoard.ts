/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// A hosted export is untrusted project data. Never adopt its commands, URLs,
// database settings, connections or ship flags. Keep v1 desktop records separate.
import { createHash } from "crypto";
import * as fs from "fs/promises";
import * as path from "path";
import { isDeepStrictEqual } from "util";
import * as vscode from "vscode";
import { compareBoardSnapshot, compareBoardStarter, readBoardBytes } from "./sqlAppBoardSnapshot";
import { SqlApp as Loc } from "../constants/locConstants";
import type { BoardImport, BoardReceipt, BoardTask } from "../sharedInterfaces/sqlApp/sqlApp";
import { boardProject, browserSnapshot } from "../sharedInterfaces/sqlApp/browser.generated";
import { catalogSnapshot } from "../sharedInterfaces/sqlApp/catalog.generated";
import core, { QuickstartRecord } from "../sharedInterfaces/sqlApp/sqlAppCore";

export function boardWorkspaceUrl(template: string): string | undefined {
    const origin = vscode.workspace.getConfiguration().get<string>("mssql.sqlApp.workspaceOrigin");
    return origin
        ? (core.workspaceLink(origin, browserSnapshot, template) ?? undefined)
        : undefined;
}

function object(value: unknown): value is Record<string, unknown> {
    return !!value && typeof value === "object" && !Array.isArray(value);
}
function visible(value: unknown, limit: number): value is string {
    return (
        typeof value === "string" &&
        !!value.trim() &&
        Array.from(value).length <= limit &&
        !/[\p{Cc}\p{Cf}\p{Cs}]/u.test(value)
    );
}
function matches(value: unknown, re: RegExp): value is string {
    return typeof value === "string" && re.test(value);
}

export function importBoard(project: unknown, model: unknown, receipt?: unknown): BoardImport {
    const invalid = { kind: "unsupported" } as const;
    if (
        !isDeepStrictEqual(project, boardProject) ||
        !object(model) ||
        model.schema !== 1 ||
        model.template !== boardProject.template ||
        !visible(model.businessName, 72) ||
        !visible(model.cardLabel, 60) ||
        !["ocean", "forest", "grape", "clay", "slate"].includes(
            typeof model.theme === "string" ? model.theme : "",
        ) ||
        typeof model.showDue !== "boolean" ||
        typeof model.showMember !== "boolean" ||
        !Array.isArray(model.fields) ||
        model.fields.length > 12 ||
        Object.keys(model).length !== 8
    )
        return invalid;
    const ids = new Set([
        "id",
        "title",
        "status",
        "memberid",
        "projectid",
        "priority",
        "duedate",
        "version",
        "requestid",
        "action",
        "payload",
        "tenantid",
        "actorid",
        "member",
        "project",
        "due",
        "constructor",
        "prototype",
        "then",
        "tostring",
        "valueof",
        "hasownproperty",
        "tojson",
    ]);
    const labels = new Set(["title", "status", "priority", "member", "project", "due date"]);
    for (const field of model.fields) {
        if (
            !object(field) ||
            Object.keys(field).length !== 4 ||
            !matches(field.id, /^[a-zA-Z][a-zA-Z0-9_]{0,59}$/) ||
            !visible(field.label, 60) ||
            typeof field.card !== "boolean" ||
            typeof field.kind !== "string" ||
            !["shortText", "integer", "date", "decimal", "boolean"].includes(field.kind)
        )
            return invalid;
        const id = field.id.toLowerCase();
        const label = field.label.trim().normalize("NFC").toLowerCase();
        if (ids.has(id) || labels.has(label)) return invalid;
        ids.add(id);
        labels.add(label);
    }
    return {
        kind: "ready",
        release: boardProject.release,
        business: model.businessName,
        fields: model.fields.length,
        receipt: inspectReceipt(receipt),
    };
}

// The local record only reports a prior action. It cannot qualify a cloud target.
function inspectReceipt(r: unknown): BoardReceipt {
    if (r === undefined) return { kind: "missing" };
    const id = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/;
    const number = /^[1-9][0-9]{0,19}$/;
    const keys = [
        "schema",
        "release",
        "repoId",
        "sha",
        "digest",
        "operationId",
        "runId",
        "activeAppVersionId",
        "activeDeploymentId",
        "observedAt",
        "environment",
        "previousAppVersionId",
        "previousDeploymentId",
        "requestId",
    ];
    if (
        !object(r) ||
        Object.keys(r).some((k) => !keys.includes(k)) ||
        r.schema !== 1 ||
        r.release !== boardProject.release ||
        !matches(r.repoId, number) ||
        !matches(r.runId, number) ||
        !matches(r.sha, /^[0-9a-f]{40}$/) ||
        !matches(r.digest, /^sha256:[0-9a-f]{64}$/) ||
        !matches(r.operationId, id) ||
        !matches(r.activeAppVersionId, id) ||
        !matches(r.activeDeploymentId, id) ||
        (r.previousAppVersionId !== undefined && !matches(r.previousAppVersionId, id)) ||
        (r.previousDeploymentId !== undefined && !matches(r.previousDeploymentId, id)) ||
        (r.requestId !== undefined && !matches(r.requestId, /^rq_[a-f0-9]{32}$/)) ||
        !matches(r.observedAt, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/) ||
        !Number.isFinite(Date.parse(r.observedAt)) ||
        new Date(r.observedAt).toISOString() !== r.observedAt ||
        (r.environment !== "simulation" && r.environment !== "azure")
    )
        return { kind: "invalid" };
    return {
        kind: "record",
        environment: r.environment,
        sha: r.sha,
        runId: r.runId,
        observedAt: r.observedAt,
        local: "unknown",
        hasPreviousRelease:
            r.previousAppVersionId !== undefined && r.previousDeploymentId !== undefined,
    };
}

export function boardRecord(board: BoardImport): QuickstartRecord {
    const template = core.getItem(catalogSnapshot, boardProject.template)!;
    return {
        schema: 1,
        template: {
            id: template.id,
            title: template.title,
            version: boardProject.compiler,
            mode: "starter",
        },
        options: {
            start: "starter",
            database: "local",
            businessName: board.kind === "ready" ? board.business : "",
            addons: [],
            stack: "typescript",
        },
        tasks: {},
        appUrl: null,
        journey: { setup: "done", build: "done", sent: [], done: [] },
    };
}

export async function boardFile(folder: string, relative: string): Promise<string> {
    let file = folder;
    const parts = relative.split("/");
    for (const [index, name] of parts.entries()) {
        if (!/^[a-zA-Z0-9_.-]+$/.test(name) || name === "." || name === "..")
            throw new Error("Invalid file");
        file = path.join(file, name);
        const stat = await fs.lstat(file);
        if (
            stat.isSymbolicLink() ||
            (index === parts.length - 1 ? !stat.isFile() || stat.nlink !== 1 : !stat.isDirectory())
        )
            throw new Error("Invalid file");
    }
    return file;
}

async function readMetadata(folder: string, relative: string): Promise<unknown> {
    try {
        const file = await boardFile(folder, relative);
        const bytes = await readBoardBytes(file, 32768);
        return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    } catch (error) {
        return (error as NodeJS.ErrnoException).code === "ENOENT" ? undefined : null;
    }
}

interface GitApi {
    getAPI(version: number): {
        repositories: {
            rootUri: vscode.Uri;
            state: {
                HEAD?: { commit?: string };
                workingTreeChanges: { uri: vscode.Uri }[];
                indexChanges: unknown[];
                mergeChanges: unknown[];
            };
        }[];
    };
}

// A watcher can refresh the project while an explicit comparison is in
// flight. The public record intentionally omits the expected digest, so its
// display fields alone cannot establish that a retry is still for this ZIP.
const comparisonInputs = new WeakMap<BoardImport, string>();
export function sameBoardInputs(previous: BoardImport, next: BoardImport | undefined): boolean {
    const original = comparisonInputs.get(previous);
    return !!original && !!next && original === comparisonInputs.get(next);
}

export async function readBoard(
    folder: string,
    compareTo?: "receipt" | "starter",
): Promise<BoardImport | undefined> {
    const project = await readMetadata(folder, ".azuresql/project.json");
    if (project === undefined) return undefined;
    const receiptPath = ".azuresql/receipt.json";
    const receipt = await readMetadata(folder, receiptPath);
    const model = await readMetadata(folder, "model/app.json");
    const result = importBoard(project, model, receipt);
    if (result.kind === "ready" && result.receipt.kind !== "invalid") {
        comparisonInputs.set(
            result,
            createHash("sha256")
                .update(JSON.stringify([project, model, receipt]))
                .digest("hex"),
        );
    }
    if (compareTo === "starter" && result.kind === "ready" && result.receipt.kind === "missing") {
        const compared = await compareBoardStarter(folder);
        const unchanged =
            (await readMetadata(folder, receiptPath)) === undefined &&
            isDeepStrictEqual(project, await readMetadata(folder, ".azuresql/project.json")) &&
            isDeepStrictEqual(model, await readMetadata(folder, "model/app.json"));
        // Present the current metadata even if its watcher has not fired yet.
        // The refresh cannot start a second comparison against a new target.
        if (!unchanged) return readBoard(folder);
        result.starter = compared;
    }
    if (
        compareTo === "receipt" &&
        result.kind === "ready" &&
        result.receipt.kind === "record" &&
        object(receipt) &&
        typeof receipt.digest === "string" &&
        typeof receipt.repoId === "string"
    ) {
        const resultAtRead = await compareBoardSnapshot(folder, receipt.digest, receipt.repoId);
        if (isDeepStrictEqual(receipt, await readMetadata(folder, receiptPath))) {
            result.receipt.comparison = resultAtRead.comparison;
            if (resultAtRead.brief) result.receipt.brief = resultAtRead.brief;
        } else result.receipt.comparison = "unavailable";
    }
    if (result.kind === "ready") {
        // Older exports have the SQL test only. This is a capability hint,
        // never a command to copy from an untrusted project.
        const pkg = await readMetadata(folder, "package.json");
        if (object(pkg) && object(pkg.scripts) && pkg.scripts["dev:sql"] === "node scripts/dev.ts")
            result.localSqlAvailable = true;
    }
    if (result.kind === "ready" && result.receipt.kind === "record" && vscode.workspace.isTrusted) {
        try {
            // Use an already active Git provider. Never spawn a repository command.
            const git = vscode.extensions.getExtension<GitApi>("vscode.git");
            const status =
                git?.isActive &&
                git.exports.getAPI(1).repositories.find((repo) => repo.rootUri.fsPath === folder)
                    ?.state;
            if (status && status.HEAD?.commit) {
                const modified = status.workingTreeChanges.some(
                    ({ uri }) => uri.fsPath !== path.join(folder, ".azuresql", "receipt.json"),
                );
                result.receipt.local =
                    status.HEAD.commit === result.receipt.sha &&
                    !modified &&
                    !status.indexChanges.length &&
                    !status.mergeChanges.length
                        ? "same"
                        : "changed";
            }
        } catch {
            /* Git status is an optional local hint. */
        }
    }
    return result;
}

export function boardCommand(task: BoardTask): string | undefined {
    switch (task) {
        case "install":
            return "npm ci";
        case "setup":
            return "npm run setup";
        case "dev":
            return "npm run dev";
        case "check":
            return "npm run check";
        case "sql":
            return "npm run test:sql";
        case "devSql":
            return "npm run dev:sql";
        default:
            return undefined;
    }
}

export async function confirmProjectCode(
    title: string,
    detail: string,
    task?: BoardTask,
): Promise<boolean> {
    if (!vscode.workspace.isTrusted) return false;
    const details = [detail, Loc.boardTaskAccess];
    if (task === "sql") details.push(Loc.boardSqlAccess);
    if (task === "devSql") details.push(Loc.boardDevelopmentAccess);
    const selected = await vscode.window.showWarningMessage(
        title,
        {
            modal: true,
            detail: details.join("\n\n"),
        },
        Loc.boardTaskAccept,
    );
    return selected === Loc.boardTaskAccept && vscode.workspace.isTrusted;
}

export async function prepareBoardTask(
    folder: string,
    task: BoardTask,
): Promise<vscode.Task | undefined> {
    const command = boardCommand(task);
    if (!command || !vscode.workspace.isTrusted) return undefined;
    const uri = vscode.Uri.file(folder);
    const scope = vscode.workspace.getWorkspaceFolder(uri);
    if (!scope || scope.uri.toString() !== uri.toString()) return undefined;
    const board = await readBoard(folder);
    if (board?.kind !== "ready" || (task === "devSql" && !board.localSqlAvailable))
        return undefined;
    await boardFile(folder, "package.json");
    if (task === "devSql") await boardFile(folder, "scripts/dev.ts");
    if (!(await confirmProjectCode(Loc.boardTaskTitle, folder + "\n" + command, task)))
        return undefined;
    const result = new vscode.Task(
        { type: "shell", sqlApp: "board", task },
        scope,
        command,
        Loc.outputChannelName,
        new vscode.ShellExecution(command, { cwd: folder }),
    );
    result.presentationOptions = {
        reveal: vscode.TaskRevealKind.Always,
        panel: vscode.TaskPanelKind.Dedicated,
        focus: task === "devSql",
    };
    return result;
}
