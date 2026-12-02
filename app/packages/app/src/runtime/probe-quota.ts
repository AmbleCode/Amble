/**
 * The hosted relay answers HTTP 429 once the account's free daily request budget
 * is spent, and it resets at midnight UTC. A probe that observes the refusal
 * cannot succeed before then, so each connection candidate parks for a window
 * instead of re-dialing every 30 seconds.
 */
export const RELAY_QUOTA_PROBE_BACKOFF_MS = 15 * 60_000;

export function isRelayQuotaMessage(message: string | null | undefined): boolean {
  return (
    typeof message === "string" &&
    /unexpected server response:\s*429\b|too many requests|status(?: code)? 429\b|\bRELAY_(?:REQUEST_)?ALLOWANCE_EXHAUSTED\b/i.test(
      message,
    )
  );
}

/** Absolute `performance.now()` timestamp for the candidate to stay parked, or 0. */
export function probeQuotaBlockedUntil(input: { now: number; error: unknown }): number {
  let message = "";
  if (input.error instanceof Error) message = input.error.message;
  else if (typeof input.error === "string") message = input.error;
  return isRelayQuotaMessage(message) ? input.now + RELAY_QUOTA_PROBE_BACKOFF_MS : 0;
}
