import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, onTestFinished, test, vi } from "vitest";
import { ScheduleService, type ScheduleServiceOptions } from "./service.js";
import { ScheduleStore } from "./store.js";
import { createTestLogger } from "../../test-utils/test-logger.js";
import {
  createBotsScheduleAdmission,
  createBotsSwitchedOffRead,
  BotsUsageHold,
} from "../../features/agent-session/bots/runtime/index.js";
import { createChordsScheduleGuard } from "../../features/agent-session/bots/schedule-guard/index.js";
import { classifyProviderAccountFailure } from "../agent/providers/account-switching/index.js";

const BOT_AGENT = "11111111-1111-4111-8111-111111111111";
const OTHER_AGENT = "22222222-2222-4222-8222-222222222222";

async function fixture() {
  const home = await mkdtemp(join(tmpdir(), "amble-bot-schedule-"));
  const logger = createTestLogger();
  let now = new Date("2026-10-19T00:00:00.000Z");
  let paused = true;
  let busy = false;
  const runner = vi.fn(async () => ({ agentId: BOT_AGENT, output: "completed" }));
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
        isBotAgent: async (id) => id === BOT_AGENT,
        assertAgentAllowed: async () => {
          if (paused) throw new Error("BOT_RUNTIME_PAUSED");
        },
      },
      isBusy: () => busy,
    }),
  );
  service.setBotAdmission(admission);
  service.setBotsSwitchedOff(
    createBotsSwitchedOffRead({
      isBotAgent: async (id) => id === BOT_AGENT,
      assertAgentAllowed: async () => {
        if (paused) throw new Error("BOT_RUNTIME_PAUSED");
      },
    }),
  );
  onTestFinished(async () => {
    await service.stop();
    await rm(home, { recursive: true, force: true });
  });
  const input = {
    prompt: "A recurring Bot task",
    cadence: { type: "every" as const, everyMs: 60000 },
    target: { type: "agent" as const, agentId: BOT_AGENT },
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
    pause: () => {
      paused = true;
    },
    setBusy: (value: boolean) => {
      busy = value;
    },
  };
}

