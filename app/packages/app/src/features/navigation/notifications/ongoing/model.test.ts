import { describe, expect, it } from "vitest";
import type { ActivityItem } from "@/features/navigation/activity/badge-source";
import {
  buildOngoingChatsNotification,
  ongoingChatsNotificationKind,
  selectRunningChats,
} from "./model";

function item(overrides: Partial<ActivityItem> = {}): ActivityItem {
  return {
    key: `${overrides.serverId ?? "srv-1"}\0${overrides.agentId ?? "a-1"}`,
    serverId: "srv-1",
    agentId: "a-1",
    workspaceId: "ws-1",
    projectId: "proj-1",
    projectName: "Amble",
    workspaceName: "main",
    title: "Fix tests",
    state: "running",
    pendingPermissionCount: 0,
    lastError: null,
    attentionTimestamp: new Date(1000),
    taskProgress: null,
    ...overrides,
  };
}

describe("selectRunningChats", () => {
  it("keeps only running items and puts the focused chat first", () => {
    const running = selectRunningChats(
      [
        item({ agentId: "idle", state: "ready" }),
        item({ agentId: "newer", attentionTimestamp: new Date(5000) }),
        item({ agentId: "focused", attentionTimestamp: new Date(1000) }),
        item({ agentId: "failed", state: "failed" }),
      ],
      { "srv-1": "focused" },
    );

    expect(running.map((chat) => chat.agentId)).toEqual(["focused", "newer"]);
  });

  it("orders unfocused running chats by newest timestamp then id", () => {
    const running = selectRunningChats([
      item({ serverId: "srv-2", agentId: "b", attentionTimestamp: new Date(2000) }),
      item({ serverId: "srv-1", agentId: "a", attentionTimestamp: new Date(3000) }),
      item({ serverId: "srv-1", agentId: "c", attentionTimestamp: new Date(2000) }),
    ]);

    expect(running.map((chat) => `${chat.serverId}:${chat.agentId}`)).toEqual([
      "srv-1:a",
      "srv-1:c",
      "srv-2:b",
    ]);
  });
});

describe("buildOngoingChatsNotification", () => {
  it("returns null when no chats are running", () => {
    expect(buildOngoingChatsNotification([])).toBeNull();
  });

  it("formats a single running chat and targets it on tap", () => {
    const notice = buildOngoingChatsNotification([
      { serverId: "srv-1", agentId: "a-1", title: "Fix tests", focused: true, updatedAtMs: 10 },
    ]);

    expect(notice).toMatchObject({
      title: "Chat running",
      body: "Fix tests",
      count: 1,
      data: { serverId: "srv-1", agentId: "a-1", reason: "ongoing" },
    });
  });

  it("uses a fallback body when the running chat has no title", () => {
    const notice = buildOngoingChatsNotification([
      { serverId: "srv-1", agentId: "a-1", title: null, focused: false, updatedAtMs: 10 },
    ]);

    expect(notice?.body).toBe("Tap to reopen the chat.");
  });

  it("summarizes multiple running chats and targets the primary chat on tap", () => {
    const notice = buildOngoingChatsNotification([
      { serverId: "srv-1", agentId: "a-1", title: "Refactor auth", focused: true, updatedAtMs: 10 },
      { serverId: "srv-2", agentId: "a-2", title: "Ship fix", focused: false, updatedAtMs: 20 },
      { serverId: "srv-2", agentId: "a-3", title: "Docs", focused: false, updatedAtMs: 30 },
    ]);

    expect(notice).toMatchObject({
      title: "3 chats running",
      body: "Refactor auth and 2 more",
      count: 3,
      data: { serverId: "srv-1", agentId: "a-1", reason: "ongoing" },
    });
  });
});

describe("ongoingChatsNotificationKind", () => {
  it("keeps the quiet notification while Live status is off", () => {
    const off = { liveStatusSupported: true, liveStatus: false };
    expect(ongoingChatsNotificationKind({ ...off, fdroid: false })).toBe("standard");
    expect(ongoingChatsNotificationKind({ ...off, fdroid: true })).toBe("none");
  });

  it("uses a Live Update only where Android has one and the switch is on", () => {
    const on = { liveStatus: true, fdroid: false };
    expect(ongoingChatsNotificationKind({ ...on, liveStatusSupported: true })).toBe("live");
    expect(ongoingChatsNotificationKind({ ...on, liveStatusSupported: false })).toBe("standard");
  });
});
