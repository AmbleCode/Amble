// Adapted from bb plugins/side-chat (MIT, Copyright (c) 2026 Michael Yong,
// https://github.com/get-bb/bb, commit feac1ee3f2bd688486932c96b30e91faefe5bd5f).
import type { AgentAttachment } from "@getpaseo/protocol/messages";
import { normalizeQuote } from "@/features/documents/quote-and-ask/seed";
import type { ForkAgentBoundary } from "@/hooks/use-fork-agent";

type TextAgentAttachment = Extract<AgentAttachment, { type: "text" }>;

export const SIDE_CHAT_SOURCE_AGENT_LABEL = "amble.side-chat.source-agent-id";
export const SIDE_CHAT_ANCHOR_TEXT_LABEL = "amble.side-chat.anchor-text";

const MAX_SIDE_CHAT_ANCHOR_LABEL_CHARS = 2000;
const SIDE_CHAT_QUOTE_PREFIX = "Asking about this message from the main chat:\n\n";

export interface SideChatDraftMetadata {
  sourceAgentId: string;
  anchorText: string;
}

export function normalizeSideChatAnchorText(text: string): string {
  return normalizeQuote(text) ?? "";
}

export function readSideChatSourceAgentId(
  labels: Record<string, unknown> | null | undefined,
): string | null {
  const raw = labels?.[SIDE_CHAT_SOURCE_AGENT_LABEL];
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function readSideChatAnchorText(
  labels: Record<string, unknown> | null | undefined,
): string | null {
  const raw = labels?.[SIDE_CHAT_ANCHOR_TEXT_LABEL];
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function isSideChatAgent(agent: {
  background?: boolean;
  labels?: Record<string, unknown> | null;
}): boolean {
  return readSideChatSourceAgentId(agent.labels) !== null;
}

export function isSidebarHiddenAgent(agent: {
  background?: boolean;
  labels?: Record<string, unknown> | null;
}): boolean {
  return Boolean(agent.background) || isSideChatAgent(agent);
}

export function buildSideChatLabels(input: {
  sourceAgentId: string;
  anchorText?: string;
}): Record<string, string> {
  const labels: Record<string, string> = {
    [SIDE_CHAT_SOURCE_AGENT_LABEL]: input.sourceAgentId,
  };
  const anchor = normalizeSideChatAnchorText(input.anchorText ?? "");
  if (anchor.length > 0) {
    labels[SIDE_CHAT_ANCHOR_TEXT_LABEL] =
      anchor.length > MAX_SIDE_CHAT_ANCHOR_LABEL_CHARS
        ? `${anchor.slice(0, MAX_SIDE_CHAT_ANCHOR_LABEL_CHARS)}…`
        : anchor;
  }
  return labels;
}

export function buildSideChatQuoteAttachment(anchorText: string): TextAgentAttachment | null {
  const anchor = normalizeSideChatAnchorText(anchorText);
  if (!anchor) return null;
  return {
    type: "text",
    mimeType: "text/plain",
    title: "Side chat quote",
    text: `${SIDE_CHAT_QUOTE_PREFIX}${anchor}`,
  };
}

export function sideChatOpenKey(input: {
  sourceAgentId: string;
  boundary?: ForkAgentBoundary;
  anchorText: string;
}): string {
  const boundaryPart = input.boundary?.boundaryCursor
    ? `${input.boundary.boundaryCursor.epoch}:${input.boundary.boundaryCursor.seq}`
    : (input.boundary?.boundaryMessageId ?? "tip");
  return `${input.sourceAgentId}|${boundaryPart}|${input.anchorText}`;
}
