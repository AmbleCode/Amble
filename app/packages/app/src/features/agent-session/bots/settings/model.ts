import type { Dot, DotsData } from "../model";

/** Bots with this device's pinned ones first, each group keeping the list's own order. */
export function orderRosterBots(
  bots: readonly Dot[],
  pinned: Readonly<Record<string, true>>,
): Dot[] {
  const favorite = bots.filter((dot) => pinned[dot.id]);
  if (!favorite.length) return [...bots];
  return [...favorite, ...bots.filter((dot) => !pinned[dot.id])];
}

/** The copy's name: the source with " copy", cut inside the 160-character name limit. */
export function duplicateName(name: string): string {
  const base = name.trim() || "Untitled bot";
  const suffix = " copy";
  return `${base.slice(0, 160 - suffix.length)}${suffix}`;
}

/**
 * A second Bot from the first one's description: name, instructions, title and look, plus its
 * capability ceiling. Nothing host-owned is copied, so the copy starts with no grants, no model or
 * computer binding, no Spaces, no project membership and no chats.
 */
export function duplicateBot(data: DotsData, id: string, source: Dot): DotsData {
  return {
    ...data,
    dots: [
      ...data.dots,
      {
        id,
        name: duplicateName(source.name),
        instructions: source.instructions,
        spaceId: null,
        ...(source.identity ? { identity: source.identity } : {}),
        ...(source.mascot ? { mascot: source.mascot } : {}),
        ...(source.policy ? { policy: { ...source.policy } } : {}),
      },
    ],
  };
}
