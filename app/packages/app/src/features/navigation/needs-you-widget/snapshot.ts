// The "Needs you" widget's counts, adapted from NeedsYouWidgetSnapshot.swift in Hermes Conduit
// (MIT, Copyright (c) 2026 Hermes Conduit, github.com/kaishi00/hermes-conduit). Modified by Amble:
// counts come from the Activity rows of every connected computer, and failed chats replace
// workstreams.
import type { ActivityItem } from "@/features/navigation/activity/badge-source/index";

/** Kept in sync with `widgets/ios/NeedsYouWidget.swift`. */
export const NEEDS_YOU_WIDGET_FILE = "needs-you-widget.json";
export const NEEDS_YOU_WIDGET_LIMIT = 99;
/** An unchanged count is written again after this long, so the widget does not expire it. */
export const NEEDS_YOU_WIDGET_REFRESH_MS = 5 * 60 * 1000;

/** Counts only: never names, chat ids, question text or credentials. */
export interface NeedsYouWidgetSnapshot {
  schemaVersion: 1;
  approvals: number;
  questions: number;
  failed: number;
  updatedAtMs: number;
}

export function buildNeedsYouWidgetSnapshot(input: {
  items: readonly ActivityItem[];
  /** Computers that are online with a current agent directory. */
  liveServerIds: ReadonlySet<string>;
  /** Whether everything a waiting chat asks for is a question rather than an approval. */
  asksQuestion: (item: ActivityItem) => boolean;
  now: number;
}): NeedsYouWidgetSnapshot {
  let approvals = 0;
  let questions = 0;
  let failed = 0;
  for (const item of input.items) {
    if (!input.liveServerIds.has(item.serverId)) continue;
    if (item.state === "failed") failed += 1;
    else if (item.state === "needs_input") {
      if (input.asksQuestion(item)) questions += 1;
      else approvals += 1;
    }
  }
  const cap = (value: number) => Math.min(value, NEEDS_YOU_WIDGET_LIMIT);
  return {
    schemaVersion: 1,
    approvals: cap(approvals),
    questions: cap(questions),
    failed: cap(failed),
    updatedAtMs: input.now,
  };
}

export function shouldReplaceNeedsYouSnapshot(
  previous: NeedsYouWidgetSnapshot | null,
  next: NeedsYouWidgetSnapshot,
): boolean {
  if (!previous) return true;
  return (
    previous.approvals !== next.approvals ||
    previous.questions !== next.questions ||
    previous.failed !== next.failed ||
    next.updatedAtMs - previous.updatedAtMs >= NEEDS_YOU_WIDGET_REFRESH_MS
  );
}
