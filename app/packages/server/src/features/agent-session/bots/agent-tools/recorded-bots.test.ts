import { expect, test } from "vitest";
import type { BotDocument } from "@getpaseo/protocol/bots";
import type { PaseoToolDefinition } from "../../../../server/agent/tools/types.js";
import { readRecordedBots } from "./recorded-bots.js";
import { BotsAgentSetupService } from "./setup.js";
import { registerBotsAgentToolsInScope, type BotsAgentToolsPort } from "./tools.js";

const chat = (agentId: string, dotId: string, draftId = `chat-${agentId}`) => ({
  draftId,
  dotId,
  pageId: null,
  title: "Hello",
  createdAt: 1,
  serverId: "host",
  workspaceId: "workspace",
  agentId,
});

/** A Bot made in the app: a document row and a chat, and no descriptor label on the agent. */
const document: BotDocument = {
  version: 1,
  bots: [
    { id: "dot-sora", name: "Sora", instructions: "" },
    { id: "coordinator-project-a", name: "Rimuru", instructions: "Coordinate" },
  ],
  spaces: [],
  projects: [],
  chats: [chat("sora-chat", "dot-sora"), chat("lead", "coordinator-project-a")],
};

const records = () =>
  readRecordedBots({
    serverId: "host",
    document: async () => document,
    enrollments: async () => [{ agentId: "sora-second-chat", dotId: "dot-sora" }],
  });

function run(callerAgentId: string, recordedBots = records) {
  const port = {
    service: new BotsAgentSetupService({ load: async () => null, save: async () => {} }),
    authorize: async () => true,
    candidates: async () => ({
      agents: ["sora-chat", "sora-second-chat", "lead", "ordinary"].map((agentId) => ({
        agentId,
        labels: {},
        status: "idle",
        provider: "claude",
      })),
    }),
    assignments: {
      read: async () => ({ generation: 0, document: structuredClone(document) }),
      write: async () => ({ type: "saved" as const, generation: 1, document }),
    },
    recordedBots,
  } as unknown as BotsAgentToolsPort;
  const tools = new Map<string, PaseoToolDefinition["handler"]>();
  registerBotsAgentToolsInScope(
    { callerAgentId, agentSchemas: true },
    port,
    (name, _config, handler) => tools.set(name, handler),
  );
  return (name: string, input: unknown = {}) => tools.get(name)!(input, {});
}

test("Coordinators are not recorded as Bots", async () => {
  expect([...(await records()).keys()].sort()).toEqual(["sora-chat", "sora-second-chat"]);
});

test("a Bot made in the app is listed once, by both listing tools", async () => {
  for (const tool of ["list_bots", "list_bot_assignments"]) {
    const result = await run("ordinary")(tool);
    const bots = result.structuredContent as { bots?: unknown[]; agents?: unknown[] };
    expect(bots.bots ?? bots.agents).toMatchObject([{ agentId: "sora-chat", name: "Sora" }]);
    expect(bots.bots ?? bots.agents).toHaveLength(1);
  }
});

test("its chat is a Bot caller: Bot tools work and owner-only tools refuse", async () => {
  const bot = run("sora-second-chat");
  await expect(bot("remove_bot", { botId: "dot-sora" })).rejects.toThrow(
    "this conversation is a Bot",
  );
  await expect(bot("offer_check_in", {})).rejects.not.toThrow("BOT_AGENT_SETUP_DENIED");
});

test("its row is not removed as a leftover while a chat still backs it", async () => {
  await expect(run("ordinary")("remove_bot", { botId: "dot-sora" })).rejects.toThrow(
    "CHORDS_BOT_STILL_ACTIVE",
  );
});

test("owner-only tools fail closed when the records cannot be read", async () => {
  const broken = run("ordinary", async () => {
    throw new Error("BOT_RECORDS_UNREADABLE");
  });
  await expect(broken("remove_bot", { botId: "dot-sora" })).rejects.toThrow(
    "BOT_RECORDS_UNREADABLE",
  );
});
