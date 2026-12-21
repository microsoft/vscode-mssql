/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** Top functions of a V8 CPU profile by self time and by inclusive time. */
export function summarizeProfile(profile, limit = 32) {
    const nodes = new Map(profile.nodes.map((node) => [node.id, node]));
    const parent = new Map();
    for (const node of profile.nodes) {
        for (const child of node.children ?? []) {
            parent.set(child, node.id);
        }
    }
    const self = new Map();
    const inclusive = new Map();
    let total = 0;
    const label = (node) =>
        `${node.callFrame.functionName || "(anonymous)"}:${node.callFrame.lineNumber + 1}`;
    profile.samples.forEach((id, index) => {
        const ms = profile.timeDeltas[index] / 1000;
        const leaf = nodes.get(id);
        if (["(idle)", "(program)"].includes(leaf.callFrame.functionName)) {
            return;
        }
        total += ms;
        self.set(label(leaf), (self.get(label(leaf)) ?? 0) + ms);
        const seen = new Set();
        for (let cursor = id; cursor !== undefined; cursor = parent.get(cursor)) {
            const name = label(nodes.get(cursor));
            if (!seen.has(name)) {
                seen.add(name);
                inclusive.set(name, (inclusive.get(name) ?? 0) + ms);
            }
        }
    });
    const top = (map) =>
        [...map]
            .sort((a, b) => b[1] - a[1])
            .slice(0, limit)
            .map(
                ([name, ms]) =>
                    `  ${ms.toFixed(1).padStart(8)} ms ${((ms / total) * 100).toFixed(1).padStart(5)}%  ${name}`,
            )
            .join("\n");
    return `script total ${total.toFixed(1)} ms\nSELF\n${top(self)}\nINCLUSIVE\n${top(inclusive)}`;
}
