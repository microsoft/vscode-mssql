/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * STS2 JSON-RPC backend binding (AD-2): the protocol engine that turns the
 * pinned v2 wire (wire/v2.ts) into the SQL Data Plane domain contract.
 *
 * Responsibilities (doc 03 §8):
 *  - correlation + per-query ordered lanes (one sink callback in flight);
 *  - ack/credit ledger: high-water `v2/query.ack` sent only AFTER the sink
 *    durably accepts a page — never ack unseen, never regress, stop after
 *    terminal (§8.5);
 *  - invariant checks BEFORE sink delivery: metadata-before-rows, gapless
 *    pageSeq, monotonic rowOffset, exactly one terminal, silence after
 *    terminal (§8.6) — violations fail the query as ProtocolViolation, the
 *    partial result is never presented as truth;
 *  - deadlines + SYNTHESIZED terminals (§8.7): completion always settles;
 *  - fatal/availability (§8.8): sessions transition lost, sinks receive
 *    connectionLost, no v1 fallback here or anywhere.
 *
 * Privacy: SQL text and cell values never enter diagnostics; the wire
 * profile's auth object exists only inside openSession's request closure.
 */

import {
    CancelAck,
    CompactPage,
    DataPlaneAvailability,
    DataPlaneErrorCodes,
    DataPlaneEvent,
    DatabaseContextChange,
    ExecuteOptions,
    IQueryEventSink,
    ISqlConnectionService,
    ISqlSession,
    OpenSessionParams,
    QueryAcceptance,
    QueryCompleteSummary,
    QueryCompletionStatus,
    QueryHandle,
    ResultSetMetadata,
    ServerMessage,
    SessionInfo,
    SessionState,
    SessionStateChange,
    SqlBackendCapabilities,
    CloseOptions,
    SqlDataPlaneError,
    TruncatedCellEncoding,
    packBitmap,
    SqlConnectionProfileRef,
} from "../sqlDataPlane/api";
import { ConnectionDialog } from "../../constants/locConstants";
import { isTransientSqlStartupError } from "../sqlDataPlane/connectionOpenErrors";
import {
    STS2_ERROR_CODES,
    STS2_METHODS,
    jsonRpcErrorCode,
    sts2ErrorCode,
    totalRowsAffected,
    V2CompleteNotification,
    V2ConnectionOpenResult,
    V2ConnectionProfile,
    V2FatalNotification,
    V2InitializeResult,
    V2MessageNotification,
    V2QueryExecuteResult,
    V2QueryAckParams,
    V2ResultSetNotification,
    V2RowsNotification,
    V2TruncatedCell,
    isV2TruncatedCell,
    wireColumnName,
    wireColumnLength,
    wireColumnNullable,
    wireColumnPrecision,
    wireColumnScale,
    wireColumnType,
    wireColumnSpatial,
} from "./wire/v2";
import {
    SPATIAL_TYPE_HINT_V1,
    VECTOR_TYPE_HINT_V1,
    vectorDimensionsFromColumnLength,
} from "../../sharedInterfaces/queryResultCellCodec";

// ---------------------------------------------------------------------------
// Transport port (the real one wraps SqlToolsServiceClient; tests script it)
// ---------------------------------------------------------------------------

export interface Sts2Rpc {
    sendRequest<R>(method: string, params: unknown): Promise<R>;
    sendNotification(method: string, params: unknown): void;
    onNotification(method: string, handler: (params: unknown) => void): { dispose(): void };
}

export type Sts2DiagnosticStatus = "ok" | "warning" | "error";
export type Sts2DiagnosticValue = string | number | boolean;

export interface Sts2DiagnosticEvent {
    readonly type: string;
    readonly status: Sts2DiagnosticStatus;
    readonly fields?: Readonly<Record<string, Sts2DiagnosticValue>>;
}

export interface Sts2DiagnosticSpan {
    end(status: Sts2DiagnosticStatus, fields?: Readonly<Record<string, Sts2DiagnosticValue>>): void;
}

/**
 * Optional, payload-free observer boundary. The STS2 binding emits protocol
 * metadata only; SQL text, row values, credentials, tokens, server names, and
 * raw provider errors are never accepted by this contract.
 */
export interface Sts2DiagnosticObserver {
    emit(event: Sts2DiagnosticEvent): void;
    startSpan(event: Omit<Sts2DiagnosticEvent, "status">): Sts2DiagnosticSpan;
}

const NOOP_DIAGNOSTICS: Sts2DiagnosticObserver = {
    emit: () => undefined,
    startSpan: () => ({ end: () => undefined }),
};

const MAX_ORPHAN_QUERY_IDS = 64;
const MAX_ORPHAN_EVENTS_PER_QUERY = 32;
const MAX_RETIRED_QUERY_IDS = 256;
type BufferedQueryNotification = readonly [method: string, params: unknown];

export interface Sts2Deadlines {
    openMs: number;
    cancelAckMs: number;
    closeMs: number;
    disposeDrainMs: number;
    completeAfterCancelMs: number;
    /** v2/initialize handshake budget — a wedged service must fail, not hang. */
    initializeMs: number;
}

export const DEFAULT_DEADLINES: Sts2Deadlines = {
    openMs: 30_000,
    cancelAckMs: 10_000,
    closeMs: 15_000,
    disposeDrainMs: 10_000,
    completeAfterCancelMs: 30_000,
    initializeMs: 20_000,
};

const STS2_CAPABILITIES: SqlBackendCapabilities = {
    streamingRows: true,
    creditBackpressure: true,
    cancel: true,
    dispose: true,
    oneActiveQueryPerSession: true,
    multipleResultSets: true,
    serverMessagesVerbatim: true,
    rowsAffectedStructured: true,
    executionPlanXml: false, // plan orchestration is Query Studio SET-wrapper territory (M3)
    estimatedPlan: true, // via SET wrappers driven by the feature
    actualPlan: true,
    typedCells: true,
    maxCellBytesHonored: false,
    pageRowsHonored: false,
    pageBytesHonored: false,
    queryTimeoutHonored: false,
    compactRows: false,
    vectorBinaryV1: false,
    spatialWkbV1: false,
    captureControl: true,
    replayDescriptors: true,
    resumeAfterDisconnect: false,
};

class Emitter<T> {
    private listeners = new Set<(e: T) => void>();
    readonly event: DataPlaneEvent<T> = (listener) => {
        this.listeners.add(listener);
        return { dispose: () => this.listeners.delete(listener) };
    };
    fire(e: T): void {
        for (const listener of [...this.listeners]) {
            try {
                listener(e);
            } catch {
                /* listener isolation */
            }
        }
    }
}

let localIds = 0;
const nextLocalId = (prefix: string) => `${prefix}_${(++localIds).toString(36)}`;

