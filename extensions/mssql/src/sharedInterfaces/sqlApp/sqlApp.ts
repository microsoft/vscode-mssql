/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// Build a SQL app: the contract between the extension host (src/sqlApp) and the webview
// (src/webviews/pages/SqlApp). One webview bundle ("sqlApp") serves two panels:
//   - the gallery panel, "Build a SQL app": gallery, template detail, Build panel and build progress
//   - the project panel, "SQL app: <title>": status, journey, prompts, checks, ship
// The catalog types and the shared pure logic come from ./sqlAppCore (generated from the Hub).

import { RequestType } from "vscode-jsonrpc";
import type { Catalog, DatabaseId, QuickstartRecord, TemplateOptions } from "./sqlAppCore";

export type SqlAppPanelMode = "gallery" | "project";

/** Where the catalog came from, and the banner the gallery shows about it (spec V13). */
export interface CatalogStatus {
    source: "snapshot" | "remote" | "cache";
    /** offline: "You are offline. Showing saved templates." fallback: "Could not load the latest templates..." */
    banner?: "offline" | "fallback";
}

/** What a Build panel builds: a template, or free text from the idea box. */
export type BuildTarget = { kind: "template"; templateId: string } | { kind: "idea"; idea: string };

export type CheckStatus = "checking" | "pass" | "info" | "warning" | "error";

/** Fix actions a Ready check row can offer. The host runs them. */
export type ReadyFixId =
    | "useFreeDatabase"
    | "useExistingDatabase"
    | "installContainerRuntime"
    | "startContainerRuntime"
    | "signInCopilot"
    | "installCopilot"
    | "copyPromptInstead"
    | "installSkills"
    | "installRuntime"
    | "signInAzure"
    | "createFreeDatabase"
    | "retry";

export interface ReadyFix {
    id: ReadyFixId;
    label: string;
    primary?: boolean;
}

export type ReadyCheckId =
    | "containerRuntime"
    | "copilot"
    | "skills"
    | "runtime"
    | "port"
    | "azureAccount"
    | "connection"
    | "folder";

export interface ReadyCheckRow {
    id: ReadyCheckId;
    status: CheckStatus;
    /** One line, in the spec's words: "Docker is running", "No container runtime found." */
    text: string;
    fixes: ReadyFix[];
}

export type StepStatus = "pending" | "running" | "done" | "failed";

/** A named step in the build progress stepper (spec C22) or the project's setup card. */
export interface ProgressStep {
    id: string;
    label: string;
    status: StepStatus;
    startedAt?: number;
    endedAt?: number;
    /** One error line when failed. */
    error?: string;
    /** Actions when failed, e.g. retry, showOutput, useFreeDatabase. */
    actions?: { id: "retry" | "showOutput" | "useFreeDatabase"; label: string }[];
}

export interface FolderChoice {
    /** Parent folder, absolute. */
    parent: string;
    /** Project folder name inside the parent. */
    name: string;
    /** For display, with the home folder shortened to ~. */
    display: string;
    /** True when the folder already exists and is not empty (blocks the build). */
    conflict: boolean;
}

export interface ConnectionChoice {
    id: string;
    label: string;
    detail: string;
}

export interface BuildPanelState {
    target: BuildTarget;
    options: TemplateOptions;
    folder: FolderChoice;
    readyCheck: ReadyCheckRow[];
    /** True while any ready check row is still checking. */
    checking: boolean;
    /** Saved connections, offered when Database is "existing". */
    connections: ConnectionChoice[];
    connectionId?: string;
    /** The host port for the local container (1433 unless it is taken). */
    port: number;
    /** "What happens next": the numbered steps, with exact commands where there are any. */
    nextSteps: { text: string; command?: string }[];
    /** Set once Create is pressed: the stepper replaces the form (spec V6a). */
    progress?: { steps: ProgressStep[]; status: "running" | "failed" | "done" };
}

export type ServiceStatus = "running" | "starting" | "stopped" | "notBuilt" | "error" | "unknown";

