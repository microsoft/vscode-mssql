/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

const assert = require("node:assert/strict");
const http = require("node:http");
const { suite, test } = require("node:test");
const { checkHttpHealth, localUiUrl } = require("../dist/core/localRuntime.js");

/** Starts an HTTP server on the address, or returns undefined when the machine has no such address. */
function listen(address) {
    const server = http.createServer((_, res) => res.end("ok"));
    return new Promise((resolve) => {
        server.once("error", () => resolve(undefined));
        server.listen(0, address, () => resolve(server));
    });
}

suite("local runtime", () => {
    // Vite listens on `localhost`, which is ::1 only on some Linux machines (Codespaces).
    test("finds a local UI that listens on IPv6 only", async (t) => {
        const server = await listen("::1");
        if (!server) {
            t.skip("this machine has no IPv6 loopback");
            return;
        }
        try {
            assert.equal(await checkHttpHealth(localUiUrl(server.address().port)), true);
        } finally {
            server.close();
        }
    });

    test("finds a local UI that listens on IPv4 only", async () => {
        const server = await listen("127.0.0.1");
        try {
            assert.equal(await checkHttpHealth(localUiUrl(server.address().port)), true);
        } finally {
            server.close();
        }
    });
});
