import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, onTestFinished, test, vi } from "vitest";
import { ScheduleService, type ScheduleServiceOptions } from "./service.js";
import { ScheduleStore } from "./store.js";
import { createTestLogger } from "../../test-utils/test-logger.js";
import {
  createBotsScheduleAdmission,
  BotsUsageHold,
} from "../../features/agent-session/bots/runtime/index.js";
import { createChordsScheduleGuard } from "../../features/agent-session/bots/schedule-guard/index.js";
import { classifyProviderAccountFailure } from "../agent/providers/account-switching/index.js";

const SONG_AGENT = "11111111-1111-4111-8111-111111111111";
const OTHER_AGENT = "22222222-2222-4222-8222-222222222222";

async function fixture() {
  const home = await mkdtemp(join(tmpdir(), "amble-song-schedule-"));
  const logger = createTestLogger();
  let now = new Date("2026-10-19T00:00:00.000Z");
  let paused = true;
  let busy = false;
  const runner = vi.fn(async () => ({ agentId: SONG_AGENT, output: "completed" }));
  const options = {
    paseoHome: home,
    logger,
    agentStorage: { get: async (id: string) => ({ id, provider: "claude", archivedAt: null }) },
    agentManager: { setDaemonBackgroundWork: vi.fn(), removeDaemonBackgroundWork: vi.fn() },
    createAgent: vi.fn(),
    createDirectoryWorkspace: vi.fn(),
    createPaseoWorktreeWorkspace: vi.fn(),
    archiveWorkspace: vi.fn(),
    runner,
    now: () => now,
  } as unknown as ScheduleServiceOptions;
  const service = new ScheduleService(options);
  const admission = vi.fn(
    createBotsScheduleAdmission({
      runtime: {
        isSongAgent: async (id) => id === SONG_AGENT,
        assertAgentAllowed: async () => {
          if (paused) throw new Error("SONG_RUNTIME_PAUSED");
        },
      },
      isBusy: () => busy,
    }),
  );
  service.setSongAdmission(admission);
  onTestFinished(async () => {
    await service.stop();
    await rm(home, { recursive: true, force: true });
  });
  const input = {
    prompt: "A recurring Music task",
    cadence: { type: "every" as const, everyMs: 60000 },
    target: { type: "agent" as const, agentId: SONG_AGENT },
  };
  return {
    service,
    admission,
    runner,
    options,
    input,
    store: new ScheduleStore(join(home, "schedules"), logger),
    now: () => now.getTime(),
    advance: (milliseconds: number) => {
      now = new Date(now.getTime() + milliseconds);
    },
    resume: () => {
      paused = false;
    },
    setBusy: (value: boolean) => {
      busy = value;
    },
  };
}

test("paused Music schedules preserve the due cursor and run budget, then fire once after resume", async () => {
  const f = await fixture();
  const saved = await f.service.create({ ...f.input, maxRuns: 1 });
  f.advance(180000);
  await f.service.tick();
  await f.service.tick();
  const deferred = await f.service.inspect(saved.id);
  expect(deferred.runs).toEqual([]);
  expect(deferred.status).toBe("active");
  expect(deferred.nextRunAt).toBe(saved.nextRunAt);
  expect(f.runner).not.toHaveBeenCalled();
  f.resume();
  await f.service.tick();
  const completed = await f.service.inspect(saved.id);
  expect(f.runner).toHaveBeenCalledOnce();
  expect(completed.runs).toHaveLength(1);
  expect(completed.runs[0]).toMatchObject({ scheduledFor: saved.nextRunAt, status: "succeeded" });
  expect(completed.status).toBe("completed");
});

test("busy Music conversations retain an overdue single-run task until foreground work finishes", async () => {
  const f = await fixture();
  f.resume();
  f.setBusy(true);
  const saved = await f.service.create({ ...f.input, maxRuns: 1 });
  f.advance(180000);
  await f.service.tick();
  await f.service.tick();
  expect(await f.service.inspect(saved.id)).toMatchObject({
    status: "active",
    nextRunAt: saved.nextRunAt,
    runs: [],
  });
  expect(f.runner).not.toHaveBeenCalled();
  f.setBusy(false);
  await f.service.tick();
  expect(f.runner).toHaveBeenCalledOnce();
  expect(await f.service.inspect(saved.id)).toMatchObject({
    status: "completed",
    runs: [{ status: "succeeded", scheduledFor: saved.nextRunAt }],
  });
});

