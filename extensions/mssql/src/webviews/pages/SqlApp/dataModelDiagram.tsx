/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import React, { useMemo } from "react";
import type { TemplateDetail } from "../../../sharedInterfaces/sqlApp/sqlAppCore";
import { locConstants } from "../../common/locConstants";
import { useSharedStyles } from "./sqlAppParts";

const BOX_W = 124;
const BOX_H = 30;
const GAP_X = 28;
const GAP_Y = 40;
const PAD = 8;

interface Placed {
    name: string;
    x: number;
    y: number;
}

/** Rows by depth: tables that others point to sit above the tables that point to them. */
function layout(model: TemplateDetail["dataModel"]): {
    boxes: Placed[];
    width: number;
    height: number;
} {
    const depth = new Map<string, number>(model.entities.map((e) => [e, 0]));
    // Relations are [one, many]. Push each "many" table below its "one" table.
    for (let pass = 0; pass < model.entities.length; pass++) {
        let changed = false;
        for (const [one, many] of model.relations) {
            const d = (depth.get(one) ?? 0) + 1;
            if ((depth.get(many) ?? 0) < d && d < model.entities.length) {
                depth.set(many, d);
                changed = true;
            }
        }
        if (!changed) {
            break;
        }
    }
    const rows: string[][] = [];
    for (const e of model.entities) {
        const d = depth.get(e) ?? 0;
        (rows[d] ??= []).push(e);
    }
    const filled = rows.filter((r) => r && r.length);
    const maxCols = Math.max(1, ...filled.map((r) => r.length));
    const width = PAD * 2 + maxCols * BOX_W + (maxCols - 1) * GAP_X;
    const boxes: Placed[] = [];
    filled.forEach((row, r) => {
        const rowWidth = row.length * BOX_W + (row.length - 1) * GAP_X;
        const start = (width - rowWidth) / 2;
        row.forEach((name, c) => {
            boxes.push({ name, x: start + c * (BOX_W + GAP_X), y: PAD + r * (BOX_H + GAP_Y) });
        });
    });
    const height = PAD * 2 + filled.length * BOX_H + (filled.length - 1) * GAP_Y;
    return { boxes, width, height };
}

/** A small entity diagram: boxes for tables, lines for relationships. No column lists. */
export const DataModelDiagram: React.FC<{ model: TemplateDetail["dataModel"] }> = ({ model }) => {
    const shared = useSharedStyles();
    const loc = locConstants.sqlApp;
    const { boxes, width, height } = useMemo(() => layout(model), [model]);
    const at = new Map(boxes.map((b) => [b.name, b]));

    return (
        <figure style={{ margin: 0 }}>
            <svg
                viewBox={`0 0 ${width} ${height}`}
                width="100%"
                style={{ maxWidth: width * 1.15, display: "block" }}
                role="img"
                aria-label={loc.dataModelLabel(model.entities.join(", "))}>
                {model.relations.map(([one, many]) => {
                    const a = at.get(one);
                    const b = at.get(many);
                    if (!a || !b) {
                        return undefined;
                    }
                    const sameRow = a.y === b.y;
                    const x1 = a.x + BOX_W / 2;
                    const y1 = sameRow ? a.y + BOX_H / 2 : a.y + BOX_H;
                    const x2 = sameRow ? (b.x > a.x ? b.x : b.x + BOX_W) : b.x + BOX_W / 2;
                    const y2 = sameRow ? b.y + BOX_H / 2 : b.y;
                    const xs = sameRow ? (b.x > a.x ? a.x + BOX_W : a.x) : x1;
                    // Crow's foot at the "many" end.
                    const angle = Math.atan2(y2 - y1, x2 - xs);
                    const foot = 9;
                    const half = 5;
                    const bx = x2 - foot * Math.cos(angle);
                    const by = y2 - foot * Math.sin(angle);
                    const ex = (s: number) => x2 + half * Math.cos(angle + s);
                    const ey = (s: number) => y2 + half * Math.sin(angle + s);
                    return (
                        <g
                            key={`${one}-${many}`}
                            stroke="var(--vscode-descriptionForeground)"
                            strokeWidth={1}
                            fill="none">
                            <line x1={xs} y1={y1} x2={x2} y2={y2} />
                            <line x1={bx} y1={by} x2={ex(Math.PI / 2)} y2={ey(Math.PI / 2)} />
                            <line x1={bx} y1={by} x2={ex(-Math.PI / 2)} y2={ey(-Math.PI / 2)} />
                        </g>
                    );
                })}
                {boxes.map((b) => (
                    <g key={b.name}>
                        <rect
                            x={b.x}
                            y={b.y}
                            width={BOX_W}
                            height={BOX_H}
                            rx={3}
                            style={{
                                fill: "var(--vscode-editorWidget-background)",
                                stroke: "var(--vscode-contrastBorder, var(--vscode-foreground))",
                                strokeOpacity: 0.6,
                            }}
                        />
                        <text
                            x={b.x + BOX_W / 2}
                            y={b.y + BOX_H / 2}
                            textAnchor="middle"
                            dominantBaseline="central"
                            style={{
                                fill: "var(--vscode-foreground)",
                                fontSize: 12,
                                fontFamily: "var(--vscode-font-family)",
                            }}>
                            {b.name}
                        </text>
                    </g>
                ))}
            </svg>
            <ul className={shared.visuallyHidden}>
                {model.relations.map(([one, many]) => (
                    <li key={`${one}-${many}`}>{loc.relation(one, many)}</li>
                ))}
            </ul>
        </figure>
    );
};
