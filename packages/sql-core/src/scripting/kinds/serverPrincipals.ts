/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** Logins and server roles, and the permissions on things of the server. */

import { AnyQuery, Row, defineQuery, flag, number, text } from "../catalog";
import {
    Context,
    DropWriter,
    ObjectKind,
    Step,
    Target,
    dropBy,
    listNames,
    readDefinition,
    viewDefinition,
} from "../context";
import { byGrantor } from "../extras";
import { literal, quote } from "../format";
import { linkedLoginText, linkedLogins } from "./linkedServers";

const principals = defineQuery({
    from: "server_principals sp",
    joins: [["server_principals ow", "ow.principal_id = sp.owning_principal_id"]],
    columns: {
        id: number("sp.principal_id"),
        type: text("RTRIM(sp.type)"),
        isFixedRole: flag("sp.is_fixed_role"),
        isDisabled: flag("sp.is_disabled"),
        database: text("sp.default_database_name"),
        language: text("sp.default_language_name"),
        owner: text("ow.name"),
    },
    where: ["{serverPrincipal:sp.principal_id}"],
});
/** The logins with a password. Azure SQL Database has them only here, and only in `master`. */
const sqlLogins = defineQuery({
    from: "sql_logins l",
    columns: {
        id: number("l.principal_id"),
        type: text("RTRIM(l.type)"),
        sid: text("CONVERT(varchar(200), l.sid, 1)"),
        isDisabled: flag("l.is_disabled"),
        database: text("l.default_database_name"),
        language: text("l.default_language_name"),
        checksExpiration: flag("l.is_expiration_checked"),
        checksPolicy: flag("l.is_policy_checked"),
    },
    where: ["{serverPrincipal:l.principal_id}"],
});

const members = defineQuery({
    from: "server_role_members rm",
    joins: [
        ["server_principals r", "r.principal_id = rm.role_principal_id", "inner"],
        ["server_principals u", "u.principal_id = rm.member_principal_id"],
        ["sql_logins l", "l.principal_id = rm.member_principal_id"],
    ],
    columns: {
        roleId: number("rm.role_principal_id"),
        memberId: number("rm.member_principal_id"),
        role: text("r.name"),
        member: text("ISNULL(u.name, l.name)"),
    },
    where: ["({serverPrincipal:rm.member_principal_id} OR {serverPrincipal:rm.role_principal_id})"],
    order: ["rm.member_principal_id", "r.name"],
});

const loginCredentials = defineQuery({
    from: "server_principal_credentials pc",
    joins: [
        ["credentials c", "c.credential_id = pc.credential_id", "inner"],
        ["server_principals l", "l.principal_id = pc.principal_id", "inner"],
    ],
    columns: {
        loginId: number("pc.principal_id"),
        name: text("c.name"),
        /** The one that the login uses. The others are for cryptographic providers. */
        isMain: flag("CASE WHEN l.credential_id = pc.credential_id THEN 1 ELSE 0 END"),
    },
    where: ["{serverPrincipal:pc.principal_id}"],
    order: ["c.name"],
});

const credentialSteps = (ctx: Context, { ids, name }: Target): Step[] =>
    ctx.rows.by(loginCredentials, "loginId", ids.serverPrincipal).map((row) => ({
        stage: "constraint",
        sql: [
            `ALTER LOGIN ${name} ${row.isMain ? "WITH CREDENTIAL =" : "ADD CREDENTIAL"} ${quote(row.name)}`,
        ],
    }));

const permissions = defineQuery({
    from: "server_permissions p",
    joins: [
        ["server_principals g", "g.principal_id = p.grantee_principal_id", "inner"],
        ["server_principals r", "r.principal_id = p.grantor_principal_id"],
        ["server_principals o", "p.class = 101 AND o.principal_id = p.major_id"],
        ["endpoints e", "p.class = 105 AND e.endpoint_id = p.major_id"],
    ],
    columns: {
        class: number("p.class"),
        majorId: number("p.major_id"),
        granteeId: number("p.grantee_principal_id"),
        permission: text("p.permission_name"),
        state: text("RTRIM(p.state)"),
        grantee: text("g.name"),
        grantorId: number("p.grantor_principal_id"),
        grantor: text("r.name"),
        principal: text("o.name"),
        principalType: text("RTRIM(o.type)"),
        endpoint: text("e.name"),
    },
    where: [
        "({serverPrincipal:p.grantee_principal_id} OR (p.class = 101 AND {serverPrincipal:p.major_id}) OR (p.class = 105 AND {endpoint:p.major_id}))",
    ],
    order: ["g.name", "p.class", "p.permission_name"],
});
export const permissionReads: readonly AnyQuery[] = [permissions];

