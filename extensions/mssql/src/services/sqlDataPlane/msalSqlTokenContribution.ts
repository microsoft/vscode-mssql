/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as vscode from "vscode";
import { getCloudProviderSettings } from "../../azure/providerSettings";
import { MissingEntraAuthAccountError } from "../../azure/vscodeEntraMfaUtils";
import { Accounts } from "../../constants/locConstants";
import type ConnectionManager from "../../controllers/connectionManager";
import { type AccountSqlToken, setMsalSqlTokenAcquirer } from "./vscodeSqlTokenSource";

/** Lets the SQL Data Plane use MSAL accounts when `mssql.useMsalEntraMfaAuth` is on. */
export class MsalSqlTokenContribution implements vscode.Disposable {
    private readonly _registration: vscode.Disposable;

    constructor(private readonly _connectionManager: ConnectionManager) {
        this._registration = setMsalSqlTokenAcquirer((accountId, tenantId, accountLabel) =>
            this.acquire(accountId, tenantId, accountLabel),
        );
    }

    public dispose(): void {
        this._registration.dispose();
    }

    private async acquire(
        accountId?: string,
        tenantId?: string,
        accountLabel?: string,
    ): Promise<AccountSqlToken> {
        const account = accountId
            ? await this._connectionManager.accountStore.getAccount(accountId)
            : undefined;
        if (!account) {
            throw new MissingEntraAuthAccountError(
                Accounts.entraAccountNotAvailableThroughMsal(
                    accountLabel ?? accountId ?? "",
                    tenantId,
                ),
            );
        }
        const resolvedTenantId = tenantId || account.properties.owningTenant.id;
        const token = await this._connectionManager.azureController.getAccountSecurityToken(
            account,
            resolvedTenantId,
            getCloudProviderSettings(account.key.providerId).settings.sqlResource!,
        );
        return {
            // MSAL can ask the user to sign in again: report the account that did.
            account: { id: token?.key ?? account.key.id },
            tenantId: resolvedTenantId,
            token: { token: token?.token ?? "", expiresOn: token?.expiresOn },
        };
    }
}
