import { describe, expect, it, vi } from "vitest";
import {
  deliverNotificationReply,
  type DeliverNotificationReplyDeps,
  type NotificationReplyClient,
} from "./reply";

function makeClient(overrides: Partial<NotificationReplyClient> = {}): NotificationReplyClient {
  return {
    isConnected: true,
    sendAgentMessage: vi.fn(async () => ({ deliveryStatus: "started" })),
    ...overrides,
  };
}

function makeDeps(
  overrides: Partial<DeliverNotificationReplyDeps> = {},
): DeliverNotificationReplyDeps {
  return {
    isHostRegistered: () => true,
    getClient: () => makeClient(),
    createMessageId: () => "msg-1",
    dismissChatNotifications: vi.fn(async () => {}),
    notifyFailure: vi.fn(async () => {}),
    ...overrides,
  };
}

describe("deliverNotificationReply", () => {
  it("sends through the host client as a person message and clears stale alerts", async () => {
    const client = makeClient();
    const deps = makeDeps({ getClient: () => client });

    const sent = await deliverNotificationReply(
      { serverId: "srv-1", agentId: "agent-1", text: "Looks good, ship it." },
      deps,
    );

    expect(sent).toBe(true);
    expect(client.sendAgentMessage).toHaveBeenCalledWith("agent-1", "Looks good, ship it.", {
      messageId: "msg-1",
      confirmRemoteAgent: true,
      taskMode: "agent",
    });
    expect(deps.dismissChatNotifications).toHaveBeenCalledWith({
      serverId: "srv-1",
      agentId: "agent-1",
    });
    expect(deps.notifyFailure).not.toHaveBeenCalled();
  });

  it("refuses unregistered hosts without sending", async () => {
    const client = makeClient();
    const deps = makeDeps({ isHostRegistered: () => false, getClient: () => client });

    const sent = await deliverNotificationReply(
      { serverId: "srv-removed", agentId: "agent-1", text: "hello" },
      deps,
    );

    expect(sent).toBe(false);
    expect(client.sendAgentMessage).not.toHaveBeenCalled();
    expect(deps.notifyFailure).toHaveBeenCalledWith({
      serverId: "srv-removed",
      agentId: "agent-1",
      reason: "offline",
    });
  });

  it("refuses disconnected hosts without sending", async () => {
    const client = makeClient({ isConnected: false });
    const deps = makeDeps({ getClient: () => client });

    const sent = await deliverNotificationReply(
      { serverId: "srv-1", agentId: "agent-1", text: "hello" },
      deps,
    );

    expect(sent).toBe(false);
    expect(client.sendAgentMessage).not.toHaveBeenCalled();
    expect(deps.notifyFailure).toHaveBeenCalledWith({
      serverId: "srv-1",
      agentId: "agent-1",
      reason: "offline",
    });
  });

  it("reports daemon authority refusals without clearing notifications", async () => {
    const client = makeClient({
      sendAgentMessage: vi.fn(async () => {
        throw new Error("This device is not allowed to send messages to this chat.");
      }),
    });
    const deps = makeDeps({ getClient: () => client });

    const sent = await deliverNotificationReply(
      { serverId: "srv-1", agentId: "agent-1", text: "hello" },
      deps,
    );

    expect(sent).toBe(false);
    expect(deps.dismissChatNotifications).not.toHaveBeenCalled();
    expect(deps.notifyFailure).toHaveBeenCalledWith({
      serverId: "srv-1",
      agentId: "agent-1",
      reason: "refused",
      detail: "This device is not allowed to send messages to this chat.",
    });
  });
});
