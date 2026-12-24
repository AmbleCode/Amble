import { expect, it, onTestFinished, vi } from "vitest";
import { AgentManager } from "../../../server/agent/agent-manager.js";
import type {
  AgentClient,
  AgentSession,
  AgentStreamEvent,
} from "../../../server/agent/agent-sdk-types.js";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import { createAgentEngineeringRuntime } from "./index.js";

it("reads a real AgentManager canonical page and cached runtime without runtime refresh, inference or cancellation", async () => {
  const capabilities = {
    supportsStreaming: true,
    supportsSessionPersistence: true,
    supportsDynamicModes: false,
    supportsMcpServers: false,
    supportsReasoningStream: false,
    supportsToolInvocations: true,
  };
  const session: AgentSession = {
    id: "native-fixture",
    provider: "codex",
    capabilities,
    run: vi.fn(async () => ({ sessionId: "native-fixture", finalText: "", timeline: [] })),
    startTurn: vi.fn(async () => ({ turnId: "turn-fixture" })),
    subscribe: () => () => {},
    async *streamHistory(): AsyncGenerator<AgentStreamEvent> {},
    getRuntimeInfo: vi.fn(async () => ({
      provider: "codex",
      sessionId: "native-fixture",
      model: "observed-model",
      extra: {
        "amble.runtimeInspection": {
          version: 1,
          sessionId: "native-fixture",
          observedAt: "2026-10-24T12:00:00Z",
          engineVersion: "0.159.2",
          instructions: { status: "unknown", sources: [] },
          configuredTools: [],
          tools: [],
        },
      },
    })),
    getAvailableModes: async () => [],
    getCurrentMode: async () => null,
    setMode: async () => {},
    getPendingPermissions: () => [],
    respondToPermission: async () => {},
    describePersistence: () => ({ provider: "codex", sessionId: "native-fixture" }),
    interrupt: vi.fn(async () => {}),
    close: vi.fn(async () => {}),
  };
  const client: AgentClient = {
    provider: "codex",
    capabilities,
    isAvailable: async () => true,
    createSession: vi.fn(async () => session),
    resumeSession: vi.fn(async () => session),
  };
  const manager = new AgentManager({ clients: { codex: client }, logger: createTestLogger() });
  const agent = await manager.createAgent({ provider: "codex", cwd: process.cwd() }, undefined, {
    workspaceId: "workspace",
  });
  await manager.appendTimelineItem(agent.id, {
    type: "user_message",
    text: "Actual canonical request",
    clientMessageId: "actual-request-id",
  });
  const runtime = createAgentEngineeringRuntime({
    manager,
    computerId: "computer",
    projectId: "project",
    workspaceId: "workspace",
    agentId: agent.id,
    root: process.cwd(),
    current: () => true,
    authorize: async () => true,
    source: async () => ({ revision: "current-source", policyRevision: "current-policy" }),
  });
  onTestFinished(async () => {
    runtime.dispose();
    manager.prepareForShutdown();
    await manager.closeAgent(agent.id);
    await manager.flushForShutdown();
  });
  const before = vi.mocked(session.getRuntimeInfo).mock.calls.length;
  const record = await runtime.execute({ action: "run.inspect" });
  if (record.action !== "run.inspect") throw new Error("Expected run projection");
  expect(record.record?.run).toMatchObject({
    requestId: "actual-request-id",
    request: "Actual canonical request",
    settlement: "unknown",
  });
  expect(record.record?.run?.source).toEqual({ revision: null, policyRevision: null });
  const provider = await runtime.execute({ action: "provider.inspect" });
  if (provider.action !== "provider.inspect") throw new Error("Expected provider projection");
  expect(provider.report?.runtime?.version).toBe("0.159.2");
  expect(session.getRuntimeInfo).toHaveBeenCalledTimes(before);
  expect(session.startTurn).not.toHaveBeenCalled();
  expect(session.run).not.toHaveBeenCalled();
  expect(session.interrupt).not.toHaveBeenCalled();
  expect(client.createSession).toHaveBeenCalledOnce();
  expect(client.resumeSession).not.toHaveBeenCalled();
  await runtime.assertResponseCurrent(record);
  expect(await runtime.responseCurrent(record)).toBe(true);
});
