// Amble-owned relay reconnect policy helpers.

export function isRelayQuotaReason(reason: string | null | undefined): boolean {
  return (
    typeof reason === "string" &&
    /unexpected server response:\s*429\b|too many requests|status(?: code)? 429\b/i.test(reason)
  );
}
