import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { expect, onTestFinished, test, vi } from "vitest";
import { createTestLogger } from "../../test-utils/test-logger.js";
import { AgentManager } from "./agent-manager.js";
import { AgentStorage } from "./agent-storage.js";
import { type HostMemorySnapshot } from "./idle-runtime/index.js";
import type { ChatUnloadSettings } from "../../features/conversations/chat-unloading/index.js";
import { ensureAgentLoaded } from "./agent-loading.js";
import { startAgentRun } from "./agent-prompt.js";
import { ScheduleService } from "../schedule/service.js";
import { wrapSessionProvider } from "./provider-session-mapping.js";
import type { AgentClient, AgentSession, AgentStreamEvent } from "./agent-sdk-types.js";
import type { ImagePromptValidator } from "../../features/file-previews/image-input/index.js";
import { createTempDir, removeTempDir } from "../../test-utils/temp-dir.js";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

async function harness(
  imageValidator?: ImagePromptValidator,
  missingProof?: "external" | "schedule",
) {
  const root = await createTempDir("amble-idle-runtime-", { cleanup: "manual" });
  const logger = createTestLogger();
  const storage = new AgentStorage(join(root, "agents"), logger);
  let now = 0;
  const settings: ChatUnloadSettings = {};
  let externalWork = false;
  let scheduleActive = false;
  let scheduleRevision = 0;
  let memory: HostMemorySnapshot | null = { availableBytes: 50, totalBytes: 100 };
  const sessions: ReturnType<typeof makeSession>[] = [];
  function makeSession(id = randomUUID()) {
    const subscribers = new Set<(event: AgentStreamEvent) => void>();
    const emit = (event: AgentStreamEvent) => {
      for (const callback of subscribers) callback(event);
    };
    const session = {
      provider: "codex",
      id,
      capabilities: {
        supportsStreaming: true,
        supportsSessionPersistence: true,
        supportsDynamicModes: false,
        supportsMcpServers: false,
        supportsReasoningStream: false,
        supportsToolInvocations: true,
      },
      run: async () => ({ sessionId: id, finalText: "", timeline: [] }),
      startTurn: vi.fn(async () => {
        const turnId = randomUUID();
        setTimeout(() => emit({ type: "turn_completed", provider: "codex", turnId }), 0);
        return { turnId };
      }),
      subscribe: (callback: (event: AgentStreamEvent) => void) => {
        subscribers.add(callback);
        return () => {
          subscribers.delete(callback);
        };
      },
      async *streamHistory() {},
      getRuntimeInfo: async () => ({ provider: "codex", sessionId: id }),
      getAvailableModes: async () => [],
      getCurrentMode: async () => null,
      setMode: vi.fn(async () => {}),
      getPendingPermissions: () => [],
      respondToPermission: vi.fn(async () => {}),
      describePersistence: () => ({ provider: "codex", sessionId: id }),
      interrupt: async () => {},
      close: vi.fn(async () => {}),
      getIdleRuntimeReleaseSafety: vi.fn(async (): Promise<"safe" | "busy" | "unknown"> => "safe"),
      emit,
    } satisfies AgentSession & { emit: typeof emit };
    sessions.push(session);
    return session;
  }
  const first = makeSession();
  let created = 0;
  const resume = vi.fn(async (handle: { sessionId: string }) => makeSession(handle.sessionId));
  const client: AgentClient = {
    provider: "codex",
    capabilities: first.capabilities,
    isAvailable: async () => true,
    createSession: async () => (created++ === 0 ? first : makeSession()),
    resumeSession: resume,
  };
  const manager = new AgentManager({
    clients: { codex: client },
    registry: storage,
    logger,
    idleRuntimeClock: () => now,
    idleRuntimeMemory: () => memory,
    idleRuntimeSettings: () => settings,
    idleRuntimeHasExternalWork: missingProof === "external" ? undefined : () => externalWork,
    idleRuntimeScheduleGuard:
      missingProof === "schedule"
        ? undefined
        : async () => {
            const revision = scheduleRevision;
            return () => !scheduleActive && revision === scheduleRevision;
          },
    imageValidator,
    authorizeManagedGoal: async () => ({ assertCanRun: () => {} }),
    deferGoalContinuation: () => true,
  });
  const agent = await manager.createAgent({ provider: "codex", cwd: root }, undefined, {
    workspaceId: "workspace-1",
    labels: { example: "keep", "amble.chat.visibility": '{"visible":false,"changeId":"fixture"}' },
    initialTitle: "Keep my chat",
  });
  onTestFinished(async () => {
    manager.prepareForShutdown();
    for (const session of sessions) session.close.mockResolvedValue();
    for (const current of manager.listAgents()) await manager.closeAgent(current.id);
    await manager.flushForShutdown();
    await removeTempDir(root);
  });
  return {
    manager,
    storage,
    logger,
    agent,
    first,
    sessions,
    resume,
    settings,
    setExternalWork: (value: boolean) => {
      externalWork = value;
    },
    setSchedule: (value: boolean) => {
      scheduleActive = value;
      scheduleRevision++;
    },
    setMemory: (next: HostMemorySnapshot | null) => {
      memory = next;
    },
    advance: (ms = 10 * 60_000) => {
      now += ms;
    },
  };
}

