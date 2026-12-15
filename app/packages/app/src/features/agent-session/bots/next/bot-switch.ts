// Which Bot a switching shortcut shows: the Bots in the order the selector lists them, so a
// position is the one a person can count on screen in either view.
import type { BoardEntry } from "../board-list-model";

/** The next or previous Bot, or the one at a 1-based position. */
export type BotSwitchStep = { delta: 1 | -1 } | { position: number };

/** The listed Bots top to bottom, once each. A team's row is a project, not a Bot. */
export function botSwitchOrder(entries: readonly BoardEntry[]): string[] {
  return [...new Set(entries.flatMap((entry) => (entry.kind === "bot" ? [entry.id] : [])))];
}

/**
 * The Bot `step` leads to from `currentId`, wrapping at either end, or null when there is none.
 * From somewhere that is no listed Bot (nothing open, or a team chat), next is the first and
 * previous the last.
 */
export function botAtStep(
  order: readonly string[],
  currentId: string | null,
  step: BotSwitchStep,
): string | null {
  if ("position" in step) return order[step.position - 1] ?? null;
  const current = currentId ? order.indexOf(currentId) : -1;
  const from = current < 0 && step.delta < 0 ? 0 : current;
  return order[(from + step.delta + order.length) % order.length] ?? null;
}
