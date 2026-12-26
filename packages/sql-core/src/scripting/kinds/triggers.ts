/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { AnyQuery, Row, defineQuery, flag, number, text } from "../catalog";
import {
    AlterVerb,
    Context,
    ObjectKind,
    Step,
    Target,
    listNames,
    listObjects,
    objectExists,
    objectIds,
    objectProperties,
    viewDefinition,
} from "../context";
import { noteSignature, signatureReads } from "../extras";
import { literal, qualified, quote } from "../format";
import { ModuleVerb } from "../moduleText";
import { moduleStep } from "./moduleStep";

const eventOrder = defineQuery({
    from: "trigger_events te",
    columns: {
        id: number("te.object_id"),
        event: text("te.type_desc"),
        isFirst: flag("te.is_first"),
        isLast: flag("te.is_last"),
    },
    where: ["(te.is_first = 1 OR te.is_last = 1)"],
    order: ["te.object_id", "te.type"],
});

export const triggers = defineQuery({
    from: "triggers tr",
    joins: [
        ["sql_modules m", "m.object_id = tr.object_id"],
        ["objects p", "tr.parent_class = 1 AND p.object_id = tr.parent_id"],
        ["schemas s", "s.schema_id = p.schema_id"],
    ],
    columns: {
        id: number("tr.object_id"),
        name: text("tr.name"),
        parentId: number("tr.parent_id"),
        parentClass: number("tr.parent_class"),
        type: text("RTRIM(tr.type)"),
        parent: text("p.name"),
        parentType: text("RTRIM(p.type)"),
        schema: text("s.name"),
        isDisabled: flag("tr.is_disabled"),
        definition: text("m.definition"),
        ansiNulls: flag("m.uses_ansi_nulls"),
        quotedIdentifier: flag("m.uses_quoted_identifier"),
        isEncrypted: flag("OBJECTPROPERTY(m.object_id, 'IsEncrypted')"),
    },
    where: ["({object:tr.parent_id} OR {object:tr.object_id})"],
    skip: ["tr.is_ms_shipped = 0"],
    order: ["tr.parent_id", "tr.name"],
});
export const triggerReads: readonly AnyQuery[] = [triggers, eventOrder, ...signatureReads];

export const tableTriggerSteps = (ctx: Context, tableId: number | undefined): Step[] =>
    ctx.has("triggers")
        ? ctx.rows
              .by(triggers, "parentId", tableId)
              .flatMap((row) => triggerSteps(ctx, row, "CREATE"))
        : [];

function triggerSteps(ctx: Context, row: Row<typeof triggers>, verb: ModuleVerb): Step[] {
    const own = quote(row.name);
    const isDml = row.parentClass === 1;
    if (isDml && row.parent === undefined) {
        ctx.note({ code: "noPermission", object: own });
        return [];
    }
    const parent = isDml ? qualified(row.schema, row.parent) : undefined;
    const name = isDml ? qualified(row.schema, row.name) : own;
    const step = moduleStep(ctx, row, name, verb, parent);
    if (!step) {
        return [];
    }
    if (verb !== "CREATE" || ctx.replaces) {
        noteSignature(ctx, row.id, name);
    }
    const disable = parent
        ? row.parentType === "V"
            ? `DISABLE TRIGGER ${name} ON ${parent}`
            : `ALTER TABLE ${parent} DISABLE TRIGGER ${own}`
        : `DISABLE TRIGGER ${own} ON DATABASE`;
    const order = ctx.rows
        .by(eventOrder, "id", row.id)
        .map(({ event, isFirst }) =>
            orderText(name, event, isFirst, isDml ? undefined : "DATABASE"),
        );
    return [
        {
            ...step,
            // A database trigger could fire for the rest of the script.
            stage: isDml ? "trigger" : "end",
            exists: isDml
                ? `SELECT * FROM sys.objects WHERE object_id = OBJECT_ID(${literal(name)})`
                : databaseTriggerExists(row.name),
            sql: [
                ...step.sql,
                ...order,
                // A new trigger is on. ALTER keeps the state that the trigger has.
                ...(row.isDisabled && verb !== "ALTER" ? [disable] : []),
            ],
        },
    ];
}

const orderText = (
    name: string,
    event: string | undefined,
    isFirst: boolean | undefined,
    namespace?: "DATABASE" | "SERVER",
): string =>
    `EXEC sys.sp_settriggerorder @triggername=${literal(name)}, @order=N'${isFirst ? "First" : "Last"}', @stmttype=N'${event}'` +
    (namespace ? `, @namespace=N'${namespace}'` : "");

