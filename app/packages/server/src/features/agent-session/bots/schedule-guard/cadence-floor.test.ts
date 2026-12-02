import { describe, expect, test } from "vitest";
import { assertCadenceAllowed, evaluateCadenceFloor } from "./cadence-floor.js";
import { MINUTE_MS, ScheduleGuardError, type GuardCadence } from "./contracts.js";
import { createCadenceFloorPorts } from "./default-ports.js";

const FLOOR_MS = 15 * MINUTE_MS;
const NOW = new Date("2026-10-01T00:00:00.000Z");
const ports = createCadenceFloorPorts();

function evaluate(cadence: GuardCadence) {
  return evaluateCadenceFloor({ cadence, floorMs: FLOOR_MS, now: NOW, ports });
}

function cron(expression: string, timezone?: string): GuardCadence {
  return timezone === undefined
    ? { type: "cron", expression }
    : { type: "cron", expression, timezone };
}

describe("evaluateCadenceFloor", () => {
  test("allows one-shot schedules without a gap", () => {
    expect(evaluate({ type: "at", at: "2026-12-01T00:00:00.000Z" })).toEqual({
      status: "allowed",
      minGapMs: null,
    });
  });

  test("rejects a rolling interval below the floor and allows one at the floor", () => {
    expect(evaluate({ type: "every", everyMs: 14 * MINUTE_MS })).toEqual({
      status: "rejected",
      reason: "below-floor",
      minGapMs: 14 * MINUTE_MS,
      floorMs: FLOOR_MS,
    });
    expect(evaluate({ type: "every", everyMs: FLOOR_MS })).toEqual({
      status: "allowed",
      minGapMs: FLOOR_MS,
    });
  });

  test("rejects a cron that fires every few minutes", () => {
    expect(evaluate(cron("*/10 * * * *"))).toEqual({
      status: "rejected",
      reason: "below-floor",
      minGapMs: 10 * MINUTE_MS,
      floorMs: FLOOR_MS,
    });
  });

  test("allows a quarter-hour cron", () => {
    expect(evaluate(cron("*/15 * * * *"))).toEqual({ status: "allowed", minGapMs: FLOOR_MS });
  });

  test("measures the gap between listed times, not only steps", () => {
    expect(evaluate(cron("0,10 9 * * *"))).toMatchObject({ status: "rejected", minGapMs: 600_000 });
  });

  test("a once-a-day cron has a one-day minimum gap", () => {
    expect(evaluate(cron("0 9 * * *"))).toEqual({ status: "allowed", minGapMs: 1440 * MINUTE_MS });
  });

  test("checks the gap across midnight on consecutive days", () => {
    expect(evaluate(cron("5,55 0,23 * * *"))).toMatchObject({
      status: "rejected",
      minGapMs: 10 * MINUTE_MS,
    });
  });

  test("ignores the midnight wrap when consecutive days cannot both match", () => {
    expect(evaluate(cron("5,55 0,23 1 * *"))).toEqual({
      status: "allowed",
      minGapMs: 50 * MINUTE_MS,
    });
  });

  test("treats a monthly cron as running at most once", () => {
    expect(evaluate(cron("0 9 1 * *"))).toEqual({ status: "allowed", minGapMs: null });
  });

  test("rejects a cron whose wall-clock repeat during a DST fall-back squeezes two runs", () => {
    // 01:50 EDT and the repeated 01:00 EST are only 10 minutes apart on 2026-11-01.
    expect(evaluate(cron("0,50 1 * * *", "America/New_York"))).toMatchObject({
      status: "rejected",
      minGapMs: 10 * MINUTE_MS,
    });
    expect(evaluate(cron("0,50 1 * * *"))).toEqual({
      status: "allowed",
      minGapMs: 50 * MINUTE_MS,
    });
  });

  test("keeps a stored time zone cron that stays above the floor across DST", () => {
    expect(evaluate(cron("0 9 * * 1-5", "America/New_York"))).toMatchObject({ status: "allowed" });
  });

  test("reports an unparseable cron as unanalyzable instead of guessing", () => {
    expect(evaluate(cron("not a cron"))).toMatchObject({ status: "unanalyzable" });
  });
});

describe("assertCadenceAllowed", () => {
  test("throws a typed below-floor error with the measured gap", () => {
    try {
      assertCadenceAllowed({
        cadence: cron("*/5 * * * *"),
        floorMs: FLOOR_MS,
        now: NOW,
        ports,
      });
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(ScheduleGuardError);
      expect((error as ScheduleGuardError).code).toBe("SCHEDULE_GUARD_CADENCE_BELOW_FLOOR");
      expect((error as ScheduleGuardError).details).toEqual({
        minGapMs: 5 * MINUTE_MS,
        floorMs: FLOOR_MS,
      });
    }
  });

  test("throws a typed error for an unanalyzable cadence", () => {
    expect(() =>
      assertCadenceAllowed({ cadence: cron("nope"), floorMs: FLOOR_MS, now: NOW, ports }),
    ).toThrowError(expect.objectContaining({ code: "SCHEDULE_GUARD_CADENCE_UNANALYZABLE" }));
  });

  test("returns normally for an allowed cadence", () => {
    expect(() =>
      assertCadenceAllowed({ cadence: cron("0 * * * *"), floorMs: FLOOR_MS, now: NOW, ports }),
    ).not.toThrow();
  });
});
