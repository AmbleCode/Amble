import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, onTestFinished, test, vi } from "vitest";
import { createTestLogger } from "../../test-utils/test-logger.js";
import { AgentManager } from "./agent-manager.js";
import { AgentStorage } from "./agent-storage.js";
import { AgentDurableTimelineStore } from "./agent-durable-timeline-store.js";
import { ensureAgentLoaded } from "./agent-loading.js";
import type { AgentClient, AgentSession, AgentStreamEvent } from "./agent-sdk-types.js";
import type { InMemoryAgentTimelineStore } from "./agent-timeline-store.js";

async function harness(durable = true) {
  const root = await mkdtemp(join(tmpdir(), "amble-timeline-eviction-"));
  const logger = createTestLogger();
  const storage = new AgentStorage(join(root, "agents"), logger);
  const database = new AgentDurableTimelineStore(join(root, "timeline.sqlite"));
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
    durableTimelineStore: durable ? database : undefined,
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
  const store = (manager as unknown as { timelineStore: InMemoryAgentTimelineStore }).timelineStore;
  onTestFinished(async () => {
    vi.restoreAllMocks();
    manager.prepareForShutdown();
    for (const session of sessions) session.close.mockResolvedValue();
    for (const current of manager.listAgents()) await manager.closeAgent(current.id);
    await manager.flushForShutdown();
    database.close();
    await rm(root, { recursive: true, force: true });
  });
  return {
    manager,
    agent,
    database,
    store,
    first: sessions[0],
    advance: () => {
      now += 60 * 60 * 1000;
    },
    reload: () =>
      ensureAgentLoaded(agent.id, { agentManager: manager, agentStorage: storage, logger }),
  };
}

test.each(["explicit", "idle"])(
  "%s closure evicts only payloads and faithfully reloads canonical projections",
  async (mode) => {
    const h = await harness();
    h.store.beginTurn(h.agent.id, "completed-turn");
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
    const before = h.store.getRows(h.agent.id);
    const cursor = h.manager.captureAgentTimelineCursor(h.agent.id);
    expect(before).toHaveLength(3);
    if (mode === "idle") {
      h.advance();
      expect(await h.manager.releaseIdleAgentRuntimes()).toBe(1);
    } else await h.manager.closeAgent(h.agent.id);
    expect(h.store.has(h.agent.id)).toBe(false);
    expect(h.manager.captureAgentTimelineCursor(h.agent.id)).toEqual(cursor);
    expect(h.manager.getMetricsSnapshot().timelineStats).toMatchObject({
      totalItems: 0,
      estimatedPayloadBytes: 0,
      evictedTimelines: 1,
      evictions: 1,
    });
    expect(await h.database.getCommittedRows(h.agent.id)).toHaveLength(5);
    await h.reload();
    expect(h.store.getRows(h.agent.id)).toEqual(before);
    expect(h.manager.captureAgentTimelineCursor(h.agent.id)).toEqual(cursor);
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
  expect(h.store.has(h.agent.id)).toBe(false);
  expect((await h.database.getCommittedRows(h.agent.id)).at(-1)?.item).toEqual({
    type: "assistant_message",
    text: "final",
  });
  await h.reload();
  expect(h.manager.getTimeline(h.agent.id)).toContainEqual({
    type: "assistant_message",
    text: "final",
  });
});

test("without canonical storage the closed history remains visible in metrics", async () => {
  const h = await harness(false);
  await h.manager.appendTimelineItem(h.agent.id, { type: "assistant_message", text: "only copy" });
  await h.manager.closeAgent(h.agent.id);
  expect(h.store.getItems(h.agent.id)).toContainEqual({
    type: "assistant_message",
    text: "only copy",
  });
  expect(h.manager.getMetricsSnapshot().timelineStats).toMatchObject({
    totalItems: 1,
    retainedTimelines: 1,
    closedTimelines: 1,
    evictions: 0,
    evictionSkips: { noDurableStore: 1 },
  });
  expect(h.manager.getMetricsSnapshot().timelineStats.closedEstimatedPayloadBytes).toBeGreaterThan(
    0,
  );
});