const databaseTriggerExists = (name: string | undefined): string =>
    `SELECT * FROM sys.triggers WHERE parent_class = 0 AND name = ${literal(name)}`;

const writers = {
    reads: () => triggerReads,
    create: (ctx, { ids }) => {
        const [row] = ctx.rows.by(triggers, "id", ids.object);
        return row && triggerSteps(ctx, row, "CREATE");
    },
    alter: {
        reads: () => triggerReads,
        steps: (ctx, { ids }, verb: AlterVerb) => {
            const [row] = ctx.rows.by(triggers, "id", ids.object);
            return row && triggerSteps(ctx, row, verb);
        },
    },
    key: "object",
} satisfies Partial<ObjectKind>;

export const trigger: ObjectKind = {
    ...writers,
    ids: objectIds,
    list: listObjects("TR", "TA"),
    drop: { sql: (_, { name }, check) => [`DROP TRIGGER ${check}${name}`], exists: objectExists },
    properties: objectProperties,
};

const serverTriggers = defineQuery({
    from: "server_triggers tr",
    joins: [["server_sql_modules m", "m.object_id = tr.object_id"]],
    columns: {
        id: number("tr.object_id"),
        name: text("tr.name"),
        type: text("RTRIM(tr.type)"),
        isDisabled: flag("tr.is_disabled"),
        definition: text("m.definition"),
        ansiNulls: flag("m.uses_ansi_nulls"),
        quotedIdentifier: flag("m.uses_quoted_identifier"),
    },
    where: ["{serverTrigger:tr.object_id}"],
});
const serverEventOrder = defineQuery({
    from: "server_trigger_events te",
    columns: {
        id: number("te.object_id"),
        event: text("te.type_desc"),
        isFirst: flag("te.is_first"),
        isLast: flag("te.is_last"),
    },
    where: ["{serverTrigger:te.object_id}", "(te.is_first = 1 OR te.is_last = 1)"],
    order: ["te.object_id", "te.type"],
});
const serverTriggerReads: readonly AnyQuery[] = [serverTriggers, serverEventOrder];
const serverTriggerExists = ({ ref }: Target): string =>
    `SELECT * FROM sys.server_triggers WHERE name = ${literal(ref.name)}`;
function serverTriggerSteps(ctx: Context, target: Target, verb: ModuleVerb): Step[] | undefined {
    const { ids, name } = target;
    const [row] = ctx.rows.by(serverTriggers, "id", ids.serverTrigger);
    if (!row) {
        return undefined;
    }
    // The server gives the text to this login, so a trigger without one is encrypted.
    const isEncrypted = target.isVisible !== false;
    const step = moduleStep(ctx, { ...row, isEncrypted }, name, verb);
    if (!step) {
        return [];
    }
    const order = ctx.rows
        .by(serverEventOrder, "id", row.id)
        .map(({ event, isFirst }) => orderText(name, event, isFirst, "SERVER"));
    const disable = `DISABLE TRIGGER ${name} ON ALL SERVER`;
    return [
        {
            ...step,
            // It could fire for the rest of the script.
            stage: "disable",
            exists: serverTriggerExists(target),
            sql: [...step.sql, ...order, ...(row.isDisabled && verb !== "ALTER" ? [disable] : [])],
        },
    ];
}

/** DDL triggers for the whole server, and logon triggers. */
export const serverTrigger: ObjectKind = {
    inSchema: false,
    serverPermissions: [viewDefinition],
    ids: ({ name }) => ({
        serverTrigger: `(SELECT f.object_id FROM sys.server_triggers AS f WHERE f.name = ${name})`,
    }),
    list: listNames("server_triggers"),
    key: "serverTrigger",
    reads: () => serverTriggerReads,
    create: (ctx, target) => serverTriggerSteps(ctx, target, "CREATE"),
    alter: { reads: () => serverTriggerReads, steps: serverTriggerSteps },
    drop: {
        sql: (_, { name }, check) => [`DROP TRIGGER ${check}${name} ON ALL SERVER`],
        exists: serverTriggerExists,
    },
};

export const databaseTrigger: ObjectKind = {
    ...writers,
    inSchema: false,
    ids: ({ name }) => ({
        object: `(SELECT f.object_id FROM sys.triggers AS f WHERE f.parent_class = 0 AND f.name = ${name})`,
    }),
    list: listNames("triggers", "f.parent_class = 0"),
    drop: {
        sql: (_, { name }, check) => [`DROP TRIGGER ${check}${name} ON DATABASE`],
        exists: ({ ref }) => databaseTriggerExists(ref.name),
    },
    properties: { class: 1, id: "object", levels: ({ ref }) => [["TRIGGER", ref.name]] },
};
