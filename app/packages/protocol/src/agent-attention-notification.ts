// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { AgentPermissionAction } from "./agent-types.js";
const NOTIFICATION_PREVIEW_LIMIT = 220;

export const AGENT_PERMISSION_NOTIFICATION_CATEGORY = "lyre.agent-permission";
export const AGENT_PERMISSION_APPROVE_ACTION_ID = "approve";
export const AGENT_PERMISSION_DENY_ACTION_ID = "deny";
export const AGENT_REPLY_NOTIFICATION_CATEGORY = "lyre.agent-reply";
export const AGENT_REPLY_ACTION_ID = "reply";
export type NotificationMode = "mine" | "all" | "off";
export function shouldDeliverNotification(mode: NotificationMode, isOwnPrompt: boolean): boolean {
  return mode === "all" || (mode === "mine" && isOwnPrompt);
}
export type AgentAttentionReason = "finished" | "error" | "permission";

export interface AgentAttentionNotificationData {
  [key: string]: unknown;
  serverId: string;
  workspaceId?: string;
  agentId: string;
  reason: AgentAttentionReason;
  permissionRequestId?: string;
  allowActionId?: string;
  denyActionId?: string;
}

export interface AgentAttentionNotificationPayload {
  title: string;
  body: string;
  data: AgentAttentionNotificationData;
  categoryId?: string;
}

interface BuildAgentAttentionNotificationPayloadInput {
  reason: AgentAttentionReason;
  serverId: string;
  workspaceId: string;
  agentId: string;
  assistantMessage?: string | null;
  permissionRequest?: NotificationPermissionRequest | null;
  queued?: boolean;
}

export interface NotificationPermissionRequest {
  id: string;
  provider: string;
  name: string;
  kind: "tool" | "plan" | "question" | "mode" | "other";
  title?: string;
  description?: string;
  input?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
  actions?: AgentPermissionAction[];
}

export type AssistantTimelineItem =
  | { type: "assistant_message"; text: string }
  | { type: string; text?: string };

const normalizeNotificationText = (text: string): string => text.replace(/\s+/g, " ").trim();

const truncateNotificationText = (text: string, limit: number): string => {
  if (text.length <= limit) {
    return text;
  }
  const trimmed = text.slice(0, Math.max(0, limit - 3)).trimEnd();
  return trimmed.length > 0 ? `${trimmed}...` : text.slice(0, limit);
};

const stripMarkdownToText = (markdown: string): string => {
  let text = markdown.replace(/\r\n/g, "\n");

  // Strip fenced code markers but keep the code content itself.
  text = text.replace(/^\s*```[^\n]*$/gm, "");
  text = text.replace(/^\s*~~~[^\n]*$/gm, "");

  // Structural prefixes.
  text = text.replace(/^\s{0,3}#{1,6}\s+/gm, "");
  text = text.replace(/^\s{0,3}>+\s?/gm, "");
  text = text.replace(/^\s{0,3}(?:[*+-]|\d+\.)\s+/gm, "");
  text = text.replace(/^\s{0,3}(?:[-*_]\s*){3,}$/gm, "");

  // Inline markdown markers.
  text = text.replace(/`([^`]+)`/g, "$1");
  text = text.replace(/\*\*([^*]+)\*\*/g, "$1");
  text = text.replace(/__([^_]+)__/g, "$1");
  text = text.replace(/\*([^*\n]+)\*/g, "$1");
  // Keep underscores between word characters, even inside emphasis.
  text = text.replace(
    /(?<![\p{L}\p{N}_])_((?:[^_\n]|(?<=[\p{L}\p{N}])_+(?=[\p{L}\p{N}]))+)_(?![\p{L}\p{N}_])/gu,
    "$1",
  );
  text = text.replace(/~~([^~]+)~~/g, "$1");

  // Keep link brackets in place until emphasis inside labels has been removed.
  text = text.replace(/!\[([^\]]*)\]\((?:[^()\\]|\\.)*\)/g, "$1");
  text = text.replace(/\[([^\]]+)\]\((?:[^()\\]|\\.)*\)/g, "$1");

  // Angle-bracketed URL autolinks.
  text = text.replace(/<([^>\n]+)>/g, "$1");

  return text;
};

const buildNotificationPreview = (text: string | null | undefined): string | null => {
  if (!text) {
    return null;
  }

  const normalized = normalizeNotificationText(stripMarkdownToText(text));
  if (!normalized) {
    return null;
  }

  return truncateNotificationText(normalized, NOTIFICATION_PREVIEW_LIMIT);
};

