import { app, ipcMain, nativeImage } from "electron";
import {
  createNotificationAvatarFiles,
  decodePngDataUrl,
  maxPixels,
  type NotificationAvatarFiles,
} from "./files.js";

export { createNotificationAvatarFiles, decodePngDataUrl, fileName, profileKey } from "./files.js";

/** Who a desktop notification is from, as the renderer names it. */
export interface NotificationSenderInput {
  profile: string;
  displayName: string;
}

let files: NotificationAvatarFiles | null = null;
function avatarFiles(): NotificationAvatarFiles {
  files ??= createNotificationAvatarFiles(app.getPath("userData"));
  return files;
}

/** The sender the renderer named, or null when it named none or something malformed. */
export function readNotificationSender(value: unknown): NotificationSenderInput | null {
  if (typeof value !== "object" || value === null) return null;
  const { profile, displayName } = value as Record<string, unknown>;
  if (typeof profile !== "string" || typeof displayName !== "string") return null;
  const name = displayName.replace(/\s+/g, " ").trim().slice(0, 64).trim();
  if (!profile.trim() || !name) return null;
  return { profile, displayName: name };
}

/** A notification's title with its sender (Windows and Linux show no separate sender line). */
export function senderNotificationTitle(sender: NotificationSenderInput, title: string): string {
  const heading = title.replace(/\s+/g, " ").trim();
  return !heading || heading === sender.displayName
    ? sender.displayName
    : `${sender.displayName}: ${heading}`;
}

/** The Bot's picture for a notification, or null to keep the app icon. */
export function notificationSenderIcon(
  sender: NotificationSenderInput | null,
  store?: NotificationAvatarFiles,
): Electron.NativeImage | null {
  if (!sender) return null;
  const storeFiles = store ?? avatarFiles();
  const file = storeFiles.picturePath(sender.profile);
  if (!file) return null;
  const image = nativeImage.createFromPath(file);
  return image.isEmpty() ? null : image;
}

/** Trusted renderer calls that keep the copies current. */
export function registerNotificationAvatarHandlers(
  isTrustedRequest: (event: Electron.IpcMainInvokeEvent) => boolean,
): void {
  ipcMain.handle("paseo:notification:sender-picture:store", (event, input: unknown) => {
    if (!isTrustedRequest(event)) throw new Error("PREVIEW_IPC_DENIED");
    const { profile, png } = (input ?? {}) as Record<string, unknown>;
    const bytes = decodePngDataUrl(png);
    if (!bytes) return false;
    const image = nativeImage.createFromBuffer(bytes);
    const size = image.getSize();
    if (image.isEmpty() || size.width > maxPixels || size.height > maxPixels) return false;
    return avatarFiles().store(profile, bytes);
  });
  ipcMain.handle("paseo:notification:sender-picture:remove", (event, profile: unknown) => {
    if (!isTrustedRequest(event)) throw new Error("PREVIEW_IPC_DENIED");
    avatarFiles().remove(profile);
  });
  ipcMain.handle("paseo:notification:sender-picture:prune", (event, keep: unknown) => {
    if (!isTrustedRequest(event)) throw new Error("PREVIEW_IPC_DENIED");
    avatarFiles().prune(keep);
  });
}
