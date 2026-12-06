// Adapted from Hermes Conduit (MIT, Copyright (c) 2026 kaishi00, github.com/kaishi00/hermes-conduit),
// NotificationAvatars.store/remove/stillPNG in Shared/Notifications/NotificationAvatars.swift at
// 7fd8c2127faad08ed6efb3f93be9543e0aa0e358. Modified by Amble: written in TypeScript with
// expo-image-manipulator; iOS writes into the notifications App Group (as Conduit), Android into the
// app's files directory, which its notification receiver reads.
import { Asset } from "expo-asset";
import { Directory, File, Paths } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { Platform } from "react-native";
import {
  NotificationAvatars,
  PET_FIRST_FRAME,
  relativePath,
  type NotificationPictureSource,
} from "./notification-avatars";

/** The App Group folder on iOS (null without the entitlement), the files directory on Android. */
function sharedRoot(): Directory | null {
  if (Platform.OS === "ios") {
    const containers = Paths.appleSharedContainers ?? {};
    const group = Object.keys(containers).find((id) =>
      id.endsWith(NotificationAvatars.appGroupSuffix),
    );
    return group ? containers[group] : null;
  }
  return Platform.OS === "android" ? Paths.document : null;
}

function copyFile(profile: string, root = sharedRoot()): File | null {
  const parts = relativePath(profile);
  if (!root || !parts) return null;
  return new File(root, ...parts);
}

async function sourceUri(source: NotificationPictureSource): Promise<string | null> {
  if (source.kind === "sheet") return source.uri;
  if (source.kind !== "asset") return null;
  const asset = Asset.fromModule(source.module);
  await asset.downloadAsync();
  return asset.localUri ?? asset.uri ?? null;
}

/** The first frame, scaled down to `maxPixels` on its longer side (never up), as PNG bytes. */
async function stillPNG(source: NotificationPictureSource): Promise<Uint8Array | null> {
  const uri = await sourceUri(source);
  if (!uri) return null;
  const context = ImageManipulator.manipulate(uri);
  let image: Awaited<ReturnType<typeof context.renderAsync>> | null = null;
  try {
    if (source.kind === "sheet") context.crop(PET_FIRST_FRAME);
    const rendered = await context.renderAsync();
    image = rendered;
    const longer = Math.max(rendered.width, rendered.height);
    let output = rendered;
    if (longer > NotificationAvatars.maxPixels) {
      const scale = NotificationAvatars.maxPixels / longer;
      const scaled = ImageManipulator.manipulate(rendered);
      try {
        scaled.resize({
          width: Math.round(rendered.width * scale),
          height: Math.round(rendered.height * scale),
        });
        output = await scaled.renderAsync();
      } finally {
        scaled.release();
      }
    }
    const saved = await output.saveAsync({ format: SaveFormat.PNG });
    if (output !== rendered) output.release();
    const file = new File(saved.uri);
    try {
      return await file.bytes();
    } finally {
      if (file.exists) file.delete();
    }
  } finally {
    image?.release();
    context.release();
  }
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let at = 0; at < a.length; at += 1) if (a[at] !== b[at]) return false;
  return true;
}

/** Writes the still copy. False when there is no folder or no image; the push keeps the app icon. */
export async function storeNotificationAvatar(
  profile: string,
  source: NotificationPictureSource,
): Promise<boolean> {
  const file = copyFile(profile);
  if (!file) return false;
  if (source.kind === "none") {
    removeNotificationAvatar(profile);
    return false;
  }
  const still = await stillPNG(source);
  if (!still) return false;
  if (file.exists && sameBytes(await file.bytes(), still)) return true;
  file.create({ overwrite: true, intermediates: true });
  file.write(still);
  return true;
}

export function removeNotificationAvatar(profile: string): void {
  const file = copyFile(profile);
  if (file?.exists) file.delete();
}

/** Removes the copies of Bots no longer on this device. */
export function pruneNotificationAvatars(keep: readonly string[]): void {
  const root = sharedRoot();
  const sample = relativePath("x");
  if (!root || !sample) return;
  const bucket = new Directory(root, sample[0], sample[1]);
  if (!bucket.exists) return;
  const wanted = new Set(keep.flatMap((profile) => relativePath(profile)?.[2] ?? []));
  for (const entry of bucket.list()) {
    if (entry instanceof File && !wanted.has(entry.name)) entry.delete();
  }
}

/** Whether this device keeps copies at all (iOS needs the App Group entitlement). */
export function notificationAvatarsSupported(): boolean {
  return sharedRoot() !== null;
}

/** Native notifications are drawn by the platform from the copy; there is no in-app icon. */
export function browserNotificationAvatar(_profile: string): string | null {
  return null;
}
