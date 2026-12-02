import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, onTestFinished, test, vi } from "vitest";
import {
  ScheduleService,
  type ScheduleServiceOptions,
  type ScheduleResponsibilityLease,
  type ScheduleRunReceipt,
} from "./service.js";
import { ScheduleStore } from "./store.js";
import { createTestLogger } from "../../test-utils/test-logger.js";
import { ensureAgentLoaded } from "../agent/agent-loading.js";
import { startAgentRun } from "../agent/agent-prompt.js";
import type { AgentStreamEvent } from "../agent/agent-sdk-types.js";
vi.mock("../agent/agent-loading.js", () => ({ ensureAgentLoaded: vi.fn() }));
vi.mock("../agent/agent-prompt.js", () => ({ startAgentRun: vi.fn() }));
const agentId = "11111111-1111-4111-8111-111111111111";
async function fixture(native = false) {
  const home = await mkdtemp(join(tmpdir(), "song-responsibility-schedule-")),
    logger = createTestLogger();
  let now = new Date("2026-10-20T01:00:00Z"),
    busy = false,
    pending = false;
  const runner = vi.fn(async () => ({ agentId, output: "observed" }));
  const options = {
    paseoHome: home,
    logger,
    now: () => now,
    runner: native ? undefined : runner,
    agentStorage: { get: async () => ({ id: agentId, provider: "claude", archivedAt: null }) },
    agentManager: {
      setDaemonBackgroundWork: vi.fn(),
      removeDaemonBackgroundWork: vi.fn(),
      getAgent: () => ({
        id: agentId,
        lifecycle: "idle",
        pendingPermissions: new Map(pending ? [["permission", {}]] : []),
      }),
      hasInFlightRun: () => busy,
      reloadAgentSession: async () => {},
      reloadStalePluginSession: async () => {},
      tryRunOutOfBand: async () => false,
      replaceAgentRun: async () => {
        throw new Error("must not replace");
      },
      steerOrReplaceActiveTurn: async () => {
        throw new Error("must not steer");
      },
      streamAgent: async function* () {
        yield { type: "turn_started", turnId: "exact-turn" } as AgentStreamEvent;
        yield { type: "turn_completed", turnId: "exact-turn" } as AgentStreamEvent;
      },
      waitForAgentEvent: async () => ({ status: "idle", lastMessage: "Done" }),
    },
    createAgent: vi.fn(),
    createDirectoryWorkspace: vi.fn(),
    createPaseoWorktreeWorkspace: vi.fn(),
    archiveWorkspace: vi.fn(),
  } as unknown as ScheduleServiceOptions;
  let service = new ScheduleService(options);
  const lease: ScheduleResponsibilityLease = {
    initializationAdmission: { assertCurrent: vi.fn() },
    assertCanRun: vi.fn(),
    assertAdmissionCurrent: vi.fn(async () => {}),
    settled: vi.fn(async () => {}),
    deferred: vi.fn(async () => {}),
    release: vi.fn(),
  };
  const beforeClaim = vi.fn(async () => "run" as const),
    begin = vi.fn(async () => lease);
  const admission = () => service.setResponsibilityAdmission({ beforeClaim, begin });
  const reserve = () =>
    service.reserveResponsibilityWake(
      {
        id: `song-responsibility-${randomUUID()}`,
        requestDigest: "a".repeat(64),
        agentId,
        at: "2026-10-20T01:01:00Z",
        prompt: "Observe exact responsibility",
      },
      () => {},
    );
  onTestFinished(async () => {
    await service.stop();
    await rm(home, { recursive: true, force: true });
  });
  return {
    get service() {
      return service;
    },
    store: new ScheduleStore(join(home, "schedules"), logger),
    options,
    reserve,
    runner,
    beforeClaim,
    begin,
    lease,
    admission,
    busy: (value: boolean) => {
      busy = value;
    },
    pending: (value: boolean) => {
      pending = value;
    },
    advance: () => {
      now = new Date("2026-10-20T02:00:00Z");
    },
    restart: async () => {
      await service.stop();
      service = new ScheduleService(options);
      await service.start();
      await service.stop();
    },
  };
}
test("trusted wake carries original principal, quiet completion and notification deferral through native dispatch", async () => {
  const f = await fixture(true);
  f.lease.runOptions = { restartPrincipalId: "actual-original-principal", isRestartRecovery: true };
  vi.mocked(ensureAgentLoaded).mockResolvedValue({
    id: agentId,
    provider: "claude",
    workspaceId: null,
  } as Awaited<ReturnType<typeof ensureAgentLoaded>>);
  vi.mocked(startAgentRun).mockImplementation(async (controller, id, prompt, _logger, options) => {
    for await (const _event of controller.streamAgent(id, prompt, options?.runOptions)) {
      /* canonical iterator owns receipt */
    }
    return { disposition: "turn_started" };
  });
  await f.reserve();
  f.admission();
  f.advance();
  await f.service.tick();
  expect(ensureAgentLoaded).toHaveBeenCalledWith(
    agentId,
    expect.objectContaining({ initializationAdmission: f.lease.initializationAdmission }),
  );
  expect(startAgentRun).toHaveBeenCalledWith(
    expect.anything(),
    agentId,
    expect.anything(),
    expect.anything(),
    expect.objectContaining({
      replaceRunning: false,
      runOptions: expect.objectContaining({
        restartPrincipalId: "actual-original-principal",
        isRestartRecovery: true,
        suppressRoutineCompletion: true,
        deferSystemNotifications: true,
        goalUserRequest: false,
        assertCanRun: expect.any(Function),
        assertAdmissionCurrent: expect.any(Function),
        clientMessageId: expect.stringMatching(/^lyre\.schedule-run:/),
      }),
    }),
  );
  expect(f.lease.settled).toHaveBeenCalledWith("succeeded");
});
test("one-shot eligibility remains overdue across restart, then fires exactly once", async () => {
  const f = await fixture();
  const record = await f.service.create({
    prompt: "once",
    cadence: { type: "at", at: "2026-10-20T01:01:00Z" },
    target: { type: "agent", agentId },
  });
  f.advance();
  await f.restart();
  expect((await f.service.inspect(record.id)).nextRunAt).toBe(record.nextRunAt);
  await f.service.tick();
  await f.service.tick();
  expect(f.runner).toHaveBeenCalledOnce();
  expect(await f.service.inspect(record.id)).toMatchObject({
    status: "completed",
    nextRunAt: null,
    runs: [{ status: "succeeded" }],
  });
});