test("a Cloud Bot denies a native permission request and reports it without waiting", async () => {
  const h = await harness();
  h.manager.setCloudBotPermissionPolicy(async (agentId) =>
    agentId === h.agent.id ? "deny" : "allow",
  );
  h.first.emit({
    type: "permission_requested",
    provider: "codex",
    request: {
      id: "native-permission-1",
      provider: "codex",
      name: "Run a shell command",
      kind: "tool",
    },
  });

  await vi.waitFor(() =>
    expect(h.first.respondToPermission).toHaveBeenCalledWith(
      "native-permission-1",
      expect.objectContaining({ behavior: "deny" }),
    ),
  );
  expect(h.manager.getAgent(h.agent.id)?.pendingPermissions.size).toBe(0);
  await vi.waitFor(async () => {
    expect(await h.manager.getTimeline(h.agent.id)).toContainEqual(
      expect.objectContaining({
        type: "notification",
        message: expect.stringContaining("Cloud run refused a native permission request"),
      }),
    );
  });
});

test("a Cloud Bot policy that allows keeps the ordinary pending prompt", async () => {
  const h = await harness();
  h.manager.setCloudBotPermissionPolicy(async () => "allow");
  h.first.emit({
    type: "permission_requested",
    provider: "codex",
    request: {
      id: "native-permission-2",
      provider: "codex",
      name: "Ask the person",
      kind: "question",
    },
  });

  await vi.waitFor(() => expect(h.manager.getAgent(h.agent.id)?.pendingPermissions.size).toBe(1));
  expect(h.first.respondToPermission).not.toHaveBeenCalled();
});

test.each(["external", "schedule"] as const)(
  "missing %s inspection retains hidden chats",
  async (missingProof) => {
    const h = await harness(undefined, missingProof);
    h.advance();
    expect(await h.manager.releaseIdleAgentRuntimes()).toBe(0);
    expect(await h.manager.unloadAgent(h.agent.id, () => {})).toBe(false);
    expect(h.first.getIdleRuntimeReleaseSafety).not.toHaveBeenCalled();
    expect(h.first.close).not.toHaveBeenCalled();
  },
);

test("hidden idle release waits ten minutes and preserves history, identity, labels and metadata", async () => {
  const h = await harness();
  await h.manager.appendTimelineItem(h.agent.id, { type: "assistant_message", text: "saved" });
  await h.manager.flush();
  const before = await h.storage.get(h.agent.id);
  h.advance(10 * 60_000 - 1);
  expect(await h.manager.releaseIdleAgentRuntimes()).toBe(0);
  h.advance(1);
  expect(await h.manager.releaseIdleAgentRuntimes()).toBe(1);
  expect(h.first.close).toHaveBeenCalledOnce();
  const after = await h.storage.get(h.agent.id);
  expect(after).toMatchObject({
    id: h.agent.id,
    lastStatus: "closed",
    title: before!.title,
    workspaceId: "workspace-1",
    labels: { example: "keep" },
    persistence: before!.persistence,
    updatedAt: before!.updatedAt,
    requiresAttention: before!.requiresAttention,
  });
  await ensureAgentLoaded(h.agent.id, {
    agentManager: h.manager,
    agentStorage: h.storage,
    logger: h.logger,
  });
  expect(h.resume).toHaveBeenCalledOnce();
  expect(await h.manager.getTimeline(h.agent.id)).toContainEqual({
    type: "assistant_message",
    text: "saved",
  });
});

test("visible and unknown chats stay resident even after an hour by default", async () => {
  const h = await harness();
  await h.manager.setLabels(h.agent.id, { "amble.chat.visibility": '{"visible":true}' });
  h.advance(2 * 60 * 60_000);
  expect(await h.manager.releaseIdleAgentRuntimes()).toBe(0);
  await h.manager.setLabels(h.agent.id, { "amble.chat.visibility": "invalid" });
  expect(await h.manager.releaseIdleAgentRuntimes()).toBe(0);
  expect(h.first.close).not.toHaveBeenCalled();
});