/** Wire truncated-cell marker → backend-neutral compact encoding (validated). */
function toTruncatedCellEncoding(cell: V2TruncatedCell): TruncatedCellEncoding {
    return {
        $t: "truncated",
        of: cell.of === "binary" ? "binary" : "string",
        ...(typeof cell.bytes === "number" ? { bytes: cell.bytes } : {}),
        ...(typeof cell.digest === "string" ? { digest: cell.digest } : {}),
        v: typeof cell.v === "string" ? cell.v : "",
    };
}

/**
 * engineType → compact typeHint (lazy CellValue decoding key). Taxonomy must
 * stay identical to the service's SerializeTypeHints (QO-5 lockstep) —
 * including D-0019: vector columns hint `vector:f32le:v1` ONLY for queries
 * that executed with the typed encoding; text-fallback queries stay "string".
 */
function typeHintFor(
    engineType: string | undefined,
    vectorBinary: boolean,
    spatialWkb: boolean,
): string {
    const t = (engineType ?? "").toLowerCase();
    if (!t) return "string";
    if (t === "bit") return "boolean";
    if (["int", "smallint", "tinyint", "float", "real"].includes(t)) return "number";
    if (["bigint", "decimal", "numeric", "money", "smallmoney"].includes(t)) return "number:approx";
    if (["varbinary", "binary", "image", "timestamp", "rowversion"].includes(t)) return "binary";
    if (t === "xml") return "xml";
    if (t === "vector" && vectorBinary) return VECTOR_TYPE_HINT_V1;
    if (spatialWkb) return SPATIAL_TYPE_HINT_V1;
    if (t.startsWith("date") || t.startsWith("time") || t === "smalldatetime") return "datetime";
    return "string";
}

// ---------------------------------------------------------------------------
// Backend service
// ---------------------------------------------------------------------------

export class Sts2Backend implements ISqlConnectionService {
    availability: DataPlaneAvailability = { state: "unknown" };
    private availabilityEmitter = new Emitter<DataPlaneAvailability>();
    readonly onDidChangeAvailability = this.availabilityEmitter.event;
    readonly backendInfo = { kind: "sts2-jsonrpc", displayName: "STS2 (JSON-RPC)" };

    private sessions = new Map<string, Sts2Session>();
    /** queryId → active query lane (engine-level demux). */
    private queries = new Map<string, Sts2Query>();
    /**
     * Notifications can race the execute response dispatch; unknown queryIds
     * buffer briefly until the execute result registers the lane.
     */
    private orphanBuffer = new Map<string, BufferedQueryNotification[]>();
    /** Recently terminal query ids: late wire notifications are dropped, not re-buffered. */
    private retiredQueryIds = new Set<string>();
    private notificationSubs: Array<{ dispose(): void }> = [];
    private disposed = false;

    constructor(
        private readonly rpc: Sts2Rpc,
        readonly deadlines: Sts2Deadlines = DEFAULT_DEADLINES,
        readonly diagnostics: Sts2DiagnosticObserver = NOOP_DIAGNOSTICS,
    ) {}

    /** True when initialize negotiated compact row pages (QO-5). */
    get compactRowsNegotiated(): boolean {
        return (
            this.availability.state === "available" &&
            this.availability.capabilities.compactRows === true
        );
    }

    /** True when initialize negotiated typed vector cells (D-0019). */
    get vectorBinaryNegotiated(): boolean {
        return (
            this.availability.state === "available" &&
            this.availability.capabilities.vectorBinaryV1 === true
        );
    }

    /** True when initialize negotiated typed spatial WKB cells (D-0020). */
    get spatialWkbNegotiated(): boolean {
        return (
            this.availability.state === "available" &&
            this.availability.capabilities.spatialWkbV1 === true
        );
    }

    private starting: Promise<DataPlaneAvailability> | undefined;

    /**
     * v2/initialize handshake; MethodNotFound ⇒ notEnabledOnService.
     * BOUNDED and single-flight: consumers block on this before their own
     * open deadline starts, so an unanswered initialize used to hang them
     * forever (OE v2 spun endlessly against a wedged service — journal
     * showed rpc.v2/initialize.begin with no end). A deadline expiry now
     * fails honestly and stays retryable.
     */
    async start(): Promise<DataPlaneAvailability> {
        if (this.disposed) {
            return this.availability;
        }
        if (!this.starting) {
            this.starting = this.doStart().finally(() => {
                this.starting = undefined;
            });
        }
        return this.starting;
    }

    private async doStart(): Promise<DataPlaneAvailability> {
        this.subscribe();
        try {
            const result = await withDeadline(
                this.rpc.sendRequest<V2InitializeResult>(STS2_METHODS.initialize, {
                    clientName: "vscode-mssql-sqlDataPlane",
                    requestedSpecVersion: "2.0",
                }),
                this.deadlines.initializeMs,
            );
            this.availability = {
                state: "available",
                backend: this.backendInfo.kind,
                capabilities: {
                    ...STS2_CAPABILITIES,
                    // Service-declared, honestly false unless explicitly true.
                    maxCellBytesHonored: result.capabilities?.["maxCellBytesHonored"] === true,
                    pageRowsHonored: result.capabilities?.["pageRowsHonored"] === true,
                    pageBytesHonored: result.capabilities?.["pageBytesHonored"] === true,
                    queryTimeoutHonored: result.capabilities?.["queryTimeoutHonored"] === true,
                    compactRows: result.capabilities?.["compactRows"] === true,
                    vectorBinaryV1: result.capabilities?.["vectorBinaryV1"] === true,
                    spatialWkbV1: result.capabilities?.["spatialWkbV1"] === true,
                    entraDefaultAuth: result.capabilities?.["entraDefaultAuth"] === true,
                    entraServicePrincipalAuth:
                        result.capabilities?.["entraServicePrincipalAuth"] === true,
                    protocolVersion: result.specVersion,
                },
            };
        } catch (error) {
            const timedOut =
                error instanceof SqlDataPlaneError &&
                error.code === DataPlaneErrorCodes.clientTimeout;
            const code = sts2ErrorCode(error);
            const notEnabled = !timedOut && jsonRpcErrorCode(error) === -32601;
            this.availability = {
                state: "unavailable",
                backend: this.backendInfo.kind,
                reason: timedOut
                    ? `v2/initialize timed out after ${this.deadlines.initializeMs}ms (service busy, wedged, or STS v2 not enabled)`
                    : notEnabled
                      ? "notEnabledOnService (launch STS with --enable-sts2)"
                      : `initializeFailed (${code ?? "unknown"})`,
                retryable: true,
            };
        }
        this.availabilityEmitter.fire(this.availability);
        return this.availability;
    }

