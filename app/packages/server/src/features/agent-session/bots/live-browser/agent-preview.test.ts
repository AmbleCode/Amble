import { describe, expect, it, vi } from "vitest";
import { BotLiveBrowserResultSchema } from "@getpaseo/protocol/bot-live-browser";
import { AgentBrowserActivity } from "../../agent-browser-preview/index.js";
import { BotsLiveBrowserHost, LiveBrowserControl, type LiveBrowserAccess } from "./index.js";

const owner: LiveBrowserAccess = {
  principalId: "dev-1",
  ownerAllowed: () => true,
  supportsAgentControl: () => true,
};
const viewer: LiveBrowserAccess = { principalId: "dev-2", ownerAllowed: () => false };
const PREVIEW = { browserId: "tab-1", workspaceId: "ws-1" };
const FRAME = {
  frameId: 1,
  dataBase64: "AAAA",
  mimeType: "image/jpeg" as const,
  width: 10,
  height: 10,
};

function setup() {
  const control = new LiveBrowserControl({
    audit: { startRun: async (binding: unknown) => binding },
    store: { load: async () => [], save: async () => undefined },
    now: () => 1000,
  });
  const view = vi.fn(async () => ({ preview: PREVIEW, frame: FRAME, paused: null }));
  const host = new BotsLiveBrowserHost({
    control,
    session: {
      interactive: false,
      state: (_access: unknown, input: { botId: string }) => control.get(input.botId),
      paused: () => null,
    } as never,
    frames: {} as never,
    grantActive: async () => false,
    activity: { view, control: () => undefined, take: vi.fn(), handBack: vi.fn() },
  });
  const request = (access: LiveBrowserAccess) =>
    host.request(access, { action: "preview", botId: "agent-a" }, "session-1");
  return { control, view, request };
}

describe("agent browser preview request", () => {
  it("gives an Owner the driven tab and its frame, with no computer grant needed", async () => {
    const { request, view } = setup();
    const result = await request(owner);
    expect(view).toHaveBeenCalledWith("agent-a");
    expect(result.preview).toEqual(PREVIEW);
    expect(result.frame).toEqual(FRAME);
    expect(BotLiveBrowserResultSchema.safeParse(result).success).toBe(true);
  });

  it("refuses anyone who is not an Owner before reading the browser", async () => {
    const { request, view } = setup();
    await expect(request(viewer)).rejects.toMatchObject({ code: "BOT_LIVE_DENIED" });
    expect(view).not.toHaveBeenCalled();
  });

  it("shows nothing while a person holds the browser", async () => {
    const { request, view, control } = setup();
    await control.take("agent-a", "dev-1", "session-1");
    const result = await request(owner);
    expect(result.preview).toBeNull();
    expect(result.frame).toBeNull();
    expect(view).not.toHaveBeenCalled();
  });
});

describe("agent browser take control request", () => {
  function withActivity() {
    const execute = vi.fn(async () => ({
      requestId: "r",
      ok: true,
      result: { command: "click", browserId: "tab-1" },
    }));
    const activity = new AgentBrowserActivity({
      broker: { execute } as never,
      turnId: () => "turn-1",
    });
    const { control } = setup();
    const host = new BotsLiveBrowserHost({
      control,
      session: {
        interactive: false,
        state: (_access: unknown, input: { botId: string }) => control.get(input.botId),
        paused: () => null,
      } as never,
      frames: {} as never,
      grantActive: async () => false,
      activity,
    });
    const send = (action: string, access: LiveBrowserAccess = owner) =>
      host.request(access, { action, botId: "agent-a" }, "session-1");
    return { activity, send };
  }

  it("lets an Owner take a tab the agent is using, then hand it back", async () => {
    const { activity, send } = withActivity();
    await activity.view("agent-a").catch(() => undefined);
    await (activity as never as { observe(i: unknown): Promise<unknown> }).observe({
      agentId: "agent-a",
      workspaceId: "ws-1",
      command: { command: "click", args: { browserId: "tab-1" } },
    });
    const taken = await send("agent_take");
    expect(taken.agentControl).toEqual({ holder: "human", resumeSnapshotRequired: true });
    expect(BotLiveBrowserResultSchema.safeParse(taken).success).toBe(true);
    const back = await send("agent_hand_back");
    expect(back.agentControl).toEqual({ holder: "agent", resumeSnapshotRequired: true });
  });

  it("refuses a non-Owner, and a take with no tab", async () => {
    const { send } = withActivity();
    await expect(send("agent_take", viewer)).rejects.toMatchObject({ code: "BOT_LIVE_DENIED" });
    await expect(send("agent_take")).rejects.toMatchObject({ code: "BOT_LIVE_INVALID" });
  });
});
