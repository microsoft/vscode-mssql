/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { expect } from "chai";

import {
    applyFieldRules,
    captureOriginalLabels,
    cleanConnection,
    FormComponents,
    getDatabaseFetchKey,
    getInvalidFields,
    isReadyForDatabaseFetch,
    shouldRefreshDatabaseList,
    validateField,
} from "../../src/webviews/pages/ConnectionDialog/connectionFormRules";
import {
    AuthenticationType,
    ConnectionDialogFormItemSpec,
    IConnectionDialogProfile,
} from "../../src/sharedInterfaces/connectionDialog";
import { FormItemType } from "../../src/sharedInterfaces/form";
import { locConstants } from "../../src/webviews/common/locConstants";

function spec(
    propertyName: keyof IConnectionDialogProfile,
    extra: Partial<ConnectionDialogFormItemSpec> = {},
): ConnectionDialogFormItemSpec {
    return {
        propertyName,
        label: `${propertyName} label`,
        tooltip: `${propertyName} tooltip`,
        required: false,
        type: FormItemType.Input,
        ...extra,
    };
}

function createComponents(): FormComponents {
    return {
        server: spec("server"),
        user: spec("user"),
        password: spec("password"),
        savePassword: spec("savePassword"),
        accountId: spec("accountId"),
        tenantId: spec("tenantId", { hidden: true, options: [] }),
        database: spec("database"),
    };
}

function profile(values: Partial<IConnectionDialogProfile>): IConnectionDialogProfile {
    return values as IConnectionDialogProfile;
}

