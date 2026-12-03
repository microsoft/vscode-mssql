/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { RequestType } from "vscode-jsonrpc";

import { SqlAppAgentId, SqlAppDeployTarget, SqlAppStackId } from "./sqlAppsNewApp";

/**
 * The app's page: one editor tab per app. While the agent builds the app, the This machine card
 * shows Set up (done by the extension), Build (the agent), and Check (the app runs). Apps that go
 * online then deploy, and the build is done.
 */
export type SqlAppBuildPhase = "setup" | "build" | "check" | "deploy" | "done";

/** When a build step started and ended, in epoch milliseconds, for its timer. */
export interface SqlAppStepTime {
    startedAt: number;
    endedAt?: number;
}

export type SqlAppStepState = "pending" | "running" | "done" | "failed";

export interface SqlAppBuildStep {
    id: string;
    /** Localized, e.g. "Starting the local database". */
    label: string;
    state: SqlAppStepState;
    durationMs?: number;
    /** Localized, after the label: a version, or why the step failed. */
    detail?: string;
    /** Where to get a missing tool. */
    link?: string;
}

/** How a table or column on this machine differs from the app online. */
export type SqlAppSchemaChange = "added" | "modified" | "deleted";

export interface SqlAppTableColumn {
    name: string;
    primaryKey?: boolean;
    /** The table a foreign key refers to. */
    references?: string;
    /** Differs from the online column (modified tables only). */
    change?: SqlAppSchemaChange;
}

export interface SqlAppTable {
    name: string;
    columns: SqlAppTableColumn[];
    /** Added by the latest schema change. */
    isNew?: boolean;
    /** Differs from the online table; undefined when the same, or before the first deploy. */
    change?: SqlAppSchemaChange;
}

/** One line in "Show what the agent did". */
export interface SqlAppActivity {
    /** Milliseconds since the build started. */
    atMs: number;
    /** Localized, or the agent's own words for progress reports. */
    text: string;
    ok: boolean;
}

/** What the page says the agent is doing now. */
export type SqlAppLiveLine =
    | { kind: "message"; text: string }
    | { kind: "tables"; names: string[] }
    | { kind: "waitingForAgent" };

export interface SqlAppBuildProblem {
    /** Localized, or the tool's message. */
    message: string;
    fix?: string;
    /**
     * True when the error came from the agent's own tool call: the agent has it and is expected to
     * fix it. False for the extension's steps (set up, checks), which offer Try again.
     */
    agentHasIt: boolean;
    /** Where to get a missing tool. */
    link?: string;
}

export interface SqlAppBuildSummary {
    tables: string[];
    screens: string[];
    rules: string[];
    /** Localized labels of the checks that passed. */
    checks: string[];
    /** Files the agent added or changed, when the app is a Git repository. */
    filesChanged?: number;
    durationMs: number;
}

export interface SqlAppLocalCard {
    running: boolean;
    /** The local app address, e.g. http://localhost:5173. */
    url?: string;
    starting: boolean;
    stopping?: boolean;
    /** The app's database in the local SQL container; undefined for Fabric apps. */
    databaseName?: string;
    /** The local SQL container, for apps that have a local database. */
    sqlState?: "starting" | "running" | "stopped";
}

/** One change on this machine that is not online yet. */
export interface SqlAppPendingChange {
    change: SqlAppSchemaChange;
    /** A table, "Table.Column", or a file name. */
    name: string;
    /** Localized, e.g. "New table", "Now required", "New screen". */
    note?: string;
    /** For files: the path in the app folder. */
    path?: string;
    /** Deploying it deletes data online. */
    deletesData?: boolean;
}

/** What "Update online" sends: database changes and app changes. */
export interface SqlAppPendingChanges {
    database: SqlAppPendingChange[];
    app: SqlAppPendingChange[];
}

export interface SqlAppOnlineCard {
    deployed: boolean;
    url?: string;
    /** Migrations and commits that are not online yet. */
    changesNotOnline: number;
    deploying: boolean;
    /** The latest deploy step, while deploying. */
    deployStep?: string;
    /** Why the last deploy failed. */
    deployError?: { message: string; fix?: string };
    /** Where the app is deployed: app-service-builder, container-apps, or fabric-rayfin. */
    host?: SqlAppDeployTarget;
    /** The online database: name, and server (Azure). */
    databaseName?: string;
    serverName?: string;
    /** The online app can be stopped and started (Container Apps). */
    canStop?: boolean;
    runState?: "running" | "stopped" | "changing" | "unknown";
    /** Stop or start is running. */
    busy?: "stopping" | "starting";
    /** The changes not online, listed; set when the app is online and differs. */
    pending?: SqlAppPendingChanges;
}

/** An account, tenant, subscription, or workspace to pick. */
export interface SqlAppPickOption {
    id: string;
    label: string;
    /** Set when the option cannot be used; the page says why. */
    disabledReason?: "noResourceGroupWrite" | "noCapacity";
}

