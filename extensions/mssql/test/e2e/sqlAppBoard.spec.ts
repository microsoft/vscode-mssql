/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { createHash } from "node:crypto";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { boardStarter } from "../../src/sqlApp/boardStarter.generated";
import { boardFixture } from "../unit/sqlApp/boardFixture.generated";
import { test, expect } from "./baseFixtures";
import { DEFAULT_USER_CONFIG } from "./utils/launchVscodeWithMsSqlExt";
import { useSharedVsCodeLifecycle } from "./utils/testLifecycle";
import { getWebviewByTitle, runCommandFromPalette } from "./utils/testHelpers";

const hash = (data: Buffer | string) => "sha256:" + createHash("sha256").update(data).digest("hex");

// The test has its own folder under the Playwright output directory. Only copy
// files with the expected bytes, never settings or other files from a checkout.
async function prepareBoard(folder: string, extracted?: string) {
    const entries: { digest: string; mode: string; path: string; size: number }[] = [];
    const write = async (file: string, data: string | Buffer) => {
        entries.push({
            digest: hash(data),
            mode: "100644",
            path: file,
            size: Buffer.byteLength(data),
        });
        const target = path.join(folder, file);
        await fs.mkdir(path.dirname(target), { recursive: true });
        await fs.writeFile(target, data, { flag: "wx" });
    };
    if (extracted) {
        for (const [file, digest] of Object.entries(boardStarter)) {
            const bytes = await fs.readFile(path.join(extracted, file));
            expect(hash(bytes), file).toBe(digest);
            await write(file, bytes);
        }
    } else {
        await write(".azuresql/project.json", JSON.stringify(boardFixture.project));
        await write("model/app.json", JSON.stringify(boardFixture.model));
        await write(
            "package.json",
            JSON.stringify({ scripts: { "dev:sql": "node scripts/dev.ts" } }),
        );
        await write("README.md", "Test board\n");
    }
    const files = entries.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
    return hash(JSON.stringify({ files, release: boardFixture.project.release }));
}

test.describe("SQL app from the browser", () => {
    let digest: string;
    const extraLaunchArgs: string[] = [];
    const extracted = process.env.SQLAPP_STARTER_FIXTURE;
    test.beforeAll(async ({}, testInfo) => {
        const folder = testInfo.outputPath("board");
        digest = await prepareBoard(folder, extracted);
        extraLaunchArgs.push(folder);
    });
    const getContext = useSharedVsCodeLifecycle({
        launchOptions: {
            useVsix: Boolean(process.env.BUILT_VSIX_PATH),
            extraLaunchArgs,
            enableWorkspaceTrust: true,
            initialConfig: {
                ...DEFAULT_USER_CONFIG,
                "security.workspace.trust.startupPrompt": "never",
                "mssql.sqlApp.enabled": true,
            },
        },
    });

    test("review the starter and verify a receipt with project tasks disabled in Restricted Mode", async () => {
        const { page } = getContext();
        const command = "MS SQL: Open SQL App Project Page";
        await runCommandFromPalette(page, command, command);
        const board = await getWebviewByTitle(page, "SQL app: Team task board");
        const button = (name: string) => board.getByRole("button", { name, exact: true });
        const trust = board.getByText(/Tasks are disabled in Restricted Mode/);
        await expect(board.getByRole("heading", { name: "Task board for Contoso" })).toBeVisible();
        await expect(trust).toBeVisible();
        for (const name of [
            "Install project packages",
            "Install UI packages",
            "Start local preview",
            "Run local checks",
            "Test SQL and Data API builder",
            "Start with disposable SQL",
        ]) {
            await expect(button(name)).toBeDisabled();
        }
        const compare = button("Compare with bundled starter");
        const different = board.getByText(/Differences at the last check/);
        const same = board.getByText(/files matched the bundled starter/);
        await expect(same).toHaveCount(0);
        await expect(different).toHaveCount(0);
        await compare.press("Enter");
        await expect(extracted ? same : different).toBeVisible({ timeout: 15000 });
        const readme = path.join(extraLaunchArgs[0], "README.md");
        const previous = await fs.readFile(readme);
        await fs.appendFile(readme, "\nLocal change\n");
        await button("Refresh project status").click();
        await expect(same).toHaveCount(0);
        await expect(different).toHaveCount(0);
        await compare.click();
        await expect(different).toBeVisible({ timeout: 15000 });
        if (extracted) await expect(different).toContainText("1 changed · 0 missing · 0 added");

        await fs.writeFile(
            path.join(extraLaunchArgs[0], ".azuresql", "receipt.json"),
            JSON.stringify({
                schema: 1,
                release: boardFixture.project.release,
                environment: "simulation",
                observedAt: "2026-12-15T02:00:00.000Z",
                runId: "21",
                repoId: "42",
                operationId: "op_222",
                activeAppVersionId: "v1",
                activeDeploymentId: "d1",
                sha: "f".repeat(40),
                digest,
            }),
            { flag: "wx" },
        );
        await expect(board.getByText("Simulation only", { exact: true })).toBeVisible({
            timeout: 15000,
        });
        await expect(compare).toHaveCount(0);
        await expect(different).toHaveCount(0);
        await button("Compare extracted files").press("Enter");
        await expect(board.getByText(/files differed from the digest/)).toBeVisible({
            timeout: 15000,
        });
        await fs.writeFile(readme, previous);
        await button("Compare extracted files").click();
        await expect(board.getByText(/files matched the digest in this local receipt/)).toBeVisible(
            { timeout: 15000 },
        );
        await expect(trust).toBeVisible();
        await expect(button("Start local preview")).toBeDisabled();
        await button("View app model").click();
        await expect(page.getByRole("tab", { name: /app\.json/ }).first()).toBeVisible();
    });
});
