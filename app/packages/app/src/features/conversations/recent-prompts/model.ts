import type { StreamItem, UserMessageItem } from "@/types/stream";
import { parseTaskModePrompt } from "@getpaseo/client/internal/task-mode";

export const RECENT_PROMPTS_LIMIT = 100;

export interface RecentPrompt {
  id: string;
  /** The original user request, excluding any recognized Amble task-mode guidance. */
  text: string;
  /** Whitespace-normalized text for display; rows clamp it to two lines. */
  excerpt: string;
}

function messageIdentity(item: UserMessageItem): string {
  // A locally submitted message and its canonical twin share a clientMessageId
  // even though the daemon assigns a different server messageId, so the client
  // id has to win for the pair to collapse.
  return item.clientMessageId ?? item.messageId ?? item.id;
}

function toExcerpt(text: string): string {
  return text.replace(/\s+/gu, " ").trim();
}

/**
 * Newest-first over the already-loaded timeline order. The caller concatenates
 * the canonical tail with the optimistic head, so iterating backwards yields
 * newest-first without re-sorting on a possibly-equal timestamp.
 */
export function collectRecentPrompts(
  items: readonly StreamItem[],
  limit: number = RECENT_PROMPTS_LIMIT,
): RecentPrompt[] {
  const prompts: RecentPrompt[] = [];
  const seen = new Set<string>();
  for (let index = items.length - 1; index >= 0; index -= 1) {
    const item = items[index];
    if (item.kind !== "user_message") continue;
    const { text } = parseTaskModePrompt(item.text);
    if (text.trim().length === 0) continue;
    const id = messageIdentity(item);
    if (seen.has(id)) continue;
    seen.add(id);
    prompts.push({ id, text, excerpt: toExcerpt(text) });
    if (prompts.length >= limit) break;
  }
  return prompts;
}

export function appendPromptToDraft(draft: string, prompt: string): string {
  if (draft.length === 0) return prompt;
  return `${draft}\n\n${prompt}`;
}
