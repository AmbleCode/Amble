import { describe, expect, it } from "vitest";
import { evaluateAccess, senderRuleAllows } from "./access-policy.js";

const base = {
  platform: "mattermost" as const,
  allowedUserIds: ["alice"],
  allowedChannelIds: ["room"],
};
const kinds = (config: Parameters<typeof evaluateAccess>[0], user: string, channel: string) =>
  (["dm", "group", "unknown"] as const).map(
    (chatKind) => evaluateAccess(config, { userId: user, channelId: channel, chatKind }).kind,
  );

describe("chat access policy", () => {
  it("keeps today's rule when no policy is set", () => {
    expect(kinds(base, "alice", "room")).toEqual(["admit", "admit", "admit"]);
    expect(kinds(base, "mallory", "room")).toEqual(["deny", "deny", "deny"]);
    expect(kinds(base, "alice", "elsewhere")).toEqual(["deny", "deny", "deny"]);
  });
  it("lets disabled policies ignore that kind and unknown needs both", () => {
    expect(kinds({ ...base, dmPolicy: "disabled" }, "alice", "room")).toEqual([
      "deny",
      "admit",
      "deny",
    ]);
    expect(kinds({ ...base, groupPolicy: "disabled" }, "alice", "room")).toEqual([
      "admit",
      "deny",
      "deny",
    ]);
  });
  it("under pairing a listed sender needs no chat entry and a stranger is offered a code", () => {
    const pairing = { ...base, dmPolicy: "pairing" as const };
    expect(
      evaluateAccess(pairing, { userId: "alice", channelId: "dm-1", chatKind: "dm" }).kind,
    ).toBe("admit");
    expect(evaluateAccess(pairing, { userId: "bob", channelId: "dm-2", chatKind: "dm" }).kind).toBe(
      "pair",
    );
    // Pairing never applies to groups or unknown chats.
    expect(
      evaluateAccess(pairing, { userId: "bob", channelId: "room", chatKind: "group" }).kind,
    ).toBe("deny");
    expect(
      evaluateAccess(pairing, { userId: "bob", channelId: "dm-2", chatKind: "unknown" }).kind,
    ).toBe("deny");
    expect(
      evaluateAccess(pairing, { userId: "alice", channelId: "dm-1", chatKind: "unknown" }).kind,
    ).toBe("deny");
  });
  it("never widens: a sender rule narrows on any platform", () => {
    const ruled = {
      ...base,
      allowedUserIds: ["alice", "carol"],
      senderRules: [{ channelId: "room", userIds: ["carol"] }],
    };
    expect(
      evaluateAccess(ruled, { userId: "alice", channelId: "room", chatKind: "group" }),
    ).toEqual({
      kind: "deny",
      reason: "rule",
    });
    expect(
      evaluateAccess(ruled, { userId: "carol", channelId: "room", chatKind: "group" }).kind,
    ).toBe("admit");
    expect(senderRuleAllows(ruled, "other", undefined, "alice")).toBe(true);
  });
  it("matches WhatsApp numbers in rules however they were typed", () => {
    const rule = {
      platform: "whatsapp-cloud" as const,
      senderRules: [{ channelId: "1", userIds: ["+1 555 123 4567"] }],
    };
    expect(senderRuleAllows(rule, "1", undefined, "15551234567")).toBe(true);
  });
});
