// Adapted from Hermes Conduit (MIT, Copyright (c) 2026 kaishi00, github.com/kaishi00/hermes-conduit),
// Shared/Notifications/NotificationAvatars.swift and ConduitNotificationService/NotificationService.swift
// at 7fd8c2127faad08ed6efb3f93be9543e0aa0e358 (feature commit e435d2d654b0d33a74fe8634b279ed433b536162).
// Modified by Amble: Conduit's push names the bot by its `profile`; here the host names a Bot by its
// id (`profile`) and display name (`botName`) on the push it already sends. No picture and no URL is
// ever in the payload: each device shows the still copy it keeps itself, as Conduit's app does.
import { readSongAgentDescriptor } from "@getpaseo/protocol/song-creation";

/** Push `data` keys a device reads to find the Bot's picture it keeps. */
export const NOTIFICATION_SENDER_PROFILE_KEY = "profile";
export const NOTIFICATION_SENDER_NAME_KEY = "botName";

// APNs and FCM each allow 4 KB. The two fields are bounded so they never cost the preview.
const MAX_PROFILE_LENGTH = 128;
const MAX_NAME_LENGTH = 64;

export interface NotificationSender {
  profile: string;
  botName: string;
}

/** The Bot a notification is from, or null when the agent is not a Bot. */
export function notificationSender(
  labels: Record<string, string> | undefined,
): NotificationSender | null {
  const descriptor = readSongAgentDescriptor(labels);
  if (!descriptor) return null;
  const profile = descriptor.dotId.trim();
  const botName = descriptor.name.replace(/\s+/g, " ").trim().slice(0, MAX_NAME_LENGTH).trim();
  if (!profile || profile.length > MAX_PROFILE_LENGTH || !botName) return null;
  return { profile, botName };
}

/**
 * The push with its Bot named in `data`, for a Bot's agent; any other push is returned as it was.
 * Only the push gets these fields: the in-app attention message keeps its schema.
 */
export function withNotificationSender<T extends { data?: Record<string, unknown> }>(
  payload: T,
  labels: Record<string, string> | undefined,
): T {
  const sender = notificationSender(labels);
  if (!sender) return payload;
  return {
    ...payload,
    data: {
      ...payload.data,
      [NOTIFICATION_SENDER_PROFILE_KEY]: sender.profile,
      [NOTIFICATION_SENDER_NAME_KEY]: sender.botName,
    },
  };
}

/**
 * Expo push fields for a push from a Bot. `mutableContent` hands it to the iOS Notification Service
 * Extension first (Conduit's pushes carry `mutable-content` for the same reason). Android ignores it.
 */
export function notificationSenderPushFields(data: Record<string, unknown> | undefined): {
  mutableContent?: true;
} {
  const profile = data?.[NOTIFICATION_SENDER_PROFILE_KEY];
  return typeof profile === "string" && profile.length > 0 ? { mutableContent: true } : {};
}
