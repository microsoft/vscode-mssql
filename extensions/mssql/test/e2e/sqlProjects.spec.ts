/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { randomUUID } from "crypto";
import * as fs from "fs";
import * as path from "path";
import { Page } from "@playwright/test";
import { test, expect } from "./baseFixtures";
import { QuickInput } from "./pageObjects/quickInput";
import { getSeededLaunchConfig } from "./utils/seededConnection";
import { dropDatabaseIfExists, querySingleValue, uniqueDatabaseName } from "./utils/sqlClient";
import {
    acceptSimpleDialogPath,
    addItemFromTree,
    addTemplateItemFromTree,
    answerModalDialog,
    buildProjectFromTree,
    choosePublishTarget,
    clearNotifications,
    closeAllEditors,
    createNewProject,
    expandProjectTreeItem,
    expectFileNotToContain,
    expectFileToContain,
    expectProjectContextMenuItem,
    generatePublishScript,
    getDacpacPath,
    getLabelOnlyTreeItem,
    getProjectsPane,
    getProjectTreeItem,
    getPublishSqlCmdValue,
    getQuickInputBox,
    getSqlProjectSettings,
    getTaskTerminal,
    killAllTerminals,
    openExistingProject,
    openProjectsView,
    openPublishDialog,
    readText,
    removeDir,
    reserveTempDir,
    revealProjectTreeItem,
    runProjectContextAction,
    SQL_PROJECT_FIXTURES,
    sqlCmdVariablePattern,
    sqlprojPath,
    submitInputBox,
    waitForFile,
    waitForFileToBeRemoved,
    waitForNotification,
    waitForProjectFile,
    waitForQuickInputTitle,
    writeLegacyProject,
} from "./utils/sqlProjectHelpers";
import { testCases } from "./utils/testCases";
import { useSharedVsCodeLifecycle } from "./utils/testLifecycle";
import { getModifierKey } from "./utils/testHelpers";
import { Tag } from "./utils/tags";

const SDK_PATTERN = /Microsoft\.Build\.Sql/;

type ProjectStyle = { name: "Legacy" | "Sdk"; sdkStyle: boolean };
const PROJECT_STYLES: ProjectStyle[] = [
    { name: "Legacy", sdkStyle: false },
    { name: "Sdk", sdkStyle: true },
];

/**
 * SQL Database Projects: new project templates, build and publish of project items, SQLCMD
 * variables, and the build tasks the extension contributes. One VS Code instance is opened on a
 * temporary folder that is also the default project save location, so every project created here
 * lands inside the workspace and shares its .vscode/tasks.json.
 */
