export const workspaceTargets = [
    {
        target: "extension-toolkit",
        kind: "package",
        aliases: ["extension-toolkit", "toolkit"],
        packageName: "extension-toolkit",
        directory: "packages/extension-toolkit",
        scripts: ["build", "watch", "test", "lint"],
    },
    {
        target: "sql-core",
        kind: "package",
        aliases: ["sql-core", "sqlcore"],
        packageName: "sql-core",
        directory: "packages/sql-core",
        scripts: ["build", "watch", "test", "lint"],
    },
    {
        target: "sql-apps",
        kind: "package",
        aliases: ["sql-apps", "sqlapps"],
        packageName: "sql-apps",
        directory: "packages/sql-apps",
        scripts: ["build", "watch", "test", "lint"],
    },
    {
        target: "mssql",
        kind: "extension",
        aliases: ["mssql"],
        packageName: "mssql",
        directory: "extensions/mssql",
        scripts: ["build", "watch", "test", "smoketest", "lint", "package"],
        supportsProdBuild: true,
        dependencies: {
            build: ["extension-toolkit", "sql-core", "sql-apps"],
            watch: ["extension-toolkit", "sql-core", "sql-apps"],
            lint: ["extension-toolkit", "sql-core", "sql-apps"],
            // The extension imports sql-core's and sql-apps' built output, so these build them first.
            test: [
                { target: "sql-core", action: "build" },
                { target: "sql-apps", action: "build" },
            ],
            smoketest: [
                { target: "sql-core", action: "build" },
                { target: "sql-apps", action: "build" },
            ],
            package: [
                { target: "sql-core", action: "build" },
                { target: "sql-apps", action: "build" },
            ],
        },
    },
    {
        target: "sql-database-projects",
        kind: "extension",
        aliases: ["sql-database-projects", "sqlproj"],
        packageName: "sql-database-projects-vscode",
        directory: "extensions/sql-database-projects",
        scripts: ["build", "watch", "lint", "package"],
    },
    {
        target: "data-workspace",
        kind: "extension",
        aliases: ["data-workspace", "dataworkspace"],
        packageName: "data-workspace-vscode",
        directory: "extensions/data-workspace",
        scripts: ["build", "watch", "lint", "package"],
    },
    {
        target: "database-management-keymap",
        kind: "extension",
        aliases: ["database-management-keymap", "keymap"],
        packageName: "mssql-database-management-keymap",
        directory: "extensions/database-management-keymap",
        scripts: ["package"],
    },
];

export const supportedActions = ["build", "watch", "test", "smoketest", "lint", "package"];
