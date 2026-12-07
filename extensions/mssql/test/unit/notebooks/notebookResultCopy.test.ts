/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { expect } from "chai";
import {
    formatNotebookSelection,
    type NotebookCopyFormat,
    type NotebookCopySource,
} from "../../../src/webviews/pages/NotebookRenderer/notebookResultCopy";
import type {
    DbCellValue,
    IDbColumn,
    ISlickRange,
} from "../../../src/sharedInterfaces/queryResult";
import type { NotebookCopyAsCsvOptions } from "../../../src/sharedInterfaces/notebookQueryResult";

function range(fromRow: number, toRow: number, fromCell: number, toCell: number): ISlickRange {
    return { fromRow, toRow, fromCell, toCell };
}

function col(columnName: string, dataTypeName = "nvarchar"): IDbColumn {
    return { columnName, dataTypeName } as IDbColumn;
}

function cell(displayValue: string, isNull = false): DbCellValue {
    return { displayValue, isNull } as DbCellValue;
}

const noHeaderCsv: NotebookCopyAsCsvOptions = {
    delimiter: ",",
    includeHeaders: false,
    lineSeparator: "\r\n",
    textIdentifier: '"',
};

function source(
    columnInfo: IDbColumn[],
    rows: DbCellValue[][],
    copyAsCsvOptions: NotebookCopyAsCsvOptions = noHeaderCsv,
): NotebookCopySource {
    return { columnInfo, rows, eol: "\r\n", copyAsCsvOptions };
}

function format(
    kind: NotebookCopyFormat,
    src: NotebookCopySource,
    ranges: ISlickRange[],
): string | undefined {
    return formatNotebookSelection(kind, src, ranges);
}

