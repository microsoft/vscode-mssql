/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as path from "path";
import { requireSplitModule } from "../utils/splitModule";
import type * as AzureSdkEntry from "./azureSdkEntry";

type AzureSdkExports = typeof AzureSdkEntry;

let cachedAzureSdk: AzureSdkExports | undefined;

/**
 * Loads the Azure ARM and Storage SDK bundle on first use so the activation
 * bundle does not parse or evaluate those packages at extension startup.
 */
export function getAzureSdk(): AzureSdkExports {
    // Runtime layouts:
    //  - bundled: __dirname = <ext>/dist     -> dist/azureSdkProvider.js
    //  - tsc/out: __dirname = out/src/azure  -> out/src/azure/azureSdkEntry.js
    cachedAzureSdk ??= requireSplitModule<AzureSdkExports>([
        path.join(__dirname, "azureSdkProvider.js"),
        path.join(__dirname, "azureSdkEntry.js"),
    ]);
    return cachedAzureSdk;
}
