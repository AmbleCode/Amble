// Running with the window closed (tray) and the Quick Ask shortcut. Main owns the windows, the
// shortcut and the queued question; renderers only ask.
import {
  app,
  BrowserWindow,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  screen,
  Tray,
} from "electron";
import type { DesktopSettings, DesktopSettingsStore } from "../../../settings/desktop-settings.js";
import { isQuickAskShortcut } from "./accelerator.js";
import { shouldHideOnClose } from "./close-to-background.js";
import { createGlobalHotkey, type ShortcutStatus } from "./hotkey.js";
import { createQuickAskWindow } from "./quick-ask-window.js";
import { trayMenuTemplate } from "./tray.js";

export const QUICK_ASK_ARGUMENT = "--amble-quick-ask";
const QUICK_ASK_EVENT = "paseo:event:quick-ask";
const NEW_CHAT_EVENT = "paseo:event:tray-new-chat";
const MAX_QUICK_ASK_LENGTH = 32_000;

interface Dependencies {
  settingsStore: Pick<DesktopSettingsStore, "get" | "patch" | "subscribe">;
  requireAppRequest(event: Electron.IpcMainInvokeEvent): void;
  isQuitting(): boolean;
  /** Full app windows that are not popped-out panels. */
  mainWindows(): BrowserWindow[];
  focusMainWindow(): Promise<void>;
  iconPath(): Promise<string | null>;
  preloadPath: string;
  additionalArguments: string[];
  appUrl: string;
  warn(message: string, details?: unknown): void;
}

export interface DesktopBackground {
  start(): Promise<void>;
  /** Makes closing the last main window hide it while Amble is set to keep running. */
  attachMainWindow(window: BrowserWindow): void;
  /** The Quick Ask window must not keep a closed app running. */
  mainWindowClosed(): void;
}

export function createDesktopBackground(input: Dependencies): DesktopBackground {
  let keepRunning = false;
  let tray: Tray | null = null;
  let trayIcon: string | null = null;
  let pendingQuestion: string | null = null;

  const quickAsk = createQuickAskWindow({
    create: (options) => new BrowserWindow(options),
    load: (window) => window.loadURL(input.appUrl),
    pointerWorkArea: () => screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea,
    onLoadError: (error) => input.warn("[quick-ask] window failed to load", error),
    preloadPath: input.preloadPath,
    additionalArguments: [...input.additionalArguments, QUICK_ASK_ARGUMENT],
  });
  const hotkey = createGlobalHotkey(globalShortcut, () => quickAsk.toggle());
  const open = () => {
    void input.focusMainWindow().catch((error) => input.warn("[tray] failed to open", error));
  };

  /** One window answers, so two open main windows don't both start a chat. */
  const tellMainWindow = async (channel: string) => {
    await input.focusMainWindow();
    const windows = input.mainWindows();
    (windows.find((window) => window.isFocused()) ?? windows[0])?.webContents.send(channel, {});
  };
  const newChat = () => {
    void tellMainWindow(NEW_CHAT_EVENT).catch((error) =>
      input.warn("[tray] failed to start a chat", error),
    );
  };

  function renderTray(): void {
    if (!tray) return;
    const status = hotkey.status();
    tray.setContextMenu(
      Menu.buildFromTemplate(
        trayMenuTemplate(
          { open, newChat, quickAsk: () => quickAsk.toggle(), quit: () => app.quit() },
          status.registered ? status.accelerator : null,
        ),
      ),
    );
  }

  function applyTray(): void {
    if (!keepRunning) {
      tray?.destroy();
      tray = null;
      return;
    }
    if (tray || !trayIcon) return;
    try {
      const image = nativeImage.createFromPath(trayIcon);
      tray = new Tray(
        process.platform === "darwin" ? image.resize({ width: 18, height: 18 }) : image,
      );
      tray.setToolTip("Amble");
      // The Mac's menu bar item opens its menu on click; elsewhere a click opens Amble.
      tray.on("click", () => {
        if (process.platform !== "darwin") open();
      });
      renderTray();
    } catch (error) {
      input.warn("[tray] unavailable", error);
      tray = null;
    }
  }

  function apply(settings: DesktopSettings): void {
    keepRunning = settings.background.keepRunningWhenClosed;
    applyTray();
  }

  function shortcutStatus(): ShortcutStatus {
    return hotkey.status();
  }

  ipcMain.handle("amble:quick-ask:status", (event) => {
    input.requireAppRequest(event);
    return shortcutStatus();
  });
  ipcMain.handle("amble:quick-ask:set-shortcut", async (event, value: unknown) => {
    input.requireAppRequest(event);
    if (value !== null && !isQuickAskShortcut(value)) {
      throw new Error("That shortcut cannot be used.");
    }
    const accepted = hotkey.change(value);
    if (accepted) await input.settingsStore.patch({ background: { quickAskShortcut: value } });
    renderTray();
    return { accepted, ...shortcutStatus() };
  });
  ipcMain.handle("amble:quick-ask:capture", (event, capturing: unknown) => {
    input.requireAppRequest(event);
    if (capturing === true) hotkey.suspend();
    else hotkey.resume();
  });
  ipcMain.handle("amble:quick-ask:hide", (event) => {
    input.requireAppRequest(event);
    if (quickAsk.owns(event.sender.id)) quickAsk.hide();
  });
  ipcMain.handle("amble:quick-ask:submit", async (event, value: unknown) => {
    input.requireAppRequest(event);
    if (!quickAsk.owns(event.sender.id)) throw new Error("PREVIEW_IPC_DENIED");
    if (typeof value !== "string" || !value.trim() || value.length > MAX_QUICK_ASK_LENGTH) {
      throw new Error("Write a question first.");
    }
    pendingQuestion = value.trim();
    quickAsk.hide();
    if (process.platform === "darwin") app.focus({ steal: true });
    await tellMainWindow(QUICK_ASK_EVENT);
  });
  // Pulled by the main window, so a question asked while it was still loading is not lost.
  ipcMain.handle("amble:quick-ask:take", (event) => {
    input.requireAppRequest(event);
    if (!input.mainWindows().some((window) => window.webContents.id === event.sender.id)) {
      return null;
    }
    const question = pendingQuestion;
    pendingQuestion = null;
    return question;
  });

  return {
    async start() {
      trayIcon = await input.iconPath();
      const settings = await input.settingsStore.get();
      input.settingsStore.subscribe(apply);
      const shortcut = settings.background.quickAskShortcut;
      if (!hotkey.register(shortcut)) {
        input.warn("[quick-ask] another application holds the shortcut", { shortcut });
      }
      apply(settings);
      app.on("will-quit", () => {
        hotkey.dispose();
        tray?.destroy();
        tray = null;
      });
    },
    attachMainWindow(window) {
      window.on("close", (event) => {
        const hide = shouldHideOnClose({
          keepRunning: keepRunning && tray !== null,
          quitting: input.isQuitting(),
          otherMainWindows: input.mainWindows().some((other) => other !== window),
        });
        if (!hide) return;
        event.preventDefault();
        // A full-screen Mac window leaves its own space before it can hide.
        if (process.platform === "darwin" && window.isFullScreen()) {
          window.once("leave-full-screen", () => window.hide());
          window.setFullScreen(false);
          return;
        }
        window.hide();
      });
    },
    mainWindowClosed() {
      if (input.mainWindows().length === 0) quickAsk.destroy();
    },
  };
}
