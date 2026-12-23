/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as vscode from "vscode";
import { ConnectionUI } from "../../src/views/connectionUI";
import { IPrompter } from "../../src/prompts/question";
import { ConnectionStore, IConnectionStore } from "../../src/models/connectionStore";
import { MsalAzureController } from "../../src/azure/msal/msalAzureController";
import * as constants from "../../src/constants/constants";
import {
    IConnectionCredentialsQuickPickItem,
    CredentialsQuickPickItemType,
    IConnectionGroup,
} from "../../src/models/interfaces";
import { ConnectionCredentials } from "../../src/models/connectionCredentials";
import { AccountStore, IAccountStore } from "../../src/azure/accountStore";
import * as sinon from "sinon";
import * as chai from "chai";
import sinonChai from "sinon-chai";
import { stubVscodeWindow } from "./utils";
import { ConnectionConfig } from "../../src/connectionconfig/connectionconfig";
import * as LocConstants from "../../src/constants/locConstants";
import { CREATE_NEW_GROUP_ID } from "../../src/sharedInterfaces/connectionGroup";
import { InstantiationServiceBuilder } from "extension-toolkit/base";

const expect = chai.expect;

chai.use(sinonChai);

suite("Connection UI tests", () => {
    let sandbox: sinon.SinonSandbox;
    let connectionUI: ConnectionUI;
    let vscodeWindowStubs: ReturnType<typeof stubVscodeWindow>;
    let connectionStoreStub: sinon.SinonStubbedInstance<ConnectionStore>;
    let azureControllerStub: sinon.SinonStubbedInstance<MsalAzureController>;
    let accountStoreStub: sinon.SinonStubbedInstance<AccountStore>;
    let onDisconnectStub: sinon.SinonStub;

    let promptStub: sinon.SinonStub;
    let promptSingleStub: sinon.SinonStub;
    let prompter: IPrompter;

    let quickPick: vscode.QuickPick<IConnectionCredentialsQuickPickItem>;
    let quickPickShowStub: sinon.SinonStub;
    let quickPickHideStub: sinon.SinonStub;
    let quickPickDisposeStub: sinon.SinonStub;
    let executeCommandStub: sinon.SinonStub;
    let onDidChangeSelectionEmitter: vscode.EventEmitter<IConnectionCredentialsQuickPickItem[]>;
    let onDidHideEmitter: vscode.EventEmitter<void>;

    setup(() => {
        sandbox = sinon.createSandbox();
        vscodeWindowStubs = stubVscodeWindow(sandbox);

        quickPickShowStub = sandbox.stub();
        quickPickHideStub = sandbox.stub();
        quickPickDisposeStub = sandbox.stub();
        onDidChangeSelectionEmitter = new vscode.EventEmitter<
            IConnectionCredentialsQuickPickItem[]
        >();
        onDidHideEmitter = new vscode.EventEmitter<void>();

        quickPick = {
            items: [],
            placeholder: undefined,
            matchOnDescription: false,
            ignoreFocusOut: false,
            canSelectMany: false,
            busy: false,
            show: quickPickShowStub,
            hide: quickPickHideStub,
            dispose: quickPickDisposeStub,
            onDidChangeSelection: onDidChangeSelectionEmitter.event,
            onDidHide: onDidHideEmitter.event,
        } as unknown as vscode.QuickPick<IConnectionCredentialsQuickPickItem>;

        vscodeWindowStubs.createQuickPick.returns(quickPick);
        vscodeWindowStubs.showErrorMessage.resolves(undefined);
        executeCommandStub = sandbox.stub(vscode.commands, "executeCommand").resolves(undefined);

        connectionStoreStub = sandbox.createStubInstance(ConnectionStore);
        accountStoreStub = sandbox.createStubInstance(AccountStore);
        azureControllerStub = sandbox.createStubInstance(MsalAzureController);
        onDisconnectStub = sandbox.stub().resolves(true);

        promptStub = sandbox.stub();
        promptSingleStub = sandbox.stub();
        prompter = {
            prompt: promptStub,
            promptSingle: promptSingleStub,
            promptCallback: sandbox.stub(),
        } as unknown as IPrompter;

        connectionUI = new ConnectionUI(
            azureControllerStub,
            prompter,
            onDisconnectStub,
            connectionStoreStub,
            accountStoreStub,
        );
    });

    teardown(() => {
        onDidChangeSelectionEmitter.dispose();
        onDidHideEmitter.dispose();
        sandbox.restore();
    });

    test("showConnections with recent and new connection", async () => {
        const item: IConnectionCredentialsQuickPickItem = {
            connectionCreds: undefined,
            quickPickItemType: CredentialsQuickPickItemType.NewConnection,
            label: undefined,
        };
        const mockConnection = { server: "test" };

        promptStub.resolves(mockConnection);

        const promptPromise = connectionUI.promptForConnection(undefined);
        onDidChangeSelectionEmitter.fire([item]);
        await promptPromise;

        expect(quickPickShowStub).to.have.been.calledOnce;
    });

    test("showConnections with recent and edit connection", async () => {
        const testCreds = new ConnectionCredentials();
        testCreds.server = "test";
        const item: IConnectionCredentialsQuickPickItem = {
            connectionCreds: testCreds,
            quickPickItemType: CredentialsQuickPickItemType.Mru,
            label: undefined,
        };

        const promptPromise = connectionUI.promptForConnection(undefined);
        onDidChangeSelectionEmitter.fire([item]);
        await promptPromise;

        expect(quickPickShowStub).to.have.been.calledOnce;
    });

    test("showConnections with recent but no selection", async () => {
        const promptForConnectionPromise = connectionUI.promptForConnection(undefined);
        onDidHideEmitter.fire();
        await promptForConnectionPromise;

        expect(quickPickShowStub).to.have.been.calledOnce;
    });

    test("showDatabasesOnCurrentServer should disconnect using the injected disconnect callback", async () => {
        vscodeWindowStubs.showQuickPick.callsFake(async (items: vscode.QuickPickItem[]) => {
            return items[items.length - 1]; // the "disconnect" option is appended last
        });
        promptSingleStub.resolves(true);

        const result = await connectionUI.showDatabasesOnCurrentServer({ server: "test" } as any, [
            "db1",
            "db2",
        ]);

        expect(result).to.be.undefined;
        expect(onDisconnectStub).to.have.been.calledOnce;
    });

    test("addNewAccount should add an account using the injected azure controller", async () => {
        const mockAccount = { displayInfo: { displayName: "test" } };
        azureControllerStub.addAccount.resolves(mockAccount as any);

        const result = await connectionUI.addNewAccount();

        expect(result).to.equal(mockAccount);
        expect(azureControllerStub.addAccount).to.have.been.calledOnceWithExactly(accountStoreStub);
    });

    test("promptLanguageFlavor should prompt for a language flavor", async () => {
        const mockProvider = { providerId: "test" };
        promptSingleStub.resolves(mockProvider);

        await connectionUI.promptLanguageFlavor();

        expect(promptSingleStub).to.have.been.calledOnce;
    });

    test("promptToCancelConnection should prompt for cancellation", async () => {
        promptSingleStub.resolves(true);

        await connectionUI.promptToCancelConnection();

        expect(promptSingleStub).to.have.been.calledOnce;
    });

    test("promptForPassword should prompt for password", async () => {
        promptSingleStub.resolves("password");

        await connectionUI.promptToCancelConnection();

        expect(promptSingleStub).to.have.been.calledOnce;
    });

    test("promptToChangeLanguageMode should prompt for language mode - selection", async () => {
        promptSingleStub.resolves(true);

        const isLanguageModeSqlStub = sandbox.stub();
        // should return true to simulate the language mode being SQL
        isLanguageModeSqlStub.resolves(true);
        connectionUI["waitForLanguageModeToBeSql"] = isLanguageModeSqlStub;

        await connectionUI.promptToChangeLanguageMode();

        expect(promptSingleStub).to.have.been.calledOnce;
        expect(executeCommandStub).to.have.been.calledOnceWithExactly(
            "workbench.action.editor.changeLanguageMode",
        );
    });

    test("promptToChangeLanguageMode should prompt for language mode - no selection", async () => {
        promptSingleStub.resolves(undefined);

        await connectionUI.promptToChangeLanguageMode();

        expect(promptSingleStub).to.have.been.calledOnce;
        expect(executeCommandStub).to.not.have.been.called;
    });

    test("removeProfile should prompt for a profile and remove it", async () => {
        connectionStoreStub.getProfilePickListItems.resolves([
            {
                connectionCreds: undefined,
                quickPickItemType: undefined,
                label: "test",
            },
        ]);
        connectionStoreStub.removeProfile.resolves(true);
        const mockItem = {
            ConfirmRemoval: true,
            ChooseProfile: {
                connectionCreds: {},
            },
        };
        promptStub.resolves(mockItem);

        await connectionUI.removeProfile();

        expect(connectionStoreStub.getProfilePickListItems).to.have.been.calledOnce;
        expect(promptStub).to.have.been.calledOnce;
        expect(connectionStoreStub.removeProfile).to.have.been.calledOnce;
    });

    test("removeProfile should show error if there are no profiles to remove", async () => {
        connectionStoreStub.getProfilePickListItems.resolves(undefined);

        await connectionUI.removeProfile();

        expect(connectionStoreStub.getProfilePickListItems).to.have.been.calledOnce;
        expect(promptStub).to.not.have.been.called;
        expect(vscodeWindowStubs.showErrorMessage).to.have.been.calledOnce;
    });

    test("promptToManageProfiles should prompt to manage profile", async () => {
        promptSingleStub.resolves(true);

        await connectionUI.promptToManageProfiles();

        expect(promptSingleStub).to.have.been.calledOnce;
    });

    test("promptToManageProfiles should show saved profiles and open selected profile for edit", async () => {
        const selectedProfileItem: IConnectionCredentialsQuickPickItem = {
            label: "Test Profile",
            quickPickItemType: CredentialsQuickPickItemType.Profile,
            connectionCreds: new ConnectionCredentials(),
        };
        connectionStoreStub.getProfilePickListItems.resolves([selectedProfileItem]);

        promptSingleStub.onFirstCall().callsFake(async (question: any) => {
            const editChoice = question.choices.find(
                (choice: { name: string; value: number }) =>
                    choice.name === LocConstants.EditProfilesLabel,
            );
            await question.onAnswered(editChoice.value);
            return undefined;
        });
        promptStub.resolves({
            ChooseProfile: selectedProfileItem,
        });

        await connectionUI.promptToManageProfiles();

        expect(connectionStoreStub.getProfilePickListItems).to.have.been.calledOnce;
        expect(executeCommandStub).to.have.been.calledWithExactly(
            "mssql.editConnection",
            selectedProfileItem.connectionCreds,
        );
    });

    test("promptToManageProfiles Create task should open the connection dialog directly", async () => {
        promptSingleStub.onFirstCall().callsFake(async (question: any) => {
            const createChoice = question.choices.find(
                (choice: { name: string; value: number }) =>
                    choice.name === LocConstants.CreateProfileLabel,
            );
            await question.onAnswered(createChoice.value);
            return undefined;
        });

        await connectionUI.promptToManageProfiles();

        expect(executeCommandStub).to.have.been.calledWithExactly(constants.cmdAddObjectExplorer);
    });

    test("promptToManageProfiles Remove task should remove a profile using the injected connection store", async () => {
        connectionStoreStub.getProfilePickListItems.resolves([
            {
                connectionCreds: {} as any,
                quickPickItemType: undefined,
                label: "test",
            },
        ]);
        connectionStoreStub.removeProfile.resolves(true);
        promptStub.resolves({
            ConfirmRemoval: true,
            ChooseProfile: { connectionCreds: {} },
        });

        promptSingleStub.onFirstCall().callsFake(async (question: any) => {
            const removeChoice = question.choices.find(
                (choice: { name: string; value: number }) =>
                    choice.name === LocConstants.RemoveProfileLabel,
            );
            await question.onAnswered(removeChoice.value);
            return undefined;
        });

        await connectionUI.promptToManageProfiles();

        expect(connectionStoreStub.removeProfile).to.have.been.calledOnce;
    });

    test("promptToManageProfiles ClearRecentlyUsed task should clear recently used connections using the injected connection store", async () => {
        connectionStoreStub.clearRecentlyUsed.resolves(true);
        promptSingleStub.onFirstCall().callsFake(async (question: any) => {
            const clearChoice = question.choices.find(
                (choice: { name: string; value: number }) =>
                    choice.name === LocConstants.ClearRecentlyUsedLabel,
            );
            await question.onAnswered(clearChoice.value);
            return undefined;
        });
        promptSingleStub.onSecondCall().resolves(true);

        await connectionUI.promptToManageProfiles();

        expect(connectionStoreStub.clearRecentlyUsed).to.have.been.calledOnce;
    });

    test("editProfile should show an error if there are no saved profiles", async () => {
        connectionStoreStub.getProfilePickListItems.resolves([]);

        const result = await connectionUI.editProfile();

        expect(result).to.be.false;
        expect(vscodeWindowStubs.showErrorMessage).to.have.been.calledOnceWithExactly(
            LocConstants.msgNoProfilesToEdit,
        );
        expect(executeCommandStub).to.not.have.been.calledWith("mssql.editConnection");
    });

    test("getConnectionGroupOptions", async () => {
        const mockGroups: IConnectionGroup[] = [
            {
                id: "0000",
                name: "Parent Group One",
                parentId: ConnectionConfig.ROOT_GROUP_ID,
                configSource: vscode.ConfigurationTarget.Global,
            },
            {
                id: "1111",
                name: "Parent Group Two",
                parentId: ConnectionConfig.ROOT_GROUP_ID,
                configSource: vscode.ConfigurationTarget.Global,
            },
            {
                id: "0000-0000",
                name: "Child Group",
                parentId: "0000",
                configSource: vscode.ConfigurationTarget.Global,
            }, // two child groups with the same name but different parents
            {
                id: "1111-0000",
                name: "Child Group",
                parentId: "1111",
                configSource: vscode.ConfigurationTarget.Global,
            },
            {
                id: "1111-1111",
                name: "Other Child Group",
                parentId: "1111",
                configSource: vscode.ConfigurationTarget.Global,
            }, // a child group with a unique name shouldn't have parent prefix
        ];

        connectionStoreStub.readAllConnectionGroups.resolves(mockGroups);

        const options = await connectionUI.getConnectionGroupOptions();

        expect(options).to.have.lengthOf(mockGroups.length + 2); // +2 for root and 'create new' options
        expect(options[0], "Root node should be first").to.deep.equal({
            displayName: LocConstants.ConnectionDialog.default,
            value: ConnectionConfig.ROOT_GROUP_ID,
        });
        expect(options[1], "'Create new' option should be second").to.deep.equal({
            displayName: LocConstants.ConnectionDialog.createConnectionGroup,
            value: CREATE_NEW_GROUP_ID,
        });

        expect(
            options.map((group) => group.displayName),
            "Should include parent prefix for child groups that have identical names, but not for unique names",
        ).to.deep.include.members([
            "Parent Group One > Child Group",
            "Parent Group Two > Child Group",
            "Other Child Group",
        ]);

        const child = options.find((group) => group.value === "0000-0000");
        expect(child?.name, "Should have the name without parents").to.equal("Child Group");
        expect(child?.parentId).to.equal("0000");
        expect(
            options.find((group) => group.value === "0000")?.parentId,
            "A top-level group should have no parent",
        ).to.be.undefined;
    });

    suite("Dependency injection", () => {
        test("createInstance produces distinct ConnectionUI instances sharing the same registered stores", () => {
            const builder = new InstantiationServiceBuilder();
            builder.define(IConnectionStore, connectionStoreStub as unknown as ConnectionStore);
            builder.define(IAccountStore, accountStoreStub as unknown as AccountStore);
            const instantiationService = builder.seal();

            const firstOnDisconnect = sandbox.stub().resolves(true);
            const secondOnDisconnect = sandbox.stub().resolves(false);

            const firstConnectionUI = instantiationService.createInstance(
                ConnectionUI,
                azureControllerStub,
                prompter,
                firstOnDisconnect,
            );
            const secondConnectionUI = instantiationService.createInstance(
                ConnectionUI,
                azureControllerStub,
                prompter,
                secondOnDisconnect,
            );

            expect(firstConnectionUI).to.not.equal(secondConnectionUI);

            expect(firstConnectionUI["_connectionStore"]).to.equal(connectionStoreStub);
            expect(secondConnectionUI["_connectionStore"]).to.equal(connectionStoreStub);
            expect(firstConnectionUI["_connectionStore"]).to.equal(
                secondConnectionUI["_connectionStore"],
            );

            expect(firstConnectionUI["_accountStore"]).to.equal(accountStoreStub);
            expect(secondConnectionUI["_accountStore"]).to.equal(accountStoreStub);
            expect(firstConnectionUI["_accountStore"]).to.equal(
                secondConnectionUI["_accountStore"],
            );

            // Runtime args (azureController, prompter, onDisconnect) remain manager-specific
            // and are not shared/overridden by the DI container.
            expect(firstConnectionUI["_onDisconnect"]).to.equal(firstOnDisconnect);
            expect(secondConnectionUI["_onDisconnect"]).to.equal(secondOnDisconnect);

            instantiationService.dispose();
        });
    });
});
