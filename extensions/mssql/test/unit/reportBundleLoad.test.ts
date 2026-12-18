/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as chai from "chai";
import { expect } from "chai";
import * as sinon from "sinon";
import sinonChai from "sinon-chai";
import { BundleLoadInfo, setBundleLoadInfo } from "../../src/bootstrap/bundleLoadInfo";
import { sendBundleLoadTelemetry } from "../../src/bootstrap/reportBundleLoad";
import { TelemetryActions, TelemetryViews } from "../../src/sharedInterfaces/telemetry";
import { stubTelemetry } from "./utils";

chai.use(sinonChai);

suite("Bundle load telemetry", () => {
    const bundleLoadInfoKey = Symbol.for("mssql.bundleLoadInfo");
    const globals = globalThis as Record<symbol, unknown>;
    let sandbox: sinon.SinonSandbox;
    let previousInfo: unknown;

    setup(() => {
        sandbox = sinon.createSandbox();
        previousInfo = globals[bundleLoadInfoKey];
    });

    teardown(() => {
        globals[bundleLoadInfoKey] = previousInfo;
        sandbox.restore();
    });

    function send(info: BundleLoadInfo | undefined): sinon.SinonStub {
        const { sendActionEvent } = stubTelemetry(sandbox);
        if (info) {
            setBundleLoadInfo(info);
        } else {
            delete globals[bundleLoadInfoKey];
        }
        sendBundleLoadTelemetry();
        return sendActionEvent;
    }

    test("sends whether the code cache was used and the rounded load time", () => {
        const sendActionEvent = send({ codeCache: "used", loadMs: 41.6 });

        expect(sendActionEvent).to.have.been.calledOnceWithExactly(
            TelemetryViews.General,
            TelemetryActions.BundleLoaded,
            {
                additionalProps: { codeCache: "used" },
                additionalMeasurements: { loadMs: 42 },
            },
        );
    });

    test("includes the reason when the cache was disabled or failed", () => {
        const sendActionEvent = send({ codeCache: "failed", loadMs: 120, reason: "EACCES" });

        expect(sendActionEvent).to.have.been.calledOnce;
        expect(sendActionEvent.firstCall.args[2]).to.deep.equal({
            additionalProps: { codeCache: "failed", reason: "EACCES" },
            additionalMeasurements: { loadMs: 120 },
        });
    });

    test("sends nothing when the bundle was not loaded by dist/main.js", () => {
        const sendActionEvent = send(undefined);

        expect(sendActionEvent).to.not.have.been.called;
    });
});
