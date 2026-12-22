/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { Locator } from "@playwright/test";
import { test, expect } from "../baseFixtures";
import { useSharedVsCodeLifecycle } from "../utils/testLifecycle";
import { executeQueryAndWait, setQueryText, waitForResultGrid } from "../utils/testHelpers";
import { getGridLaunchConfig } from "./gridLaunchConfig";
import { getCell, getColumnHeader, getResultsFrame, stageQuery } from "./gridActions";
import {
    LATE_DOCUMENT_QUERY,
    LATE_DOCUMENT_ROW_COUNT,
    MIN_VECTOR_MAJOR_VERSION,
    SERVER_MAJOR_VERSION_QUERY,
    TYPED_COLUMNS_QUERY,
    VECTOR_COLUMN_QUERY,
} from "./gridFixtures";

test.describe("MSSQL Extension - Results Grid Formatting", () => {
    let grid: Locator;

    const getContext = useSharedVsCodeLifecycle({
        launchOptions: { initialConfig: getGridLaunchConfig() },
        afterLaunch: async ({ electronApp, page }) => {
            grid = (await stageQuery(electronApp, page, TYPED_COLUMNS_QUERY)).grid;
        },
    });

    test("XML cells expose a link to the formatted value", async () => {
        await expect(getCell(grid, 0, 0).locator("a")).toBeVisible();
    });

    test("JSON cells expose a link to the formatted value", async () => {
        await expect(getCell(grid, 0, 1).locator("a")).toBeVisible();
    });

    test("NULL looks the same in a column of links as anywhere else", async () => {
        for (const column of [0, 1]) {
            const nullCell = getCell(grid, 1, column);
            await expect(nullCell).toHaveText("NULL");
            await expect(nullCell).toHaveClass(/(^|\s)cell-null(\s|$)/);
            await expect(nullCell.locator("a")).toHaveCount(0);
        }
    });

    test("opening a JSON cell creates a formatted query-result document", async () => {
        const { page } = getContext();
        await getCell(grid, 0, 1).locator("a").click();
        await expect(page.locator(".tab").filter({ hasText: /query-\d+\.json/ })).toBeVisible();
    });

    test("opening an XML cell formats its nested elements on separate lines", async () => {
        const { page } = getContext();
        await getCell(grid, 0, 0).locator("a").click();
        await expect(page.locator(".tab").filter({ hasText: /query-\d+\.xml/ })).toBeVisible();
        await expect(page.locator(".view-line").filter({ hasText: /^<plan>$/ })).toBeVisible();
        await expect(page.locator(".view-line").filter({ hasText: /<node\s*\/>/ })).toBeVisible();
        await expect(page.locator(".view-line").filter({ hasText: /^<\/plan>$/ })).toBeVisible();
    });

    test("VECTOR(n) data stays plain text rather than becoming a JSON link on SQL Server 2025", async () => {
        const { electronApp, page } = getContext();
        await page
            .getByRole("tab", { name: /Untitled-1/ })
            .first()
            .click();
        await setQueryText(electronApp, page, SERVER_MAJOR_VERSION_QUERY);
        await executeQueryAndWait(page);
        const resultsFrame = await getResultsFrame(page);
        const versionGrid = await waitForResultGrid(resultsFrame, "0_0", 1);
        const majorVersion = Number(await getCell(versionGrid, 0, 0).innerText());
        test.skip(
            majorVersion < MIN_VECTOR_MAJOR_VERSION,
            `VECTOR(n) requires SQL Server ${MIN_VECTOR_MAJOR_VERSION}+; connected server is ${majorVersion}`,
        );

        await setQueryText(electronApp, page, VECTOR_COLUMN_QUERY);
        await executeQueryAndWait(page);
        const vectorGrid = await waitForResultGrid(resultsFrame, "0_0", 1);
        await expect(getCell(vectorGrid, 0, 0)).toContainText("0.1");
        await expect(getCell(vectorGrid, 0, 0).locator("a")).toHaveCount(0);
    });

    test("JSON far down a column of plain text still becomes a link", async () => {
        const { electronApp, page } = getContext();
        await page
            .getByRole("tab", { name: /Untitled-1/ })
            .first()
            .click();
        await setQueryText(electronApp, page, LATE_DOCUMENT_QUERY);
        await executeQueryAndWait(page);
        const resultsFrame = await getResultsFrame(page);
        const lateGrid = await waitForResultGrid(resultsFrame, "0_0", LATE_DOCUMENT_ROW_COUNT);
        await expect(getCell(lateGrid, 0, 0)).toHaveText("text 1");
        await expect(lateGrid.locator(".slick-cell a")).toHaveCount(0);

        await lateGrid
            .locator(".slick-viewport-right:visible")
            .first()
            .evaluate((element) => element.scrollTo({ top: element.scrollHeight }));

        // The plain text rows drawn next to them stay plain text.
        await expect(lateGrid.locator(".slick-cell a")).toHaveCount(5);
    });

    test("renames the legacy Showplan XML column in the grid header", async () => {
        const { electronApp, page } = getContext();
        await page
            .getByRole("tab", { name: /Untitled-1/ })
            .first()
            .click();
        await setQueryText(
            electronApp,
            page,
            "SELECT 1 AS [Microsoft SQL Server 2005 XML Showplan];",
        );
        await executeQueryAndWait(page);
        const resultsFrame = await getResultsFrame(page);
        const showplanGrid = await waitForResultGrid(resultsFrame, "0_0", 1);

        await expect(getColumnHeader(showplanGrid, "Showplan XML")).toBeVisible();
        await expect(
            getColumnHeader(showplanGrid, "Microsoft SQL Server 2005 XML Showplan"),
        ).toHaveCount(0);
    });
});
