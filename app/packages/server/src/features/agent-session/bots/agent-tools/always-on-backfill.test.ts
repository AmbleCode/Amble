import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { ALWAYS_ON_OPT_OUT_LABEL } from "./always-on.js";
import {
  backfillAlwaysOn,
  createFileAlwaysOnMarkerStore,
  type AlwaysOnBackfillPorts,
  type AlwaysOnCandidate,
  startAlwaysOnBackfill,
} from "./always-on-backfill.js";
import { SONG_AGENT_DESCRIPTOR_LABEL } from "@getpaseo/protocol/song-creation";

const dirs: string[] = [];
afterEach(async () => {
  while (dirs.length) await rm(dirs.pop()!, { recursive: true, force: true });
});

const bot = (id: string, patch: Partial<AlwaysOnCandidate> = {}): AlwaysOnCandidate => ({
  agentId: id,
  dotId: `dot-${id}`,
  name: id,
  archived: false,
  createdAt: 100,
  ...patch,
});

async function world(initial: AlwaysOnCandidate[], opts: { running?: boolean; cap?: number } = {}) {
  const dir = await mkdtemp(path.join(os.tmpdir(), "always-on-"));
  dirs.push(dir);
  const schedules: { target: { type: string; agentId?: string }; id: string }[] = [];
  const state = { bots: initial, running: opts.running ?? true };
  const create = vi.fn(async (agentId: string) => {
    if (opts.cap !== undefined && schedules.length >= opts.cap)
      throw Object.assign(new Error("cap"), { code: "SCHEDULE_GUARD_ENABLED_CAP_REACHED" });
    const id = `s-${schedules.length + 1}`;
    schedules.push({ id, target: { type: "agent", agentId } });
    return id;
  });
  const ports: AlwaysOnBackfillPorts = {
    marker: createFileAlwaysOnMarkerStore(dir),
    candidates: async () => state.bots,
    runtimeRunning: async () => state.running,
    schedules: { listSchedules: async () => schedules, createSchedule: create },
    log: vi.fn(),
    now: () => 1000,
  };
  return { ports, schedules, state, create, dir };
}

test("adds exactly one schedule per legacy bot and none on a second run", async () => {
  const w = await world([bot("a"), bot("b")]);
  expect(await backfillAlwaysOn(w.ports)).toMatchObject({ status: "done", scheduled: 2 });
  expect(await backfillAlwaysOn(w.ports)).toMatchObject({ scheduled: 0 });
  expect(w.schedules).toHaveLength(2);
});

test("a schedule the owner deleted is not recreated", async () => {
  const w = await world([bot("a")]);
  await backfillAlwaysOn(w.ports);
  w.schedules.length = 0;
  await backfillAlwaysOn(w.ports);
  expect(w.schedules).toHaveLength(0);
});

test("bots created after the first backfill are left to their creation path", async () => {
  const w = await world([bot("old")]);
  await backfillAlwaysOn(w.ports);
  w.state.bots = [bot("old"), bot("new", { createdAt: 5000 })];
  await backfillAlwaysOn(w.ports);
  expect(w.schedules.map((s) => s.target.agentId)).toEqual(["old"]);
});

test("opted-out, archived and already-scheduled bots are untouched", async () => {
  const w = await world([
    bot("out", { labels: { [ALWAYS_ON_OPT_OUT_LABEL]: "false" } }),
    bot("gone", { archived: true }),
    bot("has"),
  ]);
  w.schedules.push({ id: "mine", target: { type: "agent", agentId: "has" } });
  expect(await backfillAlwaysOn(w.ports)).toMatchObject({ scheduled: 0 });
  expect(w.schedules).toHaveLength(1);
  expect(w.create).not.toHaveBeenCalled();
});

test("reaching the cap stops cleanly and retries unscheduled bots next start", async () => {
  const w = await world([bot("a"), bot("b"), bot("c")], { cap: 1 });
  expect(await backfillAlwaysOn(w.ports)).toMatchObject({ status: "cap-reached", scheduled: 1 });
  expect(w.schedules).toHaveLength(1);
  expect(w.create).toHaveBeenCalledTimes(2);
});

test("a paused runtime creates nothing, then the next start backfills", async () => {
  const w = await world([bot("a")], { running: false });
  expect(await backfillAlwaysOn(w.ports)).toMatchObject({ status: "skipped-paused" });
  expect(w.schedules).toHaveLength(0);
  w.state.running = true;
  expect(await backfillAlwaysOn(w.ports)).toMatchObject({ scheduled: 1 });
});

test("backfill errors never throw", async () => {
  const w = await world([bot("a")]);
  w.ports.candidates = async () => {
    throw new Error("storage down");
  };
  await expect(backfillAlwaysOn(w.ports)).resolves.toMatchObject({ scheduled: 0 });
  w.ports.marker = {
    load: async () => {
      throw new Error("marker unreadable");
    },
    save: async () => {},
  };
  await expect(backfillAlwaysOn(w.ports)).resolves.toBeDefined();
});

test.each([
  ["off", async () => ({ type: "off" }), 0],
  ["unreadable", async () => Promise.reject(new Error("unreadable")), 0],
  ["unset", async () => undefined, 1],
] as const)(
  "a Bot whose saved choice is %s is given the expected runs",
  async (_name, chosen, added) => {
    const directory = await mkdtemp(path.join(os.tmpdir(), "always-on-"));
    dirs.push(directory);
    const createOrReplace = vi.fn(async () => ({ id: "schedule" }));
    const descriptor = { version: 1, dotId: "dot", name: "Bot", instructions: "x", createdAt: 1 };
    await startAlwaysOnBackfill({
      directory,
      scheduleService: { list: async () => [], createOrReplace },
      listAgents: async () => [
        { id: "agent", labels: { [SONG_AGENT_DESCRIPTOR_LABEL]: JSON.stringify(descriptor) } },
      ],
      isEnrolled: async () => true,
      assertRuntimeRunning: async () => {},
      chosen,
      log: () => {},
    });
    expect(createOrReplace).toHaveBeenCalledTimes(added);
  },
);
