import { beforeEach, describe, expect, it, vi } from "vitest";
import { dismissChatNotifications } from "./dismiss.native";

const notifications = vi.hoisted(() => ({
  getPresentedNotificationsAsync: vi.fn(),
  dismissNotificationAsync: vi.fn(async () => {}),
}));
vi.mock("expo-notifications", () => notifications);

function delivered(identifier: string, data: Record<string, unknown>) {
  return { request: { identifier, content: { data } } };
}

const chat = { serverId: "host", agentId: "agent" };

describe("dismissChatNotifications", () => {
  beforeEach(() => vi.clearAllMocks());

  it("removes only this chat's approval and finished alerts, matched by host and agent", async () => {
    notifications.getPresentedNotificationsAsync.mockResolvedValue([
      delivered("approval", { ...chat, reason: "permission" }),
      delivered("finished", { ...chat, reason: "finished" }),
      delivered("error", { ...chat, reason: "error" }),
      delivered("other-agent", { ...chat, agentId: "b", reason: "finished" }),
      delivered("other-host", { ...chat, serverId: "b", reason: "permission" }),
      delivered("plugin", { serverId: "host", kind: "plugin", pluginId: "p" }),
    ]);
    await dismissChatNotifications(chat);
    expect(notifications.dismissNotificationAsync.mock.calls).toEqual([["approval"], ["finished"]]);
  });

  it("never fails the caller", async () => {
    notifications.getPresentedNotificationsAsync.mockRejectedValue(new Error("denied"));
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await expect(dismissChatNotifications(chat)).resolves.toBeUndefined();
  });
});
