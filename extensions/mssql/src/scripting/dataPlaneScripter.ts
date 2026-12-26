/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * "Script as" on the SQL data plane. The engine is `sql-core/scripting`, and its facts come from the
 * shared metadata store. This file knows the connections and types of Object Explorer.
 */

import { IConnectionInfo, IScriptingObject } from "vscode-mssql";
import { ScriptObjectRef, ScriptObjectType, canScript } from "sql-core/scripting";
import { getUseMsalEntraMfaAuthConfig } from "../azure/utils";
import {
    acquireTokenFromVscodeAccountForResource,
    getSqlLoginResource,
    isDataverseHost,
} from "../azure/vscodeEntraMfaUtils";
import { Scripting, msgScriptingOperationFailed } from "../constants/locConstants";
import { ScriptOperation } from "../models/contracts/scripting/scriptingRequest";
import { vscodeAccountTokenSource } from "../performance/performanceConnections";
import { PrivatePreviewFeature, previewService } from "../previews/previewService";
import { MetadataStore, ScriptCatalogLease } from "../services/metadata/metadataStore";
import { MetadataStoreService } from "../services/metadata/metadataStoreService";
import {
    ProfileSecretSource,
    ProfileTokenSource,
    StoredConnectionProfile,
    UnsupportedProfileAuthenticationError,
    prepareConnection,
    profilePrincipal,
} from "../services/metadata/profileAuthAdapter";
import { MetadataOfflineError } from "../services/metadata/scriptCatalogSession";
import { DataPlaneErrorCodes, SqlDataPlaneError } from "../services/sqlDataPlane/api";
import { ILogger } from "../sharedInterfaces/logger";
import { getErrorMessage } from "../utils/utils";
import { serverTypes } from "./scriptMenu";
import { isScriptingV2Enabled } from "./scriptingPreview";
import { EngineOperation, ScriptObjectError, untilAborted, writeScript } from "./scriptWriter";

/** The type names of Object Explorer and of the search results. A thing of the server has the type of its node. */
const objectTypes: Readonly<Record<string, ScriptObjectType>> = {
    Table: "table",
    View: "view",
    StoredProcedure: "procedure",
    UserDefinedFunction: "function",
    ScalarValuedFunction: "function",
    TableValuedFunction: "function",
    Trigger: "trigger",
    DdlTrigger: "databaseTrigger",
    DatabaseDdlTrigger: "databaseTrigger",
    Index: "index",
    ForeignKey: "foreignKey",
    Check: "check",
    Statistic: "statistic",
    Schema: "schema",
    User: "user",
    Role: "role",
    DatabaseRole: "role",
    ApplicationRole: "applicationRole",
    Synonym: "synonym",
    Sequence: "sequence",
    UserDefinedDataType: "dataType",
    UserDefinedTableType: "tableType",
    XmlSchemaCollection: "xmlSchemaCollection",
    PartitionFunction: "partitionFunction",
    PartitionScheme: "partitionScheme",
    SecurityPolicy: "securityPolicy",
    Default: "boundDefault",
    Rule: "boundRule",
    ColumnMasterKey: "columnMasterKey",
    ColumnEncryptionKey: "columnEncryptionKey",
    ExternalDataSource: "externalDataSource",
    ...Object.fromEntries(Object.entries(serverTypes).map(([node, { type }]) => [node, type])),
};

export const engineOperations: Readonly<Record<ScriptOperation, EngineOperation>> = {
    [ScriptOperation.Select]: "select",
    [ScriptOperation.Create]: "create",
    [ScriptOperation.Insert]: "insert",
    [ScriptOperation.Update]: "update",
    [ScriptOperation.Delete]: "drop",
    [ScriptOperation.Execute]: "execute",
    [ScriptOperation.Alter]: "alter",
    [ScriptOperation.DeleteRows]: "delete",
    [ScriptOperation.DropAndCreate]: "dropAndCreate",
    [ScriptOperation.CreateOrAlter]: "createOrAlter",
    [ScriptOperation.Data]: "data",
    [ScriptOperation.Merge]: "merge",
    [ScriptOperation.CrudProcedures]: "crudProcedures",
    [ScriptOperation.Refresh]: "refresh",
};

