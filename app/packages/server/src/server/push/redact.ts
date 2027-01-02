// Adapted from Paseo (Apache-2.0, github.com/getpaseo/paseo), packages/server/src/server/push/redact.ts
// at 355ff46. Modified by Amble: Amble wording, one shared terminal title, and a push with no kind
// (a preview, a schedule) also keeps the opaque ids a tap needs.
import { resolveAgentAttentionTitle } from "@getpaseo/protocol/agent-attention-notification";
import type { NotificationKind } from "@getpaseo/protocol/notification-preferences";

import type { PushPayload } from "./push-service.js";

const REDACTED_PUSH_BODY = "Open Amble to view.";

export function terminalAttentionTitle(reason: "needs_input" | "finished"): string {
  return reason === "needs_input" ? "Terminal needs input" : "Terminal finished";
}

function readNonEmptyString(
  record: Record<string, unknown> | undefined,
  key: string,
): string | undefined {
  const value = record?.[key];
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function pickStringFields(
  source: Record<string, unknown> | undefined,
  keys: readonly string[],
): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const key of keys) {
    const value = readNonEmptyString(source, key);
    if (value !== undefined) result[key] = value;
  }
  return result;
}

function redactPluginOpenTarget(raw: unknown): Record<string, string> | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const candidate = raw as Record<string, unknown>;
  switch (candidate.type) {
    case "agent": {
      const agentId = readNonEmptyString(candidate, "agentId");
      return agentId ? { type: "agent", agentId } : undefined;
    }
    case "workspace": {
      const workspaceId = readNonEmptyString(candidate, "workspaceId");
      return workspaceId ? { type: "workspace", workspaceId } : undefined;
    }
    case "screen": {
      const screenId = readNonEmptyString(candidate, "screenId");
      return screenId ? { type: "screen", screenId } : undefined;
    }
    default:
      return undefined;
  }
}

/**
 * Strips previews, paths, names and arbitrary payload data before a push leaves the host. `data` is
 * a strict per-kind allowlist so a new field cannot leak. `categoryId` is dropped with it: nobody
 * should approve or reply from a notification that does not show what it is about.
 */
export function redactPushPayload(payload: PushPayload, kind?: NotificationKind): PushPayload {
  const body = REDACTED_PUSH_BODY;
  switch (kind?.kind) {
    case undefined:
      return {
        title: "New notification",
        body,
        data: pickStringFields(payload.data, ["serverId", "workspaceId", "agentId"]),
      };
    case "agent":
      return {
        title: resolveAgentAttentionTitle(kind.reason),
        body,
        data: pickStringFields(payload.data, ["serverId", "workspaceId", "agentId", "reason"]),
      };
    case "terminal":
      return {
        title: terminalAttentionTitle(kind.reason),
        body,
        data: pickStringFields(payload.data, ["serverId", "workspaceId", "terminalId", "reason"]),
      };
    case "plugin": {
      const open = redactPluginOpenTarget(payload.data?.open);
      return {
        title: "Plugin notification",
        body,
        data: {
          kind: "plugin",
          ...pickStringFields(payload.data, ["serverId", "pluginId", "notificationId"]),
          ...(open ? { open } : {}),
        },
      };
    }
  }
}