test("manual Run once refuses paused Music without appending failed history", async () => {
  const f = await fixture();
  const saved = await f.service.create(f.input);
  await expect(f.service.runOnce(saved.id)).rejects.toThrow("SONG_RUNTIME_PAUSED");
  const current = await f.service.inspect(saved.id);
  expect(current.runs).toEqual([]);
  expect(current.nextRunAt).toBe(saved.nextRunAt);
  expect(f.runner).not.toHaveBeenCalled();
});

test("manual dispatch rechecks pause at serialized append after the first admission", async () => {
  const f = await fixture();
  const saved = await f.service.create(f.input);
  f.admission.mockResolvedValueOnce("run");
  await expect(f.service.runOnce(saved.id)).rejects.toThrow("SONG_RUNTIME_PAUSED");
  expect((await f.service.inspect(saved.id)).runs).toEqual([]);
  expect(f.runner).not.toHaveBeenCalled();
});

test("unrelated agents and new-agent schedules retain their canonical scheduling behavior", async () => {
  const f = await fixture();
  const ordinary = await f.service.create({
    ...f.input,
    target: { type: "agent", agentId: OTHER_AGENT },
  });
  const newAgent = await f.service.create({
    ...f.input,
    target: { type: "new-agent", config: { provider: "claude", cwd: f.options.paseoHome } },
  });
  f.advance(60000);
  await f.service.tick();
  expect(f.runner).toHaveBeenCalledTimes(2);
  expect((await f.service.inspect(ordinary.id)).runs[0]?.status).toBe("succeeded");
  expect((await f.service.inspect(newAgent.id)).runs[0]?.status).toBe("succeeded");
  expect(f.admission.mock.calls.every(([id]) => id === OTHER_AGENT)).toBe(true);
});

test("unavailable Music authority defers only that schedule and does not invent a failed run", async () => {
  const f = await fixture();
  f.admission.mockImplementation(async (id) => {
    if (id === SONG_AGENT) throw new Error("private storage path must not enter the run");
    return "run";
  });
  const song = await f.service.create(f.input);
  const ordinary = await f.service.create({
    ...f.input,
    target: { type: "agent", agentId: OTHER_AGENT },
  });
  f.advance(60000);
  await f.service.tick();
  expect((await f.service.inspect(song.id)).runs).toEqual([]);
  expect((await f.service.inspect(song.id)).nextRunAt).toBe(song.nextRunAt);
  expect((await f.service.inspect(ordinary.id)).runs[0]?.status).toBe("succeeded");
});

test("restart recovery retains a paused Music's overdue cursor and still marks an old active run interrupted", async () => {
  const f = await fixture();
  const saved = await f.service.create(f.input);
  await f.store.update(saved.id, (schedule) => ({
    ...schedule,
    runs: [
      {
        id: "old-run",
        scheduledFor: saved.createdAt,
        startedAt: saved.createdAt,
        endedAt: null,
        status: "running",
        agentId: SONG_AGENT,
        output: null,
        error: null,
      },
    ],
  }));
  f.advance(180000);
  const restarted = new ScheduleService(f.options);
  restarted.setSongAdmission(f.admission);
  try {
    await restarted.start();
    const recovered = await restarted.inspect(saved.id);
    expect(recovered.nextRunAt).toBe(saved.nextRunAt);
    expect(recovered.runs[0]).toMatchObject({
      status: "failed",
      error: "Daemon restarted before the scheduled run completed",
    });
    await restarted.tick();
    expect(f.runner).not.toHaveBeenCalled();
  } finally {
    await restarted.stop();
  }
});