/** Why the data plane does not write a script. */
export interface ScriptRefusal {
    readonly reason:
        | "disabled"
        | "reloadRequired"
        | "notSupported"
        | "connectionOption"
        | "authenticationUnsupported"
        | "offline"
        | "connectionFailed"
        | "failed";
    /** Localized text, for a script that SQL Tools Service cannot write either. */
    readonly message: string;
}

export type DataPlaneScript = { readonly text: string } | { readonly refusal: ScriptRefusal };

export interface DataPlaneScripterDependencies {
    lookupPassword(connection: IConnectionInfo): Promise<string>;
    readonly logger: ILogger;
    /** `mssql.scripting.v2.enabled`, and the data plane. */
    readonly isEnabled?: () => boolean;
    readonly isDataPlaneEnabled?: () => boolean;
    readonly store?: () => Pick<MetadataStore, "acquireScriptCatalog">;
    readonly tokens?: ProfileTokenSource;
    readonly usesMsalEntraAccounts?: () => boolean;
}

export class DataPlaneScripter {
    private readonly _secrets: ProfileSecretSource;
    private readonly _isEnabled: () => boolean;
    /** SQL Tools Service starts the data plane only at startup, so a later change needs a reload. */
    private readonly _wasDataPlaneEnabledAtActivation: boolean;

    constructor(private readonly _dependencies: DataPlaneScripterDependencies) {
        this._isEnabled = _dependencies.isEnabled ?? isScriptingV2Enabled;
        this._wasDataPlaneEnabledAtActivation =
            _dependencies.isDataPlaneEnabled?.() ??
            previewService.isPrivatePreviewEnabled(PrivatePreviewFeature.SqlDataPlane);
        this._secrets = {
            lookupPassword: async (credentials) => {
                return _dependencies.lookupPassword(credentials as IConnectionInfo);
            },
        };
    }

    /** Why the data plane cannot write this script, as far as it can tell without a connection. */
    public refusal(
        connection: IConnectionInfo,
        object: IScriptingObject,
        operation: ScriptOperation,
    ): ScriptRefusal | undefined {
        if (!this._isEnabled()) {
            return refuse("disabled");
        }
        if (!this._wasDataPlaneEnabledAtActivation) {
            return refuse("reloadRequired");
        }
        const type = objectTypes[object.type];
        const wanted = engineOperations[operation];
        const isSupported =
            type && (wanted === "data" ? type === "table" : wanted && canScript(type, wanted));
        if (!isSupported) {
            return refuse("notSupported");
        }
        const option = unsupportedOption(connection);
        return option ? refuse("connectionOption", option) : undefined;
    }

    /** Writes the script, or tells why SQL Tools Service must do it. Rejects when it is canceled. */
    public async script(
        connection: IConnectionInfo,
        object: IScriptingObject,
        operation: ScriptOperation,
        signal: AbortSignal,
    ): Promise<DataPlaneScript> {
        const refusal = this.refusal(connection, object, operation);
        if (refusal) {
            return { refusal };
        }
        const refused = (reason: ScriptRefusal["reason"], error: unknown) => {
            const detail = getErrorMessage(error);
            this._dependencies.logger.info(`No script on the data plane: ${reason} ${detail}`);
            return { refusal: refuse(reason, detail) };
        };
        let lease: ScriptCatalogLease;
        try {
            lease = this.acquire(connection);
        } catch (error) {
            return refused(openRefusal(error), error);
        }
        try {
            // Cancel does not wait for the connection.
            const catalog = await untilAborted(lease.open(), signal).catch((error: unknown) => {
                throw signal.aborted ? error : new OpenError(error);
            });
            const ref: ScriptObjectRef = {
                type: objectTypes[object.type],
                schema: object.schema || undefined,
                name: object.name,
                parent: object.parentName || undefined,
            };
            const endpoint = dataverseHost(connection.server) ? "dataverse" : "sql";
            const text = await writeScript(catalog, ref, engineOperations[operation], {
                endpoint,
                signal,
            });
            return { text };
        } catch (error) {
            if (signal.aborted || error instanceof ScriptObjectError) {
                throw error;
            }
            // SQL Tools Service can still have an answer, so an error here does not end the script.
            return error instanceof OpenError
                ? refused(openRefusal(error.reason), error.reason)
                : refused("failed", error);
        } finally {
            lease.dispose();
        }
    }

