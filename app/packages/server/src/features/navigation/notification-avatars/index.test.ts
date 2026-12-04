import { SONG_AGENT_DESCRIPTOR_LABEL } from "@getpaseo/protocol/song-creation";
import { describe, expect, test } from "vitest";
import {
  notificationSender,
  notificationSenderPushFields,
  withNotificationSender,
} from "./index.js";

function botLabels(descriptor: Record<string, unknown>): Record<string, string> {
  return {
    [SONG_AGENT_DESCRIPTOR_LABEL]: JSON.stringify({
      version: 1,
      dotId: "dot-1",
      name: "Mira",
      instructions: "Watch the build.",
      createdAt: 1,
      ...descriptor,
    }),
  };
}

const push = {
  title: "Agent finished",
  body: "Done",
  data: { serverId: "host", workspaceId: "w", agentId: "a", reason: "finished" },
};

describe("notification sender", () => {
  test("names a Bot by its id and display name", () => {
    expect(notificationSender(botLabels({}))).toEqual({ profile: "dot-1", botName: "Mira" });
  });

  test("an ordinary agent, or a malformed descriptor, has no sender", () => {
    expect(notificationSender(undefined)).toBeNull();
    expect(notificationSender({ other: "x" })).toBeNull();
    expect(notificationSender({ [SONG_AGENT_DESCRIPTOR_LABEL]: "{not json" })).toBeNull();
  });

  test("the name is put on one line and bounded", () => {
    const sender = notificationSender(botLabels({ name: `  Mira\n  the   ${"x".repeat(100)}` }));
    expect(sender?.botName.startsWith("Mira the x")).toBe(true);
    expect(sender?.botName.length).toBeLessThanOrEqual(64);
  });

  test("a Bot's push keeps its routing data and gains the two fields, and nothing else", () => {
    const named = withNotificationSender(push, botLabels({}));
    expect(named).toEqual({
      ...push,
      data: { ...push.data, profile: "dot-1", botName: "Mira" },
    });
    expect(JSON.stringify(named)).not.toMatch(/https?:/);
  });

  test("another agent's push is returned unchanged", () => {
    expect(withNotificationSender(push, {})).toBe(push);
  });

  test("only a push naming a Bot is mutable", () => {
    expect(notificationSenderPushFields({ profile: "dot-1" })).toEqual({ mutableContent: true });
    expect(notificationSenderPushFields({ profile: "" })).toEqual({});
    expect(notificationSenderPushFields(undefined)).toEqual({});
  });
});
