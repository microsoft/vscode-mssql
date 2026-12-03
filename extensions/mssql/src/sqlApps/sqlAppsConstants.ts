/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** Shared with package.json, which contributes the view, setting, and commands. */
export const sqlAppsEnabledSetting = "mssql.sqlApps.enabled";
export const sqlAppsDefaultLocationSetting = "mssql.sqlApps.defaultLocation";
export const sqlAppsViewId = "mssql.sqlApps";
/** Matches contributes.mcpServerDefinitionProviders in package.json. */
export const sqlAppsMcpProviderId = "mssql-sqlapps";
/** Context key: the window's workspace is a SQL App, so its app page can be opened. */
export const sqlAppsWorkspaceIsAppContextKey = "mssql.sqlApps.workspaceIsApp";

export const SqlAppsCommand = {
    refresh: "mssql.sqlApps.refresh",
    newApp: "mssql.sqlApps.newApp",
    showAppPage: "mssql.sqlApps.showAppPage",
    addExistingApp: "mssql.sqlApps.addExistingApp",
    openAppFolder: "mssql.sqlApps.openAppFolder",
    revealApp: "mssql.sqlApps.revealApp",
    removeApp: "mssql.sqlApps.removeApp",
    openAppUrl: "mssql.sqlApps.openAppUrl",
    startLocal: "mssql.sqlApps.startLocal",
    stopLocal: "mssql.sqlApps.stopLocal",
    deploy: "mssql.sqlApps.deploy",
    deployChanges: "mssql.sqlApps.deployChanges",
    deleteOnline: "mssql.sqlApps.deleteOnline",
    stopOnline: "mssql.sqlApps.stopOnline",
    startOnline: "mssql.sqlApps.startOnline",
    deleteApp: "mssql.sqlApps.deleteApp",
    /** Not in the palette: the app page reveals a database with it. */
    revealDatabase: "mssql.sqlApps.revealDatabase",
} as const;

/** Folder under the user's home folder used when the location setting is empty. */
export const defaultSqlAppsFolderName = "SqlApps";

/** Global state key: app folders added from outside the apps folder. */
export const addedSqlAppsStateKey = "mssql.sqlApps.addedApps";

/** Global state keys: the deploy settings used last, offered to the next app. */
export const lastAzureDeployKey = "mssql.sqlApps.lastAzureDeploy";
export const lastFabricDeployKey = "mssql.sqlApps.lastFabricDeploy";

/** Window state: the app folders whose builds this window follows, to open again on reload. */
export const openBuildsKey = "mssql.sqlApps.openBuilds";

/** Global state key: app deletions with parts left, to try again or dismiss. */
export const deletionsKey = "mssql.sqlApps.deletions";
