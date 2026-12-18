import { expect, test, vi } from "vitest";
import type { StoredAgentRecord } from "../agent-storage.js";
import {
  AgentRestartRecovery,
  RESTART_RECOVERY_PROMPT,
  resolveRestartRecoveryPrompt,
  type RestartRecoveryAdmission,
  type RestartRecoveryGuard,
} from "./index.js";

function record(overrides: Record<string, unknown> = {}) {
  return {
    id: "agent-1",
    provider: "codex",
    cwd: "/project",
    workspaceId: "workspace-1",
    createdAt: "2026-10-07T00:00:00Z",
    updatedAt: "2026-10-07T00:00:00Z",
    lastStatus: "closed",
    persistence: { provider: "codex", sessionId: "native-1" },
    restartRecovery: { turnId: "interrupted-1" },
    labels: {},
    ...overrides,
  } as StoredAgentRecord;
}

function guard(): RestartRecoveryGuard {
  return Object.assign(() => {}, {
    placement: {
      workspaceId: "workspace-1",
      projectId: "project-1",
      workspaceCwd: "/project",
      projectRoot: "/project",
      executionCwd: "/project",
    },
    assertExecutionPlacement: vi.fn(async () => {}),
    assertInitializationPlacement: vi.fn(async () => {}),
    assertInitializationCurrent: vi.fn(() => {}),
  });
}

function harness(records = [record()]) {
  const running = new Set<string>();
  // Stands in for the live daemon config store that bootstrap reads at continue time.
  const config: { resumePrompt?: string } = {};
  const setting = { enabled: true };
  const deps = {
    enabled: () => setting.enabled,
    claim: vi.fn(async (id: string) => {
      const found = records.find((item) => item.id === id);
      if (found) found.restartRecovery = { ...found.restartRecovery, resumed: true };
      return found ?? null;
    }),
    abandon: vi.fn(async (_id: string) => {}),
    prompt: () => resolveRestartRecoveryPrompt(config.resumePrompt),
    list: vi.fn(async () => records),
    get: vi.fn(async (id: string) => records.find((item) => item.id === id) ?? null),
    isRunning: (id: string) => running.has(id),
    restore: vi.fn(async (_id: string) => {}),
    authorize: vi.fn(async () => guard()),
    continue: vi.fn(async (_id: string, _prompt: string, admission: RestartRecoveryAdmission) => {
      await admission.assertAdmissionCurrent();
      admission.assertCanRun();
    }),
    failed: vi.fn(async (_id: string, _code: string) => {}),
    warn: vi.fn(),
  };
  return { deps, running, config, setting, recovery: new AgentRestartRecovery(deps) };
}

function sentPrompts(h: ReturnType<typeof harness>): string[] {
  return h.deps.continue.mock.calls.map(([, prompt]) => prompt);
}

test("an unset resume prompt continues with the built-in prompt", async () => {
  const h = harness();
  await h.recovery.start();
  expect(sentPrompts(h)).toEqual([RESTART_RECOVERY_PROMPT]);
});

test.each(["Resume working.", "  Resume working.\n"])(
  "the default resume prompt %j continues with the built-in prompt",
  async (resumePrompt) => {
    const h = harness();
    h.config.resumePrompt = resumePrompt;
    await h.recovery.start();
    expect(sentPrompts(h)).toEqual([RESTART_RECOVERY_PROMPT]);
  },
);

test.each(["", "   ", "\n\t "])(
  "a blank resume prompt %j continues with the built-in prompt",
  async (resumePrompt) => {
    const h = harness();
    h.config.resumePrompt = resumePrompt;
    await h.recovery.start();
    expect(sentPrompts(h)).toEqual([RESTART_RECOVERY_PROMPT]);
  },
);

test("a customised resume prompt is sent exactly as written, once", async () => {
  const h = harness();
  h.config.resumePrompt = "  Pick up where you left off.\n";
  await h.recovery.start();
  await h.recovery.start();
  expect(sentPrompts(h)).toEqual(["  Pick up where you left off.\n"]);
});

