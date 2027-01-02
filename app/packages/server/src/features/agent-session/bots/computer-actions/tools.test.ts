import { expect, it, vi } from "vitest";
import type { PaseoToolDefinition } from "../../../../server/agent/tools/types.js";
import type { BotComputerActionResult } from "@getpaseo/protocol/bot-computer";
import {
  callableToolNames,
  hideBotBrowserToolsFromOrdinaryAgent,
  registerBotsComputerToolsInScope,
} from "./tools.js";
import { WEB_PAGE_TEXT_NOTICE } from "../../../browser-access/web-page-label/index.js";
const target = { serverId: "host", agentId: "agent", dotId: "dot", workspaceId: "workspace" };
const output: BotComputerActionResult = {
  type: "bot_computer_action",
  entry: {
    ...target,
    id: "entry",
    action: "screenshot",
    actor: "agent",
    status: "succeeded",
    createdAt: 1,
    updatedAt: 2,
  },
  result: {
    command: "screenshot",
    browserId: "11111111-1111-4111-8111-111111111111",
    mimeType: "image/png",
    dataBase64: "c2NyZWVu",
    width: 100,
    height: 100,
  },
};
it("registers bounded computer tools through exact host-resolved access and sends screenshot as an image", async () => {
  const tools = new Map<string, PaseoToolDefinition["handler"]>();
  const action = vi.fn(async () => output);
  const port = {
    service: { action } as never,
    isSpecialist: async () => true,
    resolve: vi.fn(async (agentId: string) => ({
      access: { ownerId: "owner", actor: "agent" as const, agentId, authorize: async () => true },
      target,
    })),
  };
  registerBotsComputerToolsInScope({ callerAgentId: "agent" }, port, (name, _config, handler) => {
    tools.set(name, handler);
  });
  expect([...tools.keys()].sort()).toEqual([
    "bot_browser_click",
    "bot_browser_key",
    "bot_browser_logs",
    "bot_browser_navigate",
    "bot_browser_read",
    "bot_browser_screenshot",
    "bot_browser_scroll",
    "bot_browser_snapshot",
    "bot_browser_type",
  ]);
  const signal = new AbortController().signal;
  const result = await tools.get("bot_browser_screenshot")!({}, { signal });
  expect(action).toHaveBeenCalledWith(
    expect.objectContaining({ actor: "agent", agentId: "agent" }),
    target,
    { action: "screenshot" },
    signal,
  );
  expect(result.content).toContainEqual({ type: "image", mimeType: "image/png", data: "c2NyZWVu" });
  expect(result.content[0]?.text).not.toContain("c2NyZWVu");
  expect(result.structuredContent).toEqual(output);
});
it("tools do not accept malformed or cross-agent access and cannot execute in voice-only scope", async () => {
  const tools = new Map<string, PaseoToolDefinition["handler"]>();
  const action = vi.fn();
  const port = {
    service: { action } as never,
    isSpecialist: async () => true,
    resolve: vi.fn(async () => ({
      access: {
        ownerId: "owner",
        actor: "agent" as const,
        agentId: "other",
        authorize: async () => true,
      },
      target,
    })),
  };
  registerBotsComputerToolsInScope(
    { callerAgentId: "agent", voiceOnly: true },
    port,
    (name, _config, handler) => {
      tools.set(name, handler);
    },
  );
  expect(tools.size).toBe(0);
  registerBotsComputerToolsInScope({ callerAgentId: "agent" }, port, (name, _config, handler) => {
    tools.set(name, handler);
  });
  expect(await tools.get("bot_browser_snapshot")!({}, {})).toMatchObject({
    isError: true,
    content: [{ type: "text", text: expect.stringContaining("Bots only") }],
    structuredContent: {
      code: "BOT_COMPUTER_DENIED",
      hint: expect.stringContaining("use the desktop_* tools"),
    },
  });
  expect(action).not.toHaveBeenCalled();
});

const definition = (name: string): PaseoToolDefinition =>
  ({ name, description: name, inputSchema: {}, handler: async () => ({ content: [] }) }) as never;
function catalogOf(...names: string[]) {
  const tools = new Map(names.map((name) => [name, definition(name)]));
  const executeTool = vi.fn(async () => ({ content: [] }));
  return { tools, getTool: (name: string) => tools.get(name), executeTool };
}
const portFor = (isSpecialist: () => Promise<boolean>) => ({ isSpecialist }) as never;
it("hides the Bot browser tools, and refuses them, for an agent that is not a Bot specialist", async () => {
  const catalog = catalogOf("bot_browser_snapshot", "desktop_click", "list_agents");
  const visible = await hideBotBrowserToolsFromOrdinaryAgent(
    catalog,
    portFor(async () => false),
    "ordinary",
  );
  expect([...visible.tools.keys()]).toEqual(["desktop_click", "list_agents"]);
  expect(visible.getTool("bot_browser_snapshot")).toBeUndefined();
  await expect(visible.executeTool("bot_browser_snapshot", {})).rejects.toMatchObject({
    code: "BOT_COMPUTER_DENIED",
  });
  await visible.executeTool("desktop_click", {});
  expect(catalog.executeTool).toHaveBeenCalledTimes(1);
});
it("keeps the Bot browser tools for a Bot specialist, the schema manifest and unreadable membership", async () => {
  const catalog = catalogOf("bot_browser_snapshot", "desktop_click");
  for (const [port, caller] of [
    [portFor(async () => true), "specialist"],
    [portFor(async () => false), undefined],
    [portFor(async () => Promise.reject(new Error("pages unavailable"))), "unknown"],
    [undefined, "no-port"],
  ] as const)
    expect(await hideBotBrowserToolsFromOrdinaryAgent(catalog, port, caller)).toBe(catalog);
});

it("reports only the tool names the caller can load", async () => {
  const names = ["bot_browser_snapshot", "desktop_click"];
  expect(
    await callableToolNames(
      names,
      portFor(async () => false),
      "ordinary",
    ),
  ).toEqual(["desktop_click"]);
  for (const [port, caller] of [
    [portFor(async () => true), "specialist"],
    [portFor(async () => false), undefined],
    [portFor(async () => Promise.reject(new Error("pages unavailable"))), "unknown"],
    [undefined, "no-port"],
  ] as const)
    expect(await callableToolNames(names, port, caller)).toEqual(names);
});

it("marks Bot browser results as page text only while the switch is on", async () => {
  let on = false;
  const tools = new Map<string, PaseoToolDefinition["handler"]>();
  const port = {
    service: { action: async () => output } as never,
    isSpecialist: async () => true,
    resolve: async (agentId: string) => ({
      access: { ownerId: "owner", actor: "agent" as const, agentId, authorize: async () => true },
      target,
    }),
  };
  registerBotsComputerToolsInScope(
    { callerAgentId: "agent", labelsWebPageText: () => on },
    port,
    (name, _config, handler) => {
      tools.set(name, handler);
    },
  );
  const screenshot = () => tools.get("bot_browser_screenshot")!({}, {});

  const plain = await screenshot();
  on = true;
  const labelled = await screenshot();

  expect(plain.content[0]?.text).not.toContain(WEB_PAGE_TEXT_NOTICE);
  expect(plain.structuredContent).toEqual(output);
  expect(labelled.content[0]?.text?.startsWith(`${WEB_PAGE_TEXT_NOTICE}\n<untrusted-`)).toBe(true);
  expect(labelled.content[0]?.text).toContain(plain.content[0]?.text);
  expect(labelled.content[1]).toEqual(plain.content[1]);
  expect(labelled.structuredContent).toEqual({ notice: WEB_PAGE_TEXT_NOTICE, ...output });
});
