import { expect, test, vi } from "vitest";
import { SONG_AGENT_DESCRIPTOR_LABEL } from "@getpaseo/protocol/song-creation";
import type { PaseoToolDefinition } from "../../../../server/agent/tools/types.js";
import { ChordsRunRecallError } from "../run-recall/index.js";
import { BotsAgentSetupService } from "./setup.js";
import { registerBotsAgentToolsInScope, type BotsAgentToolsPort } from "./tools.js";

const botLabels = {
  [SONG_AGENT_DESCRIPTOR_LABEL]: JSON.stringify({
    version: 1,
    dotId: "dot-a",
    name: "A",
    instructions: "x",
    createdAt: 1,
  }),
};

function register(callerAgentId: string, recall?: BotsAgentToolsPort["recall"]) {
  const port = {
    service: new BotsAgentSetupService({ load: async () => null, save: async () => {} }),
    authorize: async () => true,
    launch: async () => {},
    enroll: async () => {},
    publish: async () => {},
    candidates: async () => ({
      agents: [
        { agentId: "bot-a", labels: botLabels, status: "idle", provider: "codex" },
        { agentId: "owner-agent", labels: {}, status: "idle", provider: "codex" },
      ],
    }),
    recall,
  } as unknown as BotsAgentToolsPort;
  const tools = new Map<string, PaseoToolDefinition>();
  registerBotsAgentToolsInScope({ callerAgentId, agentSchemas: true }, port, (name, config, h) => {
    tools.set(name, { name, ...config, handler: h });
  });
  return tools;
}

const RESULT = { untrusted: true, outcome: "no_matches", matches: [] };

test("search_bot_history registers only when the host supplies recall, and not for voice-only", () => {
  expect(register("bot-a").has("search_bot_history")).toBe(false);
  const search = vi.fn(async () => RESULT);
  expect(register("bot-a", { search } as never).has("search_bot_history")).toBe(true);
  const voice = new Map<string, PaseoToolDefinition>();
  registerBotsAgentToolsInScope(
    { callerAgentId: "bot-a", agentSchemas: true, voiceOnly: true },
    { recall: { search } } as never,
    (name, config, h) => void voice.set(name, { name, ...config, handler: h }),
  );
  expect(voice.size).toBe(0);
});

test("the bot id comes from the host-bound caller, never from arguments", async () => {
  const search = vi.fn(async () => RESULT);
  const tool = register("bot-a", { search } as never).get("search_bot_history")!;
  await tool.handler({ query: "quokka" }, {});
  expect(search).toHaveBeenCalledWith("bot-a", { query: "quokka" }, undefined);
  const schema = tool.inputSchema as { safeParse(value: unknown): { success: boolean } };
  expect(schema.safeParse({ query: "x", agentId: "bot-b" }).success).toBe(false);
  expect(tool.description).toMatch(/untrusted/i);
});

test("a caller that is not a live Bot is denied before any search", async () => {
  const search = vi.fn(async () => RESULT);
  const tools = register("owner-agent", { search } as never);
  await expect(tools.get("search_bot_history")!.handler({ query: "x" }, {})).rejects.toThrow(
    "SONG_AGENT_SETUP_DENIED",
  );
  expect(search).not.toHaveBeenCalled();
});

test("typed recall errors surface as their code", async () => {
  const search = vi.fn(async () => {
    throw new ChordsRunRecallError("CHORDS_RECALL_DENIED");
  });
  const tool = register("bot-a", { search } as never).get("search_bot_history")!;
  await expect(tool.handler({ query: "x" }, {})).rejects.toThrow("CHORDS_RECALL_DENIED");
});

test("a paused Bots surfaces a plain reason instead of a bare code", async () => {
  const search = vi.fn(async () => {
    throw new ChordsRunRecallError("CHORDS_RECALL_PAUSED");
  });
  const tool = register("bot-a", { search } as never).get("search_bot_history")!;
  await expect(tool.handler({ query: "x" }, {})).rejects.toThrow(
    /CHORDS_RECALL_PAUSED: Bots are paused/,
  );
});
