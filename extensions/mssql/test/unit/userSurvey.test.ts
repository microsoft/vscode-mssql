/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as locConstants from "../../src/constants/locConstants";
import * as sinon from "sinon";
import * as vscode from "vscode";
import sinonChai from "sinon-chai";
import { expect } from "chai";
import * as chai from "chai";

import { setTimeout } from "timers/promises";
import { TelemetryActions, TelemetryViews } from "../../src/sharedInterfaces/telemetry";
import { Answers, GetFeatureHintsRequest } from "../../src/sharedInterfaces/userSurvey";
import {
    FunnelSteps,
    NEVER_KEY,
    SELECTION_PROBABILITY,
    SKIP_VERSION_KEY,
    UserSurvey,
    UserSurveyWebviewController,
    getGithubIssueText,
    getStandardNPSQuestions,
    sendSurveyTelemetry,
} from "../../src/nps/userSurvey";
import {
    TestFeature,
    TestFeatureTwo,
    observeWebviewReady,
    stubExtensionContext,
    stubPreviewService,
    stubTelemetry,
    stubVscodeEnv,
} from "./utils";
import * as constants from "../../src/constants/constants";
import { FeatureHintService } from "../../src/nps/featureHints/featureHintService";

chai.use(sinonChai);

suite("UserSurvey Tests", () => {
    let sandbox: sinon.SinonSandbox;
    let globalState;
    let context: vscode.ExtensionContext;
    let showInformationMessageStub: sinon.SinonStub;
    let sendActionEvent: sinon.SinonStub;

    const mockVersion = "1.2.3";

    setup(() => {
        sandbox = sinon.createSandbox();
        context = stubExtensionContext(sandbox, { version: mockVersion });
        globalState = context.globalState;

        UserSurvey.createInstance(context);
        showInformationMessageStub = sandbox.stub(vscode.window, "showInformationMessage");

        ({ sendActionEvent } = stubTelemetry(sandbox));
    });

    teardown(() => {
        sandbox.restore();
    });

    test("should create and return the same UserSurvey instance", () => {
        const instance = UserSurvey.getInstance();
        expect(instance).to.equal(UserSurvey.getInstance());
    });

    test("includes an optional job role without changing required rating questions", () => {
        const { questions } = getStandardNPSQuestions();
        expect(questions.filter((question) => question.type === "jobRole")).to.deep.equal([
            {
                id: "jobRole",
                type: "jobRole",
                required: false,
                otherAnswerId: "jobRoleOther",
            },
        ]);
        expect(
            questions
                .filter((question) => question.type !== "divider" && question.required)
                .map((question) => question.type),
        ).to.deep.equal(["nps", "nsat"]);
    });

    const roleAnswerCases: Answers[] = [
        {},
        { jobRole: "applicationDeveloper" },
        { jobRole: "other", jobRoleOther: "Technical program manager" },
    ];
    for (const roleAnswers of roleAnswerCases) {
        test(`submits feedback with role answers ${JSON.stringify(roleAnswers)}`, () => {
            stubPreviewService(sandbox, {});
            sendSurveyTelemetry("nps", { nps: 8, nsat: 3, ...roleAnswers }, testSurveySource);

            expect(sendActionEvent).to.have.been.calledWith(
                TelemetryViews.UserSurvey,
                TelemetryActions.SurveySubmit,
                {
                    additionalProps: {
                        surveyId: "nps",
                        experimentalFeaturesEnabled: "false",
                        surveySource: testSurveySource,
                        previewFeatureOverrides: "{}",
                        ...roleAnswers,
                    },
                    additionalMeasurements: { nps: 8, nsat: 3 },
                },
            );
        });
    }

    test("Should call promptUserForNPSFeedbackAsync when promptUserForNpsFeedback is called", async () => {
        const userSurvey = UserSurvey.getInstance();
        const promptUserForNPSFeedbackAsyncStub = sandbox.stub(
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            userSurvey as any,
            "promptUserForNPSFeedbackAsync",
        );

        promptUserForNPSFeedbackAsyncStub.resolves();

        userSurvey.promptUserForNPSFeedback(testSurveySource);

        await setTimeout(500); // Wait for the async call to complete

        expect(promptUserForNPSFeedbackAsyncStub).to.have.been.calledOnce;
    });

    test("should prompt for feedback after session count reaches threshold", async () => {
        globalState.get.withArgs("nps/never").returns(false);
        globalState.get.withArgs("nps/skipVersion").returns("");
        globalState.get.withArgs("nps/lastSessionDate").returns("01/01/2023");
        globalState.get.withArgs("nps/sessionCount").returns(5);
        globalState.get.withArgs("nps/isCandidate").returns(true);

        showInformationMessageStub.resolves({
            title: locConstants.UserSurvey.takeSurvey,
            run: sandbox.stub(),
        });
        const userSurvey = UserSurvey.getInstance();
        await userSurvey["promptUserForNPSFeedbackAsync"](testSurveySource);

        expect(showInformationMessageStub).to.have.been.calledOnce;
    });

    test("should update global state and send telemetry after survey submission", async () => {
        globalState.get.withArgs("nps/isCandidate").returns(true);
        showInformationMessageStub.callsFake(
            async (_text, takeButton, _laterButton, _neverButton) => {
                return takeButton;
            },
        );

        const userSurvey = UserSurvey.getInstance();
        const onSubmitStub = sandbox.stub();
        const onCancelStub = sandbox.stub();
        // Mock the webview controller
        const mockWebviewController = {
            revealToForeground: sandbox.stub(),
            updateState: sandbox.stub(),
            isDisposed: false,
            onSubmit: onSubmitStub,
            onCancel: onCancelStub,
        };
        const previewOverrides: Record<string, boolean> = {};
        previewOverrides[TestFeature] = true;
        previewOverrides[TestFeatureTwo] = true;

        stubPreviewService(sandbox, previewOverrides);

        // Use callsFake to simulate onSubmit getting triggered when it's called
        onSubmitStub.callsFake((callback) => {
            callback({
                q1: "answer1",
                q2: "answer2",
                q3: 3,
            }); // Simulate submitting empty answers
        });

        userSurvey["_webviewController"] =
            mockWebviewController as unknown as UserSurveyWebviewController;

        await userSurvey["promptUserForNPSFeedbackAsync"]("testSource");

        expect(mockWebviewController.revealToForeground).to.have.been.calledOnce;

        expect(sendActionEvent).to.have.been.calledWith(
            TelemetryViews.UserSurvey,
            TelemetryActions.SurveySubmit,
            {
                additionalProps: {
                    surveyId: "nps",
                    q1: "answer1",
                    q2: "answer2",
                    experimentalFeaturesEnabled: "false",
                    surveySource: "testSource",
                    previewFeatureOverrides: JSON.stringify(previewOverrides),
                },
                additionalMeasurements: {
                    q3: 3,
                },
            },
        );
    });

    test('Should reduce session count when user clicks "Later"', async () => {
        globalState.get.withArgs("nps/isCandidate").returns(true);
        globalState.get.withArgs("nps/sessionCount").returns(5);

        showInformationMessageStub.callsFake(
            async (_text, takeButton, _laterButton, _neverButton) => {
                return _laterButton;
            },
        );

        const userSurvey = UserSurvey.getInstance();
        sandbox.stub(userSurvey, "launchSurvey").resolves();

        await userSurvey["promptUserForNPSFeedbackAsync"](testSurveySource);

        expect(globalState.update, "session count should be decremented").to.have.been.calledWith(
            "nps/sessionCount",
            3,
        );
    });

    test("Should set never key when user clicks 'Never'", async () => {
        globalState.get.withArgs("nps/isCandidate").returns(true);
        showInformationMessageStub.callsFake(
            async (_text, takeButton, _laterButton, neverButton) => {
                return neverButton;
            },
        );

        const userSurvey = UserSurvey.getInstance();
        sandbox.stub(userSurvey, "launchSurvey").resolves();

        await userSurvey["promptUserForNPSFeedbackAsync"](testSurveySource);

        expect(globalState.update.calledWith(NEVER_KEY, true), "should set never key").to.be.true;
    });

    test("Should open survey directly without checking eligibility with launchSurvey()", async () => {
        const userSurvey = UserSurvey.getInstance();

        const eligibilitySpy = sandbox.spy(globalState.get);
        const launchStub = sandbox
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            .stub(userSurvey as any, "launchSurveyAsync")
            .returns(Promise.resolve());

        userSurvey.launchSurvey("nps", { questions: [] }, "testSource");

        await setTimeout(500); // Wait for the async call to complete

        expect(launchStub).to.have.been.calledOnce;

        // Verify that no eligibility checks were performed
        expect(eligibilitySpy).to.not.have.been.calledWith("nps/never");
    });

    suite("Reducers", () => {
        let sandbox: sinon.SinonSandbox;
        let controller: UserSurveyWebviewController;

        const mockState = {
            questions: [],
        };

        setup(() => {
            sandbox = sinon.createSandbox();
            controller = new UserSurveyWebviewController(context, mockState);
            observeWebviewReady(controller);
        });

        teardown(() => {
            sandbox.restore();
        });

        test("should open GitHub issue when NPS is below 7", async () => {
            const openExternalStub = stubVscodeEnv(sandbox).openExternal.resolves(true);
            const expectedIssueBody = encodeURIComponent(
                getGithubIssueText("this feature has issues", mockVersion),
            );
            const expectedIssueUrl = `https://github.com/microsoft/vscode-mssql/issues/new?labels=User-filed,Triage:%20Needed&body=${expectedIssueBody}`;

            showInformationMessageStub.resolves(locConstants.UserSurvey.submitIssue);

            await controller["_reducerHandlers"].get("submit")(mockState, {
                answers: { nps: 2, comments: "this feature has issues" },
            });

            expect(openExternalStub.calledOnce).to.be.true;
            expect(openExternalStub.firstCall.args[0].toString()).to.equal(
                vscode.Uri.parse(expectedIssueUrl).toString(),
            );
        });

        test("should open Marketplace review when NPS is 7 or higher", async () => {
            const openExternalStub = stubVscodeEnv(sandbox).openExternal.resolves(true);
            const expectedReviewUrl =
                `https://marketplace.visualstudio.com/items?` +
                encodeURIComponent(`itemName=${constants.extensionId}&ssr=false`) +
                "#review-details";

            showInformationMessageStub.resolves(locConstants.UserSurvey.writeReview);

            await controller["_reducerHandlers"].get("submit")(mockState, {
                answers: { nps: 10, comments: "love this" },
            });

            expect(openExternalStub.calledOnce).to.be.true;
            expect(openExternalStub.firstCall.args[0].toString()).to.equal(
                vscode.Uri.parse(expectedReviewUrl).toString(),
            );
        });

        test("launches only configured feature hints and reports the action", async () => {
            const hintController = new UserSurveyWebviewController(
                context,
                mockState,
                new FeatureHintService(
                    [
                        {
                            id: "keymap",
                            featureName: "Keymap",
                            description: "Familiar shortcuts.",
                            docsUrl: "https://example.com/keymap",
                            tryNow: {
                                kind: "command",
                                command: "extension.open",
                                args: ["publisher.keymap"],
                            },
                            match: { mode: "keyword", keywords: ["F5"] },
                        },
                    ],
                    async () => undefined,
                ),
            );
            observeWebviewReady(hintController);
            const executeCommand = sandbox.stub(vscode.commands, "executeCommand").resolves();
            const openExternal = stubVscodeEnv(sandbox).openExternal.resolves(true);
            const reducers = hintController["_reducerHandlers"];

            await reducers.get("tryFeatureHint")(mockState, {
                hintId: "keymap",
            });
            await reducers.get("openFeatureHintDocs")(mockState, { hintId: "keymap" });
            await reducers.get("tryFeatureHint")(mockState, {
                hintId: "unknown",
            });

            expect(executeCommand).to.have.been.calledOnceWithExactly(
                "extension.open",
                "publisher.keymap",
            );
            expect(openExternal).to.have.been.calledOnce;
            expect(openExternal.firstCall.args[0].toString()).to.equal(
                "https://example.com/keymap",
            );
            expect(sendActionEvent).to.have.been.calledWith(
                TelemetryViews.UserSurvey,
                TelemetryActions.SurveyFeatureHint,
                { additionalProps: { step: "tryNow", hintId: "keymap", source: "keyword" } },
            );
        });

        test("passes dismissed hint ids to the service before hints are reported as shown", async () => {
            const onRequest = sandbox.stub(UserSurveyWebviewController.prototype, "onRequest");
            const featureHints = sandbox.createStubInstance(FeatureHintService);
            featureHints.findHints.resolves([]);
            const { questions } = getStandardNPSQuestions();
            new UserSurveyWebviewController(context, { questions }, featureHints);
            const handler = onRequest
                .getCalls()
                .find((call) => call.args[0] === GetFeatureHintsRequest.type).args[1];

            const cancellation = new vscode.CancellationTokenSource();
            try {
                await handler(
                    {
                        answers: { nps: 4, comments: "F5 should run" },
                        dismissedHintIds: ["keymap"],
                    },
                    cancellation.token,
                );
            } finally {
                cancellation.dispose();
            }

            expect(featureHints.findHints).to.have.been.calledWith(
                { score: 4, feedback: "F5 should run" },
                sinon.match.any,
                ["keymap"],
            );
        });
    });

    suite("Eligibility checks", () => {
        test("should not prompt the user if they opted out of the survey", async () => {
            globalState.get.withArgs(NEVER_KEY, false).returns(true);

            const userSurvey = UserSurvey.getInstance();
            const result = await userSurvey["shouldPromptForFeedback"](testSurveySource);

            expect(result, `should not be eligible when '${NEVER_KEY}' is true`).to.be.false;
            expect(
                sendActionEvent,
                "Survey funnel telemetry should be emitted",
            ).to.have.been.calledWith(TelemetryViews.UserSurvey, TelemetryActions.SurveyFunnel, {
                additionalProps: {
                    step: FunnelSteps.EligibilityCheck,
                    outcome: "exit_optedOut",
                    surveySource: testSurveySource,
                },
            });
        });

        test("Should not prompt user if skip version is set", async () => {
            const testCurrentVersion = "1.skip.me";

            sandbox.stub(vscode.extensions, "getExtension").returns({
                packageJSON: {
                    version: testCurrentVersion,
                },
            } as vscode.Extension<unknown>);
            globalState.get.withArgs(SKIP_VERSION_KEY, "").returns(testCurrentVersion);

            const userSurvey = UserSurvey.getInstance();
            const result = await userSurvey["shouldPromptForFeedback"](testSurveySource);

            expect(result, "should not be eligible when skip version matches current version").to.be
                .false;
            expect(
                sendActionEvent,
                "Survey funnel telemetry should be emitted",
            ).to.have.been.calledWith(TelemetryViews.UserSurvey, TelemetryActions.SurveyFunnel, {
                additionalProps: {
                    step: FunnelSteps.EligibilityCheck,
                    outcome: "exit_skipVersion",
                    surveySource: testSurveySource,
                },
            });
        });

        test("Should not prompt if user was already considered today", async () => {
            // Simulate that the user was already considered today
            globalState.get.withArgs(NEVER_KEY, false).returns(false);
            globalState.get.withArgs(SKIP_VERSION_KEY, "").returns("");
            globalState.get.withArgs("nps/lastSessionDate").returns(new Date().toDateString());
            globalState.get.withArgs("nps/sessionCount").returns(999); // high enough to be eligible
            globalState.get.withArgs("nps/isCandidate").returns(true);

            const userSurvey = UserSurvey.getInstance();
            const result = await userSurvey["shouldPromptForFeedback"](testSurveySource);

            expect(result, "should not be eligible when user was already considered today").to.be
                .false;
            expect(
                sendActionEvent,
                "Survey funnel telemetry should be emitted",
            ).to.have.been.calledWith(TelemetryViews.UserSurvey, TelemetryActions.SurveyFunnel, {
                additionalProps: {
                    step: FunnelSteps.EligibilityCheck,
                    outcome: "exit_alreadyConsidered",
                    surveySource: testSurveySource,
                },
            });
        });

        test("Should not prompt if user has not used the extension enough", async () => {
            globalState.get.withArgs(NEVER_KEY, false).returns(false);
            globalState.get.withArgs(SKIP_VERSION_KEY, "").returns("");
            globalState.get.withArgs("nps/lastSessionDate").returns("01/01/2023"); // not today
            globalState.get.withArgs("nps/sessionCount").returns(1); // below threshold
            globalState.get.withArgs("nps/isCandidate").returns(true);

            const userSurvey = UserSurvey.getInstance();
            const result = await userSurvey["shouldPromptForFeedback"](testSurveySource);

            expect(result, "should not be eligible when sessionCount is below threshold").to.be
                .false;
            expect(
                sendActionEvent,
                "Survey funnel telemetry should be emitted",
            ).to.have.been.calledWith(TelemetryViews.UserSurvey, TelemetryActions.SurveyFunnel, {
                additionalProps: {
                    step: FunnelSteps.EligibilityCheck,
                    outcome: "exit_notEnoughSessions",
                    surveySource: testSurveySource,
                },
            });
        });

        test("Should not prompt if user is not selected by die roll", async () => {
            // Simulate failing the random selection (not a candidate)
            globalState.get.withArgs(NEVER_KEY, false).returns(false);
            globalState.get.withArgs(SKIP_VERSION_KEY, "").returns("");
            globalState.get.withArgs("nps/lastSessionDate").returns("01/01/2023"); // not today
            globalState.get.withArgs("nps/sessionCount").returns(999); // high enough to be eligible
            globalState.get.withArgs("nps/isCandidate").returns(false); // not already determined to be a candidate

            sandbox.stub(Math, "random").returns(SELECTION_PROBABILITY + 0.1); // ensure not selected by RNG check

            const userSurvey = UserSurvey.getInstance();
            const result = await userSurvey["shouldPromptForFeedback"](testSurveySource);

            expect(
                result,
                "showInformationMessage should not be called when user is not selected by die roll",
            ).to.be.false;
            expect(
                sendActionEvent,
                "Survey funnel telemetry should be emitted",
            ).to.have.been.calledWith(TelemetryViews.UserSurvey, TelemetryActions.SurveyFunnel, {
                additionalProps: {
                    step: FunnelSteps.EligibilityCheck,
                    outcome: "exit_notSelectedAsCandidate",
                    surveySource: testSurveySource,
                },
            });
        });
    });
});

const testSurveySource = "testSurveySource";
