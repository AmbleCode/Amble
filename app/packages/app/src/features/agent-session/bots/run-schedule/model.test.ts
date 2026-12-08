import { describe, expect, test } from "vitest";
import type { BotRunScheduleSettings } from "@getpaseo/protocol/bots";
import { DEFAULT_RUN_SCHEDULE, runScheduleProblem, runScheduleSummary } from "./model";
import { createBotRunSchedules } from "./store";
import { resolveBotRunSchedule, saveBotRunSchedule, type RunScheduleHost } from "./sync";

const cron = (expression: string) => ({ type: "cron" as const, expression, timezone: "UTC" });

describe("a Bot's run schedule", () => {
  test("is every hour by default", () => {
    expect(DEFAULT_RUN_SCHEDULE).toEqual({ type: "hourly" });
    expect(runScheduleSummary(DEFAULT_RUN_SCHEDULE)).toBe("Every hour");
  });

  test.each(["0 9 * * *", "*/15 * * * *", "0,30 8-18 * * 1-5", "50 9 * * *", "55 8,12 * * *"])(
    "accepts %s",
    (expression) => {
      expect(runScheduleProblem(cron(expression))).toBeNull();
    },
  );

  test.each(["* * * * *", "*/10 * * * *", "0,10 9 * * *", "5,55 * * * *", "0,50 9,10 * * *"])(
    "refuses %s, which can run more often than every 15 minutes",
    (expression) => {
      expect(runScheduleProblem(cron(expression))).toBe(
        "Bots can run at most once every 15 minutes.",
      );
    },
  );

  test("refuses text that is not a cron expression", () => {
    expect(runScheduleProblem(cron("every morning"))).not.toBeNull();
  });

  test("says the time zone of a custom schedule", () => {
    expect(
      runScheduleSummary({ type: "cron", expression: "0 7 * * *", timezone: "Europe/Kyiv" }),
    ).toBe("Daily at 07:00 Europe/Kyiv");
    expect(runScheduleSummary({ type: "off" })).toBe("Off");
  });
});

function device() {
  const saved = new Map<string, string>();
  const local = createBotRunSchedules({
    getItem: async (key) => saved.get(key) ?? null,
    setItem: async (key, value) => void saved.set(key, value),
  });
  return { saved, local };
}
function computer() {
  const rows = new Map<string, BotRunScheduleSettings>();
  const state = { online: true };
  const host: RunScheduleHost = {
    read: async (dotId) => {
      if (!state.online) throw new Error("offline");
      return rows.get(dotId) ?? null;
    },
    write: async (dotId, next) => {
      if (!state.online) throw new Error("offline");
      if (next.updatedAt >= (rows.get(dotId)?.updatedAt ?? 0)) rows.set(dotId, next);
    },
  };
  return { rows, state, host };
}
const dotId = "researcher";

describe("a Bot's run schedule on several devices", () => {
  test("another device gets the saved Off, not the hourly default", async () => {
    const shared = computer();
    const first = device();
    await saveBotRunSchedule({
      dotId,
      runSchedule: { type: "off" },
      local: first.local,
      hosts: [shared.host],
    });
    await expect(
      resolveBotRunSchedule({ dotId, local: device().local, host: shared.host }),
    ).resolves.toEqual({ type: "off" });
  });

  test("a choice made while the computer was away reaches it at the next chat", async () => {
    const shared = computer();
    const first = device();
    shared.state.online = false;
    await saveBotRunSchedule({
      dotId,
      runSchedule: { type: "off" },
      local: first.local,
      hosts: [shared.host],
    });
    shared.state.online = true;
    await expect(
      resolveBotRunSchedule({ dotId, local: first.local, host: shared.host }),
    ).resolves.toEqual({ type: "off" });
    expect(shared.rows.get(dotId)?.runSchedule).toEqual({ type: "off" });
  });

  test("the newer choice wins over an older copy on this device", async () => {
    const shared = computer();
    const here = device();
    await here.local.choose(dotId, { type: "hourly" }, 10);
    shared.rows.set(dotId, { runSchedule: { type: "off" }, updatedAt: 20 });
    await expect(
      resolveBotRunSchedule({ dotId, local: here.local, host: shared.host }),
    ).resolves.toEqual({ type: "off" });
    await expect(here.local.load(dotId)).resolves.toMatchObject({ updatedAt: 20 });
    // A later choice here is dated after the copy it replaces, even with a slow clock.
    await expect(here.local.choose(dotId, { type: "hourly" }, 5)).resolves.toMatchObject({
      updatedAt: 21,
    });
  });

  test("nothing is assumed when the computer or the saved copy cannot be read", async () => {
    const shared = computer();
    shared.state.online = false;
    const here = device();
    await expect(
      resolveBotRunSchedule({ dotId, local: here.local, host: shared.host }),
    ).rejects.toThrow("offline");
    shared.state.online = true;
    await here.local.choose(dotId, { type: "off" });
    for (const key of here.saved.keys()) here.saved.set(key, "{");
    await expect(
      resolveBotRunSchedule({ dotId, local: here.local, host: shared.host }),
    ).rejects.toThrow();
  });

  test("a Bot nobody chose for runs every hour", async () => {
    await expect(
      resolveBotRunSchedule({ dotId, local: device().local, host: computer().host }),
    ).resolves.toEqual({ type: "hourly" });
  });
});
