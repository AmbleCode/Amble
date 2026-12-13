import { describe, expect, it, vi } from "vitest";
import { deliverTags, taggedMessage, type TagClient } from "./deliver";

const target = (name: string, serverId = "host") => ({
  key: name,
  name,
  kind: "bot" as const,
  serverId,
  agentId: `agent-${name}`,
});

function client(status: Record<string, string | null>): TagClient {
  return {
    fetchAgent: vi.fn(async ({ agentId }) => {
      const found = status[agentId];
      if (!found) return null;
      return { agent: { status: found, archivedAt: found === "archived" ? "then" : null } };
    }),
    sendAgentMessage: vi.fn(async () => ({ deliveryStatus: "queued" as const })),
  };
}

describe("deliverTags", () => {
  it("queues for every tag, never interrupting, and says which were busy", async () => {
    const host = client({ "agent-Ada": "running", "agent-Rimuru": "idle" });
    const result = await deliverTags({
      targets: [target("Ada"), target("Rimuru")],
      text: "hello",
      getClient: () => host,
      messageId: (to) => `id-${to.key}`,
    });
    expect(result.failed).toEqual([]);
    expect(result.sent.map((row) => [row.target.name, row.busy])).toEqual([
      ["Ada", true],
      ["Rimuru", false],
    ]);
    expect(host.sendAgentMessage).toHaveBeenCalledWith("agent-Ada", "hello", {
      messageId: "id-Ada",
      activeTurnBehavior: "queue",
    });
  });

  it("reports each tag that could not be reached and still sends the others", async () => {
    const host = client({ "agent-Ada": "idle", "agent-Old": "archived" });
    vi.mocked(host.sendAgentMessage).mockRejectedValueOnce(new Error("Not authorized"));
    const result = await deliverTags({
      targets: [target("Ada"), target("Old"), target("Gone"), target("Far", "away")],
      text: "hello",
      getClient: (serverId) => (serverId === "host" ? host : null),
      messageId: (to) => to.key,
    });
    expect(result.sent).toEqual([]);
    expect(result.failed.map((row) => [row.target.name, row.reason])).toEqual([
      ["Ada", "Not authorized"],
      ["Old", "its chat is archived or gone"],
      ["Gone", "its chat is archived or gone"],
      ["Far", "its computer is not connected"],
    ]);
  });

  it("names the chat the message came from", () => {
    expect(taggedMessage("do it", "Release\nplan")).toBe(
      '(I tagged you from my chat "Release plan".)\n\ndo it',
    );
    expect(taggedMessage("do it", null)).toBe("(I tagged you from another chat.)\n\ndo it");
  });
});