const safeStringify = (value: unknown): string | null => {
  try {
    return JSON.stringify(value);
  } catch {
    return null;
  }
};

const buildPermissionDetails = (
  request: NotificationPermissionRequest | null | undefined,
): string | null => {
  if (!request) {
    return null;
  }

  const title = request.title?.trim();
  const description = request.description?.trim();
  const details: string[] = [];

  if (title) {
    details.push(title);
  } else if (description && request.input) {
    const inputPreview = safeStringify(request.input);
    if (inputPreview) {
      details.push(inputPreview);
    }
  }
  if (description && description !== title) {
    details.push(description);
  }
  if (details.length > 0) {
    return details.join(" - ");
  }

  const inputPreview = request.input ? safeStringify(request.input) : null;
  if (inputPreview) {
    return inputPreview;
  }

  const metadataPreview = request.metadata ? safeStringify(request.metadata) : null;
  if (metadataPreview) {
    return metadataPreview;
  }

  return request.name?.trim() || request.kind;
};

export function findLatestAssistantMessageFromTimeline(
  timeline: readonly AssistantTimelineItem[],
): string | null {
  // Providers may stream assistant content in consecutive chunks.
  const chunks: string[] = [];
  for (let i = timeline.length - 1; i >= 0; i -= 1) {
    const item = timeline[i];
    if (item.type !== "assistant_message" || typeof item.text !== "string") {
      if (chunks.length > 0) {
        break;
      }
      continue;
    }
    chunks.push(item.text);
  }

  if (chunks.length === 0) {
    return null;
  }

  return chunks.toReversed().join("");
}

export function findLatestPermissionRequest(
  pendingPermissions: ReadonlyMap<string, NotificationPermissionRequest>,
): NotificationPermissionRequest | null {
  let latest: NotificationPermissionRequest | null = null;
  for (const request of pendingPermissions.values()) {
    latest = request;
  }
  return latest;
}

export function resolveAgentAttentionTitle(reason: AgentAttentionReason): string {
  if (reason === "permission") return "Agent needs permission";
  if (reason === "error") return "Agent needs attention";
  return "Agent finished";
}

function resolveAgentAttentionPreview(
  input: BuildAgentAttentionNotificationPayloadInput,
): string | null {
  if (input.reason === "finished") {
    return buildNotificationPreview(input.assistantMessage);
  }
  if (input.reason === "permission") {
    return buildNotificationPreview(buildPermissionDetails(input.permissionRequest));
  }
  return null;
}

function resolveAgentAttentionFallbackBody(reason: AgentAttentionReason): string {
  if (reason === "permission") return "Permission requested.";
  if (reason === "error") return "Encountered an error.";
  return "Finished working.";
}

export function selectPermissionNotificationActions(
  request: NotificationPermissionRequest | null | undefined,
): { allowActionId: string; denyActionId: string } | null {
  const actions = request?.actions;
  if (!request || !actions || actions.length === 0) {
    return null;
  }
  const allow =
    actions.find((action) => action.behavior === "allow" && action.variant === "primary") ??
    actions.find((action) => action.behavior === "allow");
  const deny =
    actions.find((action) => action.behavior === "deny" && action.variant === "danger") ??
    actions.find((action) => action.behavior === "deny");
  if (!allow || !deny) {
    return null;
  }
  return { allowActionId: allow.id, denyActionId: deny.id };
}

export function buildAgentAttentionNotificationPayload(
  input: BuildAgentAttentionNotificationPayloadInput,
): AgentAttentionNotificationPayload {
  const title =
    input.reason === "finished" && input.queued
      ? "Queued message finished"
      : resolveAgentAttentionTitle(input.reason);
  const preview = resolveAgentAttentionPreview(input);
  const body = preview ?? resolveAgentAttentionFallbackBody(input.reason);

  const data: AgentAttentionNotificationData = {
    serverId: input.serverId,
    workspaceId: input.workspaceId,
    agentId: input.agentId,
    reason: input.reason,
  };
  let categoryId: string | undefined;
  if (input.reason === "permission" && input.permissionRequest) {
    const selected = selectPermissionNotificationActions(input.permissionRequest);
    if (selected) {
      categoryId = AGENT_PERMISSION_NOTIFICATION_CATEGORY;
      data.permissionRequestId = input.permissionRequest.id;
      data.allowActionId = selected.allowActionId;
      data.denyActionId = selected.denyActionId;
    }
  } else if (input.reason === "finished" || input.reason === "error") {
    categoryId = AGENT_REPLY_NOTIFICATION_CATEGORY;
  }
  return {
    title,
    body,
    data,
    ...(categoryId ? { categoryId } : {}),
  };
}
