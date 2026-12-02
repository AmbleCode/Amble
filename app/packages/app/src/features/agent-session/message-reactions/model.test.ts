import { MESSAGE_REACTION_EMOJI } from "@getpaseo/protocol/message-reactions";
import { describe, expect, it } from "vitest";
import { messageReactionsResources } from "@/i18n/resources/message-reactions";
import { personReaction, reactionChips, withPersonReaction } from "./model";

const at = "2026-11-28T00:00:00.000Z";
const reactions = [
  { messageId: "m1", emoji: "👍", by: "person", at },
  { messageId: "m2", emoji: "😂", by: "person", at },
  { messageId: "m1", emoji: "👍", by: "agent", at },
];

describe("reactionChips", () => {
  it("shares one chip between the person and the agent", () => {
    expect(reactionChips(reactions, "m1")).toEqual([
      { emoji: "👍", count: 2, mine: true, theirs: true },
    ]);
    expect(reactionChips(reactions, "none")).toEqual([]);
  });
});

describe("withPersonReaction", () => {
  it("replaces or removes only the person's reaction on that message", () => {
    const changed = withPersonReaction(reactions, "m1", "❤️", at);
    expect(personReaction(changed, "m1")).toBe("❤️");
    expect(personReaction(changed, "m2")).toBe("😂");
    expect(reactionChips(changed, "m1").map((chip) => chip.emoji)).toEqual(["👍", "❤️"]);
    const removed = withPersonReaction(reactions, "m1", null, at);
    expect(personReaction(removed, "m1")).toBeNull();
    expect(removed).toHaveLength(2);
  });
});

it("names every reaction a person can pick", () => {
  expect(Object.keys(messageReactionsResources.en.names)).toHaveLength(
    MESSAGE_REACTION_EMOJI.length,
  );
});