test("a resume prompt changed after startup applies to the recovery that follows", async () => {
  const h = harness();
  h.config.resumePrompt = "Prompt at startup.";
  h.deps.restore.mockImplementation(async () => {
    h.config.resumePrompt = "Prompt changed while restoring.";
  });
  await h.recovery.start();
  expect(sentPrompts(h)).toEqual(["Prompt changed while restoring."]);
});

test("continues only unfinished conversations, with the same identity and fresh authorization", async () => {
  const h = harness();
  await h.recovery.start();
  expect(h.deps.restore).toHaveBeenCalledExactlyOnceWith(
    "agent-1",
    expect.objectContaining({ recheck: expect.any(Function), assertCurrent: expect.any(Function) }),
  );
  expect(h.deps.authorize).toHaveBeenCalledTimes(2);
  expect(h.deps.continue).toHaveBeenCalledWith(
    "agent-1",
    RESTART_RECOVERY_PROMPT,
    expect.objectContaining({
      assertCanRun: expect.any(Function),
      assertAdmissionCurrent: expect.any(Function),
    }),
  );
  await h.recovery.start();
  expect(h.deps.continue).toHaveBeenCalledOnce();
});

test.each([
  { restartRecovery: undefined, lastStatus: "idle" },
  { restartRecovery: undefined, lastStatus: "closed" },
  { restartRecovery: undefined, lastStatus: "error" },
  { archivedAt: "2026-10-07T00:00:00Z" },
  { internal: true },
  { persistence: null },
  { restartRecovery: { requiresLiveSession: true } },
])("does not launch ineligible work: %j", async (override) => {
  const h = harness([record(override)]);
  await h.recovery.start();
  expect(h.deps.restore).not.toHaveBeenCalled();
  expect(h.deps.continue).not.toHaveBeenCalled();
});

test("recovers legacy crash records whose last status was running", async () => {
  const saved = record({ lastStatus: "running", restartRecovery: undefined });
  const h = harness([saved]);
  h.deps.restore.mockImplementation(async () => {
    saved.lastStatus = "idle";
  });
  await h.recovery.start();
  expect(h.deps.continue).toHaveBeenCalledOnce();
});

test.each(["archive", "stop", "new-turn"])(
  "a concurrent %s wins during restoration",
  async (action) => {
    const saved = record();
    const h = harness([saved]);
    h.deps.restore.mockImplementation(async () => {
      if (action === "archive") saved.archivedAt = "2026-10-07T00:00:00Z";
      else if (action === "stop") saved.restartRecovery = undefined;
      else h.running.add(saved.id);
    });
    await h.recovery.start();
    expect(h.deps.continue).not.toHaveBeenCalled();
  },
);

test("one failed provider does not prevent other agents from continuing", async () => {
  const h = harness([record(), record({ id: "agent-2" })]);
  h.deps.restore.mockImplementation(async (id) => {
    if (id === "agent-1") throw new Error("private/path/token");
  });
  await h.recovery.start();
  expect(h.deps.failed).toHaveBeenCalledExactlyOnceWith("agent-1", "AGENT_RESTART_RECOVERY_FAILED");
  expect(h.deps.continue).toHaveBeenCalledWith(
    "agent-2",
    RESTART_RECOVERY_PROMPT,
    expect.objectContaining({
      assertCanRun: expect.any(Function),
      assertAdmissionCurrent: expect.any(Function),
    }),
  );
  expect(JSON.stringify(h.deps.warn.mock.calls)).not.toContain("private/path/token");
});

test("shutdown cancels queued recovery and the final authority check", async () => {
  const h = harness([record(), record({ id: "agent-2" }), record({ id: "agent-3" })]);
  h.deps.restore.mockImplementation(async () => h.recovery.stop());
  await h.recovery.start();
  expect(h.deps.restore).toHaveBeenCalledOnce();
  expect(h.deps.continue).not.toHaveBeenCalled();
  expect(h.deps.failed).not.toHaveBeenCalled();
});

test("authorization failure after restore starts no provider turn", async () => {
  const h = harness();
  h.deps.authorize.mockResolvedValueOnce(guard()).mockRejectedValueOnce(new Error("revoked"));
  await h.recovery.start();
  expect(h.deps.continue).not.toHaveBeenCalled();
  expect(h.deps.failed).toHaveBeenCalledOnce();
});
