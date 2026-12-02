// Chip grouping: one chip per emoji in first-reaction order, shared when the person and the
// agent picked the same one.
import type { MessageReaction } from "@getpaseo/protocol/message-reactions";

export interface ReactionChip {
  emoji: string;
  count: number;
  mine: boolean;
  theirs: boolean;
}

export function reactionChips(
  reactions: readonly MessageReaction[],
  messageId: string,
): ReactionChip[] {
  const chips = new Map<string, ReactionChip>();
  for (const reaction of reactions) {
    if (reaction.messageId !== messageId) continue;
    const chip = chips.get(reaction.emoji) ?? {
      emoji: reaction.emoji,
      count: 0,
      mine: false,
      theirs: false,
    };
    chip.count += 1;
    if (reaction.by === "person") chip.mine = true;
    else chip.theirs = true;
    chips.set(reaction.emoji, chip);
  }
  return [...chips.values()];
}

export function personReaction(
  reactions: readonly MessageReaction[],
  messageId: string,
): string | null {
  return (
    reactions.find((entry) => entry.messageId === messageId && entry.by === "person")?.emoji ?? null
  );
}

/** The list as it will look once the host saves the person's choice. */
export function withPersonReaction(
  reactions: readonly MessageReaction[],
  messageId: string,
  emoji: string | null,
  at: string,
): MessageReaction[] {
  const others = reactions.filter(
    (entry) => entry.messageId !== messageId || entry.by !== "person",
  );
  return emoji === null ? others : [...others, { messageId, emoji, by: "person", at }];
}
