import { describe, expect, it, vi } from "vitest";
import { ChannelPromptBroker } from "../../features/chat-agents/channel-prompts/index.js";
import type { ChannelDelivery } from "../../features/chat-agents/channel-agent/index.js";
import { createTextApprovals, type ExtraTransportOptions } from "./extra-common.js";

function delivery(userId: string, text: string, replies: string[]): ChannelDelivery {
  return {
    message: {
      eventId: `e-${text}`,
      platform: "matrix",
      workspaceId: "w",
      channelId: "room",
      threadId: "t",
      userId,
      text,
      occurredAt: new Date(0).toISOString(),
    },
    reply: async (value) => void replies.push(value),
  };
}

describe("typed-reply approvals for Matrix, Mattermost, Google Chat and WhatsApp", () => {
  async function setup(approverUserIds?: string[]) {
    const broker = new ChannelPromptBroker();
    const replies: string[] = [];
    const approvals = createTextApprovals(
      { prompts: broker, connection: { platform: "matrix" } } as unknown as ExtraTransportOptions,
      new AbortController().signal,
    );
    const first = delivery("owner", "do it", replies);
    const surface = approvals.surfaceFor(first)!;
    expect(surface.capabilities).toEqual({ code: false, approval: true });
    broker.beginTurn({
      agentId: "a",
      platform: "matrix",
      userId: "owner",
      channelId: "room",
      surface,
      ...(approverUserIds ? { approverUserIds } : {}),
    });
    const status = broker.requestApproval({
      agentId: "a",
      title: "Run tests",
      detail: "npm test",
      scopes: ["session"],
    });
    await vi.waitFor(() => expect(replies).toHaveLength(1));
    const reference = /approve ([A-Za-z0-9_-]{8})"/u.exec(replies[0]!)![1]!;
    return { approvals, replies, status, reference };
  }

  it("shows only the offered choices and settles on the author's typed answer", async () => {
    const { approvals, replies, status, reference } = await setup();
    expect(replies[0]).toContain(`approve session ${reference}`);
    expect(replies[0]).not.toContain("approve always");
    expect(
      await approvals.intercept(delivery("owner", `approve session ${reference}`, replies)),
    ).toBe(true);
    expect(await status).toBe("approved_session");
    expect(replies.at(-1)).toBe("Approved for this session.");
  });

  it("refuses a different sender, keeps the card live, then accepts a configured approver", async () => {
    const { approvals, replies, status, reference } = await setup(["second"]);
    expect(await approvals.intercept(delivery("third", `deny ${reference}`, replies))).toBe(true);
    expect(replies.at(-1)).toBe("This request is not yours.");
    expect(await approvals.intercept(delivery("second", `deny ${reference}`, replies))).toBe(true);
    expect(await status).toBe("denied");
  });

  it("treats an unknown reference as ordinary chat and a settled one as ended", async () => {
    const { approvals, replies, status, reference } = await setup();
    expect(await approvals.intercept(delivery("owner", "approve ABCDEFGH", replies))).toBe(false);
    expect(
      await approvals.intercept(delivery("owner", `approve always ${reference}`, replies)),
    ).toBe(true);
    expect(replies.at(-1)).toBe("That choice is not offered for this request.");
    await approvals.intercept(delivery("owner", `approve ${reference}`, replies));
    expect(await status).toBe("approved");
    expect(await approvals.intercept(delivery("owner", `approve ${reference}`, replies))).toBe(
      false,
    );
  });
});
