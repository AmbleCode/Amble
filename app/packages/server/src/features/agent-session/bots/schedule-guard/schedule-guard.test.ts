import { describe, expect, test } from "vitest";
import { resolveScheduleGuardConfig } from "./config.js";
import { DEFAULT_SCHEDULE_GUARD_CONFIG, MINUTE_MS, ScheduleGuardError } from "./contracts.js";
import {
  assertEnabledCapAllowed,
  countEnabledSchedules,
  evaluateEnabledCap,
} from "./enabled-cap.js";
import {
  INITIAL_FAILURE_STREAK,
  parseFailureStreakState,
  recordRunOutcome,
  resetFailureStreak,
  type FailureStreakState,
} from "./failure-fatigue.js";
import { resolveMissedWindow } from "./missed-window.js";
import {
  assessSweeperHealth,
  beatSweeper,
  type SweeperHeartbeatRecord,
  type SweeperHeartbeatStore,
} from "./sweeper-heartbeat.js";

describe("resolveScheduleGuardConfig", () => {
  test("defaults to a 15 minute floor, 20 schedules and 10 failures", () => {
    expect(resolveScheduleGuardConfig()).toMatchObject({
      minIntervalMs: 15 * MINUTE_MS,
      maxEnabledPerOwner: 20,
      failurePauseThreshold: 10,
    });
  });

  test("applies overrides and rejects values that would disable a guard", () => {
    expect(resolveScheduleGuardConfig({ maxEnabledPerOwner: 5 }).maxEnabledPerOwner).toBe(5);
    expect(() => resolveScheduleGuardConfig({ minIntervalMs: 0 })).toThrowError(
      expect.objectContaining({ code: "SCHEDULE_GUARD_CONFIG_INVALID" }),
    );
    expect(() => resolveScheduleGuardConfig({ failurePauseThreshold: 1.5 })).toThrow(
      ScheduleGuardError,
    );
  });
});

describe("enabled cap", () => {
  test("allows up to the limit and rejects the next one", () => {
    expect(evaluateEnabledCap({ otherEnabledCount: 19, limit: 20 })).toEqual({
      status: "allowed",
      remaining: 0,
    });
    expect(evaluateEnabledCap({ otherEnabledCount: 20, limit: 20 })).toEqual({
      status: "rejected",
      reason: "cap-reached",
      limit: 20,
      enabledCount: 20,
    });
  });

  test("assert throws a typed error", () => {
    expect(() => assertEnabledCapAllowed({ otherEnabledCount: 20, limit: 20 })).toThrowError(
      expect.objectContaining({ code: "SCHEDULE_GUARD_ENABLED_CAP_REACHED" }),
    );
  });

  test("counts only active owned Chords schedules and excludes the one being edited", () => {
    const schedules = [
      { id: "a", status: "active", owner: "me" },
      { id: "b", status: "paused", owner: "me" },
      { id: "c", status: "active", owner: "other" },
      { id: "d", status: "active", owner: "me" },
      { id: "e", status: "completed", owner: "me" },
    ];
    const isOwnedChordsSchedule = (schedule: { owner: string }) => schedule.owner === "me";
    expect(countEnabledSchedules({ schedules, isOwnedChordsSchedule })).toBe(2);
    expect(
      countEnabledSchedules({ schedules, isOwnedChordsSchedule, excludeScheduleId: "a" }),
    ).toBe(1);
  });
});

describe("failure fatigue", () => {
  function runFailures(count: number, start: FailureStreakState = INITIAL_FAILURE_STREAK) {
    const decisions: string[] = [];
    let state = start;
    for (let index = 0; index < count; index += 1) {
      const result = recordRunOutcome({ state, outcome: "failed", pauseThreshold: 10 });
      state = result.state;
      decisions.push(result.decision.action);
    }
    return { state, decisions };
  }

  test("notifies once on the first failure, stays quiet, then auto-pauses at ten", () => {
    const { decisions, state } = runFailures(10);
    expect(decisions).toEqual([
      "notify-first-failure",
      "none",
      "none",
      "none",
      "none",
      "none",
      "none",
      "none",
      "none",
      "auto-pause",
    ]);
    expect(state.consecutiveFailures).toBe(10);
  });

  test("a success resets so the next failure notifies again", () => {
    const afterFailures = runFailures(4).state;
    const success = recordRunOutcome({
      state: afterFailures,
      outcome: "succeeded",
      pauseThreshold: 10,
    });
    expect(success).toEqual({ state: INITIAL_FAILURE_STREAK, decision: { action: "none" } });
    expect(runFailures(1, success.state).decisions).toEqual(["notify-first-failure"]);
  });

  test("re-enabling resets the count", () => {
    const paused = runFailures(10).state;
    expect(resetFailureStreak()).toEqual({ consecutiveFailures: 0 });
    expect(runFailures(1, resetFailureStreak()).decisions).toEqual(["notify-first-failure"]);
    expect(paused.consecutiveFailures).toBe(10);
  });

  test("keeps asking for a pause past the threshold so a failed pause is retried", () => {
    const eleventh = recordRunOutcome({
      state: runFailures(10).state,
      outcome: "failed",
      pauseThreshold: 10,
    });
    expect(eleventh.decision).toEqual({ action: "auto-pause", consecutiveFailures: 11 });
  });

  test("a threshold of one pauses immediately instead of notifying", () => {
    expect(
      recordRunOutcome({ state: INITIAL_FAILURE_STREAK, outcome: "failed", pauseThreshold: 1 })
        .decision,
    ).toEqual({ action: "auto-pause", consecutiveFailures: 1 });
  });

  test("parses persisted state and fails loudly on malformed state", () => {
    expect(parseFailureStreakState(undefined)).toEqual(INITIAL_FAILURE_STREAK);
    expect(parseFailureStreakState({ consecutiveFailures: 3 })).toEqual({ consecutiveFailures: 3 });
    expect(() => parseFailureStreakState({ consecutiveFailures: -1 })).toThrowError(
      expect.objectContaining({ code: "SCHEDULE_GUARD_STATE_INVALID" }),
    );
    expect(() => parseFailureStreakState("x")).toThrow(ScheduleGuardError);
  });
});

