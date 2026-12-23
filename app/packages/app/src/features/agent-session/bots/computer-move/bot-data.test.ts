import type { ScheduleSummary } from "@getpaseo/protocol/schedule/types";
import { describe, expect, test } from "vitest";
import { planBotMove, runBotMove, type BotMoveMemory, type BotMovePorts } from "./bot-data";

const hourly = { type: "cron" as const, expression: "7 * * * *" };
const daily = { type: "cron" as const, expression: "0 9 * * *" };
const schedule = (id: string, patch: Partial<ScheduleSummary> = {}) =>
  ({
    id,
    name: "Report",
    prompt: `prompt ${id}`,
    cadence: daily,
    status: "active",
    target: { type: "agent", agentId: "old" },
    maxRuns: null,
    ...patch,
  }) as ScheduleSummary;
const memory = (id: string, patch: Partial<BotMoveMemory> = {}): BotMoveMemory => ({
  id,
  title: id,
  text: `${id} text`,
  enabled: true,
  deleted: false,
  origin: { dotId: "writer" },
  ...patch,
});
const plan = (patch: Partial<Parameters<typeof planBotMove>[0]> = {}) =>
  planBotMove({
    dotId: "writer",
    sourceAgents: new Set(["old"]),
    sourceSchedules: [],
    sourceMemories: [],
    targetMemories: [],
    redact: (text) => text.replace("sk-secret", "[redacted]"),
    ...patch,
  });

function ports(fail: Partial<Record<keyof BotMovePorts, boolean>> = {}) {
  const calls: string[] = [];
  const act = async (name: keyof BotMovePorts, detail: string) => {
    calls.push(`${name} ${detail}`);
    if (fail[name]) throw new Error(name);
  };
  const value: BotMovePorts = {
    pause: (id) => act("pause", id),
    resume: (id) => act("resume", id),
    create: async (row) => {
      await act("create", row.id);
      return { ...row, id: `new-${row.id}`, target: { type: "agent", agentId: "new" } };
    },
    setCadence: (id) => act("setCadence", id),
    saveMemory: (row) => act("saveMemory", row.id),
  };
  return { calls, value };
}

describe("planning a move", () => {
  test("takes only this Bot's active schedules and leaves the ones tied to the old computer", () => {
    const found = plan({
      sourceSchedules: [
        schedule("a"),
        schedule("other-bot", { target: { type: "agent", agentId: "someone" } }),
        schedule("paused", { status: "paused" }),
        schedule("counted", { maxRuns: 3 }),
        schedule("chained", { contextFrom: "a" }),
        schedule("interval", { cadence: { type: "every", everyMs: 60_000 } }),
        schedule("song-responsibility-x"),
      ],
    });
    expect(found.schedules.map((row) => row.id)).toEqual(["a"]);
    expect(found.staying).toBe(4);
  });

  test("copies new memories only, redacted, and never revives one removed over there", () => {
    const found = plan({
      sourceMemories: [
        memory("keep", { text: "key sk-secret" }),
        memory("gone", { deleted: true }),
        memory("theirs", { origin: { dotId: "other" } }),
        memory("same-text"),
        memory("removed-there"),
      ],
      targetMemories: [
        memory("another-id", { title: "same-text", text: "same-text text" }),
        memory("removed-there", { deleted: true }),
      ],
    });
    expect(found.memories.map((row) => [row.id, row.text])).toEqual([["keep", "key [redacted]"]]);
  });
});

describe("running a move", () => {
  test("pauses before creating, so nothing runs on both", async () => {
    const run = ports();
    const result = await runBotMove(
      plan({ sourceSchedules: [schedule("a")], sourceMemories: [memory("m")] }),
      [],
      run.value,
    );
    expect(run.calls).toEqual(["pause a", "create a", "saveMemory m"]);
    expect(result).toEqual({ schedules: 1, memories: 1, failed: 0 });
  });

  test("resumes on the old computer when the new one refuses", async () => {
    const run = ports({ create: true });
    const result = await runBotMove(plan({ sourceSchedules: [schedule("a")] }), [], run.value);
    expect(run.calls).toEqual(["pause a", "create a", "resume a"]);
    expect(result).toEqual({ schedules: 0, memories: 0, failed: 1 });
  });

  test("creates nothing when the old schedule can't be paused", async () => {
    const run = ports({ pause: true });
    await runBotMove(plan({ sourceSchedules: [schedule("a")] }), [], run.value);
    expect(run.calls).toEqual(["pause a"]);
  });

  test("gives the new chat's own run schedule the old timing instead of a second one", async () => {
    const run = ports();
    const own = { name: "Bots: Writer", prompt: "check in" };
    await runBotMove(
      plan({ sourceSchedules: [schedule("a", own)] }),
      [schedule("there", { ...own, cadence: hourly, target: { type: "agent", agentId: "new" } })],
      run.value,
    );
    expect(run.calls).toEqual(["pause a", "setCadence there"]);
  });

  test("leaves the old one running when its copy was paused over there", async () => {
    const run = ports();
    const result = await runBotMove(
      plan({ sourceSchedules: [schedule("a")] }),
      [schedule("there", { prompt: "prompt a", status: "paused" })],
      run.value,
    );
    expect(run.calls).toEqual([]);
    expect(result.failed).toBe(1);
  });
});
