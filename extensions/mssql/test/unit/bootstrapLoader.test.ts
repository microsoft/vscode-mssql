/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { expect } from "chai";
import * as fs from "fs";
import * as path from "path";
import * as vscode from "vscode";
import { loadBundle } from "../../src/bootstrap/main";
import { getBundleLoadInfo } from "../../src/bootstrap/bundleLoadInfo";

interface FakeBundle {
    answer: number;
    dirname: string;
    vscodeApi: unknown;
    readFileType: () => Promise<string>;
}

suite("Extension bundle loader", () => {
    let buildCount = 0;
    let fixtureDir: string;
    let bundlePath: string;
    let cacheDir: string;

    setup(() => {
        // Inside the extension folder, as dist/extension.js is, so that the bundle's
        // require("vscode") is resolved for this extension.
        fixtureDir = path.join(__dirname, `bundleLoaderFixture-${process.pid}-${Date.now()}`);
        fs.mkdirSync(fixtureDir, { recursive: true });
        bundlePath = path.join(fixtureDir, "bundle.js");
        cacheDir = path.join(fixtureDir, "storage", "codeCache");
        writeBundle("module.exports.answer = 1;");
    });

    teardown(() => {
        fs.rmSync(fixtureDir, { recursive: true, force: true });
    });

    /**
     * Writes the fake bundle. Every build gets source text no earlier test compiled, always of the
     * same length: V8 reuses an earlier in-memory compilation of identical source in the same
     * process and then never reads the cache file. (The extension compiles its bundle once per
     * process, so this only matters in tests.)
     */
    function writeBundle(body: string): void {
        const buildId = `${process.pid}-${Date.now()}-${++buildCount}`.padStart(40, "0");
        fs.writeFileSync(
            bundlePath,
            [
                `// build ${buildId}`,
                'const vscode = require("vscode");',
                "module.exports.dirname = __dirname;",
                "module.exports.vscodeApi = vscode;",
                'module.exports.readFileType = () => import("fs/promises").then((m) => typeof m.readFile);',
                body,
            ].join("\n"),
        );
    }

    function createContext(
        extensionMode = vscode.ExtensionMode.Production,
    ): vscode.ExtensionContext {
        return {
            extensionMode,
            extension: { packageJSON: { version: "1.2.3" } },
            globalStorageUri: vscode.Uri.file(path.join(fixtureDir, "storage")),
        } as unknown as vscode.ExtensionContext;
    }

    function cacheFiles(): string[] {
        return fs.existsSync(cacheDir) ? fs.readdirSync(cacheDir) : [];
    }

    test("compiles without a cache, saves one, and uses it on the next load", async () => {
        const first = loadBundle<FakeBundle>(createContext(), bundlePath);

        expect(getBundleLoadInfo()?.codeCache).to.equal("created");
        expect(first.exports.answer).to.equal(1);
        expect(first.exports.dirname).to.equal(fixtureDir);
        // VS Code gives each extension its own API object, and a file outside any extension a
        // fallback one. The bundle must get the same object as this extension's own code.
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        expect(first.exports.vscodeApi).to.equal(require("vscode"));
        expect(first.saveCache).to.be.a("function");
        expect(cacheFiles()).to.be.empty;

        await first.saveCache!();
        expect(cacheFiles()).to.have.lengthOf(1);

        const second = loadBundle<FakeBundle>(createContext(), bundlePath);
        expect(getBundleLoadInfo()?.codeCache).to.equal("used");
        expect(second.exports.answer).to.equal(1);
        expect(second.saveCache).to.be.undefined;
    });

    test("does not use the cache of a different build, and removes it once a new one is saved", async () => {
        await loadBundle<FakeBundle>(createContext(), bundlePath).saveCache!();
        const [oldCache] = cacheFiles();

        writeBundle("module.exports.answer = 22;");
        const rebuilt = loadBundle<FakeBundle>(createContext(), bundlePath);

        expect(getBundleLoadInfo()?.codeCache).to.equal("created");
        expect(rebuilt.exports.answer).to.equal(22);

        await rebuilt.saveCache!();
        const files = cacheFiles();
        expect(files).to.have.lengthOf(1);
        expect(files[0]).to.not.equal(oldCache);
    });

    test("compiles normally when the cache file is corrupt", async () => {
        await loadBundle<FakeBundle>(createContext(), bundlePath).saveCache!();
        const [cacheFile] = cacheFiles();
        fs.writeFileSync(path.join(cacheDir, cacheFile), "not a V8 code cache");
        // New source with the same length and modified time: the loader picks the same cache
        // file, and V8 has to read it because it has not compiled this source before.
        const { mtime } = fs.statSync(bundlePath);
        writeBundle("module.exports.answer = 1;");
        fs.utimesSync(bundlePath, mtime, mtime);

        const loaded = loadBundle<FakeBundle>(createContext(), bundlePath);

        expect(getBundleLoadInfo()?.codeCache).to.equal("created");
        expect(loaded.exports.answer).to.equal(1);
        expect(loaded.saveCache).to.be.a("function");
    });

    test("uses a plain require outside production", () => {
        const loaded = loadBundle<FakeBundle>(
            createContext(vscode.ExtensionMode.Development),
            bundlePath,
        );

        expect(getBundleLoadInfo()).to.include({
            codeCache: "disabled",
            reason: "notProduction",
        });
        expect(loaded.exports.answer).to.equal(1);
        expect(loaded.saveCache).to.be.undefined;
    });

    test("supports dynamic import() in the bundle", async () => {
        const loaded = loadBundle<FakeBundle>(createContext(), bundlePath);

        expect(await loaded.exports.readFileType()).to.equal("function");
    });

    test("rethrows an error from the bundle's top-level code without running it a second time", () => {
        const counterKey = `mssqlBundleLoaderRuns${Date.now()}`;
        const globals = globalThis as Record<string, unknown>;
        writeBundle(
            `globalThis.${counterKey} = (globalThis.${counterKey} ?? 0) + 1; throw new Error("bundle failed");`,
        );

        try {
            expect(() => loadBundle<FakeBundle>(createContext(), bundlePath)).to.throw(
                "bundle failed",
            );
            expect(globals[counterKey]).to.equal(1);
        } finally {
            delete globals[counterKey];
        }
    });
});