/** Where the app deploys. Saved in the build record, and as the default for the next app. */
export interface SqlAppDeploySettings {
    accountId: string;
    accountLabel: string;
    tenantId: string;
    /** Azure. */
    subscriptionId?: string;
    subscriptionName?: string;
    /** Azure: a new resource group the deploy creates. */
    resourceGroup?: string;
    /** Container Apps (App Service Builder runs in one region). */
    region?: string;
    /** Fabric: undefined means the app's own workspace, which Rayfin creates. */
    workspaceId?: string;
    workspaceName?: string;
}

/** The command-line tool a deploy runs with, signed in to the picked tenant. */
export interface SqlAppCliSignIn {
    tool: "az" | "rayfin";
    state: "idle" | "checking" | "needsSignIn" | "signingIn" | "ready" | "failed";
    /** Who it is signed in as (Azure CLI). */
    user?: string;
    message?: string;
}

/** Where the app deploys: picked while the agent builds, shown on the online card. */
export interface SqlAppDeployPanel {
    accounts: SqlAppPickOption[];
    tenants: SqlAppPickOption[];
    subscriptions: SqlAppPickOption[];
    workspaces: SqlAppPickOption[];
    /** Regions to pick from; empty when the host has one region. */
    regions: string[];
    settings: Partial<SqlAppDeploySettings>;
    /** The settings are all picked; the CLI sign-in may still be needed. */
    complete: boolean;
    /** What is loading, if anything. */
    loading?: "accounts" | "tenants" | "subscriptions" | "workspaces";
    cli: SqlAppCliSignIn;
    error?: string;
}

export interface SqlAppBuildWebviewState {
    appName: string;
    appDir: string;
    stack: SqlAppStackId;
    deployTarget: SqlAppDeployTarget;
    agent: SqlAppAgentId;
    /** Where the agent works: the chat or a terminal. Unknown when it was started elsewhere. */
    agentSurface?: "chat" | "terminal" | "other";

    phase: SqlAppBuildPhase;
    /** Set up, Build, and Check, for their timers. */
    stepTimes: Partial<Record<"setup" | "build" | "check", SqlAppStepTime>>;
    /** The agent reported that it is done; Check can pass before that. */
    agentDone: boolean;
    setupSteps: SqlAppBuildStep[];
    checks: SqlAppBuildStep[];
    live?: SqlAppLiveLine;
    /** The agent made no tool call and changed no file for a while: it may have stopped. */
    agentQuiet?: boolean;
    problem?: SqlAppBuildProblem;
    activity: SqlAppActivity[];
    tables: SqlAppTable[];
    /** Epoch milliseconds when the current deploy started; the build page times it. */
    deployStartedAt?: number;
    /** Epoch milliseconds. */
    startedAt: number;
    summary?: SqlAppBuildSummary;
    /** The app folder is a Git repository, so its changes can be reviewed. */
    canReviewChanges: boolean;
    /** The app folder is open in this window, so "Open in VS Code" is not offered. */
    openInThisWindow: boolean;
    /** The app folder, shortened for the header: its parent and its own name. */
    folderLabel: string;
    /** Where the app deploys; undefined for apps that stay on this machine. */
    deployPanel?: SqlAppDeployPanel;

    local: SqlAppLocalCard;
    online: SqlAppOnlineCard;
    /** Delete App's popup is open: the parts to choose, then the deletion's progress. */
    deleteDialog?: SqlAppDeleteDialog;
    /** The deletion that runs, ran, or has parts left; the popup shows it. */
    deletion?: SqlAppDeletion;
    /** The app folder was deleted: the page shows only the deletion. */
    folderGone?: boolean;
}

/** What Delete App's popup offers to delete. */
export type SqlAppDeletePartId = "online" | "local" | "folder";

export interface SqlAppDeletePart {
    id: SqlAppDeletePartId;
    /** Localized, e.g. "Online on App Service Builder". */
    title: string;
    /** Localized, e.g. "App, Azure SQL database and its data". */
    detail: string;
    /** Checked when the popup opens. */
    checked: boolean;
    /** Localized; set when the part can't be deleted from here. */
    disabledReason?: string;
}

export interface SqlAppDeleteDialog {
    parts: SqlAppDeletePart[];
}

/** The parts of an app that Delete App removes, in the order it removes them. */
export type SqlAppDeleteStepId = "online" | "local" | "database" | "folder";

export type SqlAppDeleteStepState = "waiting" | "running" | "done" | "failed";

export interface SqlAppDeleteStep {
    id: SqlAppDeleteStepId;
    /** Localized, e.g. "The local database sqlapp_stock, with its data". */
    label: string;
    state: SqlAppDeleteStepState;
    error?: string;
}

/**
 * A deletion of an app: running, just finished, or finished with parts left. A failed part does
 * not stop the others; the parts left can be tried again or dismissed.
 */
