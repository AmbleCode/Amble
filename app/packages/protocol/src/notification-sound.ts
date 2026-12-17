import { z } from "zod";

/** The notification sound choices shared by the app, push registration and push delivery. */
export const NOTIFICATION_SOUND_IDS = [
  "system",
  "chime",
  "ding",
  "bell",
  "marimba",
  "bubble",
  "soft",
] as const;

export type NotificationSoundId = (typeof NOTIFICATION_SOUND_IDS)[number];
export type NotificationToneId = Exclude<NotificationSoundId, "system">;

export const NotificationSoundSchema = z.enum(NOTIFICATION_SOUND_IDS);

export function isNotificationSoundId(value: unknown): value is NotificationSoundId {
  return typeof value === "string" && (NOTIFICATION_SOUND_IDS as readonly string[]).includes(value);
}

export function notificationSoundFile(id: NotificationToneId): string {
  return `notification_${id}.wav`;
}

/** Android notification channels are per sound; the system choice uses the app's default channel. */
export function notificationSoundChannelId(id: NotificationSoundId): string {
  return id === "system" ? "default" : `amble-notification-${id}`;
}

export interface PushSoundPlan {
  sound: string;
  /** Set for a custom tone so Android uses that tone's channel. */
  channelId?: string;
}

/** What an Expo push message names for one device's chosen sound. */
export function pushSoundFor(id: NotificationSoundId | undefined): PushSoundPlan {
  if (!id || id === "system") return { sound: "default" };
  return { sound: notificationSoundFile(id), channelId: notificationSoundChannelId(id) };
}
