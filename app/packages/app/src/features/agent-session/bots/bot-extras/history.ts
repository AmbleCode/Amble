import type { Dot } from "../model";
import { HISTORY_LIMIT, type BotExtras, type BotVersion } from "./model";

/** Edits closer together than this are one step, as typing saves many times. */
export const HISTORY_COALESCE_MS = 60_000;

export function botVersion(dot: Dot, at: number): BotVersion {
  return {
    at,
    name: dot.name,
    instructions: dot.instructions,
    ...(dot.identity ? { identity: dot.identity } : {}),
    ...(dot.handoffNote ? { handoffNote: dot.handoffNote } : {}),
  };
}

const sameText = (left: BotVersion, right: BotVersion) =>
  left.name === right.name &&
  left.instructions === right.instructions &&
  left.identity === right.identity &&
  left.handoffNote === right.handoffNote;

/** Keeps what `before` said, when a change to the Bot replaced it. */
export function recordVersion(extras: BotExtras, before: Dot, after: Dot, at: number): BotExtras {
  const previous = botVersion(before, at);
  if (sameText(previous, botVersion(after, at))) return extras;
  // A Bot that had nothing written yet has nothing worth going back to.
  if (!before.name.trim() && !before.instructions.trim()) return extras;
  const saved = extras.history[before.id] ?? [];
  const latest = saved.at(-1);
  if (latest && at - latest.at < HISTORY_COALESCE_MS) return extras;
  return {
    ...extras,
    history: { ...extras.history, [before.id]: [...saved, previous].slice(-HISTORY_LIMIT) },
  };
}

/** The Bot with an earlier version's words. Its computer, model, Spaces and grants stay. */
export function restoreVersion(dot: Dot, version: BotVersion): Dot {
  const next: Dot = { ...dot, name: version.name, instructions: version.instructions };
  if (version.identity) next.identity = version.identity;
  else delete next.identity;
  if (version.handoffNote) next.handoffNote = version.handoffNote;
  else delete next.handoffNote;
  return next;
}