test("responsibility settlement failure after canonical success preserves one successful outcome and releases its lease", async () => {
  // Run receipts need the original workspace, which only native dispatch records.
  const f = await fixture(true);
  vi.mocked(startAgentRun).mockClear();
  vi.mocked(ensureAgentLoaded).mockResolvedValue({
    id: agentId,
    provider: "claude",
    workspaceId: null,
  } as Awaited<ReturnType<typeof ensureAgentLoaded>>);
  vi.mocked(startAgentRun).mockImplementation(async (controller, id, prompt, _logger, options) => {
    for await (const _event of controller.streamAgent(id, prompt, options?.runOptions)) {
      /* canonical iterator owns receipt */
    }
    return { disposition: "turn_started" };
  });
  const receipt = vi.fn(async (_value: ScheduleRunReceipt) => {});
  f.options.recordRunReceipt = receipt;
  // The fixture's current service captured its original options. Install the
  // existing receipt owner through a fresh ordinary service before reserving.
  await f.restart();
  f.admission();
  const record = await f.reserve();
  const error = new Error("responsibility-metadata-unavailable");
  vi.mocked(f.lease.settled).mockRejectedValueOnce(error);
  f.advance();
  await expect(f.service.tick()).rejects.toBe(error);
  expect(await f.service.inspect(record.id)).toMatchObject({
    status: "completed",
    runs: [{ status: "succeeded", output: "Done", error: null }],
  });
  expect(f.lease.settled).toHaveBeenCalledExactlyOnceWith("succeeded");
  expect(f.lease.release).toHaveBeenCalledOnce();
  expect(receipt.mock.calls.filter(([value]) => value.status === "failed")).toHaveLength(0);
  expect(receipt.mock.calls.filter(([value]) => value.status === "succeeded")).toHaveLength(1);
  await f.service.tick();
  expect(startAgentRun).toHaveBeenCalledOnce();
});
test("reserved exact identity replays across service restart and refuses changed digest", async () => {
  const f = await fixture(),
    record = await f.reserve();
  await f.restart();
  const input = {
    id: record.id,
    requestDigest: "a".repeat(64),
    agentId,
    at: "2026-10-20T01:01:00Z",
    prompt: "Observe exact responsibility",
  };
  expect((await f.service.reserveResponsibilityWake(input, () => {})).id).toBe(record.id);
  await expect(
    f.service.reserveResponsibilityWake({ ...input, requestDigest: "b".repeat(64) }, () => {}),
  ).rejects.toThrow("CONFLICT");
  expect(await f.service.list()).toHaveLength(1);
});
test("reserved schedule without trusted host admission always defers", async () => {
  const f = await fixture(),
    record = await f.reserve();
  f.advance();
  await f.service.tick();
  expect(f.runner).not.toHaveBeenCalled();
  expect((await f.service.inspect(record.id)).runs).toEqual([]);
});
test.each(["busy", "pending"] as const)(
  "%s canonical target retains due cursor and budget",
  async (condition) => {
    const f = await fixture(),
      record = await f.reserve();
    f.admission();
    f[condition](true);
    f.advance();
    await f.service.tick();
    expect(await f.service.inspect(record.id)).toMatchObject({
      nextRunAt: record.nextRunAt,
      runs: [],
    });
    expect(f.begin).not.toHaveBeenCalled();
    f[condition](false);
    await f.service.tick();
    expect(f.runner).toHaveBeenCalledOnce();
    expect(f.lease.settled).toHaveBeenCalledWith("succeeded");
  },
);
test("a user turn starting after durable responsibility admission refunds exact eligibility", async () => {
  const f = await fixture(),
    record = await f.reserve();
  f.admission();
  f.advance();
  f.begin.mockImplementation(async () => {
    f.busy(true);
    return f.lease;
  });
  await f.service.tick();
  expect(f.runner).not.toHaveBeenCalled();
  expect(f.lease.deferred).toHaveBeenCalledOnce();
  expect(await f.service.inspect(record.id)).toMatchObject({
    nextRunAt: record.nextRunAt,
    runs: [],
  });
  f.busy(false);
  f.begin.mockResolvedValue(f.lease);
  await f.service.tick();
  expect(f.runner).toHaveBeenCalledOnce();
});
test("revocation after claim denies runner and records uncertain attempt without another wake", async () => {
  const f = await fixture(),
    record = await f.reserve();
  f.admission();
  f.advance();
  f.begin.mockRejectedValue(new Error("SONG_RESPONSIBILITY_STALE"));
  await f.service.tick();
  await f.service.tick();
  expect(f.runner).not.toHaveBeenCalled();
  expect(await f.service.inspect(record.id)).toMatchObject({
    status: "completed",
    runs: [{ status: "failed" }],
  });
});
test("interrupted one-shot is terminal after restart and cannot automatically replay", async () => {
  const f = await fixture(),
    record = await f.reserve();
  await f.store.update(record.id, (current) => ({
    ...current,
    nextRunAt: null,
    runs: [
      {
        id: "interrupted",
        scheduledFor: record.nextRunAt!,
        startedAt: record.nextRunAt!,
        endedAt: null,
        status: "running",
        agentId,
        output: null,
        error: null,
      },
    ],
  }));
  f.advance();
  await f.restart();
  f.admission();
  await f.service.tick();
  expect(f.runner).not.toHaveBeenCalled();
  expect(await f.service.inspect(record.id)).toMatchObject({
    status: "completed",
    runs: [{ status: "failed" }],
  });
});
test("generic schedule tools cannot edit, resume, delete or manually replay reserved wakes", async () => {
  const f = await fixture(),
    record = await f.reserve();
  await expect(f.service.update({ id: record.id, prompt: "changed" })).rejects.toThrow(
    "CONTROL_REQUIRED",
  );
  await expect(f.service.resume(record.id)).rejects.toThrow("CONTROL_REQUIRED");
  await expect(f.service.delete(record.id)).rejects.toThrow("CONTROL_REQUIRED");
  await expect(f.service.runOnce(record.id)).rejects.toThrow("CONTROL_REQUIRED");
});
