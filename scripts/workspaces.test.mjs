/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from "node:assert/strict";
import { test } from "node:test";
import { quoteForShell } from "./workspaces.mjs";

test("quoteForShell keeps multi-word arguments together on Windows", () => {
    assert.equal(quoteForShell("connection dialog", "win32"), '"connection dialog"');
    assert.equal(quoteForShell('say "hi"', "win32"), '"say ""hi"""');
    assert.equal(quoteForShell("--grep", "win32"), "--grep");
});

test("quoteForShell leaves arguments unchanged where no shell is used", () => {
    assert.equal(quoteForShell("connection dialog", "linux"), "connection dialog");
});