    private subscribe(): void {
        if (this.notificationSubs.length > 0) {
            return;
        }
        const route = <T extends { queryId: string }>(
            method: string,
            deliver: (query: Sts2Query, params: T) => void,
        ) =>
            this.rpc.onNotification(method, (raw) => {
                const params = raw as T;
                const query = this.queries.get(params.queryId);
                if (query) {
                    deliver(query, params);
                } else if (this.retiredQueryIds.has(params.queryId)) {
                    this.diagnostics.emit({
                        type: "sqlDataPlane.protocolViolation",
                        status: "warning",
                        fields: { observation: "notification after query retirement", method },
                    });
                } else {
                    this.bufferOrphan(params.queryId, method, params);
                }
            });
        this.notificationSubs.push(
            route<V2ResultSetNotification>(STS2_METHODS.queryResultSet, (q, p) =>
                q.onWireResultSet(p),
            ),
            route<V2RowsNotification>(STS2_METHODS.queryRows, (q, p) => q.onWireRows(p)),
            route<V2MessageNotification>(STS2_METHODS.queryMessage, (q, p) => q.onWireMessage(p)),
            route<V2CompleteNotification>(STS2_METHODS.queryComplete, (q, p) =>
                q.onWireComplete(p),
            ),
            this.rpc.onNotification(STS2_METHODS.fatal, (raw) => {
                this.onFatal((raw as V2FatalNotification)?.reason ?? "v2/fatal");
            }),
        );
    }

    registerQuery(query: Sts2Query): void {
        this.retiredQueryIds.delete(query.backendId);
        this.queries.set(query.backendId, query);
        // Drain anything that arrived before the execute result dispatched.
        const buffered = this.orphanBuffer.get(query.backendId);
        if (buffered) {
            this.orphanBuffer.delete(query.backendId);
            for (const [method, params] of buffered) {
                switch (method) {
                    case STS2_METHODS.queryResultSet:
                        query.onWireResultSet(params as V2ResultSetNotification);
                        break;
                    case STS2_METHODS.queryRows:
                        query.onWireRows(params as V2RowsNotification);
                        break;
                    case STS2_METHODS.queryMessage:
                        query.onWireMessage(params as V2MessageNotification);
                        break;
                    case STS2_METHODS.queryComplete:
                        query.onWireComplete(params as V2CompleteNotification);
                        break;
                }
            }
        }
    }

    unregisterQuery(backendId: string): void {
        this.queries.delete(backendId);
        this.orphanBuffer.delete(backendId);
        if (backendId) {
            this.retiredQueryIds.delete(backendId);
            this.retiredQueryIds.add(backendId);
            if (this.retiredQueryIds.size > MAX_RETIRED_QUERY_IDS) {
                const oldest = this.retiredQueryIds.values().next().value as string | undefined;
                if (oldest !== undefined) {
                    this.retiredQueryIds.delete(oldest);
                }
            }
        }
    }

    private bufferOrphan(queryId: string, method: string, params: unknown): void {
        if (!queryId) {
            this.diagnostics.emit({
                type: "sqlDataPlane.protocolViolation",
                status: "warning",
                fields: { observation: "notification missing query id", method },
            });
            return;
        }
        let buffered = this.orphanBuffer.get(queryId);
        if (!buffered) {
            if (this.orphanBuffer.size >= MAX_ORPHAN_QUERY_IDS) {
                const oldest = this.orphanBuffer.keys().next().value as string | undefined;
                if (oldest !== undefined) {
                    this.orphanBuffer.delete(oldest);
                }
                this.diagnostics.emit({
                    type: "sqlDataPlane.protocolViolation",
                    status: "warning",
                    fields: { observation: "orphan query buffer limit reached" },
                });
            }
            buffered = [];
            this.orphanBuffer.set(queryId, buffered);
        }
        if (buffered.length >= MAX_ORPHAN_EVENTS_PER_QUERY) {
            this.diagnostics.emit({
                type: "sqlDataPlane.protocolViolation",
                status: "warning",
                fields: { observation: "orphan event buffer limit reached", method },
            });
            return;
        }
        buffered.push([method, params]);
    }

    private onFatal(_reason: string): void {
        const safeReason = "transportFatal";
        this.availability = {
            state: "unavailable",
            backend: this.backendInfo.kind,
            reason: safeReason,
            retryable: true,
        };
        this.availabilityEmitter.fire(this.availability);
        for (const session of [...this.sessions.values()]) {
            session.markLost(safeReason);
        }
        this.diagnostics.emit({
            type: "sqlDataPlane.fatal",
            status: "error",
            // Fatal text originates outside this binding and can contain
            // connection details. Report only the stable event category.
            fields: { reasonCode: "transportFatal" },
        });
    }

    async canOpen(): Promise<{ ok: boolean; reason?: string }> {
        // Retryable unavailability (timed-out or errored handshake) re-attempts
        // the bounded initialize — a transient wedge must not poison every
        // later open with a stale failure.
        if (
            this.availability.state === "unknown" ||
            (this.availability.state === "unavailable" && this.availability.retryable === true)
        ) {
            await this.start();
        }
        return this.availability.state === "available"
            ? { ok: true }
            : {
                  ok: false,
                  reason:
                      this.availability.state === "unavailable"
                          ? this.availability.reason
                          : "unknown",
              };
    }

    async openSession(params: OpenSessionParams): Promise<ISqlSession> {
        const check = await this.canOpen();
        if (!check.ok) {
            throw new SqlDataPlaneError(
                DataPlaneErrorCodes.unavailable,
                check.reason ?? "STS2 unavailable",
                true,
            );
        }
        const timeoutMs = params.openTimeoutMs ?? this.deadlines.openMs;
        const deadlineAt = Date.now() + timeoutMs;
        const openId = nextLocalId("open");
        const requestedAuthKind = WIRE_AUTH_KIND[params.profile.authKind];
        const span = this.diagnostics.startSpan({
            type: "sqlDataPlane.openSession",
            fields: {
                backend: this.backendInfo.kind,
                authKind: requestedAuthKind,
            },
        });
        try {
            // Credential lookup and interactive authentication share the same
            // end-to-end open budget as the wire request. The provider itself
            // may not be cancellable, but a late completion can no longer open
            // a session after this call has timed out.
            const auth = await withDeadline(
                this.resolveOpenAuth(params),
                remainingDeadlineMs(deadlineAt),
            );
            // Secrets exist ONLY inside this request payload; the service
            // tokenizes them pre-journal (SPEC §8.5). Never store or log.
            const profile: V2ConnectionProfile = {
                server: params.profile.server,
                ...((params.database ?? params.profile.database)
                    ? { database: params.database ?? params.profile.database }
                    : {}),
                driver: "sqlclient",
                auth,
                options: {
                    applicationName: params.applicationName,
                    connectTimeoutMs: remainingDeadlineMs(deadlineAt),
                    ...(params.profile.encrypt !== undefined
                        ? { encrypt: String(params.profile.encrypt) }
                        : {}),
                    ...(params.profile.trustServerCertificate !== undefined
                        ? {
                              trustServerCertificate: String(params.profile.trustServerCertificate),
                          }
                        : {}),
                },
            };
            const result = await withDeadline(
                this.rpc.sendRequest<V2ConnectionOpenResult>(STS2_METHODS.connectionOpen, {
                    openId,
                    profile,
                }),
                remainingDeadlineMs(deadlineAt),
                () => {
                    // Bounded open: cancel the in-flight open server-side.
                    void this.rpc
                        .sendRequest(STS2_METHODS.connectionCancel, { openId })
                        .catch(() => undefined);
                },
            );
            const session = new Sts2Session(this, this.rpc, params, result);
            this.sessions.set(session.sessionId, session);
            span.end("ok");
            return session;
        } catch (error) {
            const mapped = mapOpenError(error);
            span.end("error", {
                errorCode: mapped.code,
                backendCode: mapped.backend?.code ?? "unknown",
                retryable: mapped.retryable,
                ...(mapped.server?.number !== undefined
                    ? { serverErrorNumber: mapped.server.number }
                    : {}),
            });
            throw mapped;
        }
    }

