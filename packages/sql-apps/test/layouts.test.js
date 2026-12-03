/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { afterEach, suite, test } = require("node:test");
const { DEFAULT_ACCENT, SqlAppsEngine } = require("../dist/index.js");

const tempDirs = [];

function createTempDir() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sql-apps-layouts-"));
    tempDirs.push(dir);
    return dir;
}

afterEach(() => {
    while (tempDirs.length > 0) {
        fs.rmSync(tempDirs.pop(), { recursive: true, force: true });
    }
});

const KIT_FILES = [
    "kit/index.ts",
    "kit/AppShell.tsx",
    "kit/TablePage.tsx",
    "kit/kit.css",
    "kit/views/Board.tsx",
    "kit/views/Calendar.tsx",
    "kit/views/Dashboard.tsx",
    "kit/views/Grid.tsx",
    "kit/views/Records.tsx",
    "generated/components.tsx",
    "generated/generated.css",
];

suite("layouts", () => {
    test("every stack gets the layout kit, and theme.ts gets the layout and accent", async () => {
        const engine = new SqlAppsEngine();
        for (const { stack, ui } of [
            { stack: "react-vite", ui: "app/src" },
            { stack: "fabric-rayfin", ui: "src" },
        ]) {
            const appDir = path.join(createTempDir(), "desk");
            const result = await engine.create({
                name: "desk",
                targetDir: appDir,
                stack,
                uiTemplate: "board",
                accent: "#7c3aed",
            });
            assert.equal(result.ok, true, result.message);
            for (const file of KIT_FILES) {
                assert.ok(fs.existsSync(path.join(appDir, ui, file)), `${stack}: ${file}`);
            }
            const theme = fs.readFileSync(path.join(appDir, ui, "theme.ts"), "utf8");
            assert.match(theme, /layout: ["']board["']/);
            assert.match(theme, /accent: ["']#7c3aed["']/);
            assert.equal(
                JSON.parse(fs.readFileSync(path.join(appDir, "sqlapp.json"), "utf8")).uiTemplate,
                "board",
            );
        }
    });

    test("older layout names map to the new ones; unknown layouts and accents get the defaults", async () => {
        const engine = new SqlAppsEngine();
        const cases = [
            {
                uiTemplate: "list-form",
                accent: undefined,
                layout: "workspace",
                color: DEFAULT_ACCENT,
            },
            { uiTemplate: "admin-table", accent: "#0d9488", layout: "grid", color: "#0d9488" },
            { uiTemplate: "sideways", accent: "red; }", layout: "auto", color: DEFAULT_ACCENT },
        ];
        for (const c of cases) {
            const appDir = path.join(createTempDir(), "stock");
            const result = await engine.create({
                name: "stock",
                targetDir: appDir,
                uiTemplate: c.uiTemplate,
                accent: c.accent,
            });
            assert.equal(result.ok, true, result.message);
            const theme = fs.readFileSync(path.join(appDir, "app", "src", "theme.ts"), "utf8");
            assert.match(theme, new RegExp(`layout: "${c.layout}"`));
            assert.ok(theme.includes(`accent: "${c.color}"`), theme);
        }
    });
});
