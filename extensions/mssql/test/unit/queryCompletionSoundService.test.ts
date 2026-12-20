/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import childProcess = require("child_process");
import { Stats } from "fs";
import fsPromises = require("fs/promises");
import os = require("os");
import * as path from "path";
import * as chai from "chai";
import * as sinon from "sinon";
import sinonChai from "sinon-chai";
import * as vscode from "vscode";
import * as Constants from "../../src/constants/constants";
import { logger } from "../../src/models/logger";
import { QueryCompletionSoundService } from "../../src/services/queryCompletionSoundService";
import { TelemetryActions, TelemetryViews } from "../../src/sharedInterfaces/telemetry";
import * as stubs from "./stubs";
import { stubTelemetry } from "./utils";

const { expect } = chai;
chai.use(sinonChai);

suite("QueryCompletionSoundService", () => {
    const defaultAudioPath = path.join("/extension", "media", "query-complete.wav");
    const defaultErrorAudioPath = path.join("/extension", "media", "query-error.wav");
    let sandbox: sinon.SinonSandbox;
    let getConfigurationStub: sinon.SinonStub;
    let spawnProcessStub: sinon.SinonStub;
    let statFileStub: sinon.SinonStub;
    let platformStub: sinon.SinonStub;
    let sendErrorEvent: sinon.SinonStub;
    let loggerWarnStub: sinon.SinonStub;
    let loggerErrorStub: sinon.SinonStub;

    setup(() => {
        sandbox = sinon.createSandbox();
        getConfigurationStub = sandbox.stub(vscode.workspace, "getConfiguration");
        spawnProcessStub = sandbox.stub(childProcess, "spawn");
        statFileStub = sandbox.stub(fsPromises, "stat").resolves({
            isFile: () => true,
            size: 1024,
        } as Stats);
        platformStub = sandbox.stub(os, "platform").returns(Constants.Platform.Mac);
        sandbox.stub(os, "arch").returns("test-architecture");
        sandbox.stub(os, "homedir").returns("/home/test-user");
        sandbox.stub(os, "type").returns("test-os");
        sandbox.stub(os, "release").returns("test-release");
        sandbox.stub(os, "version").returns("test-version");
        ({ sendErrorEvent } = stubTelemetry(sandbox));
        sandbox.stub(logger, "withPrefix").returns(logger);
        loggerWarnStub = sandbox.stub(logger, "warn");
        loggerErrorStub = sandbox.stub(logger, "error");
    });

    teardown(() => {
        sandbox.restore();
    });

    function setConfiguration(enabled: boolean, audioFile = "", errorAudioFile = ""): void {
        getConfigurationStub.returns(
            stubs.createWorkspaceConfiguration({
                [Constants.configQueryCompletionSoundEnabled]: enabled,
                [Constants.configQueryCompletionSoundFile]: audioFile,
                [Constants.configQueryErrorSoundFile]: errorAudioFile,
            }),
        );
    }

    function createService(
        platform: NodeJS.Platform = Constants.Platform.Mac,
    ): QueryCompletionSoundService {
        platformStub.returns(platform);
        return new QueryCompletionSoundService("/extension");
    }

    function returnSuccessfulProcess(): void {
        spawnProcessStub.callsFake(() => {
            const audioProcess = new childProcess.ChildProcess();
            setImmediate(() => {
                audioProcess.emit("spawn");
                audioProcess.emit("close", 0, null);
            });
            return audioProcess;
        });
    }

    function createProcessThatClosesWith(code: number): childProcess.ChildProcess {
        const audioProcess = new childProcess.ChildProcess();
        setImmediate(() => {
            audioProcess.emit("spawn");
            audioProcess.emit("close", code, null);
        });
        return audioProcess;
    }

    test("does not start a player when the setting is disabled", async () => {
        setConfiguration(false, "/sounds/complete.wav");

        await createService().play();

        expect(spawnProcessStub).not.to.have.been.called;
    });

    test("plays a configured WAV file", async () => {
        setConfiguration(true, "/sounds/complete.wav");
        returnSuccessfulProcess();

        await createService().play();

        expect(spawnProcessStub).to.have.been.calledWith(
            "/usr/bin/afplay",
            ["/sounds/complete.wav"],
            sinon.match({
                windowsHide: true,
                stdio: "ignore",
            }),
        );
    });

    test("plays a configured WAV file that is exactly 400 KB", async () => {
        setConfiguration(true, "/sounds/complete.wav");
        statFileStub.resolves({
            isFile: () => true,
            size: 400 * 1024,
        } as Stats);
        returnSuccessfulProcess();

        await createService().play();

        expect(spawnProcessStub).to.have.been.calledWith("/usr/bin/afplay", [
            "/sounds/complete.wav",
        ]);
        expect(loggerErrorStub).not.to.have.been.called;
    });

    test("uses the bundled default when the configured WAV is larger than 400 KB", async () => {
        setConfiguration(true, "/sounds/large.wav");
        statFileStub.resolves({
            isFile: () => true,
            size: 400 * 1024 + 1,
        } as Stats);
        returnSuccessfulProcess();

        await createService().play();

        expect(spawnProcessStub).not.to.have.been.calledWith("/usr/bin/afplay", [
            "/sounds/large.wav",
        ]);
        expect(spawnProcessStub).to.have.been.calledWith("/usr/bin/afplay", [defaultAudioPath]);
        expect(loggerErrorStub).to.have.been.calledWith(
            'The configured query completion sound "/sounds/large.wav" is larger than 400 KB and will not be played. Using default sound instead.',
        );
    });

    test("expands the home directory in a configured path", async () => {
        setConfiguration(true, "~/sounds/complete.wav");
        returnSuccessfulProcess();

        await createService().play();

        const expandedPath = path.join("/home/test-user", "sounds", "complete.wav");
        expect(statFileStub).to.have.been.calledWith(expandedPath);
        expect(spawnProcessStub).to.have.been.calledWith("/usr/bin/afplay", [expandedPath]);
    });

    test("expands a forward-slash home directory path on Windows", async () => {
        setConfiguration(true, "~/sounds/complete.wav");
        returnSuccessfulProcess();

        await createService(Constants.Platform.Windows).play();

        expect(statFileStub).to.have.been.calledWith(
            path.join("/home/test-user", "sounds", "complete.wav"),
        );
    });

    test("plays the bundled default when the configured file type is unsupported", async () => {
        setConfiguration(true, "/sounds/complete.mp3");
        returnSuccessfulProcess();

        await createService().play();

        expect(statFileStub).not.to.have.been.called;
        expect(spawnProcessStub).to.have.been.calledWith("/usr/bin/afplay", [defaultAudioPath]);
        expect(loggerWarnStub).to.have.been.calledWith(
            'The configured query completion sound "/sounds/complete.mp3" is not a WAV file. Using default sound.',
        );
    });

    test("plays the bundled default when the configured file does not exist", async () => {
        setConfiguration(true, "/sounds/missing.wav");
        statFileStub.rejects(Object.assign(new Error("File not found"), { code: "ENOENT" }));
        returnSuccessfulProcess();

        await createService().play();

        expect(spawnProcessStub).to.have.been.calledWith("/usr/bin/afplay", [defaultAudioPath]);
    });

    test("stops playback after five seconds", async () => {
        const clock = sandbox.useFakeTimers();
        setConfiguration(true, "/sounds/long.wav");
        const audioProcess = new childProcess.ChildProcess();
        const killStub = sandbox.stub(audioProcess, "kill").returns(true);
        spawnProcessStub.callsFake(() => {
            setImmediate(() => audioProcess.emit("spawn"));
            return audioProcess;
        });

        const playPromise = createService().play();
        await clock.tickAsync(5_000);
        await playPromise;

        expect(killStub).to.have.been.called;
    });

    test("uses the bundled default when no custom file is configured", async () => {
        setConfiguration(true);
        returnSuccessfulProcess();

        await createService(Constants.Platform.Windows).play();

        expect(spawnProcessStub).to.have.been.calledWith(
            "powershell.exe",
            sinon.match(
                (args: string[]) =>
                    args.some((arg) => arg.includes("New-Object System.Media.SoundPlayer")),
                "PowerShell SoundPlayer command",
            ),
            sinon.match({
                env: sinon.match({
                    MSSQL_QUERY_COMPLETION_SOUND: defaultAudioPath,
                }),
            }),
        );
    });

    test("emits OS telemetry when no player can play the bundled default", async () => {
        setConfiguration(true);
        spawnProcessStub.callsFake(() => createProcessThatClosesWith(1));

        await createService(Constants.Platform.Linux).play();

        expect(sendErrorEvent).to.have.been.calledWith(
            TelemetryViews.QueryEditor,
            TelemetryActions.QueryCompletionSoundPlayback,
            {
                error: sinon.match({
                    message:
                        "Unable to play the bundled default query completion sound because no supported audio player could be used.",
                }),
                includeErrorMessage: true,
                additionalProps: {
                    platform: Constants.Platform.Linux,
                    architecture: "test-architecture",
                    osType: "test-os",
                    osRelease: "test-release",
                    osVersion: "test-version",
                    soundType: "success",
                },
            },
        );
        expect(loggerWarnStub).to.have.been.calledWith(
            "Unable to play the bundled default query completion sound because no supported audio player could be used.",
        );
    });

    test("falls back to the bundled default after a custom sound fails", async () => {
        setConfiguration(true, "/sounds/complete.wav");
        spawnProcessStub.callsFake((_command, args) =>
            createProcessThatClosesWith(args.includes("/sounds/complete.wav") ? 1 : 0),
        );

        await createService(Constants.Platform.Mac).play();

        expect(spawnProcessStub).to.have.been.calledWith("/usr/bin/afplay", [
            "/sounds/complete.wav",
        ]);
        expect(spawnProcessStub).to.have.been.calledWith("/usr/bin/afplay", [defaultAudioPath]);
        expect(sendErrorEvent).not.to.have.been.called;
        expect(loggerWarnStub).to.have.been.calledWith(
            'Unable to play the custom query completion sound "/sounds/complete.wav". Using default sound instead.',
        );
    });

    suite("error sound", () => {
        test("does not start a player when the setting is disabled", async () => {
            setConfiguration(false, "/sounds/complete.wav", "/sounds/error.wav");

            await createService().play(true);

            expect(spawnProcessStub).not.to.have.been.called;
        });

        test("plays only the bundled error sound when the query has errors", async () => {
            setConfiguration(true);
            returnSuccessfulProcess();

            await createService().play(true);

            expect(spawnProcessStub).to.have.been.calledOnceWith("/usr/bin/afplay", [
                defaultErrorAudioPath,
            ]);
        });

        test("plays the configured error WAV file instead of the completion file", async () => {
            setConfiguration(true, "/sounds/complete.wav", "/sounds/error.wav");
            returnSuccessfulProcess();

            await createService().play(true);

            expect(spawnProcessStub).to.have.been.calledOnceWith("/usr/bin/afplay", [
                "/sounds/error.wav",
            ]);
        });

        test("ignores the configured error file when the query succeeds", async () => {
            setConfiguration(true, "", "/sounds/error.wav");
            returnSuccessfulProcess();

            await createService().play(false);

            expect(spawnProcessStub).to.have.been.calledOnceWith("/usr/bin/afplay", [
                defaultAudioPath,
            ]);
        });

        test("falls back to the bundled error sound after a custom error sound fails", async () => {
            setConfiguration(true, "", "/sounds/error.wav");
            spawnProcessStub.callsFake((_command, args) =>
                createProcessThatClosesWith(args.includes("/sounds/error.wav") ? 1 : 0),
            );

            await createService().play(true);

            expect(spawnProcessStub).to.have.been.calledWith("/usr/bin/afplay", [
                defaultErrorAudioPath,
            ]);
            expect(loggerWarnStub).to.have.been.calledWith(
                'Unable to play the custom query error sound "/sounds/error.wav". Using default sound instead.',
            );
        });
    });
});
