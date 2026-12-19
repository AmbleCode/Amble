// Adapted from Hermes Agent (MIT, Copyright (c) 2025 Nous Research):
// `agent/prompt_suggestion.py` limits and `apps/shared/src/prompt-suggestion.ts` selection.
// Modified by Amble: parses the existing out-of-band side answer and completes past prompts locally.
export const MAX_PROMPT_SUGGESTION_CHARS = 120;
export const MAX_PROMPT_SUGGESTION_WORDS = 14;

/** Consecutive unused offerings before backing off to one in ten eligible turns. */
export const PROMPT_SUGGESTION_MISS_THRESHOLD = 20;
export const PROMPT_SUGGESTION_BACKOFF_EVERY = 10;

/** Parses the host's `sideAnswer` JSON `{text}` for an empty-composer suggestion. */
export function parsePromptSuggestion(answer: string | undefined | null): string {
  if (!answer) return "";
  let value: unknown;
  try {
    value = JSON.parse(answer);
  } catch {
    return "";
  }
  if (!value || typeof value !== "object") return "";
  const text = (value as { text?: unknown }).text;
  if (typeof text !== "string") return "";
  const rawTrimmed = text.trim();
  if (/[\r\n]/u.test(rawTrimmed)) return "";
  const suggestion = rawTrimmed.replace(/\s+/g, " ");
  if (!suggestion) return "";
  if ([...suggestion].length > MAX_PROMPT_SUGGESTION_CHARS) return "";
  if (suggestion.split(/\s+/u).length > MAX_PROMPT_SUGGESTION_WORDS) return "";
  return suggestion;
}

/**
 * Finds the newest sent prompt whose start matches the draft, returning the suffix that would
 * complete it. Drafts that are blank, start a slash/shell command, or end with whitespace do not
 * complete, so normal typing and command pickers are never interrupted.
 */
export function findPromptHistoryCompletion(
  draft: string,
  sentMessages: readonly string[],
): string | null {
  if (!draft || draft.trim().length === 0) return null;
  if (draft !== draft.trimStart()) return null;
  if (draft.trimStart().startsWith("/") || draft.trimStart().startsWith("!")) return null;
  if (draft.endsWith("\n") || draft.endsWith(" ")) return null;
  const lowerDraft = draft.toLocaleLowerCase();
  for (const message of sentMessages) {
    if (message.length <= draft.length) continue;
    if (message.slice(0, draft.length).toLocaleLowerCase() !== lowerDraft) continue;
    if (message.includes("\n")) continue;
    return message.slice(draft.length);
  }
  return null;
}
