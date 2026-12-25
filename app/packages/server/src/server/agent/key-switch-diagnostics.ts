/** Failures described by a fixed text; the matched message itself is never logged. */
const KNOWN_FAILURES: readonly (readonly [RegExp, string])[] = [
  [
    /failed to load configuration: Model provider .* not found/u,
    "failed to load configuration: Model provider [redacted] not found",
  ],
  [/failed to load configuration/u, "failed to load configuration (details redacted)"],
  [/timeout|timed out/iu, "Provider session request timed out (details redacted)"],
  [
    /connection (?:lost|closed)|app.server.*(?:exited|closed)/iu,
    "Provider session connection closed (details redacted)",
  ],
  [/^Invalid providerOptions for /u, "Provider settings were not accepted (details redacted)"],
  [/\bENOENT\b|command not found/u, "Provider program was not found (details redacted)"],
  [/\bENOMEM\b|out of memory/iu, "The computer ran out of memory (details redacted)"],
  [
    /unauthori[sz]ed|authentication|not (?:logged|signed) in|please (?:log|sign) in/iu,
    "Provider sign-in was rejected (details redacted)",
  ],
  [
    /model\b.*(?:not found|not available|not supported|unsupported|does not exist)/iu,
    "Provider model is not available (details redacted)",
  ],
];

/** Codes Amble itself puts at the start of a message, such as AMBLE_ROUTING_MODE_UNMAPPED. */
const HOST_CODE = /^((?:AMBLE|AGENT)_[A-Z]+(?:_[A-Z]+){0,6})(?=:|$)/u;

// Provider errors can echo configuration, headers or credentials. Log only known
// failure descriptions, Amble's own codes and numeric RPC codes, never arbitrary payloads or stacks.
export function keySwitchErrorDiagnostic(error: unknown): {
  errorMessage: string;
  rpcCode?: number;
  reasonCode?: string;
} {
  let errorMessage = "Provider session failed (error details redacted)";
  let rpcCode: number | undefined;
  let reasonCode: string | undefined;
  let current = error;
  for (let depth = 0; depth < 8 && current instanceof Error; depth += 1) {
    if ("code" in current && typeof current.code === "number" && Number.isFinite(current.code)) {
      rpcCode = current.code;
    }
    const { message } = current;
    errorMessage = KNOWN_FAILURES.find(([pattern]) => pattern.test(message))?.[1] ?? errorMessage;
    reasonCode = HOST_CODE.exec(message)?.[1] ?? reasonCode;
    current = current.cause;
  }
  return {
    errorMessage,
    ...(rpcCode !== undefined ? { rpcCode } : {}),
    ...(reasonCode !== undefined ? { reasonCode } : {}),
  };
}

const SETTLE_MS = 3_000;
const POLL_MS = 50;
/** The most one check may use of the wait, however long the host was frozen during it. */
const MAX_COUNTED_MS = 250;

/**
 * Automatic key failover runs while the failed turn is still winding down, so the provider can
 * briefly report itself busy because of that very turn. Wait a short bounded time for it to settle.
 * Returns true if the runtime is still busy at the deadline (genuinely busy work stays declined).
 * A frozen host gives the turn no time to wind down either, so a freeze does not use up the wait.
 */
export async function stillBusyAfterSettling(
  safety: (() => Promise<"safe" | "busy" | "unknown">) | undefined,
  assertCurrent: () => void,
): Promise<boolean> {
  let waited = 0;
  while (true) {
    const checkedAt = Date.now();
    if ((await safety?.()) !== "busy") break;
    if (waited >= SETTLE_MS) return true;
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    waited += Math.min(Math.max(Date.now() - checkedAt, POLL_MS), MAX_COUNTED_MS);
    assertCurrent();
  }
  return false;
}
