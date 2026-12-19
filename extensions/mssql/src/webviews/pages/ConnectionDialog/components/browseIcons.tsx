/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { CSSProperties } from "react";
import { SqlArtifactTypes } from "../../../../sharedInterfaces/fabric";
import { ColorThemeKind } from "../../../../sharedInterfaces/webview";
import { themeType } from "../../../common/utils";

/**
 * Azure subscription icon. Drawn inline with `currentColor` so that it follows the theme.
 */
export const SubscriptionIcon = ({ style }: { style?: CSSProperties }) => (
    <svg
        xmlns="http://www.w3.org/2000/svg"
        width="16"
        height="16"
        viewBox="0 0 16 16"
        fill="currentColor"
        aria-hidden="true"
        style={style}>
        <path d="M8,1.3H8a1.635,1.635,0,0,0-1.025.4,1.373,1.373,0,0,0-.4,1.025,1.424,1.424,0,1,0,2.847,0,1.643,1.643,0,0,0-.4-1.025A1.376,1.376,0,0,0,8,1.3Zm.569,1.423A.571.571,0,0,1,8,3.3a.517.517,0,0,1-.4-.171.647.647,0,0,1-.171-.456.515.515,0,0,1,.171-.4A.517.517,0,0,1,8,2.1.67.67,0,0,1,8.572,2.726Z" />
        <path d="M12.5,3.694,9.54.676a2.2,2.2,0,0,0-3.075,0L3.505,3.694a2.164,2.164,0,0,0,0,3.075l2.505,2.5v4.669a1.2,1.2,0,0,0,.285.74l1.138,1.139A.732.732,0,0,0,8,16.05a1.01,1.01,0,0,0,.569-.228l1.765-1.765a.692.692,0,0,0,0-.911L10,12.8l.341-.341a.692.692,0,0,0,0-.911L10,11.21l.341-.341a.692.692,0,0,0,0-.912L9.882,9.5l2.676-2.676A2.29,2.29,0,0,0,12.5,3.694ZM8.971,9.046h0l-.057.627.626.626-.342.342a.7.7,0,0,0,0,.911l.342.341-.342.342a.7.7,0,0,0,0,.911l.342.342L8,15.139,6.921,14c-.057,0-.057-.057-.057-.114V9.274a.913.913,0,0,0-.285-.626l-2.5-2.5a1.272,1.272,0,0,1,0-1.823L7.035,1.3A1.343,1.343,0,0,1,7.946.9a1.133,1.133,0,0,1,.911.4l2.961,2.961a1.272,1.272,0,0,1,0,1.822Z" />
    </svg>
);

/**
 * Fabric workspace icon (group_workspace from @fabric-msft/svg-icons, MIT), drawn inline with
 * `currentColor` so that it follows the theme.
 */
export const WorkspaceIcon = ({ style }: { style?: CSSProperties }) => (
    <svg
        xmlns="http://www.w3.org/2000/svg"
        width="16"
        height="16"
        viewBox="0 0 20 20"
        fill="currentColor"
        aria-hidden="true"
        style={style}>
        <path d="M5 5a2 2 0 1 1 4 0 2 2 0 0 1-4 0m2-1a1 1 0 1 0 0 2 1 1 0 0 0 0-2m4.779 2.584a2 2 0 1 1 2.442-3.168 2 2 0 0 1-2.442 3.168M13 4a1 1 0 1 0 0 2 1 1 0 0 0 0-2M4.5 8h2.67c-.11.313-.17.65-.17 1H4.5a.5.5 0 0 0-.5.5c0 .817.325 1.423.838 1.835.236.19.519.343.839.454a2.5 2.5 0 0 0-.532.869 3.7 3.7 0 0 1-.933-.543C3.46 11.51 3 10.616 3 9.5A1.5 1.5 0 0 1 4.5 8m3.768 0a2 2 0 1 0 3.466 2 2 2 0 0 0-3.466-2m1.508.025A1.003 1.003 0 0 1 11 9a1 1 0 1 1-1.224-.975m5.386 3.31a2.8 2.8 0 0 1-.839.454 2.5 2.5 0 0 1 .531.869c.34-.139.655-.32.934-.543C16.54 11.51 17 10.616 17 9.5A1.5 1.5 0 0 0 15.5 8h-2.67c.11.313.17.65.17 1h2.5a.5.5 0 0 1 .5.5c0 .817-.325 1.423-.838 1.835M12.5 12a1.5 1.5 0 0 1 1.5 1.5c0 1.116-.459 2.01-1.212 2.615-.741.595-1.735.885-2.788.885s-2.047-.29-2.788-.885C6.46 15.51 6 14.616 6 13.5A1.496 1.496 0 0 1 7.5 12zm0 1h-5a.5.5 0 0 0-.5.5c0 .817.325 1.423.838 1.835C8.364 15.757 9.12 16 10 16s1.636-.243 2.162-.665c.513-.412.838-1.018.838-1.835a.5.5 0 0 0-.5-.5" />
    </svg>
);

const azureSqlServerIcon = require("../../../media/azureSqlServer.svg");
// Fabric item icons from @fabric-msft/svg-icons (MIT), shipped in microsoft/fabric-samples.
const fabricSqlDatabaseIcon = require("../../../media/fabricSqlDatabase.svg");
const fabricWarehouseIcon = require("../../../media/fabricWarehouse.svg");

function managedInstanceIcon(theme: ColorThemeKind): string {
    return themeType(theme) === "dark"
        ? require("../../../media/managedInstance-inverse.svg")
        : require("../../../media/managedInstance.svg");
}

function synapseIcon(theme: ColorThemeKind): string {
    return themeType(theme) === "dark"
        ? require("../../../media/dataWarehouse-inverse.svg")
        : require("../../../media/dataWarehouse.svg");
}

/** Returns the icon for a server or database row in Azure or Fabric browse. */
export function getItemIconUrl(type: string, theme: ColorThemeKind): string {
    switch (type) {
        case SqlArtifactTypes.SqlDatabase:
            return fabricSqlDatabaseIcon;
        case SqlArtifactTypes.SqlAnalyticsEndpoint:
        case SqlArtifactTypes.Warehouse:
            // The Fabric icon set has no SQL analytics endpoint icon; Fabric shows the
            // endpoint as part of the warehouse experience.
            return fabricWarehouseIcon;
        case "AzureSqlManagedInstance":
            return managedInstanceIcon(theme);
        case "AzureSynapseAnalytics":
            return synapseIcon(theme);
        case "AzureSqlServer":
        default:
            return azureSqlServerIcon;
    }
}