const saId = 1;
const verbs: Record<string, string> = { D: "DENY", G: "GRANT", W: "GRANT", R: "REVOKE" };

/** The thing that a permission is about, as T-SQL. Undefined for one that this code does not know. */
function placeOf(row: Row<typeof permissions>): string | undefined {
    switch (row.class) {
        case 100:
            return "";
        case 101:
            return (
                row.principal &&
                ` ON ${row.principalType === "R" ? "SERVER ROLE" : "LOGIN"}::${quote(row.principal)}`
            );
        case 105:
            return row.endpoint && ` ON ENDPOINT::${quote(row.endpoint)}`;
        default:
            return undefined;
    }
}

function permissionSteps(
    ctx: Context,
    target: Target,
    rows: readonly Row<typeof permissions>[],
): Step[] {
    return byGrantor(rows).flatMap((row): Step[] => {
        const place = placeOf(row);
        if (place === undefined) {
            ctx.note({ code: "unsupported", object: target.name, feature: "permission" });
            return [];
        }
        const sql =
            `${verbs[row.state ?? "G"]} ${row.permission}${place} TO ${quote(row.grantee)}` +
            (row.state === "W" ? " WITH GRANT OPTION" : "") +
            (row.grantor && row.grantorId !== saId ? ` AS ${quote(row.grantor)}` : "");
        return [{ stage: "grant", sql: [sql] }];
    });
}

/**
 * The server does not drop a login or a role that gave a permission to others. The ones on itself go
 * away with it, so they are no reason to keep it.
 */
const revokeOwn = (ctx: Context, { ids: { serverPrincipal: id } }: Target): string[] =>
    ctx.rows
        .by(permissions, "majorId", id)
        .filter((row) => row.class === 101 && row.grantorId === id)
        .map(
            (row) =>
                `REVOKE ${row.permission}${placeOf(row)} TO ${quote(row.grantee)} CASCADE AS ${quote(row.grantor)}`,
        );

/** The permissions of others on a thing of the server. */
export const permissionsOn = (
    ctx: Context,
    target: Target,
    permissionClass: number,
    id: number | undefined,
): Step[] =>
    ctx.wants("permissions")
        ? permissionSteps(
              ctx,
              target,
              ctx.rows
                  .by(permissions, "majorId", id)
                  .filter((row) => row.class === permissionClass),
          )
        : [];

/** What a login or role may do. A new login can connect, and has no other permission. */
function permissionsOf(ctx: Context, target: Target, isLogin: boolean): Step[] {
    if (!ctx.wants("permissions")) {
        return [];
    }
    const rows = ctx.rows.by(permissions, "granteeId", target.ids.serverPrincipal);
    const isConnect = (row: (typeof rows)[number]): boolean =>
        row.class === 100 && row.permission === "CONNECT SQL";
    const isDefault = (row: (typeof rows)[number]): boolean =>
        isLogin && isConnect(row) && row.state === "G" && row.grantorId === saId;
    const steps = permissionSteps(
        ctx,
        target,
        rows.filter((row) => !isDefault(row)),
    );
    const cannotConnect =
        isLogin &&
        target.seesPermissions !== false &&
        ctx.rows.has(permissions) &&
        !rows.some(isConnect);
    return cannotConnect
        ? [...steps, { stage: "grant", sql: [`REVOKE CONNECT SQL TO ${target.name}`] }]
        : steps;
}

