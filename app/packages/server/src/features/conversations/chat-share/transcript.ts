import type { AgentTimelineRow } from "../../../server/agent/agent-timeline-store-types.js";
import { projectTimelineRows } from "../../../server/agent/timeline-projection.js";
import { redactSensitive } from "../../agent-learning/git-history-skills/index.js";

export const CHAT_SHARE_LIMITS = {
  maxItems: 80,
  maxMessageChars: 2_000,
  maxChars: 16_000,
  maxTitleChars: 120,
} as const;

const MESSAGE_TRUNCATED = "\n[Message truncated]";
const EARLIER_OMITTED = "[Earlier messages omitted]";
const CLOSING_TAG = /<\/(\s*shared-chat)/giu;

export interface SharedChatTranscript {
  text: string;
  /** Messages kept after the size limits. */
  shown: number;
  /** User and assistant messages in the chat before the limits. */
  total: number;
  review: boolean;
}

/** One plain line: no controls, no escape sequences, secrets masked, bounded. */
export function sanitizeSharedText(value: unknown, maxChars: number): string {
  const text = typeof value === "string" ? value : "";
  let cleaned = "";
  for (const character of text) {
    const code = character.codePointAt(0) ?? 0;
    const control =
      code === 0x1b ||
      (code < 0x20 && code !== 0x09 && code !== 0x0a && code !== 0x0d) ||
      (code >= 0x7f && code <= 0x9f) ||
      (code >= 0x200b && code <= 0x200f) ||
      (code >= 0x202a && code <= 0x202e) ||
      (code >= 0x2060 && code <= 0x2069) ||
      code === 0xfeff;
    if (!control) cleaned += character;
  }
  // A fragment of the wrapper must not let message text close the data block early.
  const safe = redactSensitive(cleaned).replace(CLOSING_TAG, "<​/$1").trim();
  return safe.length > maxChars ? `${safe.slice(0, maxChars)}${MESSAGE_TRUNCATED}` : safe;
}

export function sharedChatTitle(title: unknown): string {
  return (
    sanitizeSharedText(title, CHAT_SHARE_LIMITS.maxTitleChars).replace(/\s+/gu, " ") ||
    "Untitled chat"
  );
}

/**
 * Only what people typed and what the assistant answered. Tool calls, tool output,
 * reasoning, files, attachments and paths are never included: they are where secrets and
 * injected instructions most often live, and the point is to say what the other chat is
 * working on, not to replay its session. The newest messages win when limits apply.
 */
export function buildSharedChatTranscript(rows: readonly AgentTimelineRow[]): SharedChatTranscript {
  const messages: string[] = [];
  for (const { item } of projectTimelineRows({ rows, mode: "projected" })) {
    if (item.type !== "user_message" && item.type !== "assistant_message") continue;
    const text = sanitizeSharedText(item.text, CHAT_SHARE_LIMITS.maxMessageChars);
    if (!text) continue;
    messages.push(`${item.type === "user_message" ? "[User]" : "[Assistant]"} ${text}`);
  }
  const recent = messages.slice(-CHAT_SHARE_LIMITS.maxItems);
  const kept: string[] = [];
  let used = 0;
  for (let index = recent.length - 1; index >= 0; index -= 1) {
    const size = recent[index]!.length + 1;
    if (used + size > CHAT_SHARE_LIMITS.maxChars) break;
    kept.push(recent[index]!);
    used += size;
  }
  kept.reverse();
  const body = kept.join("\n");
  const omitted = kept.length < messages.length;
  const text =
    kept.length === 0 ? "No messages to show." : `${omitted ? `${EARLIER_OMITTED}\n` : ""}${body}`;
  return {
    text,
    shown: kept.length,
    total: messages.length,
    // COMPAT(contentScanRemoved): no content scan runs; the flag stays false for older readers.
    review: false,
  };
}
