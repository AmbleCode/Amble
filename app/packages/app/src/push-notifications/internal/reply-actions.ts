import { AGENT_REPLY_ACTION_ID } from "@getpaseo/protocol/agent-attention-notification";

export interface ReplyNotificationActionInput {
  actionIdentifier: string;
  userText?: string | null;
  data: Record<string, unknown> | null | undefined;
}

export interface ReplyNotificationResponse {
  serverId: string;
  agentId: string;
  text: string;
}

function readNonEmptyString(
  data: Record<string, unknown> | null | undefined,
  key: string,
): string | null {
  const value = data?.[key];
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function isReplyNotificationAction(actionIdentifier: string): boolean {
  return actionIdentifier === AGENT_REPLY_ACTION_ID;
}

/**
 * Parses an inline notification reply into the target chat and message text.
 * Rejects non-agent payloads (plugin or terminal notifications) and blank replies.
 */
export function resolveReplyNotificationResponse(
  input: ReplyNotificationActionInput,
): ReplyNotificationResponse | null {
  if (!isReplyNotificationAction(input.actionIdentifier)) {
    return null;
  }
  if (readNonEmptyString(input.data, "kind") === "plugin") {
    return null;
  }
  if (readNonEmptyString(input.data, "terminalId")) {
    return null;
  }
  const serverId = readNonEmptyString(input.data, "serverId");
  const agentId = readNonEmptyString(input.data, "agentId");
  const text = typeof input.userText === "string" ? input.userText.trim() : "";
  if (!serverId || !agentId || text.length === 0) {
    return null;
  }
  return { serverId, agentId, text };
}
