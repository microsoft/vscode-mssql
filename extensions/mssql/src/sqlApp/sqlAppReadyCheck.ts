/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as os from "os";
import { exec } from "child_process";
import type { Catalog, Template, TemplateOptions } from "../sharedInterfaces/sqlApp/sqlAppCore";
import type { BuildTarget, ReadyCheckRow } from "../sharedInterfaces/sqlApp/sqlApp";
import {
    alternateSqlPort,
    azureAccountRow,
    connectionRow,
    containerRuntimeRow,
    copilotRow,
    defaultSqlPort,
    EngineProbe,
    isAllowedRuntimeCommand,
    portRow,
    readyCheckOrder,
    runtimeIdsFor,
    runtimeRow,
    skillsRow,
} from "./sqlAppModel";
import { SqlApp as Loc } from "../constants/locConstants";

/** The probes a Ready check runs. Injected so the row logic is testable. */
export interface ReadyCheckProbes {
    engines(): Promise<EngineProbe[]>;
    canStartDocker(): boolean;
    copilot(): Promise<{ installed: boolean; signedIn: boolean }>;
    skills(): Promise<{ supported: boolean; installed: boolean }>;
    /** True when the command exits with code 0 within a short timeout. */
    runtime(command: string): Promise<boolean>;
    isPortFree(port: number): Promise<boolean>;
    findFreePort(start: number): Promise<number>;
    azureSignedIn(): Promise<boolean>;
}

export interface ReadyCheckInput {
    catalog: Catalog;
    target: BuildTarget;
    item: Template | undefined;
    options: TemplateOptions;
    connections: { id: string; label: string }[];
    connectionId?: string;
    /** Only these rows run; all rows for the options when omitted. */
    only?: ReadyCheckRow["id"][];
}

/** Runs a short command and reports whether it succeeded. */
export function runQuietly(command: string, timeoutMs = 8_000): Promise<boolean> {
    return new Promise((resolve) => {
        exec(command, { timeout: timeoutMs, windowsHide: true }, (error) => resolve(!error));
    });
}

/** The port for the local database: 1433, or the next free one from 14330. */
export async function choosePort(
    probes: Pick<ReadyCheckProbes, "isPortFree" | "findFreePort">,
): Promise<number> {
    if (await probes.isPortFree(defaultSqlPort)) {
        return defaultSqlPort;
    }
    return probes.findFreePort(alternateSqlPort);
}

/**
 * Runs the Ready check rows in parallel and reports each row as it finishes.
 * Resolves with the chosen port (0 when the database is not local).
 */
export async function runReadyCheck(
    input: ReadyCheckInput,
    probes: ReadyCheckProbes,
    onRow: (row: ReadyCheckRow) => void,
): Promise<{ port: number }> {
    const ids = readyCheckOrder(input.target, input.options.database).filter(
        (id) => !input.only || input.only.includes(id),
    );
    let port = 0;
    const safe = async (id: ReadyCheckRow["id"], work: () => Promise<ReadyCheckRow>) => {
        try {
            onRow(await work());
        } catch {
            onRow({
                id,
                status: "warning",
                text: Loc.readyCheckDidNotFinish,
                fixes: [{ id: "retry", label: Loc.fixCheckAgain }],
            });
        }
    };
    const tasks = ids.map((id) => {
        switch (id) {
            case "containerRuntime":
                return safe(id, async () =>
                    containerRuntimeRow(await probes.engines(), {
                        x64Only: input.item?.requires?.x64Only,
                        arch: os.arch(),
                        canStartDocker: probes.canStartDocker(),
                    }),
                );
            case "copilot":
                return safe(id, async () => copilotRow(await probes.copilot()));
            case "skills":
                return safe(id, async () => skillsRow(await probes.skills()));
            case "runtime":
                return safe(id, async () => {
                    const item = input.item;
                    if (!item) {
                        return runtimeRow([]);
                    }
                    const runtimeIds = runtimeIdsFor(item, input.options);
                    const results = await Promise.all(
                        runtimeIds
                            .map((rid) => input.catalog.runtimes[rid])
                            .filter((rt) => !!rt)
                            .map(async (rt) => ({
                                id: rt.id,
                                label: rt.label,
                                found: isAllowedRuntimeCommand(rt.command)
                                    ? await probes.runtime(rt.command)
                                    : false,
                            })),
                    );
                    return runtimeRow(results);
                });
            case "port":
                return safe(id, async () => {
                    port = await choosePort(probes);
                    return portRow(port);
                });
            case "azureAccount":
                return safe(id, async () => azureAccountRow(await probes.azureSignedIn()));
            case "connection":
                return safe(id, async () =>
                    connectionRow(input.options.database, input.connections, input.connectionId),
                );
            default:
                return Promise.resolve();
        }
    });
    await Promise.all(tasks);
    return { port };
}
