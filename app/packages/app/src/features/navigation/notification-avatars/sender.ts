// Adapted from Hermes Conduit (MIT, Copyright (c) 2026 kaishi00), NotificationAvatars.sender in
// Shared/Notifications/NotificationAvatars.swift at 7fd8c2127faad08ed6efb3f93be9543e0aa0e358.
// Modified by Amble: reads the Bot from a push's data or from an agent's Bot descriptor label.
import { readSongAgentDescriptor } from "@getpaseo/protocol/song-creation";
import { profileKey } from "./notification-avatars";

/** Who a notification is from, as the platform shows it: the Bot, with its face. */
export interface NotificationSender {
  profile: string;
  displayName: string;
}

const MAX_NAME_LENGTH = 64;

function oneLine(text: string): string {
  return text.replace(/\s+/g, " ").trim().slice(0, MAX_NAME_LENGTH).trim();
}

/** The sender a host named on a push (`profile`, `botName`), or null for any other push. */
export function senderOfNotificationData(
  data: Record<string, unknown> | undefined,
): NotificationSender | null {
  const profile = typeof data?.profile === "string" ? data.profile : null;
  const name = typeof data?.botName === "string" ? oneLine(data.botName) : "";
  if (!profileKey(profile) || !name) return null;
  return { profile: profile!.trim(), displayName: name };
}

/** The sender of an agent's notification on this device: its Bot, or null for another agent. */
export function senderOfAgentLabels(
  labels: Record<string, string> | undefined,
): NotificationSender | null {
  const descriptor = readSongAgentDescriptor(labels);
  if (!descriptor) return null;
  const name = oneLine(descriptor.name);
  if (!profileKey(descriptor.dotId) || !name) return null;
  return { profile: descriptor.dotId.trim(), displayName: name };
}

/**
 * A notification's title with its sender, where the platform has no sender line of its own
 * (desktop and browser). Conduit keeps the push's own title as the conversation name and drops it
 * when it is only the Bot's name; this does the same on one line.
 */
export function senderTitle(sender: NotificationSender, title: string): string {
  const heading = title.replace(/\s+/g, " ").trim();
  return !heading || heading === sender.displayName
    ? sender.displayName
    : `${sender.displayName}: ${heading}`;
}
