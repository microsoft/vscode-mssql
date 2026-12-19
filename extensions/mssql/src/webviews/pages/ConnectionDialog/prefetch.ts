/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import {
    ConnectionDialogInitialData,
    ConnectionLists,
    GetConnectionDialogInitialDataRequest,
    GetConnectionListsRequest,
} from "../../../sharedInterfaces/connectionDialog";
import { vsCodeApiInstance } from "../../common/acquireVsCodeApi";
import { WebviewRpc } from "../../common/rpc";

/**
 * The dialog's first requests, sent when the script loads instead of after React mounts. The
 * shared webview provider renders the page only after its own startup requests finish, so
 * waiting for the page to mount put these two requests after that, one after the other.
 */
let initialData: Promise<ConnectionDialogInitialData> | undefined;
let connectionLists: Promise<ConnectionLists> | undefined;

export function prefetchConnectionDialogData(): void {
    const rpc = WebviewRpc.getInstance(vsCodeApiInstance.vscodeApiInstance);
    initialData = rpc.sendRequest(GetConnectionDialogInitialDataRequest.type);
    connectionLists = rpc.sendRequest(GetConnectionListsRequest.type);
    // The callers handle failures; this keeps an early rejection from being reported as unhandled.
    initialData.catch(() => undefined);
    connectionLists.catch(() => undefined);
}

/** Returns the prefetched initial data once; later calls return undefined. */
export function takePrefetchedInitialData(): Promise<ConnectionDialogInitialData> | undefined {
    const value = initialData;
    initialData = undefined;
    return value;
}

/** Returns the prefetched connection lists once; later calls return undefined. */
export function takePrefetchedConnectionLists(): Promise<ConnectionLists> | undefined {
    const value = connectionLists;
    connectionLists = undefined;
    return value;
}