test.describe("SQL Database Projects", () => {
    const workspaceDir = reserveTempDir("sqlproj");
    const databasesToDrop: string[] = [];

    // Declared before the lifecycle hooks so the folder exists when VS Code opens it.
    test.beforeAll(() => {
        fs.mkdirSync(workspaceDir, { recursive: true });
    });

    const getContext = useSharedVsCodeLifecycle({
        launchOptions: {
            initialConfig: getSeededLaunchConfig(getSqlProjectSettings(workspaceDir)),
            extraLaunchArgs: [workspaceDir],
        },
        afterLaunch: async ({ page }) => {
            await openProjectsView(page);
        },
        afterEach: async ({ page }) => {
            await new QuickInput(page).close();
        },
        beforeClose: async ({ page }) => {
            await killAllTerminals(page);
        },
    });

    test.afterAll(async () => {
        for (const database of databasesToDrop) {
            await dropDatabaseIfExists(database);
        }
        removeDir(workspaceDir);
    });

    /** Creates a project unless an earlier test in this instance already did. */
    async function ensureProject(
        name: string,
        options: Parameters<typeof newProject>[1],
    ): Promise<string> {
        const projectFile = path.join(workspaceDir, name, `${name}.sqlproj`);
        if (!fs.existsSync(projectFile)) {
            await newProject(name, options);
        }
        return projectFile;
    }

    async function newProject(
        name: string,
        options: {
            sdkStyle: boolean;
            targetPlatform?: string;
            projectType?: "SQL Server Database" | "Azure SQL Database";
            configureDefaultBuild?: boolean;
        },
    ) {
        const { page } = getContext();
        return createNewProject(page, {
            name,
            location: workspaceDir,
            projectType: options.projectType,
            targetPlatform: options.targetPlatform ?? "SQL Server 2025",
            sdkStyle: options.sdkStyle,
            configureDefaultBuild: options.configureDefaultBuild ?? false,
        });
    }

    function readTasksJson(): { tasks: { label: string; group?: { isDefault?: boolean } }[] } {
        return JSON.parse(readText(path.join(workspaceDir, ".vscode", "tasks.json")));
    }

    test.describe("New project templates", () => {
        const templates = [
            {
                projectType: "SQL Server Database" as const,
                defaultPlatform: "SQL Server 2025",
                styles: [
                    { sdkStyle: false, platform: "SQL Server 2022", dsp: "Sql160" },
                    { sdkStyle: true, platform: "SQL Server 2019", dsp: "Sql150" },
                ],
            },
            {
                projectType: "Azure SQL Database" as const,
                defaultPlatform: "Azure SQL Database",
                styles: [
                    { sdkStyle: false, platform: "SQL Server 2017", dsp: "Sql140" },
                    { sdkStyle: true, platform: "SQL Server 2016", dsp: "Sql130" },
                ],
            },
        ];

        for (const template of templates) {
            for (const style of template.styles) {
                const styleName = style.sdkStyle ? "SDK-style" : "legacy";
                test(
                    `${template.projectType} template creates ${style.sdkStyle ? "an" : "a"} ${styleName} project for ${style.platform} that builds`,
                    testCases(5878855),
                    async () => {
                        const { page } = getContext();
                        const name = `Tpl${template.projectType.split(" ")[0]}${style.sdkStyle ? "Sdk" : "Legacy"}`;
                        const { projectFile, rows } = await newProject(name, {
                            projectType: template.projectType,
                            targetPlatform: style.platform,
                            sdkStyle: style.sdkStyle,
                        });

                        // The template's default platform is offered first, and a different one was chosen.
                        expect(rows.targetPlatforms[0]).toBe(template.defaultPlatform);
                        expect(style.platform).not.toBe(template.defaultPlatform);

                        const sqlproj = readText(projectFile);
                        expect(sqlproj).toContain(
                            `Microsoft.Data.Tools.Schema.Sql.${style.dsp}DatabaseSchemaProvider`,
                        );
                        if (style.sdkStyle) {
                            expect(sqlproj).toMatch(SDK_PATTERN);
                        } else {
                            expect(sqlproj).not.toMatch(SDK_PATTERN);
                        }

                        await buildProjectFromTree(page, projectFile);
                    },
                );
            }
        }
    });

    test.describe("Build tasks", () => {
        const defaultProject = "BuildTaskDefault";
        const otherProject = "BuildTaskOther";

        test(
            "new project asks whether to configure the default build and writes tasks.json",
            testCases(5878860),
            async () => {
                const yes = await newProject(defaultProject, {
                    sdkStyle: false,
                    configureDefaultBuild: true,
                });
                expect(yes.rows.defaultBuildOptions).toEqual(["Yes", "No"]);
                const no = await newProject(otherProject, {
                    sdkStyle: false,
                    configureDefaultBuild: false,
                });
                expect(no.rows.defaultBuildOptions).toEqual(["Yes", "No"]);

                const tasks = readTasksJson().tasks;
                const taskFor = (project: string) =>
                    tasks.find((task) => task.label === `sqlproj: Build ${project}`);
                expect(taskFor(defaultProject)?.group?.isDefault).toBe(true);
                expect(taskFor(otherProject)?.group?.isDefault).toBe(false);
            },
        );

        test(
            "the build keyboard shortcut runs the default build task in a terminal",
            testCases(5878860),
            async () => {
                const { page } = getContext();
                const dacpac = getDacpacPath(
                    await ensureProject(defaultProject, {
                        sdkStyle: false,
                        configureDefaultBuild: true,
                    }),
                );
                await killAllTerminals(page);
                fs.rmSync(dacpac, { force: true });

                await getProjectTreeItem(page, defaultProject).click();
                await page.keyboard.press(`${getModifierKey()}+Shift+B`);

                await expect(
                    getTaskTerminal(page, `sqlproj: Build ${defaultProject}`),
                ).toBeAttached({
                    timeout: 60 * 1000,
                });
                await waitForFile(dacpac, 3 * 60 * 1000);
            },
        );

        test(
            "Build and Build With Code Analysis run in a terminal",
            testCases(5878860),
            async () => {
                const { page } = getContext();
                const projectFile = await ensureProject(otherProject, { sdkStyle: false });
                const projectDir = path.dirname(projectFile);
                const projectNode = getProjectTreeItem(page, otherProject);

                // SELECT * in a procedure violates code analysis rule SR0001, which only a build with
                // code analysis reports.
                await addItemFromTree(page, projectNode, "Add Table", "Widgets");
                await addItemFromTree(page, projectNode, "Add Stored Procedure", "GetWidgets");
                const procedure = await waitForProjectFile(projectDir, "GetWidgets.sql");
                fs.writeFileSync(
                    procedure,
                    "CREATE PROCEDURE [dbo].[GetWidgets]\nAS\n  SELECT * FROM [dbo].[Widgets]\n",
                );
                await closeAllEditors(page);

                await killAllTerminals(page);
                await buildProjectFromTree(page, projectFile, "Build");
                await expect(getTaskTerminal(page, "Build")).toBeAttached();
                await showProblems(page);
                await expect(getSelectStarProblem(page)).toHaveCount(0);

                await killAllTerminals(page);
                await buildProjectFromTree(page, projectFile, "Build With Code Analysis");
                await expect(getTaskTerminal(page, "Build with Code Analysis")).toBeAttached();
                await showProblems(page);
                await expect(getSelectStarProblem(page).first()).toBeVisible({
                    timeout: 60 * 1000,
                });
            },
        );

        test(
            "Run Task lists Build and Build with Code Analysis for every project",
            testCases(5878860),
            async () => {
                const { page } = getContext();
                const quickInput = new QuickInput(page);
                await ensureProject(otherProject, { sdkStyle: false });
                await killAllTerminals(page);
                await quickInput.runCommand("Tasks: Run Task", "Tasks: Run Task");
                await quickInput.pick("sqlproj-build", 60 * 1000);

                const projects = fs
                    .readdirSync(workspaceDir)
                    .filter((entry) =>
                        fs.existsSync(path.join(workspaceDir, entry, `${entry}.sqlproj`)),
                    );
                expect(projects).toContain(otherProject);
                const taskOption = (label: string) =>
                    quickInput.widget.getByRole("option", {
                        name: new RegExp(`^sqlproj-build: ${label}`),
                    });
                // Filter per project; the list is virtualized, so unfiltered rows may not render.
                for (const project of projects) {
                    await getQuickInputBox(page).fill(`${project}.sqlproj`);
                    await expect(taskOption(`${project}\\.sqlproj - Build\\b`)).toHaveCount(2);
                    await expect(
                        taskOption(`${project}\\.sqlproj - Build with Code Analysis`),
                    ).toHaveCount(1);
                }

                const dacpac = getDacpacPath(
                    path.join(workspaceDir, otherProject, `${otherProject}.sqlproj`),
                );
                fs.rmSync(dacpac, { force: true });
                await getQuickInputBox(page).fill(`${otherProject}.sqlproj - Build`);
                await taskOption(`${otherProject}\\.sqlproj - Build(?! with)`).click();
                await expect(getTaskTerminal(page, `${otherProject}.sqlproj - Build`)).toBeAttached(
                    {
                        timeout: 60 * 1000,
                    },
                );
                await waitForFile(dacpac, 3 * 60 * 1000);
            },
        );
    });

    test.describe("SQLCMD variables", () => {
        for (const style of PROJECT_STYLES) {
            test(
                `${style.name}: add, edit, publish and delete a SQLCMD variable`,
                testCases(5878857),
                async () => {
                    const { page } = getContext();
                    const projectName = `SqlCmd${style.name}`;
                    const variable = `${style.name}Var`;
                    const { projectFile } = await newProject(projectName, {
                        sdkStyle: style.sdkStyle,
                    });
                    expect(SDK_PATTERN.test(readText(projectFile))).toBe(style.sdkStyle);

                    const variablesNode = getProjectTreeItem(
                        page,
                        `${projectName}/SQLCMD Variables`,
                    );
                    await runProjectContextAction(page, variablesNode, "Add SQLCMD Variable");
                    await waitForQuickInputTitle(page, "Enter new SQLCMD Variable name");
                    await submitInputBox(page, variable);
                    await waitForQuickInputTitle(page, `Enter default value for SQLCMD variable`);
                    await submitInputBox(page, "InitialValue");

                    const variableNode = await revealProjectTreeItem(
                        page,
                        projectName,
                        `SQLCMD Variables/${variable}`,
                    );
                    await expectFileToContain(
                        projectFile,
                        sqlCmdVariablePattern(variable, "InitialValue"),
                    );

                    await runProjectContextAction(page, variableNode, "Edit");
                    await waitForQuickInputTitle(page, `Enter new default value for variable`);
                    await expect(getQuickInputBox(page)).toHaveValue("InitialValue");
                    await submitInputBox(page, "UpdatedValue");
                    await expectFileToContain(
                        projectFile,
                        sqlCmdVariablePattern(variable, "UpdatedValue"),
                    );

                    const publishDialog = await openPublishDialog(page, projectName);
                    await expect(getPublishSqlCmdValue(publishDialog, variable)).toHaveValue(
                        "UpdatedValue",
                    );
                    await closeAllEditors(page);

                    await runProjectContextAction(page, variableNode, "Delete");
                    await answerModalDialog(
                        page,
                        "Yes",
                        `Are you sure you want to delete the SQLCMD Variable '${variable}'?`,
                    );
                    await expectFileNotToContain(projectFile, `Include="${variable}"`);
                    await expect(variableNode).toHaveCount(0);
                },
            );
        }
    });

    test.describe("Build and publish", () => {
        for (const style of PROJECT_STYLES) {
            const projectName = `Items${style.name}`;
            const projectDir = path.join(workspaceDir, projectName);
            const projectFile = path.join(projectDir, `${projectName}.sqlproj`);

            test(
                `${style.name}: add tables, views, procedures, scripts, folders and deployment scripts, then build`,
                { ...testCases(5878849), tag: Tag.pullRequest },
                async () => {
                    const { page } = getContext();
                    await newProject(projectName, { sdkStyle: style.sdkStyle });
                    const projectNode = getProjectTreeItem(page, projectName);

                    await addItemFromTree(page, projectNode, "Add Table", "Customers");
                    await addItemFromTree(page, projectNode, "Add View", "CustomerNames");
                    await addItemFromTree(
                        page,
                        projectNode,
                        "Add Stored Procedure",
                        "GetCustomers",
                    );
                    await addItemFromTree(page, projectNode, "Add Script", "Notes");
                    await addItemFromTree(
                        page,
                        projectNode,
                        "Add Pre-Deployment Script",
                        "PreDeploy",
                    );
                    await addItemFromTree(
                        page,
                        projectNode,
                        "Add Post-Deployment Script",
                        "PostDeploy",
                    );

                    // Nested folders with build items of their own.
                    await addItemFromTree(page, projectNode, "Add Folder", "Sales");
                    const salesNode = getProjectTreeItem(page, `${projectName}/Sales`);
                    await addItemFromTree(page, salesNode, "Add Folder", "Archive");
                    await addItemFromTree(page, salesNode, "Add Folder", "Reports");
                    await addItemFromTree(
                        page,
                        await revealProjectTreeItem(page, projectName, "Sales/Archive"),
                        "Add Table",
                        "Orders",
                    );
                    await addItemFromTree(
                        page,
                        await revealProjectTreeItem(page, projectName, "Sales/Reports"),
                        "Add Table",
                        "Summary",
                    );

                    const expectedFiles = [
                        "dbo/Tables/Customers.sql",
                        "dbo/Views/CustomerNames.sql",
                        "dbo/StoredProcedures/GetCustomers.sql",
                        "Notes.sql",
                        "PreDeploy.sql",
                        "PostDeploy.sql",
                        "Sales/Archive/Orders.sql",
                        "Sales/Reports/Summary.sql",
                    ];
                    for (const file of expectedFiles) {
                        await waitForFile(path.join(projectDir, file));
                    }

                    // The view template selects from a placeholder table, so point it at a real one.
                    fs.writeFileSync(
                        path.join(projectDir, "dbo", "Views", "CustomerNames.sql"),
                        "CREATE VIEW [dbo].[CustomerNames]\n  AS SELECT [Id] FROM [dbo].[Customers]\n",
                    );
                    fs.writeFileSync(
                        path.join(projectDir, "PreDeploy.sql"),
                        "PRINT N'E2E pre-deployment script';\n",
                    );
                    fs.writeFileSync(
                        path.join(projectDir, "PostDeploy.sql"),
                        "INSERT INTO [dbo].[Customers] ([Id]) VALUES (42);\n",
                    );
                    await closeAllEditors(page);

                    const sqlproj = readText(projectFile);
                    expect(sqlproj).toMatch(/<PreDeploy Include="PreDeploy\.sql"/);
                    expect(sqlproj).toMatch(/<PostDeploy Include="PostDeploy\.sql"/);
                    if (!style.sdkStyle) {
                        for (const file of expectedFiles.filter((f) => !f.endsWith("Deploy.sql"))) {
                            expect(sqlproj).toMatch(sqlprojPath(file));
                        }
                        expect(sqlproj).toMatch(sqlprojPath("Sales/Archive"));
                    }
                    await revealProjectTreeItem(page, projectName, "dbo/Tables/Customers.sql");
                    await revealProjectTreeItem(page, projectName, "Sales/Archive/Orders.sql");

                    await buildProjectFromTree(page, projectFile);
                },
            );

            test(
                `${style.name}: add existing SQL and non-SQL files, then build`,
                testCases(5878849),
                async () => {
                    const { page } = getContext();
                    const extraDir = path.join(projectDir, "Extra");
                    fs.mkdirSync(extraDir, { recursive: true });
                    const existingSql = path.join(extraDir, "ExistingThing.sql");
                    const existingText = path.join(extraDir, "notes.txt");
                    fs.writeFileSync(
                        existingSql,
                        "CREATE TABLE [dbo].[ExistingThing]\n(\n  [Id] INT NOT NULL PRIMARY KEY\n)\n",
                    );
                    fs.writeFileSync(existingText, "Not part of the build.\n");

                    const projectNode = getProjectTreeItem(page, projectName);
                    for (const file of [existingSql, existingText]) {
                        await runProjectContextAction(page, projectNode, "Add Existing Item...");
                        await acceptSimpleDialogPath(page, file);
                    }

                    await expectFileToContain(projectFile, /<None Include="Extra\\notes\.txt"/);
                    if (!style.sdkStyle) {
                        await expectFileToContain(
                            projectFile,
                            sqlprojPath("Extra/ExistingThing.sql"),
                        );
                    }
                    await revealProjectTreeItem(page, projectName, "Extra/ExistingThing.sql");
                    await revealProjectTreeItem(page, projectName, "Extra/notes.txt");

                    await buildProjectFromTree(page, projectFile);
                },
            );

            test(
                `${style.name}: exclude and delete files and nested folders, then build`,
                testCases(5878849),
                async () => {
                    const { page } = getContext();
                    // Exclude a file: it leaves the project but stays on disk.
                    const viewFile = path.join(projectDir, "dbo", "Views", "CustomerNames.sql");
                    await runProjectContextAction(
                        page,
                        await revealProjectTreeItem(
                            page,
                            projectName,
                            "dbo/Views/CustomerNames.sql",
                        ),
                        "Exclude from project",
                    );
                    await expect(
                        getProjectTreeItem(page, `${projectName}/dbo/Views/CustomerNames.sql`),
                    ).toHaveCount(0);
                    expect(fs.existsSync(viewFile)).toBe(true);

                    // Exclude a nested folder.
                    await runProjectContextAction(
                        page,
                        await revealProjectTreeItem(page, projectName, "Sales/Reports"),
                        "Exclude from project",
                    );
                    await expect(
                        getProjectTreeItem(page, `${projectName}/Sales/Reports`),
                    ).toHaveCount(0);
                    expect(
                        fs.existsSync(path.join(projectDir, "Sales", "Reports", "Summary.sql")),
                    ).toBe(true);

                    // Delete a file: it is removed from disk.
                    await runProjectContextAction(
                        page,
                        await revealProjectTreeItem(
                            page,
                            projectName,
                            "dbo/StoredProcedures/GetCustomers.sql",
                        ),
                        "Delete",
                    );
                    await answerModalDialog(
                        page,
                        "Yes",
                        "Are you sure you want to delete GetCustomers.sql?",
                    );
                    await waitForFileToBeRemoved(
                        path.join(projectDir, "dbo", "StoredProcedures", "GetCustomers.sql"),
                    );

                    // Delete a nested build item, then the folder that contains it.
                    await runProjectContextAction(
                        page,
                        await revealProjectTreeItem(page, projectName, "Sales/Archive/Orders.sql"),
                        "Delete",
                    );
                    await answerModalDialog(
                        page,
                        "Yes",
                        "Are you sure you want to delete Orders.sql?",
                    );
                    await waitForFileToBeRemoved(
                        path.join(projectDir, "Sales", "Archive", "Orders.sql"),
                    );

                    await runProjectContextAction(
                        page,
                        await revealProjectTreeItem(page, projectName, "Sales"),
                        "Delete",
                    );
                    await answerModalDialog(page, "Yes", "and all of its contents?");
                    await waitForFileToBeRemoved(path.join(projectDir, "Sales"));

                    const sqlproj = readText(projectFile);
                    expect(sqlproj).not.toMatch(
                        sqlprojPath("dbo/StoredProcedures/GetCustomers.sql"),
                    );
                    expect(sqlproj).not.toMatch(sqlprojPath("Sales/Archive/Orders.sql"));
                    if (!style.sdkStyle) {
                        expect(sqlproj).not.toMatch(sqlprojPath("dbo/Views/CustomerNames.sql"));
                    }

                    await buildProjectFromTree(page, projectFile);
                },
            );

            test(
                `${style.name}: generate a deployment script and publish to a new database`,
                testCases(5878849),
                async () => {
                    const { page } = getContext();
                    const databaseName = uniqueDatabaseName(`SqlProj${style.name}`);
                    databasesToDrop.push(databaseName);
                    await closeAllEditors(page);

                    let dialog = await openPublishDialog(page, projectName);
                    await choosePublishTarget(dialog, databaseName);
                    const script = await generatePublishScript(
                        page,
                        dialog,
                        path.join(workspaceDir, `${projectName}-deploy.sql`),
                    );
                    expect(script).toContain(`:setvar DatabaseName "${databaseName}"`);
                    expect(script).toMatch(/CREATE TABLE \[dbo\]\.\[Customers\]/);
                    expect(script).toMatch(/CREATE TABLE \[dbo\]\.\[ExistingThing\]/);
                    expect(script).toContain("E2E pre-deployment script");
                    expect(script).toMatch(
                        /INSERT INTO \[dbo\]\.\[Customers\] \(\[Id\]\) VALUES \(42\)/,
                    );
                    // Excluded and deleted items are not deployed.
                    expect(script).not.toMatch(
                        /\[CustomerNames\]|\[GetCustomers\]|\[Orders\]|\[Summary\]/,
                    );
                    await closeAllEditors(page);

                    dialog = await openPublishDialog(page, projectName);
                    await choosePublishTarget(dialog, databaseName);
                    await dialog.getByRole("button", { name: "Publish", exact: true }).click();

                    await expect
                        .poll(
                            async () =>
                                querySingleValue<number>(
                                    `SELECT COUNT(*) FROM sys.databases WHERE name = N'${databaseName}'`,
                                ),
                            { timeout: 3 * 60 * 1000 },
                        )
                        .toBe(1);
                    // The post-deployment script runs last, so its row proves the whole deployment ran.
                    await expect
                        .poll(
                            async () =>
                                querySingleValue<number>(
                                    "SELECT COUNT(*) FROM dbo.Customers WHERE Id = 42",
                                    databaseName,
                                ).catch(() => 0),
                            { timeout: 3 * 60 * 1000 },
                        )
                        .toBe(1);
                    expect(
                        await querySingleValue<number>(
                            "SELECT COUNT(*) FROM sys.tables WHERE name = N'ExistingThing'",
                            databaseName,
                        ),
                    ).toBe(1);
                    expect(
                        await querySingleValue<number>(
                            "SELECT COUNT(*) FROM sys.views WHERE name = N'CustomerNames'",
                            databaseName,
                        ),
                    ).toBe(0);
                },
            );

            test(
                `${style.name}: open an existing project and build it`,
                testCases(5878849),
                async () => {
                    const { page } = getContext();
                    const existingName = `Existing${style.name}`;
                    const existingDir = path.join(workspaceDir, existingName);
                    fs.cpSync(path.join(SQL_PROJECT_FIXTURES, existingName), existingDir, {
                        recursive: true,
                    });
                    const existingFile = path.join(existingDir, `${existingName}.sqlproj`);

                    await openExistingProject(page, existingFile);

                    await revealProjectTreeItem(page, existingName, "dbo/Tables/Inventory.sql");
                    await buildProjectFromTree(page, existingFile);
                },
            );
        }
    });

    /**
     * Projects with every kind of content are written to disk and opened, then changed through
     * the Database Projects tree. Results are checked in the tree and on disk, not in the .sqlproj.
     */
    test.describe("Project contents", () => {
        const legacyName = "ContentsLegacy";
        const sdkName = "ContentsSdk";
        const referencedName = "ContentsRef";
        const remoteName = "ContentsRemote";
        const legacyDir = path.join(workspaceDir, legacyName);
        const sdkDir = path.join(workspaceDir, sdkName);

        /** Writes and opens the projects, unless an earlier test in this instance already did. */
        async function openContentsProjects(): Promise<void> {
            const { page } = getContext();
            if (fs.existsSync(legacyDir)) {
                return;
            }
            writeLegacyProject(workspaceDir, referencedName);
            writeLegacyProject(workspaceDir, remoteName);
            writeLegacyContentsProject(workspaceDir, legacyName, referencedName);
            writeSdkContentsProject(workspaceDir, sdkName);
            for (const name of [legacyName, sdkName, remoteName]) {
                await openExistingProject(page, path.join(workspaceDir, name, `${name}.sqlproj`));
                await expect(getProjectTreeItem(page, name)).toBeVisible({ timeout: 60 * 1000 });
            }
        }

        /** Runs "Exclude from project" on a node and checks it left the tree but not the disk. */
        async function excludeFromTree(projectName: string, relativePath: string) {
            const { page } = getContext();
            await runProjectContextAction(
                page,
                await revealProjectTreeItem(page, projectName, relativePath),
                "Exclude from project",
            );
            await expect(getProjectTreeItem(page, `${projectName}/${relativePath}`)).toHaveCount(0);
            expect(
                fs.existsSync(path.join(workspaceDir, projectName, ...relativePath.split("/"))),
            ).toBe(true);
        }

        /** Starts "Add Database Reference" on a project and picks the reference type. */
        async function startAddReference(projectName: string, type: string): Promise<QuickInput> {
            const { page } = getContext();
            const quickInput = new QuickInput(page);
            await runProjectContextAction(
                page,
                await revealProjectTreeItem(page, projectName, "Database References"),
                "Add Database Reference",
                quickInput.widget,
            );
            await waitForQuickInputTitle(page, "Referenced Database type");
            await quickInput.pick(type);
            return quickInput;
        }

        /**
         * Answers the database and server prompts of a reference on a different server, then
         * the suppress-errors prompt. The database name defaults to the variable's name.
         */
        async function answerDifferentServerPrompts(
            quickInput: QuickInput,
            databaseVariable: string,
            serverVariable: string,
            names: { database?: string; server?: string } = {},
        ): Promise<void> {
            const { page } = getContext();
            await waitForQuickInputTitle(page, "Database name");
            await submitInputBox(page, names.database ?? databaseVariable);
            await waitForQuickInputTitle(page, "Database variable");
            await submitInputBox(page, databaseVariable);
            await waitForQuickInputTitle(page, "Server name");
            await submitInputBox(page, names.server ?? "RemoteServer");
            await waitForQuickInputTitle(page, "Server variable");
            await submitInputBox(page, serverVariable);
            await waitForQuickInputTitle(page, "Suppress errors");
            await quickInput.pick("No (default)");
        }

        /** Path of the placeholder dacpac the legacy project references on a different server. */
        const remoteDacpac = path.join(workspaceDir, "RemoteLib", "RemoteLib.dacpac");

        /** Adds a reference to the RemoteLib dacpac in a database on a different server. */
        async function addRemoteDacpacReference(names?: {
            database?: string;
            server?: string;
        }): Promise<void> {
            const { page } = getContext();
            // Adding a reference only records the dacpac's path, so any file will do.
            if (!fs.existsSync(remoteDacpac)) {
                fs.mkdirSync(path.dirname(remoteDacpac), { recursive: true });
                fs.writeFileSync(remoteDacpac, "");
            }
            const quickInput = await startAddReference(
                legacyName,
                "Data-tier application (.dacpac)",
            );
            await waitForQuickInputTitle(page, "Location");
            await quickInput.pick("Different database, different server");
            await waitForQuickInputTitle(page, "Select .dacpac");
            await quickInput.pick("Browse...");
            await acceptSimpleDialogPath(page, remoteDacpac);
            await answerDifferentServerPrompts(quickInput, "RemoteLibDb", "RemoteLibServer", names);
        }

        /** Checks a SQLCMD variable's default value through its Edit prompt, then cancels it. */
        async function expectSqlCmdVariableValue(
            projectName: string,
            variable: string,
            value: string,
        ): Promise<void> {
            const { page } = getContext();
            await runProjectContextAction(
                page,
                await revealProjectTreeItem(page, projectName, `SQLCMD Variables/${variable}`),
                "Edit",
            );
            await waitForQuickInputTitle(page, "Enter new default value for variable");
            await expect(getQuickInputBox(page)).toHaveValue(value);
            await new QuickInput(page).close();
        }

        test(
            "Legacy: an opened project shows its folders, scripts, deployment scripts, None items, publish profiles, SQLCMD variables and references",
            testCases(5878849),
            async () => {
                const { page } = getContext();
                await openContentsProjects();

                for (const item of [
                    "Tables/Users.sql",
                    "Tables/Action History.sql",
                    "Views/Maintenance/Database Performance.sql",
                    "Views/User/Profile.sql",
                    "StreamingJob.sql",
                    "Script.PreDeployment1.sql",
                    "Script.PostDeployment1.sql",
                    "Script.PreDeployment2.sql",
                    "Tables/Script.PostDeployment1.sql",
                    `${legacyName}_1.publish.xml`,
                    `${legacyName}_2.publish.xml`,
                    "SQLCMD Variables/ProdDatabaseName",
                    "SQLCMD Variables/BackupDatabaseName",
                    `Database References/${referencedName}`,
                    "Database References/master",
                ]) {
                    await revealProjectTreeItem(page, legacyName, item);
                }
                // A script outside the project folder is listed under the project node.
                await expect(getProjectTreeItem(page, "ContentsShared/Shared.sql")).toBeVisible();
                // master is referenced twice (for SSDT and for cross-platform builds), but is one reference.
                await expect(getLabelOnlyTreeItem(page, "master")).toHaveCount(1);
                await expectProjectContextMenuItem(
                    page,
                    getProjectTreeItem(page, `${legacyName}/StreamingJob.sql`),
                    "Validate External Streaming Job",
                );
            },
        );

        test(
            "Legacy: add an external streaming job with Add Item",
            testCases(5878849),
            async () => {
                const { page } = getContext();
                await openContentsProjects();

                await addTemplateItemFromTree(
                    page,
                    await revealProjectTreeItem(page, legacyName),
                    "External Streaming Job",
                    "EdgeJob",
                );
                const job = await waitForProjectFile(legacyDir, "EdgeJob.sql");
                const jobNode = await revealProjectTreeItem(
                    page,
                    legacyName,
                    path.relative(legacyDir, job).split(path.sep).join("/"),
                );
                await expectProjectContextMenuItem(
                    page,
                    jobNode,
                    "Validate External Streaming Job",
                );
                await closeAllEditors(page);
            },
        );

        test(
            "Legacy: exclude, add, delete and add back pre-deployment scripts",
            testCases(5878849),
            async () => {
                const { page } = getContext();
                await openContentsProjects();

                await excludeFromTree(legacyName, "Script.PreDeployment1.sql");

                await addItemFromTree(
                    page,
                    await revealProjectTreeItem(page, legacyName),
                    "Add Pre-Deployment Script",
                    "PreDeployNew",
                );
                const newScript = await waitForProjectFile(legacyDir, "PreDeployNew.sql");
                const newScriptNode = await revealProjectTreeItem(
                    page,
                    legacyName,
                    "PreDeployNew.sql",
                );
                await closeAllEditors(page);

                await runProjectContextAction(page, newScriptNode, "Delete");
                await answerModalDialog(
                    page,
                    "Yes",
                    "Are you sure you want to delete PreDeployNew.sql?",
                );
                await waitForFileToBeRemoved(newScript);
                await expect(newScriptNode).toHaveCount(0);

                // The excluded script is still on disk, so it can be added back.
                await runProjectContextAction(
                    page,
                    await revealProjectTreeItem(page, legacyName),
                    "Add Existing Item...",
                    new QuickInput(page).widget,
                );
                await acceptSimpleDialogPath(
                    page,
                    path.join(legacyDir, "Script.PreDeployment1.sql"),
                );
                await revealProjectTreeItem(page, legacyName, "Script.PreDeployment1.sql");
            },
        );

        test(
            "Legacy: the project reloads after its .sqlproj file changes",
            testCases(5878849),
            async () => {
                const { page } = getContext();
                await openContentsProjects();
                const projectFile = path.join(legacyDir, `${legacyName}.sqlproj`);

                await runProjectContextAction(
                    page,
                    await revealProjectTreeItem(page, legacyName),
                    "Edit .sqlproj File",
                );
                await expect(
                    page.getByRole("tab", { name: new RegExp(`^${legacyName}\\.sqlproj\\b`) }),
                ).toHaveAttribute("aria-selected", "true", { timeout: 30 * 1000 });

                // Edit the project outside VS Code, as another tool would.
                fs.writeFileSync(
                    path.join(legacyDir, "Tables", "Reloaded.sql"),
                    "CREATE TABLE [dbo].[Reloaded]\n(\n  [Id] INT NOT NULL PRIMARY KEY\n)\n",
                );
                fs.writeFileSync(
                    projectFile,
                    readText(projectFile).replace(
                        "</Project>",
                        '  <ItemGroup>\n    <Build Include="Tables\\Reloaded.sql" />\n  </ItemGroup>\n</Project>',
                    ),
                );

                const prompt = await waitForNotification(
                    page,
                    "Would you like to reload your database project?",
                );
                await prompt.getByRole("button", { name: "Yes", exact: true }).click();
                await revealProjectTreeItem(page, legacyName, "Tables/Reloaded.sql");
                await closeAllEditors(page);
            },
        );

        test(
            "Legacy: add a msdb reference, and dacpac and project references on a different server",
            testCases(5878850),
            async () => {
                const { page } = getContext();
                await openContentsProjects();

                let quickInput = await startAddReference(legacyName, "System database");
                await waitForQuickInputTitle(page, "System database");
                await quickInput.pick("msdb");
                await waitForQuickInputTitle(page, "Database name");
                await submitInputBox(page, "msdb");
                await waitForQuickInputTitle(page, "Suppress errors");
                await quickInput.pick("No (default)");
                await revealProjectTreeItem(page, legacyName, "Database References/msdb");

                await addRemoteDacpacReference();

                quickInput = await startAddReference(legacyName, "Project (.sqlproj)");
                await waitForQuickInputTitle(page, "Database project");
                await quickInput.pick(remoteName);
                await waitForQuickInputTitle(page, "Location");
                await quickInput.pick("Different database, different server");
                await answerDifferentServerPrompts(quickInput, "RemoteProjDb", "RemoteProjServer");

                for (const item of [
                    "Database References/RemoteLib",
                    `Database References/${remoteName}`,
                    "SQLCMD Variables/RemoteLibDb",
                    "SQLCMD Variables/RemoteLibServer",
                    "SQLCMD Variables/RemoteProjDb",
                    "SQLCMD Variables/RemoteProjServer",
                ]) {
                    await revealProjectTreeItem(page, legacyName, item);
                }
                await expectSqlCmdVariableValue(legacyName, "RemoteLibDb", "RemoteLibDb");
                await expectSqlCmdVariableValue(legacyName, "RemoteLibServer", "RemoteServer");
            },
        );

        test(
            "Legacy: adding a deleted reference back with new names updates its SQLCMD variables",
            testCases(5878850),
            async () => {
                const { page } = getContext();
                await openContentsProjects();
                await expandProjectTreeItem(
                    await revealProjectTreeItem(page, legacyName, "Database References"),
                );
                if ((await getLabelOnlyTreeItem(page, "RemoteLib").count()) === 0) {
                    await addRemoteDacpacReference();
                }
                const referenceNode = await revealProjectTreeItem(
                    page,
                    legacyName,
                    "Database References/RemoteLib",
                );

                await runProjectContextAction(page, referenceNode, "Delete");
                await answerModalDialog(
                    page,
                    "Yes",
                    "Are you sure you want to delete the reference to RemoteLib?",
                );
                await expect(getLabelOnlyTreeItem(page, "RemoteLib")).toHaveCount(0);
                // Deleting a reference keeps the SQLCMD variables it added.
                await revealProjectTreeItem(page, legacyName, "SQLCMD Variables/RemoteLibDb");
                await revealProjectTreeItem(page, legacyName, "SQLCMD Variables/RemoteLibServer");

                await addRemoteDacpacReference({
                    database: "RenamedLibDb",
                    server: "RenamedServer",
                });
                await revealProjectTreeItem(page, legacyName, "Database References/RemoteLib");
                await expectSqlCmdVariableValue(legacyName, "RemoteLibDb", "RenamedLibDb");
                await expectSqlCmdVariableValue(legacyName, "RemoteLibServer", "RenamedServer");
            },
        );

        test(
            "SDK-style: an opened project shows globbed and explicitly included folders, but not None glob patterns",
            testCases(5878849),
            async () => {
                const { page } = getContext();
                await openContentsProjects();

                for (const item of [
                    "Globbed/Top.sql",
                    "Globbed/Nested/Inner.sql",
                    ...SDK_EXPLICIT_FOLDERS.map((folder) => `${folder}/${folder}Table.sql`),
                ]) {
                    await revealProjectTreeItem(page, sdkName, item);
                }
                // None items such as "queries/**" are patterns, not files, so they get no node.
                await expect(
                    getProjectsPane(page).getByRole("treeitem", { name: /[*?[\]]/ }),
                ).toHaveCount(0);
            },
        );

        test(
            "SDK-style: add NuGet package references to the same database, a different database and a different server",
            testCases(5878850),
            async () => {
                const { page } = getContext();
                await openContentsProjects();
                const packages = [
                    { name: "Contoso.SameDb", location: "Same database" },
                    { name: "Contoso.SameServer", location: "Different database, same server" },
                    {
                        name: "Contoso.OtherServer",
                        location: "Different database, different server",
                    },
                ];

                for (const nugetPackage of packages) {
                    const quickInput = await startAddReference(
                        sdkName,
                        "Published data-tier application (.nupkg)",
                    );
                    await waitForQuickInputTitle(page, "Location");
                    await quickInput.pick(nugetPackage.location);
                    await waitForQuickInputTitle(page, "Published data-tier application (.nupkg)");
                    await submitInputBox(page, nugetPackage.name);
                    await waitForQuickInputTitle(page, "Version");
                    await submitInputBox(page, "1.0.0");
                    if (nugetPackage.location === "Different database, same server") {
                        await waitForQuickInputTitle(page, "Database name");
                        await submitInputBox(page, "PkgSameServerDb");
                        await waitForQuickInputTitle(page, "Database variable");
                        await submitInputBox(page, "PkgSameServerDb");
                        await waitForQuickInputTitle(page, "Suppress errors");
                        await quickInput.pick("No (default)");
                    } else if (nugetPackage.location === "Different database, different server") {
                        await answerDifferentServerPrompts(
                            quickInput,
                            "PkgOtherServerDb",
                            "PkgOtherServer",
                        );
                    } else {
                        await waitForQuickInputTitle(page, "Suppress errors");
                        await quickInput.pick("No (default)");
                    }
                    await revealProjectTreeItem(
                        page,
                        sdkName,
                        `Database References/${nugetPackage.name}`,
                    );
                }
                await revealProjectTreeItem(page, sdkName, "SQLCMD Variables/PkgSameServerDb");
                await revealProjectTreeItem(page, sdkName, "SQLCMD Variables/PkgOtherServer");
            },
        );

        test(
            "SDK-style: exclude pre-deployment, post-deployment and None scripts",
            testCases(5878849),
            async () => {
                const { page } = getContext();
                await openContentsProjects();
                const projectNode = await revealProjectTreeItem(page, sdkName);

                await addItemFromTree(page, projectNode, "Add Pre-Deployment Script", "PreDeploy1");
                await clearNotifications(page);
                // A second pre-deployment script is added as a None item.
                await addItemFromTree(page, projectNode, "Add Pre-Deployment Script", "PreDeploy2");
                await waitForNotification(
                    page,
                    "A PreDeploy script already exists. The new script will not be included in build.",
                );
                await addItemFromTree(
                    page,
                    projectNode,
                    "Add Post-Deployment Script",
                    "PostDeploy1",
                );
                await closeAllEditors(page);

                for (const script of ["PreDeploy1.sql", "PreDeploy2.sql", "PostDeploy1.sql"]) {
                    await excludeFromTree(sdkName, script);
                }
            },
        );

        test(
            "SDK-style: exclude globbed and explicitly included folders, and delete explicitly included folders",
            testCases(5878849),
            async () => {
                const { page } = getContext();
                await openContentsProjects();

                await excludeFromTree(sdkName, "Globbed/Nested");
                await revealProjectTreeItem(page, sdkName, "Globbed/Top.sql");
                await excludeFromTree(sdkName, "Globbed");

                // Explicitly included folders are written both with and without a trailing slash.
                const [excludeNoSlash, excludeSlash, deleteNoSlash, deleteSlash] =
                    SDK_EXPLICIT_FOLDERS;
                await excludeFromTree(sdkName, excludeNoSlash);
                await excludeFromTree(sdkName, excludeSlash);
                for (const folder of [deleteNoSlash, deleteSlash]) {
                    await runProjectContextAction(
                        page,
                        await revealProjectTreeItem(page, sdkName, folder),
                        "Delete",
                    );
                    await answerModalDialog(page, "Yes", "and all of its contents?");
                    await waitForFileToBeRemoved(path.join(sdkDir, folder));
                    await expect(getProjectTreeItem(page, `${sdkName}/${folder}`)).toHaveCount(0);
                }
            },
        );
    });
});