test("disabled policy and configured grace apply before native inspection", async () => {
  const h = await harness();
  h.settings.autoUnloadHiddenChats = false;
  h.advance();
  expect(await h.manager.releaseIdleAgentRuntimes()).toBe(0);
  h.settings.autoUnloadHiddenChats = true;
  h.settings.hiddenChatUnloadGraceMinutes = 30;
  expect(await h.manager.releaseIdleAgentRuntimes()).toBe(0);
  expect(h.first.getIdleRuntimeReleaseSafety).not.toHaveBeenCalled();
  h.advance(20 * 60_000);
  expect(await h.manager.releaseIdleAgentRuntimes()).toBe(1);
});

test.each(["external", "schedule"])(
  "live %s work blocks automatic and explicit unload",
  async (kind) => {
    const h = await harness();
    if (kind === "external") h.setExternalWork(true);
    else h.setSchedule(true);
    h.advance();
    expect(await h.manager.releaseIdleAgentRuntimes()).toBe(0);
    expect(await h.manager.unloadAgent(h.agent.id, () => {})).toBe(false);
    expect(h.first.close).not.toHaveBeenCalled();
  },
);

test.each(["visibility", "settings", "schedule", "terminal"])(
  "%s changes during native inspection invalidate close",
  async (kind) => {
    const h = await harness();
    h.advance();
    let reopen: Promise<void> | undefined;
    h.first.getIdleRuntimeReleaseSafety.mockImplementation(async () => {
      if (kind === "visibility")
        reopen = h.manager.updateAgentMetadata(h.agent.id, {
          labels: { "amble.chat.visibility": '{"visible":true}' },
        });
      if (kind === "settings") h.settings.autoUnloadHiddenChats = false;
      if (kind === "schedule") h.setSchedule(true);
      if (kind === "terminal") h.setExternalWork(true);
      return "safe";
    });
    expect(await h.manager.releaseIdleAgentRuntimes()).toBe(0);
    await reopen;
    expect(h.first.close).not.toHaveBeenCalled();
  },
);

test("explicit unload releases a finished hidden chat with automation off and transparently resumes on prompt", async () => {
  const h = await harness();
  h.settings.autoUnloadHiddenChats = false;
  h.advance();
  const before = await h.storage.get(h.agent.id);
  expect(await h.manager.unloadAgent(h.agent.id, () => {})).toBe(true);
  expect(await h.storage.get(h.agent.id)).toMatchObject({
    labels: before!.labels,
    workspaceId: before!.workspaceId,
    title: before!.title,
  });
  expect(await h.manager.unloadAgent(h.agent.id, () => {})).toBe(false);
  await h.manager.runAgent(h.agent.id, "continue same chat");
  expect(h.resume).toHaveBeenCalledOnce();
  expect(h.manager.getAgent(h.agent.id)?.persistence?.sessionId).toBe(h.first.id);
});

test("permission revocation during inspection blocks explicit unload", async () => {
  const h = await harness();
  h.advance();
  let allowed = true;
  h.first.getIdleRuntimeReleaseSafety.mockImplementation(async () => {
    allowed = false;
    return "safe";
  });
  await expect(
    h.manager.unloadAgent(h.agent.id, () => {
      if (!allowed) throw new Error("CHAT_UNLOAD_ACCESS_DENIED");
    }),
  ).rejects.toThrow("CHAT_UNLOAD_ACCESS_DENIED");
  expect(h.first.close).not.toHaveBeenCalled();
});

test("a heartbeat targeting an unloaded chat resumes its durable provider conversation", async () => {
  const h = await harness();
  h.advance();
  expect(await h.manager.unloadAgent(h.agent.id, () => {})).toBe(true);
  let now = new Date("2026-10-22T00:00:00.000Z");
  const notUsed = async (): Promise<never> => {
    throw new Error("Unexpected new-agent workspace");
  };
  const service = new ScheduleService({
    ambleHome: h.agent.cwd,
    logger: h.logger,
    agentManager: h.manager,
    agentStorage: h.storage,
    createAgent: notUsed,
    createDirectoryWorkspace: notUsed,
    createAmbleWorktreeWorkspace: notUsed,
    archiveWorkspace: async () => {},
    now: () => now,
  });
  onTestFinished(() => service.stop());
  const schedule = await service.create({
    prompt: "Check the saved task",
    cadence: { type: "every", everyMs: 60_000 },
    target: { type: "agent", agentId: h.agent.id },
    maxRuns: 1,
  });
  now = new Date(now.getTime() + 60_000);
  await service.tick();
  expect((await service.inspect(schedule.id)).runs[0]?.status).toBe("succeeded");
  expect(h.resume).toHaveBeenCalledOnce();
  expect(h.manager.getAgent(h.agent.id)?.persistence?.sessionId).toBe(h.first.id);
});

