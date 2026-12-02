import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, onTestFinished, test, vi } from "vitest";
import type { CreateScheduleInput, StoredSchedule } from "@getpaseo/protocol/schedule/types";
import { AgentManager } from "../agent/agent-manager.js";
import { AgentStorage } from "../agent/agent-storage.js";
import { createTestLogger } from "../../test-utils/test-logger.js";
import { ScheduleService, type ScheduleServiceOptions } from "./service.js";

const AGENT_ID = "11111111-1111-4111-8111-111111111111";
const CREATED_AT = "2026-01-01T00:00:00.000Z";
const FIRST_DUE_AT = "2026-01-01T00:01:00.000Z";
const RESTART_AT = "2026-01-01T00:03:00.000Z";
const NEXT_SLOT_AT = "2026-01-01T00:04:00.000Z";

async function fixture() {
  const home = await mkdtemp(join(tmpdir(), "amble-single-run-restart-"));
  const logger = createTestLogger();
  const storage = new AgentStorage(join(home, "agents"), logger);
  const services: ScheduleService[] = [];
  let now = new Date(CREATED_AT);

  onTestFinished(async () => {
    try {
      for (const service of services) await service.stop();
      await storage.flush();
    } finally {
      vi.useRealTimers();
      await rm(home, { recursive: true, force: true });
    }
  });
  // Drive only public ticks; background intervals must not race persisted assertions.
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  await storage.initialize();
  await storage.upsert({
    id: AGENT_ID,
    provider: "claude",
    cwd: home,
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
    labels: {},
    lastStatus: "closed",
    archivedAt: null,
  });

  const manager = new AgentManager({ logger });
  const runner = vi.fn(async (schedule: StoredSchedule) => ({
    agentId: schedule.target.type === "agent" ? schedule.target.agentId : null,
    output: "completed",
  }));
  const unexpectedCreation = vi.fn(async (): Promise<never> => {
    throw new Error("Restart retention must not provision an agent or workspace");
  });
  const options: ScheduleServiceOptions = {
    paseoHome: home,
    logger,
    agentManager: manager,
    agentStorage: storage,
    createAgent: unexpectedCreation,
    createDirectoryWorkspace: unexpectedCreation,
    createPaseoWorktreeWorkspace: unexpectedCreation,
    archiveWorkspace: unexpectedCreation,
    runner,
    now: () => now,
  };
  const makeService = () => {
    const service = new ScheduleService(options);
    services.push(service);
    return service;
  };
  const first = makeService();
  const input: CreateScheduleInput = {
    prompt: "Review the existing conversation once",
    cadence: { type: "every", everyMs: 60_000 },
    target: { type: "agent", agentId: AGENT_ID },
    runOnCreate: false,
    maxRuns: 1,
  };
  return {
    home,
    first,
    input,
    runner,
    unexpectedCreation,
    restart: async () => {
      await first.stop();
      now = new Date(RESTART_AT);
      const restarted = makeService();
      await restarted.start();
      return restarted;
    },
  };
}

const cadences = [
  { label: "interval", cadence: { type: "every", everyMs: 60_000 } },
  { label: "cron", cadence: { type: "cron", expression: "* * * * *" } },
] satisfies Array<{ label: string; cadence: CreateScheduleInput["cadence"] }>;

test.each(
  cadences.flatMap(({ label, cadence }) => [
    { label, cadence, expiresAt: null },
    { label: `${label} before expiry`, cadence, expiresAt: "2026-01-01T00:03:30.000Z" },
  ]),
)(
  "retains the never-started $label single run across restart and executes once",
  async (scenario) => {
    const f = await fixture();
    const saved = await f.first.create({
      ...f.input,
      cadence: scenario.cadence,
      expiresAt: scenario.expiresAt,
    });
    expect(saved.nextRunAt).toBe(FIRST_DUE_AT);

    const restarted = await f.restart();
    expect(await restarted.inspect(saved.id)).toMatchObject({
      status: "active",
      nextRunAt: FIRST_DUE_AT,
      runs: [],
    });
    await restarted.tick();
    await restarted.tick();

    const completed = await restarted.inspect(saved.id);
    expect(f.runner).toHaveBeenCalledOnce();
    expect(completed.status).toBe("completed");
    expect(completed.nextRunAt).toBeNull();
    expect(completed.maxRuns).toBe(1);
    expect(completed.runs).toHaveLength(1);
    expect(completed.runs[0]).toMatchObject({
      scheduledFor: FIRST_DUE_AT,
      startedAt: RESTART_AT,
      status: "succeeded",
    });
    expect(f.unexpectedCreation).not.toHaveBeenCalled();
  },
);

test("an already expired never-started single run still completes without dispatch", async () => {
  const f = await fixture();
  const saved = await f.first.create({ ...f.input, expiresAt: "2026-01-01T00:02:00.000Z" });
  const restarted = await f.restart();
  await restarted.tick();
  await restarted.tick();
  expect(await restarted.inspect(saved.id)).toMatchObject({
    status: "completed",
    nextRunAt: null,
    runs: [],
  });
  expect(f.runner).not.toHaveBeenCalled();
  expect(f.unexpectedCreation).not.toHaveBeenCalled();
});

test.each([2, null])(
  "existing-agent recurrence with maxRuns=%s still skips missed slots",
  async (maxRuns) => {
    const f = await fixture();
    const saved = await f.first.create({ ...f.input, maxRuns });
    const restarted = await f.restart();
    expect(await restarted.inspect(saved.id)).toMatchObject({
      status: "active",
      nextRunAt: NEXT_SLOT_AT,
      runs: [],
    });
    await restarted.tick();
    expect(f.runner).not.toHaveBeenCalled();
  },
);

test("a new-agent single-run schedule retains its existing skip-missed behavior", async () => {
  const f = await fixture();
  const saved = await f.first.create({
    ...f.input,
    target: { type: "new-agent", config: { provider: "claude", cwd: f.home } },
  });
  const restarted = await f.restart();
  expect(await restarted.inspect(saved.id)).toMatchObject({
    status: "active",
    nextRunAt: NEXT_SLOT_AT,
    runs: [],
  });
  await restarted.tick();
  expect(f.runner).not.toHaveBeenCalled();
  expect(f.unexpectedCreation).not.toHaveBeenCalled();
});
