/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { defineQuery, flag, number, text } from "../catalog";
import {
    Context,
    DropWriter,
    NameExpressions,
    ObjectKind,
    Step,
    Target,
    dropBy,
    listNames,
} from "../context";
import { literal, quote } from "../format";

const schemas = defineQuery({
    from: "schemas s",
    joins: [["database_principals ow", "ow.principal_id = s.principal_id"]],
    columns: { id: number("s.schema_id"), owner: text("ow.name") },
    where: ["{schema:s.schema_id}"],
});
const schemaExists = ({ ref }: Target): string =>
    `SELECT * FROM sys.schemas WHERE name = ${literal(ref.name)}`;

/** dbo, guest, INFORMATION_SCHEMA and sys. As users, with public, these have the IDs up to 4 too. */
const lastSystemId = 4;
function isSystemSchema(ctx: Context, { ids, name }: Target): boolean {
    const result = (ids.schema ?? Infinity) <= lastSystemId;
    if (result) {
        ctx.note({ code: "unsupported", object: name, feature: "systemPrincipal" });
    }
    return result;
}
const dropSchema = dropBy("SCHEMA", schemaExists);

/** Without it, the owner is the one who runs the script. */
const authorization = (ctx: Context, owner: string | undefined): string =>
    ctx.wants("owners") && owner ? ` AUTHORIZATION ${quote(owner)}` : "";

export const schema: ObjectKind = {
    inSchema: false,
    ids: ({ name }) => ({ schema: `SCHEMA_ID(${name})` }),
    list: listNames("schemas"),
    key: "schema",
    reads: () => [schemas],
    create: (ctx, target) => {
        const [row] = ctx.rows.by(schemas, "id", target.ids.schema);
        if (ctx.replaces && isSystemSchema(ctx, target)) {
            return [];
        }
        return (
            row && [
                {
                    stage: "object",
                    alone: true,
                    exists: schemaExists(target),
                    sql: [`CREATE SCHEMA ${target.name}${authorization(ctx, row.owner)}`],
                },
            ]
        );
    },
    drop: {
        ...dropSchema,
        sql: (ctx, target, check) =>
            isSystemSchema(ctx, target) ? [] : dropSchema.sql(ctx, target, check),
    },
    securable: { class: 3, prefix: "SCHEMA::", id: "schema", permissionClass: "SCHEMA" },
    properties: { class: 3, id: "schema", levels: ({ ref }) => [["SCHEMA", ref.name]] },
};

export const principals = defineQuery({
    from: "database_principals pr",
    joins: [["database_principals ow", "ow.principal_id = pr.owning_principal_id"]],
    columns: {
        id: number("pr.principal_id"),
        type: text("RTRIM(pr.type)"),
        defaultSchema: text("pr.default_schema_name"),
        defaultLanguage: text("pr.default_language_name"),
        authentication: text("pr.authentication_type_desc"),
        isFixedRole: flag("pr.is_fixed_role"),
        encryptedValues: flag("pr.allow_encrypted_value_modifications"),
        ownerId: number("pr.owning_principal_id"),
        owner: text("ow.name"),
        login: text("SUSER_SNAME(pr.sid)"),
    },
    where: ["{principal:pr.principal_id}"],
});
const members = defineQuery({
    from: "database_role_members rm",
    joins: [
        ["database_principals r", "r.principal_id = rm.role_principal_id", "inner"],
        ["database_principals u", "u.principal_id = rm.member_principal_id", "inner"],
    ],
    columns: {
        roleId: number("rm.role_principal_id"),
        memberId: number("rm.member_principal_id"),
        role: text("r.name"),
        member: text("u.name"),
    },
    where: ["({principal:rm.member_principal_id} OR {principal:rm.role_principal_id})"],
    order: ["u.name", "r.name"],
});

const principalExists = ({ ref }: Target): string =>
    `SELECT * FROM sys.database_principals WHERE name = ${literal(ref.name)}`;

/** public, dbo, guest, INFORMATION_SCHEMA, sys and the fixed roles. */
function isSystem(ctx: Context, { ids, name }: Target): boolean {
    const isFixed = ctx.rows.by(principals, "id", ids.principal)[0]?.isFixedRole;
    const result = !!isFixed || (ids.principal ?? Infinity) <= lastSystemId;
    if (result) {
        ctx.note({ code: "unsupported", object: name, feature: "systemPrincipal" });
    }
    return result;
}

/** Synapse dedicated pools have procedures for this. */
const memberText = (ctx: Context, verb: "ADD" | "DROP", role?: string, member?: string): string =>
    ctx.dialect.roleProcedures
        ? `EXEC sys.sp_${verb.toLowerCase()}rolemember ${literal(role)}, ${literal(member)}`
        : `ALTER ROLE ${quote(role)} ${verb} MEMBER ${quote(member)}`;

