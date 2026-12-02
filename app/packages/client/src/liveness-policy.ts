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
 * A connection must stay up this long before it earns a fresh backoff. Without it a
 * link that connects and drops again (a host that accepts the socket then fails the
 * handshake, a flapping network) restarts at the base delay every cycle and retries
 * for ever at that rate.
 */
export const STABLE_CONNECTION_MS = 30_000;

/**
 * Retry ceiling for a relayed connection. Every attempt costs the hosted relay a
 * request and an object wake-up, and a client whose host stays offline would otherwise
 * retry every 15-30s for as long as it is installed. Early retries are unchanged
 * (1.5s doubling), so a host that is only briefly offline still reconnects promptly;
 * only a long outage settles to this ceiling. Direct and LAN links keep the shorter one.
 */
export const RELAY_RECONNECT_MAX_DELAY_MS = 5 * 60_000;

/**
 * The backoff attempt to use after a connection ends. A connection that lasted
 * {@link STABLE_CONNECTION_MS} resets it; a short-lived one keeps the escalated attempt.
 * `connectedForMs` is null when the client never reached a connected state.
 */
export function resolveReconnectAttempt(input: {
  attempt: number;
  connectedForMs: number | null;
}): number {
  if (input.connectedForMs !== null && input.connectedForMs >= STABLE_CONNECTION_MS) return 0;
  return input.attempt;
}

/** Retries spread over [50%, 100%] of the backoff so many clients do not retry in lockstep. */
export const RECONNECT_JITTER_FLOOR = 0.5;

/**
 * Backoff with jitter. The first attempt after a clean disconnect keeps its exact
 * base delay; only later attempts are spread. Jitter never lengthens the delay, and
 * a relay quota window (which parks reconnects) is never shortened below its remainder.
 */
export function resolveJitteredReconnectDelayMs(input: {
  attempt: number;
  baseDelayMs: number;
  maxDelayMs: number;
  quotaRemainingMs: number;
  random: () => number;
}): number {
  const backoff = Math.min(input.baseDelayMs * 2 ** input.attempt, input.maxDelayMs);
  const unit = Math.min(1, Math.max(0, input.random()));
  const jittered =
    input.attempt <= 0
      ? backoff
      : backoff * (RECONNECT_JITTER_FLOOR + (1 - RECONNECT_JITTER_FLOOR) * unit);
  return Math.max(Math.round(jittered), Math.max(0, input.quotaRemainingMs));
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
