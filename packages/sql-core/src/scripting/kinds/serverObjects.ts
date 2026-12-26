/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** Credentials, cryptographic providers, endpoints and error messages. */

import { defineQuery, flag, number, text } from "../catalog";
import {
    ObjectKind,
    Step,
    Target,
    dropBy,
    listNames,
    readDefinition,
    viewDefinition,
} from "../context";
import { literal, quote } from "../format";
import { permissionReads, permissionsOn } from "./serverPrincipals";

const isIn =
    (view: string) =>
    ({ ref }: Target): string =>
        `SELECT * FROM sys.${view} WHERE name = ${literal(ref.name)}`;

const credentials = defineQuery({
    from: "credentials c",
    joins: [["cryptographic_providers cp", "cp.provider_id = c.target_id"]],
    columns: {
        id: number("c.credential_id"),
        identity: text("c.credential_identity"),
        provider: text("cp.name"),
        isForProvider: flag("CASE WHEN c.target_id IS NULL THEN 0 ELSE 1 END"),
    },
    where: ["{credential:c.credential_id}"],
});
const dropCredential = dropBy("CREDENTIAL", isIn("credentials"), false);
export const credential: ObjectKind = {
    inSchema: false,
    serverPermissions: [...readDefinition, "ALTER ANY CREDENTIAL"],
    ids: ({ name }) => ({
        credential: `(SELECT f.credential_id FROM sys.credentials AS f WHERE f.name = ${name})`,
    }),
    list: listNames("credentials"),
    key: "credential",
    reads: () => [credentials],
    create: (ctx, target) => {
        const { ids, name } = target;
        const [row] = ctx.rows.by(credentials, "id", ids.credential);
        if (!row) {
            return undefined;
        }
        // The catalog does not tell if there is a secret. Only a managed identity never has one.
        const hasSecret = row.identity?.toLowerCase() !== "managed identity";
        if (hasSecret) {
            ctx.note({ code: "password", object: name });
        }
        if (row.isForProvider && row.provider === undefined) {
            ctx.note({ code: "noPermission", object: name, detail: viewDefinition });
            return [];
        }
        const secret = hasSecret ? ", SECRET = N'<password>'" : "";
        const provider = row.provider ? ` FOR CRYPTOGRAPHIC PROVIDER ${quote(row.provider)}` : "";
        return [
            {
                stage: "object",
                exists: dropCredential.exists(target),
                sql: [
                    `CREATE CREDENTIAL ${name} WITH IDENTITY = ${literal(row.identity)}${secret}${provider}`,
                ],
            },
        ];
    },
    drop: dropCredential,
};

const providers = defineQuery({
    from: "cryptographic_providers cp",
    columns: {
        id: number("cp.provider_id"),
        file: text("cp.dll_path"),
        isOn: flag("cp.is_enabled"),
    },
    where: ["{cryptographicProvider:cp.provider_id}"],
});
const dropProvider = dropBy("CRYPTOGRAPHIC PROVIDER", isIn("cryptographic_providers"), false);
export const cryptographicProvider: ObjectKind = {
    inSchema: false,
    serverPermissions: [viewDefinition],
    ids: ({ name }) => ({
        cryptographicProvider: `(SELECT f.provider_id FROM sys.cryptographic_providers AS f WHERE f.name = ${name})`,
    }),
    list: listNames("cryptographic_providers"),
    key: "cryptographicProvider",
    reads: () => [providers],
    create: (ctx, target) => {
        const [row] = ctx.rows.by(providers, "id", target.ids.cryptographicProvider);
        const { name } = target;
        return (
            row && [
                {
                    stage: "object",
                    exists: dropProvider.exists(target),
                    sql: [
                        `CREATE CRYPTOGRAPHIC PROVIDER ${name} FROM FILE = ${literal(row.file)}`,
                        ...(row.isOn === false
                            ? [`ALTER CRYPTOGRAPHIC PROVIDER ${name} DISABLE`]
                            : []),
                    ],
                },
            ]
        );
    },
    drop: dropProvider,
};

const inMaster = (id: string): string =>
    `(SELECT f.name FROM master.sys.certificates AS f WHERE f.certificate_id = ${id})`;
