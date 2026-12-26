/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as sinon from "sinon";
import sinonChai from "sinon-chai";
import * as chai from "chai";
import { expect } from "chai";
import { IConnectionInfo, IScriptingObject } from "vscode-mssql";
import { SqlReadError } from "sql-core";
import { LiveCatalog } from "sql-core/scripting";
import * as entra from "../../src/azure/vscodeEntraMfaUtils";
import { Scripting, msgScriptingOperationFailed } from "../../src/constants/locConstants";
import { ScriptOperation } from "../../src/models/contracts/scripting/scriptingRequest";
import { DataPlaneScripter, dataverseHost } from "../../src/scripting/dataPlaneScripter";
import { MetadataStore } from "../../src/services/metadata/metadataStore";
import { MetadataOfflineError } from "../../src/services/metadata/scriptCatalogSession";
import { DataPlaneErrorCodes, SqlDataPlaneError } from "../../src/services/sqlDataPlane/api";
import { ILogger } from "../../src/sharedInterfaces/logger";

chai.use(sinonChai);

const connection = {
    server: "localhost",
    database: "Shop",
    user: "app",
    password: "",
    authenticationType: "SqlLogin",
} as unknown as IConnectionInfo;
const table: IScriptingObject = { type: "Table", schema: "dbo", name: "Item" };

