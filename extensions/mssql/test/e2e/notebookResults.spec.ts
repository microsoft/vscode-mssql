/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import type { Frame, Page } from "@playwright/test";
import { screenshot } from "./utils/screenshotUtils";
import { pickQuickInputItem, runCommandFromPalette } from "./utils/testHelpers";
import {
    getAuthenticationType,
    getPassword,
    getServerName,
    getUserName,
} from "./utils/envConfigReader";
import { test, expect } from "./baseFixtures";
import { useSharedVsCodeLifecycle } from "./utils/testLifecycle";

const RERUN_COUNT = 5;
const NOTEBOOK_PROFILE_NAME = "e2e-notebook";

interface NotebookOutputState {
    gridRows: number;
    containerHeight: number;
    collapsedHeights: string[];
}

/**
 * Find the notebook output webview frame that holds the SQL results grid.
 */
async function findResultsFrame(page: Page): Promise<Frame | undefined> {
    for (const frame of page.frames()) {
        const hasGrid = await frame
            .evaluate(() => !!document.querySelector(".notebook-result-grid-container"))
            .catch(() => false);
        if (hasGrid) {
            return frame;
        }
    }
    return undefined;
}

/**
 * Record every height VS Code gives the output container. VS Code sizes the
 * container from the height the renderer had when renderOutputItem returned, so a
 * 0px height here means the results were hidden after a re-run.
 */
async function watchOutputContainerHeight(frame: Frame): Promise<void> {
    await frame.evaluate(() => {
        const state = window as unknown as { __collapsedHeights?: string[] };
        state.__collapsedHeights = [];
        for (const container of document.querySelectorAll<HTMLElement>(".output_container")) {
            new MutationObserver(() => {
                if (container.style.height === "0px" || container.style.maxHeight === "0px") {
                    state.__collapsedHeights!.push(
                        `${container.style.height}/${container.style.maxHeight}`,
                    );
                }
            }).observe(container, { attributes: true, attributeFilter: ["style"] });
        }
    });
}

async function readOutputState(frame: Frame): Promise<NotebookOutputState> {
    return frame.evaluate(() => {
        const grid = document.querySelector(".notebook-result-grid-container");
        const container = grid?.closest<HTMLElement>(".output_container");
        const state = window as unknown as { __collapsedHeights?: string[] };
        return {
            gridRows: grid?.querySelectorAll(".slick-row").length ?? 0,
            containerHeight: container?.clientHeight ?? 0,
            collapsedHeights: state.__collapsedHeights ?? [],
        };
    });
}

test.describe("MSSQL Extension - SQL Notebook results", async () => {
    // Seed the connection profile in settings instead of adding it through the connection
    // dialog, which returns before the profile is saved. With savePassword false the extension
    // reads the password from settings, so connecting needs no prompt.
    const getContext = useSharedVsCodeLifecycle({
        launchOptions: {
            initialConfig: {
                "mssql.showChangelogOnUpdate": false,
                "mssql.connections": [
                    {
                        profileName: NOTEBOOK_PROFILE_NAME,
                        server: getServerName(),
                        database: "master",
                        authenticationType:
                            getAuthenticationType() === "SQL Login" ? "SqlLogin" : "Integrated",
                        user: getUserName(),
                        password: getPassword(),
                        savePassword: false,
                        trustServerCertificate: true,
                        connectTimeout: 30,
                    },
                ],
            },
        },
    });

    test("Re-running a cell keeps the results grid visible", async ({}, testInfo) => {
        const { page } = getContext();

        await runCommandFromPalette(page, "MS SQL: New SQL Notebook", "MS SQL: New SQL Notebook");
        const cell = page.locator(".notebook-editor .cell-inner-container").first();
        await expect(cell).toBeVisible({ timeout: 30 * 1000 });
        // On a cold start the MSSQL controller can attach after the notebook opens. Running the
        // cell before then doesn't open the connection picker.
        await expect(page.locator(".notebook-editor .kernel-label").first()).toHaveText("MSSQL", {
            timeout: 60 * 1000,
        });

        await cell.locator(".monaco-editor").click();
        await page.keyboard.type("SELECT TOP (25) name, object_id FROM sys.objects;");

        const runButton = page
            .locator(".notebook-editor .run-button-container .codicon-notebook-execute")
            .first();
        const executionCount = page.locator(".notebook-editor .execution-count-label").first();
        const runCell = async (expectedCount: number) => {
            await cell.hover();
            await runButton.click();
            if (expectedCount === 1) {
                await pickQuickInputItem(page, NOTEBOOK_PROFILE_NAME);
            }
            await expect(executionCount).toHaveText(`[${expectedCount}]`, {
                timeout: 60 * 1000,
            });
        };

        await runCell(1);
        await expect.poll(() => findResultsFrame(page), { timeout: 30 * 1000 }).toBeTruthy();
        const frame = (await findResultsFrame(page))!;
        await expect
            .poll(async () => (await readOutputState(frame)).gridRows, { timeout: 30 * 1000 })
            .toBeGreaterThan(0);
        await screenshot(page, testInfo, "FirstRun");

        await watchOutputContainerHeight(frame);
        for (let run = 2; run <= RERUN_COUNT + 1; run++) {
            await runCell(run);
        }

        await expect
            .poll(async () => (await readOutputState(frame)).gridRows, { timeout: 30 * 1000 })
            .toBeGreaterThan(0);
        const state = await readOutputState(frame);
        await screenshot(page, testInfo, "AfterReruns");

        expect(state.collapsedHeights, "results output was collapsed to 0px on re-run").toEqual([]);
        expect(state.containerHeight).toBeGreaterThan(0);
    });
});