    private acquire(connection: IConnectionInfo): ScriptCatalogLease {
        const prepared = prepareConnection(
            connection as unknown as StoredConnectionProfile,
            this._secrets,
            this._dependencies.tokens ?? tokenSource,
        );
        const usesMsal = this._dependencies.usesMsalEntraAccounts ?? getUseMsalEntraMfaAuthConfig;
        if (prepared.authKind === "aad" && usesMsal()) {
            throw new UnsupportedProfileAuthenticationError("AzureMFA with an MSAL account");
        }
        const store = this._dependencies.store?.() ?? MetadataStoreService.get().store();
        return store.acquireScriptCatalog(prepared, connection.database ?? "");
    }
}

/**
 * The data plane ignores these options. Without them, the session could open on the primary replica, or
 * the server's certificate would have the wrong name.
 */
function unsupportedOption(connection: IConnectionInfo): string | undefined {
    if (connection.hostNameInCertificate) {
        return "hostNameInCertificate";
    }
    const isReadOnly = connection.applicationIntent?.toLowerCase() === "readonly";
    return isReadOnly ? "applicationIntent=ReadOnly" : undefined;
}

/** The connection did not open. */
class OpenError extends Error {
    constructor(readonly reason: unknown) {
        super(getErrorMessage(reason));
    }
}

function openRefusal(error: unknown): ScriptRefusal["reason"] {
    if (error instanceof MetadataOfflineError) {
        return "offline";
    }
    const isUnsupported =
        error instanceof UnsupportedProfileAuthenticationError ||
        (error instanceof SqlDataPlaneError &&
            error.code === DataPlaneErrorCodes.capabilityUnsupported);
    return isUnsupported ? "authenticationUnsupported" : "connectionFailed";
}

/** The host of a Dataverse organization, which takes only plain SELECT statements. */
export function dataverseHost(server: string | undefined): string | undefined {
    const host = (server ?? "").toLowerCase().replace(/^tcp:/, "").split(",")[0].trim();
    return isDataverseHost(host) ? host : undefined;
}

/** Dataverse takes a token for the organization, and every other server a token for Azure SQL. */
const tokenSource: ProfileTokenSource = {
    async acquireSqlAccessToken(profile) {
        const host = dataverseHost(profile.server);
        if (!host) {
            return vscodeAccountTokenSource.acquireSqlAccessToken(profile);
        }
        const { token } = await acquireTokenFromVscodeAccountForResource(
            getSqlLoginResource(`https://${host}/`, host),
            profile.accountId,
            profile.tenantId,
            profilePrincipal(profile),
        );
        return token.token;
    },
};

function refuse(reason: ScriptRefusal["reason"], detail = ""): ScriptRefusal {
    const message = {
        disabled: Scripting.needsPreview,
        reloadRequired: Scripting.needsReload,
        notSupported: Scripting.notSupported,
        connectionOption: Scripting.connectionOption(detail),
        authenticationUnsupported: Scripting.signInNotSupported,
        offline: Scripting.needsConnection,
        connectionFailed: Scripting.cannotConnect(detail),
        failed: msgScriptingOperationFailed(detail),
    }[reason];
    return { reason, message };
}
