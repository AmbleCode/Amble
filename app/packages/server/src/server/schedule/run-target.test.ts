import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { onTestFinished, test, vi } from "vitest";
import { expect } from "vitest";
import type { CreateScheduleInput, StoredSchedule } from "@getpaseo/protocol/schedule/types";
import { AgentManager } from "../agent/agent-manager.js";
import { AgentStorage } from "../agent/agent-storage.js";
import { createTestLogger } from "../../test-utils/test-logger.js";
import { createBotRunTargetService } from "../../features/agent-session/bots/run-target/index.js";
import { ScheduleService, type ScheduleServiceOptions } from "./service.js";

const AGENT_ID = "11111111-1111-4111-8111-111111111111";
const CREATED_AT = "2026-11-25T09:00:00.000Z";

async function fixture() {
  const home = await mkdtemp(join(tmpdir(), "amble-bot-run-target-"));
  const logger = createTestLogger();
  const storage = new AgentStorage(join(home, "agents"), logger);
  const services: ScheduleService[] = [];
  let now = new Date(CREATED_AT);
  const notice = vi.fn(async () => {});
  const runTarget = createBotRunTargetService({ notify: { notice } });
  const runner = vi.fn(async (schedule: StoredSchedule) => ({
    agentId: schedule.target.type === "agent" ? schedule.target.agentId : null,
    output: "completed",
  }));

  onTestFinished(async () => {
    try {
      for (const service of services) await service.stop();
      await storage.flush();
    } finally {
      await rm(home, { recursive: true, force: true });
    }
  });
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
    workspaceId: "wks_bot",
  });
  const manager = new AgentManager({ logger });
  const options: ScheduleServiceOptions = {
    paseoHome: home,
    logger,
    agentManager: manager,
    agentStorage: storage,
    createAgent: async () => {
      throw new Error("run target tests never create an agent");
    },
    createDirectoryWorkspace: async () => {
      throw new Error("run target tests never create a workspace");
    },
    createPaseoWorktreeWorkspace: async () => {
      throw new Error("run target tests never create a worktree");
    },
    archiveWorkspace: async () => {},
    runner,
    now: () => now,
    runTarget,
  };
  const service = new ScheduleService(options);
  services.push(service);
  return {
    service,
    notice,
    runner,
    setNow(value: string) {
      now = new Date(value);
    },
  };
}

const input = (runOn?: CreateScheduleInput["runOn"]): CreateScheduleInput => ({
  prompt: "Check the inbox",
  cadence: { type: "every", everyMs: 60_000 },
  target: { type: "agent", agentId: AGENT_ID },
  runOnCreate: false,
  ...(runOn ? { runOn } : {}),
});

test("a Cloud run skips locally, saves the reason, and advances the cursor", async () => {
  const f = await fixture();
  const saved = await f.service.create(input({ type: "cloud" }));
  f.setNow(saved.nextRunAt!);

  await f.service.tick();

  expect(f.runner).not.toHaveBeenCalled();
  const after = await f.service.inspect(saved.id);
  expect(after.runs).toHaveLength(1);
  expect(after.runs[0]).toMatchObject({
    status: "failed",
    agentId: AGENT_ID,
    workspaceId: null,
  });
  expect(after.runs[0]?.error).toContain("BOT_RUN_TARGET_SKIPPED:unavailable");
  expect(after.runs[0]?.error).toContain("Amble Cloud");
  expect(Date.parse(after.nextRunAt!)).toBeGreaterThan(Date.parse(saved.nextRunAt!));
  expect(f.notice).toHaveBeenCalledOnce();
});

test("consecutive Cloud skips keep history and notify once per batch", async () => {
  const f = await fixture();
  const saved = await f.service.create(input({ type: "cloud" }));
  f.setNow(saved.nextRunAt!);
  await f.service.tick();
  const first = await f.service.inspect(saved.id);
  f.setNow(first.nextRunAt!);
  await f.service.tick();

  const after = await f.service.inspect(saved.id);
  expect(after.runs).toHaveLength(2);
  expect(f.notice).toHaveBeenCalledOnce();
});

test("a local schedule still runs normally", async () => {
  const f = await fixture();
  const saved = await f.service.create(input({ type: "local" }));
  f.setNow(saved.nextRunAt!);

  await f.service.tick();

  expect(f.runner).toHaveBeenCalledOnce();
  const after = await f.service.inspect(saved.id);
  expect(after.runs[0]?.status).toBe("succeeded");
  expect(f.notice).not.toHaveBeenCalled();
});

test("Run now on a Cloud placement never runs the local agent", async () => {
  const f = await fixture();
  const saved = await f.service.create(input({ type: "cloud" }));

  await f.service.runOnce(saved.id);

  expect(f.runner).not.toHaveBeenCalled();
  const after = await f.service.inspect(saved.id);
  expect(after.runs).toHaveLength(1);
  expect(after.runs[0]?.error).toContain("BOT_RUN_TARGET_SKIPPED");
  // A manual attempt never owns the recurrence cursor.
  expect(after.nextRunAt).toBe(saved.nextRunAt);
  expect(f.notice).toHaveBeenCalledOnce();
});

test("a responsibility reservation carries its run placement", async () => {
  const f = await fixture();
  const at = "2026-11-25T10:00:00.000Z";
  const reserved = await f.service.reserveResponsibilityWake(
    {
      id: "song-responsibility-11111111-1111-4111-8111-111111111111",
      requestDigest: "a".repeat(64),
      agentId: AGENT_ID,
      at,
      runOn: { type: "cloud" },
      prompt: "Continue the responsibility",
    },
    () => {},
  );
  expect(reserved.runOn).toEqual({ type: "cloud" });
});
