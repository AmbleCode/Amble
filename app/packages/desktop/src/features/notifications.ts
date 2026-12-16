// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import path from "node:path";
import { existsSync } from "node:fs";
import { app, BrowserWindow, Notification, ipcMain, nativeImage } from "electron";
import { getDesktopSettingsStore } from "../settings/desktop-settings-electron.js";
import {
  notificationSenderIcon,
  readNotificationSender,
  registerNotificationAvatarHandlers,
  senderNotificationTitle,
} from "./navigation/notification-avatars/index.js";

interface NotificationInput {
  title?: unknown;
  body?: unknown;
  data?: unknown;
  sender?: unknown;
  /** Amble: the renderer plays the picked notification sound itself. */
  silent?: unknown;
}

interface NotificationClickPayload {
  data?: Record<string, unknown>;
}

const activeNotifications = new Set<Notification>();

function supportsNativeNotifications(): boolean {
  // Electron 44 registers the executable alone as its Windows COM toast server.
  // In development that is electron.exe without the app directory, which opens
  // the default Electron page on activation. AUMID/CLSID cannot supply app args.
  // Existing Windows registrations are not removed by this runtime guard.
  if (process.platform === "win32" && !app.isPackaged) return false;
  return Notification.isSupported();
}

function toTrimmedString(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function toRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function getNotificationIcon(): Electron.NativeImage | null {
  const candidates = [
    path.resolve(__dirname, "../assets/icon.png"),
    path.resolve(__dirname, "../assets/64x64.png"),
    path.resolve(__dirname, "../assets/128x128.png"),
  ];

  for (const iconPath of candidates) {
    if (!existsSync(iconPath)) {
      continue;
    }
    const icon = nativeImage.createFromPath(iconPath);
    if (!icon.isEmpty()) {
      return icon;
    }
  }

  return null;
}

function focusSenderWindow(sender: Electron.WebContents): BrowserWindow | null {
  const win = BrowserWindow.fromWebContents(sender) ?? BrowserWindow.getAllWindows()[0] ?? null;
  if (!win || win.isDestroyed()) {
    return null;
  }
  win.show();
  if (win.isMinimized()) {
    win.restore();
  }
  win.focus();
  return win;
}

/**
 * macOS requires a notification to have been shown at least once before
 * the app appears in System Preferences > Notifications. We fire a
 * silent no-op notification during startup to ensure registration.
 */
export function ensureNotificationCenterRegistration(): void {
  if (process.platform !== "darwin" || !supportsNativeNotifications()) {
    return;
  }

  const probe = new Notification({ title: app.name, silent: true });
  probe.on("show", () => probe.close());
  setTimeout(() => probe.close(), 2_000);
  probe.show();
}

export function registerNotificationHandlers(
  isTrustedRequest: (event: Electron.IpcMainInvokeEvent) => boolean,
): void {
  registerNotificationAvatarHandlers(isTrustedRequest);
  ipcMain.handle("paseo:notification:isSupported", (event) => {
    if (!isTrustedRequest(event)) throw new Error("PREVIEW_IPC_DENIED");
    return supportsNativeNotifications();
  });

  ipcMain.handle("paseo:notification:send", async (event, rawInput?: NotificationInput) => {
    if (!isTrustedRequest(event)) throw new Error("PREVIEW_IPC_DENIED");
    if (!supportsNativeNotifications()) {
      return false;
    }

    const title = toTrimmedString(rawInput?.title);
    if (!title) {
      return false;
    }

    const body = toTrimmedString(rawInput?.body) ?? undefined;
    const data = toRecord(rawInput?.data);
    // Amble: a Bot's notification shows its picture and name; otherwise the app icon.
    const sender = readNotificationSender(rawInput?.sender);
    const icon = notificationSenderIcon(sender) ?? getNotificationIcon();
    const settings = await getDesktopSettingsStore().get();
    const notification = new Notification({
      title: sender ? senderNotificationTitle(sender, title) : title,
      ...(body ? { body } : {}),
      ...(icon ? { icon } : {}),
      silent: !settings.notifications.playSound || rawInput?.silent === true,
    });

    activeNotifications.add(notification);

    notification.on("click", () => {
      const win = focusSenderWindow(event.sender);
      if (win && data && Object.keys(data).length > 0) {
        const payload: NotificationClickPayload = { data };
        win.webContents.send("paseo:event:notification-click", payload);
      }
      activeNotifications.delete(notification);
    });

    notification.on("close", () => {
      activeNotifications.delete(notification);
    });

    notification.show();
    return true;
  });
}
