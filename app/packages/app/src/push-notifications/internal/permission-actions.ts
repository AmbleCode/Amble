import type { AgentPermissionResponse } from "@getpaseo/protocol/agent-types";
import {
  AGENT_PERMISSION_APPROVE_ACTION_ID,
  AGENT_PERMISSION_DENY_ACTION_ID,
} from "@getpaseo/protocol/agent-attention-notification";

export interface PermissionNotificationActionInput {
  actionIdentifier: string;
  data: Record<string, unknown> | null | undefined;
}

export interface PermissionNotificationResponse {
  serverId: string;
  agentId: string;
  requestId: string;
  response: AgentPermissionResponse;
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

export function isPermissionNotificationAction(actionIdentifier: string): boolean {
  return (
    actionIdentifier === AGENT_PERMISSION_APPROVE_ACTION_ID ||
    actionIdentifier === AGENT_PERMISSION_DENY_ACTION_ID
  );
}

export function resolvePermissionNotificationResponse(
  input: PermissionNotificationActionInput,
): PermissionNotificationResponse | null {
  if (!isPermissionNotificationAction(input.actionIdentifier)) {
    return null;
  }
  const serverId = readNonEmptyString(input.data, "serverId");
  const agentId = readNonEmptyString(input.data, "agentId");
  const requestId = readNonEmptyString(input.data, "permissionRequestId");
  if (!serverId || !agentId || !requestId) {
    return null;
  }
  if (input.actionIdentifier === AGENT_PERMISSION_APPROVE_ACTION_ID) {
    const selectedActionId = readNonEmptyString(input.data, "allowActionId");
    return {
      serverId,
      agentId,
      requestId,
      response: { behavior: "allow", ...(selectedActionId ? { selectedActionId } : {}) },
    };
  }
  const selectedActionId = readNonEmptyString(input.data, "denyActionId");
  return {
    serverId,
    agentId,
    requestId,
    response: {
      behavior: "deny",
      ...(selectedActionId ? { selectedActionId } : {}),
      message: "Denied by user",
    },
  };
}
