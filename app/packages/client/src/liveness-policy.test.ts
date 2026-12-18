import { expect, test } from "vitest";
import {
  HOST_UNRESPONSIVE_CODE,
  LIVENESS_GRACE_WINDOW_MS,
  decideMissedPing,
  isHostUnresponsiveReason,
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
