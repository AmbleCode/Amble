import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, onTestFinished, test } from "vitest";
import { AgentManager } from "../agent-manager.js";
import { AgentStorage } from "../agent-storage.js";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import type {
  AgentClient,
  AgentSession,
  AgentStreamEvent,
  AgentRunOptions,
} from "../agent-sdk-types.js";

async function harness(options?: AgentRunOptions) {
  const root = await mkdtemp(join(tmpdir(), "amble-restart-lifecycle-"));
  const storage = new AgentStorage(join(root, "agents"), createTestLogger());
  const subscribers = new Set<(event: AgentStreamEvent) => void>();
  const turnId = randomUUID();
  const nativeId = randomUUID();
  const emit = (type: "turn_completed" | "turn_canceled" | "turn_failed") => {
    let event: AgentStreamEvent = { type: "turn_completed", provider: "codex", turnId };
    if (type === "turn_failed")
      event = { type, provider: "codex", turnId, error: "provider closed" };
    if (type === "turn_canceled") event = { type, provider: "codex", turnId, reason: "closed" };
    for (const subscriber of subscribers) subscriber(event);
  };
  const session: AgentSession = {
    provider: "codex",
    id: nativeId,
    capabilities: {
      supportsStreaming: true,
      supportsSessionPersistence: true,
      supportsDynamicModes: false,
      supportsMcpServers: false,
      supportsReasoningStream: false,
      supportsToolInvocations: true,
    },
    run: async () => ({ sessionId: nativeId, finalText: "", timeline: [] }),
    startTurn: async () => ({ turnId }),
    steerActiveTurn: async () => ({ status: "accepted" }),
    subscribe: (callback) => {
      subscribers.add(callback);
      return () => {
        subscribers.delete(callback);
      };
    },
    async *streamHistory() {},
    getRuntimeInfo: async () => ({ provider: "codex", sessionId: nativeId }),
    getAvailableModes: async () => [],
    getCurrentMode: async () => null,
    setMode: async () => {},
    getPendingPermissions: () => [],
    respondToPermission: async () => {},
    describePersistence: () => ({ provider: "codex", sessionId: nativeId }),
    interrupt: async () => emit("turn_canceled"),
    close: async () => emit("turn_canceled"),
  };
  const client: AgentClient = {
    provider: "codex",
    capabilities: session.capabilities,
    isAvailable: async () => true,
    createSession: async () => session,
    resumeSession: async () => session,
  };
  const manager = new AgentManager({
    registry: storage,
    clients: { codex: client },
    logger: createTestLogger(),
  });
  const agent = await manager.createAgent({ provider: "codex", cwd: root }, undefined, {
    workspaceId: undefined,
  });
  onTestFinished(async () => {
    manager.prepareForShutdown();
    await manager.closeAgent(agent.id);
    await manager.flushForShutdown();
    await rm(root, { recursive: true, force: true });
  });
  const stream = manager.streamAgent(agent.id, "unfinished task", options);
  await stream.next();
  await manager.flush();
  expect((await storage.get(agent.id))?.restartRecovery?.turnId).toBe(turnId);
  return { manager, agent, storage, emit, stream, client };
}

test.each(["turn_canceled", "turn_failed"] as const)(
  "shutdown-induced %s retains unfinished work",
  async (terminal) => {
    const h = await harness();
    h.manager.prepareForShutdown();
    h.emit(terminal);
    await h.manager.flush();
    await h.manager.closeAgent(h.agent.id);
    await h.manager.flushForShutdown();
    expect(await h.storage.get(h.agent.id)).toMatchObject({
      lastStatus: "closed",
      restartRecovery: { turnId: expect.any(String) },
    });
    await h.stream.return(undefined);
  },
);

test("a genuine completion during shutdown is not restarted", async () => {
  const h = await harness();
  h.manager.prepareForShutdown();
  h.emit("turn_completed");
  await h.manager.flush();
  await h.manager.closeAgent(h.agent.id);
  await h.manager.flushForShutdown();
  expect((await h.storage.get(h.agent.id))?.restartRecovery).toBeUndefined();
  await h.stream.return(undefined);
});