/** sa, public, the fixed roles, and the ones that the server makes for itself. */
function isSystem(ctx: Context, { ids, name, ref }: Target): boolean {
    const [row] = ctx.rows.by(principals, "id", ids.serverPrincipal);
    const id = ids.serverPrincipal ?? Infinity;
    const result = !!row?.isFixedRole || id <= 2 || /^##MS_.*##$/.test(ref.name);
    if (result) {
        ctx.note({ code: "unsupported", object: name, feature: "serverPrincipal" });
    }
    return result;
}

const memberText = (verb: "ADD" | "DROP", role?: string, member?: string): string =>
    `ALTER SERVER ROLE ${quote(role)} ${verb} MEMBER ${quote(member)}`;

/** The members that have a name. A login that cannot see all logins gets only the IDs of the others. */
function membersOf(
    ctx: Context,
    { ids, name }: Target,
    column: "roleId" | "memberId",
): Row<typeof members>[] {
    const all = ctx.rows.by(members, column, ids.serverPrincipal);
    const named = all.filter((row) => row.member !== undefined);
    if (named.length < all.length) {
        ctx.note({ code: "noPermission", object: name, detail: viewDefinition });
    }
    return named;
}

const memberSteps = (ctx: Context, target: Target, column: "roleId" | "memberId"): Step[] =>
    membersOf(ctx, target, column).map((row) => ({
        stage: "constraint",
        // Azure SQL Database cannot find a login by its name here, so a member goes with its login.
        exists: ctx.dialect.ownServer
            ? `SELECT * FROM sys.server_role_members WHERE role_principal_id = SUSER_ID(${literal(row.role)}) AND member_principal_id = SUSER_ID(${literal(row.member)})`
            : undefined,
        sql: [memberText("ADD", row.role, row.member)],
    }));

const roleExists = ({ ref }: Target): string =>
    `SELECT * FROM sys.server_principals WHERE name = ${literal(ref.name)}`;
const loginExists = ({ ref }: Target): string =>
    ["server_principals", "sql_logins"]
        .map((view) => `SELECT name FROM sys.${view} WHERE name = ${literal(ref.name)}`)
        .join(" UNION ALL ");

const dropPrincipal = (keyword: string, exists: (target: Target) => string): DropWriter => {
    const drop = dropBy(keyword, exists, false);
    return {
        ...drop,
        reads: [principals],
        sql: (ctx, target, check) => (isSystem(ctx, target) ? [] : drop.sql(ctx, target, check)),
    };
};

/** The part of CREATE LOGIN after the name. */
function loginText(
    ctx: Context,
    row: Row<typeof principals> & Row<typeof sqlLogins>,
    name: string,
): string | undefined {
    const defaults = ctx.dialect.ownServer
        ? [
              ...(row.database ? [`DEFAULT_DATABASE=${quote(row.database)}`] : []),
              ...(row.language ? [`DEFAULT_LANGUAGE=${quote(row.language)}`] : []),
          ]
        : [];
    const settings = defaults.length ? ` WITH ${defaults.join(", ")}` : "";
    const check = (option: string, value: boolean | undefined): string[] =>
        ctx.dialect.ownServer && value !== undefined ? [`${option}=${value ? "ON" : "OFF"}`] : [];
    switch (row.type) {
        case "S":
            ctx.note({ code: "password", object: name });
            return ` WITH ${[
                "PASSWORD=N'<password>'",
                // The users of databases find their login by its SID.
                ...(ctx.replaces && row.sid ? [`SID=${row.sid}`] : []),
                ...defaults,
                ...check("CHECK_EXPIRATION", row.checksExpiration),
                ...check("CHECK_POLICY", row.checksPolicy),
            ].join(", ")}`;
        case "U":
        case "G":
            return ` FROM WINDOWS${settings}`;
        case "E":
        case "X":
            return ` FROM EXTERNAL PROVIDER${settings}`;
        default:
            return undefined;
    }
}