test.each(["visible", "unknown"] as const)(
  "explicit unload cannot bypass grace or %s-chat protection",
  async (visibility) => {
    const h = await harness();
    h.advance(10 * 60_000 - 1);
    expect(await h.manager.unloadAgent(h.agent.id, () => {})).toBe(false);
    h.advance(1);
    await h.manager.setLabels(h.agent.id, {
      "amble.chat.visibility": visibility === "visible" ? '{"visible":true}' : "invalid",
    });
    h.advance(2 * 60 * 60_000);
    expect(await h.manager.unloadAgent(h.agent.id, () => {})).toBe(false);
    expect(h.first.close).not.toHaveBeenCalled();
    await advanceToPressureCleanup(h, visibility);
    expect(await h.manager.unloadAgent(h.agent.id, () => {})).toBe(true);
  },
);

async function advanceToPressureCleanup(
  h: Awaited<ReturnType<typeof harness>>,
  visibility: "visible" | "unknown" = "visible",
) {
  h.settings.unloadChatsUnderMemoryPressure = true;
  await h.manager.setLabels(h.agent.id, {
    "amble.chat.visibility": visibility === "visible" ? '{"visible":true}' : "invalid",
  });
  h.setMemory({ availableBytes: 10, totalBytes: 100 });
  for (let minute = 0; minute < 10; minute++) {
    if (minute) h.advance(60_000);
    expect(await h.manager.releaseIdleAgentRuntimes()).toBe(0);
  }
  h.advance(60_000);
}

test.each(["visible", "unknown"] as const)(
  "opted-in memory pressure releases a safe ten-minute-idle %s runtime and resumes its saved chat",
  async (visibility) => {
    const h = await harness();
    await h.manager.appendTimelineItem(h.agent.id, {
      type: "assistant_message",
      text: "keep history",
    });
    await advanceToPressureCleanup(h, visibility);
    expect(await h.manager.releaseIdleAgentRuntimes()).toBe(1);
    expect(h.first.close).toHaveBeenCalledOnce();
    await h.manager.runAgent(h.agent.id, "continue");
    expect(h.resume).toHaveBeenCalledOnce();
    expect(h.manager.getAgent(h.agent.id)?.persistence?.sessionId).toBe(h.first.id);
    expect(await h.manager.getTimeline(h.agent.id)).toContainEqual({
      type: "assistant_message",
      text: "keep history",
    });
  },
);

test.each(["visible", "unknown"] as const)(
  "sustained pressure cannot unload a %s chat after its opt-in is withdrawn",
  async (visibility) => {
    const h = await harness();
    await advanceToPressureCleanup(h, visibility);
    h.settings.unloadChatsUnderMemoryPressure = false;
    expect(await h.manager.releaseIdleAgentRuntimes()).toBe(0);
    expect(h.first.close).not.toHaveBeenCalled();
  },
);

test.each(["busy", "unknown", "unsupported"] as const)(
  "memory pressure never overrides provider safety: %s",
  async (safety) => {
    const h = await harness();
    await advanceToPressureCleanup(h);
    if (safety === "unsupported") (h.first as AgentSession).getIdleRuntimeReleaseSafety = undefined;
    else h.first.getIdleRuntimeReleaseSafety.mockResolvedValue(safety);
    expect(await h.manager.releaseIdleAgentRuntimes()).toBe(0);
    expect(h.first.close).not.toHaveBeenCalled();
  },
);

test("memory recovery during provider inspection cancels early cleanup", async () => {
  const h = await harness();
  await advanceToPressureCleanup(h);
  h.first.getIdleRuntimeReleaseSafety.mockImplementation(async () => {
    h.setMemory({ availableBytes: 50, totalBytes: 100 });
    return "safe";
  });
  expect(await h.manager.releaseIdleAgentRuntimes()).toBe(0);
  expect(h.first.close).not.toHaveBeenCalled();
});

test("new work during a pressure inspection keeps the runtime alive", async () => {
  const h = await harness();
  await advanceToPressureCleanup(h);
  h.first.getIdleRuntimeReleaseSafety.mockImplementation(async () => {
    h.manager.noteAgentActivity(h.agent.id);
    return "safe";
  });
  expect(await h.manager.releaseIdleAgentRuntimes()).toBe(0);
  expect(h.first.close).not.toHaveBeenCalled();
});