/**
 * Folders an SDK-style contents project includes explicitly. The ones ending in "Slash" are
 * written with a trailing backslash in the .sqlproj.
 */
const SDK_EXPLICIT_FOLDERS = ["ExcludeNoSlash", "ExcludeSlash", "DeleteNoSlash", "DeleteSlash"];

/** Writes each file, creating its folder first. */
function writeFiles(root: string, files: Record<string, string>): void {
    for (const [relativePath, content] of Object.entries(files)) {
        const file = path.join(root, ...relativePath.split("/"));
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, content);
    }
}

function createTableScript(name: string): string {
    return `CREATE TABLE [dbo].[${name}]\n(\n  [Id] INT NOT NULL PRIMARY KEY\n)\n`;
}

/**
 * Writes a legacy-style project with nested folders, a script outside the project folder, an
 * external streaming job, pre/post-deployment scripts, None items, publish profiles, SQLCMD
 * variables, a reference to the project `referencedName` and a master reference.
 */
function writeLegacyContentsProject(
    parentDir: string,
    name: string,
    referencedName: string,
): string {
    const projectFile = writeLegacyProject(parentDir, name);
    const projectDir = path.dirname(projectFile);
    const referencedGuid = readText(
        path.join(parentDir, referencedName, `${referencedName}.sqlproj`),
    ).match(/<ProjectGuid>([^<]*)<\/ProjectGuid>/)?.[1];
    const publishProfile =
        '<?xml version="1.0" encoding="utf-8"?>\n' +
        '<Project ToolsVersion="Current" xmlns="http://schemas.microsoft.com/developer/msbuild/2003">\n' +
        `  <PropertyGroup>\n    <TargetDatabaseName>${name}</TargetDatabaseName>\n  </PropertyGroup>\n` +
        "</Project>\n";

    writeFiles(projectDir, {
        "Tables/Users.sql": createTableScript("Users"),
        "Tables/Action History.sql": createTableScript("Action History"),
        "Tables/Script.PostDeployment1.sql": "PRINT N'Not part of the build';\n",
        "Views/Maintenance/Database Performance.sql":
            "CREATE VIEW [dbo].[Database Performance] AS SELECT 1 AS [Id]\n",
        "Views/User/Profile.sql": "CREATE VIEW [dbo].[Profile] AS SELECT 1 AS [Id]\n",
        "StreamingJob.sql":
            "EXEC sys.sp_create_streaming_job @name = N'job', @statement = N'SELECT 7'\n",
        "Script.PreDeployment1.sql": "PRINT N'Pre-deployment';\n",
        "Script.PreDeployment2.sql": "PRINT N'Not part of the build';\n",
        "Script.PostDeployment1.sql": "PRINT N'Post-deployment';\n",
        [`${name}_1.publish.xml`]: publishProfile,
        [`${name}_2.publish.xml`]: publishProfile,
    });
    writeFiles(parentDir, { "ContentsShared/Shared.sql": createTableScript("Shared") });

    const sqlCmdVariable = (variable: string, value: string, index: number) =>
        `    <SqlCmdVariable Include="${variable}">\n` +
        `      <DefaultValue>${value}</DefaultValue>\n` +
        `      <Value>$(SqlCmdVar__${index})</Value>\n` +
        "    </SqlCmdVariable>\n";
    const masterReference = (condition: string, include: string) =>
        `    <ArtifactReference Condition="${condition}" Include="${include}">\n` +
        "      <SuppressMissingDependenciesErrors>False</SuppressMissingDependenciesErrors>\n" +
        "      <DatabaseVariableLiteralValue>master</DatabaseVariableLiteralValue>\n" +
        "    </ArtifactReference>\n";
    const items =
        "  <ItemGroup>\n" +
        '    <Folder Include="Tables" />\n' +
        '    <Folder Include="Views" />\n' +
        '    <Folder Include="Views\\Maintenance" />\n' +
        '    <Folder Include="Views\\User" />\n' +
        "  </ItemGroup>\n" +
        "  <ItemGroup>\n" +
        '    <Build Include="Tables\\Users.sql" />\n' +
        '    <Build Include="Tables\\Action History.sql" />\n' +
        '    <Build Include="Views\\Maintenance\\Database Performance.sql" />\n' +
        '    <Build Include="Views\\User\\Profile.sql" />\n' +
        '    <Build Include="..\\ContentsShared\\Shared.sql" />\n' +
        '    <Build Include="StreamingJob.sql" Type="ExternalStreamingJob" />\n' +
        "  </ItemGroup>\n" +
        "  <ItemGroup>\n" +
        '    <PreDeploy Include="Script.PreDeployment1.sql" />\n' +
        '    <None Include="Script.PreDeployment2.sql" />\n' +
        '    <PostDeploy Include="Script.PostDeployment1.sql" />\n' +
        '    <None Include="Tables\\Script.PostDeployment1.sql" />\n' +
        `    <None Include="${name}_1.publish.xml" />\n` +
        `    <None Include="${name}_2.publish.xml" />\n` +
        "  </ItemGroup>\n" +
        "  <ItemGroup>\n" +
        sqlCmdVariable("ProdDatabaseName", "MyProdDatabase", 1) +
        sqlCmdVariable("BackupDatabaseName", "MyBackupDatabase", 2) +
        "  </ItemGroup>\n" +
        "  <ItemGroup>\n" +
        `    <ProjectReference Include="..\\${referencedName}\\${referencedName}.sqlproj">\n` +
        `      <Name>${referencedName}</Name>\n` +
        `      <Project>${referencedGuid}</Project>\n` +
        "      <Private>True</Private>\n" +
        "      <SuppressMissingDependenciesErrors>False</SuppressMissingDependenciesErrors>\n" +
        "    </ProjectReference>\n" +
        "  </ItemGroup>\n" +
        "  <ItemGroup>\n" +
        masterReference(
            "'$(NetCoreBuild)' == 'true'",
            "$(SystemDacpacsLocation)\\SystemDacpacs\\160\\master.dacpac",
        ) +
        masterReference(
            "'$(NetCoreBuild)' != 'true'",
            "$(DacPacRootPath)\\Extensions\\Microsoft\\SQLDB\\Extensions\\SqlServer\\160\\SqlSchemas\\master.dacpac",
        ) +
        "  </ItemGroup>\n";
    fs.writeFileSync(
        projectFile,
        readText(projectFile).replace(
            '  <Target Name="BeforeBuild">',
            `${items}  <Target Name="BeforeBuild">`,
        ),
    );
    return projectFile;
}