export const login: ObjectKind = {
    inSchema: false,
    serverPermissions: [viewDefinition],
    ids: ({ name }) => ({
        serverPrincipal:
            `ISNULL((SELECT f.principal_id FROM sys.server_principals AS f WHERE f.type <> 'R' AND f.name = ${name}), ` +
            `(SELECT f.principal_id FROM sys.sql_logins AS f WHERE f.name = ${name}))`,
    }),
    list: listNames("server_principals", "f.type <> 'R'"),
    key: "serverPrincipal",
    reads: () => [
        principals,
        sqlLogins,
        members,
        loginCredentials,
        ...permissionReads,
        linkedLogins,
    ],
    create: (ctx, target) => {
        const { name } = target;
        const id = target.ids.serverPrincipal;
        const [principal] = ctx.rows.by(principals, "id", id);
        const [sqlLogin] = ctx.rows.by(sqlLogins, "id", id);
        if (!principal && !sqlLogin) {
            return undefined;
        }
        if (isSystem(ctx, target)) {
            return [];
        }
        const row = { ...principal, ...sqlLogin };
        const text = loginText(ctx, row, name);
        if (text === undefined) {
            ctx.note({ code: "unsupported", object: name, feature: "certificateLogin" });
            return [];
        }
        // DROP LOGIN also removes what the login uses on linked servers.
        const lost = ctx.replaces ? ctx.rows.by(linkedLogins, "loginId", id) : [];
        return [
            { stage: "object", exists: loginExists(target), sql: [`CREATE LOGIN ${name}${text}`] },
            ...credentialSteps(ctx, target),
            ...memberSteps(ctx, target, "memberId"),
            ...lost.map((own): Step => ({ stage: "end", sql: linkedLoginText(ctx, own, name) })),
            ...permissionsOf(ctx, target, true),
            ...permissionsOn(ctx, target, 101, id),
            ...(row.isDisabled
                ? [{ stage: "disable", sql: [`ALTER LOGIN ${name} DISABLE`] } as const]
                : []),
        ];
    },
    drop: {
        ...dropPrincipal("LOGIN", loginExists),
        reads: [principals, loginCredentials, permissions],
        // A login that has one of these cannot be dropped.
        before: (ctx, target) =>
            isSystem(ctx, target)
                ? []
                : [
                      ...revokeOwn(ctx, target),
                      ...ctx.rows
                          .by(loginCredentials, "loginId", target.ids.serverPrincipal)
                          .filter((row) => !row.isMain)
                          .map(
                              (row) =>
                                  `ALTER LOGIN ${target.name} DROP CREDENTIAL ${quote(row.name)}`,
                          ),
                  ],
    },
};

export const serverRole: ObjectKind = {
    inSchema: false,
    serverPermissions: readDefinition,
    ids: ({ name }) => ({
        serverPrincipal: `(SELECT f.principal_id FROM sys.server_principals AS f WHERE f.type = 'R' AND f.name = ${name})`,
    }),
    list: listNames("server_principals", "f.type = 'R'"),
    key: "serverPrincipal",
    reads: () => [principals, members, ...permissionReads],
    create: (ctx, target) => {
        const { name } = target;
        const id = target.ids.serverPrincipal;
        const [row] = ctx.rows.by(principals, "id", id);
        if (!row) {
            return undefined;
        }
        if (isSystem(ctx, target)) {
            return [];
        }
        const owner = ctx.wants("owners") && row.owner ? ` AUTHORIZATION ${quote(row.owner)}` : "";
        return [
            {
                stage: "object",
                exists: roleExists(target),
                sql: [`CREATE SERVER ROLE ${name}${owner}`],
            },
            ...memberSteps(ctx, target, "memberId"),
            ...(ctx.wants("permissions") ? memberSteps(ctx, target, "roleId") : []),
            ...permissionsOf(ctx, target, false),
            ...permissionsOn(ctx, target, 101, id),
        ];
    },
    drop: {
        ...dropPrincipal("SERVER ROLE", roleExists),
        reads: [principals, members, permissions],
        // A role with members cannot be dropped.
        before: (ctx, target) =>
            isSystem(ctx, target)
                ? []
                : [
                      ...revokeOwn(ctx, target),
                      ...membersOf(ctx, target, "roleId").map((row) =>
                          memberText("DROP", row.role, row.member),
                      ),
                  ],
    },
};
