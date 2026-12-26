/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as os from "os";
import * as vscode from "vscode";
import { Scripting } from "../constants/locConstants";

/** Where a script goes. */
export type ScriptTarget = "editor" | "clipboard" | "file";

export async function copyScript(script: string, name: string): Promise<void> {
    await vscode.env.clipboard.writeText(script);
    void vscode.window.showInformationMessage(Scripting.copied(name));
}

/** Asks for a file and writes the script to it. False when the user does not choose one. */
export async function saveScript(script: string, name: string): Promise<boolean> {
    const folder = vscode.workspace.workspaceFolders?.[0]?.uri ?? vscode.Uri.file(os.homedir());
    const file = await vscode.window.showSaveDialog({
        defaultUri: vscode.Uri.joinPath(folder, `${name.replace(/[\\/:*?"<>|]/g, "_")}.sql`),
        filters: { [Scripting.sqlFiles]: ["sql"] },
    });
    if (!file) {
        return false;
    }
    // Without the byte order mark, sqlcmd reads the file in the code page of the computer.
    await vscode.workspace.fs.writeFile(file, new TextEncoder().encode(`\uFEFF${script}`));
    void vscode.window
        .showInformationMessage(
            Scripting.saved(vscode.workspace.asRelativePath(file)),
            Scripting.openFile,
        )
        .then((choice) => {
            if (choice) {
                void vscode.window.showTextDocument(file);
            }
        });
    return true;
}
