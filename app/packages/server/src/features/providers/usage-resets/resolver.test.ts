import { describe, expect, test } from "vitest";
import {
  failureWindow,
  forecastRunsOut,
  MAX_RESET_AHEAD_MS,
  reconcileReset,
  SAME_WINDOW_TOLERANCE_MS,
  UsageResetResolver,
} from "./resolver.js";

const NOW = Date.UTC(2026, 11, 4, 18, 0, 0);
const MINUTE = 60_000;
const HOUR = 3_600_000;
const iso = (at: number) => new Date(at).toISOString();

function resolver(
  options: {
    usageSource?: ConstructorParameters<typeof UsageResetResolver>[0]["usageSource"];
  } = {},
) {
  let clock = NOW;
  const instance = new UsageResetResolver({ now: () => clock, ...options });
  return {
    instance,
    moveTo(at: number) {
      clock = at;
    },
  };
}

describe("reconcileReset", () => {
  test("the first reading becomes the anchor", () => {
    expect(reconcileReset(undefined, NOW + HOUR)).toEqual({
      resetsAt: NOW + HOUR,
      change: "first",
    });
  });

  test("jitter within the tolerance keeps the anchor", () => {
    const anchor = NOW + HOUR;
    for (const delta of [-SAME_WINDOW_TOLERANCE_MS, -1_000, 0, 1_000, SAME_WINDOW_TOLERANCE_MS])
      expect(reconcileReset(anchor, anchor + delta)).toEqual({ resetsAt: anchor, change: "same" });
  });

  test("a materially later end is a new window", () => {
    expect(reconcileReset(NOW + HOUR, NOW + 6 * HOUR)).toEqual({
      resetsAt: NOW + 6 * HOUR,
      change: "rollover",
    });
  });

  test("a materially earlier end is a revision, and is followed", () => {
    expect(reconcileReset(NOW + 3 * HOUR, NOW + HOUR)).toEqual({
      resetsAt: NOW + HOUR,
      change: "revised",
    });
  });
});

describe("failureWindow", () => {
  test("names the window the provider blamed", () => {
    expect(failureWindow("Claude AI usage limit reached: 5-hour limit")).toBe("five_hour");
    expect(failureWindow("You've hit your five-hour limit")).toBe("five_hour");
    expect(failureWindow("You've reached your session limit")).toBe("five_hour");
    expect(failureWindow("You've hit your weekly limit · resets Dec 9")).toBe("weekly");
    expect(failureWindow("7-day usage limit reached")).toBe("weekly");
  });

  test("says nothing when the text names no window", () => {
    expect(failureWindow("You've hit your usage limit.")).toBeUndefined();
    expect(failureWindow("")).toBeUndefined();
  });
});

