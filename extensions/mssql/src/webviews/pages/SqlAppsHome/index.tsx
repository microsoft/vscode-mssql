/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import ReactDOM from "react-dom/client";
import "../../index.css";
import { useVscodeSelector } from "../../common/useVscodeSelector";
import { VscodeWebviewProvider } from "../../common/vscodeWebviewProvider";
import {
    SqlAppsHomeReducers,
    SqlAppsHomeWebviewState,
    SqlAppsView,
} from "../../../sharedInterfaces/sqlAppsHome";
import { SqlAppsHomePage } from "./sqlAppsHomePage";
import { SqlAppsNewAppPage } from "./sqlAppsNewAppPage";

/** The Apps webview shows the home page or the New app page. */
const SqlAppsApp = () => {
    const view = useVscodeSelector<SqlAppsHomeWebviewState, SqlAppsHomeReducers, SqlAppsView>(
        (s) => s.view,
    );
    return view === "newApp" ? <SqlAppsNewAppPage /> : <SqlAppsHomePage />;
};

ReactDOM.createRoot(document.getElementById("root")!).render(
    <VscodeWebviewProvider>
        <SqlAppsApp />
    </VscodeWebviewProvider>,
);
