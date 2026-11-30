/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** Shared with package.json, which contributes the view, setting, and commands. */
export const sqlAppsEnabledSetting = "mssql.sqlApps.enabled";
export const sqlAppsDefaultLocationSetting = "mssql.sqlApps.defaultLocation";
export const sqlAppsViewId = "mssql.sqlApps";

export const SqlAppsCommand = {
    refresh: "mssql.sqlApps.refresh",
    openHome: "mssql.sqlApps.openHome",
    newApp: "mssql.sqlApps.newApp",
    addExistingApp: "mssql.sqlApps.addExistingApp",
    openAppFolder: "mssql.sqlApps.openAppFolder",
    revealApp: "mssql.sqlApps.revealApp",
    removeApp: "mssql.sqlApps.removeApp",
    openAppUrl: "mssql.sqlApps.openAppUrl",
} as const;

/** Folder under the user's home folder used when the location setting is empty. */
export const defaultSqlAppsFolderName = "SqlApps";

/** Global state key: app folders added from outside the apps folder. */
export const addedSqlAppsStateKey = "mssql.sqlApps.addedApps";
