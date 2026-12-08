// Provider errors can echo configuration, headers or credentials. Log only known
// failure descriptions and numeric RPC codes, never arbitrary payloads or stacks.
export function keySwitchErrorDiagnostic(error: unknown): {
  errorMessage: string;
  rpcCode?: number;
} {
  let errorMessage = "Provider session failed (error details redacted)";
  let rpcCode: number | undefined;
  let current = error;
  for (let depth = 0; depth < 8 && current instanceof Error; depth += 1) {
    if ("code" in current && typeof current.code === "number" && Number.isFinite(current.code)) {
      rpcCode = current.code;
    }
    if (/failed to load configuration: Model provider .* not found/u.test(current.message)) {
      errorMessage = "failed to load configuration: Model provider [redacted] not found";
    } else if (/failed to load configuration/u.test(current.message)) {
      errorMessage = "failed to load configuration (details redacted)";
    } else if (/timeout|timed out/iu.test(current.message)) {
      errorMessage = "Provider session request timed out (details redacted)";
    } else if (/connection (?:lost|closed)|app.server.*(?:exited|closed)/iu.test(current.message)) {
      errorMessage = "Provider session connection closed (details redacted)";
    }
    current = current.cause;
  }
  return { errorMessage, ...(rpcCode !== undefined ? { rpcCode } : {}) };
}

const SETTLE_MS = 3_000;
const POLL_MS = 50;

/**
 * Automatic key failover runs while the failed turn is still winding down, so the provider can
 * briefly report itself busy because of that very turn. Wait a short bounded time for it to settle.
 * Returns true if the runtime is still busy at the deadline (genuinely busy work stays declined).
 */
export async function stillBusyAfterSettling(
  safety: (() => Promise<"safe" | "busy" | "unknown">) | undefined,
  assertCurrent: () => void,
): Promise<boolean> {
  const deadline = Date.now() + SETTLE_MS;
  while (true) {
    if ((await safety?.()) !== "busy") break;
    if (Date.now() >= deadline) return true;
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    assertCurrent();
  }
  return false;
}