const endpoints = defineQuery({
    from: "endpoints e",
    joins: [
        ["server_principals ow", "ow.principal_id = e.principal_id"],
        ["tcp_endpoints t", "t.endpoint_id = e.endpoint_id"],
        ["database_mirroring_endpoints m", "m.endpoint_id = e.endpoint_id"],
        ["service_broker_endpoints b", "b.endpoint_id = e.endpoint_id"],
    ],
    columns: {
        id: number("e.endpoint_id"),
        type: text("e.type_desc"),
        protocol: text("e.protocol_desc"),
        state: text("e.state_desc"),
        owner: text("ow.name"),
        port: number("t.port"),
        address: text("t.ip_address"),
        role: text("m.role_desc"),
        authentication: text("ISNULL(m.connection_auth_desc, b.connection_auth_desc)"),
        encryption: text("ISNULL(m.encryption_algorithm_desc, b.encryption_algorithm_desc)"),
        certificate: text(
            `ISNULL(${inMaster("m.certificate_id")}, ${inMaster("b.certificate_id")})`,
        ),
        isForwarding: flag("b.is_message_forwarding_enabled"),
        forwardSize: number("b.message_forwarding_size"),
        /** Everybody may connect to the first T-SQL endpoint, `TSQL Default TCP`. */
        isOpen: flag(
            "CASE WHEN EXISTS (SELECT * FROM sys.server_permissions AS f WHERE f.class = 105 AND f.major_id = 4 AND f.grantee_principal_id = 2 AND f.permission_name = N'CONNECT' AND f.state = 'G') THEN 1 ELSE 0 END",
        ),
    },
    where: ["{endpoint:e.endpoint_id}"],
});
/** Lower IDs are the ones that every server has. */
const firstEndpointId = 65536;

/** `NEGOTIATE, CERTIFICATE` as `WINDOWS NEGOTIATE CERTIFICATE [name]`. */
const authenticationText = (types: string, certificate: string | undefined): string =>
    types
        .split(", ")
        .map((type) =>
            type === "CERTIFICATE" ? `${type} ${quote(certificate)}` : `WINDOWS ${type}`,
        )
        .join(" ");

/** `NONE, AES` as `SUPPORTED ALGORITHM AES`: encryption is not a must. */
function encryptionText(algorithms: string): string {
    const all = algorithms.split(", ");
    const used = all.filter((algorithm) => algorithm !== "NONE");
    return used.length
        ? `${used.length === all.length ? "REQUIRED" : "SUPPORTED"} ALGORITHM ${used.join(" ")}`
        : "DISABLED";
}

/** The server takes this permission away each time that somebody makes a T-SQL endpoint. */
const openDefault: Step = {
    stage: "grant",
    sql: ["GRANT CONNECT ON ENDPOINT::[TSQL Default TCP] TO [public]"],
};

