import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { fileURLToPath } from "url";
import { defineConfig } from "@vscode/test-cli";
import { createMochaConfig, defaultCoverageConfig } from "../../scripts/vscode-test-config.mjs";

// TODO: Workaround for macOS CI EINVAL error — revert once the upstream VS Code issue is fixed.
// A recent VS Code build changed the socket filename format (e.g. "1.12-main.sock"), pushing the
// default .vscode-test/user-data/ path over macOS's hard 103-char Unix socket path limit.
// Tracked in: https://github.com/microsoft/vscode/issues/319752
// Use a short temp user-data-dir to avoid macOS's 103-char Unix socket path limit.
const tmpBaseDir = process.platform === "darwin" ? "/tmp" : os.tmpdir();

// No unit test uses AI features or these built-in extensions. Without them the test window
// starts faster and does less background work.
const settings = {
    "chat.disableAIFeatures": true,
    "workbench.startupEditor": "none",
    "workbench.enableExperiments": false,
    "extensions.autoCheckUpdates": false,
    "extensions.autoUpdate": false,
    "update.mode": "none",
    "telemetry.telemetryLevel": "off",
    "git.enabled": false,
};
const unusedBuiltInExtensions = [
    "GitHub.copilot-chat",
    "TypeScriptTeam.jsts-chat-features",
    "vscode.git",
    "vscode.git-base",
    "vscode.github",
    "vscode.merge-conflict",
    "vscode.debug-auto-launch",
];

const userDataDirs = [
    fs.mkdtempSync(path.join(tmpBaseDir, "vsc-mssql-")),
    fs.mkdtempSync(path.join(tmpBaseDir, "vsc-sqlproj-")),
];
for (const userDataDir of userDataDirs) {
    fs.mkdirSync(path.join(userDataDir, "User"));
    fs.writeFileSync(path.join(userDataDir, "User", "settings.json"), JSON.stringify(settings));
}
process.on("exit", () => {
    for (const userDataDir of userDataDirs) {
        fs.rmSync(userDataDir, { recursive: true, force: true });
    }
});

const launchArgs = (userDataDir) => [
    "--user-data-dir",
    userDataDir,
    ...unusedBuiltInExtensions.flatMap((id) => ["--disable-extension", id]),
];

// scripts/test.mjs can run several windows in parallel. Each writes its own JUnit file and, for
// sharded runs, records per-file times so that the next run balances the shards.
const shard = process.env.MSSQL_TEST_SHARD ? `-shard${process.env.MSSQL_TEST_SHARD}` : "";
const timingHook = process.env.MSSQL_TEST_TIMES
    ? { require: [fileURLToPath(new URL("./scripts/test-timing.cjs", import.meta.url))] }
    : {};

export default defineConfig({
    tests: [
        {
            label: "Unit Tests",
            files: ["out/test/unit/*.test.js", "out/test/unit/!(databaseProjects)/**/*.test.js"],
            version: "insiders",
            launchArgs: launchArgs(userDataDirs[0]),
            env: {
                VSCODE_LOG_LEVEL: "error",
            },
            mocha: createMochaConfig(
                {
                    ui: "tdd",
                    timeout: 30_000,
                    ...timingHook,
                },
                { junitFile: `test-reports/test-results-ext${shard}.xml` },
            ),
        },
        {
            label: "SQL Database Projects Unit Tests",
            // These tests activate MSSQL and SQL Tools Service, so keep them isolated from
            // unit tests that stub process-global VS Code APIs.
            files: "out/test/unit/databaseProjects/**/*.test.js",
            version: "insiders",
            launchArgs: launchArgs(userDataDirs[1]),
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