suite("Connection form rules", () => {
    suite("validateField", () => {
        test("requires a server", () => {
            expect(validateField("server", profile({ server: "" })).isValid).to.be.false;
            expect(validateField("server", profile({ server: "localhost" })).isValid).to.be.true;
        });

        test("accepts a blank or valid port and rejects anything else", () => {
            expect(validateField("port", profile({})).isValid).to.be.true;
            expect(validateField("port", profile({ port: 1433 })).isValid).to.be.true;
            expect(validateField("port", profile({ port: "not-a-port" as never })).isValid).to.be
                .false;
            expect(validateField("port", profile({ port: 70000 })).isValid).to.be.false;
        });

        test("requires a user name for SQL login", () => {
            const result = validateField(
                "user",
                profile({ authenticationType: AuthenticationType.SqlLogin, user: "" }),
            );
            expect(result).to.deep.equal({
                isValid: false,
                validationMessage: locConstants.connectionDialog.usernameIsRequired,
            });
        });

        test("asks for the application ID for Service Principal", () => {
            const result = validateField(
                "user",
                profile({
                    authenticationType: AuthenticationType.ActiveDirectoryServicePrincipal,
                }),
            );
            expect(result.validationMessage).to.equal(
                locConstants.connectionDialog.applicationClientIdIsRequired,
            );
        });

        test("does not require a user name for Entra Default", () => {
            expect(
                validateField(
                    "user",
                    profile({ authenticationType: AuthenticationType.ActiveDirectoryDefault }),
                ).isValid,
            ).to.be.true;
        });

        test("requires a client secret for Service Principal unless it is marked empty", () => {
            const servicePrincipal = {
                authenticationType: AuthenticationType.ActiveDirectoryServicePrincipal,
            };
            expect(validateField("password", profile(servicePrincipal)).isValid).to.be.false;
            expect(
                validateField(
                    "password",
                    profile({ ...servicePrincipal, emptyPasswordInput: true }),
                ).isValid,
            ).to.be.true;
        });

        test("requires an account and tenant only for Entra MFA", () => {
            const mfa = profile({ authenticationType: AuthenticationType.AzureMFA });
            const sql = profile({ authenticationType: AuthenticationType.SqlLogin });
            expect(validateField("accountId", mfa).isValid).to.be.false;
            expect(validateField("tenantId", mfa).isValid).to.be.false;
            expect(validateField("accountId", sql).isValid).to.be.true;
        });
    });

    suite("applyFieldRules", () => {
        test("shows an optional user and hides password fields for Entra Default", () => {
            const components = createComponents();
            const result = applyFieldRules(
                components,
                profile({ authenticationType: AuthenticationType.ActiveDirectoryDefault }),
                captureOriginalLabels(components),
            );

            expect(result.user!.hidden).to.be.false;
            expect(result.user!.required).to.be.false;
            expect(result.password!.hidden).to.be.true;
            expect(result.savePassword!.hidden).to.be.true;
            expect(result.accountId!.hidden).to.be.true;
            expect(result.tenantId!.hidden).to.be.true;
        });

        test("shows the tenant only when the account has more than one", () => {
            const components = createComponents();
            const labels = captureOriginalLabels(components);
            const mfa = profile({ authenticationType: AuthenticationType.AzureMFA });

            expect(applyFieldRules(components, mfa, labels).tenantId!.hidden).to.be.true;

            components.tenantId = {
                ...components.tenantId!,
                options: [
                    { displayName: "A", value: "a" },
                    { displayName: "B", value: "b" },
                ],
            };
            const result = applyFieldRules(components, mfa, labels);
            expect(result.tenantId!.hidden).to.be.false;
            expect(result.accountId!.hidden).to.be.false;
        });

        test("relabels user and password for Service Principal and restores them after", () => {
            const components = createComponents();
            const labels = captureOriginalLabels(components);

            const servicePrincipal = applyFieldRules(
                components,
                profile({ authenticationType: AuthenticationType.ActiveDirectoryServicePrincipal }),
                labels,
            );
            expect(servicePrincipal.user!.label).to.equal(
                locConstants.connectionDialog.applicationClientId,
            );
            expect(servicePrincipal.password!.label).to.equal(
                locConstants.connectionDialog.clientSecret,
            );
            expect(servicePrincipal.savePassword!.label).to.equal(
                locConstants.connectionDialog.saveSecret,
            );

            const sqlLogin = applyFieldRules(
                servicePrincipal,
                profile({ authenticationType: AuthenticationType.SqlLogin }),
                labels,
            );
            expect(sqlLogin.user!.label).to.equal("user label");
            expect(sqlLogin.user!.tooltip).to.equal("user tooltip");
            expect(sqlLogin.password!.label).to.equal("password label");
        });

        test("keeps unchanged specs and the record itself when nothing changes", () => {
            const components = createComponents();
            const labels = captureOriginalLabels(components);
            const sql = profile({ authenticationType: AuthenticationType.SqlLogin });

            const first = applyFieldRules(components, sql, labels);
            const second = applyFieldRules(first, { ...sql, server: "typing" }, labels);

            expect(second).to.equal(first);
            expect(second.server).to.equal(first.server);
        });

        test("clears the validation message of a field that becomes hidden", () => {
            const components = createComponents();
            components.password = {
                ...components.password!,
                validation: { isValid: false, validationMessage: "required" },
            };

            const result = applyFieldRules(
                components,
                profile({ authenticationType: AuthenticationType.Integrated }),
                captureOriginalLabels(components),
            );

            expect(result.password!.hidden).to.be.true;
            expect(result.password!.validation).to.be.undefined;
        });
    });

    test("getInvalidFields ignores hidden fields", () => {
        const components = applyFieldRules(
            createComponents(),
            profile({ authenticationType: AuthenticationType.Integrated }),
            {},
        );

        const invalid = getInvalidFields(
            profile({ authenticationType: AuthenticationType.Integrated, server: "" }),
            components,
            ["server", "user", "password", "accountId"],
        );

        expect(invalid).to.deep.equal(["server"]);
    });

    test("cleanConnection clears the values of hidden fields", () => {
        const components = applyFieldRules(
            createComponents(),
            profile({ authenticationType: AuthenticationType.Integrated }),
            {},
        );

        const cleaned = cleanConnection(
            profile({
                authenticationType: AuthenticationType.Integrated,
                server: "localhost",
                user: "left over",
                password: "left over",
            }),
            components,
        );

        expect(cleaned.server).to.equal("localhost");
        expect(cleaned.user).to.be.undefined;
        expect(cleaned.password).to.be.undefined;
    });

    test("isReadyForDatabaseFetch checks the credentials each authentication type needs", () => {
        const sqlLogin = profile({
            server: "localhost",
            authenticationType: AuthenticationType.SqlLogin,
            user: "sa",
            password: "pw",
        });

        expect(isReadyForDatabaseFetch({ ...sqlLogin, server: "" })).to.be.false;
        expect(isReadyForDatabaseFetch({ ...sqlLogin, user: "" })).to.be.false;
        expect(isReadyForDatabaseFetch(sqlLogin)).to.be.true;
        expect(
            isReadyForDatabaseFetch(
                profile({ server: "s", authenticationType: AuthenticationType.AzureMFA }),
            ),
        ).to.be.false;
        expect(
            isReadyForDatabaseFetch(
                profile({
                    server: "s",
                    authenticationType: AuthenticationType.AzureMFA,
                    accountId: "a",
                }),
            ),
        ).to.be.true;
        expect(
            isReadyForDatabaseFetch(
                profile({ server: "s", authenticationType: AuthenticationType.Integrated }),
            ),
        ).to.be.true;
    });

    test("getDatabaseFetchKey changes with every detail that can change the list", () => {
        const base = profile({
            server: "myServer",
            authenticationType: AuthenticationType.SqlLogin,
            user: "sa",
            accountId: "acc1",
            tenantId: "ten1",
        });

        const key = getDatabaseFetchKey(base);
        expect(getDatabaseFetchKey({ ...base })).to.equal(key);
        expect(getDatabaseFetchKey({ ...base, profileName: "name", database: "db" })).to.equal(key);

        const changes: Partial<IConnectionDialogProfile>[] = [
            { server: "other" },
            { port: 1434 },
            { user: "reader" },
            { password: "new" },
            { accountId: "acc2" },
            { tenantId: "ten2" },
            { encrypt: "Strict" },
            { trustServerCertificate: true },
        ];
        for (const change of changes) {
            const changed = getDatabaseFetchKey({ ...base, ...change });
            expect(changed, JSON.stringify(change)).to.not.equal(key);
        }
    });

    test("shouldRefreshDatabaseList waits for blur only on typed fields", () => {
        for (const typed of ["server", "port", "user", "password"] as const) {
            expect(shouldRefreshDatabaseList(typed, false), typed).to.be.false;
            expect(shouldRefreshDatabaseList(typed, true), typed).to.be.true;
        }
        for (const picked of [
            "authenticationType",
            "accountId",
            "tenantId",
            "encrypt",
            "trustServerCertificate",
        ] as const) {
            expect(shouldRefreshDatabaseList(picked, false), picked).to.be.true;
        }
        expect(shouldRefreshDatabaseList("profileName", true)).to.be.false;
    });
});
