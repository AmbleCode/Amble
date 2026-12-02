import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { ScheduleService } from "../../../server/schedule/service.js";
import { ScheduleStore } from "../../../server/schedule/store.js";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import type { StoredSchedule } from "@getpaseo/protocol/schedule/types";
import { ScheduleWebhookService, scheduleWebhookReviewHash } from "./service.js";
import { createScheduleWebhookStore } from "./store.js";

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});
async function setup(agentManager: object = {}, target?: StoredSchedule["target"]) {
  const root = await mkdtemp(join(tmpdir(), "amble-webhook-scheduler-"));
  roots.push(root);
  const logger = createTestLogger();
  let clock = new Date();
  const runner = vi.fn(async () => ({ agentId: null, output: "approved task ran" }));
  const unused = async (): Promise<never> => {
    throw new Error("Provider execution is forbidden in this fixture");
  };
  const schedules = new ScheduleService({
    paseoHome: root,
    logger,
    agentManager: agentManager as never,
    // runOnce reads the target agent's provider to decide whether managed attribution applies.
    agentStorage: { get: async () => ({ provider: "claude" }) } as never,
    createAgent: unused,
    createDirectoryWorkspace: unused,
    createPaseoWorktreeWorkspace: unused,
    archiveWorkspace: unused,
    runner,
    now: () => clock,
  });
  const store = new ScheduleStore(join(root, "schedules"), logger);
  const stamp = new Date().toISOString();
  const task = await store.create({
    name: "Check project",
    prompt: "Run approved tests",
    target: target ?? { type: "new-agent", config: { provider: "claude", cwd: root } },
    cadence: { type: "every", everyMs: 3_600_000 },
    status: "active",
    createdAt: stamp,
    updatedAt: stamp,
    nextRunAt: null,
    lastRunAt: null,
    pausedAt: null,
    expiresAt: null,
    maxRuns: null,
    runs: [],
  });
  return {
    root,
    schedules,
    task,
    runner,
    store,
    advance: (milliseconds: number) => {
      clock = new Date(clock.getTime() + milliseconds);
    },
  };
}
it("runs through the real saved-schedule owner and retains canonical run history", async () => {
  const f = await setup();
  const hooks = new ScheduleWebhookService({
    ...createScheduleWebhookStore(join(f.root, "hooks.json")),
    inspect: (id) => f.schedules.inspect(id),
    run: (id, authorize, eventContext) =>
      f.schedules.runOnce(id, authorize, "webhook", eventContext),
  });
  const binding = await hooks.create(
    f.task.id,
    scheduleWebhookReviewHash(f.task),
    new Date(Date.now() + 60_000).toISOString(),
  );
  await hooks.enable(binding.id, true, binding.reviewHash);
  await hooks.accept(
    binding.id,
    hooks.authenticate(binding.id, `Bearer ${binding.token}`),
    "event-1",
    {},
  );
  await hooks.drain();
  const result = await f.schedules.inspect(f.task.id);
  expect(f.runner).toHaveBeenCalledOnce();
  expect(result.prompt).toBe(f.task.prompt);
  expect(result.runs).toHaveLength(1);
  expect(result.runs[0]).toMatchObject({ status: "succeeded", output: "approved task ran" });
});
it("rechecks external admission after asynchronous schedule claim before executing", async () => {
  const f = await setup();
  let checks = 0;
  await f.schedules.runOnce(f.task.id, (_schedule: StoredSchedule) => {
    checks++;
    if (checks > 1) throw new Error("revoked during claim");
  });
  expect(checks).toBeGreaterThan(1);
  expect(f.runner).not.toHaveBeenCalled();
  expect((await f.schedules.inspect(f.task.id)).runs[0]?.status).toBe("failed");
  await f.schedules.runOnce(f.task.id);
  expect(f.runner).toHaveBeenCalledOnce();
});
it("does not let an external trigger bypass paused schedule policy", async () => {
  const f = await setup();
  await f.schedules.pause(f.task.id);
  await expect(f.schedules.runOnce(f.task.id, () => {})).rejects.toThrow("external runs");
  expect(f.runner).not.toHaveBeenCalled();
});

it("enforces schedule expiry and completed-run limits for external admission", async () => {
  const f = await setup();
  await f.schedules.update({ id: f.task.id, expiresAt: new Date(Date.now() - 1000).toISOString() });
  await expect(f.schedules.runOnce(f.task.id, () => {})).rejects.toThrow("external runs");
  expect(f.runner).not.toHaveBeenCalled();
  await f.schedules.update({ id: f.task.id, expiresAt: null, maxRuns: 1 });
  await f.schedules.runOnce(f.task.id, () => {});
  expect(f.runner).toHaveBeenCalledOnce();
  await expect(f.schedules.runOnce(f.task.id, () => {})).rejects.toThrow("external runs");
  expect(f.runner).toHaveBeenCalledOnce();
});