test.each(["turn_completed", "turn_canceled", "turn_failed"] as const)(
  "normal %s clears restart intent",
  async (terminal) => {
    const h = await harness();
    h.emit(terminal);
    await h.manager.flush();
    expect((await h.storage.get(h.agent.id))?.restartRecovery).toBeUndefined();
    await h.stream.return(undefined);
  },
);

test("an explicit runtime close clears restart intent", async () => {
  const h = await harness();
  await h.manager.closeAgent(h.agent.id);
  await h.manager.flush();
  expect((await h.storage.get(h.agent.id))?.restartRecovery).toBeUndefined();
  await h.stream.return(undefined);
});

test("a recovered turn stays recoverable through a second restart", async () => {
  const h = await harness({ isRestartRecovery: true, assertCanRun: () => {} });
  expect((await h.storage.get(h.agent.id))?.restartRecovery?.requiresLiveSession).toBe(false);
  h.manager.prepareForShutdown();
  await h.manager.closeAgent(h.agent.id);
  await h.manager.flushForShutdown();
  expect((await h.storage.get(h.agent.id))?.restartRecovery).toBeDefined();
  await h.stream.return(undefined);
});

test("resuming an interrupted agent's native session keeps its restart intent for recovery", async () => {
  const h = await harness();
  h.manager.prepareForShutdown();
  await h.manager.closeAgent(h.agent.id);
  await h.manager.flushForShutdown();
  const intent = (await h.storage.get(h.agent.id))?.restartRecovery;
  expect(intent?.turnId).toEqual(expect.any(String));
  const next = new AgentManager({
    registry: h.storage,
    clients: { codex: h.client },
    logger: createTestLogger(),
  });
  onTestFinished(async () => {
    next.prepareForShutdown();
    await next.closeAgent(h.agent.id).catch(() => undefined);
    await next.flushForShutdown();
  });
  const resumed = await next.resumeAgentFromPersistence(
    { provider: "codex", sessionId: h.agent.persistence!.sessionId },
    { cwd: h.agent.cwd },
    h.agent.id,
  );
  await next.flush();
  expect(resumed.restartRecovery).toEqual(intent);
  expect((await h.storage.get(h.agent.id))?.restartRecovery).toEqual(intent);
  await h.stream.return(undefined);
});

test("guarded work without a saved principal requires its live authority", async () => {
  const h = await harness({ assertCanRun: () => {} });
  expect((await h.storage.get(h.agent.id))?.restartRecovery?.requiresLiveSession).toBe(true);
  await h.manager.closeAgent(h.agent.id);
  await h.stream.return(undefined);
});

test("accepted steering retains the new requesting principal for restart and revocation", async () => {
  const h = await harness();
  expect(
    await h.manager.steerAgentRun(h.agent.id, "follow-up", {
      restartPrincipalId: "developer",
      assertCanRun: () => {},
    }),
  ).toEqual({ status: "accepted" });
  expect((await h.storage.get(h.agent.id))?.restartRecovery).toMatchObject({
    principalId: "developer",
    requiresLiveSession: false,
  });
  await h.manager.closeAgent(h.agent.id);
  await h.stream.return(undefined);
});

test("archiving and unarchiving a stored-only interrupted agent does not revive its old task", async () => {
  const h = await harness();
  h.manager.prepareForShutdown();
  await h.manager.closeAgent(h.agent.id);
  await h.manager.flushForShutdown();
  const next = new AgentManager({
    registry: h.storage,
    clients: { codex: h.client },
    logger: createTestLogger(),
  });
  onTestFinished(async () => {
    next.prepareForShutdown();
    await next.flushForShutdown();
  });
  await next.archiveSnapshot(h.agent.id);
  expect((await h.storage.get(h.agent.id))?.restartRecovery).toBeUndefined();
  await next.unarchiveSnapshot(h.agent.id);
  expect((await h.storage.get(h.agent.id))?.restartRecovery).toBeUndefined();
  await h.stream.return(undefined);
});