function createPrincipal(ctx: Context, target: Target): Step[] | undefined {
    const { ids, name } = target;
    const [row] = ctx.rows.by(principals, "id", ids.principal);
    if (!row) {
        return undefined;
    }
    if (isSystem(ctx, target)) {
        return [];
    }
    if (row.type === "C" || row.type === "K") {
        ctx.note({ code: "unsupported", object: name, feature: "certificateUser" });
        return [];
    }
    const { defaultSchema } = row;
    const memberships = [
        ...ctx.rows.by(members, "memberId", row.id),
        ...(ctx.wants("permissions") ? ctx.rows.by(members, "roleId", row.id) : []),
    ].map((m): Step => {
        const role = `role_principal_id = DATABASE_PRINCIPAL_ID(${literal(m.role)})`;
        const member = `member_principal_id = DATABASE_PRINCIPAL_ID(${literal(m.member)})`;
        return {
            stage: "constraint",
            exists: `SELECT * FROM sys.database_role_members WHERE ${role} AND ${member}`,
            sql: [memberText(ctx, "ADD", m.role, m.member)],
        };
    });
    const create = (): string => {
        if (row.type === "R") {
            return `CREATE ROLE ${name}${authorization(ctx, row.owner)}`;
        }
        if (row.type === "A") {
            ctx.note({ code: "password", object: name });
            return `CREATE APPLICATION ROLE ${name} WITH DEFAULT_SCHEMA = ${quote(defaultSchema ?? "dbo")}, PASSWORD = N'<password>'`;
        }
        const settings = [
            ...(row.authentication === "DATABASE" ? ["PASSWORD=N'<password>'"] : []),
            ...(defaultSchema ? [`DEFAULT_SCHEMA=${quote(defaultSchema)}`] : []),
            ...(row.defaultLanguage ? [`DEFAULT_LANGUAGE=${quote(row.defaultLanguage)}`] : []),
            ...(row.encryptedValues ? ["ALLOW_ENCRYPTED_VALUE_MODIFICATIONS = ON"] : []),
        ];
        return `CREATE USER ${name}${loginText(ctx, row, name)}${settings.length ? ` WITH ${settings.join(", ")}` : ""}`;
    };
    return [{ stage: "object", exists: principalExists(target), sql: [create()] }, ...memberships];
}

function loginText(
    ctx: Context,
    { authentication, login }: { readonly authentication?: string; readonly login?: string },
    name: string,
): string {
    switch (authentication) {
        case "EXTERNAL":
            // A user with another name than its login cannot be found by its own name.
            return login && quote(login) !== name
                ? ` FOR LOGIN ${quote(login)}`
                : " FROM  EXTERNAL PROVIDER ";
        case "DATABASE":
            ctx.note({ code: "password", object: name });
            return "";
        case "NONE":
            return " WITHOUT LOGIN";
        default:
            if (!login) {
                // Azure SQL does not tell the login from inside the database. Most have the same name.
                ctx.note({ code: "loginUnknown", object: name });
            }
            return ` FOR LOGIN ${login ? quote(login) : name}`;
    }
}

const dropPrincipal = (keyword: string): DropWriter => {
    const drop = dropBy(keyword, principalExists, keyword !== "APPLICATION ROLE");
    return {
        ...drop,
        reads: [principals],
        sql: (ctx, target, check) => (isSystem(ctx, target) ? [] : drop.sql(ctx, target, check)),
    };
};

/** `types` of `sys.database_principals`. */
const principalKind = (keyword: string, types: string): ObjectKind => ({
    inSchema: false,
    ids: ({ name }: NameExpressions) => ({ principal: `DATABASE_PRINCIPAL_ID(${name})` }),
    list: listNames("database_principals", `f.type ${types}`),
    key: "principal",
    reads: () => [principals, members],
    create: createPrincipal,
    drop: dropPrincipal(keyword),
    securable: { class: 4, prefix: `${keyword}::`, id: "principal", permissionClass: keyword },
    properties: { class: 4, id: "principal", levels: ({ ref }) => [["USER", ref.name]] },
});
export const user = principalKind("USER", "NOT IN ('R', 'A')");
/** A role with members cannot be dropped. */
const dropRole: DropWriter = {
    ...dropPrincipal("ROLE"),
    reads: [principals, members],
    before: (ctx, target) =>
        isSystem(ctx, target)
            ? []
            : ctx.rows
                  .by(members, "roleId", target.ids.principal)
                  .map((row) => memberText(ctx, "DROP", row.role, row.member)),
};
export const role: ObjectKind = { ...principalKind("ROLE", "= 'R'"), drop: dropRole };
export const applicationRole = principalKind("APPLICATION ROLE", "= 'A'");