    private async resolveOpenAuth(params: OpenSessionParams): Promise<V2ConnectionProfile["auth"]> {
        if (params.profile.authKind === "sql") {
            try {
                return {
                    kind: "sqlLogin",
                    user: params.profile.user,
                    password: (await params.auth?.passwordProvider?.()) ?? "",
                };
            } catch {
                throw new SqlDataPlaneError(
                    DataPlaneErrorCodes.auth,
                    "SQL credential lookup failed.",
                    false,
                    { backend: { kind: "sts2-jsonrpc" } },
                );
            }
        }
        if (params.profile.authKind === "aad" || params.profile.authKind === "bearer") {
            let token: string | undefined;
            try {
                token = await params.auth?.tokenProvider?.();
            } catch {
                throw new SqlDataPlaneError(
                    DataPlaneErrorCodes.auth,
                    "SQL access-token acquisition failed.",
                    false,
                    { backend: { kind: "sts2-jsonrpc" } },
                );
            }
            if (!token) {
                throw new SqlDataPlaneError(
                    DataPlaneErrorCodes.auth,
                    "A SQL access token was not available for this connection.",
                    false,
                    { backend: { kind: "sts2-jsonrpc" } },
                );
            }
            return { kind: "accessToken", token };
        }
        const { authKind, user } = params.profile;
        if (authKind === "entraServicePrincipal") {
            const secret = await params.auth?.passwordProvider?.().catch(() => undefined);
            if (!user || !secret) {
                throw new SqlDataPlaneError(
                    DataPlaneErrorCodes.auth,
                    user
                        ? ConnectionDialog.clientSecretIsRequired
                        : ConnectionDialog.applicationClientIdIsRequired,
                    false,
                    { backend: { kind: "sts2-jsonrpc" } },
                );
            }
            return { kind: "entraServicePrincipal", user, password: secret };
        }
        if (authKind === "entraDefault") {
            return { kind: "entraDefault", ...(user ? { user } : {}) };
        }
        return { kind: "integrated" };
    }

    removeSession(sessionId: string): void {
        this.sessions.delete(sessionId);
    }

    /** Safe status summary for the data-plane status command. */
    status(): Record<string, unknown> {
        return {
            availability: this.availability,
            openSessions: this.sessions.size,
            activeQueries: this.queries.size,
            bufferedOrphanQueries: this.orphanBuffer.size,
            bufferedOrphanEvents: [...this.orphanBuffer.values()].reduce(
                (total, events) => total + events.length,
                0,
            ),
            retiredQueryIds: this.retiredQueryIds.size,
        };
    }

    async dispose(): Promise<void> {
        if (this.disposed) {
            return;
        }
        this.disposed = true;

        // Stop accepting wire notifications before draining sessions. The
        // connection.close requests still use the request channel and every
        // active query settles locally if its close terminal cannot arrive.
        for (const subscription of this.notificationSubs.splice(0)) {
            subscription.dispose();
        }

        await Promise.allSettled(
            [...this.sessions.values()].map((session) => session.closeForBackendDispose()),
        );
        this.sessions.clear();
        this.queries.clear();
        this.orphanBuffer.clear();
        this.retiredQueryIds.clear();
        this.availability = {
            state: "unavailable",
            backend: this.backendInfo.kind,
            reason: "disposed",
            retryable: false,
        };
        this.availabilityEmitter.fire(this.availability);
    }
}

const WIRE_AUTH_KIND: Readonly<
    Record<SqlConnectionProfileRef["authKind"], V2ConnectionProfile["auth"]["kind"]>
> = {
    sql: "sqlLogin",
    integrated: "integrated",
    aad: "accessToken",
    bearer: "accessToken",
    entraDefault: "entraDefault",
    entraServicePrincipal: "entraServicePrincipal",
};

function mapOpenError(error: unknown): SqlDataPlaneError {
    if (error instanceof SqlDataPlaneError) {
        return error;
    }
    const code = sts2ErrorCode(error);
    if (code === STS2_ERROR_CODES.connectionFailedAuth) {
        return new SqlDataPlaneError(
            DataPlaneErrorCodes.auth,
            "SQL authentication failed.",
            false,
            {
                backend: { kind: "sts2-jsonrpc", code },
            },
        );
    }
    if (code === STS2_ERROR_CODES.busy) {
        return new SqlDataPlaneError(DataPlaneErrorCodes.busy, "SQL data plane is busy.", true, {
            backend: { kind: "sts2-jsonrpc", code },
        });
    }
    return new SqlDataPlaneError(
        code === STS2_ERROR_CODES.connectionFailedNetwork &&
        isTransientSqlStartupError(error instanceof Error ? error.message : undefined)
            ? DataPlaneErrorCodes.transportClosed
            : DataPlaneErrorCodes.unavailable,
        "SQL Tools Service v2 is unavailable.",
        true,
        {
            backend: { kind: "sts2-jsonrpc", ...(code ? { code } : {}) },
        },
    );
}

function remainingDeadlineMs(deadlineAt: number): number {
    return Math.max(1, deadlineAt - Date.now());
}

function withDeadline<T>(promise: Promise<T>, ms: number, onExpire?: () => void): Promise<T> {
    return new Promise<T>((resolve, reject) => {
        const timer = setTimeout(() => {
            onExpire?.();
            reject(
                new SqlDataPlaneError(
                    DataPlaneErrorCodes.clientTimeout,
                    `deadline expired after ${ms}ms`,
                    true,
                    { synthesized: true },
                ),
            );
        }, ms);
        (timer as { unref?: () => void }).unref?.();
        promise.then(
            (value) => {
                clearTimeout(timer);
                resolve(value);
            },
            (error) => {
                clearTimeout(timer);
                reject(error);
            },
        );
    });
}

// ---------------------------------------------------------------------------
// Session
// ---------------------------------------------------------------------------

