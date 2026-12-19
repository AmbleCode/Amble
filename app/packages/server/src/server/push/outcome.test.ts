// Adapted from Hermes Conduit notifier tests/test_cron_push_outcomes.py (MIT),
// github.com/kaishi00/hermes-conduit-notifier at e3a0af4, Copyright (c) 2026 Hermes Conduit.
// Changed for Amble.
// No Conduit Python code is copied; the cases are rewritten against Amble's TypeScript.
import { describe, expect, test } from "vitest";
import { combinePushDeviceOutcomes, PUSH_OUTCOME_STALE_MS } from "./outcome.js";

describe("schedule push outcome combination", () => {
  test.each([
    [
      { a: { outcome: "failed", reason: "unreachable" }, b: { outcome: "delivered" } },
      { outcome: "delivered" },
    ],
    [
      {
        a: { outcome: "pending", at: new Date(100_000).toISOString() },
        b: { outcome: "failed", reason: "unreachable" },
      },
      { outcome: "pending" },
    ],
    [
      {
        a: { outcome: "uncertain", reason: "timed_out" },
        b: { outcome: "failed", reason: "unreachable" },
      },
      { outcome: "uncertain", reason: "timed_out" },
    ],
    [
      {
        a: { outcome: "muted", reason: "device_preferences" },
        b: { outcome: "failed", reason: "http:429" },
      },
      { outcome: "muted", reason: "device_preferences" },
    ],
    [
      {
        a: { outcome: "failed", reason: "http:429" },
        b: { outcome: "failed", reason: "unreachable" },
      },
      { outcome: "failed", reason: "http:429" },
    ],
  ] as const)(
    "combines devices so a failure means none got it or may have (%o)",
    (devices, expected) => {
      expect(combinePushDeviceOutcomes(devices, 101_000)).toMatchObject(expected);
    },
  );

  test("a device left pending by a dead process is uncertain", () => {
    const devices = { a: { outcome: "pending" as const, at: new Date(100_000).toISOString() } };
    expect(combinePushDeviceOutcomes(devices, 100_000 + PUSH_OUTCOME_STALE_MS - 1).outcome).toBe(
      "pending",
    );
    expect(combinePushDeviceOutcomes(devices, 100_000 + PUSH_OUTCOME_STALE_MS + 1)).toEqual({
      outcome: "uncertain",
      reason: "host_stopped",
    });
  });

  test("a device with an unreadable time still reads as uncertain, not a crash", () => {
    const devices = { a: { outcome: "pending" as const, at: "soon" } };
    expect(combinePushDeviceOutcomes(devices, 1_000_000).outcome).toBe("uncertain");
  });

  test("no devices reads as pending, not delivered", () => {
    expect(combinePushDeviceOutcomes({})).toEqual({ outcome: "pending" });
  });
});