describe("missed windows", () => {
  const dueAt = new Date("2026-11-02T09:00:00.000Z");
  const cadence = { type: "cron", expression: "0 9 * * *" } as const;
  const nextDay = new Date("2026-11-03T09:00:00.000Z");
  const computeNextRunAt = () => nextDay;

  test("runs a due window inside the tolerance", () => {
    expect(
      resolveMissedWindow({
        dueAt,
        now: new Date(dueAt.getTime() + 5 * MINUTE_MS),
        toleranceMs: 5 * MINUTE_MS,
        cadence,
        computeNextRunAt,
      }),
    ).toEqual({ status: "on-time" });
  });

  test("skips a stale window and advances to the next slot without replay", () => {
    const now = new Date("2026-11-02T20:00:00.000Z");
    expect(
      resolveMissedWindow({ dueAt, now, toleranceMs: 5 * MINUTE_MS, cadence, computeNextRunAt }),
    ).toEqual({ status: "skipped", missedBy: now.getTime() - dueAt.getTime(), nextRunAt: nextDay });
  });

  test("advances from now, not from the missed slot", () => {
    const now = new Date("2026-11-02T20:00:00.000Z");
    let after: Date | null = null;
    resolveMissedWindow({
      dueAt,
      now,
      toleranceMs: 1,
      cadence,
      computeNextRunAt(_cadence, from) {
        after = from;
        return nextDay;
      },
    });
    expect(after).toEqual(now);
  });

  test("a missed one-shot has no successor", () => {
    expect(
      resolveMissedWindow({
        dueAt,
        now: new Date("2026-11-03T00:00:00.000Z"),
        toleranceMs: 5 * MINUTE_MS,
        cadence: { type: "at", at: dueAt.toISOString() },
        computeNextRunAt,
      }),
    ).toMatchObject({ status: "skipped", nextRunAt: null });
  });
});

describe("sweeper heartbeat", () => {
  const now = new Date("2026-11-02T12:00:00.000Z");
  const staleAfterMs = DEFAULT_SCHEDULE_GUARD_CONFIG.sweeperStaleAfterMs;

  function record(ageMs: number): SweeperHeartbeatRecord {
    return { lastSweepAt: new Date(now.getTime() - ageMs).toISOString(), sweepCount: 7 };
  }

  test("is idle when no schedule is enabled, even without a heartbeat", () => {
    expect(
      assessSweeperHealth({ record: null, now, enabledScheduleCount: 0, staleAfterMs }),
    ).toEqual({ status: "idle" });
  });

  test("warns when schedules are enabled but the sweeper never beat", () => {
    expect(
      assessSweeperHealth({ record: null, now, enabledScheduleCount: 2, staleAfterMs }),
    ).toEqual({ status: "stalled", lastSweepAt: null, ageMs: null });
  });

  test("is healthy for a fresh beat and stalled for an old one", () => {
    expect(
      assessSweeperHealth({ record: record(60_000), now, enabledScheduleCount: 1, staleAfterMs }),
    ).toMatchObject({ status: "healthy", ageMs: 60_000 });
    expect(
      assessSweeperHealth({
        record: record(staleAfterMs + 1),
        now,
        enabledScheduleCount: 1,
        staleAfterMs,
      }),
    ).toMatchObject({ status: "stalled", ageMs: staleAfterMs + 1 });
  });

  test("fails loudly on an unreadable stored time", () => {
    expect(() =>
      assessSweeperHealth({
        record: { lastSweepAt: "garbage", sweepCount: 1 },
        now,
        enabledScheduleCount: 1,
        staleAfterMs,
      }),
    ).toThrow(ScheduleGuardError);
  });

  test("beat increments the count and persists it", async () => {
    let stored: SweeperHeartbeatRecord | null = record(10 * MINUTE_MS);
    const store: SweeperHeartbeatStore = {
      load: async () => stored,
      save: async (next) => {
        stored = next;
      },
    };
    const result = await beatSweeper({ store, now });
    expect(result).toEqual({
      status: "saved",
      record: { lastSweepAt: now.toISOString(), sweepCount: 8 },
    });
    expect(stored).toEqual({ lastSweepAt: now.toISOString(), sweepCount: 8 });
  });

  test("a failing store is reported, not thrown", async () => {
    const store: SweeperHeartbeatStore = {
      load: async () => null,
      save: async () => {
        throw new Error("disk full");
      },
    };
    const result = await beatSweeper({ store, now });
    expect(result.status).toBe("failed");
  });
});
