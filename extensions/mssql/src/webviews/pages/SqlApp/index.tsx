/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import ReactDOM from "react-dom/client";
import "../../index.css";
import { VscodeWebviewProvider } from "../../common/vscodeWebviewProvider";
import { SqlAppStateProvider } from "./sqlAppStateProvider";
import { SqlAppRoot } from "./sqlAppRoot";

// One bundle serves both panels: "Build a SQL app" (gallery, detail, Build panel) and the
// project page. `state.mode` picks the page.
ReactDOM.createRoot(document.getElementById("root")!).render(
    <VscodeWebviewProvider>
        <SqlAppStateProvider>
            <SqlAppRoot />
        </SqlAppStateProvider>
    </VscodeWebviewProvider>,
);
