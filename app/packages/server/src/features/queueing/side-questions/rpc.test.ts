import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { expect, onTestFinished, test, vi } from "vitest";
import { createAgentMcpServer } from "../../../server/agent/mcp-server.js";
import { AgentManager } from "../../../server/agent/agent-manager.js";
import { AgentStorage } from "../../../server/agent/agent-storage.js";
import { startAgentRun } from "../../../server/agent/agent-prompt.js";
import { createTestAgentClients } from "../../../server/test-utils/fake-agent-client.js";
import {
  createProviderSnapshotManagerStub,
  createAgentMessageDeliveryStub,
} from "../../../server/test-utils/session-stubs.js";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import {
  completeSourceInference,
  type SourceWorkerDependencies,
} from "../../models/remote-models/index.js";

vi.mock("../../models/remote-models/index.js", async (original) => ({
  ...(await original<typeof import("../../models/remote-models/index.js")>()),
  completeSourceInference: vi.fn(async () => ({ text: "A separate answer", toolCalls: [] })),
}));
test.each([false, true])(
  "actual MCP side question preserves canonical history and running=%s",
  async (running) => {
    const root = await mkdtemp(join(tmpdir(), "amble-side-rpc-"));
    const logger = createTestLogger();
    const storage = new AgentStorage(join(root, "agents"), logger);
    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    let entered = false;
    let allowed = true;
    const current = () => {
      if (!allowed) throw new Error("DEVELOPER_ACCESS_DENIED");
    };
    const onStartTurn = vi.fn();
    const manager = new AgentManager({
      logger,
      registry: storage,
      clients: createTestAgentClients({
        onStartTurn,
        beforeTurnComplete: async () => {
          entered = true;
          await held;
        },
      }),
      authorizeManagedGoal: async () => ({
        assertCanRun: current,
        assertAdmissionCurrent: async () => current(),
      }),
      agentAssists: {
        source: () =>
          ({
            assertAuthorized: current,
            getClient: () => manager,
          }) as unknown as SourceWorkerDependencies,
      },
    });
    const agent = await manager.createAgent(
      { provider: "claude", model: "haiku", cwd: root },
      undefined,
      { workspaceId: "approved" },
    );
    const server = await createAgentMcpServer({
      agentManager: manager,
      agentStorage: storage,
      providerSnapshotManager: createProviderSnapshotManagerStub().manager,
      agentMessages: () => createAgentMessageDeliveryStub(),
      logger,
    });
    const client = new Client({ name: "side-question-test", version: "1" });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await server.connect(serverTransport);
    await client.connect(clientTransport);
    onTestFinished(async () => {
      release();
      await client.close();
      await server.close();
      manager.prepareForShutdown();
      await manager.closeAgent(agent.id);
      await manager.flushForShutdown();
      await rm(root, { recursive: true, force: true });
    });
    if (running) {
      await startAgentRun(manager, agent.id, "Keep working", logger);
      await vi.waitFor(() => expect(entered).toBe(true));
    }
    const turn = manager.getAgent(agent.id)!.activeTurnId;
    const history = await manager.getTimeline(agent.id);
    const started = onStartTurn.mock.calls.length;
    const response = await client.callTool({
      name: "send_agent_prompt",
      arguments: { agentId: agent.id, prompt: "/btw What is happening?" },
    });
    expect(response.isError, JSON.stringify(response)).not.toBe(true);
    expect(response.structuredContent).toMatchObject({
      success: true,
      disposition: "out_of_band",
      answer: "A separate answer",
    });
    expect(manager.getAgent(agent.id)!.activeTurnId).toBe(turn);
    expect(await manager.getTimeline(agent.id)).toEqual(history);
    expect(onStartTurn).toHaveBeenCalledTimes(started);
    allowed = false;
    const calls = vi.mocked(completeSourceInference).mock.calls.length;
    const denied = await client.callTool({
      name: "send_agent_prompt",
      arguments: { agentId: agent.id, prompt: "/btw Read private history" },
    });
    expect(denied.isError).toBe(true);
    expect(vi.mocked(completeSourceInference)).toHaveBeenCalledTimes(calls);
  },
);
