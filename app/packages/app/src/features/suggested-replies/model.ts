// Adapted from Hermes Conduit (MIT, Copyright (c) 2026 Hermes Conduit, github.com/kaishi00/hermes-conduit-desktop):
// the `guesses` answer check in src/renderer/src/state/predictive.ts at 400e2399 (and the notifier's predict.py).
// Modified by Amble: the host answers a small JSON list through the existing out-of-band message response.
export const MAX_SUGGESTED_REPLIES = 3;
export const MAX_SUGGESTED_REPLY_CHARS = 200;

/** The host's `sideAnswer` JSON as suggestions, best first; blank, repeats and overlong entries dropped. */
export function parseSuggestedReplies(answer: string | undefined | null): string[] {
  if (!answer) return [];
  let value: unknown;
  try {
    value = JSON.parse(answer);
  } catch {
    return [];
  }
  const list =
    value && typeof value === "object" && Array.isArray((value as { replies?: unknown }).replies)
      ? (value as { replies: unknown[] }).replies
      : [];
  const seen = new Set<string>();
  const replies: string[] = [];
  for (const item of list) {
    const text =
      typeof item === "string"
        ? item
        : item && typeof item === "object" && typeof (item as { text?: unknown }).text === "string"
          ? (item as { text: string }).text
          : "";
    const trimmed = text.trim();
    if (!trimmed || [...trimmed].length > MAX_SUGGESTED_REPLY_CHARS) continue;
    const key = trimmed.toLocaleLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    replies.push(trimmed);
    if (replies.length >= MAX_SUGGESTED_REPLIES) break;
  }
  return replies;
}