test.each(["normal", "pressure"] as const)(
  "an active host-managed goal between turns prevents %s cleanup",
  async (policy) => {
    const h = await harness();
    await startAgentRun(h.manager, h.agent.id, "/goal Preserve useful work", h.logger);
    await vi.waitFor(() =>
      expect(h.manager.getAgent(h.agent.id)?.managedGoal?.goal.status).toBe("active"),
    );
    expect(h.first.startTurn).not.toHaveBeenCalled();
    if (policy === "pressure") await advanceToPressureCleanup(h);
    else h.advance();
    expect(await h.manager.releaseIdleAgentRuntimes()).toBe(0);
    expect(h.first.close).not.toHaveBeenCalled();
    expect(h.first.getIdleRuntimeReleaseSafety).not.toHaveBeenCalled();
  },
);

test("a managed child's active goal also protects its idle parent under memory pressure", async () => {
  const h = await harness();
  const child = await h.manager.createAgent(
    { provider: "codex", cwd: h.agent.config.cwd },
    undefined,
    {
      workspaceId: "workspace-1",
      labels: { "amble.parent-agent-id": h.agent.id },
    },
  );
  await startAgentRun(h.manager, child.id, "/goal Preserve child work", h.logger);
  await vi.waitFor(() =>
    expect(h.manager.getAgent(child.id)?.managedGoal?.goal.status).toBe("active"),
  );
  await advanceToPressureCleanup(h);
  expect(await h.manager.releaseIdleAgentRuntimes()).toBe(0);
  expect(h.first.close).not.toHaveBeenCalled();
  expect(h.sessions[1].close).not.toHaveBeenCalled();
});

test("image validation admitted while saving an idle snapshot is never canceled by cleanup", async () => {
  let validationEntered = false;
  const allowValidation = deferred<void>();
  let validationSignal: AbortSignal | undefined;
  const h = await harness({
    validate: async (prompt, options) => {
      validationSignal = options?.signal;
      validationEntered = true;
      await allowValidation.promise;
      return prompt;
    },
    dispose: () => {},
  });
  await h.manager.flush();
  h.advance();
  let saving = false;
  const allowSave = deferred<void>();
  const save = h.storage.applySnapshot.bind(h.storage);
  const pendingSave = vi
    .spyOn(h.storage, "applySnapshot")
    .mockImplementationOnce(async (...args) => {
      saving = true;
      await allowSave.promise;
      return save(...args);
    });
  let cleanup: Promise<{ value: number } | { error: unknown }> | undefined;
  let outcome: Promise<{ value: unknown } | { error: unknown }> | undefined;
  try {
    cleanup = h.manager.releaseIdleAgentRuntimes().then(
      (value) => ({ value }),
      (error: unknown) => ({ error }),
    );
    await vi.waitFor(() => expect(saving).toBe(true), { timeout: 1_000 });
    outcome = h.manager
      .validateImagePrompt(
        [{ type: "image", data: "fixture", mimeType: "image/png" }],
        undefined,
        h.agent.id,
      )
      .then(
        (value) => ({ value }),
        (error: unknown) => ({ error }),
      );
    await vi.waitFor(() => expect(validationEntered).toBe(true), { timeout: 1_000 });
    allowSave.resolve();
    expect(await cleanup).toEqual({ value: 0 });
    expect(validationSignal?.aborted).toBe(false);
    expect(h.first.close).not.toHaveBeenCalled();
  } finally {
    allowSave.resolve();
    allowValidation.resolve();
    pendingSave.mockRestore();
    await Promise.all([cleanup, outcome]);
  }
  expect(await outcome).toHaveProperty("value");
});

test.each(["busy", "unknown"] as const)(
  "provider %s is never permission to close",
  async (safety) => {
    const h = await harness();
    h.advance();
    h.first.getIdleRuntimeReleaseSafety.mockResolvedValue(safety);
    expect(await h.manager.releaseIdleAgentRuntimes()).toBe(0);
    expect(h.first.close).not.toHaveBeenCalled();
  },
);

test("a provider without inspection support remains resident", async () => {
  const h = await harness();
  h.advance();
  (h.first as AgentSession).getIdleRuntimeReleaseSafety = undefined;
  expect(await h.manager.releaseIdleAgentRuntimes()).toBe(0);
  expect(h.first.close).not.toHaveBeenCalled();
});

