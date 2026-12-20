/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from "node:assert/strict";
import test from "node:test";
import { chunkFiles, planChecks } from "./precommit.mjs";

test("fully staged files are fixed and partially staged files are only checked", () => {
    const plan = planChecks(
        ["src/a.ts", "src/b.tsx", "README.md", "src/partial.ts", "image.png"],
        ["src/partial.ts", "src/unstagedOnly.ts"],
    );
    assert.deepEqual(plan, {
        fixLint: ["src/a.ts", "src/b.tsx"],
        fixFormat: ["src/a.ts", "src/b.tsx", "README.md"],
        checkLint: ["src/partial.ts"],
        checkFormat: ["src/partial.ts"],
    });
});

test("files are split so each command line stays under the limit", () => {
    assert.deepEqual(chunkFiles(["aaaa", "bbbb", "cccc"], 10), [["aaaa", "bbbb"], ["cccc"]]);
    assert.deepEqual(chunkFiles([], 10), []);
    assert.deepEqual(chunkFiles(["a-very-long-file-name"], 10), [["a-very-long-file-name"]]);
});
