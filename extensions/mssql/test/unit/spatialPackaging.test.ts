/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { expect } from "chai";
import * as fs from "fs";
import * as path from "path";
import * as ts from "typescript/ast";
import { API } from "typescript/sync";

suite("Spatial packaged resources", () => {
    const root = path.join(__dirname, "..", "..", "..");

    test("the blob worker is self-contained and the offline outline is packaged", () => {
        const worker = fs.readFileSync(
            path.join(root, "dist", "views", "spatialDecodeWorker.js"),
            "utf8",
        );
        const imports: string[] = [];
        // TypeScript 7 parses in a native compiler process.
        const api = new API();
        try {
            const tree = api.createSourceFile("worker.js", worker, {
                scriptKind: ts.ScriptKind.JS,
            }).sourceFile;
            const visit = (node: ts.Node) => {
                if (
                    ts.isImportDeclaration(node) ||
                    (ts.isExportDeclaration(node) && node.moduleSpecifier) ||
                    (ts.isCallExpression(node) &&
                        node.expression.kind === ts.SyntaxKind.ImportKeyword)
                ) {
                    imports.push(worker.slice(ts.skipTrivia(worker, node.pos), node.end));
                }
                node.forEachChild(visit);
            };
            tree.forEachChild(visit);
        } finally {
            api.close();
        }
        expect(imports, "blob workers cannot resolve module imports").to.deep.equal([]);
        const land = JSON.parse(
            fs.readFileSync(
                path.join(root, "dist", "views", "spatial-world-land-110m.json"),
                "utf8",
            ),
        );
        expect(land.type).to.equal("Topology");
        expect(land.objects.land).not.to.equal(undefined);
    });

    test("pinned results do not load OpenLayers until the spatial tab is used", () => {
        const meta = JSON.parse(fs.readFileSync(path.join(root, "webviews-metafile.json"), "utf8"));
        const seen = new Set<string>();
        const visit = (name: string) => {
            if (seen.has(name)) return;
            seen.add(name);
            const output = meta.outputs[name];
            expect(
                Object.keys(output.inputs).some((input) => /node_modules[\\/]ol[\\/]/.test(input)),
            ).to.equal(false);
            for (const entry of output.imports ?? [])
                if (entry.kind === "import-statement") visit(entry.path);
        };
        visit("dist/views/queryResultsSnapshot.js");
    });
});