test("reading timeline does not reset inactivity; real demand does", async () => {
  const h = await harness();
  h.advance();
  h.manager.fetchTimeline(h.agent.id);
  h.manager.noteAgentActivity(h.agent.id);
  expect(await h.manager.releaseIdleAgentRuntimes()).toBe(0);
  h.advance();
  h.manager.fetchTimeline(h.agent.id);
  expect(await h.manager.releaseIdleAgentRuntimes()).toBe(1);
});

test("an accepted but not yet iterated prompt blocks cleanup", async () => {
  const h = await harness();
  const stream = h.manager.streamAgent(h.agent.id, "pending");
  h.advance();
  expect(await h.manager.releaseIdleAgentRuntimes()).toBe(0);
  for await (const _event of stream) {
    /* complete fixture run */
  }
  expect(h.first.close).not.toHaveBeenCalled();
});

test("activity arriving during provider inspection invalidates its snapshot", async () => {
  const h = await harness();
  h.advance();
  const inspected = deferred<void>();
  const safety = deferred<"safe">();
  h.first.getIdleRuntimeReleaseSafety.mockImplementation(async () => {
    inspected.resolve();
    return safety.promise;
  });
  const sweep = h.manager.releaseIdleAgentRuntimes();
  await inspected.promise;
  h.manager.noteAgentActivity(h.agent.id);
  safety.resolve("safe");
  expect(await sweep).toBe(0);
  expect(h.first.close).not.toHaveBeenCalled();
});

test("a late prompt waits for successful cleanup then resumes the same conversation", async () => {
  const h = await harness();
  h.advance();
  const entered = deferred<void>();
  const allowClose = deferred<void>();
  h.first.close.mockImplementation(async () => {
    entered.resolve();
    await allowClose.promise;
  });
  const sweep = h.manager.releaseIdleAgentRuntimes();
  await entered.promise;
  const result = h.manager.runAgent(h.agent.id, "continue");
  expect(h.resume).not.toHaveBeenCalled();
  expect(h.first.startTurn).not.toHaveBeenCalled();
  allowClose.resolve();
  expect(await sweep).toBe(1);
  await result;
  expect(h.resume).toHaveBeenCalledOnce();
  expect(h.sessions[1].startTurn).toHaveBeenCalledOnce();
  expect(h.manager.getAgent(h.agent.id)?.persistence?.sessionId).toBe(h.first.id);
});

test("failed cleanup retains ownership and a racing prompt cannot create another writer", async () => {
  const h = await harness();
  h.advance();
  const entered = deferred<void>();
  const allowClose = deferred<void>();
  h.first.close.mockImplementation(async () => {
    entered.resolve();
    await allowClose.promise;
    throw new Error("cleanup failed");
  });
  const sweep = h.manager.releaseIdleAgentRuntimes();
  await entered.promise;
  const result = h.manager.runAgent(h.agent.id, "continue");
  const rejected = expect(result).rejects.toThrow("cleanup failed");
  allowClose.resolve();
  await rejected;
  expect(await sweep).toBe(0);
  expect(h.manager.getAgent(h.agent.id)?.session).toBe(h.first);
  expect(h.resume).not.toHaveBeenCalled();
});

test("snapshot persistence failure prevents runtime release", async () => {
  const h = await harness();
  await h.manager.flush();
  h.advance();
  const failing = vi.spyOn(h.storage, "applySnapshot").mockRejectedValue(new Error("disk full"));
  expect(await h.manager.releaseIdleAgentRuntimes()).toBe(0);
  expect(h.first.close).not.toHaveBeenCalled();
  failing.mockRestore();
});

test("shutdown cancels idle maintenance", async () => {
  const h = await harness();
  h.advance();
  h.manager.prepareForShutdown();
  expect(await h.manager.releaseIdleAgentRuntimes()).toBe(0);
  expect(h.first.close).not.toHaveBeenCalled();
});

test("named account mapping preserves bound runtime inspection", async () => {
  const h = await harness();
  const mapped = wrapSessionProvider("cli-account-example", h.first);
  expect(await mapped.getIdleRuntimeReleaseSafety?.()).toBe("safe");
  expect(h.first.getIdleRuntimeReleaseSafety).toHaveBeenCalledOnce();
});

test("a prompt submitted after automatic closure resumes lazily and rechecks authorization", async () => {
  const h = await harness();
  h.advance();
  expect(await h.manager.releaseIdleAgentRuntimes()).toBe(1);
  const authorization = vi.fn(() => {
    throw new Error("access revoked");
  });
  const denied = h.manager.streamAgent(h.agent.id, "denied", { assertCanRun: authorization });
  expect(h.resume).not.toHaveBeenCalled();
  await expect(denied.next()).rejects.toThrow("access revoked");
  expect(h.resume).not.toHaveBeenCalled();
  await h.manager.runAgent(h.agent.id, "allowed");
  expect(h.resume).toHaveBeenCalledOnce();
});

