/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as vscode from "vscode";

import type {
    SqlAppDeployPanel,
    SqlAppDeploySelectParams,
    SqlAppDeploySettings,
    SqlAppPickOption,
} from "../sharedInterfaces/sqlAppBuild";
import * as signIn from "./sqlAppCloudSignIn";

/** What the panel needs from Azure, Fabric, and the CLIs; replaced in tests. */
export type SqlAppDeployPanelServices = Pick<
    typeof signIn,
    | "listAccounts"
    | "addAccount"
    | "listTenants"
    | "homeTenantOf"
    | "listSubscriptions"
    | "listWorkspaces"
    | "azureCliUserFor"
    | "signInAzureCli"
    | "selectAzureCliSubscription"
    | "rayfinTenant"
    | "signInRayfin"
    | "newResourceGroupName"
>;

export interface SqlAppDeployPanelOptions {
    appDir: string;
    appName: string;
    /** Fabric picks a workspace; Azure picks a subscription. */
    fabric: boolean;
    /** Container Apps picks a region; App Service Builder runs in one. */
    pickRegion: boolean;
    /** Settings from the build record, or the ones used last time. */
    initial?: Partial<SqlAppDeploySettings>;
    onChange: (panel: SqlAppDeployPanel) => void;
    /** Called when the settings are complete, to save them. */
    onSettings: (settings: SqlAppDeploySettings) => void;
    /** Called when the deploy can run: settings complete and the CLI signed in. */
    onReady: () => void;
    services?: SqlAppDeployPanelServices;
}

function errorText(err: unknown): string {
    return err instanceof Error ? err.message : String(err);
}

/** Keeps an id that is still offered and usable. */
function keep(id: string | undefined, options: SqlAppPickOption[]): string | undefined {
    return id && options.some((o) => o.id === id && !o.disabledReason) ? id : undefined;
}

/** The only usable option, if there is exactly one. */
function only(options: SqlAppPickOption[]): string | undefined {
    const usable = options.filter((o) => !o.disabledReason);
    return usable.length === 1 ? usable[0].id : undefined;
}

/**
 * The "Where to deploy" panel. It picks what it can by itself (one account, one subscription, the
 * last ones used), asks for the rest, and signs the deploy's CLI in to the picked tenant.
 */
export class SqlAppDeployPanelModel {
    public panel: SqlAppDeployPanel;
    private readonly _services: SqlAppDeployPanelServices;
    private _signIn: vscode.CancellationTokenSource | undefined;
    private _started = false;
    private _version = 0;

    constructor(private readonly _options: SqlAppDeployPanelOptions) {
        this._services = _options.services ?? signIn;
        this.panel = {
            accounts: [],
            tenants: [],
            subscriptions: [],
            workspaces: [],
            regions: _options.pickRegion ? signIn.CONTAINER_APPS_REGIONS : [],
            settings: {
                ..._options.initial,
                ...(_options.pickRegion
                    ? { region: _options.initial?.region ?? signIn.DEFAULT_REGION }
                    : {}),
            },
            cli: { tool: _options.fabric ? "rayfin" : "az", state: "idle" },
            complete: false,
        };
        this.panel.complete = this.complete;
    }

    /** Settings complete and the CLI signed in. */
    public get ready(): boolean {
        return this.complete && this.panel.cli.state === "ready";
    }

    public get complete(): boolean {
        return signIn.deploySettingsComplete(this.panel.settings, this._options.fabric);
    }

    public get settings(): Partial<SqlAppDeploySettings> {
        return this.panel.settings;
    }

    /** Loads the accounts and picks what it can. Runs once. */
    public async start(): Promise<void> {
        if (this._started) {
            return;
        }
        this._started = true;
        await this.loadAccounts(this.panel.settings.accountId);
    }

