/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { IConnectionInfo } from "vscode-mssql";
import { isLocalServer } from "../utils/utils";
import { isTransientSqlStartupError } from "./sqlDataPlane/connectionOpenErrors";

const RETRY_DELAY_MS = 1000;
const DEFAULT_CONNECT_TIMEOUT_SECONDS = 30;

/**
 * Whether a local SQL Server refused a connection because it is still starting. A container opens
 * its port before SQL Server can answer on it, and until then drops every connection before login.
 *
 * Nothing listening on the port is a different error, and is not covered: the server is stopped.
 */
export function isLocalSqlServerStarting(
    connection: Pick<IConnectionInfo, "server"> & { containerName?: string },
    errorMessage: string | undefined,
): boolean {
    return (
        (!!connection.containerName || isLocalServer(connection.server)) &&
        !!errorMessage &&
        /pre-login handshake/i.test(errorMessage) &&
        // An encryption mismatch also fails before login, but does not go away.
        !/ssl provider/i.test(errorMessage) &&
        isTransientSqlStartupError(errorMessage)
    );
}

/** Tries again while a local SQL Server starts, for as long as the connection's own timeout. */
export class SqlStartupRetry {
    private readonly _deadline: number;

    constructor(
        private readonly _connection: IConnectionInfo,
        private readonly _delayMs = RETRY_DELAY_MS,
    ) {
        const timeoutSeconds = _connection.connectTimeout || DEFAULT_CONNECT_TIMEOUT_SECONDS;
        this._deadline = Date.now() + timeoutSeconds * 1000;
    }

    public shouldRetry(errorMessage: string | undefined): boolean {
        return (
            Date.now() + this._delayMs < this._deadline &&
            isLocalSqlServerStarting(this._connection, errorMessage)
        );
    }

    public wait(): Promise<void> {
        return new Promise((resolve) => setTimeout(resolve, this._delayMs));
    }
}