/**
 * Writes an SDK-style project whose files are globbed, except for SDK_EXPLICIT_FOLDERS, which are
 * also listed explicitly, and with None items that are glob patterns matching no files.
 */
function writeSdkContentsProject(parentDir: string, name: string): string {
    const projectDir = path.join(parentDir, name);
    const files: Record<string, string> = {
        "Globbed/Top.sql": createTableScript("Top"),
        "Globbed/Nested/Inner.sql": createTableScript("Inner"),
    };
    for (const folder of SDK_EXPLICIT_FOLDERS) {
        files[`${folder}/${folder}Table.sql`] = createTableScript(`${folder}Table`);
    }
    writeFiles(projectDir, files);

    const folders = SDK_EXPLICIT_FOLDERS.map(
        (folder) => `    <Folder Include="${folder}${folder.endsWith("NoSlash") ? "" : "\\"}" />\n`,
    ).join("");
    const projectFile = path.join(projectDir, `${name}.sqlproj`);
    fs.writeFileSync(
        projectFile,
        '<?xml version="1.0" encoding="utf-8"?>\n' +
            '<Project DefaultTargets="Build">\n' +
            '  <Sdk Name="Microsoft.Build.Sql" Version="2.2.0" />\n' +
            "  <PropertyGroup>\n" +
            `    <Name>${name}</Name>\n` +
            `    <ProjectGuid>{${randomUUID().toUpperCase()}}</ProjectGuid>\n` +
            "    <DSP>Microsoft.Data.Tools.Schema.Sql.Sql160DatabaseSchemaProvider</DSP>\n" +
            "    <ModelCollation>1033, CI</ModelCollation>\n" +
            "  </PropertyGroup>\n" +
            `  <ItemGroup>\n${folders}  </ItemGroup>\n` +
            "  <ItemGroup>\n" +
            '    <None Include="queries/**" />\n' +
            '    <None Include="scripts/file?.sql" />\n' +
            '    <None Include="Script[123].sql" />\n' +
            '    <None Include="data[a-z].txt" />\n' +
            "  </ItemGroup>\n" +
            "</Project>\n",
    );
    return projectFile;
}

async function showProblems(page: Page): Promise<void> {
    await new QuickInput(page).runCommand(
        "Problems: Focus on Problems View",
        "Problems: Focus on Problems View",
    );
}

/**
 * Problems view entries for code analysis rule SR0001 ("Avoid SELECT *"). Entries are named after
 * their message; the rule ID is only rendered as decoration text.
 */
function getSelectStarProblem(page: Page) {
    return page.getByRole("treeitem", {
        name: /Microsoft\.Rules\.Data : The shape of the result set produced by a SELECT \* statement/,
    });
}
