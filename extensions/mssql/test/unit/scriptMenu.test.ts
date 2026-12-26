/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as fs from "fs";
import * as path from "path";
import * as chai from "chai";
import { expect } from "chai";
import * as sinon from "sinon";
import sinonChai from "sinon-chai";
import * as vscode from "vscode";
import { IConnectionInfo } from "vscode-mssql";
import * as Constants from "../../src/constants/constants";
import { Scripting } from "../../src/constants/locConstants";
import { ScriptOperation } from "../../src/models/contracts/scripting/scriptingRequest";
import {
    objectChildren,
    objectNode,
    serverAuxFolderChildren,
} from "../../src/objectExplorer/v2/tree/oeV2Browse";
import { nodeContextValue } from "../../src/objectExplorer/v2/tree/oeV2NodeFactory";
import { OeV2ObjectKind } from "../../src/objectExplorer/v2/tree/oeV2Path";
import { PrivatePreviewFeature, previewService } from "../../src/previews/previewService";
import { DataPlaneScripter } from "../../src/scripting/dataPlaneScripter";
import {
    oeV2ScriptTypes,
    scriptCommands,
    scriptMenu,
    serverTypes,
} from "../../src/scripting/scriptMenu";
import { scriptingV2ContextKey, trackScriptingV2 } from "../../src/scripting/scriptingPreview";
import { ILogger } from "../../src/sharedInterfaces/logger";
import { collectConfigurationProperties } from "./manifestUtils";

chai.use(sinonChai);

interface MenuItem {
    readonly command?: string;
    readonly submenu?: string;
    readonly when?: string;
}

const submenu = "mssql.generateScriptSubmenu";
const { contributes } = JSON.parse(
    fs.readFileSync(path.join(__dirname, "..", "..", "..", "package.json"), "utf8"),
) as {
    contributes: {
        commands: { command: string; enablement?: string }[];
        menus: Record<string, MenuItem[]>;
        configuration: never;
    };
};
const contextMenu = contributes.menus["view/item/context"];

