import { describe, expect, it, vi } from "vitest";
import { emptyDotsData, type DotsData } from "../model";

vi.mock("../device-store", () => ({ dotsRepository: {} }));

import { botConversationRouteFor } from "./index";

function data(): DotsData {
  return {
    ...emptyDotsData(),
    dots: [{ id: "bot 1" }],
    chats: [
      { dotId: "bot 1", draftId: "draft-1", serverId: "s1", agentId: "a1", workspaceId: "w1" },
      { dotId: "gone", draftId: "draft-2", serverId: "s1", agentId: "a2", workspaceId: "w1" },
      { dotId: "bot 1", draftId: "draft-3", serverId: "s1", agentId: "a3", workspaceId: null },
    ],
  } as unknown as DotsData;
}

describe("botConversationRouteFor", () => {
  it("routes a Bot's agent to its Bot workspace in the Bots tab", () => {
    expect(botConversationRouteFor(data(), { serverId: "s1", agentId: "a1" })).toBe(
      "/dots?specialist=bot%201&panel=computer&conversation=draft-1",
    );
  });

  it("leaves ordinary agents, deleted Bots, unlinked chats and other hosts alone", () => {
    expect(botConversationRouteFor(data(), { serverId: "s1", agentId: "other" })).toBeNull();
    expect(botConversationRouteFor(data(), { serverId: "s1", agentId: "a2" })).toBeNull();
    expect(botConversationRouteFor(data(), { serverId: "s1", agentId: "a3" })).toBeNull();
    expect(botConversationRouteFor(data(), { serverId: "s2", agentId: "a1" })).toBeNull();
  });
});
