// Adapted from Hermes Conduit (MIT), github.com/kaishi00/hermes-conduit-desktop,
// src/main/hostFiles.ts (chatExportName) at 400e2399.
// Copyright (c) 2026 Hermes Conduit
// Changes for Amble: Hermes' server builds the JSON; here the app builds the same shape (the
// session row with its `messages`) from Amble's timeline. The file name rule is unchanged.
import type { AgentTimelineItem } from "@getpaseo/protocol/agent-types";
import type { ChatExportEntry } from "./history";

/** Windows' device names, which can't start a file's name before its first dot, whatever follows. */
const RESERVED_NAME = /^(?:con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(?:\.|$)/i;

/** The name of a chat's export: its title, safe as a file name, or the start of its id. */
export function chatExportName(title: string, id: string): string {
  const clean = title
    // oxlint-disable-next-line no-control-regex -- control characters are not valid in file names
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+|\.+$/g, "")
    .trim();
  const name =
    clean.slice(0, 120).trim() || `Chat ${id.replace(/[^\w-]/g, "").slice(0, 8) || "export"}`;
  return `${RESERVED_NAME.test(name) ? name.replace(/^[^.]+/, (device) => `${device} chat`) : name}.json`;
}

function seconds(timestamp: string): number | null {
  const millis = Date.parse(timestamp);
  return Number.isNaN(millis) ? null : millis / 1000;
}

type UserMessage = Extract<AgentTimelineItem, { type: "user_message" }>;
function userContent(item: UserMessage) {
  if (!item.images?.length) return item.text;
  return [
    ...(item.text ? [{ type: "text", text: item.text }] : []),
    ...item.images.map((image) => ({
      type: "image_url",
      image_url: { url: `data:${image.mimeType};base64,${image.data}` },
    })),
  ];
}

function messageRow(item: AgentTimelineItem) {
  switch (item.type) {
    case "user_message":
      return {
        role: "user",
        content: userContent(item),
        ...(item.attachments?.length ? { attachments: item.attachments } : {}),
        ...(item.removedAttachmentCount
          ? { removed_attachment_count: item.removedAttachmentCount }
          : {}),
      };
    case "assistant_message":
      return { role: "assistant", content: item.text };
    case "reasoning":
      return { role: "assistant", content: null, reasoning: item.text };
    case "tool_call":
      return {
        role: "tool",
        tool_call_id: item.callId,
        tool_name: item.name,
        content: item.detail,
        status: item.status,
        ...(item.error != null ? { error: item.error } : {}),
      };
    default: {
      // Tasks, errors, notices, compaction and the rest keep their own fields.
      const { type, ...content } = item;
      return { role: "system", kind: type, content };
    }
  }
}

export interface ChatExportSession {
  id: string;
  title: string | null;
  provider: string;
  model: string | null;
  cwd: string;
  createdAt: string;
}

/** The file's text: the chat's row and every message, as Hermes' Export Chat saves it. */
export function chatExportJson(session: ChatExportSession, entries: readonly ChatExportEntry[]) {
  const messages = entries.map((entry) => ({
    ...messageRow(entry.item),
    timestamp: seconds(entry.timestamp),
  }));
  return JSON.stringify(
    {
      id: session.id,
      source: session.provider,
      model: session.model,
      title: session.title,
      cwd: session.cwd,
      started_at: seconds(session.createdAt),
      message_count: messages.length,
      messages,
    },
    null,
    2,
  );
}