export class Sts2Session implements ISqlSession {
    readonly sessionId = nextLocalId("s2s");
    readonly connectionId: string;
    readonly capabilities: SqlBackendCapabilities;
    readonly info: SessionInfo;
    state: SessionState = "open";

    private stateEmitter = new Emitter<SessionStateChange>();
    private dbEmitter = new Emitter<DatabaseContextChange>();
    private msgEmitter = new Emitter<ServerMessage>();
    readonly onDidChangeState = this.stateEmitter.event;
    readonly onDidChangeDatabase = this.dbEmitter.event;
    readonly onServerInfoMessage = this.msgEmitter.event;

    private activeQuery: Sts2Query | undefined;

    constructor(
        private readonly backend: Sts2Backend,
        private readonly rpc: Sts2Rpc,
        params: OpenSessionParams,
        openResult: V2ConnectionOpenResult,
    ) {
        this.connectionId = openResult.connectionId;
        this.capabilities =
            this.backend.availability.state === "available"
                ? this.backend.availability.capabilities
                : STS2_CAPABILITIES;
        const editionId = openResult.serverInfo?.engineEditionId;
        this.info = {
            serverDisplayName: params.profile.server,
            serverVersion: openResult.serverInfo?.version,
            engineEdition: openResult.serverInfo?.engineEdition,
            ...(editionId !== undefined && editionId !== null && Number.isFinite(Number(editionId))
                ? { engineEditionId: Number(editionId) }
                : {}),
            database: params.database ?? params.profile.database,
            loginName: params.profile.user,
            backendKind: "sts2-jsonrpc",
        };
    }

    execute(text: string, opts: ExecuteOptions, sink: IQueryEventSink): QueryHandle {
        if (this.state !== "open") {
            throw new SqlDataPlaneError(
                DataPlaneErrorCodes.unavailable,
                `session is ${this.state}`,
                this.state === "lost",
            );
        }
        if (this.activeQuery) {
            throw new SqlDataPlaneError(
                DataPlaneErrorCodes.busy,
                "one active query per STS2 session",
                true,
            );
        }
        const query = new Sts2Query(this.backend, this.rpc, this, text, opts, sink);
        this.activeQuery = query;
        void query.handle.completion.finally(() => {
            if (this.activeQuery === query) {
                this.activeQuery = undefined;
            }
        });
        return query.handle;
    }

    signalDatabaseChanged(database: string, source: DatabaseContextChange["source"]): void {
        this.info.database = database;
        this.dbEmitter.fire({ database, source });
    }

    markLost(reason: string): void {
        if (this.state === "closed" || this.state === "lost") {
            return;
        }
        this.transition("lost", reason);
        this.activeQuery?.synthesizeTerminal("connectionLost", reason);
        this.backend.removeSession(this.sessionId);
    }

    async close(_opts?: CloseOptions): Promise<void> {
        await this.closeInternal("canceled");
    }

    /** Backend-owned shutdown means transport loss, not a user cancellation. */
    async closeForBackendDispose(): Promise<void> {
        await this.closeInternal("connectionLost");
    }

    private async closeInternal(
        fallbackStatus: Extract<QueryCompletionStatus, "canceled" | "connectionLost">,
    ): Promise<void> {
        if (this.state === "closed" || this.state === "closing") {
            return;
        }
        this.transition("closing", "close requested");
        try {
            // The service cancels an active query first (CONTRACT close).
            await withDeadline(
                this.rpc.sendRequest(STS2_METHODS.connectionClose, {
                    connectionId: this.connectionId,
                }),
                this.backend.deadlines.closeMs,
            );
        } catch {
            // Bounded close: proceed to closed; the active query synthesizes.
        }
        this.activeQuery?.synthesizeTerminal(
            fallbackStatus,
            fallbackStatus === "canceled"
                ? "session closed before cancel terminal"
                : "backend disposed",
        );
        this.transition("closed", "closed");
        this.backend.removeSession(this.sessionId);
    }

    dispose(): void {
        void this.close();
    }

    private transition(next: SessionState, reason: string): void {
        const previous = this.state;
        this.state = next;
        this.stateEmitter.fire({ previous, current: next, reason });
    }
}

// ---------------------------------------------------------------------------
// Query lane: ordered delivery, invariants, ledger, synthesized terminals
// ---------------------------------------------------------------------------

interface ResultSetLedger {
    metadataSeen: boolean;
    nextPageSeq: number;
    nextRowOffset: number;
    columnCount: number;
    typeHints: string[];
}

export class Sts2Query {
    readonly clientQueryId = nextLocalId("s2q");
    backendId = ""; // set when execute result arrives
    readonly handle: QueryHandle;

    private completionResolve!: (s: QueryCompleteSummary) => void;
    private backendIdResolve!: (s: string) => void;
    private acceptedResolve!: (a: QueryAcceptance) => void;
    private acceptedSettled = false;
    private terminalSent = false;
    private cancelRequested = false;
    /** True when THIS query executes with the typed vector encoding (D-0019). */
    private vectorBinaryActive = false;
    /** True when THIS query executes with typed spatial WKB (D-0020). */
    private spatialWkbActive = false;
    private cancelDeadlineTimer: ReturnType<typeof setTimeout> | undefined;
    private lane: Promise<void> = Promise.resolve();
    private ledgers = new Map<number, ResultSetLedger>();
    /** Per-QUERY ack high-water (D-0015) — wire pageSeq is per result set. */
    private highestAckedPageSeq = -1;
    /** Per-QUERY page ordinal assigned in wire order (the ack currency). */
    private receivedPageOrdinal = 0;
    private totalRows = 0;
    private resultSets = 0;
    private errors = 0;
    private startMs = Date.now();
    // Row-pipeline attribution accumulators (QO-2), reported on the
    // sqlDataPlane.execute span at terminal.
    private pagesSeen = 0;
    private wireApproxBytes = 0;
    private convertMsTotal = 0;
    private sinkWaitMsTotal = 0;

