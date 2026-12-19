import { expect, test } from "vitest";
import { BOT_AGENT_DESCRIPTOR_LABEL } from "@getpaseo/protocol/bot-creation";
import type { BotDocument } from "@getpaseo/protocol/bots";
import type { PaseoToolDefinition } from "../../../../server/agent/tools/types.js";
import { registerBotsAgentToolsInScope, type BotsAgentToolsPort } from "./tools.js";

const descriptor = JSON.stringify({
  version: 1,
  dotId: "dot-a",
  name: "A",
  instructions: "a",
  createdAt: 1,
});

function fixture() {
  let generation = 0;
  let current: BotDocument = { version: 1, bots: [], spaces: [], projects: [], chats: [] };
  const port = {
    authorize: async () => true,
    candidates: async () => ({
      agents: [
        { agentId: "owner", labels: {}, status: "idle", provider: "claude" },
        {
          agentId: "agent-a",
          labels: { [BOT_AGENT_DESCRIPTOR_LABEL]: descriptor },
          status: "idle",
          provider: "codex",
        },
      ],
    }),
    assignments: {
      read: async () => ({ generation, document: structuredClone(current) }),
      write: async (_expected: number, next: BotDocument) => {
        generation += 1;
        current = structuredClone(next);
        return { type: "saved" as const, generation, document: structuredClone(current) };
      },
    },
    callRequest: {},
  } as unknown as BotsAgentToolsPort;
  const tool = (callerAgentId: string) => {
    const tools = new Map<string, PaseoToolDefinition>();
    registerBotsAgentToolsInScope(
      { callerAgentId, agentSchemas: true },
      port,
      (name, config, handler) => void tools.set(name, { name, ...config, handler }),
    );
    return tools.get("call_rules")!;
  };
  return { tool, current: () => current };
}

test("a Bot saves, lists and removes its own call rules on its document row", async () => {
  const f = fixture();
  const call = async (input: object) =>
    (await f.tool("agent-a").handler(input, {})).structuredContent;
  expect(await call({ action: "add", rule: "the build fails" })).toEqual({
    rules: ["the build fails"],
  });
  expect(f.current().bots).toMatchObject([{ id: "dot-a", callRules: ["the build fails"] }]);
  expect(await call({ action: "list" })).toEqual({ rules: ["the build fails"] });
  expect(await call({ action: "remove", rule: "the build fails" })).toEqual({ rules: [] });
  expect(f.current().bots[0]).not.toHaveProperty("callRules");
});

test("an ordinary agent cannot use call_rules", async () => {
  await expect(fixture().tool("owner").handler({ action: "list" }, {})).rejects.toThrow(
    "BOT_AGENT_SETUP_DENIED",
  );
});
