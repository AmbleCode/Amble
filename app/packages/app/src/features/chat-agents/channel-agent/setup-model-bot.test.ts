import { describe, expect, it, vi } from "vitest";
import { openChannelSetupForm, type ChannelSetupDependencies } from "./setup-model";

const BOT = { agentId: "11111111-1111-4111-a111-111111111111", dotId: "dot-1", name: "Research" };

function dependencies(withBots: boolean): ChannelSetupDependencies {
  return {
    newId: () => "conn-1",
    load: vi.fn(async () => ({
      connections: [],
      providers: ["claude"],
      projects: [{ id: "project-1", name: "Example app" }],
    })),
    configure: vi.fn(async (config) => {
      const { credentials: _, ...publicConfig } = config;
      return { ...publicConfig, state: "online" as const };
    }),
    remove: vi.fn(async () => undefined),
    ...(withBots ? { bots: vi.fn(async () => [BOT]) } : {}),
  };
}

async function textDraft(deps: ChannelSetupDependencies) {
  const model = openChannelSetupForm(deps, true);
  await model.refresh();
  model.open();
  model.setPlatform("sms");
  model.setField("userIds", "+15550100");
  return model;
}

describe("sending a chat connection to a Bot (ADR-0350)", () => {
  it("is offered only when the host accepts it", async () => {
    const deps = dependencies(false);
    const model = await textDraft(deps);
    model.setMode("bot");
    expect(model.getState().botTarget).toBe(false);
    expect(model.getState().draft.toBot).toBe(false);
  });

  it("names the chosen Bot conversation in General chat mode with no project", async () => {
    const deps = dependencies(true);
    const model = await textDraft(deps);
    model.setMode("project");
    model.setField("projectId", "project-1");
    model.setMode("bot");
    model.setField("botAgentId", BOT.agentId);
    model.setField("ownSendersOnly", true);
    model.setField("smsAccountSid", "AC0123456789abcdef0123456789abcdef");
    model.setField("smsAuthToken", "0123456789abcdef0123456789abcdef");
    model.setField("smsNumber", "+15550199");
    model.setField("publicWebhookUrl", "https://example.org/api/channel-agent/conn-1");
    model.review();
    const reviewed = model.getState().reviewed;
    expect(model.getState().error).toBeNull();
    expect(reviewed).toMatchObject({
      mode: "chat",
      projectId: null,
      bot: { agentId: BOT.agentId, dotId: BOT.dotId, ownSendersOnly: true },
    });
  });

  it("refuses review until a current Bot is chosen", async () => {
    const deps = dependencies(true);
    const model = await textDraft(deps);
    model.setMode("bot");
    model.review();
    expect(model.getState().reviewed).toBeNull();
    expect(model.getState().error).toContain("CHANNEL_BOT_UNAVAILABLE");
    model.setField("botAgentId", "someone-else");
    model.review();
    expect(model.getState().reviewed).toBeNull();
    expect(deps.configure).not.toHaveBeenCalled();
  });

  it("a Bot list that fails to load leaves other setup working", async () => {
    const deps = dependencies(true);
    deps.bots = vi.fn(async () => {
      throw new Error("offline");
    });
    const model = await textDraft(deps);
    expect(model.getState().error).toBeNull();
    expect(model.getState().bots).toEqual([]);
  });

  it("returning to General chat drops the Bot", async () => {
    const deps = dependencies(true);
    const model = await textDraft(deps);
    model.setMode("bot");
    model.setField("botAgentId", BOT.agentId);
    model.setMode("chat");
    model.setField("smsAccountSid", "AC0123456789abcdef0123456789abcdef");
    model.setField("smsAuthToken", "0123456789abcdef0123456789abcdef");
    model.setField("smsNumber", "+15550199");
    model.setField("publicWebhookUrl", "https://example.org/api/channel-agent/conn-1");
    model.review();
    expect(model.getState().reviewed).not.toHaveProperty("bot");
  });
});