test("an abandoned generator during cleanup never restarts a provider", async () => {
  const h = await harness();
  h.advance();
  const entered = deferred<void>();
  const allowed = deferred<void>();
  h.first.close.mockImplementation(async () => {
    entered.resolve();
    await allowed.promise;
  });
  const sweep = h.manager.releaseIdleAgentRuntimes();
  await entered.promise;
  const abandoned = h.manager.streamAgent(h.agent.id, "unused");
  allowed.resolve();
  await sweep;
  expect(h.resume).not.toHaveBeenCalled();
  await abandoned.return(undefined as never);
  expect(h.resume).not.toHaveBeenCalled();
});

test.each(["permission", "permission-response", "replacement"])(
  "host %s blocks cleanup",
  async (kind) => {
    const h = await harness();
    h.advance();
    const agent = h.manager.getAgent(h.agent.id)!;
    if (kind === "permission") agent.pendingPermissions.set("pending", { id: "pending" } as never);
    if (kind === "permission-response") agent.inFlightPermissionResponses.add("pending");
    if (kind === "replacement") {
      h.first.emit({ type: "turn_started", provider: "codex", turnId: "autonomous" });
      await h.manager.flush();
    }
    expect(await h.manager.releaseIdleAgentRuntimes()).toBe(0);
    expect(h.first.close).not.toHaveBeenCalled();
  },
);

test("queued notification ownership prevents idle release", async () => {
  const h = await harness();
  const agent = h.manager.getAgent(h.agent.id)!;
  agent.pendingPermissions.set("pending", { id: "pending" } as never);
  void h.manager.enqueueSystemNotification(h.agent.id, async () => "deferred");
  h.advance();
  expect(await h.manager.releaseIdleAgentRuntimes()).toBe(0);
  expect(h.first.close).not.toHaveBeenCalled();
});

test("successful shutdown remains resumable when its final status write fails", async () => {
  const h = await harness();
  await h.manager.flush();
  h.advance();
  const persist = h.storage.applySnapshot.bind(h.storage);
  const failClosed = vi
    .spyOn(h.storage, "applySnapshot")
    .mockImplementation(async (agent, options) => {
      if (agent.lifecycle === "closed") throw new Error("closed write failed");
      return persist(agent, options);
    });
  expect(await h.manager.releaseIdleAgentRuntimes()).toBe(1);
  expect(h.manager.getAgent(h.agent.id)).toBeNull();
  failClosed.mockRestore();
  await h.manager.runAgent(h.agent.id, "retry");
  expect(h.resume).toHaveBeenCalledOnce();
});

// The host keeps a runnable unarchived agent interactive on a history request; only a missing
// working directory (or an archived agent) loads as history, so the test removes it first.
test("a direct prompt promotes an already loaded history session", async () => {
  const h = await harness();
  const cwd = h.agent.config.cwd;
  await h.manager.closeAgent(h.agent.id);
  await removeTempDir(cwd);
  await ensureAgentLoaded(h.agent.id, {
    agentManager: h.manager,
    agentStorage: h.storage,
    logger: h.logger,
    purpose: "history",
  });
  expect(h.resume).toHaveBeenCalledTimes(1);
  const history = h.sessions[1];
  await mkdir(cwd, { recursive: true });
  await h.manager.runAgent(h.agent.id, "interactive");
  expect(history.startTurn).not.toHaveBeenCalled();
  expect(history.close).toHaveBeenCalledOnce();
  expect(h.resume).toHaveBeenCalledTimes(2);
});

const VISIBLE = { "amble.chat.visibility": '{"visible":true}' };
const MINUTE = 60_000;

test("the idle setting releases a visible chat after its wait, keeps history, and resumes on prompt", async () => {
  const h = await harness();
  h.settings.idleChatUnloadAfterMinutes = 2;
  await h.manager.setLabels(h.agent.id, VISIBLE);
  await h.manager.appendTimelineItem(h.agent.id, { type: "assistant_message", text: "saved" });
  await h.manager.flush();
  h.advance(2 * MINUTE - 1);
  expect(await h.manager.releaseIdleAgentRuntimes()).toBe(0);
  h.advance(1);
  expect(await h.manager.releaseIdleAgentRuntimes()).toBe(1);
  expect(h.first.close).toHaveBeenCalledOnce();
  expect(await h.storage.get(h.agent.id)).toMatchObject({
    lastStatus: "closed",
    labels: expect.objectContaining(VISIBLE),
  });
  await h.manager.runAgent(h.agent.id, "continue same chat");
  expect(h.resume).toHaveBeenCalledOnce();
  expect(await h.manager.getTimeline(h.agent.id)).toContainEqual({
    type: "assistant_message",
    text: "saved",
  });
});

