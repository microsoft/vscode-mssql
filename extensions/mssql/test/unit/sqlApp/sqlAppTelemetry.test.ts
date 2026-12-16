/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { expect } from "chai";
import * as sinon from "sinon";
import { stubTelemetry } from "../utils";
import { catalogSnapshot } from "../../../src/sharedInterfaces/sqlApp/catalog.generated";
import { TelemetryActions, TelemetryViews } from "../../../src/sharedInterfaces/telemetry";
import { sendSqlAppEvent } from "../../../src/sqlApp/sqlAppTelemetry";

suite("SQL app telemetry", () => {
    const sandbox = sinon.createSandbox();
    teardown(() => sandbox.restore());

    function capture() {
        const { sendActionEvent } = stubTelemetry(sandbox);
        return (action: TelemetryActions) =>
            sendActionEvent
                .getCalls()
                .filter((call) => call.args[0] === TelemetryViews.SqlApp && call.args[1] === action)
                .map((call) => call.args[2]);
    }

    test("omits project, prompt, link and path data even when formatted like IDs", () => {
        const events = capture();
        const privateId = "team-internal-billing";
        const unknown = { prompt: "my idea", path: "/private/source", token: "private-token" };
        sendSqlAppEvent(TelemetryActions.SqlAppOpened, {
            ...unknown,
            page: "gallery",
            source: "deepLink:" + privateId,
            template: privateId,
        });
        sendSqlAppEvent(TelemetryActions.SqlAppAgentHandoff, {
            ...unknown,
            id: privateId,
            template: privateId,
            how: "copy",
            kind: "full",
        });
        sendSqlAppEvent(TelemetryActions.SqlAppPromptRun, {
            ...unknown,
            promptId: privateId,
            stage: privateId,
            how: "run",
            template: "task-board",
        });
        sendSqlAppEvent(
            TelemetryActions.SqlAppChecksRun,
            {
                template: privateId,
                perItem: "false",
                ...unknown,
            },
            { pass: 3, fail: 1, exitCode: -1, privateId: 99 },
        );
        for (const [action, additionalProps, additionalMeasurements] of [
            [TelemetryActions.SqlAppOpened, { page: "gallery" }, {}],
            [TelemetryActions.SqlAppAgentHandoff, { how: "copy", kind: "full" }, {}],
            [TelemetryActions.SqlAppPromptRun, { how: "run" }, {}],
            [
                TelemetryActions.SqlAppChecksRun,
                { perItem: "false" },
                { pass: 3, fail: 1, exitCode: -1 },
            ],
        ] as const) {
            expect(events(action)).to.deep.equal([{ additionalProps, additionalMeasurements }]);
        }
    });

    test("keeps only known fields of the requested action, even with unexpected values", () => {
        const events = capture();
        sendSqlAppEvent(
            TelemetryActions.SqlAppReadyCheck,
            {
                template: "idea",
                database: "existing",
                passes: "port,runtime",
                warnings: "",
                errors: "connection,private",
                infos: "port,port",
            },
            { pass: 3 },
        );
        expect(events(TelemetryActions.SqlAppReadyCheck)).to.deep.equal([
            {
                additionalProps: {
                    template: "idea",
                    database: "existing",
                    passes: "port,runtime",
                    warnings: "",
                },
                additionalMeasurements: {},
            },
        ]);
        sendSqlAppEvent(
            TelemetryActions.SqlAppBuildStep,
            {
                template: "task-board",
                step: "boardTask",
                task: "setup",
                status: "failed",
                how: "copy",
                result: "secret",
            },
            { seconds: 42, durationMs: Infinity, exitCode: 1 },
        );
        expect(events(TelemetryActions.SqlAppBuildStep)).to.deep.equal([
            {
                additionalProps: {
                    template: "task-board",
                    step: "boardTask",
                    task: "setup",
                    status: "failed",
                },
                additionalMeasurements: { seconds: 42 },
            },
        ]);
        sendSqlAppEvent(
            TelemetryActions.SqlAppChecksRun,
            { perItem: "true" },
            { pass: -1, fail: 0.3, exitCode: NaN },
        );
        expect(events(TelemetryActions.SqlAppChecksRun)).to.deep.equal([
            {
                additionalProps: { perItem: "true" },
                additionalMeasurements: {},
            },
        ]);
    });

    test("retains browser handoff, build, deploy, prompt and bundled catalog dimensions", () => {
        const events = capture();
        const prompt = catalogSnapshot.prompts[0];
        const block = catalogSnapshot.blocks[0];
        for (const [action, properties, measures] of [
            [TelemetryActions.SqlAppOpened, { source: "browser", template: "task-board" }, {}],
            [TelemetryActions.SqlAppOpened, { source: "deepLink:hub", page: "gallery" }, {}],
            [
                TelemetryActions.SqlAppBuildClicked,
                { template: "task-board", mode: "starter", database: "local" },
                {},
            ],
            [
                TelemetryActions.SqlAppBuildStep,
                { step: "appdb", status: "done", database: "local" },
                { durationMs: 1500 },
            ],
            [
                TelemetryActions.SqlAppDatabaseReady,
                { target: "local", engine: "podman" },
                { seconds: 30 },
            ],
            [
                TelemetryActions.SqlAppPromptRun,
                { promptId: prompt.id, stage: prompt.stage, how: "run" },
                {},
            ],
            [
                TelemetryActions.SqlAppPromptRun,
                { promptId: block.id, stage: "block", how: "copyFallback" },
                {},
            ],
            [
                TelemetryActions.SqlAppAgentHandoff,
                { id: prompt.id, kind: "prompt", how: "copy" },
                {},
            ],
            [TelemetryActions.SqlAppDeployStarted, { step: "passwordless" }, {}],
        ] as const) {
            sendSqlAppEvent(action, properties, measures);
            expect(events(action)).to.deep.include({
                additionalProps: properties,
                additionalMeasurements: measures,
            });
        }
    });

    test("discards unsupported events, inherited fields, nested values and excessive numbers", () => {
        const events = capture();
        const action = "constructor" as TelemetryActions;
        sendSqlAppEvent(action, { how: "copy" });
        expect(events(action)).to.be.empty;
        const properties = Object.assign(
            Object.create({ database: "existing" }) as Record<string, unknown>,
            {
                step: "boardImport",
                status: ["ready"],
                task: "constructor",
                id: "__proto__",
            },
        );
        sendSqlAppEvent(TelemetryActions.SqlAppBuildStep, properties as Record<string, string>, {
            seconds: Number.MAX_VALUE,
            durationMs: -10,
            pass: 1,
        });
        expect(events(TelemetryActions.SqlAppBuildStep)).to.deep.equal([
            {
                additionalProps: { step: "boardImport" },
                additionalMeasurements: {},
            },
        ]);
    });

    test("failed telemetry cannot block opening an imported board", () => {
        stubTelemetry(sandbox).sendActionEvent.throws(new Error("test-only failure"));
        expect(() =>
            sendSqlAppEvent(TelemetryActions.SqlAppOpened, { source: "browser" }),
        ).not.to.throw();
    });
});
