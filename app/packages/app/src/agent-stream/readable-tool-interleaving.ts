import type { AssistantMessageItem, StreamItem } from "@/types/stream";
import { continuesTurn } from "./turn-membership";

const arrangedHistory = new WeakMap<StreamItem[], StreamItem[]>();
const arrangedBoundary = new WeakMap<StreamItem[], Map<string, StreamItem[]>>();

function joinSentence(
  left: AssistantMessageItem,
  right: AssistantMessageItem,
): AssistantMessageItem {
  return {
    ...left,
    text: `${left.text.trimEnd()} ${right.text.trimStart()}`,
    timelineCursor: right.timelineCursor ?? left.timelineCursor,
  };
}

export function isAssistantSentenceContinuation(
  left: StreamItem | null | undefined,
  right: StreamItem | null | undefined,
): boolean {
  // Keep normal tool/result chronology. Only a lowercase continuation after
  // unfinished prose is strong enough evidence that activity split a sentence.
  return (
    left?.kind === "assistant_message" &&
    right?.kind === "assistant_message" &&
    continuesTurn(left, right) &&
    /[\p{L}\p{N},]$/u.test(left.text) &&
    /^[^\S\r\n]*\p{Ll}/u.test(right.text)
  );
}

function canMoveRun(
  left: StreamItem,
  calls: readonly StreamItem[],
  right: StreamItem | undefined,
): left is AssistantMessageItem {
  if (left.kind !== "assistant_message" || right?.kind !== "assistant_message") return false;
  if (!isAssistantSentenceContinuation(left, right)) return false;
  let previous: StreamItem = left;
  for (const call of calls) {
    if (call.kind !== "tool_call" || !continuesTurn(previous, call)) return false;
    // Plan approvals and spoken responses are conversation content, not
    // supporting work activity; keep them at their canonical position.
    if (
      call.payload.source === "agent" &&
      (call.payload.data.detail.type === "plan" ||
        call.payload.data.name.trim().toLowerCase() === "speak")
    )
      return false;
    previous = call;
  }
  return continuesTurn(previous, right);
}

function arrangeWithinHistory(tail: StreamItem[]): StreamItem[] {
  const cached = arrangedHistory.get(tail);
  if (cached) return cached;
  let arranged: StreamItem[] | null = null;
  for (let index = 0; index < tail.length; index += 1) {
    const left = tail[index]!;
    let afterCalls = index + 1;
    while (tail[afterCalls]?.kind === "tool_call") afterCalls += 1;
    if (
      afterCalls > index + 1 &&
      canMoveRun(left, tail.slice(index + 1, afterCalls), tail[afterCalls])
    ) {
      arranged ??= tail.slice(0, index);
      arranged.push(
        ...tail.slice(index + 1, afterCalls),
        joinSentence(left, tail[afterCalls] as AssistantMessageItem),
      );
      index = afterCalls;
    } else {
      arranged?.push(left);
    }
  }
  const result = arranged ?? tail;
  arrangedHistory.set(tail, result);
  return result;
}

/** Presentation only: keep tool cards, but render one Markdown span across interrupted prose. */
export function arrangeReadableToolInterleaving(
  tail: StreamItem[],
  head: StreamItem[],
): { tail: StreamItem[]; head: StreamItem[] } {
  const history = arrangeWithinHistory(tail);
  const right = head[0];
  if (right?.kind !== "assistant_message") return { tail: history, head };
  let start = history.length;
  while (history[start - 1]?.kind === "tool_call") start -= 1;
  if (start === history.length || start === 0) return { tail: history, head };
  const left = history[start - 1]!;
  const calls = history.slice(start);
  if (!canMoveRun(left, calls, right)) return { tail: history, head };

  // The first letter and message identity are stable while the right message
  // streams, so don't copy the whole history on every text delta.
  const key = `${right.id}:${right.text.trimStart().charAt(0)}:${right.turnId ?? ""}`;
  let byContinuation = arrangedBoundary.get(history);
  if (!byContinuation) {
    byContinuation = new Map();
    arrangedBoundary.set(history, byContinuation);
  }
  let displayedTail = byContinuation.get(key);
  if (!displayedTail) {
    displayedTail = [...history.slice(0, start - 1), ...calls];
    byContinuation.set(key, displayedTail);
  }
  return {
    tail: displayedTail,
    head: [joinSentence(left, right), ...head.slice(1)],
  };
}