test.each([undefined, 0])("idle setting %s (Off) keeps visible chats resident", async (minutes) => {
  const h = await harness();
  h.settings.idleChatUnloadAfterMinutes = minutes;
  await h.manager.setLabels(h.agent.id, VISIBLE);
  h.advance(2 * 60 * MINUTE);
  expect(await h.manager.releaseIdleAgentRuntimes()).toBe(0);
  expect(h.first.close).not.toHaveBeenCalled();
});

test("a longer idle setting never delays the hidden-chat grace", async () => {
  const h = await harness();
  h.settings.idleChatUnloadAfterMinutes = 30;
  h.advance(10 * MINUTE);
  expect(await h.manager.releaseIdleAgentRuntimes()).toBe(1);
});

test("a focused or draft chat reported in use restarts the idle wait", async () => {
  const h = await harness();
  h.settings.idleChatUnloadAfterMinutes = 2;
  await h.manager.setLabels(h.agent.id, VISIBLE);
  h.advance(2 * MINUTE);
  h.manager.noteAgentActivity(h.agent.id);
  expect(await h.manager.releaseIdleAgentRuntimes()).toBe(0);
  h.advance(2 * MINUTE - 1);
  h.manager.noteAgentActivity(h.agent.id);
  h.advance(2 * MINUTE - 1);
  expect(await h.manager.releaseIdleAgentRuntimes()).toBe(0);
  h.advance(1);
  expect(await h.manager.releaseIdleAgentRuntimes()).toBe(1);
});

test.each(["external", "schedule", "busy", "unknown"] as const)(
  "the idle setting never releases a visible chat with %s work",
  async (kind) => {
    const h = await harness();
    h.settings.idleChatUnloadAfterMinutes = 2;
    await h.manager.setLabels(h.agent.id, VISIBLE);
    if (kind === "external") h.setExternalWork(true);
    if (kind === "schedule") h.setSchedule(true);
    if (kind === "busy" || kind === "unknown")
      h.first.getIdleRuntimeReleaseSafety.mockResolvedValue(kind);
    h.advance(10 * MINUTE);
    expect(await h.manager.releaseIdleAgentRuntimes()).toBe(0);
    expect(h.first.close).not.toHaveBeenCalled();
  },
);

test("the idle setting never releases a chat with a running turn", async () => {
  const h = await harness();
  h.settings.idleChatUnloadAfterMinutes = 2;
  await h.manager.setLabels(h.agent.id, VISIBLE);
  const stream = h.manager.streamAgent(h.agent.id, "working");
  h.advance(10 * MINUTE);
  expect(await h.manager.releaseIdleAgentRuntimes()).toBe(0);
  for await (const _event of stream) {
    /* complete fixture run */
  }
  expect(h.first.close).not.toHaveBeenCalled();
});

test("a person's explicit unload frees an idle visible chat immediately, never a busy one", async () => {
  const h = await harness();
  await h.manager.setLabels(h.agent.id, VISIBLE);
  h.first.getIdleRuntimeReleaseSafety.mockResolvedValue("busy");
  expect(await h.manager.unloadAgent(h.agent.id, () => {}, "user")).toBe(false);
  expect(h.first.close).not.toHaveBeenCalled();
  h.first.getIdleRuntimeReleaseSafety.mockResolvedValue("safe");
  expect(await h.manager.unloadAgent(h.agent.id, () => {}, "user")).toBe(true);
  expect(h.first.close).toHaveBeenCalledOnce();
  await h.manager.runAgent(h.agent.id, "continue same chat");
  expect(h.resume).toHaveBeenCalledOnce();
});

test("the agent tool follows the idle setting for visible chats and stays protected when Off", async () => {
  const h = await harness();
  await h.manager.setLabels(h.agent.id, VISIBLE);
  h.advance(10 * MINUTE);
  expect(await h.manager.unloadAgent(h.agent.id, () => {})).toBe(false);
  h.settings.idleChatUnloadAfterMinutes = 2;
  expect(await h.manager.unloadAgent(h.agent.id, () => {})).toBe(true);
});
