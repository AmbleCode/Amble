// Adapted from Hermes Conduit (MIT, Copyright (c) 2026 kaishi00, github.com/kaishi00/hermes-conduit),
// NotificationAvatars.store/remove/stillPNG in Shared/Notifications/NotificationAvatars.swift at
// 7fd8c2127faad08ed6efb3f93be9543e0aa0e358. Modified by Amble: the desktop and browser renderer
// draws the still with a canvas. The desktop app keeps the copy in its own folder (main process,
// `paseo:notification:sender-picture:*`); a browser keeps it in memory for its notifications.
import { getDesktopHost } from "@/desktop/host";
import {
  NotificationAvatars,
  PET_FIRST_FRAME,
  profileKey,
  type NotificationPictureSource,
} from "./notification-avatars";

interface DesktopSenderPictureBridge {
  storeSenderPicture?: (input: { profile: string; png: string }) => Promise<boolean>;
  removeSenderPicture?: (profile: string) => Promise<void>;
  pruneSenderPictures?: (keep: readonly string[]) => Promise<void>;
}

const browserCopies = new Map<string, string>();

function desktopBridge(): DesktopSenderPictureBridge | null {
  const bridge = getDesktopHost()?.notification as DesktopSenderPictureBridge | undefined;
  return typeof bridge?.storeSenderPicture === "function" ? bridge : null;
}

async function sourceUri(source: NotificationPictureSource): Promise<string | null> {
  if (source.kind === "sheet") return source.uri;
  if (source.kind !== "asset") return null;
  // Loaded when a copy is drawn, so modules that only name a sender do not load expo-asset.
  const { Asset } = await import("expo-asset");
  return Asset.fromModule(source.module).uri ?? null;
}

function loadImage(uri: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.addEventListener("load", () => resolve(image), { once: true });
    image.addEventListener("error", () => reject(new Error("NOTIFICATION_AVATAR_UNREADABLE")), {
      once: true,
    });
    image.src = uri;
  });
}

/** The first frame, scaled down to `maxPixels` on its longer side (never up), as a PNG data URL. */
async function stillPNG(source: NotificationPictureSource): Promise<string | null> {
  const uri = await sourceUri(source);
  if (!uri || typeof document === "undefined") return null;
  const image = await loadImage(uri);
  const frame =
    source.kind === "sheet"
      ? PET_FIRST_FRAME
      : { originX: 0, originY: 0, width: image.naturalWidth, height: image.naturalHeight };
  if (frame.width <= 0 || frame.height <= 0) return null;
  const scale = Math.min(1, NotificationAvatars.maxPixels / Math.max(frame.width, frame.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(frame.width * scale));
  canvas.height = Math.max(1, Math.round(frame.height * scale));
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.drawImage(
    image,
    frame.originX,
    frame.originY,
    frame.width,
    frame.height,
    0,
    0,
    canvas.width,
    canvas.height,
  );
  return canvas.toDataURL("image/png");
}

export async function storeNotificationAvatar(
  profile: string,
  source: NotificationPictureSource,
): Promise<boolean> {
  const key = profileKey(profile);
  if (!key) return false;
  if (source.kind === "none") {
    removeNotificationAvatar(profile);
    return false;
  }
  const still = await stillPNG(source);
  if (!still) return false;
  const desktop = desktopBridge();
  if (desktop?.storeSenderPicture) {
    return await desktop.storeSenderPicture({ profile: key, png: still });
  }
  browserCopies.set(key, still);
  return true;
}

export function removeNotificationAvatar(profile: string): void {
  const key = profileKey(profile);
  if (!key) return;
  browserCopies.delete(key);
  void desktopBridge()?.removeSenderPicture?.(key);
}

export function pruneNotificationAvatars(keep: readonly string[]): void {
  const wanted = new Set(keep.flatMap((profile) => profileKey(profile) ?? []));
  for (const key of browserCopies.keys()) if (!wanted.has(key)) browserCopies.delete(key);
  void desktopBridge()?.pruneSenderPictures?.([...wanted]);
}

export function notificationAvatarsSupported(): boolean {
  return typeof document !== "undefined";
}

/** A browser notification's icon for this Bot, or null for the app icon. */
export function browserNotificationAvatar(profile: string): string | null {
  const key = profileKey(profile);
  return key ? (browserCopies.get(key) ?? null) : null;
}
