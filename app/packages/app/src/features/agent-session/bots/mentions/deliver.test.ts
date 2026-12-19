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
    expect(taggedMessage("", "Release plan")).toBe('(I tagged you from my chat "Release plan".)');
  });

  it("carries composer attachments in the same host message request", async () => {
    const host = client({ "agent-Ada": "idle" });
    const attachment = {
      type: "uploaded_file" as const,
      id: "upload_1",
      fileName: "report.md",
      mimeType: "text/markdown",
      size: 12,
      path: "/home/user/.amble/uploads/upload_1/report.md",
    };
    const result = await deliverTags({
      targets: [target("Ada")],
      text: "(I tagged you from another chat.)",
      attachments: [{ kind: "file", attachment }],
      sourceServerId: "host",
      getClient: () => host,
      messageId: () => "id-Ada",
    });
    expect(result.failed).toEqual([]);
    expect(host.sendAgentMessage).toHaveBeenCalledWith(
      "agent-Ada",
      "(I tagged you from another chat.)",
      { messageId: "id-Ada", activeTurnBehavior: "queue", attachments: [attachment] },
    );
  });

  it("refuses attachments for a Bot on another computer", async () => {
    const host = client({ "agent-Far": "idle" });
    const result = await deliverTags({
      targets: [target("Far", "other-computer")],
      text: "(I tagged you from another chat.)",
      attachments: [
        {
          kind: "workspace_file",
          path: "report.md",
          selection: { kind: "whole_file" },
        },
      ],
      sourceServerId: "host",
      getClient: () => host,
      messageId: () => "id-Far",
    });
    expect(result.sent).toEqual([]);
    expect(result.failed.map((row) => row.reason)).toEqual([
      "attachments stay on the sending computer",
    ]);
    expect(host.sendAgentMessage).not.toHaveBeenCalled();
  });
});
