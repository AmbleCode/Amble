import type { AgentTimelineItem } from "../../../../server/agent/agent-sdk-types.js";
import { boundReviewText } from "./request.js";

const MAX_SOURCE = 4000;
const MAX_SOURCES = 24_000;

/** What the Bot read, as the checker gets it. `cut` says something was left out. */
export interface MessageSources {
  text: string;
  cut: boolean;
}

export interface TimelineEvidenceRow {
  timestamp: string;
  item: AgentTimelineItem;
}

/** The Bot's own words about the message are not evidence for it. */
const NOT_EVIDENCE = /send_nudge|proactivity_settings/i;

/**
 * What the Bot read for a message: the tool results up to `until`, back to the last message it was
 * given. Newest first, bounded; `cut` says something was left out.
 */
export function evidenceFrom(
  rows: readonly TimelineEvidenceRow[],
  until: number,
): MessageSources | null {
  const seen = new Set<string>();
  const parts: string[] = [];
  let size = 0;
  let cut = false;
  for (let index = rows.length - 1; index >= 0; index -= 1) {
    const { item, timestamp } = rows[index]!;
    if (Date.parse(timestamp) > until) continue;
    if (item.type === "user_message") break;
    if (item.type !== "tool_call" || NOT_EVIDENCE.test(item.name) || seen.has(item.callId))
      continue;
    seen.add(item.callId);
    const full = JSON.stringify({ tool: item.name, detail: item.detail });
    const part = boundReviewText(full, MAX_SOURCE);
    if (full.length > MAX_SOURCE) cut = true;
    if (size + part.length > MAX_SOURCES) {
      cut = true;
      break;
    }
    size += part.length;
    parts.push(part);
  }
  return parts.length ? { text: parts.join("\n"), cut } : null;
}
