/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** Writes one script with the engine of `sql-core/scripting`, and gives its notes localized text. */

import { SqlReadError } from "sql-core";
import {
    ScriptCatalog,
    ScriptEndpoint,
    ScriptFeature,
    ScriptNote,
    ScriptObjectRef,
    ScriptOperation,
    Scripter,
    lockTimeoutError,
} from "sql-core/scripting";
import { Scripting } from "../constants/locConstants";

/** The user must see this error: another way to write the script would not end better. */
export class ScriptObjectError extends Error {}

/** A script of one object. `data` is its rows. */
export type EngineOperation = ScriptOperation | "data";

export interface WriteScriptOptions {
    readonly endpoint?: ScriptEndpoint;
    readonly signal?: AbortSignal;
}

export async function writeScript(
    catalog: ScriptCatalog,
    object: ScriptObjectRef,
    operation: EngineOperation,
    { endpoint, signal }: WriteScriptOptions = {},
): Promise<string> {
    const engine = new Scripter(catalog, { endpoint });
    try {
        const { text, found, notes } =
            operation === "data"
                ? await engine.scriptData(object, { describeNote }, { signal })
                : await engine.script([object], operation, { describeNote }, { signal });
        if (found || notes.some((note) => note.code !== "notFound")) {
            return text;
        }
    } catch (error) {
        if (error instanceof SqlReadError && error.errorNumber === lockTimeoutError) {
            throw new ScriptObjectError(Scripting.objectLocked(object.name));
        }
        throw error;
    }
    throw new ScriptObjectError(Scripting.objectNotFound(object.name));
}

/** Rejects at once when the user cancels. The work goes on, for the next script. */
export function untilAborted<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
    return new Promise((resolve, reject) => {
        const stop = () => reject(new Error("Canceled."));
        if (signal.aborted) {
            stop();
        }
        signal.addEventListener("abort", stop, { once: true });
        work.then(resolve, reject).finally(() => signal.removeEventListener("abort", stop));
    });
}

const notes: Readonly<Record<ScriptNote["code"], (object: string, detail: string) => string>> = {
    encrypted: Scripting.noteEncrypted,
    noPermission: Scripting.noteNoPermission,
    permissionsHidden: Scripting.notePermissionsHidden,
    clr: Scripting.noteClr,
    notFound: Scripting.objectNotFound,
    unsupported: Scripting.noteOperation,
    queryFailed: Scripting.noteQueryFailed,
    readOnlyEndpoint: Scripting.noteReadOnlyEndpoint,
    password: Scripting.notePassword,
    createdByLedger: Scripting.noteCreatedByLedger,
    loginUnknown: Scripting.noteLoginUnknown,
    viewIndexes: Scripting.noteViewIndexes,
    otherIndexes: Scripting.noteOtherIndexes,
    openChanges: Scripting.noteOpenChanges,
    dropLeftOut: Scripting.noteDropLeftOut,
    roundedData: Scripting.noteRoundedData,
    savedCopy: Scripting.noteSavedCopy,
    needsConnection: Scripting.noteNeedsConnection,
    maskedData: Scripting.noteMaskedData,
    noRows: Scripting.noteNoRows,
    rowLimit: Scripting.noteRowLimit,
};

const features: Readonly<Record<ScriptFeature, (object: string, detail: string) => string>> = {
    operation: Scripting.noteOperation,
    fileTable: Scripting.noteFileTable,
    indexType: Scripting.noteIndexType,
    graphIndex: Scripting.noteGraphIndex,
    disabledIndex: Scripting.noteDisabledIndex,
    ansiPadding: Scripting.noteAnsiPadding,
    changeDataCapture: Scripting.noteChangeDataCapture,
    dataRetention: Scripting.noteDataRetention,
    classification: Scripting.noteClassification,
    signature: Scripting.noteSignature,
    moduleText: Scripting.noteModuleText,
    indexStatistic: Scripting.noteIndexStatistic,
    usedSequence: Scripting.noteUsedSequence,
    systemPrincipal: Scripting.noteSystemPrincipal,
    certificateUser: Scripting.noteCertificateUser,
    permission: Scripting.notePermission,
    encryptedData: Scripting.noteEncryptedData,
    edgeData: Scripting.noteEdgeData,
    noKey: Scripting.noteNoKey,
    systemObject: Scripting.noteSystemObject,
    serverPrincipal: Scripting.noteServerPrincipal,
    certificateLogin: Scripting.noteCertificateLogin,
    auditOption: Scripting.noteAuditOption,
    missingAudit: Scripting.noteMissingAudit,
};

const describeNote = ({ code, feature, object, detail = "" }: ScriptNote): string =>
    (feature ? features[feature] : notes[code])(object, detail);
