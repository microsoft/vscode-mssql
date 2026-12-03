/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

const fs = require("fs").promises;
const path = require("path");
function preloadManifestPlugin() {
    return {
        name: "webview-preload-manifest",
        setup(build) {
            build.onEnd(async (result) => {
                if (result.errors.length > 0 || !result.metafile) {
                    return;
                }
                const outputs = result.metafile.outputs;
                const manifest = {};
                for (const [file, output] of Object.entries(outputs)) {
                    if (!output.entryPoint || !file.endsWith(".js")) {
                        continue;
                    }
                    const seen = new Set();
                    const visit = (current) => {
                        if (seen.has(current) || !outputs[current]) {
                            return;
                        }
                        seen.add(current);
                        for (const imported of outputs[current].imports ?? []) {
                            if (imported.kind === "import-statement") {
                                visit(imported.path);
                            }
                        }
                    };
                    visit(file);
                    seen.delete(file);
                    manifest[path.basename(file, ".js")] = [...seen].map((current) =>
                        path.basename(current),
                    );
                }
                await fs.writeFile("./dist/views/preload-manifest.json", JSON.stringify(manifest));
            });
        },
    };
}

const { createBrowserConfig, run } = require("../../../scripts/esbuild-utils");

// Build configuration
void run(
    ({ isProd }) =>
        createBrowserConfig({
            entryPoints: {
                addFirewallRule: "src/webviews/pages/AddFirewallRule/index.tsx",
                backupDatabaseDialog:
                    "src/webviews/pages/ObjectManagement/BackupDatabase/backupDatabaseIndex.tsx",
                restoreDatabaseDialog:
                    "src/webviews/pages/ObjectManagement/RestoreDatabase/restoreDatabaseIndex.tsx",
                connectionDialog: "src/webviews/pages/ConnectionDialog/index.tsx",
                connectionGroup: "src/webviews/pages/ConnectionGroup/index.tsx",
                debugConsole: "src/webviews/pages/DebugConsole/index.tsx",
                DacpacDialog: "src/webviews/pages/DacpacDialog/index.tsx",
                deployment: "src/webviews/pages/Deployment/index.tsx",
                executionPlan: "src/webviews/pages/ExecutionPlan/index.tsx",
                executionPlanComparison: "src/webviews/pages/ExecutionPlan/comparison/index.tsx",
                flatFileImport: "src/webviews/pages/FlatFileImport/index.tsx",
                tableDesigner: "src/webviews/pages/TableDesigner/index.tsx",
                objectExplorerFilter: "src/webviews/pages/ObjectExplorerFilter/index.tsx",
                queryStudio: "src/webviews/pages/QueryStudio/index.tsx",
                queryResultsSnapshot: "src/webviews/pages/QueryResultsSnapshot/index.tsx",
                editorWorker: "monaco-editor/esm/vs/editor/editor.worker.js",
                queryResult: "src/webviews/pages/QueryResult/index.tsx",
                userSurvey: "src/webviews/pages/UserSurvey/index.tsx",
                schemaDesigner: "src/webviews/pages/SchemaDesigner/index.tsx",
                schemaCompare: "src/webviews/pages/SchemaCompare/index.tsx",
                changePassword: "src/webviews/pages/ChangePassword/index.tsx",
                createDatabaseDialog: "src/webviews/pages/ObjectManagement/createDatabaseIndex.tsx",
                dropDatabaseDialog: "src/webviews/pages/ObjectManagement/dropDatabaseIndex.tsx",
                renameDatabaseDialog: "src/webviews/pages/ObjectManagement/renameDatabaseIndex.tsx",
                publishProject: "src/webviews/pages/PublishProject/index.tsx",
                codeAnalysis: "src/webviews/pages/CodeAnalysis/index.tsx",
                tableExplorer: "src/webviews/pages/TableExplorer/index.tsx",
                searchDatabase: "src/webviews/pages/SearchDatabase/index.tsx",
                performanceDashboard: "src/webviews/pages/PerformanceDashboard/index.tsx",
                sqlAppsHome: "src/webviews/pages/SqlAppsHome/index.tsx",
                sqlAppBuild: "src/webviews/pages/SqlAppBuild/index.tsx",
                changelog: "src/webviews/pages/Changelog/index.tsx",
                overview: "src/webviews/pages/Overview/index.tsx",
                profiler: "src/webviews/pages/Profiler/index.tsx",
                azureDataStudioMigration: "src/webviews/pages/AzureDataStudioMigration/index.tsx",
                shortcutsConfiguration: "src/webviews/pages/ShortcutsConfiguration/index.tsx",
            },
            loader: {
                ".tsx": "tsx",
                ".ts": "ts",
                ".css": "css",
                ".svg": "file",
                ".js": "js",
                ".png": "file",
                ".gif": "file",
                ".webp": "file",
                ".ttf": "file",
            },
            metafile: true,
            plugins: [preloadManifestPlugin()],
            minify: isProd,
            outdir: "dist/views",
            sourcemap: isProd ? false : "linked",
            splitting: true,
            tsconfig: "./tsconfig.webviews.json",
        }),
    "webviews",
);
