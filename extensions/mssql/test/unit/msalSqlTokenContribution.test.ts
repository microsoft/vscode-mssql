/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { expect } from "chai";
import * as sinon from "sinon";
import * as azureUtils from "../../src/azure/utils";
import type ConnectionManager from "../../src/controllers/connectionManager";
import { MsalSqlTokenContribution } from "../../src/services/sqlDataPlane/msalSqlTokenContribution";
import { VscodeSqlTokenSource } from "../../src/services/sqlDataPlane/vscodeSqlTokenSource";

suite("MSAL SQL token contribution", () => {
    const account = {
        key: { id: "oid.tid", providerId: "azure_publicCloud" },
        properties: { owningTenant: { id: "home-tenant" } },
    };
    const profile = { authenticationType: "AzureMFA", accountId: "oid.tid" };
    let sandbox: sinon.SinonSandbox;
    let getAccountSecurityToken: sinon.SinonStub;
    let contribution: MsalSqlTokenContribution;

    setup(() => {
        sandbox = sinon.createSandbox();
        sandbox.stub(azureUtils, "getUseMsalEntraMfaAuthConfig").returns(true);
        const getAccount = sandbox.stub();
        getAccount.withArgs("oid.tid").resolves(account);
        getAccountSecurityToken = sandbox.stub().resolves({
            key: "oid.tid",
            token: "msal-token",
            expiresOn: Math.floor(Date.now() / 1000) + 3600,
        });
        contribution = new MsalSqlTokenContribution({
            accountStore: { getAccount },
            azureController: { getAccountSecurityToken },
        } as unknown as ConnectionManager);
    });

    teardown(() => {
        contribution.dispose();
        sandbox.restore();
    });

    const failure = (accountId: string) =>
        new VscodeSqlTokenSource().acquireSqlAccessToken({ ...profile, accountId }).then(
            () => expect.fail("should reject"),
            (error: Error) => error.name,
        );

    test("gets a SQL token for the account's home tenant", async () => {
        const token = await new VscodeSqlTokenSource().acquireSqlAccessToken(profile);
        expect(token).to.equal("msal-token");
        expect(getAccountSecurityToken).to.have.been.calledWith(
            account,
            "home-tenant",
            sinon.match({ id: "sql" }),
        );
    });

    test("reports an account that is not in the store", async () => {
        expect(await failure("gone")).to.equal("MissingEntraAuthAccountError");
    });

    test("rejects the token when someone else signs in", async () => {
        getAccountSecurityToken.resolves({ key: "other.tid", token: "wrong" });
        expect(await failure("oid.tid")).to.equal("EntraAccountMismatchError");
    });
});
