/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { Row, defineQuery, flag, number, text } from "../catalog";
import { Context, ObjectKind, Target, listNames, viewDefinition } from "../context";
import { literal } from "../format";

/** An option of `sp_serveroption` in `sys.servers`, and the value that a new linked server has. */
const options = {
    "collation compatible": { column: flag("s.is_collation_compatible"), first: false },
    "data access": { column: flag("s.is_data_access_enabled"), first: true },
    dist: { column: flag("s.is_distributor"), first: false },
    pub: { column: flag("s.is_publisher"), first: false },
    rpc: { column: flag("s.is_remote_login_enabled"), first: false },
    "rpc out": { column: flag("s.is_rpc_out_enabled"), first: false },
    sub: { column: flag("s.is_subscriber"), first: false },
    "connect timeout": { column: number("s.connect_timeout"), first: 0 },
    "collation name": { column: text("s.collation_name"), first: undefined },
    "lazy schema validation": { column: flag("s.lazy_schema_validation"), first: false },
    "query timeout": { column: number("s.query_timeout"), first: 0 },
    "use remote collation": { column: flag("s.uses_remote_collation"), first: true },
    "remote proc transaction promotion": {
        column: flag("s.is_remote_proc_transaction_promotion_enabled"),
        first: true,
    },
} as const;
type OptionName = keyof typeof options;
const optionNames = Object.keys(options) as OptionName[];
const optionColumns = Object.fromEntries(
    optionNames.map((name) => [name, options[name].column]),
) as { readonly [N in OptionName]: (typeof options)[N]["column"] };

const servers = defineQuery({
    from: "servers s",
    columns: {
        id: number("s.server_id"),
        product: text("s.product"),
        provider: text("s.provider"),
        source: text("s.data_source"),
        location: text("s.location"),
        providerText: text("s.provider_string"),
        catalog: text("s.catalog"),
        ...optionColumns,
    },
    where: ["{linkedServer:s.server_id}"],
});

/** The local ID 0 is for every login that has no row of its own. */
export const linkedLogins = defineQuery({
    from: "linked_logins ll",
    joins: [
        ["servers s", "s.server_id = ll.server_id AND s.is_linked = 1", "inner"],
        ["server_principals l", "l.principal_id = ll.local_principal_id"],
    ],
    columns: {
        serverId: number("ll.server_id"),
        server: text("s.name"),
        loginId: number("ll.local_principal_id"),
        login: text("l.name"),
        usesOwn: flag("ll.uses_self_credential"),
        remoteName: text("ll.remote_name"),
    },
    where: ["({linkedServer:ll.server_id} OR {serverPrincipal:ll.local_principal_id})"],
    order: ["s.name", "ll.local_principal_id"],
});

/** `sp_addlinkedsrvlogin`. The remote password is not in the catalog. */
export function linkedLoginText(
    ctx: Context,
    { server, loginId, login, usesOwn, remoteName }: Row<typeof linkedLogins>,
    object: string,
): string[] {
    // Without its name, a login would look like the row for every login.
    if (loginId !== 0 && login === undefined) {
        ctx.note({ code: "noPermission", object, detail: viewDefinition });
        return [];
    }
    const local = login === undefined ? "NULL" : literal(login);
    const add =
        `EXEC master.dbo.sp_addlinkedsrvlogin @rmtsrvname=${literal(server)}, ` +
        `@useself=N'${usesOwn ? "True" : "False"}', @locallogin=${local}`;
    if (usesOwn || remoteName === undefined) {
        return [add];
    }
    ctx.note({ code: "password", object });
    const user = literal(remoteName);
    // On a server that has this login already, it would lose its password.
    const exists =
        "SELECT * FROM sys.linked_logins AS l JOIN sys.servers AS s ON s.server_id = l.server_id " +
        `WHERE s.name = ${literal(server)} AND l.local_principal_id = ${login === undefined ? 0 : `SUSER_ID(${local})`} AND l.remote_name = ${user}`;
    return [`IF NOT EXISTS (${exists})\n    ${add}, @rmtuser=${user}, @rmtpassword=N'<password>'`];
}

const exists = ({ ref }: Target): string =>
    `SELECT * FROM sys.servers WHERE is_linked = 1 AND name = ${literal(ref.name)}`;

/** The server sets the provider and the source of this product. */
const sqlServer = "SQL Server";

export const linkedServer: ObjectKind = {
    inSchema: false,
    // Without it, the server hides the provider string.
    serverPermissions: ["ALTER ANY LINKED SERVER"],
    ids: ({ name }) => ({
        linkedServer: `(SELECT f.server_id FROM sys.servers AS f WHERE f.is_linked = 1 AND f.name = ${name})`,
    }),
    list: listNames("servers", "f.is_linked = 1"),
    key: "linkedServer",
    reads: () => [servers, linkedLogins],
    create: (ctx, target) => {
        const { ids, name } = target;
        const [row] = ctx.rows.by(servers, "id", ids.linkedServer);
        if (!row) {
            return undefined;
        }
        const server = literal(target.ref.name);
        const isSqlServer = row.product === sqlServer;
        const given = (argument: string, value: string | undefined): string[] =>
            value === undefined ? [] : [`@${argument}=${literal(value)}`];
        const add = [
            `@server=${server}`,
            `@srvproduct=${literal(row.product)}`,
            ...(isSqlServer
                ? []
                : [
                      ...given("provider", row.provider),
                      ...given("datasrc", row.source),
                      ...given("location", row.location),
                      ...given("provstr", row.providerText),
                      ...given("catalog", row.catalog),
                  ]),
        ];
        const isRenamed = isSqlServer && row.source !== undefined && row.source !== target.ref.name;
        const logins = ctx.rows.by(linkedLogins, "serverId", row.id);
        const isForAll = (own: (typeof logins)[number]): boolean => own.loginId === 0;
        const changed = optionNames.filter((option) => row[option] !== options[option].first);
        return [
            {
                stage: "object",
                exists: exists(target),
                sql: [
                    `EXEC master.dbo.sp_addlinkedserver ${add.join(", ")}`,
                    ...(isRenamed
                        ? [
                              `EXEC sys.sp_setnetname @server=${server}, @netname=${literal(row.source)}`,
                          ]
                        : []),
                    // A new linked server lets every login use its own name there.
                    ...(logins.some(isForAll) || target.isVisible === false
                        ? []
                        : [
                              `EXEC master.dbo.sp_droplinkedsrvlogin @rmtsrvname=${server}, @locallogin=NULL`,
                          ]),
                    ...logins
                        .filter((own) => !(isForAll(own) && own.usesOwn))
                        .flatMap((own) => linkedLoginText(ctx, own, name)),
                    ...changed.map(
                        (option) =>
                            `EXEC master.dbo.sp_serveroption @server=${server}, @optname=N'${option}', @optvalue=${literal(String(row[option]))}`,
                    ),
                ],
            },
        ];
    },
    drop: {
        sql: (_, { ref }) => [
            `EXEC master.dbo.sp_dropserver @server=${literal(ref.name)}, @droplogins='droplogins'`,
        ],
        exists,
        hasIfExists: false,
    },
};
