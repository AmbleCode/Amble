import { describe, expect, it } from "vitest";
import { isReplyNotificationAction, resolveReplyNotificationResponse } from "./reply-actions";

const baseData = {
  serverId: "srv-1",
  workspaceId: "ws-1",
  agentId: "agent-1",
  reason: "finished",
};

describe("isReplyNotificationAction", () => {
  it("matches only the registered reply identifier", () => {
    expect(isReplyNotificationAction("reply")).toBe(true);
    expect(isReplyNotificationAction("approve")).toBe(false);
    expect(isReplyNotificationAction("expo.modules.notifications.actions.DEFAULT")).toBe(false);
  });
});

describe("resolveReplyNotificationResponse", () => {
  it("returns trimmed server, agent and message text", () => {
    expect(
      resolveReplyNotificationResponse({
        actionIdentifier: "reply",
        userText: "  Run the tests next  ",
        data: { ...baseData, serverId: " srv-1 ", agentId: " agent-1 " },
      }),
    ).toEqual({
      serverId: "srv-1",
      agentId: "agent-1",
      text: "Run the tests next",
    });
  });

  it("rejects blank or missing reply text", () => {
    expect(
      resolveReplyNotificationResponse({
        actionIdentifier: "reply",
        userText: "   ",
        data: baseData,
      }),
    ).toBeNull();
    expect(
      resolveReplyNotificationResponse({
        actionIdentifier: "reply",
        userText: undefined,
        data: baseData,
      }),
    ).toBeNull();
  });

  it("rejects non-reply actions and missing target ids", () => {
    expect(
      resolveReplyNotificationResponse({
        actionIdentifier: "expo.modules.notifications.actions.DEFAULT",
        userText: "hello",
        data: baseData,
      }),
    ).toBeNull();
    expect(
      resolveReplyNotificationResponse({
        actionIdentifier: "reply",
        userText: "hello",
        data: { serverId: "srv-1" },
      }),
    ).toBeNull();
    expect(
      resolveReplyNotificationResponse({
        actionIdentifier: "reply",
        userText: "hello",
        data: undefined,
      }),
    ).toBeNull();
  });

  it("refuses plugin and terminal notification payloads", () => {
    expect(
      resolveReplyNotificationResponse({
        actionIdentifier: "reply",
        userText: "hello",
        data: { ...baseData, kind: "plugin", pluginId: "p", notificationId: "n" },
      }),
    ).toBeNull();
    expect(
      resolveReplyNotificationResponse({
        actionIdentifier: "reply",
        userText: "hello",
        data: { ...baseData, terminalId: "term-1" },
      }),
    ).toBeNull();
  });
});