/** Whether a condition on `viewItem` is true. The other parts of the condition do not matter. */
function fits({ when = "" }: MenuItem, viewItem: string): boolean {
    const patterns = [...when.matchAll(/viewItem =~\s+\/((?:[^/\\]|\\.)*)\//g)];
    return patterns.length === 0 || patterns.some(([, regex]) => new RegExp(regex).test(viewItem));
}
const v2Types = [...Object.values(oeV2ScriptTypes), "HistoryTable", ...Object.keys(serverTypes)];
/** Its nodes in the first Object Explorer have no name. */
const onlyInV2 = "ServerLevelErrorMessage";
const operationOf = new Map(scriptCommands.map(([command, operation]) => [command, operation]));
const operationsIn = (items: readonly MenuItem[], viewItem: string): string[] =>
    items
        .filter((item) => operationOf.has(item.command ?? "") && fits(item, viewItem))
        .map((item) => ScriptOperation[operationOf.get(item.command!)!]);
const namesOf = (operations: readonly ScriptOperation[]) =>
    operations.map((operation) => ScriptOperation[operation]);

suite("Script menus", () => {
    const sandbox = sinon.createSandbox();
    teardown(() => sandbox.restore());

    test("Generate Script has the scripts of the list for each type, in both Object Explorers", () => {
        for (const [type, operations] of Object.entries(scriptMenu)) {
            const viewItems = [`type=${type},subType=x`];
            if (v2Types.includes(type)) {
                viewItems.push(`oe2:kind=object,oe2:script=${type}`);
            }
            for (const viewItem of viewItems) {
                expect(
                    operationsIn(contributes.menus[submenu], viewItem),
                    viewItem,
                ).to.have.members(namesOf(operations));
            }
        }
    });

    test("the menu opens for each type, and at most three scripts are above it", () => {
        const added = contextMenu.filter((item) =>
            item.when?.startsWith(`${scriptingV2ContextKey} && `),
        );
        const inView = (view: string) =>
            added.filter((item) => item.when!.includes(`view == ${view} `));
        const check = (items: readonly MenuItem[], viewItem: string, type: string) => {
            const opened = items.filter((item) => item.submenu === submenu && fits(item, viewItem));
            expect(opened, viewItem).to.have.length(1);
            const above = operationsIn(items, viewItem).filter((name) => name !== "Select");
            expect(above, viewItem).to.include("Create").and.have.length.within(1, 3);
            expect(namesOf(scriptMenu[type]), viewItem).to.include.members(above);
        };
        for (const type of Object.keys(scriptMenu).filter((name) => name !== onlyInV2)) {
            check(inView("objectExplorer"), `type=${type}`, type);
        }
        const without = inView("objectExplorer").filter((item) => fits(item, `type=${onlyInV2}`));
        expect(without).to.deep.equal([]);
        for (const type of v2Types) {
            check(inView("mssql.objectExplorerV2"), `oe2:script=${type}`, type);
        }
    });

    test("a menu has each submenu once, because VS Code ignores the second one", () => {
        for (const [menu, items] of Object.entries(contributes.menus)) {
            const submenus = items.flatMap((item) => item.submenu ?? []);
            expect(submenus, menu).to.have.members([...new Set(submenus)]);
        }
    });

    test("the shipped script items show only while the setting is off", () => {
        const shipped = contextMenu.filter(
            (item) =>
                /^mssql\.(script(Create|Delete|Alter|Execute)|objectExplorerV2\.selectTop)$/.test(
                    item.command ?? "",
                ) || /sqlScriptsSubmenu|generateScriptSubmenu/.test(item.submenu ?? ""),
        );
        expect(shipped.length).to.be.greaterThan(6);
        for (const item of shipped) {
            expect(item.when).to.match(new RegExp(`^!?${scriptingV2ContextKey} && `));
        }
    });

    test("new commands need the setting and stay out of the command palette", () => {
        const settings = collectConfigurationProperties(contributes.configuration) as Record<
            string,
            { default?: unknown; scope?: string }
        >;
        expect(settings[PrivatePreviewFeature.ScriptingV2]).to.include({
            default: false,
            scope: "application",
        });
        const isShipped = /^mssql\.script(Select|Create|Delete|Alter|Execute)$/;
        const added = [
            ...scriptCommands.map(([command]) => command).filter((id) => !isShipped.test(id)),
            Constants.cmdScriptToClipboard,
            Constants.cmdScriptToFile,
        ];
        for (const id of added) {
            const command = contributes.commands.find((item) => item.command === id);
            expect(command?.enablement, id).to.equal(scriptingV2ContextKey);
            const palette = contributes.menus.commandPalette.find((item) => item.command === id);
            expect(palette?.when, id).to.equal("false");
        }
    });

    test("each script in the menu has a name and a writer", () => {
        const scripter = new DataPlaneScripter({
            lookupPassword: async () => "",
            logger: {} as ILogger,
            isEnabled: () => true,
            isDataPlaneEnabled: () => true,
        });
        // The metadata of a node has other names than the node for these types.
        const metadataTypes: Readonly<Record<string, string>> = {
            HistoryTable: "Table",
            ScalarValuedFunction: "UserDefinedFunction",
            TableValuedFunction: "UserDefinedFunction",
            DatabaseTrigger: "DatabaseDdlTrigger",
            Key: "Index",
        };
        const withService: string[] = [];
        for (const [type, operations] of Object.entries(scriptMenu)) {
            for (const operation of operations) {
                const name = ScriptOperation[operation];
                expect(Scripting.operationNames[name], name).to.be.a("string");
                const object = { type: metadataTypes[type] ?? type, schema: "dbo", name: "x" };
                if (scripter.refusal({} as IConnectionInfo, object, operation)) {
                    withService.push(`${type} ${name}`);
                }
            }
        }
        expect(withService).to.deep.equal([
            "AggregateFunction Create",
            "AggregateFunction Alter",
            "AggregateFunction Delete",
            "PartitionFunction Alter",
        ]);
    });

    test("nodes of Object Explorer v2 tell their type", () => {
        for (const [kind, type] of Object.entries(oeV2ScriptTypes)) {
            const node = objectNode("p1", "Shop", "dbo", "Item", kind as OeV2ObjectKind);
            expect(nodeContextValue(node).split(",")).to.include(`oe2:script=${type}`);
        }
        const parent = objectNode("p1", "Shop", "dbo", "Item", "table").path;
        const [history] = objectChildren(parent as never, { schema: "dbo", name: "ItemHistory" });
        expect(nodeContextValue(history).split(",")).to.include("oe2:script=HistoryTable");
        for (const [type, { folder }] of Object.entries(serverTypes)) {
            const section = { readiness: "ready" } as const;
            const [node] = serverAuxFolderChildren("p1", folder, {}, section, [
                { name: "x", isSystem: false },
            ]);
            expect(nodeContextValue(node).split(","), folder).to.include(`oe2:script=${type}`);
        }
    });

    test("the menus follow the settings, and wait for a reload when the data plane does not run", () => {
        const enabled = new Set<string>([PrivatePreviewFeature.SqlDataPlane]);
        sandbox
            .stub(previewService, "isPrivatePreviewEnabled")
            .callsFake((...features) => features.every((feature) => enabled.has(feature)));
        const execute = sandbox.stub(vscode.commands, "executeCommand").resolves();
        const listeners: ((change: vscode.ConfigurationChangeEvent) => void)[] = [];
        sandbox.stub(vscode.workspace, "onDidChangeConfiguration").value((listener: never) => {
            listeners.push(listener);
            return new vscode.Disposable(() => undefined);
        });
        const change = (setting: string) =>
            listeners.at(-1)!({ affectsConfiguration: (section: string) => section === setting });

        trackScriptingV2();
        expect(execute.lastCall.args).to.deep.equal(["setContext", scriptingV2ContextKey, false]);
        enabled.add(PrivatePreviewFeature.ScriptingV2);
        change("editor.fontSize");
        expect(execute).to.have.been.calledOnce;
        change(PrivatePreviewFeature.ScriptingV2);
        expect(execute.lastCall.args[2]).to.equal(true);

        enabled.clear();
        trackScriptingV2();
        enabled.add(PrivatePreviewFeature.SqlDataPlane).add(PrivatePreviewFeature.ScriptingV2);
        change(PrivatePreviewFeature.SqlDataPlane);
        expect(execute.lastCall.args[2]).to.equal(false);
    });
});
