/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { expect } from "chai";
import {
    buildDatabaseRows,
    moveActiveOption,
} from "../../src/webviews/pages/ConnectionDialog/databasePickerRows";

suite("Database picker rows", () => {
    const databases = [
        ...["Billing", "SalesArchive"].map((name) => ({ name, groupName: "User" })),
        ...["master"].map((name) => ({ name, groupName: "System" })),
    ].map(({ name, groupName }) => ({ displayName: name, value: name, groupName }));

    test("puts a header above each group", () => {
        const { rows, options, matchCount } = buildDatabaseRows(databases, "");

        expect(rows).to.deep.equal([
            { kind: "header", label: "User" },
            { kind: "option", database: "Billing", optionIndex: 0 },
            { kind: "option", database: "SalesArchive", optionIndex: 1 },
            { kind: "header", label: "System" },
            { kind: "option", database: "master", optionIndex: 2 },
        ]);
        expect(options).to.deep.equal(["Billing", "SalesArchive", "master"]);
        expect(matchCount).to.equal(3);
    });

    test("matches anywhere in the name, ignoring case, and drops empty groups", () => {
        expect(buildDatabaseRows(databases, " arch ").rows).to.deep.equal([
            { kind: "header", label: "User" },
            { kind: "option", database: "SalesArchive", optionIndex: 0 },
        ]);
    });

    test("offers the typed text when nothing matches", () => {
        expect(buildDatabaseRows(databases, "NewDb")).to.deep.equal({
            rows: [{ kind: "typed", database: "NewDb", optionIndex: 0 }],
            options: ["NewDb"],
            matchCount: 0,
        });
        expect(buildDatabaseRows([], "").rows).to.be.empty;
    });

    test("moveActiveOption leaves the list past either end", () => {
        expect(moveActiveOption(-1, 1, 3)).to.equal(0);
        expect(moveActiveOption(1, -1, 3)).to.equal(0);
        expect(moveActiveOption(2, 1, 3)).to.be.undefined;
        expect(moveActiveOption(0, -1, 3)).to.be.undefined;
        expect(moveActiveOption(-1, -1, 3)).to.be.undefined;
    });
});
