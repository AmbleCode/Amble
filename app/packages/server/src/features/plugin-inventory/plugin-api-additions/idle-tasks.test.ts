import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { IdleTaskScheduler } from "./idle-tasks.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const HOUR = 3_600_000;
let dir: string;
let clock: number;
let activity: number;
const schedulers: IdleTaskScheduler[] = [];

function make(): IdleTaskScheduler {
  const scheduler = new IdleTaskScheduler({
    dataDirectory: dir,
    now: () => clock,
    lastActivityAt: () => activity,
    pollMs: 10 * HOUR,
  });
  schedulers.push(scheduler);
  return scheduler;
}

async function state(name: string): Promise<Record<string, unknown>> {
  return JSON.parse(await readFile(path.join(dir, "idle-tasks", `${name}.json`), "utf8"));
}

beforeEach(async () => {
  dir = await createTempDir("idle-tasks-", { cleanup: "manual" });
  clock = Date.parse("2026-11-23T00:00:00Z");
  activity = clock - 10 * HOUR;
});
afterEach(async () => {
  for (const scheduler of schedulers.splice(0)) scheduler.stop();
  await removeTempDir(dir);
});

describe("IdleTaskScheduler", () => {
  it("defers the first run by one interval, then runs when idle", async () => {
    const calls: number[] = [];
    const scheduler = make();
    scheduler.register({
      name: "rescore",
      intervalHours: 4,
      run: (i) => void calls.push(i.runCount),
    });
    await scheduler.tick();
    expect(calls).toEqual([]);
    clock += 3 * HOUR;
    await scheduler.tick();
    expect(calls).toEqual([]);
    clock += 2 * HOUR;
    await scheduler.tick();
    expect(calls).toEqual([0]);
    expect((await state("rescore")).runCount).toBe(1);
  });

  it("runs at once with firstRun immediate and floors the interval to one hour", async () => {
    let runs = 0;
    const scheduler = make();
    scheduler.register({
      name: "now",
      intervalHours: 0.01,
      firstRun: "immediate",
      run: () => void runs++,
    });
    await scheduler.tick();
    clock += 0.5 * HOUR;
    await scheduler.tick();
    expect(runs).toBe(1);
    clock += HOUR;
    await scheduler.tick();
    expect(runs).toBe(2);
  });

  it("waits for the host to be idle", async () => {
    let runs = 0;
    const scheduler = make();
    scheduler.register({
      name: "busy",
      intervalHours: 1,
      firstRun: "immediate",
      run: () => void runs++,
    });
    activity = clock - 30 * 60_000;
    await scheduler.tick();
    expect(runs).toBe(0);
    activity = clock - 3 * HOUR;
    await scheduler.tick();
    expect(runs).toBe(1);
  });

  it("records a failure without throwing and never runs a paused task", async () => {
    const scheduler = make();
    scheduler.register({
      name: "boom",
      intervalHours: 1,
      firstRun: "immediate",
      run: () => {
        throw new Error("bad");
      },
    });
    await scheduler.tick();
    expect(await state("boom")).toMatchObject({
      lastStatus: "error",
      lastError: "bad",
      runCount: 1,
    });
    const saved = await state("boom");
    await writeFile(
      path.join(dir, "idle-tasks", "boom.json"),
      JSON.stringify({ ...saved, paused: true }),
    );
    clock += 5 * HOUR;
    await scheduler.tick();
    expect((await state("boom")).runCount).toBe(1);
  });

  it("does not overlap a run held by another claim", async () => {
    let runs = 0;
    const scheduler = make();
    scheduler.register({
      name: "once",
      intervalHours: 1,
      firstRun: "immediate",
      run: () => void runs++,
    });
    await mkdir(path.join(dir, "idle-tasks"), { recursive: true });
    await writeFile(path.join(dir, "idle-tasks", "once.json.claim"), "");
    await scheduler.tick();
    expect(runs).toBe(0);
  });

  it("rejects bad registrations and stops running after stop()", async () => {
    const scheduler = make();
    expect(() =>
      scheduler.register({ name: "Bad Name", intervalHours: 1, run: () => {} }),
    ).toThrow();
    expect(() => scheduler.register({ name: "ok", intervalHours: 0, run: () => {} })).toThrow();
    scheduler.register({ name: "ok", intervalHours: 1, run: () => {} });
    expect(() => scheduler.register({ name: "ok", intervalHours: 1, run: () => {} })).toThrow();
    scheduler.stop();
    expect(() => scheduler.register({ name: "later", intervalHours: 1, run: () => {} })).toThrow();
  });
});
