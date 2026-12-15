/**
 * Client-side liveness policy. Pure functions so the timing rules are testable with
 * plain inputs; DaemonClient owns the timers and the transport. Nothing here changes
 * what is sent or accepted on the wire.
 */

/**
 * Stable code for "the computer is reachable in principle but did not answer in time"
 * (connect timeout, missed liveness ping). The client keeps its human-readable
 * reasons unchanged; the app maps them to this code for Recovery and diagnostics.
 */
export const HOST_UNRESPONSIVE_CODE = "HOST_UNRESPONSIVE";

const HOST_UNRESPONSIVE_REASON =
  /^(connection timed out|connection verification timed out|liveness check timed out|ping timed out|timeout waiting for message)/i;

/** True when a client disconnect reason is a connect or liveness timeout. */
export function isHostUnresponsiveReason(reason: unknown): boolean {
  return typeof reason === "string" && HOST_UNRESPONSIVE_REASON.test(reason.trim());
}

/** Foreground verification deadline: the first ping is prompt, later ones allow a slow host. */
export const VERIFICATION_PING_TIMEOUT_MS = 3_000;
/** Extra pings allowed while the host keeps showing signs of life. */
export const VERIFICATION_TOLERATED_MISSES = 2;
/** A pong this recent counts as proof the host was alive before the missed ping. */
export const LIVENESS_GRACE_WINDOW_MS = 10_000;

/** Deadline for the ping after `misses` tolerated misses: 3s, 6s, 9s. */
export function verificationPingTimeoutMs(misses: number): number {
  return VERIFICATION_PING_TIMEOUT_MS * (1 + Math.max(0, misses));
}

export type MissedPingDecision = "tolerate" | "drop";

/**
 * Decides what to do when a verification ping missed its deadline. A host that has
 * shown life (a frame arrived after the ping was sent, or it answered a ping inside
 * the grace window) is given a bounded number of longer retries. A host with no sign
 * of life, or one that already missed its allowance, is dropped at once.
 */
export function decideMissedPing(input: {
  timedOut: boolean;
  sawFrameSincePing: boolean;
  lastPongAgeMs: number | null;
  misses: number;
}): MissedPingDecision {
  if (!input.timedOut) return "drop";
  if (input.misses >= VERIFICATION_TOLERATED_MISSES) return "drop";
  const recentPong =
    input.lastPongAgeMs !== null && input.lastPongAgeMs <= LIVENESS_GRACE_WINDOW_MS;
  return input.sawFrameSincePing || recentPong ? "tolerate" : "drop";
}

/**
 * The relay runs on an on-demand machine. While it cold-starts, its edge proxy answers new
 * WebSocket upgrades with 502, 503 or 504 (or resets them) for a few seconds. That is "reachable
 * but not ready", so retries stay short instead of escalating the normal backoff.
 */
export const RELAY_WAKING_WINDOW_MS = 90_000;
export const RELAY_WAKING_MIN_DELAY_MS = 1_000;
export const RELAY_WAKING_MAX_DELAY_MS = 3_000;

/**
 * True for a refused upgrade that reads as a waking relay. Matches `ws` ("Unexpected server
 * response: 503"), React Native ("HTTP error 503", "was '503 Service Unavailable'") and the
 * status text itself. A 429 never matches: it is a quota and keeps its own long backoff.
 */
export function isRelayWakingReason(reason: string | null | undefined): boolean {
  return (
    typeof reason === "string" &&
    /unexpected server response:\s*50[234]\b|http error 50[234]\b|status(?: code)? 50[234]\b|\b50[234] (?:bad gateway|service unavailable|gateway time-?out)|bad gateway|service unavailable|gateway time-?out/i.test(
      reason,
    )
  );
}

/** True for the generic close/error text that carries no cause of its own. */
export function isBareTransportCloseReason(reason: string | null | undefined): boolean {
  return (
    typeof reason === "string" &&
    /^transport (?:closed|error)(?: \(code \d+\))?$/i.test(reason.trim())
  );
}

/**
 * The retry delay while a relay is waking, jittered in
 * [{@link RELAY_WAKING_MIN_DELAY_MS}, {@link RELAY_WAKING_MAX_DELAY_MS}]; null once the
 * {@link RELAY_WAKING_WINDOW_MS} measured from the first waking failure has passed.
 */
export function resolveRelayWakingDelayMs(input: {
  firstFailureAtMs: number;
  nowMs: number;
  random: () => number;
}): number | null {
  if (input.nowMs - input.firstFailureAtMs >= RELAY_WAKING_WINDOW_MS) return null;
  const unit = Math.min(1, Math.max(0, input.random()));
  return Math.round(
    RELAY_WAKING_MIN_DELAY_MS + (RELAY_WAKING_MAX_DELAY_MS - RELAY_WAKING_MIN_DELAY_MS) * unit,
  );
}