suite("Data plane scripting", () => {
    let sandbox: sinon.SinonSandbox;
    let store: sinon.SinonStubbedInstance<MetadataStore>;
    let read: sinon.SinonStub;
    let open: sinon.SinonStub;
    let dispose: sinon.SinonStub;
    let isEnabled: boolean;
    let isDataPlaneEnabled: boolean;
    let scripter: DataPlaneScripter;
    const signal = new AbortController().signal;
    const createScripter = () =>
        new DataPlaneScripter({
            lookupPassword: async () => "",
            logger: { info: sandbox.stub(), error: sandbox.stub() } as unknown as ILogger,
            isEnabled: () => isEnabled,
            isDataPlaneEnabled: () => isDataPlaneEnabled,
            store: () => store,
            usesMsalEntraAccounts: () => false,
        });

    setup(() => {
        sandbox = sinon.createSandbox();
        read = sandbox.stub();
        open = sandbox.stub().resolves(new LiveCatalog({ read }));
        dispose = sandbox.stub();
        store = sandbox.createStubInstance(MetadataStore);
        store.acquireScriptCatalog.returns({
            key: { serverFingerprint: "server", database: "Shop" },
            open,
            dispose,
        });
        isEnabled = true;
        isDataPlaneEnabled = true;
        scripter = createScripter();
    });

    teardown(() => sandbox.restore());

    const run = (
        operation: ScriptOperation,
        object = table,
        to: Partial<IConnectionInfo> = {},
        stop = signal,
    ) => scripter.script({ ...connection, ...to } as IConnectionInfo, object, operation, stop);

    async function errorOf(work: Promise<unknown>): Promise<string | undefined> {
        return work.then(
            () => undefined,
            (error: Error) => error.message,
        );
    }

    test("tells why it does not write a script when a setting is off", async () => {
        isEnabled = false;
        isDataPlaneEnabled = false;
        const startedWithout = createScripter();
        expect(await run(ScriptOperation.Create)).to.deep.equal({
            refusal: { reason: "disabled", message: Scripting.needsPreview },
        });
        isEnabled = true;
        isDataPlaneEnabled = true;
        expect(startedWithout.refusal(connection, table, ScriptOperation.Create)).to.deep.equal({
            reason: "reloadRequired",
            message: Scripting.needsReload,
        });
        expect(store.acquireScriptCatalog).to.not.have.been.called;
    });

    test("does not take a script that the engine cannot write", () => {
        const refused = (type: string, operation: ScriptOperation) =>
            scripter.refusal(connection, { ...table, type }, operation)?.reason;
        expect(refused("UserDefinedAggregate", ScriptOperation.Create)).to.equal("notSupported");
        expect(refused("PartitionFunction", ScriptOperation.Alter)).to.equal("notSupported");
        expect(refused("PartitionFunction", ScriptOperation.Create)).to.equal(undefined);
        expect(refused("Table", ScriptOperation.Alter)).to.equal("notSupported");
        expect(refused("View", ScriptOperation.Data)).to.equal("notSupported");
        expect(refused("Table", ScriptOperation.Data)).to.equal(undefined);
        expect(refused("StoredProcedure", ScriptOperation.Execute)).to.equal(undefined);
        const system = (type: string, schema: string, operation: ScriptOperation) =>
            scripter.refusal(connection, { type, schema, name: "x" }, operation)?.reason;
        // The engine shows the definition, and tells that nobody can change it.
        expect(system("View", "sys", ScriptOperation.Create)).to.equal(undefined);
        expect(system("View", "sys", ScriptOperation.Delete)).to.equal(undefined);
        expect(system("View", "INFORMATION_SCHEMA", ScriptOperation.Select)).to.equal(undefined);
        expect(system("StoredProcedure", "sys", ScriptOperation.Execute)).to.equal(undefined);
        expect(refused("ServerLevelLogin", ScriptOperation.DropAndCreate)).to.equal(undefined);
        expect(refused("ServerLevelLogin", ScriptOperation.Alter)).to.equal("notSupported");
        expect(refused("ServerLevelServerTrigger", ScriptOperation.Alter)).to.equal(undefined);
    });

    test("a thing of the server gets the type of its node", async () => {
        const catalog = new LiveCatalog({ read });
        const readObjects = sandbox.stub(catalog, "read").rejects(new Error("Stop here."));
        open.resolves(catalog);
        await run(ScriptOperation.Create, {
            type: "ServerLevelServerRole",
            schema: "",
            name: "Readers",
        });
        expect(readObjects.lastCall.args[0].objects).to.deep.equal([
            { type: "serverRole", schema: undefined, name: "Readers", parent: undefined },
        ]);
    });

    test("does not take a connection that it would open differently", () => {
        const refusalFor = (options: Partial<IConnectionInfo>) =>
            scripter.refusal({ ...connection, ...options }, table, ScriptOperation.Create);
        const refused: [Partial<IConnectionInfo>, string][] = [
            [{ applicationIntent: "ReadOnly" }, "applicationIntent=ReadOnly"],
            [{ hostNameInCertificate: "sql.contoso.com" }, "hostNameInCertificate"],
        ];
        for (const [options, name] of refused) {
            expect(refusalFor(options), name).to.deep.equal({
                reason: "connectionOption",
                message: Scripting.connectionOption(name),
            });
        }
        const same = {
            applicationIntent: "ReadWrite",
            hostNameInCertificate: "",
            connectTimeout: 5,
        };
        expect(refusalFor(same)).to.equal(undefined);
    });

    test("tells why the connection did not open", async () => {
        const refusalOf = async (error: Error) => {
            open.rejects(error);
            const script = await run(ScriptOperation.Select);
            return "refusal" in script ? script.refusal : undefined;
        };
        expect(await refusalOf(new Error("Login failed."))).to.deep.equal({
            reason: "connectionFailed",
            message: Scripting.cannotConnect("Login failed."),
        });
        expect(await refusalOf(new MetadataOfflineError())).to.deep.equal({
            reason: "offline",
            message: Scripting.needsConnection,
        });
        const noSignIn = {
            reason: "authenticationUnsupported",
            message: Scripting.signInNotSupported,
        };
        const { capabilityUnsupported } = DataPlaneErrorCodes;
        expect(
            await refusalOf(new SqlDataPlaneError(capabilityUnsupported, "No Kerberos.", false)),
        ).to.deep.equal(noSignIn);
        expect(dispose).to.have.callCount(3);
        const kerberos = await run(ScriptOperation.Select, table, {
            authenticationType: "ActiveDirectoryDefault",
        });
        expect(kerberos).to.deep.equal({ refusal: noSignIn });
        expect(store.acquireScriptCatalog).to.have.callCount(3);
        expect(read).to.not.have.been.called;
    });

    test("stops at once when it is canceled while the connection opens", async () => {
        open.returns(new Promise(() => undefined));
        const stop = new AbortController();
        const script = errorOf(run(ScriptOperation.Create, table, {}, stop.signal));
        stop.abort();
        expect(await script).to.be.a("string");
        expect(read).to.not.have.been.called;
        expect(dispose).to.have.callCount(1);
    });

    const dataverse = { server: "org.crm4.dynamics.com" };

    test("writes the script", async () => {
        read.resolves([
            {
                columns: ["name", "type_name", "max_length", "precision", "scale", "is_nullable"],
                rows: [["Id", "int", 4, 10, 0, false]],
            },
        ]);
        expect(await run(ScriptOperation.Select, table, dataverse))
            .to.have.property("text")
            .that.contains("SELECT TOP (1000) [Id]");
        expect(store.acquireScriptCatalog.lastCall.args[1]).to.equal("Shop");
        expect(dispose).to.have.callCount(1);
    });

    test("SQL Tools Service gets the script that the engine could not write", async () => {
        for (const error of [
            new SqlReadError("Arithmetic overflow.", "server", 8115),
            new SqlReadError(Scripting.valueTooLong, "server"),
            new TypeError("A mistake in the engine."),
        ]) {
            read.rejects(error);
            expect(await run(ScriptOperation.Select, table, dataverse)).to.deep.equal({
                refusal: { reason: "failed", message: msgScriptingOperationFailed(error.message) },
            });
        }
        const stop = new AbortController();
        read.callsFake(async () => {
            stop.abort();
            throw new Error("Canceled.");
        });
        const canceled = run(ScriptOperation.Select, table, dataverse, stop.signal);
        expect(await errorOf(canceled)).to.be.a("string");
    });

    test("tells the user when another session locks the object", async () => {
        read.rejects(new SqlReadError("Lock request time out period exceeded.", "server", 1222));
        expect(await errorOf(run(ScriptOperation.Select, table, dataverse))).to.equal(
            Scripting.objectLocked("Item"),
        );
    });

    test("tells the user when the object is not there", async () => {
        read.resolves([{ columns: ["name"], rows: [] }]);
        expect(await errorOf(run(ScriptOperation.Select, table, dataverse))).to.equal(
            Scripting.objectNotFound("Item"),
        );
    });

    test("asks for a token of the Dataverse organization, and of Azure SQL for other servers", async () => {
        const acquire = sandbox
            .stub(entra, "acquireTokenFromVscodeAccountForResource")
            .resolves({ token: { token: "secret" } } as entra.VscodeEntraSqlTokenInfo);
        open.rejects(new Error("Not now."));
        const resourceOf = async (server: string) => {
            await run(ScriptOperation.Select, table, { server, authenticationType: "AzureMFA" });
            await store.acquireScriptCatalog.lastCall.args[0].auth.tokenProvider?.();
            return acquire.lastCall.args[0];
        };
        expect(await resourceOf("org.crm4.dynamics.com")).to.equal(
            "https://org.crm4.dynamics.com/",
        );
        expect(await resourceOf("shop.database.windows.net")).to.equal(
            entra.getCloudResourceEndpoint("sqlResource"),
        );
    });

    test("knows a Dataverse server by its host name", () => {
        expect(dataverseHost("org.crm.dynamics.com")).to.equal("org.crm.dynamics.com");
        expect(dataverseHost("tcp:ORG.crm4.dynamics.com,5558")).to.equal("org.crm4.dynamics.com");
        expect(dataverseHost("org.crm.microsoftdynamics.us")).to.equal(
            "org.crm.microsoftdynamics.us",
        );
        expect(dataverseHost("org.crm.dynamics.com.example.org")).to.equal(undefined);
        expect(dataverseHost("org.database.windows.net")).to.equal(undefined);
        expect(dataverseHost(undefined)).to.equal(undefined);
    });
});