const dropEndpoint = dropBy("ENDPOINT", isIn("endpoints"), false);
const isSystemEndpoint = ({ ids }: Target): boolean => (ids.endpoint ?? 0) < firstEndpointId;
export const endpoint: ObjectKind = {
    inSchema: false,
    serverPermissions: [viewDefinition, "ALTER ANY ENDPOINT"],
    ids: ({ name }) => ({
        endpoint: `(SELECT f.endpoint_id FROM sys.endpoints AS f WHERE f.name = ${name})`,
    }),
    list: listNames("endpoints", `f.endpoint_id >= ${firstEndpointId}`),
    key: "endpoint",
    reads: () => [endpoints, ...permissionReads],
    create: (ctx, target) => {
        const { ids, name } = target;
        const [row] = ctx.rows.by(endpoints, "id", ids.endpoint);
        if (!row) {
            return undefined;
        }
        if (isSystemEndpoint(target)) {
            ctx.note({ code: "unsupported", object: name, feature: "systemObject" });
            return [];
        }
        const { type, authentication = "", certificate } = row;
        const isSecured = type === "SERVICE_BROKER" || type === "DATABASE_MIRRORING";
        const needsCertificate = authentication.includes("CERTIFICATE");
        if (row.protocol !== "TCP" || (type !== "TSQL" && !isSecured)) {
            ctx.note({ code: "unsupported", object: name, feature: "operation" });
            return [];
        }
        if (needsCertificate && certificate === undefined) {
            ctx.note({ code: "noPermission", object: name, detail: viewDefinition });
            return [];
        }
        const { address } = row;
        const ip = address?.includes(":") ? `('${address}')` : address ? `(${address})` : "ALL";
        const settings = [
            ...(isSecured
                ? [
                      `AUTHENTICATION = ${authenticationText(authentication, certificate)}`,
                      `ENCRYPTION = ${encryptionText(row.encryption ?? "NONE")}`,
                  ]
                : []),
            ...(row.role ? [`ROLE = ${row.role}`] : []),
            ...(type === "SERVICE_BROKER"
                ? [
                      `MESSAGE_FORWARDING = ${row.isForwarding ? "ENABLED" : "DISABLED"}`,
                      ...(row.forwardSize ? [`MESSAGE_FORWARD_SIZE = ${row.forwardSize}`] : []),
                  ]
                : []),
        ];
        const lines = [
            `CREATE ENDPOINT ${name}`,
            ...(ctx.wants("owners") && row.owner ? [`AUTHORIZATION ${quote(row.owner)}`] : []),
            `STATE = ${row.state}`,
            `AS TCP (LISTENER_PORT = ${row.port}, LISTENER_IP = ${ip})`,
            `FOR ${type} (${settings.join(", ")})`,
        ];
        return [
            {
                stage: "object",
                exists: dropEndpoint.exists(target),
                sql: [lines.join("\n")],
            },
            ...(ctx.replaces && type === "TSQL" && row.isOpen ? [openDefault] : []),
            ...permissionsOn(ctx, target, 105, ids.endpoint),
        ];
    },
    drop: {
        ...dropEndpoint,
        sql: (ctx, target, check) => {
            if (isSystemEndpoint(target)) {
                ctx.note({ code: "unsupported", object: target.name, feature: "systemObject" });
                return [];
            }
            return dropEndpoint.sql(ctx, target, check);
        },
    },
};

/** The language of the first version of each message. */
const english = 1033;
const messages = defineQuery({
    from: "messages m",
    columns: {
        id: number("m.message_id"),
        languageId: number("m.language_id"),
        language: text(
            "(SELECT TOP (1) f.name FROM sys.syslanguages AS f WHERE f.msglangid = m.language_id ORDER BY f.langid)",
        ),
        severity: number("m.severity"),
        isLogged: flag("m.is_event_logged"),
        text: text("m.text"),
    },
    where: ["{message:m.message_id}"],
    order: [`CASE m.language_id WHEN ${english} THEN 0 ELSE 1 END`, "m.language_id"],
});
const messageExists = ({ ref }: Target): string =>
    `SELECT * FROM sys.messages WHERE message_id = ${Number(ref.name)}`;
/** The name of an error message is its number. */
export const errorMessage: ObjectKind = {
    inSchema: false,
    // Every login can read them.
    serverPermissions: ["CONNECT SQL"],
    ids: ({ name }) => ({
        message: `(SELECT TOP (1) f.message_id FROM sys.messages AS f WHERE f.message_id > 50000 AND f.message_id = TRY_CONVERT(int, ${name}))`,
    }),
    list: "SELECT DISTINCT NULL AS schemaName, CONVERT(nvarchar(20), f.message_id) AS objectName, NULL AS parentName FROM sys.messages AS f WHERE f.message_id > 50000",
    key: "message",
    reads: () => [messages],
    create: (ctx, target) => {
        const rows = ctx.rows.by(messages, "id", target.ids.message);
        return rows.length === 0
            ? undefined
            : rows.map((row) => ({
                  stage: "object",
                  exists: `${messageExists(target)} AND language_id = ${row.languageId}`,
                  sql: [
                      `EXEC master.dbo.sp_addmessage @msgnum=${row.id}, @severity=${row.severity}, @msgtext=${literal(row.text)}, ` +
                          `@lang=${literal(row.language)}, @with_log=N'${row.isLogged ? "TRUE" : "FALSE"}'`,
                  ],
              }));
    },
    drop: {
        sql: (_, { ref }) => [
            `EXEC master.dbo.sp_dropmessage @msgnum=${Number(ref.name)}, @lang=N'all'`,
        ],
        exists: messageExists,
        hasIfExists: false,
    },
};