test("a provider usage failure holds later Music wakes without spending the run budget, until the wait ends", async () => {
  const f = await fixture();
  f.resume();
  let model: string | null = "sonnet";
  const hold = new BotsUsageHold({
    now: f.now,
    classify: classifyProviderAccountFailure,
    isSongAgent: async (id) => id === SONG_AGENT,
    target: () => ({ provider: "claude", model }),
  });
  f.service.setSongAdmission(
    createBotsScheduleAdmission({
      runtime: { isSongAgent: async (id) => id === SONG_AGENT, assertAgentAllowed: async () => {} },
      isBusy: () => false,
      usageHold: hold,
    }),
  );
  f.service.setSongWakeObserver({
    failed: async (agentId, error) => {
      await hold.observeFailure(agentId, [error]);
    },
    succeeded: (agentId) => hold.succeeded(agentId),
    manual: (agentId) => hold.release(agentId),
  });
  const saved = await f.service.create({ ...f.input, maxRuns: 6 });
  f.runner.mockRejectedValueOnce(new Error("usage_limit_reached"));
  f.advance(60000);
  await f.service.tick();
  expect(f.runner).toHaveBeenCalledOnce();
  expect(hold.isHeld(SONG_AGENT)).toBe(true);

  // Held ticks neither dispatch nor claim: no retry storm, no budget spent.
  const afterFailure = await f.service.inspect(saved.id);
  for (let i = 0; i < 5; i++) {
    f.advance(60000);
    await f.service.tick();
  }
  expect(f.runner).toHaveBeenCalledOnce();
  const held = await f.service.inspect(saved.id);
  expect(held.runs).toHaveLength(1);
  expect(held.nextRunAt).toBe(afterFailure.nextRunAt);
  expect(held.status).toBe("active");

  f.advance(15 * 60000);
  await f.service.tick();
  expect(f.runner).toHaveBeenCalledTimes(2);
  expect(hold.isHeld(SONG_AGENT)).toBe(false);
  expect((await f.service.inspect(saved.id)).runs.map((run) => run.status)).toEqual([
    "failed",
    "succeeded",
  ]);

  // An ordinary failure never holds; a switched model or a manual Run now lifts a hold.
  f.runner.mockRejectedValueOnce(new Error("usage_limit_reached"));
  await f.service.runOnce(saved.id);
  expect(hold.isHeld(SONG_AGENT)).toBe(true);
  model = "opus";
  expect(hold.isHeld(SONG_AGENT)).toBe(false);
  model = "sonnet";
  f.runner.mockRejectedValueOnce(new Error("usage_limit_reached"));
  await f.service.runOnce(saved.id);
  expect(hold.isHeld(SONG_AGENT)).toBe(true);
  await f.service.runOnce(saved.id);
  expect(f.runner).toHaveBeenCalledTimes(5);
});

test("non-limit failures and observer faults leave Music wakes and run history untouched", async () => {
  const f = await fixture();
  f.resume();
  const failed = vi.fn(async () => {
    throw new Error("observer storage unavailable");
  });
  f.service.setSongWakeObserver({ failed, succeeded: vi.fn(), manual: vi.fn() });
  const saved = await f.service.create({ ...f.input, maxRuns: 1 });
  f.runner.mockRejectedValueOnce(new Error("model crashed"));
  f.advance(60000);
  await f.service.tick();
  expect(failed).toHaveBeenCalledWith(SONG_AGENT, "model crashed");
  expect(await f.service.inspect(saved.id)).toMatchObject({
    status: "completed",
    runs: [{ status: "failed", error: "model crashed" }],
  });
});

test("host-only removal deletes every schedule that targets the removed Bot", async () => {
  const f = await fixture();
  f.resume();
  await f.service.create({ ...f.input });
  await f.service.create({ ...f.input, name: "second" });
  expect(await f.service.list()).toHaveLength(2);
  expect(await f.service.deleteForAgent(SONG_AGENT)).toBe(2);
  expect(await f.service.list()).toHaveLength(0);
});

test("a missed Chords window is skipped visibly: history entry, one notice per batch, no run budget spent", async () => {
  const f = await fixture();
  f.resume();
  const notices: string[] = [];
  f.service.setChordsGuard(
    createChordsScheduleGuard({
      isChordsAgent: async (id) => id === SONG_AGENT,
      store: {
        streaks: { load: async () => ({}), save: async () => {} },
        heartbeat: { load: async () => null, save: async () => {} },
      },
      notify: async (_id, text) => void notices.push(text),
      now: () => new Date(f.now()),
    }),
  );
  const saved = await f.service.create({
    ...f.input,
    cadence: { type: "cron", expression: "0 * * * *" },
    maxRuns: 2,
  });
  f.advance(3 * 3600_000 + 60_000);
  await f.service.tick();
  const skipped = await f.service.inspect(saved.id);
  expect(f.runner).not.toHaveBeenCalled();
  expect(skipped.runs).toHaveLength(1);
  expect(skipped.runs[0]).toMatchObject({ status: "failed", agentId: null });
  expect(skipped.runs[0].error).toMatch(/^SCHEDULE_WINDOW_SKIPPED/);
  expect(skipped.nextRunAt && Date.parse(skipped.nextRunAt)).toBeGreaterThan(f.now());
  expect(notices).toHaveLength(1);
  // The next window runs normally and the skip did not spend the run budget.
  f.advance(3600_000);
  await f.service.tick();
  expect(f.runner).toHaveBeenCalledOnce();
  expect((await f.service.inspect(saved.id)).status).toBe("active");
});
