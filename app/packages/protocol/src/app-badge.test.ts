import { describe, expect, it } from "vitest";
import { countAppBadgeChats, PushAppBadgeSchema } from "./app-badge.js";
import { RegisterPushTokenMessageSchema } from "./messages.js";

describe("push app badge", () => {
  it("stays optional so older apps and computers keep registering", () => {
    expect(
      RegisterPushTokenMessageSchema.parse({ type: "register_push_token", token: "t" }),
    ).toEqual({ type: "register_push_token", token: "t" });
    const withBadge = {
      type: "register_push_token" as const,
      token: "t",
      appBadge: { mode: "needs_you" as const, otherComputers: 4 },
    };
    expect(RegisterPushTokenMessageSchema.parse(withBadge)).toEqual(withBadge);
  });

  it("bounds what a phone can ask a computer to add", () => {
    for (const otherComputers of [-1, 1.5, 10_000]) {
      expect(PushAppBadgeSchema.safeParse({ mode: "unread", otherComputers }).success).toBe(false);
    }
  });

  it("ends on a cycle of parents instead of looping", () => {
    expect(
      countAppBadgeChats(
        [
          { id: "a", parentAgentId: "b", bucket: "attention" },
          { id: "b", parentAgentId: "a", bucket: "attention" },
        ],
        "unread",
      ),
    ).toBe(0);
  });
});
