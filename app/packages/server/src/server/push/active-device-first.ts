// Adapted from get-bb/bb plugins/push-notifications/sender.ts and presence.ts (MIT, commit
// feac1ee3f2bd688486932c96b30e91faefe5bd5f), changed for Amble's push token model.

import type { NotificationKind } from "@getpaseo/protocol/notification-preferences";

/** A device touched in this window counts as the one the person is using. */
export const ACTIVE_DEVICE_WINDOW_MS = 120_000;
/** Other devices wait this long, and only hear about an unread chat. */
export const ACTIVE_DEVICE_HANDOFF_MS = 90_000;

/**
 * Stable key joining a push token lease to a connected device. Owner tokens registered without
 * an explicit principal belong to "owner", matching the daemon's local owner session.
 */
export function pushDeviceKey(
  principalId: string | undefined,
  clientId: string | undefined,
): string | null {
  if (!clientId) return null;
  return `${principalId ?? "owner"}\u0000${clientId}`;
}

/** Only routine outcomes are delayed; permission requests and questions go everywhere at once. */
export function isActiveDeviceFirstKind(kind: NotificationKind | undefined): boolean {
  return kind?.kind === "agent" && (kind.reason === "finished" || kind.reason === "error");
}
