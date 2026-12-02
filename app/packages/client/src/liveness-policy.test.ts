import { expect, test } from "vitest";
import {
  HOST_UNRESPONSIVE_CODE,
  LIVENESS_GRACE_WINDOW_MS,
  RELAY_RECONNECT_MAX_DELAY_MS,
  STABLE_CONNECTION_MS,
  decideMissedPing,
  isHostUnresponsiveReason,
  resolveJitteredReconnectDelayMs,
  resolveReconnectAttempt,
  verificationPingTimeoutMs,
} from "./liveness-policy";

test("connect and liveness timeouts map to the unresponsive code; other failures do not", () => {
  expect(HOST_UNRESPONSIVE_CODE).toBe("HOST_UNRESPONSIVE");
  for (const reason of [
    "Connection timed out",
    "Liveness check timed out (15000ms)",
    "Connection verification timed out (3000ms)",
    "Timeout waiting for message (3000ms)",
  ]) {
    expect(isHostUnresponsiveReason(reason)).toBe(true);
  }
  for (const reason of ["Unexpected server response: 429", "OWNER_ACCOUNT_DENIED", "", null]) {
    expect(isHostUnresponsiveReason(reason)).toBe(false);
  }
});

test("verification deadlines grow with each tolerated miss", () => {
  expect([0, 1, 2].map(verificationPingTimeoutMs)).toEqual([3_000, 6_000, 9_000]);
});

test("a missed ping is tolerated only with recent proof of life and a remaining allowance", () => {
  const base = { timedOut: true, sawFrameSincePing: false, lastPongAgeMs: null, misses: 0 };
  expect(decideMissedPing(base)).toBe("drop");
  expect(decideMissedPing({ ...base, sawFrameSincePing: true })).toBe("tolerate");
  expect(decideMissedPing({ ...base, lastPongAgeMs: LIVENESS_GRACE_WINDOW_MS })).toBe("tolerate");
  expect(decideMissedPing({ ...base, lastPongAgeMs: LIVENESS_GRACE_WINDOW_MS + 1 })).toBe("drop");
  expect(decideMissedPing({ ...base, sawFrameSincePing: true, misses: 2 })).toBe("drop");
  expect(decideMissedPing({ ...base, sawFrameSincePing: true, timedOut: false })).toBe("drop");
});

test("reconnect jitter stays within [50%, 100%] of the backoff and spares the first attempt", () => {
  const input = { baseDelayMs: 1_500, maxDelayMs: 30_000, quotaRemainingMs: 0 };
  expect(resolveJitteredReconnectDelayMs({ ...input, attempt: 0, random: () => 0 })).toBe(1_500);
  expect(resolveJitteredReconnectDelayMs({ ...input, attempt: 0, random: () => 1 })).toBe(1_500);
  expect(resolveJitteredReconnectDelayMs({ ...input, attempt: 2, random: () => 0 })).toBe(3_000);
  expect(resolveJitteredReconnectDelayMs({ ...input, attempt: 2, random: () => 1 })).toBe(6_000);
  expect(resolveJitteredReconnectDelayMs({ ...input, attempt: 20, random: () => 0.5 })).toBe(
    22_500,
  );
  // An out-of-range random source cannot push the delay outside the bounds.
  expect(resolveJitteredReconnectDelayMs({ ...input, attempt: 2, random: () => 5 })).toBe(6_000);
  expect(resolveJitteredReconnectDelayMs({ ...input, attempt: 2, random: () => -5 })).toBe(3_000);
});

test("a relay quota window still parks reconnects regardless of jitter", () => {
  expect(
    resolveJitteredReconnectDelayMs({
      attempt: 3,
      baseDelayMs: 1_500,
      maxDelayMs: 30_000,
      quotaRemainingMs: 12 * 60_000,
      random: () => 0,
    }),
  ).toBe(12 * 60_000);
});

test("a connection earns a fresh backoff only after it has stayed up long enough", () => {
  expect(resolveReconnectAttempt({ attempt: 4, connectedForMs: STABLE_CONNECTION_MS })).toBe(0);
  expect(resolveReconnectAttempt({ attempt: 4, connectedForMs: STABLE_CONNECTION_MS + 1 })).toBe(0);
  // A link that drops soon after connecting keeps its escalated attempt.
  expect(resolveReconnectAttempt({ attempt: 4, connectedForMs: STABLE_CONNECTION_MS - 1 })).toBe(4);
  expect(resolveReconnectAttempt({ attempt: 4, connectedForMs: 0 })).toBe(4);
  // Never having connected leaves the attempt untouched.
  expect(resolveReconnectAttempt({ attempt: 4, connectedForMs: null })).toBe(4);
});

test("the relay retry ceiling is reached only after a long outage", () => {
  const input = {
    baseDelayMs: 1_500,
    maxDelayMs: RELAY_RECONNECT_MAX_DELAY_MS,
    quotaRemainingMs: 0,
    random: () => 1,
  };
  const delays = [0, 1, 2, 3, 4, 5, 6, 7, 8, 30].map((attempt) =>
    resolveJitteredReconnectDelayMs({ ...input, attempt }),
  );
  expect(delays).toEqual([
    1_500, 3_000, 6_000, 12_000, 24_000, 48_000, 96_000, 192_000, 300_000, 300_000,
  ]);
});
