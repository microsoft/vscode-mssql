/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { FrameLocator, Locator } from "@playwright/test";
import { test, expect } from "../baseFixtures";
import { useSharedVsCodeLifecycle } from "../utils/testLifecycle";
import {
    executeQueryAndWait,
    openNewQueryEditor,
    setQueryText,
    waitForResultGrid,
} from "../utils/testHelpers";
import { GRID_KEYS, getGridLaunchConfig } from "./gridLaunchConfig";
import {
    clickMenuItem,
    getCell,
    getColumnHeader,
    openHeaderContextMenu,
    stageQuery,
    getGridToolbarActions,
} from "./gridActions";
import {
    ABOVE_THRESHOLD_QUERY,
    getManyResultsQuery,
    getWideQuery,
    LARGE_QUERY,
    LONG_VALUES_QUERY,
    MULTI_RESULT_QUERY,
} from "./gridFixtures";
import { testCases } from "../utils/testCases";

/**
 * Budget for the text view's first paint: a dynamic import plus Monaco initialization, rather
 * than the UI update the default expect timeout is sized for.
 */
const TEXT_VIEW_LOAD_TIMEOUT = 30 * 1000;

test.describe("MSSQL Extension - Results Grid Layout", () => {
    let resultsFrame: FrameLocator;
    let firstGrid: Locator;

    const getContext = useSharedVsCodeLifecycle({
        launchOptions: { initialConfig: getGridLaunchConfig() },
        afterLaunch: async ({ electronApp, page }) => {
            const staged = await stageQuery(electronApp, page, MULTI_RESULT_QUERY);
            resultsFrame = staged.resultsFrame;
            firstGrid = staged.grid;
        },
    });

    test(
        "every result set's toolbar offers Maximize and the save actions",
        testCases(5878838),
        async () => {
            const { page } = getContext();
            await resultsFrame.locator('[id="0_2"]').scrollIntoViewIfNeeded();
            for (const gridId of ["0_0", "0_1", "0_2"]) {
                const grid = await waitForResultGrid(resultsFrame, gridId, 1);
                const actions = await getGridToolbarActions(page, grid);
                expect(actions.some((action) => action.startsWith("Maximize"))).toBe(true);
                for (const action of [
                    "Save as CSV",
                    "Save as JSON",
                    "Save as Excel",
                    "Save as INSERT INTO",
                ]) {
                    expect(actions.some((label) => label.startsWith(action))).toBe(true);
                }
            }
        },
    );

    test(
        "renders three result sets and restores them after maximizing one",
        testCases(5878837, 5878838, 5878888, 5878889),
        async () => {
            // The grid deliberately lazy-mounts offscreen result sets.
            await resultsFrame.locator('[id="0_2"]').scrollIntoViewIfNeeded();
            const secondGrid = await waitForResultGrid(resultsFrame, "0_1", 1);
            const thirdGrid = await waitForResultGrid(resultsFrame, "0_2", 1);
            await expect(getCell(firstGrid, 0, 0)).toHaveText("1");
            await expect(getCell(secondGrid, 0, 0)).toHaveText("2");
            await expect(getCell(thirdGrid, 0, 0)).toHaveText("4");

            const { page } = getContext();
            await getCell(firstGrid, 0, 0).click();
            await page.keyboard.press(GRID_KEYS.maximizeGrid);
            await expect(firstGrid).toBeVisible();
            await expect(secondGrid).toHaveCount(0);
            await expect(thirdGrid).toHaveCount(0);

            const tabs = resultsFrame.getByTestId("results-tab-list");
            await tabs.getByRole("tab", { name: "Messages" }).click();
            await tabs.getByRole("tab", { name: /^Results/ }).click();
            await expect(firstGrid).toBeVisible();
            await expect(secondGrid).toHaveCount(0);
            await expect(thirdGrid).toHaveCount(0);

            await getCell(firstGrid, 0, 0).click();
            await page.keyboard.press(GRID_KEYS.maximizeGrid);
            await expect(secondGrid).toBeVisible();
            await expect(thirdGrid).toBeVisible();
        },
    );

    test("Ctrl+Down and Ctrl+Up move focus between result grids", async () => {
        const { page } = getContext();
        await resultsFrame.locator('[id="0_2"]').scrollIntoViewIfNeeded();
        const secondGrid = await waitForResultGrid(resultsFrame, "0_1", 1);
        const thirdGrid = await waitForResultGrid(resultsFrame, "0_2", 1);
        const isFocusedWithin = (target: Locator) =>
            target.evaluate((element) => element.contains(element.ownerDocument.activeElement));

        await getCell(firstGrid, 0, 0).click();
        await page.keyboard.press("Control+ArrowDown");
        await expect.poll(() => isFocusedWithin(secondGrid)).toBe(true);
        await page.keyboard.press("Control+ArrowDown");
        await expect.poll(() => isFocusedWithin(thirdGrid)).toBe(true);
        await page.keyboard.press("Control+ArrowUp");
        await expect.poll(() => isFocusedWithin(secondGrid)).toBe(true);
    });

    test("resizing one result set does not resize its siblings", async () => {
        const secondGrid = await waitForResultGrid(resultsFrame, "0_1", 1);
        await resultsFrame.locator('[id="0_2"]').scrollIntoViewIfNeeded();
        const thirdGrid = await waitForResultGrid(resultsFrame, "0_2", 1);
        const columnWidth = async (target: Locator, column: string) =>
            (await getColumnHeader(target, column).boundingBox())!.width;
        const secondWidth = await columnWidth(secondGrid, "b");
        const thirdWidth = await columnWidth(thirdGrid, "d");
        await firstGrid.scrollIntoViewIfNeeded();
        const firstWidth = await columnWidth(firstGrid, "a");

        async function resizeFirstColumn(width: number): Promise<void> {
            await openHeaderContextMenu(firstGrid, "a");
            await clickMenuItem(resultsFrame, "Resize");
            const dialog = resultsFrame.getByRole("dialog").filter({ hasText: "Resize" }).first();
            await dialog.locator('input[type="number"]').fill(String(width));
            await dialog.getByRole("button", { name: "Resize" }).last().click();
            await expect(dialog).toBeHidden();
        }

        await resizeFirstColumn(Math.round(firstWidth + 30));
        try {
            await expect.poll(() => columnWidth(firstGrid, "a")).toBeGreaterThan(firstWidth + 20);
            await resultsFrame.locator('[id="0_2"]').scrollIntoViewIfNeeded();
            expect(Math.abs((await columnWidth(secondGrid, "b")) - secondWidth)).toBeLessThan(2);
            expect(Math.abs((await columnWidth(thirdGrid, "d")) - thirdWidth)).toBeLessThan(2);
        } finally {
            await firstGrid.scrollIntoViewIfNeeded();
            await resizeFirstColumn(Math.round(firstWidth));
        }
    });

    test(
        "renders results in batch order with heights based on row counts",
        testCases(5878837, 5878888, 5878889),
        async () => {
            const { electronApp, page } = getContext();
            await setQueryText(
                electronApp,
                page,
                `SELECT 1 AS first_result;
             SELECT 2 AS second_result UNION ALL SELECT 3 UNION ALL SELECT 4;
             GO
             SELECT TOP (20) ROW_NUMBER() OVER (ORDER BY (SELECT NULL)) AS third_result
             FROM sys.all_objects;`,
            );
            await executeQueryAndWait(page);
            try {
                const containers = ["0_0", "0_1", "1_0"].map((id) =>
                    resultsFrame.locator(`[id="${id}"]`),
                );
                await expect(containers[2]).toBeVisible();
                await expect
                    .poll(async () =>
                        resultsFrame
                            .locator('[id="0_0"], [id="0_1"], [id="1_0"]')
                            .evaluateAll((elements) => elements.map((element) => element.id)),
                    )
                    .toEqual(["0_0", "0_1", "1_0"]);

                for (const [index, id, rowCount] of [
                    [0, "1", 1],
                    [1, "2", 3],
                    [2, "1", 20],
                ] as const) {
                    await containers[index].scrollIntoViewIfNeeded();
                    const result = await waitForResultGrid(
                        resultsFrame,
                        ["0_0", "0_1", "1_0"][index],
                        rowCount,
                    );
                    await expect(getCell(result, 0, 0)).toHaveText(id);
                }
                const heights = await Promise.all(
                    containers.map(async (container) => (await container.boundingBox())!.height),
                );
                expect(heights[1]).toBeGreaterThan(heights[0]);
                expect(heights[2]).toBeGreaterThan(heights[1]);
            } finally {
                await setQueryText(electronApp, page, MULTI_RESULT_QUERY);
                await executeQueryAndWait(page);
                firstGrid = await waitForResultGrid(resultsFrame, "0_0", 1);
            }
        },
    );

    test("switches to text results and back without rerunning the query", async () => {
        const { page } = getContext();
        await getCell(firstGrid, 0, 0).click();
        await page.keyboard.press(GRID_KEYS.switchToTextView);
        await expect(firstGrid).toHaveCount(0);
        // The text view is behind React.lazy, so the first switch fetches its chunk and boots a
        // Monaco instance while a Suspense spinner stands in. On a runner sharing four vCPUs with
        // another worker and the SQL Server container that overruns the default expect timeout,
        // which is what made this the one case that failed in CI.
        await expect(resultsFrame.locator(".monaco-editor").first()).toBeVisible({
            timeout: TEXT_VIEW_LOAD_TIMEOUT,
        });
        await expect(resultsFrame.getByTestId("summary-footer")).toHaveCount(0);

        await page.keyboard.press(GRID_KEYS.switchToTextView);
        await expect(firstGrid).toHaveAttribute("data-row-count", "1");
        await expect(getCell(firstGrid, 0, 0)).toHaveText("1");
    });

    test("keeps a result above the processing threshold virtualized", async () => {
        const { electronApp, page } = getContext();
        await setQueryText(electronApp, page, ABOVE_THRESHOLD_QUERY);
        await executeQueryAndWait(page);
        const largeGrid = await waitForResultGrid(resultsFrame, "0_0", 5001);

        await expect(largeGrid).toHaveAttribute("data-row-count", "5001");
        await expect(getCell(largeGrid, 0, 0)).toHaveText("1");
        // SlickGrid renders only its viewport plus a buffer. The grid's own row count establishes
        // that the unrendered rows are still in the result, rather than merely sampling the DOM.
        await expect.poll(() => largeGrid.locator(".slick-row").count()).toBeLessThan(5001);

        await getColumnHeader(largeGrid, "id").locator(".slick-header-sortbutton").click();
        await expect(
            page
                .getByText("Max row count for filtering/sorting has been exceeded.", {
                    exact: false,
                })
                .last(),
        ).toBeVisible();
        await expect(getColumnHeader(largeGrid, "id")).toHaveAttribute(
            "data-sort-direction",
            "none",
        );
        await getColumnHeader(largeGrid, "id").locator(".slick-header-filterbutton").click();
        await expect(resultsFrame.getByRole("dialog", { name: "Filter Options" })).toHaveCount(0);

        await largeGrid.evaluate((element) => {
            for (const viewport of Array.from(element.querySelectorAll(".slick-viewport"))) {
                viewport.scrollTo({ top: viewport.scrollHeight });
            }
        });
        await expect
            .poll(async () => Number(await getCell(largeGrid, 0, 0).innerText()))
            .toBeGreaterThan(1);
    });

    test("keeps a 100k-row result virtualized and restores the exact scroll offset after an editor switch", async () => {
        const { electronApp, page } = getContext();
        await setQueryText(electronApp, page, LARGE_QUERY);
        await executeQueryAndWait(page);
        const largeGrid = await waitForResultGrid(resultsFrame, "0_0", 100000);
        await expect(largeGrid).toHaveAttribute("data-row-count", "100000");
        // SlickGrid's renderRows/getRenderedRange contract bounds live rows to the viewport and
        // its buffer, even when the data view advertises the full result length.
        await expect.poll(() => largeGrid.locator(".slick-row").count()).toBeLessThan(1000);
        await largeGrid.evaluate((element) => {
            for (const viewport of Array.from(element.querySelectorAll(".slick-viewport"))) {
                viewport.scrollTo({ top: viewport.scrollHeight });
            }
        });
        await expect
            .poll(() =>
                largeGrid.locator(".fluent-result-grid-row-number").last().getAttribute("title"),
            )
            .toBe("100000");

        const viewport = largeGrid.locator(".slick-viewport-right:visible").first();
        const rowHeight = await largeGrid
            .locator(".slick-row")
            .first()
            .evaluate((element) => element.getBoundingClientRect().height);
        // An offset inside a row catches restoration that saves only the top row index.
        const scrollTop = rowHeight * 10 + 7;
        await viewport.evaluate((element, top) => element.scrollTo({ top }), scrollTop);
        // Chromium rounds to device pixels on scaled displays. Preserve the actual
        // offset for the exact restoration assertion below.
        await expect
            .poll(async () =>
                Math.abs((await viewport.evaluate((element) => element.scrollTop)) - scrollTop),
            )
            .toBeLessThan(1);
        const actualScrollTop = await viewport.evaluate((element) => element.scrollTop);
        await expect(largeGrid.locator('.fluent-result-grid-row-number[title="11"]')).toBeVisible();

        await openNewQueryEditor(page);
        await expect(page.getByRole("tab", { name: /Untitled-2/ }).first()).toBeVisible();
        await page
            .getByRole("tab", { name: /Untitled-1/ })
            .first()
            .click();
        await expect(largeGrid).toBeVisible();
        await expect
            .poll(() => viewport.evaluate((element) => element.scrollTop))
            .toBe(actualScrollTop);
    });

    test("defers an offscreen result set and mounts it when scrolled into view", async () => {
        const { electronApp, page } = getContext();
        await setQueryText(electronApp, page, getManyResultsQuery());
        await executeQueryAndWait(page);
        const lastContainer = resultsFrame.locator('[id="0_19"]');
        await expect(lastContainer).toBeAttached();
        await expect(lastContainer.locator('[aria-busy="true"][tabindex="0"]')).toBeAttached();
        await expect(resultsFrame.locator('[data-grid-id="0_19"]')).toHaveCount(0);
        await lastContainer.scrollIntoViewIfNeeded();
        const lastGrid = await waitForResultGrid(resultsFrame, "0_19", 1);
        await expect(getCell(lastGrid, 0, 0)).toHaveText("20");

        const scrollContainer = lastContainer.locator("xpath=..");
        const scrolledTop = await scrollContainer.evaluate((element) => element.scrollTop);
        expect(scrolledTop).toBeGreaterThan(100);
        const tabs = resultsFrame.getByTestId("results-tab-list");
        await tabs.getByRole("tab", { name: "Messages" }).click();
        await tabs.getByRole("tab", { name: /^Results/ }).click();
        await expect
            .poll(async () =>
                scrollContainer.evaluate(
                    (element, previousTop) => Math.abs(element.scrollTop - previousTop),
                    scrolledTop,
                ),
            )
            .toBeLessThan(5);
        await openNewQueryEditor(page);
        await page
            .getByRole("tab", { name: /Untitled-1/ })
            .first()
            .click();
        await expect
            .poll(async () =>
                scrollContainer.evaluate(
                    (element, previousTop) => Math.abs(element.scrollTop - previousTop),
                    scrolledTop,
                ),
            )
            .toBeLessThan(5);
    });

    test("narrowing columns fills the space with the columns that follow", async () => {
        const { electronApp, page } = getContext();
        await setQueryText(electronApp, page, LONG_VALUES_QUERY);
        await executeQueryAndWait(page);
        const grid = await waitForResultGrid(resultsFrame, "0_0", 50);
        await expect(getCell(grid, 0, 0)).toHaveText("x".repeat(40));

        // Scrolling away and back leaves only the cells that the grid keeps around the viewport.
        const viewport = grid.locator(".slick-viewport-top.slick-viewport-right");
        await viewport.evaluate((element) => element.scrollTo({ left: element.scrollWidth }));
        await expect(getCell(grid, 0, 0)).toHaveCount(0);
        await viewport.evaluate((element) => element.scrollTo({ left: 0 }));
        await expect(getCell(grid, 0, 0)).toHaveText("x".repeat(40));

        const getHeaderWidth = async (name: string) =>
            (await getColumnHeader(grid, name).boundingBox())!.width;
        for (const name of ["c0", "c1", "c2", "c3", "c4", "c5", "c6"]) {
            const originalWidth = await getHeaderWidth(name);
            const handle = getColumnHeader(grid, name).locator(".slick-resizable-handle");
            const box = (await handle.boundingBox())!;
            const x = box.x + box.width / 2;
            const y = box.y + box.height / 2;
            await page.mouse.move(x, y);
            await page.mouse.down();
            await page.mouse.move(x - 220, y, { steps: 5 });
            await page.mouse.up();
            await expect.poll(() => getHeaderWidth(name)).toBeLessThan(originalWidth - 200);
        }

        // Every header on screen has a cell below it in the first row.
        const getHeadersWithoutCell = () =>
            grid.evaluate((element) => {
                const viewport = element.querySelector(".slick-viewport-top.slick-viewport-right")!;
                const { left, right } = viewport.getBoundingClientRect();
                const cells = viewport.querySelectorAll(".slick-row:first-child .slick-cell");
                const cellLefts = Array.from(cells, (cell) => cell.getBoundingClientRect().left);
                return Array.from(element.querySelectorAll(".slick-header-column"))
                    .filter((header) => {
                        const box = header.getBoundingClientRect();
                        return box.width > 0 && box.left >= left && box.left < right - 5;
                    })
                    .filter((header) => {
                        const headerLeft = header.getBoundingClientRect().left;
                        return !cellLefts.some((cellLeft) => Math.abs(cellLeft - headerLeft) < 5);
                    })
                    .map((header) => header.textContent);
            });
        await expect.poll(getHeadersWithoutCell).toEqual([]);
    });

    test("trackpad scrolling keeps native pixel distances across both axes and frozen panes", async () => {
        const { electronApp, page } = getContext();
        await setQueryText(electronApp, page, getWideQuery());
        await executeQueryAndWait(page);
        const grid = await waitForResultGrid(resultsFrame, "0_0", 200);
        const right = grid.locator(".slick-viewport-top.slick-viewport-right");
        const left = grid.locator(".slick-viewport-top.slick-viewport-left");
        await right.evaluate((element) => element.scrollTo({ left: 300, top: 300 }));
        await expect.poll(() => right.evaluate((element) => element.scrollLeft)).toBe(300);

        async function scroll(
            target: Locator,
            deltaX: number,
            deltaY: number,
            shift = false,
        ): Promise<void> {
            const before = await right.evaluate((element) => ({
                x: element.scrollLeft,
                y: element.scrollTop,
            }));
            // Capture Chromium's actual pixel deltas, including display scaling.
            await grid.evaluate((element) => {
                element.removeAttribute("data-test-wheel");
                element.addEventListener(
                    "wheel",
                    (event) => {
                        const wheel = event as WheelEvent;
                        element.setAttribute(
                            "data-test-wheel",
                            JSON.stringify({
                                x: wheel.deltaX,
                                y: wheel.deltaY,
                                mode: wheel.deltaMode,
                            }),
                        );
                    },
                    { capture: true, once: true },
                );
            });
            await target.hover({ position: { x: 15, y: 40 } });
            if (shift) {
                await page.keyboard.down("Shift");
            }
            try {
                await page.mouse.wheel(deltaX, deltaY);
                await expect(grid).toHaveAttribute("data-test-wheel", /./);
                const actual = JSON.parse((await grid.getAttribute("data-test-wheel"))!);
                expect(actual.mode).toBe(0);
                const expectedX = before.x + (shift && actual.x === 0 ? actual.y : actual.x);
                const expectedY = before.y + (shift ? 0 : actual.y);
                await expect
                    .poll(async () =>
                        Math.abs((await right.evaluate((el) => el.scrollLeft)) - expectedX),
                    )
                    .toBeLessThan(2);
                await expect
                    .poll(async () =>
                        Math.abs((await right.evaluate((el) => el.scrollTop)) - expectedY),
                    )
                    .toBeLessThan(2);
                await expect
                    .poll(async () =>
                        Math.abs((await left.evaluate((el) => el.scrollTop)) - expectedY),
                    )
                    .toBeLessThan(2);
            } finally {
                if (shift) {
                    await page.keyboard.up("Shift");
                }
            }
        }

        await scroll(right, 120, 0);
        await scroll(right, 0, 120);
        await scroll(right, -80, -80);
        await scroll(left, 120, 0);
        await scroll(left, 80, 120);
        await scroll(left, -80, -80);
        await scroll(right, 0, 120, true);
        await scroll(left, 0, 120, true);

        // Freezing/restoring columns must not re-enable the old wheel handler.
        await right.evaluate((element) => element.scrollTo({ left: 0 }));
        await expect.poll(() => right.evaluate((element) => element.scrollLeft)).toBe(0);
        await openHeaderContextMenu(grid, "c0");
        await clickMenuItem(resultsFrame, "Freeze columns");
        await expect(grid).toHaveAttribute("data-frozen-index", "1");
        await scroll(right, 120, 120);
        await scroll(left, 120, 120);
        await openHeaderContextMenu(grid, "c0");
        await clickMenuItem(resultsFrame, "Unfreeze columns");
        await expect(grid).toHaveAttribute("data-frozen-index", "0");
        await scroll(right, 80, 80);
    });
});
