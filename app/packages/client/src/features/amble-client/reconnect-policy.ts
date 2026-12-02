// Amble-owned relay reconnect policy helpers.

export function isRelayQuotaReason(reason: string | null | undefined): boolean {
  return (
    typeof reason === "string" &&
    /unexpected server response:\s*429\b|too many requests|status(?: code)? 429\b/i.test(reason)
  );
}

/** Normal exponential backoff, extended by any remaining relay quota window. */
export function resolveReconnectDelayMs(input: {
  attempt: number;
  baseDelayMs: number;
  maxDelayMs: number;
  quotaRemainingMs: number;
}): number {
  const backoff = Math.min(input.baseDelayMs * 2 ** input.attempt, input.maxDelayMs);
  return Math.max(backoff, Math.max(0, input.quotaRemainingMs));
}
