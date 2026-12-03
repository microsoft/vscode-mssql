/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import ReactDOM from "react-dom/client";
import "../../index.css";
import { VscodeWebviewProvider } from "../../common/vscodeWebviewProvider";
import { SqlAppPage } from "./sqlAppPage";

/** The app's page: the build, then the app; Delete App and deploy settings open as popups. */
ReactDOM.createRoot(document.getElementById("root")!).render(
    <VscodeWebviewProvider>
        <SqlAppPage />
    </VscodeWebviewProvider>,
);
