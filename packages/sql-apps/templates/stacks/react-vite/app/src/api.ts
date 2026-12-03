export interface DabListResponse<T> {
    value: T[];
    nextLink?: string;
}

const isLocalSimulator = import.meta.env.DEV;

/**
 * The free Azure SQL database pauses when idle, and the hosts scale the API to zero. The first
 * request after a pause can take up to about a minute and may fail on the way:
 *   502 / 503  the API is not listening yet (the request never reached it)
 *   504        a proxy gave up waiting
 *   500        the API timed out connecting to the database while it resumes
 * Reads retry all of these. Writes retry only 502 / 503, so a write is never sent twice.
 */
const WAKE_TIMEOUT_MS = 120_000;
const READ_RETRY_STATUSES = new Set([500, 502, 503, 504]);
const WRITE_RETRY_STATUSES = new Set([502, 503]);

type WakeListener = (waking: boolean) => void;
const wakeListeners = new Set<WakeListener>();

/** Subscribe to "the API is waking up" changes, for example to show a banner. */
export function onApiWaking(listener: WakeListener): () => void {
    wakeListeners.add(listener);
    return () => wakeListeners.delete(listener);
}

function setWaking(waking: boolean): void {
    wakeListeners.forEach((listener) => listener(waking));
}

function defaultHeaders(): HeadersInit {
    const headers: Record<string, string> = {
        "Content-Type": "application/json",
    };
    if (isLocalSimulator) {
        headers["X-MS-API-ROLE"] = "authenticated";
    }
    return headers;
}

/** fetch() for the app's API that waits through a cold start (see above). */
export async function apiFetch(url: string, init: RequestInit = {}): Promise<Response> {
    const method = (init.method ?? "GET").toUpperCase();
    const retryStatuses = method === "GET" ? READ_RETRY_STATUSES : WRITE_RETRY_STATUSES;
    const deadline = Date.now() + WAKE_TIMEOUT_MS;
    let delayMs = 2000;
    let waking = false;
    try {
        for (;;) {
            let res: Response | undefined;
            try {
                res = await fetch(url, { ...init, headers: defaultHeaders() });
            } catch (err) {
                // Network errors on a write are ambiguous, so only reads retry them.
                if (method !== "GET" || Date.now() > deadline) {
                    throw err;
                }
            }
            if (res && (!retryStatuses.has(res.status) || Date.now() > deadline)) {
                return res;
            }
            if (!waking) {
                waking = true;
                setWaking(true);
            }
            await new Promise((resolve) => setTimeout(resolve, delayMs));
            delayMs = Math.min(delayMs * 2, 10_000);
        }
    } finally {
        if (waking) {
            setWaking(false);
        }
    }
}

/** Resolves true once the API answers (waiting through a cold start), false if it never does. */
export async function checkApi(): Promise<boolean> {
    try {
        // /api/openapi needs no table permissions, and is only served once the API has loaded
        // the database schema, so it also confirms the database is reachable.
        const res = await apiFetch("/api/openapi");
        return res.ok;
    } catch {
        return false;
    }
}

export async function listEntity<T = Record<string, unknown>>(entityPath: string): Promise<T[]> {
    const normalized = entityPath.startsWith("/") ? entityPath : `/${entityPath}`;
    const res = await apiFetch(`/api${normalized}`);
    if (!res.ok) {
        throw new Error(`GET /api${normalized} failed (${res.status})`);
    }
    const data = (await res.json()) as DabListResponse<T>;
    return data.value ?? [];
}

export async function createEntity<T = Record<string, unknown>>(
    entityPath: string,
    payload: Record<string, unknown>,
): Promise<T> {
    const normalized = entityPath.startsWith("/") ? entityPath : `/${entityPath}`;
    const res = await apiFetch(`/api${normalized}`, {
        method: "POST",
        body: JSON.stringify(payload),
    });
    if (!res.ok) {
        throw new Error(`POST /api${normalized} failed (${res.status})`);
    }
    const data = (await res.json()) as DabListResponse<T>;
    return (data.value?.[0] ?? (data as unknown as T));
}
