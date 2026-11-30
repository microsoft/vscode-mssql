/**
 * The Fabric SQL database behind a Rayfin app pauses when idle. The first data call after a pause
 * can take up to about a minute and may fail on the way with 502 / 503 / 504 (the backend is not
 * ready), 500 (the backend timed out reaching the resuming database), or a network error.
 *
 * Wrap every data call in `withWake`:
 *   reads ('read') retry all of these;
 *   writes ('write') retry only 502 / 503, where the request never reached the backend, so a
 *   write is never applied twice.
 */

const WAKE_TIMEOUT_MS = 120_000;
const READ_RETRY_STATUSES = new Set([500, 502, 503, 504]);
const WRITE_RETRY_STATUSES = new Set([502, 503]);

type WakeListener = (waking: boolean) => void;
const listeners = new Set<WakeListener>();
let activeWaits = 0;

/** Subscribe to "the database is waking up" changes, for example to show a banner. */
export function onDataWaking(listener: WakeListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function changeWaits(delta: number): void {
  const before = activeWaits > 0;
  activeWaits += delta;
  const after = activeWaits > 0;
  if (before !== after) {
    listeners.forEach((listener) => listener(after));
  }
}

function statusOf(err: unknown): number | undefined {
  const status = (err as { status?: unknown } | null)?.status;
  return typeof status === 'number' ? status : undefined;
}

function isRetryable(err: unknown, kind: 'read' | 'write'): boolean {
  const status = statusOf(err);
  if (status === undefined) {
    // No HTTP status: the request did not complete (network error). Only reads can safely retry.
    return kind === 'read' && err instanceof Error && err.name !== 'AbortError';
  }
  return (kind === 'read' ? READ_RETRY_STATUSES : WRITE_RETRY_STATUSES).has(status);
}

export async function withWake<T>(kind: 'read' | 'write', call: () => Promise<T>): Promise<T> {
  const deadline = Date.now() + WAKE_TIMEOUT_MS;
  let delayMs = 2000;
  let waiting = false;
  try {
    for (;;) {
      try {
        return await call();
      } catch (err) {
        if (!isRetryable(err, kind) || Date.now() + delayMs > deadline) {
          throw err;
        }
      }
      if (!waiting) {
        waiting = true;
        changeWaits(1);
      }
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      delayMs = Math.min(delayMs * 2, 10_000);
    }
  } finally {
    if (waiting) {
      changeWaits(-1);
    }
  }
}
