/** Bounded diagnostics only; never display provider messages or credentials. */
export function statusFailureCode(error: unknown): string {
  const supplied = (error as { code?: unknown } | null)?.code;
  let code = "";
  if (typeof supplied === "string") code = supplied;
  else if (error instanceof Error) code = error.message;
  return /^[A-Z][A-Z0-9_]{2,63}$/.test(code) ? code : "STORE_STATUS_FAILED";
}

const TRANSIENT = new Set([
  "ACCOUNT_AUTH_REQUIRED",
  "ACCOUNT_REQUEST_FAILED",
  "STORE_STATUS_FAILED",
  "STORE_APPLE_TRANSACTION_LOOKUP_FAILED",
  "STORE_APPLE_TRANSACTION_LOOKUP_RATE_LIMITED",
  "STORE_APPLE_SUBSCRIPTION_LOOKUP_FAILED",
  "STORE_APPLE_SUBSCRIPTION_LOOKUP_RATE_LIMITED",
]);

function waitForRetry(delay: number, signal: AbortSignal): Promise<void> {
  let wake!: () => void;
  const waiting = new Promise<void>((resolve) => {
    wake = resolve;
  });
  const timer = setTimeout(wake, delay);
  signal.addEventListener("abort", wake, { once: true });
  if (signal.aborted) wake();
  return waiting.finally(() => {
    clearTimeout(timer);
    signal.removeEventListener("abort", wake);
  });
}

/** Read-only recovery. Authorization/configuration and receipt refusals never loop. */
export async function readSubscriptionStatus<T>(
  read: () => Promise<T>,
  signal: AbortSignal,
  current: () => boolean,
): Promise<T> {
  for (const delay of [0, 1000, 3000]) {
    if (delay) await waitForRetry(delay, signal);
    if (signal.aborted || !current()) throw new Error("ACCOUNT_AUTH_REQUIRED");
    try {
      return await read();
    } catch (error) {
      if (
        signal.aborted ||
        !current() ||
        delay === 3000 ||
        !TRANSIENT.has(statusFailureCode(error))
      )
        throw error;
    }
  }
  throw new Error("STORE_STATUS_FAILED");
}