    constructor(
        private readonly backend: Sts2Backend,
        private readonly rpc: Sts2Rpc,
        private readonly session: Sts2Session,
        text: string,
        private readonly opts: ExecuteOptions,
        private readonly sink: IQueryEventSink,
    ) {
        const completion = new Promise<QueryCompleteSummary>((resolve) => {
            this.completionResolve = resolve;
        });
        const backendQueryId = new Promise<string>((resolve) => {
            this.backendIdResolve = resolve;
        });
        const accepted = new Promise<QueryAcceptance>((resolve) => {
            this.acceptedResolve = resolve;
        });
        this.handle = {
            clientQueryId: this.clientQueryId,
            backendQueryId,
            accepted,
            completion,
            cancel: () => this.cancel(),
            dispose: () => this.disposeQuery(),
        };
        // Adapter execute span: construct -> terminal. Protocol metadata only
        // (ids/counts/status) — SQL text never rides the diag substrate.
        const executeSpan = this.backend.diagnostics.startSpan({
            type: "sqlDataPlane.execute",
            fields: { clientQueryId: this.clientQueryId },
        });
        void completion.then((summary) => {
            executeSpan.end(
                summary.status === "succeeded"
                    ? "ok"
                    : summary.status === "failed"
                      ? "error"
                      : "warning",
                {
                    status: summary.status,
                    resultSets: this.resultSets,
                    rows: this.totalRows,
                    errors: this.errors,
                    canceled: this.cancelRequested,
                    // Binding row-pipeline aggregates (QO-2): what the
                    // extension-side page path cost for this query.
                    pages: this.pagesSeen,
                    wireApproxBytes: this.wireApproxBytes,
                    convertMsTotal: Math.round(this.convertMsTotal * 100) / 100,
                    sinkWaitMsTotal: Math.round(this.sinkWaitMsTotal * 100) / 100,
                },
            );
        });
        void this.start(text);
    }

    private async start(text: string): Promise<void> {
        try {
            // Execute options ride `options` per SPEC §7.5 (QO-3): page limits are
            // lower-only server-side; timeout 0/absent = provider default; capped
            // cells arrive as truncated markers. NOTE: pageRows previously rode
            // top-level where the service ignored it — options.* is the honored shape.
            const options: Record<string, number | boolean | string> = {};
            if (this.opts.pageRows) {
                options.pageRows = this.opts.pageRows;
            }
            if (this.opts.pageBytes) {
                options.pageBytes = this.opts.pageBytes;
            }
            if (this.opts.maxCellBytes) {
                options.maxCellBytes = this.opts.maxCellBytes;
            }
            if (this.opts.timeoutMs) {
                options.queryTimeoutMs = this.opts.timeoutMs;
            }
            // Compact rows (QO-5): opt in whenever the service negotiated it —
            // the service computes bitmap/type hints/bytes once and this
            // binding stops rebuilding pages and re-measuring bytes.
            if (this.backend.compactRowsNegotiated) {
                options.compactRows = true;
            }
            // Typed vector cells (D-0019): per-query CALLER opt-in (the feature
            // gate decides), honored only when the service negotiated it. The
            // effective mode is recorded so column metadata says the truth.
            if (this.opts.vectorEncoding === "binary-v1" && this.backend.vectorBinaryNegotiated) {
                options.vectorEncoding = "binary-v1";
                this.vectorBinaryActive = true;
            }
            if (this.opts.spatialEncoding === "wkb-v1" && this.backend.spatialWkbNegotiated) {
                options.spatialEncoding = "wkb-v1";
                this.spatialWkbActive = true;
            }
            const result = await this.rpc.sendRequest<V2QueryExecuteResult>(
                STS2_METHODS.queryExecute,
                {
                    connectionId: this.session.connectionId,
                    sql: text,
                    ...(Object.keys(options).length > 0 ? { options } : {}),
                },
            );
            this.backendId = result.queryId;
            this.backendIdResolve(result.queryId);
            this.settleAccepted({
                status: "accepted",
                clientQueryId: this.clientQueryId,
                backendQueryId: result.queryId,
                acceptedEpochMs: Date.now(),
            });
            this.backend.registerQuery(this);
            this.enqueue(() =>
                this.sink.onAccepted?.({
                    clientQueryId: this.clientQueryId,
                    backendQueryId: result.queryId,
                }),
            );
        } catch (error) {
            const code = sts2ErrorCode(error);
            this.errors++;
            this.settleAccepted({
                status: "rejected",
                clientQueryId: this.clientQueryId,
                error: {
                    code: code ?? DataPlaneErrorCodes.unavailable,
                    message: "execute rejected",
                    retryable: false,
                },
            });
            this.synthesizeTerminal(
                "failed",
                `execute rejected: ${code ?? (error instanceof Error ? error.message : String(error))}`,
                false,
            );
        }
    }

    /** Acceptance settles exactly once (web addendum §3.4 invariant 1). */
    private settleAccepted(acceptance: QueryAcceptance): void {
        if (this.acceptedSettled) {
            return;
        }
        this.acceptedSettled = true;
        this.acceptedResolve(acceptance);
    }

    // --- wire deliveries (engine demux calls these) -------------------------

    onWireResultSet(params: V2ResultSetNotification): void {
        if (this.terminalGuard("resultSet")) return;
        const ledger: ResultSetLedger = {
            metadataSeen: true,
            nextPageSeq: 0,
            nextRowOffset: 0,
            columnCount: params.columns.length,
            typeHints: params.columns.map((c) =>
                typeHintFor(
                    wireColumnType(c),
                    this.vectorBinaryActive,
                    this.spatialWkbActive && wireColumnSpatial(c) !== undefined,
                ),
            ),
        };
        this.ledgers.set(params.resultSetId, ledger);
        this.resultSets++;
        const meta: ResultSetMetadata = {
            resultSetId: String(params.resultSetId),
            batchOrdinal: 0,
            columns: params.columns.map((column, ordinal) => {
                const sqlType = wireColumnType(column);
                const precision = wireColumnPrecision(column);
                const scale = wireColumnScale(column);
                const maxLength = wireColumnLength(column);
                const isVector = sqlType?.toLowerCase() === "vector";
                const spatial = this.spatialWkbActive ? wireColumnSpatial(column) : undefined;
                return {
                    ordinal,
                    name: wireColumnName(column),
                    displayName: wireColumnName(column),
                    sqlType,
                    allowNull: wireColumnNullable(column),
                    ...(precision !== undefined ? { precision } : {}),
                    ...(scale !== undefined ? { scale } : {}),
                    ...(maxLength !== undefined ? { maxLength } : {}),
                    // Vector column facts (D-0018/D-0019): transport truth for
                    // THIS query + dimensions from wire length (8 + 4*dims).
                    // Base type stays unknown here — per-cell facts and catalog
                    // evidence are the authorities, never a metadata guess.
                    ...(isVector
                        ? {
                              vector: {
                                  transport: this.vectorBinaryActive
                                      ? ("binary-v1" as const)
                                      : ("textFallback" as const),
                                  ...(vectorDimensionsFromColumnLength(maxLength) !== undefined
                                      ? {
                                            dimensions: vectorDimensionsFromColumnLength(maxLength),
                                        }
                                      : {}),
                              },
                          }
                        : {}),
                    ...(spatial ? { spatial } : {}),
                };
            }),
        };
        this.enqueue(() => this.sink.onResultSetStarted(meta));
    }