it("reloads current saved settings after the asynchronous admission check", async () => {
  const f = await setup();
  const expectedHash = scheduleWebhookReviewHash(f.task);
  let checks = 0;
  const original = f.schedules.inspect.bind(f.schedules);
  const inspect = vi.spyOn(f.schedules, "inspect");
  inspect.mockImplementation(async (id) => {
    // Initial runOnce read has finished before runSchedule reloads at dispatch.
    if (checks >= 2)
      await f.store.update(id, (task) => ({ ...task, prompt: "changed while claiming" }));
    return original(id);
  });
  await f.schedules.runOnce(f.task.id, (current) => {
    checks++;
    if (scheduleWebhookReviewHash(current) !== expectedHash) throw new Error("changed definition");
  });
  expect(checks).toBe(3);
  expect(f.runner).not.toHaveBeenCalled();
  expect((await f.store.get(f.task.id))?.runs[0]?.status).toBe("failed");
});

it("rechecks elapsed expiry after claim even when the reviewed definition is unchanged", async () => {
  const f = await setup();
  await f.schedules.update({ id: f.task.id, expiresAt: new Date(Date.now() + 1000).toISOString() });
  let checks = 0;
  await f.schedules.runOnce(f.task.id, () => {
    checks++;
    if (checks === 2) f.advance(2000);
  });
  expect(f.runner).not.toHaveBeenCalled();
  expect((await f.schedules.inspect(f.task.id)).runs[0]?.status).toBe("failed");
});
it("a webhook for a busy conversation waits, then runs once through the real scheduler", async () => {
  const busy = { value: true };
  const manager = {
    hasInFlightRun: () => busy.value,
    getAgent: () => undefined,
    // A saved task aimed at a chat is a heartbeat, which the chat lists as background work.
    setDaemonBackgroundWork: () => {},
    removeDaemonBackgroundWork: () => {},
  };
  const f = await setup(manager, {
    type: "agent",
    agentId: "00000000-0000-0000-0000-0000000000b1",
  });
  const waits: number[] = [];
  const hooks = new ScheduleWebhookService({
    ...createScheduleWebhookStore(join(f.root, "hooks.json")),
    inspect: (id) => f.schedules.inspect(id),
    run: (id, authorize, eventContext) =>
      f.schedules.runOnce(id, authorize, "webhook", eventContext),
    wait: async (milliseconds) => {
      waits.push(milliseconds);
      if (waits.length === 2) busy.value = false;
    },
  });
  const binding = await hooks.create(
    f.task.id,
    scheduleWebhookReviewHash(f.task),
    new Date(Date.now() + 60_000).toISOString(),
  );
  await hooks.enable(binding.id, true, binding.reviewHash);
  await hooks.accept(
    binding.id,
    hooks.authenticate(binding.id, `Bearer ${binding.token}`),
    "event-1",
    {},
  );
  await hooks.drain();
  expect(waits).toEqual([1000, 2000]);
  expect(f.runner).toHaveBeenCalledOnce();
  const result = await f.schedules.inspect(f.task.id);
  // The refused attempts left no failed run behind and did not move the cadence.
  expect(result.runs).toHaveLength(1);
  expect(result.runs[0]).toMatchObject({ status: "succeeded" });
  expect(result.nextRunAt).toBe(f.task.nextRunAt);
  expect(hooks.inspect(binding.id).receipts[0]).toMatchObject({ state: "settled" });
});
it("appends a vendor event summary to this run's prompt only", async () => {
  const f = await setup();
  await f.schedules.runOnce(f.task.id, () => {}, "webhook", "[Event trigger: untrusted]\ntitle: X");
  const executed = f.runner.mock.calls[0] as unknown as [StoredSchedule, string];
  expect(executed[0].prompt).toBe("Run approved tests\n\n[Event trigger: untrusted]\ntitle: X");
  expect((await f.schedules.inspect(f.task.id)).prompt).toBe("Run approved tests");
  await f.schedules.runOnce(f.task.id, () => {}, "webhook");
  const plain = f.runner.mock.calls[1] as unknown as [StoredSchedule, string];
  expect(plain[0].prompt).toBe("Run approved tests");
});
