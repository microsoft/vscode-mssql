/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { afterEach, suite, test } = require("node:test");
const { listSqlApps } = require("../dist/catalog/index.js");

const tempDirs = [];
afterEach(() => {
    while (tempDirs.length > 0) {
        fs.rmSync(tempDirs.pop(), { recursive: true, force: true });
    }
});

function writeApp(root, folder, config, localState) {
    const dir = path.join(root, folder);
    fs.mkdirSync(path.join(dir, ".sqlapps"), { recursive: true });
    fs.writeFileSync(path.join(dir, "sqlapp.json"), JSON.stringify(config));
    if (localState) {
        fs.writeFileSync(
            path.join(dir, ".sqlapps", "local-state.json"),
            JSON.stringify(localState),
        );
    }
}

suite("app catalog", () => {
    test("lists apps with local and online state", () => {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), "sql-apps-catalog-"));
        tempDirs.push(root);
        writeApp(root, "support-desk", {
            name: "support-desk",
            stack: "fabric-rayfin",
            ports: { ui: 5173 },
            online: {
                host: "fabric-rayfin",
                url: "https://x.fabricapps.net",
                lastDeployedAt: "2026-11-28T00:00:00Z",
            },
        });
        // The test process itself stands in for a running local UI.
        writeApp(
            root,
            "timesheets",
            { name: "timesheets", stack: "react-vite", ports: { ui: 5180 } },
            { uiPid: process.pid, uiPort: 5181 },
        );
        fs.mkdirSync(path.join(root, "not-an-app"));
        fs.mkdirSync(path.join(root, "broken"));
        fs.writeFileSync(path.join(root, "broken", "sqlapp.json"), "{ nope");

        const apps = listSqlApps(root);
        assert.deepEqual(
            apps.map((a) => a.name),
            ["broken", "support-desk", "timesheets"],
        );
        assert.ok(apps[0].error);
        assert.deepEqual(apps[1].online, {
            host: "fabric-rayfin",
            url: "https://x.fabricapps.net",
            lastDeployedAt: "2026-11-28T00:00:00Z",
        });
        assert.equal(apps[1].local.running, false);
        assert.deepEqual(apps[2].local, { running: true, url: "http://localhost:5181" });
        assert.equal(apps[2].online, undefined);
    });

    test("a missing folder has no apps", () => {
        assert.deepEqual(listSqlApps(path.join(os.tmpdir(), "sql-apps-does-not-exist-xyz")), []);
    });
});
