import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { defineConfig } from "@vscode/test-cli";
import { createMochaConfig, defaultCoverageConfig } from "../../scripts/vscode-test-config.mjs";

// TODO: Workaround for macOS CI EINVAL error — revert once the upstream VS Code issue is fixed.
// A recent VS Code build changed the socket filename format (e.g. "1.12-main.sock"), pushing the
// default .vscode-test/user-data/ path over macOS's hard 103-char Unix socket path limit.
// Tracked in: https://github.com/microsoft/vscode/issues/319752
// Use a short temp user-data-dir to avoid macOS's 103-char Unix socket path limit.
const tmpBaseDir = process.platform === "darwin" ? "/tmp" : os.tmpdir();
const userDataDirs = [
    fs.mkdtempSync(path.join(tmpBaseDir, "vsc-mssql-")),
    fs.mkdtempSync(path.join(tmpBaseDir, "vsc-sqlproj-")),
];
// DIAGNOSTIC ONLY: keep user-data dirs so CI can collect extension and SQL Tools Service logs.
console.log(`[tar-v8-diag] test user-data dirs: ${userDataDirs.join(", ")}`);

export default defineConfig({
    tests: [
        {
            label: "Unit Tests",
            files: ["out/test/unit/*.test.js", "out/test/unit/!(databaseProjects)/**/*.test.js"],
            version: "insiders",
            launchArgs: ["--user-data-dir", userDataDirs[0]],
            env: {
                VSCODE_LOG_LEVEL: "error",
            },
            mocha: createMochaConfig({
                ui: "tdd",
                timeout: 30_000,
            }),
        },
        {
            label: "SQL Database Projects Unit Tests",
            // These tests activate MSSQL and SQL Tools Service, so keep them isolated from
            // unit tests that stub process-global VS Code APIs.
            files: "out/test/unit/databaseProjects/**/*.test.js",
            version: "insiders",
            launchArgs: ["--user-data-dir", userDataDirs[1], "--log", "ms-mssql.mssql:trace"],
            env: {
                VSCODE_LOG_LEVEL: "error",
            },
            mocha: createMochaConfig(
                {
                    ui: "tdd",
                    timeout: 30_000,
                },
                { junitFile: "test-reports/test-results-sql-projects.xml" },
            ),
        },
        // {
        //     label: "Activation Tests",
        //     files: "out/test/activation/**/*.test.js",
        //     version: "insiders",
        //     installExtensions: ["ms-dotnettools.vscode-dotnet-runtime"],
        //     launchArgs: ["--user-data-dir", userDataDir],
        //     env: {
        //         VSCODE_LOG_LEVEL: "error",
        //     },
        //     mocha: createMochaConfig({
        //         ui: "tdd",
        //         timeout: 30_000,
        //     }),
        // },
    ],
    coverage: defaultCoverageConfig,
});