    onWireRows(params: V2RowsNotification): void {
        if (this.terminalGuard("rows")) return;
        const ledger = this.ledgers.get(params.resultSetId);
        if (!ledger) {
            this.protocolViolation(`rows for result set ${params.resultSetId} before metadata`);
            return;
        }
        if (params.pageSeq !== ledger.nextPageSeq) {
            this.protocolViolation(
                `pageSeq gap in result set ${params.resultSetId}: expected ${ledger.nextPageSeq}, got ${params.pageSeq}`,
            );
            return;
        }
        if (params.rowOffset !== ledger.nextRowOffset) {
            this.protocolViolation(
                `rowOffset mismatch: expected ${ledger.nextRowOffset}, got ${params.rowOffset}`,
            );
            return;
        }
        const wireRows = params.compact?.values ?? params.rows ?? [];
        ledger.nextPageSeq++;
        ledger.nextRowOffset += wireRows.length;
        this.totalRows += wireRows.length;
        this.pagesSeen++;

        const convertStartedAt = performance.now();
        let compact: CompactPage;
        let approxBytes: number;
        if (params.compact) {
            // Compact wire shape (QO-5): the service computed the bitmap,
            // type hints, and byte sizes ONCE — no page rebuild, and no
            // JSON.stringify byte re-measure. Nulls normalize in place to the
            // binding's undefined convention (zero-allocation pass); truncated
            // markers already arrive in the shared wrapper shape.
            for (const row of params.compact.values) {
                for (let col = 0; col < row.length; col++) {
                    if (row[col] === null) {
                        row[col] = undefined;
                    }
                }
            }
            compact = {
                values: params.compact.values,
                ...(params.compact.nullBitmap ? { nullBitmap: params.compact.nullBitmap } : {}),
                typeHints: params.compact.typeHints ?? ledger.typeHints,
            };
            approxBytes = params.encodedBytes ?? params.approxBytes ?? 0;
        } else {
            const bits: boolean[] = [];
            const values: unknown[][] = (params.rows ?? []).map((row) =>
                row.map((cell) => {
                    bits.push(cell === null || cell === undefined);
                    if (isV2TruncatedCell(cell)) {
                        // Byte-capped cell (maxCellBytes): normalize the wire
                        // marker into the backend-neutral compact encoding HERE —
                        // wire DTOs never leave sts2/, and downstream decode
                        // fallbacks would String() the raw object.
                        return toTruncatedCellEncoding(cell);
                    }
                    return cell === null ? undefined : cell;
                }),
            );
            compact = {
                values,
                nullBitmap: packBitmap(bits),
                typeHints: ledger.typeHints,
            };
            approxBytes = JSON.stringify(params.rows).length;
        }
        const page = {
            resultSetId: String(params.resultSetId),
            pageSeq: params.pageSeq,
            rowOffset: params.rowOffset,
            compact,
            rowCount: wireRows.length,
            approxBytes,
        };
        this.convertMsTotal += performance.now() - convertStartedAt;
        this.wireApproxBytes += page.approxBytes;
        // Ack ordinals are PER QUERY (D-0015): the wire pageSeq restarts at 0
        // for every result set, but the service's credit ledger counts pages
        // per query — acking the per-set pageSeq froze the high-water after
        // the first set and DEADLOCKED multi-result-set queries once the
        // credit window (4 pages) drained. Assign the per-query ordinal in
        // wire order; the FIFO lane acks it after durable acceptance.
        const ackOrdinal = this.receivedPageOrdinal++;
        this.enqueue(async () => {
            // Durable acceptance first, THEN the high-water ack (§8.5).
            const sinkStartedAt = performance.now();
            await this.sink.onRowsPage(page);
            this.sinkWaitMsTotal += performance.now() - sinkStartedAt;
            if (!this.terminalSent && ackOrdinal > this.highestAckedPageSeq) {
                this.highestAckedPageSeq = ackOrdinal;
                const ack: V2QueryAckParams = {
                    queryId: this.backendId,
                    resultSetId: params.resultSetId,
                    throughPageSeq: ackOrdinal,
                };
                this.rpc.sendNotification(STS2_METHODS.queryAck, ack);
            }
        });
    }

    onWireMessage(params: V2MessageNotification): void {
        if (this.terminalGuard("message")) return;
        const kind =
            params.messageClass === "error"
                ? "error"
                : params.messageClass === "warning"
                  ? "warning"
                  : "info";
        if (kind === "error") {
            this.errors++;
        }
        const message: ServerMessage = {
            kind,
            text: params.text,
            ...(params.number !== undefined ? { number: params.number } : {}),
            ...(params.severity !== undefined ? { severity: params.severity } : {}),
            ...(params.line !== undefined ? { line: params.line } : {}),
        };
        this.enqueue(() => this.sink.onMessage(message));
    }

    onWireComplete(params: V2CompleteNotification): void {
        if (this.terminalSent) {
            // Duplicate terminal: diag + drop (§8.3).
            this.backend.diagnostics.emit({
                type: "sqlDataPlane.protocolViolation",
                status: "warning",
                fields: {
                    expectation: "one terminal",
                    observation: "duplicate complete",
                },
            });
            return;
        }
        const status: QueryCompletionStatus =
            params.status === "succeeded"
                ? this.errors > 0
                    ? "completedWithErrors"
                    : "succeeded"
                : params.status === "canceled"
                  ? "canceled"
                  : params.status === "disposed"
                    ? "disposed"
                    : "failed";
        // Backend database truth (ENVCHANGE): a USE executed in the script
        // changes the connection's database; reconcile session info + fire
        // the change event (sources-of-truth ladder: backend wins, doc 04
        // §11.4). No-op when unchanged.
        if (
            typeof params.database === "string" &&
            params.database.length > 0 &&
            params.database !== this.session.info.database
        ) {
            this.session.signalDatabaseChanged(params.database, "backend");
        }
        this.finishTerminal({
            clientQueryId: this.clientQueryId,
            status,
            resultSetCount: this.resultSets,
            totalRows: this.totalRows,
            errorCount: this.errors,
            durationMs: Date.now() - this.startMs,
            ...(totalRowsAffected(params.rowsAffected) !== undefined
                ? { rowsAffected: totalRowsAffected(params.rowsAffected) }
                : {}),
            ...(params.error
                ? {
                      error: {
                          code: DataPlaneErrorCodes.queryFailed,
                          message: params.error.message ?? "query failed",
                          retryable: false,
                          backend: {
                              kind: "sts2-jsonrpc",
                              code: params.error.code ?? STS2_ERROR_CODES.queryFailedServer,
                          },
                          ...(params.error.server ? { server: params.error.server } : {}),
                      },
                  }
                : {}),
        });
    }

    // --- control -------------------------------------------------------------

