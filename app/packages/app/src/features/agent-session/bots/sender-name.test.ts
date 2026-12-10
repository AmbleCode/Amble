import { describe, expect, it } from "vitest";
import { BOT_AGENT_DESCRIPTOR_LABEL } from "@getpaseo/protocol/bot-creation";
import { botSenderName } from "./sender-name";
import { emptyDotsData, type DotsData } from "./model";

const bot = (id: string, name: string) => ({ id, name, instructions: "", spaceId: null });
const data: DotsData = {
  ...emptyDotsData(),
  dots: [bot("rimuru", "Rimuru"), bot("jett", "Jett")],
  chats: [
    {
      draftId: "draft",
      dotId: "rimuru",
      pageId: null,
      title: "Make sure you have everything ready",
      createdAt: 1,
      serverId: "other-computer",
      workspaceId: null,
      agentId: "coordinator",
    },
  ],
};
const labels = {
  [BOT_AGENT_DESCRIPTOR_LABEL]: JSON.stringify({
    version: 1,
    dotId: "jett",
    name: "Name when created",
    instructions: "Write",
    createdAt: 1,
  }),
};

describe("botSenderName", () => {
  it("names a labelled agent after its Bot as the Bot is called now", () => {
    expect(botSenderName(data, { agentId: "worker", serverId: "here", labels })).toBe("Jett");
  });

  it("finds an unlabelled chat in the Bot's chat list, on its own computer only", () => {
    expect(botSenderName(data, { agentId: "coordinator", serverId: "other-computer" })).toBe(
      "Rimuru",
    );
    expect(botSenderName(data, { agentId: "coordinator" })).toBe("Rimuru");
    expect(botSenderName(data, { agentId: "coordinator", serverId: "here" })).toBeNull();
  });

  it("names nothing for other agents and for a Bot this device no longer has", () => {
    expect(botSenderName(data, { agentId: "someone", serverId: "here" })).toBeNull();
    expect(botSenderName({ ...data, dots: [] }, { agentId: "worker", labels })).toBeNull();
  });
});
