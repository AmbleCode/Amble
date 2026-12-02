import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, onTestFinished, test, vi } from "vitest";
import { createTestLogger } from "../../test-utils/test-logger.js";
import { AgentManager } from "./agent-manager.js";
import { AgentStorage } from "./agent-storage.js";
import type {
  AgentClient,
  AgentSession,
  AgentStreamEvent,
  AgentRunOptions,
} from "./agent-sdk-types.js";
import { NativeReviewStartUnknown } from "../../features/review/native-review/index.js";

async function harness() {
  const root = await mkdtemp(join(tmpdir(), "amble-native-review-"));
  const logger = createTestLogger(),
    storage = new AgentStorage(join(root, "agents"), logger);
  const listeners = new Set<(event: AgentStreamEvent) => void>();
  const emit = (event: AgentStreamEvent) => {
    for (const listener of listeners) listener(event);
  };
  const id = randomUUID();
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
    startTurn: vi.fn(async (_prompt: unknown, options?: AgentRunOptions) => {
      options?.assertCanRun?.();
      return { turnId: "owned-review-turn" };
    }),
    subscribe: (callback: (event: AgentStreamEvent) => void) => {
      listeners.add(callback);
      return () => {
        listeners.delete(callback);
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
    inspectNativeReview: vi.fn(async () => ({ sessionId: id, runtimeKey: "native-runtime" })),
    interrupt: vi.fn(async () => {}),
    close: async () => {},
  } satisfies AgentSession;
  const client: AgentClient = {
    provider: "codex",
    capabilities: session.capabilities,
    isAvailable: async () => true,
    createSession: async () => session,
    resumeSession: async () => session,
  };
  const manager = new AgentManager({ clients: { codex: client }, registry: storage, logger });
  const agent = await manager.createAgent({ provider: "codex", cwd: root }, undefined, {
    workspaceId: "workspace",
  });
  onTestFinished(async () => {
    emit({ type: "turn_completed", provider: "codex", turnId: "owned-review-turn" });
    manager.prepareForShutdown();
    await manager.closeAgent(agent.id);
    await manager.flushForShutdown();
    await rm(root, { recursive: true, force: true });
  });
  const actor = {},
    assertCanRun = vi.fn(),
    assertAdmissionCurrent = vi.fn(async () => {});
  const inspect = () => manager.inspectNativeReview(agent.id, actor, assertCanRun);
  const start = (token: string) =>
    manager.startNativeReview({
      agentId: agent.id,
      actor,
      token,
      target: { type: "uncommittedChanges" },
      assertCanRun,
      assertAdmissionCurrent,
    });
  return {
    manager,
    agent,
    session,
    actor,
    inspect,
    start,
    emit,
    assertCanRun,
    assertAdmissionCurrent,
  };
}
test("native review uses guarded foreground admission and does not replace busy work", async () => {
  const h = await harness();
  const token = (await h.inspect())!;
  const nextToken = (await h.inspect())!;
  expect(await h.start(token)).toBe("owned-review-turn");
  expect(h.assertAdmissionCurrent).toHaveBeenCalledOnce();
  expect(h.session.startTurn).toHaveBeenCalledWith(
    "",
    expect.objectContaining({
      nativeReview: {
        sessionId: h.session.id,
        runtimeKey: "native-runtime",
        target: { type: "uncommittedChanges" },
      },
    }),
  );
  await expect(h.start(nextToken)).rejects.toThrow("NATIVE_REVIEW_BUSY");
  expect(await h.inspect()).toBeNull();
  expect(h.session.startTurn).toHaveBeenCalledOnce();
  expect(h.session.interrupt).not.toHaveBeenCalled();
});
test("native review refuses changed configuration, a foreign actor, and revoked admission", async () => {
  const h = await harness();
  const foreign = (await h.inspect())!;
  await expect(
    h.manager.startNativeReview({
      agentId: h.agent.id,
      actor: {},
      token: foreign,
      target: { type: "uncommittedChanges" },
      assertCanRun: h.assertCanRun,
      assertAdmissionCurrent: h.assertAdmissionCurrent,
    }),
  ).rejects.toThrow("NATIVE_REVIEW_REFRESH_REQUIRED");
  const changed = (await h.inspect())!;
  await h.manager.setAgentMode(h.agent.id, "changed", { kind: "internal" });
  await expect(h.start(changed)).rejects.toThrow("NATIVE_REVIEW_REFRESH_REQUIRED");
  const denied = (await h.inspect())!;
  h.assertAdmissionCurrent.mockRejectedValueOnce(new Error("DEVELOPER_ACCESS_DENIED"));
  await expect(h.start(denied)).rejects.toThrow("DEVELOPER_ACCESS_DENIED");
  expect(h.session.startTurn).not.toHaveBeenCalled();
});
test("native review unknown starts retain existing observation ownership without retry or replacement", async () => {
  const h = await harness();
  const token = (await h.inspect())!;
  h.session.startTurn.mockRejectedValueOnce(
    new NativeReviewStartUnknown("possibly-running-review"),
  );
  await expect(h.start(token)).rejects.toThrow("NATIVE_REVIEW_START_UNKNOWN");
  expect(h.session.startTurn).toHaveBeenCalledOnce();
  expect(h.session.interrupt).not.toHaveBeenCalled();
  expect(h.manager.hasInFlightRun(h.agent.id)).toBe(true);
  h.emit({ type: "turn_completed", provider: "codex", turnId: "possibly-running-review" });
  await vi.waitFor(() => expect(h.manager.hasInFlightRun(h.agent.id)).toBe(false));
});
