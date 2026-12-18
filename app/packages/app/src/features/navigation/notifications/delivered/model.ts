// Adapted from Pairlet (MIT), https://github.com/heypandax/pairlet at 60c1b87,
// Copyright (c) 2026 cc-pocket authors. Licence: legal/licenses/pairlet-60c1b87-MIT.txt.

export interface ChatTarget {
  serverId: string;
  agentId: string;
}

/**
 * The delivered notifications that looking at, sending to or answering a chat makes stale: that
 * chat's "needs approval" and "finished" alerts. Host and agent must both match; errors, plugin
 * and terminal notifications stay.
 */
export function staleChatNotificationIds(
  delivered: ReadonlyArray<{ id: string; data: unknown }>,
  chat: ChatTarget,
): string[] {
  return delivered.flatMap(({ id, data }) => {
    if (!data || typeof data !== "object") return [];
    const { serverId, agentId, reason } = data as Record<string, unknown>;
    if (serverId !== chat.serverId || agentId !== chat.agentId) return [];
    return reason === "permission" || reason === "finished" ? [id] : [];
  });
}
