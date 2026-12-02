/** Bounded, display-safe failure code from a bridge or viewer rejection. */
export function ideStreamFailure(reason: unknown): string {
  const message = reason instanceof Error ? reason.message : "";
  return /^[A-Z][A-Z0-9_]{2,63}$/.test(message) ? message : "PREVIEW_CLIENT_UNAVAILABLE";
}