export interface ProjectCheckItem {
    text: string;
    status: "pass" | "fail" | "notRun";
    detail?: string;
}

export type ShipStepId = "deployDb" | "deployApp" | "passwordless";

export interface ShipStepState {
    id: ShipStepId;
    status: "available" | "disabled" | "running" | "done";
    /** Result line when done: "northwind-crm on a free Azure SQL database, West US 3". */
    result?: string;
}

export type BoardTask = "install" | "setup" | "dev" | "check" | "sql" | "devSql";
export type BoardBrief = "ui" | "add-field" | "unmatched";
export type BoardComparison = "match" | "different" | "unavailable";
export type BoardStarterComparison =
    | { comparison: "unavailable" }
    | {
          comparison: "match" | "different";
          same: number;
          changed: number;
          missing: number;
          extra: number;
      };
export type BoardReceipt =
    | { kind: "missing" | "invalid" }
    | {
          kind: "record";
          environment: "azure" | "simulation";
          sha: string;
          observedAt: string;
          runId: string;
          local: "same" | "changed" | "unknown";
          hasPreviousRelease: boolean;
          comparison?: BoardComparison;
          brief?: BoardBrief;
      };
export type BoardImport =
    | { kind: "unsupported" }
    | {
          kind: "ready";
          release: string;
          business: string;
          fields: number;
          localSqlAvailable?: boolean;
          receipt: BoardReceipt;
          starter?: BoardStarterComparison;
      };

export interface ProjectState {
    /** Optional unprivileged view of an exported browser project. */
    board?: BoardImport;
    boardTask?: { task: BoardTask; result: "running" | "passed" | "failed" | "stopped" };
    /** Absolute path of the project folder. */
    folder: string;
    record: QuickstartRecord;
    database: {
        status: ServiceStatus;
        /** "localhost,14330" */
        address?: string;
        databaseName?: string;
        containerName?: string;
        connectionId?: string;
        detail?: string;
    };
    app: { status: ServiceStatus; url?: string; detail?: string };
    /** Steps that continue after the window reload (spec V6b), e.g. Starting Copilot. */
    setup?: { steps: ProgressStep[] };
    /** Shown while Copilot builds the app (spec V8). */
    building?: { startedAt: number; usualMinutes: number | null };
    /** "CRM for a small team is running." once after the first run. */
    showFirstRunBanner: boolean;
    checks: {
        items: ProjectCheckItem[];
        running: boolean;
        lastRun?: number;
        /** Overall result when the check command left no per-item results. */
        exitCode?: number;
    };
    /** The stage the journey rail shows as current. */
    currentStage: string;
    /** Tables for schema-aware inputs, and where they came from. */
    tables: { names: string[]; source: "database" | "template" | "none"; databaseName?: string };
    ship: ShipStepState[];
    liveUrl?: string;
    /** A prompt to open expanded, e.g. chosen in the side bar. */
    focusPromptId?: string;
    workspaceTrusted: boolean;
}

/** Arrival from a Hub deep link (spec V12). Never runs anything. */
export type DeepLinkArrival =
    | { kind: "template"; templateId: string; options: TemplateOptions; source?: string }
    | { kind: "unknownTemplate"; templateId: string };

export interface SqlAppWebviewState {
    mode: SqlAppPanelMode;
    catalog: Catalog;
    catalogStatus: CatalogStatus;
    /** Webview URI of media/sqlApp/thumbnails, no trailing slash. */
    thumbnailBaseUri: string;
    /** Where the gallery panel should open; consumed by the webview on change. */
    initialRoute?:
        | { page: "gallery" }
        | { page: "detail"; templateId: string }
        | { page: "build"; target: BuildTarget };
    /** Bumped each time the host asks the webview to navigate, so the same route can be re-applied. */
    routeNonce: number;
    deepLink?: DeepLinkArrival;
    build?: BuildPanelState;
    project?: ProjectState;
    /**
     * process.arch of the extension host ("x64", "arm64"). Optional: when absent the webview
     * assumes x64. Templates with requires.x64Only show "Needs a cloud database on this machine".
     */
    hostArch?: string;
    workspaceAvailable?: boolean;
}