test("a caught canonical append failure pins history after writes settle", async () => {
  const h = await harness();
  vi.spyOn(h.database, "bulkInsert").mockRejectedValueOnce(new Error("disk unavailable"));
  await h.manager.appendTimelineItem(h.agent.id, { type: "assistant_message", text: "only copy" });
  await h.manager.appendTimelineItem(h.agent.id, {
    type: "user_message",
    text: "last write succeeds",
  });
  await h.manager.closeAgent(h.agent.id);
  expect(h.store.has(h.agent.id)).toBe(true);
  expect(h.manager.getMetricsSnapshot().timelineStats).toMatchObject({
    totalItems: 2,
    evictions: 0,
    evictionSkips: { writeFailure: 1 },
  });
});

test("JSON-erased optional fields do not pin a faithfully persisted tool history", async () => {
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
  const before = JSON.parse(JSON.stringify(h.store.getRows(h.agent.id)));
  await h.manager.closeAgent(h.agent.id);
  expect(h.store.has(h.agent.id)).toBe(false);
  await h.reload();
  expect(JSON.parse(JSON.stringify(h.store.getRows(h.agent.id)))).toEqual(before);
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
  expect(h.store.has(h.agent.id)).toBe(false);
  expect((await h.database.getCommittedRows(h.agent.id)).at(-1)?.item).toEqual({
    type: "assistant_message",
    text: "delayed final",
  });
});

test.each(["epoch", "sequence", "content", "read-error", "unsupported-snapshot"])(
  "uncertain %s retains the payload",
  async (cause) => {
    const h = await harness();
    await h.manager.appendTimelineItem(h.agent.id, { type: "assistant_message", text: "keep" });
    await h.manager.flush();
    const snapshot = await h.database.getCommittedSnapshot(h.agent.id);
    const read = vi.spyOn(h.database, "getCommittedSnapshot");
    if (cause === "unsupported-snapshot")
      Object.defineProperty(h.database, "getCommittedSnapshot", {
        value: undefined,
        configurable: true,
      });
    else if (cause === "read-error") read.mockRejectedValue(new Error("read failed"));
    else
      read.mockResolvedValue({
        ...snapshot,
        ...(cause === "epoch" ? { epoch: "other" } : {}),
        ...(cause === "sequence" ? { nextSeq: snapshot.nextSeq + 1 } : {}),
        ...(cause === "content"
          ? {
              rows: snapshot.rows.map((row) =>
                Object.assign({}, row, {
                  item: { type: "assistant_message", text: "different" },
                }),
              ),
            }
          : {}),
      });
    await h.manager.closeAgent(h.agent.id);
    expect(h.store.has(h.agent.id)).toBe(true);
    expect(h.manager.getMetricsSnapshot().timelineStats.evictionSkips.uncertain).toBe(1);
  },
);

test("a failed provider close retains the live owner and history", async () => {
  const h = await harness();
  await h.manager.appendTimelineItem(h.agent.id, { type: "assistant_message", text: "keep" });
  h.first.close.mockRejectedValueOnce(new Error("still owns writer"));
  await expect(h.manager.closeAgent(h.agent.id)).rejects.toThrow("still owns writer");
  expect(h.manager.getAgent(h.agent.id)).not.toBeNull();
  expect(h.store.has(h.agent.id)).toBe(true);
  expect(h.manager.getMetricsSnapshot().timelineStats.evictions).toBe(0);
});

test("reacquisition waits for the closure durability barrier", async () => {
  const h = await harness();
  await h.manager.appendTimelineItem(h.agent.id, { type: "assistant_message", text: "keep" });
  await h.manager.flush();
  const snapshot = await h.database.getCommittedSnapshot(h.agent.id);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const read = vi.spyOn(h.database, "getCommittedSnapshot").mockImplementationOnce(async () => {
    await gate;
    return snapshot;
  });
  const close = h.manager.closeAgent(h.agent.id);
  await vi.waitFor(() => expect(read).toHaveBeenCalled());
  const reload = h.reload();
  expect(h.manager.getAgent(h.agent.id)).toBeNull();
  release();
  await close;
  await reload;
  expect(h.manager.getTimeline(h.agent.id)).toContainEqual({
    type: "assistant_message",
    text: "keep",
  });
});