    public async select({ field, value }: SqlAppDeploySelectParams): Promise<void> {
        switch (field) {
            case "account":
                return this.chooseAccount(value, false);
            case "tenant":
                return this.chooseTenant(value, false);
            case "subscription": {
                const option = this.panel.subscriptions.find((s) => s.id === value);
                if (option && !option.disabledReason) {
                    this.patch({ subscriptionId: value, subscriptionName: option.label });
                    await this.settled();
                }
                return;
            }
            case "workspace": {
                const option = this.panel.workspaces.find((w) => w.id === value);
                this.patch({ workspaceId: option?.id, workspaceName: option?.label });
                return this.settled();
            }
            case "region":
                this.patch({ region: value });
                return this.settled();
        }
    }

    /**
     * "Sign in to Azure" (or Fabric): signs an account in when none is picked, then the deploy's
     * CLI. Returns false when the user still has to pick something (several accounts or
     * subscriptions): the page then opens the settings.
     */
    public async signIn(): Promise<boolean> {
        if (!this.panel.settings.accountId) {
            if (this.panel.accounts.length > 0) {
                return false;
            }
            await this.addAccount();
        }
        if (!this.complete) {
            return false;
        }
        if (this.panel.cli.state === "needsSignIn" || this.panel.cli.state === "failed") {
            await this.signInCli();
        }
        return true;
    }

    public async addAccount(): Promise<void> {
        try {
            const id = await this._services.addAccount();
            await this.loadAccounts(id);
        } catch (err) {
            this.update({ error: errorText(err) });
        }
    }

    /** Signs the CLI in to the tenant; the browser opens for the user to finish. */
    public async signInCli(): Promise<void> {
        const tenantId = this.panel.settings.tenantId;
        if (!tenantId || this.panel.cli.state === "signingIn") {
            return;
        }
        this._signIn = new vscode.CancellationTokenSource();
        this.update({ cli: { ...this.panel.cli, state: "signingIn", message: undefined } });
        try {
            if (this._options.fabric) {
                await this._services.signInRayfin(
                    tenantId,
                    this._options.appDir,
                    this._signIn.token,
                );
            } else {
                await this._services.signInAzureCli(tenantId, this._signIn.token);
            }
            await this.checkCli();
        } catch (err) {
            const cancelled = err instanceof vscode.CancellationError;
            this.update({
                cli: {
                    ...this.panel.cli,
                    state: cancelled ? "needsSignIn" : "failed",
                    message: cancelled ? undefined : errorText(err),
                },
            });
        } finally {
            this._signIn?.dispose();
            this._signIn = undefined;
        }
    }

    public cancelSignIn(): void {
        this._signIn?.cancel();
    }

    public dispose(): void {
        this._signIn?.cancel();
    }

    private async loadAccounts(preferred: string | undefined): Promise<void> {
        this.update({ loading: "accounts", error: undefined });
        try {
            const accounts = await this._services.listAccounts();
            this.update({ accounts, loading: undefined });
            const accountId = keep(preferred, accounts) ?? only(accounts);
            if (accountId) {
                await this.chooseAccount(accountId, true);
            }
        } catch (err) {
            this.update({ loading: undefined, error: errorText(err) });
        }
    }

    /** `keepRest`: keep the tenant and subscription picked before, when they still exist. */
    private async chooseAccount(accountId: string, keepRest: boolean): Promise<void> {
        const account = this.panel.accounts.find((a) => a.id === accountId);
        if (!account) {
            return;
        }
        const version = ++this._version;
        const previous = this.panel.settings;
        this.update({
            loading: "tenants",
            error: undefined,
            tenants: [],
            subscriptions: [],
            workspaces: [],
            settings: {
                accountId,
                accountLabel: account.label,
                region: previous.region,
                resourceGroup: previous.resourceGroup,
            },
        });
        try {
            const tenants = await this._services.listTenants(accountId);
            if (version !== this._version) {
                return;
            }
            this.update({ tenants, loading: undefined });
            const home = this._services.homeTenantOf(accountId);
            const tenantId =
                (keepRest ? keep(previous.tenantId, tenants) : undefined) ??
                only(tenants) ??
                keep(home, tenants);
            if (tenantId) {
                await this.chooseTenant(tenantId, keepRest, previous);
            } else {
                await this.settled();
            }
        } catch (err) {
            this.update({ loading: undefined, error: errorText(err) });
        }
    }

