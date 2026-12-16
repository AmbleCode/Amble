import type { AgentPromptHistoryEntry } from "@getpaseo/protocol/messages";
import type { AgentTimelineRow } from "../../../server/agent/agent-timeline-store-types.js";
import { parseAgentMessages } from "../../../server/agent/agent-messages/index.js";
import { parseGuestPrompt } from "../workspace-share/collab/guest-envelope.js";

const SPOKEN_INPUT_PATTERN =
  /^\s*<spoken-input>([\s\S]*?)<\/spoken-input>(?:\s*<instruction>This message was spoken by the user\.[\s\S]*?<\/instruction>)?\s*$/;
const SYSTEM_ENVELOPE_PATTERN = /^\s*<paseo-system\b[\s\S]*<\/paseo-system>\s*$/;

function unwrapPersonText(text: string): string | null {
  if (SYSTEM_ENVELOPE_PATTERN.test(text)) return null;
  if (parseGuestPrompt(text) !== null) return null;
  const spoken = SPOKEN_INPUT_PATTERN.exec(text);
  const resolved = spoken ? spoken[1].trim() : text;
  if (resolved.trim().length === 0) return null;
  return resolved;
}

/**
 * Extracts only the person's own prompts from a raw `user_message` timeline entry,
 * excluding agent-sent messages, schedule fires, notifications, and guest prompts.
 */
export function extractPersonPromptsFromText(text: string): string[] {
  const parsed = parseAgentMessages(text);
  if (parsed) {
    const prompts: string[] = [];
    for (const message of parsed) {
      if (message.source !== null) continue;
      const unwrapped = unwrapPersonText(message.text);
      if (unwrapped !== null) prompts.push(unwrapped);
    }
    return prompts;
  }
  const unwrapped = unwrapPersonText(text);
  return unwrapped !== null ? [unwrapped] : [];
}

export function collectPersonPromptsFromRows(input: {
  agentId: string;
  workspaceId?: string;
  projectId?: string;
  rows: readonly AgentTimelineRow[];
}): AgentPromptHistoryEntry[] {
  const entries: AgentPromptHistoryEntry[] = [];
  const seenIds = new Set<string>();
  for (let index = input.rows.length - 1; index >= 0; index -= 1) {
    const row = input.rows[index];
    if (!row || row.item.type !== "user_message") continue;
    const baseId = row.item.clientMessageId ?? row.item.messageId ?? `${input.agentId}:${row.seq}`;
    const parsedTime = Date.parse(row.timestamp);
    const createdAt = Number.isFinite(parsedTime) ? parsedTime : 0;
    const texts = extractPersonPromptsFromText(row.item.text);
    for (let part = texts.length - 1; part >= 0; part -= 1) {
      const text = texts[part]!;
      const id = texts.length > 1 ? `${baseId}:${part}` : baseId;
      if (seenIds.has(id)) continue;
      seenIds.add(id);
      entries.push({
        id,
        text,
        createdAt,
        agentId: input.agentId,
        ...(input.workspaceId ? { workspaceId: input.workspaceId } : {}),
        ...(input.projectId ? { projectId: input.projectId } : {}),
      });
    }
  }
  return entries;
}
