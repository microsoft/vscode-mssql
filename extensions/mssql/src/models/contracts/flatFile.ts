/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { RequestType } from "vscode-languageclient";
import {
    ChangeColumnSettingsParams,
    ColumnInfo,
    ProseDiscoveryResponse,
} from "../../sharedInterfaces/flatFileImport";

// Shared with webview code, which cannot import these contracts.
export type { ChangeColumnSettingsParams, ColumnInfo, ProseDiscoveryResponse };

/**
 * General Flat File interfaces
 */
export interface Result {
    success: boolean;
    errorMessage: string;
}

/**
 * FlatFilePreviewRequest
 */
export interface ProseDiscoveryParams {
    operationId: string;
    filePath: string;
    tableName: string;
    schemaName?: string;
    fileType?: string;
}

export namespace ProseDiscoveryRequest {
    export const type = new RequestType<ProseDiscoveryParams, ProseDiscoveryResponse, void>(
        "flatfile/proseDiscovery",
    );
}

export interface ChangeColumnSettingsResponse {
    result: Result;
}

export namespace ChangeColumnSettingsRequest {
    export const type = new RequestType<
        ChangeColumnSettingsParams,
        ChangeColumnSettingsResponse,
        void
    >("flatfile/changeColumnSettings");
}

/**
 * InsertDataRequest
 */
export interface InsertDataParams {
    operationId: string;
    ownerUri: string;
    databaseName?: string;
    batchSize: number;
    azureAccessToken?: string;
}

export namespace InsertDataRequest {
    export const type = new RequestType<InsertDataParams, InsertDataResponse, void>(
        "flatfile/insertData",
    );
}

export interface InsertDataResponse {
    result: Result;
}

export interface DisposeSessionParams {
    operationId: string;
}

export interface DisposeSessionResponse {
    result: Result;
}

export namespace DisposeSessionRequest {
    export const type = new RequestType<DisposeSessionParams, DisposeSessionResponse, void>(
        "flatfile/disposeSession",
    );
}
