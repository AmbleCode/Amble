// Adapted from Hermes Conduit (MIT, Copyright (c) 2026 kaishi00, github.com/kaishi00/hermes-conduit),
// Shared/Notifications/NotificationAvatars.swift and NotificationAvatarFiles.swift at
// 7fd8c2127faad08ed6efb3f93be9543e0aa0e358 (feature commit e435d2d654b0d33a74fe8634b279ed433b536162).
// Modified by Amble: the desktop keeps the still copies in its own data folder, written by the
// renderer through a trusted IPC call and read when a Bot's notification is shown.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

export const directoryName = "notification-avatars";
export const unscopedBucket = "unscoped";
export const maxPixels = 256;
/** A 256 px PNG is far smaller; anything larger is refused before decoding. */
const MAX_PNG_BYTES = 512 * 1024;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const DATA_URL_PREFIX = "data:image/png;base64,";

/** The Bot id as routing reads it, null when empty or not a string. */
export function profileKey(profile: unknown): string | null {
  if (typeof profile !== "string") return null;
  const key = profile.trim().toLowerCase();
  return key.length > 0 && key.length <= 128 ? key : null;
}

export function fileName(key: string): string {
  return `profile-${Buffer.from(key, "utf8").toString("base64url")}.png`;
}

/** PNG bytes from the renderer's data URL, or null for anything else. */
export function decodePngDataUrl(value: unknown): Buffer | null {
  if (typeof value !== "string" || !value.startsWith(DATA_URL_PREFIX)) return null;
  if (value.length > DATA_URL_PREFIX.length + Math.ceil((MAX_PNG_BYTES * 4) / 3) + 4) return null;
  const bytes = Buffer.from(value.slice(DATA_URL_PREFIX.length), "base64");
  if (bytes.length > MAX_PNG_BYTES || !bytes.subarray(0, 8).equals(PNG_SIGNATURE)) return null;
  return bytes;
}

export interface NotificationAvatarFiles {
  /** Writes the copy; false when the profile or picture is refused. */
  store(profile: unknown, png: Buffer): boolean;
  remove(profile: unknown): void;
  prune(keep: unknown): void;
  /** The copy's path for a notification, or null to keep the app icon. */
  picturePath(profile: unknown): string | null;
}

export function createNotificationAvatarFiles(root: string): NotificationAvatarFiles {
  const bucket = path.join(root, directoryName, unscopedBucket);
  const fileFor = (profile: unknown) => {
    const key = profileKey(profile);
    return key ? path.join(bucket, fileName(key)) : null;
  };
  return {
    store(profile, png) {
      const file = fileFor(profile);
      if (!file) return false;
      mkdirSync(bucket, { recursive: true });
      if (!existsSync(file) || !readFileSync(file).equals(png)) writeFileSync(file, png);
      return true;
    },
    remove(profile) {
      const file = fileFor(profile);
      if (file) rmSync(file, { force: true });
    },
    prune(keep) {
      if (!Array.isArray(keep) || !existsSync(bucket)) return;
      const wanted = new Set(
        keep.flatMap((profile) => {
          const key = profileKey(profile);
          return key ? [fileName(key)] : [];
        }),
      );
      for (const name of readdirSync(bucket)) {
        if (name.startsWith("profile-") && name.endsWith(".png") && !wanted.has(name))
          rmSync(path.join(bucket, name), { force: true });
      }
    },
    picturePath(profile) {
      const file = fileFor(profile);
      return file && existsSync(file) ? file : null;
    },
  };
}