export interface SqlAppDeletion {
    /** The app folder (the app's identity), also after the folder is gone. */
    dir: string;
    name: string;
    steps: SqlAppDeleteStep[];
    running: boolean;
}

export interface SqlAppBuildReducers {}

/** Opens Delete App's popup. */
export namespace SqlAppOpenDeleteDialogRequest {
    export const type = new RequestType<void, void, void>("sqlAppBuild/openDeleteDialog");
}

export interface SqlAppDeleteAppParams {
    parts: SqlAppDeletePartId[];
}

/** Deletes the parts chosen in the popup, which then shows each part's progress. */
export namespace SqlAppDeleteAppRequest {
    export const type = new RequestType<SqlAppDeleteAppParams, void, void>("sqlAppBuild/deleteApp");
}

/**
 * In the popup: try the parts left again, forget them, or close the popup (the page too when the
 * folder is gone).
 */
export type SqlAppDeletionAction = "retry" | "dismiss" | "close";

export interface SqlAppDeletionActionParams {
    action: SqlAppDeletionAction;
}

export namespace SqlAppDeletionActionRequest {
    export const type = new RequestType<SqlAppDeletionActionParams, void, void>(
        "sqlAppBuild/deletionAction",
    );
}

/**
 * Shows the agent's terminal (or Copilot's chat) while it works; otherwise a terminal in the app
 * folder.
 */
export namespace SqlAppShowTerminalRequest {
    export const type = new RequestType<void, void, void>("sqlAppBuild/showTerminal");
}

/** Retries the failed set up step or the checks. */
export namespace SqlAppRetryRequest {
    export const type = new RequestType<void, void, void>("sqlAppBuild/retry");
}

export namespace SqlAppOpenLocalRequest {
    export const type = new RequestType<void, void, void>("sqlAppBuild/openLocal");
}

export namespace SqlAppRunLocalRequest {
    export const type = new RequestType<void, void, void>("sqlAppBuild/runLocal");
}

export namespace SqlAppOpenOnlineRequest {
    export const type = new RequestType<void, void, void>("sqlAppBuild/openOnline");
}

/** Deploys the app, or updates it online; React apps can pick another Azure host first. */
export namespace SqlAppDeployRequest {
    export const type = new RequestType<{ host?: SqlAppDeployTarget } | void, void, void>(
        "sqlAppBuild/deploy",
    );
}

/** Stops the app on this machine (the shared SQL container keeps running). */
export namespace SqlAppStopLocalRequest {
    export const type = new RequestType<void, void, void>("sqlAppBuild/stopLocal");
}

/** Stops or starts the online app (Container Apps). */
export namespace SqlAppSetOnlineRunningRequest {
    export const type = new RequestType<{ running: boolean }, void, void>(
        "sqlAppBuild/setOnlineRunning",
    );
}

/** Shows the app's local or online database in the Apps tree, expanded. */
export namespace SqlAppRevealDatabaseRequest {
    export const type = new RequestType<{ kind: "local" | "cloud" }, void, void>(
        "sqlAppBuild/revealDatabase",
    );
}

/** Shows the app folder in the operating system's file manager. */
export namespace SqlAppRevealFolderRequest {
    export const type = new RequestType<void, void, void>("sqlAppBuild/revealFolder");
}

export namespace SqlAppReviewChangesRequest {
    export const type = new RequestType<void, void, void>("sqlAppBuild/reviewChanges");
}

/** Opens the app folder in a new window, to keep working on the code there. */
export namespace SqlAppOpenInNewWindowRequest {
    export const type = new RequestType<void, void, void>("sqlAppBuild/openInNewWindow");
}

export interface SqlAppDeploySelectParams {
    field: "account" | "tenant" | "subscription" | "workspace" | "region";
    /** The option id; for workspace, an empty string picks the app's own workspace. */
    value: string;
}

/** Picks an account, tenant, subscription, workspace, or region in the deploy panel. */
export namespace SqlAppDeploySelectRequest {
    export const type = new RequestType<SqlAppDeploySelectParams, void, void>(
        "sqlAppBuild/deploySelect",
    );
}

/**
 * "Sign in to Azure" or "Sign in to Fabric" on the online card: signs in an account when there is
 * none, then the deploy's command-line tool. Returns false when settings are left to choose.
 */
export namespace SqlAppSignInRequest {
    export const type = new RequestType<void, boolean, void>("sqlAppBuild/signIn");
}

/** Signs in another Microsoft account. */
export namespace SqlAppAddAccountRequest {
    export const type = new RequestType<void, void, void>("sqlAppBuild/addAccount");
}

/** Signs the deploy's command-line tool in to the picked tenant, or stops a sign-in. */
export namespace SqlAppCliSignInRequest {
    export const type = new RequestType<{ cancel?: boolean }, void, void>("sqlAppBuild/cliSignIn");
}
