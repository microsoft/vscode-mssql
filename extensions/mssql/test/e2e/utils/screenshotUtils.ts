/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import type { Page, TestInfo } from "@playwright/test";
import { createHash } from "crypto";
import * as fs from "fs";
import * as path from "path";

export function hasTestFailure(testInfo: TestInfo): boolean {
    return testInfo.status !== testInfo.expectedStatus;
}

/** Longest file name stem kept, so nested artifact paths stay within Windows path limits. */
const MAX_FILE_NAME_LENGTH = 80;

/**
 * Turns a test title into a file name that every platform and actions/upload-artifact accept.
 * Titles can contain characters such as `:` (for example "Publish DACPAC: ..."), and a single
 * rejected file name fails the whole artifact upload.
 */
export function toSafeFileName(value: string): string {
    const collapsed = value
        .trim()
        .replace(/[^\w.-]+/g, "-")
        .replace(/-+/g, "-")
        .slice(0, MAX_FILE_NAME_LENGTH)
        .replace(/^[-.]+|[-.]+$/g, "");
    return collapsed || "test";
}

export async function screenshotOnFailure(page: Page, testInfo: TestInfo): Promise<void> {
    if (hasTestFailure(testInfo)) {
        await screenshot(page, testInfo, "failure");
    }
}

/** Screenshots saved so far by each test attempt, so their file names sort in step order. */
const reproShotCounts = new WeakMap<TestInfo, number>();

export function reproAttemptName(testInfo: TestInfo): string {
    const title = testInfo.titlePath.join(" › ");
    const hash = createHash("sha1").update(title).digest("hex").slice(0, 6);
    return `${toSafeFileName(testInfo.titlePath.slice(1).join(" "))}-${hash}-attempt-${testInfo.retry + 1}`;
}

/**
 * Bug-reproduction runs set E2E_REPRO_SCREENSHOT_DIR to keep step-by-step evidence of every
 * attempt, passing or failing, including retries, so a person can see where a run stopped.
 * Names sort by test, attempt and step; the hash keeps titles with a shared truncated stem apart.
 */
export async function screenshotReproStep(
    page: Page,
    testInfo: TestInfo,
    label: string,
): Promise<void> {
    const directory = process.env["E2E_REPRO_SCREENSHOT_DIR"];
    if (!directory) {
        return;
    }
    const step = (reproShotCounts.get(testInfo) ?? 0) + 1;
    reproShotCounts.set(testInfo, step);
    const fileName = `${reproAttemptName(testInfo)}-${String(step).padStart(2, "0")}-${toSafeFileName(label)}.png`;
    try {
        await fs.promises.mkdir(directory, { recursive: true });
        await page.screenshot({ path: path.join(directory, fileName), timeout: 5000 });
    } catch (error) {
        // Evidence capture must never decide a test's outcome.
        console.warn(
            `Could not save repro screenshot: ${error instanceof Error ? error.message : error}`,
        );
    }
}

/** The final step of an attempt, named after its outcome. */
export async function screenshotForRepro(page: Page, testInfo: TestInfo): Promise<void> {
    await screenshotReproStep(page, testInfo, `end-${testInfo.status}`);
}

export async function screenshot(page: Page, testInfo: TestInfo, suffix?: string): Promise<void> {
    const fileName = `${toSafeFileName(testInfo.title)}-${Date.now()}${suffix ? `-${suffix}` : ""}.png`;
    const screenshotPath = testInfo.outputPath(fileName);
    testInfo.attachments.push({
        name: fileName,
        path: screenshotPath,
        contentType: "image/png",
    });

    await page.screenshot({ path: screenshotPath, timeout: 5000 });
}
