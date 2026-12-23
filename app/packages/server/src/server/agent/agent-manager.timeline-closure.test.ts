import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, onTestFinished, test, vi } from "vitest";
import { createTestLogger } from "../../test-utils/test-logger.js";
import { AgentManager } from "./agent-manager.js";
import { AgentStorage } from "./agent-storage.js";
import { ensureAgentLoaded } from "./agent-loading.js";
import type { AgentClient, AgentSession, AgentStreamEvent } from "./agent-sdk-types.js";
import { AgentTimeline } from "./timeline/index.js";

/**
 * Closing an agent must not lose or duplicate its history. `AgentTimeline` owns the rows, so the
 * closed agent has nothing to prove against a second copy: what was committed before the closure
 * is what a reload reads, and the payload accounting keeps reporting it.
 */
async function harness() {
  const root = await mkdtemp(join(tmpdir(), "amble-timeline-closure-"));
  const logger = createTestLogger();
  const storage = new AgentStorage(join(root, "agents"), logger);
  const timeline = new AgentTimeline();
  const sessions: ReturnType<typeof makeSession>[] = [];
  const capabilities = {
    supportsStreaming: true,
    supportsSessionPersistence: true,
    supportsDynamicModes: false,
    supportsMcpServers: false,
    supportsReasoningStream: false,
    supportsToolInvocations: true,
  };
  function makeSession(id = randomUUID()) {
    const subscribers = new Set<(event: AgentStreamEvent) => void>();
    const session = {
      id,
      provider: "codex",
      capabilities,
      run: async () => ({ sessionId: id, finalText: "", timeline: [] }),
      startTurn: async () => ({ turnId: randomUUID() }),
      subscribe(callback: (event: AgentStreamEvent) => void) {
        subscribers.add(callback);
        return () => {
          subscribers.delete(callback);
        };
      },
      async *streamHistory() {},
      getRuntimeInfo: async () => ({ provider: "codex", sessionId: id }),
      getAvailableModes: async () => [],
      getCurrentMode: async () => null,
      setMode: async () => {},
      getPendingPermissions: () => [],
      respondToPermission: async () => {},
      describePersistence: () => ({ provider: "codex", sessionId: id }),
      interrupt: async () => {},
      close: vi.fn(async () => {}),
      getIdleRuntimeReleaseSafety: async () => "safe",
      emit(event: AgentStreamEvent) {
        for (const callback of subscribers) callback(event);
      },
    } satisfies AgentSession & { emit(event: AgentStreamEvent): void };
    sessions.push(session);
    return session;
  }
  const client: AgentClient = {
    provider: "codex",
    capabilities,
    isAvailable: async () => true,
    createSession: async () => makeSession(),
    resumeSession: vi.fn(async (handle) => makeSession(handle.sessionId)),
  };
  let now = 0;
  const manager = new AgentManager({
    clients: { codex: client },
    registry: storage,
    logger,
    timeline,
    idleRuntimeClock: () => now,
    // This synthetic fixture has no task queue or schedule; absence is positively known.
    idleRuntimeHasExternalWork: () => false,
    idleRuntimeScheduleGuard: async () => () => true,
    idleRuntimeMemory: () => ({ availableBytes: 50, totalBytes: 100 }),
  });
  const agent = await manager.createAgent({ provider: "codex", cwd: root }, undefined, {
    workspaceId: "keep-workspace",
    labels: {
      example: "keep",
      "lyre.chat.visibility": '{"visible":false,"changeId":"memory-fixture"}',
    },
    initialTitle: "Keep history",
  });
  onTestFinished(async () => {
    vi.restoreAllMocks();
    manager.prepareForShutdown();
    for (const session of sessions) session.close.mockResolvedValue();
    for (const current of manager.listAgents()) await manager.closeAgent(current.id);
    await manager.flushForShutdown();
    await timeline.close();
    await rm(root, { recursive: true, force: true });
  });
  return {
    manager,
    storage,
    agent,
    timeline,
    rows: async () => await timeline.readRows({ agentId: agent.id }),
    first: sessions[0],
    advance: () => {
      now += 60 * 60 * 1000;
    },
    reload: () =>
      ensureAgentLoaded(agent.id, { agentManager: manager, agentStorage: storage, logger }),
  };
}

test.each(["explicit", "idle"])(
  "%s closure keeps committed rows readable and a reload restores the same projection",
  async (mode) => {
    const h = await harness();
    await h.manager.appendTimelineItem(h.agent.id, { type: "assistant_message", text: "Hel" });
    await h.manager.appendTimelineItem(h.agent.id, { type: "assistant_message", text: "lo" });
    const tool = {
      type: "tool_call" as const,
      callId: "call",
      name: "read",
      status: "running" as const,
      error: null,
      detail: { type: "unknown" as const, input: "file", output: null },
    };
    await h.manager.appendTimelineItem(h.agent.id, tool);
    await h.manager.appendTimelineItem(h.agent.id, { type: "user_message", text: "next" });
    await h.manager.appendTimelineItem(h.agent.id, { ...tool, status: "completed" });
    await h.manager.flush();
    const before = await h.rows();
    expect(before).toHaveLength(3);

    if (mode === "idle") {
      h.advance();
      expect(await h.manager.releaseIdleAgentRuntimes()).toBe(1);
    } else await h.manager.closeAgent(h.agent.id);

    expect(h.manager.getAgent(h.agent.id)).toBeNull();
    expect(await h.rows()).toEqual(before);
    // Rows live in the timeline, so closing releases no projection and evicts nothing.
    expect(h.manager.getMetricsSnapshot().timelineStats).toMatchObject({
      evictedTimelines: 0,
      evictions: 0,
    });
    expect(
      h.manager.getMetricsSnapshot().timelineStats as { estimatedPayloadBytes?: number },
    ).toMatchObject({ estimatedPayloadBytes: expect.any(Number) });

    await h.reload();
    expect(await h.manager.getTimeline(h.agent.id)).toEqual(before.map((row) => row.item));
    expect(h.manager.getAgent(h.agent.id)).toMatchObject({
      workspaceId: "keep-workspace",
      labels: { example: "keep" },
    });
  },
);