    private async chooseTenant(
        tenantId: string,
        keepRest: boolean,
        previous: Partial<SqlAppDeploySettings> = this.panel.settings,
    ): Promise<void> {
        const accountId = this.panel.settings.accountId;
        if (!accountId) {
            return;
        }
        const version = ++this._version;
        const fabric = this._options.fabric;
        this.update({
            loading: fabric ? "workspaces" : "subscriptions",
            error: undefined,
            subscriptions: [],
            workspaces: [],
        });
        this.patch({
            tenantId,
            subscriptionId: undefined,
            subscriptionName: undefined,
            workspaceId: undefined,
            workspaceName: undefined,
        });
        try {
            if (fabric) {
                const workspaces = await this._services.listWorkspaces(tenantId);
                if (version !== this._version) {
                    return;
                }
                this.update({ workspaces, loading: undefined });
                const workspaceId = keepRest ? keep(previous.workspaceId, workspaces) : undefined;
                this.patch({
                    workspaceId,
                    workspaceName: workspaces.find((w) => w.id === workspaceId)?.label,
                });
            } else {
                const subscriptions = await this._services.listSubscriptions(accountId, tenantId);
                if (version !== this._version) {
                    return;
                }
                this.update({ subscriptions, loading: undefined });
                const subscriptionId =
                    (keepRest ? keep(previous.subscriptionId, subscriptions) : undefined) ??
                    only(subscriptions);
                this.patch({
                    subscriptionId,
                    subscriptionName: subscriptions.find((s) => s.id === subscriptionId)?.label,
                    // A deploy creates a new resource group by default.
                    resourceGroup:
                        previous.resourceGroup ??
                        this._services.newResourceGroupName(this._options.appName),
                });
            }
            await this.settled();
        } catch (err) {
            this.update({ loading: undefined, error: errorText(err) });
        }
    }

    /** After a change: save complete settings and check the CLI sign-in. */
    private async settled(): Promise<void> {
        if (!this.complete) {
            this.update({ cli: { ...this.panel.cli, state: "idle", message: undefined } });
            return;
        }
        this._options.onSettings(this.panel.settings as SqlAppDeploySettings);
        await this.checkCli();
    }

    private async checkCli(): Promise<void> {
        const { tenantId, subscriptionId } = this.panel.settings;
        this.update({ cli: { ...this.panel.cli, state: "checking", message: undefined } });
        try {
            if (this._options.fabric) {
                const signedInTenant = await this._services.rayfinTenant(this._options.appDir);
                this.update({
                    cli: {
                        ...this.panel.cli,
                        state: signedInTenant === tenantId ? "ready" : "needsSignIn",
                    },
                });
            } else {
                const user = await this._services.azureCliUserFor(subscriptionId!);
                if (user) {
                    await this._services.selectAzureCliSubscription(subscriptionId!);
                }
                this.update({
                    cli: { ...this.panel.cli, state: user ? "ready" : "needsSignIn", user },
                });
            }
        } catch (err) {
            this.update({ cli: { ...this.panel.cli, state: "failed", message: errorText(err) } });
        }
        if (this.ready) {
            this._options.onReady();
        }
    }

    private patch(settings: Partial<SqlAppDeploySettings>): void {
        this.update({ settings: { ...this.panel.settings, ...settings } });
    }

    private update(patch: Partial<SqlAppDeployPanel>): void {
        this.panel = { ...this.panel, ...patch };
        this.panel.complete = this.complete;
        this._options.onChange(this.panel);
    }
}
