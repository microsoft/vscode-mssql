/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// Loaded by the vscode-test runner (mocha `require`) when scripts/test.mjs shards a full run.
// Records how long each test file takes (require + tests + hooks) and writes
// { "out/test/unit/x.test.js": ms } to MSSQL_TEST_TIMES. The next sharded run balances with it.
const fs = require("fs");
const path = require("path");

const outFile = process.env.MSSQL_TEST_TIMES;
const posix = (p) => p.split(path.sep).join("/");
const mochaKey = Object.keys(require.cache).find((k) =>
    posix(k).toLowerCase().endsWith("/node_modules/mocha/index.js"),
);

if (outFile && mochaKey) {
    const Mocha = require.cache[mochaKey].exports;
    const times = {};
    const keyOf = (file) => {
        const m = file && posix(file).match(/\/(out\/test\/.*)$/);
        return m ? m[1] : undefined;
    };
    const add = (file, ms) => {
        const key = keyOf(file);
        if (key) times[key] = (times[key] || 0) + (ms || 0);
    };

    const loadFiles = Mocha.prototype.loadFiles;
    Mocha.prototype.loadFiles = function (fn) {
        let start = 0;
        this.suite.on("pre-require", () => (start = Date.now()));
        this.suite.on("post-require", (_m, file) => add(file, Date.now() - start));
        return loadFiles.call(this, fn);
    };

    const run = Mocha.prototype.run;
    Mocha.prototype.run = function (cb) {
        const runner = run.call(this, (failures) => {
            try {
                fs.writeFileSync(outFile, JSON.stringify(times));
            } catch {
                // Timing data is only an optimization.
            }
            cb(failures);
        });
        runner.on("test end", (t) => add(t.file, t.duration));
        runner.on("hook end", (h) => add(h.file, h.duration));
        return runner;
    };
}

module.exports = {};
