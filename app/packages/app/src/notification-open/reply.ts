import type { ReplyNotificationResponse } from "@/push-notifications/internal/reply-actions";
import type { ReplyFailureNotice } from "./reply-failure";

export interface NotificationReplyClient {
  isConnected: boolean;
  sendAgentMessage(
    agentId: string,
    text: string,
    options: {
      messageId: string;
      confirmRemoteAgent: true;
      taskMode: "agent";
    },
  ): Promise<unknown>;
}

export interface DeliverNotificationReplyDeps {
  isHostRegistered: (serverId: string) => boolean;
  getClient: (serverId: string) => NotificationReplyClient | null | undefined;
  createMessageId: () => string;
  dismissChatNotifications: (chat: { serverId: string; agentId: string }) => Promise<void>;
  notifyFailure: (failure: ReplyFailureNotice) => Promise<void>;
}

function readRefusalDetail(error: unknown): string | undefined {
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message.trim();
  }
  return undefined;
}

/**
 * Delivers an inline notification reply through the exact same authenticated daemon client and
 * server-side authority checks as an in-app composer message. Never bypasses host authorization
 * or sends as another agent.
 */
export async function deliverNotificationReply(
  action: ReplyNotificationResponse,
  deps: DeliverNotificationReplyDeps,
): Promise<boolean> {
  if (!deps.isHostRegistered(action.serverId)) {
    await deps.notifyFailure({
      serverId: action.serverId,
      agentId: action.agentId,
      reason: "offline",
    });
    return false;
  }
  const client = deps.getClient(action.serverId);
  if (!client || !client.isConnected) {
    await deps.notifyFailure({
      serverId: action.serverId,
      agentId: action.agentId,
      reason: "offline",
    });
    return false;
  }
  try {
    await client.sendAgentMessage(action.agentId, action.text, {
      messageId: deps.createMessageId(),
      confirmRemoteAgent: true,
      taskMode: "agent",
    });
    await deps.dismissChatNotifications({
      serverId: action.serverId,
      agentId: action.agentId,
    });
    return true;
  } catch (error) {
    await deps.notifyFailure({
      serverId: action.serverId,
      agentId: action.agentId,
      reason: "refused",
      detail: readRefusalDetail(error),
    });
    return false;
  }
}