test("paused Bot schedules preserve the due cursor and run budget, then fire once after resume", async () => {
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

test("a check-in is queued, not auto-paused, while Bots are switched off", async () => {
  const f = await fixture();
  f.resume();
  f.runner.mockResolvedValue({ agentId: BOT_AGENT, output: "Needs you: reply to Sam" });
  const day = 24 * 60 * 60_000;
  const saved = await f.service.create({
    ...f.input,
    name: "Check-in: inbox",
    cadence: { type: "every", everyMs: day },
  });
  f.advance(day);
  await f.service.tick();
  f.pause();
  f.advance(20 * day);
  await f.service.tick();
  await f.service.tick();
  expect(await f.service.inspect(saved.id)).toMatchObject({ status: "active" });
  expect(f.runner).toHaveBeenCalledOnce();
  f.resume();
  await f.service.tick();
  expect(await f.service.inspect(saved.id)).toMatchObject({ status: "active" });
  expect(f.runner).toHaveBeenCalledTimes(2);
});

test("busy Bot conversations retain an overdue single-run task until foreground work finishes", async () => {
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

test("manual Run once refuses paused Bot without appending failed history", async () => {
  const f = await fixture();
  const saved = await f.service.create(f.input);
  await expect(f.service.runOnce(saved.id)).rejects.toThrow("BOT_RUNTIME_PAUSED");
  const current = await f.service.inspect(saved.id);
  expect(current.runs).toEqual([]);
  expect(current.nextRunAt).toBe(saved.nextRunAt);
  expect(f.runner).not.toHaveBeenCalled();
});

test("manual dispatch rechecks pause at serialized append after the first admission", async () => {
  const f = await fixture();
  const saved = await f.service.create(f.input);
  f.admission.mockResolvedValueOnce("run");
  await expect(f.service.runOnce(saved.id)).rejects.toThrow("BOT_RUNTIME_PAUSED");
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

test("unavailable Bot authority defers only that schedule and does not invent a failed run", async () => {
  const f = await fixture();
  f.admission.mockImplementation(async (id) => {
    if (id === BOT_AGENT) throw new Error("private storage path must not enter the run");
    return "run";
  });
  const bot = await f.service.create(f.input);
  const ordinary = await f.service.create({
    ...f.input,
    target: { type: "agent", agentId: OTHER_AGENT },
  });
  f.advance(60000);
  await f.service.tick();
  expect((await f.service.inspect(bot.id)).runs).toEqual([]);
  expect((await f.service.inspect(bot.id)).nextRunAt).toBe(bot.nextRunAt);
  expect((await f.service.inspect(ordinary.id)).runs[0]?.status).toBe("succeeded");
});

test("restart recovery retains a paused Bot's overdue cursor and still marks an old active run interrupted", async () => {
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
        agentId: BOT_AGENT,
        output: null,
        error: null,
      },
    ],
  }));
  f.advance(180000);
  const restarted = new ScheduleService(f.options);
  restarted.setBotAdmission(f.admission);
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

test("a provider usage failure holds later Bot wakes without spending the run budget, until the wait ends", async () => {
  const f = await fixture();
  f.resume();
  let model: string | null = "sonnet";
  const hold = new BotsUsageHold({
    now: f.now,
    classify: classifyProviderAccountFailure,
    isBotAgent: async (id) => id === BOT_AGENT,
    target: () => ({ provider: "claude", model }),
  });
  f.service.setBotAdmission(
    createBotsScheduleAdmission({
      runtime: { isBotAgent: async (id) => id === BOT_AGENT, assertAgentAllowed: async () => {} },
      isBusy: () => false,
      usageHold: hold,
    }),
  );
  f.service.setBotWakeObserver({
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
  expect(hold.isHeld(BOT_AGENT)).toBe(true);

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
  expect(hold.isHeld(BOT_AGENT)).toBe(false);
  expect((await f.service.inspect(saved.id)).runs.map((run) => run.status)).toEqual([
    "failed",
    "succeeded",
  ]);

  // An ordinary failure never holds; a switched model or a manual Run now lifts a hold.
  f.runner.mockRejectedValueOnce(new Error("usage_limit_reached"));
  await f.service.runOnce(saved.id);
  expect(hold.isHeld(BOT_AGENT)).toBe(true);
  model = "opus";
  expect(hold.isHeld(BOT_AGENT)).toBe(false);
  model = "sonnet";
  f.runner.mockRejectedValueOnce(new Error("usage_limit_reached"));
  await f.service.runOnce(saved.id);
  expect(hold.isHeld(BOT_AGENT)).toBe(true);
  await f.service.runOnce(saved.id);
  expect(f.runner).toHaveBeenCalledTimes(5);
});

test("non-limit failures and observer faults leave Bot wakes and run history untouched", async () => {
  const f = await fixture();
  f.resume();
  const failed = vi.fn(async () => {
    throw new Error("observer storage unavailable");
  });
  f.service.setBotWakeObserver({ failed, succeeded: vi.fn(), manual: vi.fn() });
  const saved = await f.service.create({ ...f.input, maxRuns: 1 });
  f.runner.mockRejectedValueOnce(new Error("model crashed"));
  f.advance(60000);
  await f.service.tick();
  expect(failed).toHaveBeenCalledWith(BOT_AGENT, "model crashed");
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
  expect(await f.service.deleteForAgent(BOT_AGENT)).toBe(2);
  expect(await f.service.list()).toHaveLength(0);
});

test("a missed Chords window is skipped visibly: history entry, one notice per batch, no run budget spent", async () => {
  const f = await fixture();
  f.resume();
  const notices: string[] = [];
  f.service.setChordsGuard(
    createChordsScheduleGuard({
      isChordsAgent: async (id) => id === BOT_AGENT,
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