test("final events emitted by successful provider shutdown are drained and persisted", async () => {
  const h = await harness();
  h.first.close.mockImplementation(async () => {
    h.first.emit({
      type: "timeline",
      provider: "codex",
      item: { type: "assistant_message", text: "final" },
    });
  });
  await h.manager.closeAgent(h.agent.id);
  expect((await h.rows()).at(-1)?.item).toEqual({
    type: "assistant_message",
    text: "final",
  });
  await h.reload();
  expect(await h.manager.getTimeline(h.agent.id)).toContainEqual({
    type: "assistant_message",
    text: "final",
  });
});

test("JSON-erased optional fields survive a closure unchanged", async () => {
  const h = await harness();
  await h.manager.appendTimelineItem(h.agent.id, {
    type: "tool_call",
    callId: "call",
    name: "read",
    status: "completed",
    error: null,
    metadata: { optional: undefined, value: "kept" },
    detail: { type: "unknown", input: { optional: undefined, value: "kept" }, output: null },
  });
  const before = JSON.parse(JSON.stringify(await h.rows()));
  await h.manager.closeAgent(h.agent.id);
  await h.reload();
  expect(JSON.parse(JSON.stringify(await h.rows()))).toEqual(before);
});

test("provider shutdown waits for a delayed final event before removing its live owner", async () => {
  const h = await harness();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  // Hold dispatch deterministically, rather than relying on microtask timing.
  const internals = h.manager as unknown as {
    dispatchSessionEvent: (...args: unknown[]) => Promise<void>;
  };
  const dispatch = internals.dispatchSessionEvent.bind(h.manager);
  let entered = false;
  vi.spyOn(internals, "dispatchSessionEvent").mockImplementation(async (...args) => {
    entered = true;
    await gate;
    await dispatch(...args);
  });
  h.first.close.mockImplementation(async () => {
    h.first.emit({
      type: "timeline",
      provider: "codex",
      item: { type: "assistant_message", text: "delayed final" },
    });
  });
  const close = h.manager.closeAgent(h.agent.id);
  await vi.waitFor(() => expect(entered).toBe(true));
  expect(h.manager.getAgent(h.agent.id)).not.toBeNull();
  release();
  await close;
  expect((await h.rows()).at(-1)?.item).toEqual({
    type: "assistant_message",
    text: "delayed final",
  });
});

test("a failed provider close retains the live owner and history", async () => {
  const h = await harness();
  await h.manager.appendTimelineItem(h.agent.id, { type: "assistant_message", text: "keep" });
  h.first.close.mockRejectedValueOnce(new Error("still owns writer"));
  await expect(h.manager.closeAgent(h.agent.id)).rejects.toThrow("still owns writer");
  expect(h.manager.getAgent(h.agent.id)).not.toBeNull();
  expect(await h.rows()).toContainEqual(
    expect.objectContaining({ item: { type: "assistant_message", text: "keep" } }),
  );
  expect(h.manager.getMetricsSnapshot().timelineStats.evictions).toBe(0);
});

test("reacquisition waits for the close it overlapped", async () => {
  const h = await harness();
  await h.manager.appendTimelineItem(h.agent.id, { type: "assistant_message", text: "keep" });
  await h.manager.flush();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  // Hold the close after its runtime has stopped but before the agent is retired, so the reload
  // below starts while the close is still in flight.
  const internals = h.manager as unknown as {
    prepareAgentForClosure: (...args: unknown[]) => Promise<unknown>;
  };
  const prepare = internals.prepareAgentForClosure.bind(h.manager);
  vi.spyOn(internals, "prepareAgentForClosure").mockImplementationOnce(async (...args) => {
    await gate;
    return await prepare(...args);
  });
  const close = h.manager.closeAgent(h.agent.id);
  let reloaded = false;
  const reload = h.reload().then((agent) => {
    reloaded = true;
    return agent;
  });
  expect(h.manager.getAgent(h.agent.id)).not.toBeNull();
  expect(reloaded).toBe(false);
  release();
  await close;
  await reload;
  expect(await h.manager.getTimeline(h.agent.id)).toContainEqual({
    type: "assistant_message",
    text: "keep",
  });
});

test("an unloaded agent's saved conversation receives a skipped-schedule notice", async () => {
  const h = await harness();
  const notice = { type: "notification", level: "warning", message: "Run skipped" } as const;
  await h.manager.appendTimelineItem(h.agent.id, { type: "assistant_message", text: "before" });
  await h.manager.closeAgent(h.agent.id);

  await h.manager.appendTimelineItem(h.agent.id, notice);

  expect(h.manager.getAgent(h.agent.id)).toBeNull();
  expect((await h.rows()).at(-1)?.item).toMatchObject(notice);
});

test("a notice never starts the timeline of an unloaded agent with no saved conversation", async () => {
  const h = await harness();
  const record = await h.storage.get(h.agent.id);
  const id = randomUUID();
  await h.storage.upsert({ ...record!, id });

  await expect(
    h.manager.appendTimelineItem(id, {
      type: "notification",
      level: "warning",
      message: "Run skipped",
    }),
  ).rejects.toThrow("Unknown agent");
  expect(await h.timeline.describe({ agentId: id })).toBeNull();
});
