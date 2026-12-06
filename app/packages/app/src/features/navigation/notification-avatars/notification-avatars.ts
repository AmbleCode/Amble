// Adapted from Hermes Conduit (MIT, Copyright (c) 2026 kaishi00, github.com/kaishi00/hermes-conduit),
// Shared/Notifications/NotificationAvatars.swift and NotificationAvatarFiles.swift at
// 7fd8c2127faad08ed6efb3f93be9543e0aa0e358 (feature commit e435d2d654b0d33a74fe8634b279ed433b536162).
// Modified by Amble: ported to TypeScript for the app that writes the copies. The iOS extension
// (NotificationAvatars.swift) and the Android receiver (NotificationAvatars.kt) read the same names.
//
// Bot pictures on notifications: each push shows the face of the Bot it is from, not Amble's icon.
// The app keeps a small still copy of every Bot's picture where the notification code can read it
// offline, at once, and without Amble running: a pet's first frame, at most `maxPixels` on a side,
// as PNG. Copies are keyed by the Bot id trimmed and lowercased.

import type { Asset } from "expo-asset";

export const NotificationAvatars = {
  directoryName: "notification-avatars",
  /** Notifications draw the face at most about 60 pt; 3x plus headroom. */
  maxPixels: 256,
  /**
   * Conduit scopes copies by dashboard because its profile ids repeat across dashboards. A Bot id
   * is unique across the person's computers and its picture is the same on each, so every copy is
   * in Conduit's unscoped bucket.
   */
  unscopedBucket: "unscoped",
  /** The app group suffix the iOS app and its Notification Service Extension share. */
  appGroupSuffix: ".notifications",
} as const;

/** The Bot id as routing reads it, null when empty. */
export function profileKey(profile: string | null | undefined): string | null {
  const key = (profile ?? "").trim().toLowerCase();
  return key.length > 0 ? key : null;
}

function base64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\//g, "_").replace(/\+/g, "-").replace(/=/g, "");
}

export function fileName(key: string): string {
  return `profile-${base64Url(key)}.png`;
}

/** Path below the shared root, or null when the push names no Bot. */
export function relativePath(profile: string | null | undefined): string[] | null {
  const key = profileKey(profile);
  if (!key) return null;
  return [NotificationAvatars.directoryName, NotificationAvatars.unscopedBucket, fileName(key)];
}

/** The App Group whose container the iOS extension reads, from the app's bundle id. */
export function appGroupFor(bundleIdentifier: string): string {
  return `group.${bundleIdentifier}${NotificationAvatars.appGroupSuffix}`;
}

/** The first frame of a pet sheet (every supported layout starts with idle at 0,0). */
export const PET_FIRST_FRAME = { originX: 0, originY: 0, width: 192, height: 208 } as const;

/** What a Bot's notification picture is drawn from on this device. */
export type NotificationPictureSource =
  | { kind: "asset"; module: Parameters<typeof Asset.fromModule>[0] }
  | { kind: "sheet"; uri: string }
  | { kind: "none" };