suite("Notebook result copy formats", () => {
    suite("text", () => {
        test("joins cells with tabs and rows with the EOL", () => {
            const src = source(
                [col("Name"), col("Age")],
                [
                    [cell("Alice"), cell("30")],
                    [cell("Bob"), cell("", true)],
                ],
            );
            expect(format("text", src, [range(0, 1, 0, 1)])).to.equal("Alice\t30\r\nBob\tNULL");
        });

        test("adds a header line with the column names", () => {
            const src = source([col("Name"), col("Age")], [[cell("Alice"), cell("30")]]);
            expect(format("textWithHeaders", src, [range(0, 0, 0, 1)])).to.equal(
                "Name\tAge\r\nAlice\t30",
            );
        });

        test("copies only the selected columns' names", () => {
            const src = source([col("A"), col("B"), col("C")], [[cell("a"), cell("b"), cell("c")]]);
            expect(format("headers", src, [range(0, 0, 1, 2)])).to.equal("B\tC");
        });

        test("emits a row selected by several ranges once", () => {
            const src = source(
                [col("A"), col("B"), col("C")],
                [
                    [cell("a0"), cell("b0"), cell("c0")],
                    [cell("a1"), cell("b1"), cell("c1")],
                ],
            );
            expect(format("text", src, [range(0, 1, 0, 0), range(0, 1, 2, 2)])).to.equal(
                "a0\tc0\r\na1\tc1",
            );
        });

        test("keeps the selection's row order, which is the displayed order", () => {
            const src = source([col("A")], [[cell("a0")], [cell("a1")], [cell("a2")]]);
            // A sorted grid reports source rows in display order.
            expect(format("text", src, [range(2, 2, 0, 0), range(0, 1, 0, 0)])).to.equal(
                "a2\r\na0\r\na1",
            );
        });
    });

    suite("csv", () => {
        test("emits data rows only, without a header row", () => {
            const src = source([col("Name"), col("Age")], [[cell("Alice"), cell("30")]]);
            expect(format("csv", src, [range(0, 0, 0, 1)])).to.equal("Alice,30");
        });

        test("uses configured headers and delimiters", () => {
            const src = source([col("Name"), col("Age")], [[cell("Alice"), cell("30")]], {
                delimiter: ";",
                includeHeaders: true,
                lineSeparator: "\n",
                textIdentifier: "'",
            });
            expect(format("csv", src, [range(0, 0, 0, 1)])).to.equal("Name;Age\nAlice;30");
        });

        test("uses the configured text identifier", () => {
            const src = source([col("Name")], [[cell("O'Brien")]], {
                ...noHeaderCsv,
                lineSeparator: "\n",
                textIdentifier: "'",
            });
            expect(format("csv", src, [range(0, 0, 0, 0)])).to.equal("'O''Brien'");
        });

        test("quotes values that contain a comma, quote or newline", () => {
            const src = source(
                [col("V")],
                [[cell("Portland, OR")], [cell('say "hello"')], [cell("line1\nline2")]],
            );
            expect(format("csv", src, [range(0, 2, 0, 0)])).to.equal(
                '"Portland, OR"\r\n"say ""hello"""\r\n"line1\nline2"',
            );
        });

        test("emits NULL for null cells", () => {
            const src = source([col("Val")], [[cell("", true)]]);
            expect(format("csv", src, [range(0, 0, 0, 0)])).to.equal("NULL");
        });

        test("blanks out columns outside a range when ranges span different rows", () => {
            const src = source(
                [col("A"), col("B")],
                [
                    [cell("a0"), cell("b0")],
                    [cell("a1"), cell("b1")],
                ],
            );
            expect(format("csv", src, [range(0, 0, 0, 0), range(1, 1, 1, 1)])).to.equal(
                "a0,\r\n,b1",
            );
        });
    });

    suite("json", () => {
        test("outputs numeric columns as numbers and others as strings", () => {
            const src = source(
                [col("Id", "int"), col("Name"), col("Price", "decimal"), col("Active", "bit")],
                [[cell("1"), cell("Alice"), cell("9.99"), cell("1")]],
            );
            expect(JSON.parse(format("json", src, [range(0, 0, 0, 3)])!)).to.deep.equal([
                { Id: 1, Name: "Alice", Price: 9.99, Active: "1" },
            ]);
        });

        test("outputs null cells as JSON null", () => {
            const src = source([col("Id", "int")], [[cell("", true)]]);
            expect(JSON.parse(format("json", src, [range(0, 0, 0, 0)])!)).to.deep.equal([
                { Id: null },
            ]);
        });

        test("quotes numeric display values that are not JSON numbers", () => {
            const src = source(
                [col("Id", "int"), col("Amount", "decimal")],
                [[cell(""), cell(" ")]],
            );
            expect(JSON.parse(format("json", src, [range(0, 0, 0, 1)])!)).to.deep.equal([
                { Id: "", Amount: " " },
            ]);
        });

        test("preserves uppercase E in scientific notation", () => {
            const src = source([col("Val", "float")], [[cell("1.5E+10")]]);
            const result = format("json", src, [range(0, 0, 0, 0)])!;
            expect(result).to.include("1.5E+10");
            expect(JSON.parse(result)[0].Val).to.equal(1.5e10);
        });

        test("gives every object the same key set", () => {
            const src = source(
                [col("A"), col("B"), col("C")],
                [
                    [cell("a0"), cell("b0"), cell("c0")],
                    [cell("a1"), cell("b1"), cell("c1")],
                ],
            );
            const parsed = JSON.parse(format("json", src, [range(0, 0, 0, 0), range(1, 1, 2, 2)])!);
            expect(parsed).to.deep.equal([
                { A: "a0", C: null },
                { A: null, C: "c1" },
            ]);
        });
    });

    suite("inClause", () => {
        test("returns undefined when the selection spans more than one column", () => {
            const src = source([col("A"), col("B")], [[cell("x"), cell("y")]]);
            expect(format("inClause", src, [range(0, 0, 0, 1)])).to.equal(undefined);
            expect(format("inClause", src, [range(0, 0, 0, 0), range(0, 0, 1, 1)])).to.equal(
                undefined,
            );
        });

        test("quotes strings, leaves numbers bare and emits NULL", () => {
            const src = source(
                [col("Id", "int")],
                [[cell("1")], [cell("", true)], [cell("1.5E+10")], [cell("O'Brien")]],
            );
            expect(format("inClause", src, [range(0, 3, 0, 0)])).to.equal(
                "IN\r\n(\r\n    1,\r\n    NULL,\r\n    '1.5E+10',\r\n    'O''Brien'\r\n)",
            );
        });

        test("accepts several ranges on the same column", () => {
            const src = source([col("A")], [[cell("a0")], [cell("a1")], [cell("a2")]]);
            expect(format("inClause", src, [range(0, 0, 0, 0), range(2, 2, 0, 0)])).to.equal(
                "IN\r\n(\r\n    'a0',\r\n    'a2'\r\n)",
            );
        });
    });

    suite("insertInto", () => {
        test("emits a statement with escaped column names and typed values", () => {
            const src = source(
                [col("Order] ID", "int"), col("Name")],
                [
                    [cell("1"), cell("O'Brien")],
                    [cell("2"), cell("", true)],
                ],
            );
            expect(format("insertInto", src, [range(0, 1, 0, 1)])).to.equal(
                "INSERT INTO TableName ([Order]] ID], [Name])\r\nVALUES\r\n" +
                    "    (1, 'O''Brien'),\r\n    (2, NULL);",
            );
        });

        test("emits NULL for columns outside a range spanning other rows", () => {
            const src = source(
                [col("A"), col("B")],
                [
                    [cell("a0"), cell("b0")],
                    [cell("a1"), cell("b1")],
                ],
            );
            expect(format("insertInto", src, [range(0, 0, 0, 0), range(1, 1, 1, 1)])).to.equal(
                "INSERT INTO TableName ([A], [B])\r\nVALUES\r\n    ('a0', NULL),\r\n    (NULL, 'b1');",
            );
        });

        test("splits more than 1000 rows into separate statements", () => {
            const rows = Array.from({ length: 1001 }, (_, index) => [cell(String(index))]);
            const result = format("insertInto", source([col("Id", "int")], rows), [
                range(0, 1000, 0, 0),
            ])!;
            expect(result.match(/INSERT INTO TableName/g)).to.have.lengthOf(2);
            expect(result).to.include("    (999);\r\n\r\nINSERT INTO TableName ([Id])");
            expect(result.endsWith("    (1000);")).to.equal(true);
        });

        test("returns an empty string for an empty selection", () => {
            expect(format("insertInto", source([col("A")], [[cell("a")]]), [])).to.equal("");
        });
    });
});