    private async cancel(): Promise<CancelAck> {
        this.cancelRequested = true;
        const deadlineAt = Date.now() + this.backend.deadlines.cancelAckMs;
        try {
            // A user can cancel immediately after execute() returns, before the execute
            // response assigns the server query id. Never send the empty placeholder: wait
            // for this query's own id within the existing cancel-ack deadline.
            const queryId = await this.queryIdForControl(deadlineAt);
            if (!queryId) {
                // Execute was rejected/aborted before the service owned a
                // query. There is nothing to cancel and no ack to wait for.
                return { acknowledged: true };
            }
            await withDeadline(
                this.rpc.sendRequest(STS2_METHODS.queryCancel, { queryId }),
                remainingDeadlineMs(deadlineAt),
            );
            // Terminal must still arrive; synthesize if it never does (§8.7).
            this.armCancelCompletionDeadline();
            return { acknowledged: true };
        } catch (error) {
            this.armCancelCompletionDeadline();
            return {
                acknowledged: false,
                uncertain: true,
                reason: error instanceof Error ? error.message : String(error),
            };
        }
    }

    private async queryIdForControl(deadlineAt: number): Promise<string | undefined> {
        if (this.backendId) {
            return this.backendId;
        }
        const acceptance = await withDeadline(
            this.handle.accepted,
            remainingDeadlineMs(deadlineAt),
        );
        if (acceptance.status !== "accepted") {
            return undefined;
        }
        return (
            acceptance.backendQueryId ??
            this.backendId ??
            (await withDeadline(this.handle.backendQueryId, remainingDeadlineMs(deadlineAt)))
        );
    }

    private armCancelCompletionDeadline(): void {
        if (this.cancelDeadlineTimer || this.terminalSent) {
            return;
        }
        this.cancelDeadlineTimer = setTimeout(() => {
            this.synthesizeTerminal(
                "canceled",
                `no terminal within ${this.backend.deadlines.completeAfterCancelMs}ms of cancel`,
            );
        }, this.backend.deadlines.completeAfterCancelMs);
        (this.cancelDeadlineTimer as { unref?: () => void }).unref?.();
    }

    private async disposeQuery(): Promise<void> {
        const deadlineAt = Date.now() + this.backend.deadlines.disposeDrainMs;
        try {
            const queryId = await this.queryIdForControl(deadlineAt);
            if (!queryId) {
                return;
            }
            await withDeadline(
                this.rpc.sendRequest(STS2_METHODS.queryDispose, { queryId }),
                remainingDeadlineMs(deadlineAt),
            );
            // D-0011: the wire complete(disposed) is the single terminal; give
            // it the drain window, then synthesize.
            setTimeout(() => {
                this.synthesizeTerminal("disposed", "dispose drain expired");
            }, this.backend.deadlines.disposeDrainMs).unref?.();
        } catch {
            this.synthesizeTerminal("disposed", "dispose request failed/expired");
        }
    }

    /** Adapter-fabricated terminal (§8.7): visible, honest, always settles. */
    synthesizeTerminal(status: QueryCompletionStatus, reason: string, viaDiag = true): void {
        if (this.terminalSent) {
            return;
        }
        if (viaDiag) {
            this.backend.diagnostics.emit({
                type: "sqlDataPlane.deadline",
                status: "warning",
                fields: {
                    operation: "queryTerminal",
                    reason,
                },
            });
        }
        // Acceptance always settles (TSQ2 §3.3): a query synthesized to a
        // terminal before the execute response was accepted is `aborted`.
        this.settleAccepted({
            status: "aborted",
            clientQueryId: this.clientQueryId,
            reason: "transport",
        });
        this.finishTerminal({
            clientQueryId: this.clientQueryId,
            status,
            resultSetCount: this.resultSets,
            totalRows: this.totalRows,
            errorCount: this.errors,
            durationMs: Date.now() - this.startMs,
            synthesized: true,
            // A synthesized terminal means we never saw a trustworthy provider
            // terminal: database side effects may have occurred (web §3.4).
            outcomeCertainty: "unknown",
            outcomeReason: status === "connectionLost" ? "transportLost" : "cancelUncertain",
            error: {
                code:
                    status === "connectionLost"
                        ? DataPlaneErrorCodes.unavailable
                        : DataPlaneErrorCodes.clientTimeout,
                message: reason,
                retryable: status === "connectionLost",
                synthesized: true,
            },
        });
    }

    private protocolViolation(observation: string): void {
        this.backend.diagnostics.emit({
            type: "sqlDataPlane.protocolViolation",
            status: "error",
            fields: {
                observation,
                backend: "sts2-jsonrpc",
            },
        });
        // Best-effort backend cancel; the partial grid is not truth (§8.6).
        void this.rpc
            .sendRequest(STS2_METHODS.queryCancel, { queryId: this.backendId })
            .catch(() => undefined);
        this.finishTerminal({
            clientQueryId: this.clientQueryId,
            status: "failed",
            resultSetCount: this.resultSets,
            totalRows: this.totalRows,
            errorCount: this.errors + 1,
            durationMs: Date.now() - this.startMs,
            error: {
                code: DataPlaneErrorCodes.protocolViolation,
                message: observation,
                retryable: false,
            },
        });
    }

    private finishTerminal(summary: QueryCompleteSummary): void {
        if (this.terminalSent) {
            return;
        }
        this.terminalSent = true;
        this.clearCancelDeadline();
        this.enqueue(async () => {
            try {
                await this.sink.onComplete(summary);
            } finally {
                this.completionResolve(summary);
                this.backend.unregisterQuery(this.backendId);
            }
        });
    }

    private clearCancelDeadline(): void {
        if (this.cancelDeadlineTimer) {
            clearTimeout(this.cancelDeadlineTimer);
            this.cancelDeadlineTimer = undefined;
        }
    }

    /** True when events must be dropped (after terminal). */
    private terminalGuard(what: string): boolean {
        if (!this.terminalSent) {
            return false;
        }
        this.backend.diagnostics.emit({
            type: "sqlDataPlane.protocolViolation",
            status: "warning",
            fields: { observation: `${what} after terminal` },
        });
        return true;
    }

    /** One sink callback in flight per query — the ordered lane. */
    private enqueue(step: () => void | Promise<void> | undefined): void {
        this.lane = this.lane
            .then(async () => {
                await step();
            })
            .catch((error) => {
                // Sink failure: local fail, stop delivering (doc 03 §4.4).
                if (!this.terminalSent) {
                    this.terminalSent = true;
                    this.clearCancelDeadline();
                    this.completionResolve({
                        clientQueryId: this.clientQueryId,
                        status: "failed",
                        resultSetCount: this.resultSets,
                        totalRows: this.totalRows,
                        errorCount: this.errors + 1,
                        durationMs: Date.now() - this.startMs,
                        error: {
                            code: DataPlaneErrorCodes.sinkError,
                            message: error instanceof Error ? error.message : String(error),
                            retryable: false,
                        },
                    });
                    this.backend.unregisterQuery(this.backendId);
                    void this.rpc
                        .sendRequest(STS2_METHODS.queryCancel, { queryId: this.backendId })
                        .catch(() => undefined);
                }
            });
    }

    get wasCancelRequested(): boolean {
        return this.cancelRequested;
    }
}
