/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";

const require = createRequire(import.meta.url);
const { isLocalizationPath } = require("./localization-extract.js");

test("isLocalizationPath matches localization inputs and outputs", () => {
    assert.equal(isLocalizationPath("extensions/mssql/src/constants/locConstants.ts"), true);
    assert.equal(isLocalizationPath("extensions/mssql/src/webviews/common/locConstants.ts"), true);
    assert.equal(isLocalizationPath("extensions/mssql/package.nls.json"), true);
    assert.equal(isLocalizationPath("extensions/mssql/l10n/bundle.l10n.json"), true);
    assert.equal(isLocalizationPath("localization/xliff/vscode-mssql.xlf"), true);
    assert.equal(
        isLocalizationPath("packages/extension-toolkit/src/base/localization/locConstants.ts"),
        true,
    );
});

test("isLocalizationPath ignores other files", () => {
    assert.equal(isLocalizationPath("extensions/mssql/src/utils/utils.ts"), false);
    assert.equal(isLocalizationPath("extensions/mssql/package.json"), false);
    assert.equal(isLocalizationPath(""), false);
});
