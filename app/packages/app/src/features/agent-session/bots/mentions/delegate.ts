/**
 * Handing one chat's work to another Bot: the one-line note a Bot shows, the message the receiving
 * Bot gets, and which targets may be handed to. No React, no I/O: unit tested on its own. A
 * hand-off is the person's own message under their existing permissions, exactly like `@Name`.
 */
import type { TagTarget } from "./tags";

/** A Bot this chat can hand work to. Its chat may not exist yet. */
export type DelegateTarget = TagTarget & { kind: "bot"; botId: string };

/** The receiving Bot is told where the work came from, in one short line. */
export function handoffMessage(body: string, chatTitle: string | null): string {
  const title = chatTitle?.replace(/\s+/g, " ").trim().slice(0, 80);
  const from = title ? `my chat "${title}"` : "another chat";
  return `(I handed this over from ${from}.)\n\n${body}`;
}

/** Bots only, this chat's own Bot excluded by `tagTargets`; a Bot without a chat is offered too. */
export function delegateTargets(targets: readonly TagTarget[]): DelegateTarget[] {
  return targets.filter(
    (target): target is DelegateTarget => target.kind === "bot" && Boolean(target.botId),
  );
}

/** The note as it is shown: one trimmed line, or null when this Bot has none. */
export function handoffNoteOf(note: string | undefined | null): string | null {
  const line = note?.replace(/\s+/g, " ").trim();
  return line ? line.slice(0, 120) : null;
}

/** Why this chat cannot be handed off as typed, or null when it can. */
export function handoffRefusal(input: {
  text: string;
  hasAttachments: boolean;
  targetName: string;
}): { key: "delegateAttachments" | "delegateNeedsBody" | "delegateTags"; name?: string } | null {
  if (input.hasAttachments) return { key: "delegateAttachments" };
  if (!input.text.trim()) return { key: "delegateNeedsBody" };
  // A tagged message is already addressed; asking for a different Bot would send it twice.
  if (input.text.includes("@")) return { key: "delegateTags", name: input.targetName };
  return null;
}
