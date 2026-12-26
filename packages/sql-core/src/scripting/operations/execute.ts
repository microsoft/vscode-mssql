/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { defineQuery, flag, number, text } from "../catalog";
import { noteSignature, signatureReads } from "../extras";
import { isHiddenType, literal, typeText } from "../format";
import { typeColumns, typeJoins } from "../table/columns";
import { Operation } from "./operation";

const objects = defineQuery({
    from: "all_objects o",
    columns: { id: number("o.object_id"), type: text("RTRIM(o.type)") },
    where: ["{object:o.object_id}"],
});
const parameters = defineQuery({
    // The procedures of the server have theirs only here.
    from: "all_parameters p",
    joins: typeJoins("p"),
    columns: {
        id: number("p.object_id"),
        position: number("p.parameter_id"),
        name: text("p.name"),
        ...typeColumns("p"),
        isOutput: flag("p.is_output"),
    },
    where: ["{object:p.object_id}"],
    order: ["p.object_id", "p.parameter_id"],
});

const procedures = ["P", "PC", "X"];
const scalarFunctions = ["FN", "FS", "AF"];

export const execute: Operation = {
    isForSystem: true,
    reads: (type) =>
        type === "procedure" || type === "function" ? [objects, parameters] : undefined,
    steps: (ctx, { ids, name }) => {
        const [object] = ctx.rows.by(objects, "id", ids.object);
        if (!object) {
            return undefined;
        }
        // Position 0 is the result of a function.
        const used = ctx.rows
            .by(parameters, "id", ids.object)
            .filter((parameter) => (parameter.position ?? 0) > 0);
        if (used.some(isHiddenType)) {
            ctx.note({ code: "noPermission", object: name });
        }
        const declare = used.map((p) => `DECLARE ${p.name} ${typeText(p, false)}`);
        const todo = used.length ? "\n-- TODO: Set parameter values here.\n\n" : "\n";
        if (procedures.includes(object.type ?? "")) {
            const taken = new Set(used.map((p) => p.name?.toLowerCase()));
            let result = "@RC";
            for (let i = 1; taken.has(result.toLowerCase()); i++) {
                result = `@ReturnCode${i === 1 ? "" : `_${i - 1}`}`;
            }
            const list = used.map((p) => `${p.name}${p.isOutput ? " OUTPUT" : ""}`);
            const call = `EXECUTE ${result} = ${name} ${list.length ? `\n   ${list.join("\n  ,")}` : ""}`;
            return [
                {
                    stage: "object",
                    sql: [`${[`DECLARE ${result} int`, ...declare].join("\n")}\n${todo}${call}`],
                },
            ];
        }
        const call = `${name}(${used.map((p) => p.name).join(", ")})`;
        const select = scalarFunctions.includes(object.type ?? "")
            ? `SELECT ${call} AS [Result]`
            : `SELECT *\n  FROM ${call}`;
        const start = declare.length ? `${declare.join("\n")}\n${todo}` : "";
        return [{ stage: "object", sql: [`${start}${select}`] }];
    },
};

export const refresh: Operation = {
    reads: (type) =>
        ["view", "procedure", "function", "trigger"].includes(type) ? signatureReads : undefined,
    steps: (ctx, { ids, ref, name }) => {
        noteSignature(ctx, ids.object, name);
        const sql =
            ref.type === "view"
                ? `EXEC sys.sp_refreshview @viewname=${literal(name)}`
                : `EXEC sys.sp_refreshsqlmodule @name=${literal(name)}`;
        return [{ stage: "object", sql: [sql] }];
    },
};