describe("UsageResetResolver", () => {
  test("the failure's own time comes first", async () => {
    const { instance } = resolver();
    instance.observe("claude", [{ id: "five_hour", usedPct: 100, resetsAt: iso(NOW + 2 * HOUR) }]);
    expect(
      await instance.resolve({
        connectionId: "claude",
        failure: { message: "5-hour limit", resetsAt: NOW + HOUR },
      }),
    ).toEqual({ resetsAt: NOW + HOUR, source: "provider-error", window: "five_hour" });
  });

  test("without a time in the failure, the live window last seen on the account answers", async () => {
    const { instance } = resolver();
    instance.observe("claude", [
      { id: "five_hour", usedPct: 100, resetsAt: iso(NOW + 2 * HOUR) },
      { id: "weekly", usedPct: 40, resetsAt: iso(NOW + 72 * HOUR) },
    ]);
    expect(
      await instance.resolve({
        connectionId: "claude",
        failure: { message: "You've hit your usage limit." },
      }),
    ).toEqual({ resetsAt: NOW + 2 * HOUR, source: "live-window", window: "five_hour" });
  });

  test("the window the failure names wins over the fuller one", async () => {
    const { instance } = resolver();
    instance.observe("claude", [
      { id: "five_hour", usedPct: 100, resetsAt: iso(NOW + 2 * HOUR) },
      { id: "weekly", usedPct: 100, resetsAt: iso(NOW + 72 * HOUR) },
    ]);
    expect(
      await instance.resolve({
        connectionId: "claude",
        failure: { message: "You've hit your 5-hour limit" },
      }),
    ).toMatchObject({ resetsAt: NOW + 2 * HOUR, window: "five_hour" });
  });

  test("when it is ambiguous, the latest reset among full windows is taken", async () => {
    const { instance } = resolver();
    instance.observe("codex", [
      { id: "five_hour", usedPct: 100, resetsAt: iso(NOW + 2 * HOUR) },
      { id: "weekly", usedPct: 100, resetsAt: iso(NOW + 72 * HOUR) },
    ]);
    expect(
      await instance.resolve({ connectionId: "codex", failure: { message: "usage limit" } }),
    ).toEqual({ resetsAt: NOW + 72 * HOUR, source: "live-window", window: "weekly" });
  });

  test("with no full window, the most used one is taken", async () => {
    const { instance } = resolver();
    instance.observe("codex", [
      { id: "five_hour", usedPct: 97, resetsAt: iso(NOW + 2 * HOUR) },
      { id: "weekly", usedPct: 30, resetsAt: iso(NOW + 72 * HOUR) },
    ]);
    expect(
      await instance.resolve({ connectionId: "codex", failure: { message: "usage limit" } }),
    ).toMatchObject({ resetsAt: NOW + 2 * HOUR, window: "five_hour" });
  });

  test("live windows belong to one connection", async () => {
    const { instance } = resolver();
    instance.observe("claude-work", [
      { id: "five_hour", usedPct: 100, resetsAt: iso(NOW + 2 * HOUR) },
    ]);
    expect(await instance.resolve({ connectionId: "claude-home" })).toBeNull();
  });

  test("jitter between readings keeps the first end", async () => {
    const { instance } = resolver();
    instance.observe("claude", [{ id: "five_hour", usedPct: 99, resetsAt: iso(NOW + HOUR) }]);
    instance.observe("claude", [
      { id: "five_hour", usedPct: 100, resetsAt: iso(NOW + HOUR + 30_000) },
    ]);
    expect(await instance.resolve({ connectionId: "claude" })).toMatchObject({
      resetsAt: NOW + HOUR,
    });
  });

  test("a rollover replaces the end, and a revised earlier end is followed", async () => {
    const { instance } = resolver();
    instance.observe("claude", [{ id: "five_hour", usedPct: 100, resetsAt: iso(NOW + HOUR) }]);
    instance.observe("claude", [{ id: "five_hour", usedPct: 100, resetsAt: iso(NOW + 5 * HOUR) }]);
    expect(await instance.resolve({ connectionId: "claude" })).toMatchObject({
      resetsAt: NOW + 5 * HOUR,
    });
    instance.observe("claude", [{ id: "five_hour", usedPct: 100, resetsAt: iso(NOW + 4 * HOUR) }]);
    expect(await instance.resolve({ connectionId: "claude" })).toMatchObject({
      resetsAt: NOW + 4 * HOUR,
    });
  });

  test("a usage reading without a time keeps the end already known", async () => {
    const { instance } = resolver();
    instance.observe("claude", [{ id: "five_hour", usedPct: 80, resetsAt: iso(NOW + HOUR) }]);
    instance.observe("claude", [{ id: "five_hour", usedPct: 100, resetsAt: null }]);
    expect(await instance.resolve({ connectionId: "claude" })).toMatchObject({
      resetsAt: NOW + HOUR,
      window: "five_hour",
    });
  });

  test("a window that already ended is stale and ignored", async () => {
    const { instance, moveTo } = resolver();
    instance.observe("claude", [{ id: "five_hour", usedPct: 100, resetsAt: iso(NOW + HOUR) }]);
    moveTo(NOW + HOUR + MINUTE);
    expect(await instance.resolve({ connectionId: "claude" })).toBeNull();
  });

  test("absurd times are ignored wherever they come from", async () => {
    const { instance } = resolver({
      usageSource: async () => [
        { id: "weekly", usedPct: 100, resetsAt: iso(NOW + MAX_RESET_AHEAD_MS + HOUR) },
      ],
    });
    instance.observe("claude", [
      { id: "five_hour", usedPct: 100, resetsAt: iso(NOW + MAX_RESET_AHEAD_MS + HOUR) },
      { id: "weekly", usedPct: 100, resetsAt: "not a time" },
    ]);
    expect(
      await instance.resolve({
        connectionId: "claude",
        agentId: "agent",
        failure: { message: "usage limit", resetsAt: NOW + MAX_RESET_AHEAD_MS + HOUR },
      }),
    ).toBeNull();
    expect(
      await instance.resolve({
        connectionId: "claude",
        failure: { message: "usage limit", resetsAt: NOW - MINUTE },
      }),
    ).toBeNull();
  });

  test("the usage source's report answers last, and only for a known chat", async () => {
    const queries: unknown[] = [];
    const { instance } = resolver({
      usageSource: async (query) => {
        queries.push(query);
        return [{ id: "weekly", usedPct: 100, resetsAt: iso(NOW + 30 * HOUR) }];
      },
    });
    expect(await instance.resolve({ connectionId: "codex" })).toBeNull();
    expect(queries).toEqual([]);
    expect(await instance.resolve({ connectionId: "codex", agentId: "agent" })).toEqual({
      resetsAt: NOW + 30 * HOUR,
      source: "usage-source",
      window: "weekly",
    });
    expect(queries).toEqual([{ connectionId: "codex", agentId: "agent" }]);

    instance.observe("codex", [{ id: "five_hour", usedPct: 100, resetsAt: iso(NOW + HOUR) }]);
    expect(await instance.resolve({ connectionId: "codex", agentId: "agent" })).toMatchObject({
      source: "live-window",
    });
  });

  test("a usage source that fails is the same as one that does not know", async () => {
    const { instance } = resolver({
      usageSource: async () => {
        throw new Error("offline");
      },
    });
    expect(await instance.resolve({ connectionId: "codex", agentId: "agent" })).toBeNull();
  });
});