// ---------------------------------------------------------------------------------------------
// Reducers: webview -> host actions that change state.

export interface SqlAppReducers {
    // Gallery panel
    openBuild: { target: BuildTarget; options?: Partial<TemplateOptions> };
    updateBuildOptions: { options: Partial<TemplateOptions>; connectionId?: string };
    chooseFolder: {};
    setFolderName: { name: string };
    runReadyFix: { rowId: ReadyCheckId; fixId: ReadyFixId };
    recheck: {};
    startBuild: {};
    retryBuildStep: { stepId: string };
    closeBuild: {};
    dismissDeepLink: {};
    retryCatalog: {};

    // Project panel
    openApp: {};
    runAndDebug: {};
    runBoard: { task: BoardTask };
    stopBoard: {};
    compareBoard: {};
    compareStarter: {};
    stopApp: {};
    startDatabase: {};
    refreshStatus: {};
    runChecks: {};
    setCheckStatus: { index: number; status: "pass" | "fail" | "notRun" };
    fixCheckWithCopilot: { index: number };
    runPrompt: { promptId: string; values: Record<string, string> };
    runBlock: { blockId: string };
    markPrompt: { promptId: string; done: boolean };
    setStage: { stage: string };
    dismissFirstRunBanner: {};
    showChat: {};
    retrySetupStep: { stepId: string };
    startShipStep: { step: ShipStepId };
    markShipStep: { step: ShipStepId; done: boolean };
    clearFocusPrompt: {};
}

// ---------------------------------------------------------------------------------------------
// Requests: webview -> host calls that return a value and do not change state.

export namespace SqlAppCopyRequest {
    /** Copies text to the clipboard. `kind` is for telemetry only. */
    export const type = new RequestType<
        {
            text: string;
            kind: "short" | "full" | "prompt" | "block" | "idea" | "command" | "url";
            id?: string;
        },
        boolean,
        void
    >("sqlApp/copy");
}

export namespace SqlAppOpenExternalRequest {
    export const type = new RequestType<{ url: string }, void, void>("sqlApp/openExternal");
}

export namespace SqlAppGetBriefRequest {
    /** The Markdown of a brief by its Hub path, from the bundled copy. Undefined when missing. */
    export const type = new RequestType<{ path: string }, string | undefined, void>(
        "sqlApp/getBrief",
    );
}

export type SqlAppToolId =
    | "schemaDesigner"
    | "performanceDashboard"
    | "dataApiBuilder"
    | "connections"
    | "deploymentWizard"
    | "localToCloud"
    | "openTerminal"
    | "openWorkspace"
    | "boardGuide"
    | "boardBrief"
    | "boardModel"
    | "openBrief"
    | "openRecord"
    | "openFolder"
    | "showOutput"
    | "openHub"
    | "openGallery"
    | "removeProject";

export namespace SqlAppRunToolRequest {
    /** Opens an existing extension feature or VS Code surface. */
    export const type = new RequestType<{ tool: SqlAppToolId; arg?: string }, void, void>(
        "sqlApp/runTool",
    );
}

export namespace SqlAppSendToCopilotRequest {
    /** Copies the text and sends it to Copilot agent mode. Returns false when chat is unavailable. */
    export const type = new RequestType<
        { text: string; kind: "build" | "idea" | "prompt" },
        boolean,
        void
    >("sqlApp/sendToCopilot");
}

export namespace SqlAppPickFileRequest {
    /** Lets the user pick a file for a prompt input; returns a workspace-relative path. */
    export const type = new RequestType<
        { filters?: Record<string, string[]> },
        string | undefined,
        void
    >("sqlApp/pickFile");
}

/** Webview-local option shape for the Build panel's database segment. */
export type SqlAppDatabaseId = DatabaseId;
