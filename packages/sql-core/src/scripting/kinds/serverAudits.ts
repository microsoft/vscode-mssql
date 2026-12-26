/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** Audits of the server, and what they look for. */

import { defineQuery, flag, number, text } from "../catalog";
import { DropWriter, ObjectKind, Step, Target, listNames, readDefinition } from "../context";
import { literal, onOff, quote } from "../format";

const audits = defineQuery({
    from: "server_audits a",
    joins: [["server_file_audits f", "f.audit_id = a.audit_id"]],
    columns: {
        id: number("a.audit_id"),
        guid: text("CONVERT(nvarchar(36), a.audit_guid)"),
        type: text("RTRIM(a.type)"),
        onFailure: number("a.on_failure"),
        isOn: flag("a.is_state_enabled"),
        delay: number("a.queue_delay"),
        filter: text("a.predicate"),
        isOperator: flag("a.is_operator_audit"),
        path: text("f.log_file_path"),
        maxSize: number("f.max_file_size"),
        maxRollover: number("f.max_rollover_files"),
        maxFiles: number("f.max_files"),
        reserves: flag("f.reserve_disk_space"),
        retentionDays: number("f.retention_days"),
    },
    where: ["{audit:a.audit_id}"],
});

/** `on_failure` as T-SQL. The names in the catalog are not the ones that CREATE takes. */
const onFailure = ["CONTINUE", "SHUTDOWN", "FAIL_OPERATION"];
/** The value of MAX_ROLLOVER_FILES that means no limit. */
const unlimited = 2147483647;

const stateText = (type: string, name: string, isOn: boolean): string =>
    `ALTER ${type} ${name} WITH (STATE = ${onOff(isOn)})`;

/** An audit that is on cannot be dropped. */
const dropAudit = (type: string, view: string): DropWriter => ({
    sql: (_, { name }) => [stateText(type, name, false), `DROP ${type} ${name}`],
    exists: ({ ref }) => `SELECT * FROM sys.${view} WHERE name = ${literal(ref.name)}`,
    hasIfExists: false,
});

const dropServerAudit = dropAudit("SERVER AUDIT", "server_audits");
export const serverAudit: ObjectKind = {
    inSchema: false,
    serverPermissions: [...readDefinition, "ALTER ANY SERVER AUDIT"],
    ids: ({ name }) => ({
        audit: `(SELECT f.audit_id FROM sys.server_audits AS f WHERE f.name = ${name})`,
    }),
    list: listNames("server_audits"),
    key: "audit",
    reads: () => [audits],
    create: (ctx, target) => {
        const { ids, name } = target;
        const [row] = ctx.rows.by(audits, "id", ids.audit);
        if (!row) {
            return undefined;
        }
        const file = [
            `FILEPATH = ${literal(row.path)}`,
            `MAXSIZE = ${row.maxSize ? `${row.maxSize} MB` : "UNLIMITED"}`,
            row.maxFiles
                ? `MAX_FILES = ${row.maxFiles}`
                : `MAX_ROLLOVER_FILES = ${row.maxRollover === unlimited ? "UNLIMITED" : (row.maxRollover ?? 0)}`,
            `RESERVE_DISK_SPACE = ${onOff(row.reserves)}`,
        ];
        const url = [
            `PATH = ${literal(row.path)}`,
            ...(row.retentionDays === undefined ? [] : [`RETENTION_DAYS = ${row.retentionDays}`]),
        ];
        const places: Record<string, string> = {
            FL: `FILE (${file.join(", ")})`,
            UL: `URL (${url.join(", ")})`,
            AL: "APPLICATION_LOG",
            SL: "SECURITY_LOG",
            EM: "EXTERNAL_MONITOR",
        };
        const place = places[row.type ?? ""];
        if (!place) {
            ctx.note({ code: "unsupported", object: name, feature: "auditOption" });
            return [];
        }
        const settings = [
            `QUEUE_DELAY = ${row.delay ?? 1000}`,
            `ON_FAILURE = ${onFailure[row.onFailure ?? 0]}`,
            // The specifications find their audit by it.
            `AUDIT_GUID = '${row.guid}'`,
            ...(row.isOperator ? ["OPERATOR_AUDIT = ON"] : []),
        ];
        const lines = [
            `CREATE SERVER AUDIT ${name}`,
            `TO ${place}`,
            `WITH (${settings.join(", ")})`,
            ...(row.filter ? [`WHERE ${row.filter}`] : []),
        ];
        return [
            {
                stage: "object",
                exists: dropServerAudit.exists(target),
                sql: [
                    lines.join("\n"),
                    ...(row.isOn ? [stateText("SERVER AUDIT", name, true)] : []),
                ],
            },
        ];
    },
    drop: dropServerAudit,
};

const specifications = defineQuery({
    from: "server_audit_specifications s",
    joins: [["server_audits a", "a.audit_guid = s.audit_guid"]],
    columns: {
        id: number("s.server_specification_id"),
        audit: text("a.name"),
        isOn: flag("s.is_state_enabled"),
        hasSessionContext: flag("s.is_session_context_enabled"),
    },
    where: ["{auditSpecification:s.server_specification_id}"],
});
const actions = defineQuery({
    from: "server_audit_specification_details d",
    columns: { id: number("d.server_specification_id"), action: text("d.audit_action_name") },
    where: ["{auditSpecification:d.server_specification_id}"],
    order: ["d.server_specification_id", "d.audit_action_name"],
});

const dropSpecification = dropAudit("SERVER AUDIT SPECIFICATION", "server_audit_specifications");
export const serverAuditSpecification: ObjectKind = {
    inSchema: false,
    serverPermissions: [...readDefinition, "ALTER ANY SERVER AUDIT"],
    ids: ({ name }) => ({
        auditSpecification: `(SELECT f.server_specification_id FROM sys.server_audit_specifications AS f WHERE f.name = ${name})`,
    }),
    list: listNames("server_audit_specifications"),
    key: "auditSpecification",
    reads: () => [specifications, actions],
    create: (ctx, target: Target): Step[] | undefined => {
        const { ids, name } = target;
        const [row] = ctx.rows.by(specifications, "id", ids.auditSpecification);
        if (!row) {
            return undefined;
        }
        if (row.audit === undefined) {
            ctx.note({ code: "unsupported", object: name, feature: "missingAudit" });
            return [];
        }
        if (row.hasSessionContext) {
            ctx.note({ code: "unsupported", object: name, feature: "auditOption" });
        }
        const added = ctx.rows.by(actions, "id", row.id).map(({ action }) => `ADD (${action})`);
        const lines = [
            `CREATE SERVER AUDIT SPECIFICATION ${name}`,
            `FOR SERVER AUDIT ${quote(row.audit)}`,
            ...(added.length ? [added.join(",\n")] : []),
            `WITH (STATE = ${onOff(row.isOn)})`,
        ];
        return [
            { stage: "end", exists: dropSpecification.exists(target), sql: [lines.join("\n")] },
        ];
    },
    drop: dropSpecification,
};
