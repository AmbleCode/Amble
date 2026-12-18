import { expect, it, vi } from "vitest";
import type { PaseoToolDefinition } from "../../../../server/agent/tools/types.js";
import {
  registerBotsKnowledgeToolsInScope,
  BotsKnowledgeError,
  BotsKnowledgeService,
  type BotsKnowledgeAccess,
} from "./index.js";

it("only exposes canonical scoped record/proposal tools, never owner approvals, policy or skill writes", async () => {
  const tools = new Map<string, PaseoToolDefinition>();
  const persistence = { load: vi.fn(async () => null), save: vi.fn(async () => undefined) };
  const service = new BotsKnowledgeService({ persistence, resolveBinding: async () => null });
  const resolveAccess = vi.fn(
    async (): Promise<BotsKnowledgeAccess | null> => ({
      ownerId: "o",
      actor: "agent",
      agentId: "agent",
      authorize: async () => true,
    }),
  );
  const port = { service, resolveAccess };
  const register = (
    name: string,
    config: Omit<PaseoToolDefinition, "name" | "handler" | "group" | "scope" | "permission">,
    handler: PaseoToolDefinition["handler"],
  ) => {
    tools.set(name, { name, ...config, handler });
  };
  registerBotsKnowledgeToolsInScope({}, port, register);
  registerBotsKnowledgeToolsInScope({ callerAgentId: "agent", voiceOnly: true }, port, register);
  expect(tools.size).toBe(0);
  registerBotsKnowledgeToolsInScope({ callerAgentId: "agent" }, port, register);
  expect([...tools.keys()]).toEqual([
    "record_bot_research",
    "read_bot_knowledge",
    "read_bot_research",
    "recall_bot_memories",
    "propose_bot_learning",
    "read_bot_directory",
    "bot_feeds",
    "connector_event_rules",
    "read_bot_learning_evidence",
  ]);
  const forged = await tools.get("read_bot_knowledge")!.handler({ agentId: "foreign" }, {});
  expect(forged.isError).toBe(true);
  expect(forged.structuredContent).toEqual({ code: "BOT_KNOWLEDGE_INVALID" });
  expect(persistence.load).not.toHaveBeenCalled();
  const denied = await tools.get("read_bot_knowledge")!.handler({}, {});
  expect(denied.structuredContent).toEqual({ code: "BOT_KNOWLEDGE_DENIED" });
  resolveAccess.mockResolvedValue({
    ownerId: "o",
    actor: "agent",
    agentId: "foreign",
    authorize: async () => true,
  });
  expect((await tools.get("read_bot_knowledge")!.handler({}, {})).isError).toBe(true);
});

it("reports a typed reason and next step when a proposal hits a limit, keeping the wire code", async () => {
  const tools = new Map<string, PaseoToolDefinition>();
  const service = {
    execute: vi.fn(async () => {
      throw new BotsKnowledgeError("BOT_KNOWLEDGE_LIMIT", "pending_cap");
    }),
  } as unknown as BotsKnowledgeService;
  const port = {
    service,
    resolveAccess: async (): Promise<BotsKnowledgeAccess | null> => ({
      ownerId: "o",
      actor: "agent",
      agentId: "agent",
      authorize: async () => true,
    }),
  };
  registerBotsKnowledgeToolsInScope({ callerAgentId: "agent" }, port, (name, config, handler) => {
    tools.set(name, { name, ...config, handler });
  });
  const refused = await tools.get("propose_bot_learning")!.handler(
    {
      requestId: "r1",
      kind: "memory",
      title: "T",
      content: "C",
      captureIds: ["c1"],
    },
    {},
  );
  expect(refused.isError).toBe(true);
  expect(refused.structuredContent).toMatchObject({
    code: "BOT_KNOWLEDGE_LIMIT",
    reason: "pending_cap",
  });
  expect(JSON.stringify(refused.content)).toMatch(/waiting for owner review/);
});
