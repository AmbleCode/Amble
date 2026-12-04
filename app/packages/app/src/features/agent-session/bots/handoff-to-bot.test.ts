import { describe, expect, it } from "vitest";
import { SONG_AGENT_DESCRIPTOR_LABEL } from "@getpaseo/protocol/song-creation";
import { reconcileHostBotsAgents, type DiscoveredBotsAgent } from "./agent-discovery/reconcile";
import { emptyDotsData, type DotChat, type DotsData } from "./model";
import { botConversationRouteFor } from "./notification-route";

// When one Bot hands work to another, the host prompts the receiving Bot's own agent, and the
// reply lands in that Bot's conversation. These tests pin where the app shows that conversation.

const chat = (dotId: string, agentId: string, draftId: string): DotChat => ({
  draftId,
  dotId,
  pageId: null,
  title: dotId,
  createdAt: 1,
  serverId: "computer",
  workspaceId: "workspace",
  agentId,
});

const data: DotsData = {
  ...emptyDotsData(),
  dots: [
    { id: "asker", name: "Asker", instructions: "", spaceId: null },
    { id: "receiver", name: "Receiver", instructions: "", spaceId: null },
  ],
  chats: [chat("asker", "asker-agent", "asker-chat"), chat("receiver", "receiver-agent", "r-chat")],
};

function receiverAgent(agentId: string, dotId = "receiver"): DiscoveredBotsAgent {
  return {
    serverId: "computer",
    agentId,
    workspaceId: "workspace",
    provider: "codex",
    model: null,
    labels: {
      [SONG_AGENT_DESCRIPTOR_LABEL]: JSON.stringify({
        version: 1,
        dotId,
        name: "Receiver",
        instructions: "Review drafts.",
        createdAt: 5,
      }),
    },
  };
}

describe("a Bot-to-Bot hand-off in the app", () => {
  it("opens the reply in the receiving Bot's own conversation, not the asker's", () => {
    const route = botConversationRouteFor(data, {
      serverId: "computer",
      agentId: "receiver-agent",
    });
    expect(route).toBe("/dots?specialist=receiver&panel=computer&conversation=r-chat");
    expect(botConversationRouteFor(data, { serverId: "computer", agentId: "asker-agent" })).toBe(
      "/dots?specialist=asker&panel=computer&conversation=asker-chat",
    );
  });

  it("adds nothing when the receiving Bot's agent is already linked", () => {
    expect(reconcileHostBotsAgents(data, [receiverAgent("receiver-agent")])).toBe(data);
  });

  it("lists a receiving agent this device has not seen under the receiving Bot", () => {
    const next = reconcileHostBotsAgents(data, [receiverAgent("receiver-agent-2")]);
    expect(next.dots.map((dot) => dot.id)).toEqual(["asker", "receiver"]);
    const added = next.chats.filter((row) => row.agentId === "receiver-agent-2");
    expect(added).toEqual([
      expect.objectContaining({ dotId: "receiver", draftId: "host-song-receiver-agent-2" }),
    ]);
    // The asker's conversation and the open selection are left as they were.
    expect(next.chats.find((row) => row.dotId === "asker")).toEqual(data.chats[0]);
    expect(next.selectedDotId).toBe(data.selectedDotId);
  });
});
