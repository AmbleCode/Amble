import { expect, test, vi } from "vitest";
import { SONG_AGENT_DESCRIPTOR_LABEL } from "@getpaseo/protocol/song-creation";
import type { PaseoToolDefinition } from "../../../../server/agent/tools/types.js";
import { BotsAgentSetupService } from "./setup.js";
import { registerBotsAgentToolsInScope, type BotsAgentToolsPort } from "./tools.js";

const bot = {
  agentId: "bot-a",
  status: "idle",
  provider: "codex",
  labels: {
    [SONG_AGENT_DESCRIPTOR_LABEL]: JSON.stringify({
      version: 1,
      dotId: "dot-a",
      name: "A",
      instructions: "x",
      createdAt: 1,
    }),
  },
};

function fixture() {
  const requestHelp = vi.fn(async () => ({ status: "handed_back" as const, instruction: "ok" }));
  const port = {
    service: new BotsAgentSetupService({ load: async () => null, save: async () => {} }),
    authorize: async () => true,
    launch: async () => {},
    enroll: async () => {},
    publish: async () => {},
    candidates: async () => ({ agents: [bot] }),
    liveBrowser: { requestHelp },
  } as unknown as BotsAgentToolsPort;
  const register = (scope: {
    callerAgentId?: string;
    agentSchemas: boolean;
    voiceOnly?: boolean;
  }) => {
    const tools = new Map<string, PaseoToolDefinition>();
    registerBotsAgentToolsInScope(scope, port, (name, config, handler) => {
      tools.set(name, { name, ...config, handler });
    });
    return tools;
  };
  return { register, requestHelp };
}

test("request_browser_help is a Chords-bot-only tool and passes only a bounded reason", async () => {
  const f = fixture();
  const tool = f
    .register({ callerAgentId: "bot-a", agentSchemas: true })
    .get("request_browser_help")!;
  expect(tool.description).toMatch(/Never try to solve a CAPTCHA/);
  const signal = new AbortController().signal;
  const result = await tool.handler({ reason: "CAPTCHA on login" }, { signal } as never);
  expect(result.structuredContent).toMatchObject({ status: "handed_back" });
  expect(f.requestHelp).toHaveBeenCalledWith("bot-a", "CAPTCHA on login", signal);

  await expect(tool.handler({ reason: "" }, {} as never)).rejects.toThrow("SONG_LIVE_INVALID");
  await expect(tool.handler({ reason: "x", botId: "other" }, {} as never)).rejects.toThrow(
    "SONG_LIVE_INVALID",
  );

  const other = f.register({ callerAgentId: "not-a-bot", agentSchemas: true });
  await expect(
    other.get("request_browser_help")!.handler({ reason: "x" }, {} as never),
  ).rejects.toThrow("SONG_AGENT_SETUP_DENIED");
  expect(f.register({ callerAgentId: "bot-a", agentSchemas: true, voiceOnly: true }).size).toBe(0);
});
