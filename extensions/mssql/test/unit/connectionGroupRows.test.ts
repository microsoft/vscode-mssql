/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { expect } from "chai";
import {
    buildConnectionGroupRows,
    findRowByLetter,
} from "../../src/webviews/pages/ConnectionDialog/connectionGroupRows";
import { CREATE_NEW_GROUP_ID } from "../../src/sharedInterfaces/connectionGroup";

suite("Connection group rows", () => {
    const group = (value: string, name: string, parentId?: string) => ({
        value,
        name,
        displayName: name,
        parentId,
    });
    const special = [
        { value: "ROOT", displayName: "Default" },
        { value: CREATE_NEW_GROUP_ID, displayName: "+ Create" },
    ];

    test("lists children under their parent, sorted by name, with Default first", () => {
        const rows = buildConnectionGroupRows([
            ...special,
            group("pw", "West", "p"),
            group("p", "Production"),
            group("per", "Reporting", "pe"),
            group("a", "Analytics"),
            group("pe", "East", "p"),
        ]);

        expect(rows.map(({ path, name, depth }) => [path + name, depth])).to.deep.equal([
            ["Default", 0],
            ["Analytics", 0],
            ["Production", 0],
            ["Production > East", 1],
            ["Production > East > Reporting", 2],
            ["Production > West", 1],
        ]);
    });

    test("keeps groups whose parent is missing or that are each other's parent", () => {
        const rows = buildConnectionGroupRows([
            ...special,
            group("orphan", "Orphan", "gone"),
            group("x", "X", "y"),
            group("y", "Y", "x"),
        ]);

        expect(rows.map((row) => row.id)).to.have.members(["ROOT", "orphan", "x", "y"]);
        expect(rows.find((row) => row.id === "orphan")?.depth).to.equal(0);
    });

    test("findRowByLetter goes to the next match and around at the end", () => {
        const rows = buildConnectionGroupRows([
            group("1", "Dev"),
            group("2", "Demo"),
            group("3", "Test"),
        ]);

        expect(findRowByLetter(rows, -1, "d")).to.equal(0);
        expect(findRowByLetter(rows, 0, "D")).to.equal(1);
        expect(findRowByLetter(rows, 1, "d")).to.equal(0);
        expect(findRowByLetter(rows, 0, "z")).to.be.undefined;
        expect(findRowByLetter([], -1, "d")).to.be.undefined;
    });
});