describe("live usage", () => {
  test("reads the fullest live window with the provider's own forecast", () => {
    const { instance } = resolver();
    instance.observe("claude", [
      { id: "five_hour", usedPct: 40, resetsAt: iso(NOW + 2 * HOUR) },
      {
        id: "weekly",
        usedPct: 70,
        resetsAt: iso(NOW + 72 * HOUR),
        runsOutAt: iso(NOW + 10 * HOUR),
      },
    ]);
    expect(instance.liveConnections()).toEqual(["claude"]);
    expect(instance.liveUsage("claude")).toEqual({
      window: "weekly",
      usedPct: 70,
      resetsAt: NOW + 72 * HOUR,
      runsOutAt: NOW + 10 * HOUR,
      observedAt: NOW,
    });
    expect(instance.liveUsage("codex")).toBeNull();
  });

  test("a window that already ended says nothing", () => {
    const { instance, moveTo } = resolver();
    instance.observe("codex", [{ id: "five_hour", usedPct: 90, resetsAt: iso(NOW + HOUR) }]);
    moveTo(NOW + HOUR + MINUTE);
    expect(instance.liveUsage("codex")).toBeNull();
  });

  test("forecasts from the window's average pace", () => {
    // Half of a five-hour window gone and 60% used: it runs out before it resets.
    const resetsAt = NOW + 150 * MINUTE;
    const runsOut = forecastRunsOut({ resetsAt, usedPct: 60, durationSeconds: 5 * 3_600 }, NOW);
    expect(runsOut).toBe(NOW + (40 / 60) * 150 * MINUTE);
    // On pace to finish under the limit: no forecast.
    expect(forecastRunsOut({ resetsAt, usedPct: 30, durationSeconds: 5 * 3_600 }, NOW)).toBeNull();
    // Too early in the window, unknown length, full or untouched: no forecast.
    expect(
      forecastRunsOut(
        { resetsAt: NOW + 5 * HOUR - 30_000, usedPct: 5, durationSeconds: 5 * 3_600 },
        NOW,
      ),
    ).toBeNull();
    expect(forecastRunsOut({ resetsAt, usedPct: 60 }, NOW)).toBeNull();
    expect(forecastRunsOut({ resetsAt, usedPct: 100, durationSeconds: 5 * 3_600 }, NOW)).toBeNull();
    expect(forecastRunsOut({ resetsAt, usedPct: 0, durationSeconds: 5 * 3_600 }, NOW)).toBeNull();
    // A provider forecast after the reset is not a forecast.
    expect(forecastRunsOut({ resetsAt, usedPct: 60, runsOutAt: resetsAt + HOUR }, NOW)).toBeNull();
  });
});

describe("monthly windows", () => {
  const DAY = 24 * HOUR;

  test("a full monthly window weeks ahead wins over a shorter window with room", async () => {
    const { instance } = resolver({
      usageSource: async () => [
        { id: "rolling", usedPct: 40, resetsAt: iso(NOW + 3 * HOUR) },
        { id: "weekly", usedPct: 60, resetsAt: iso(NOW + 3 * DAY) },
        { id: "monthly", usedPct: 100, resetsAt: iso(NOW + 25 * DAY) },
      ],
    });
    expect(
      await instance.resolve({
        connectionId: "opencode",
        agentId: "agent",
        failure: { message: "usage limit" },
      }),
    ).toEqual({ resetsAt: NOW + 25 * DAY, source: "usage-source", window: "monthly" });
  });

  test("a live monthly window, known by its length, is believed", async () => {
    const { instance } = resolver();
    instance.observe("codex", [
      { id: "primary", usedPct: 100, resetsAt: iso(NOW + 20 * DAY), durationSeconds: 30 * 86_400 },
    ]);
    expect(await instance.resolve({ connectionId: "codex" })).toMatchObject({
      resetsAt: NOW + 20 * DAY,
    });
    expect(instance.liveUsage("codex")).toMatchObject({ resetsAt: NOW + 20 * DAY });
  });

  test("the failure's own time is believed when it blames the monthly limit", async () => {
    const { instance } = resolver();
    expect(failureWindow("OpenCode Go monthly usage limit reached.")).toBe("monthly");
    expect(
      await instance.resolve({
        connectionId: "opencode",
        failure: { message: "monthly usage limit reached", resetsAt: NOW + 25 * DAY },
      }),
    ).toEqual({ resetsAt: NOW + 25 * DAY, source: "provider-error", window: "monthly" });
  });

  test("a month is still the limit, and other windows keep the shorter one", async () => {
    const { instance } = resolver();
    instance.observe("opencode", [
      { id: "monthly", usedPct: 100, resetsAt: iso(NOW + 40 * DAY) },
      { id: "weekly", usedPct: 100, resetsAt: iso(NOW + 20 * DAY) },
    ]);
    expect(await instance.resolve({ connectionId: "opencode" })).toBeNull();
    expect(
      await instance.resolve({
        connectionId: "opencode",
        failure: { message: "monthly usage limit", resetsAt: NOW + 40 * DAY },
      }),
    ).toBeNull();
  });
});
