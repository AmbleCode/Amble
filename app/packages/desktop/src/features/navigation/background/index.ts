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
import { closeAction } from "./close-to-background.js";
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
  /** On a Mac, whether closing the last window should quit instead of staying in the Dock. */
  quitsWhenAllClosed(): boolean;
  /** Shows the window kept in the tray. False when a main window is already showing or none is. */
  showHiddenWindow(): boolean;
  /** The Quick Ask window must not keep a closed app running. */
  mainWindowClosed(): void;
}

export function createDesktopBackground(input: Dependencies): DesktopBackground {
  let keepRunning = false;
  let tray: Tray | null = null;
  let trayIcon: string | null = null;
  let pendingQuestion: { text: string; targetBotId?: string; botTitle?: string } | null = null;
  let askTarget: { botId: string; botTitle?: string } | null = null;

  const quickAsk = createQuickAskWindow({
    create: (options) => new BrowserWindow(options),
    load: (window) => window.loadURL(input.appUrl),
    pointerWorkArea: () => screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea,
    onLoadError: (error) => input.warn("[quick-ask] window failed to load", error),
    preloadPath: input.preloadPath,
    additionalArguments: [...input.additionalArguments, QUICK_ASK_ARGUMENT],
  });
  const openQuickAsk = () => {
    askTarget = null;
    quickAsk.toggle();
  };
  const hotkey = createGlobalHotkey(globalShortcut, openQuickAsk);
  const open = () => {
    void input.focusMainWindow().catch((error) => input.warn("[tray] failed to open", error));
  };

  /** One window answers, so two open main windows don't both start a chat. */
  const tellMainWindow = async (channel: string, focus = true) => {
    if (focus) await input.focusMainWindow();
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
          { open, newChat, quickAsk: openQuickAsk, quit: () => app.quit() },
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
  const isMainWindow = (id: number) =>
    input.mainWindows().some((window) => window.webContents.id === id);
  ipcMain.handle("amble:quick-ask:ask-bot", (event, value: unknown) => {
    input.requireAppRequest(event);
    if (!isMainWindow(event.sender.id)) throw new Error("PREVIEW_IPC_DENIED");
    const record =
      typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
    const botId = record.botId;
    if (typeof botId !== "string" || !/^[A-Za-z0-9_.:-]{1,120}$/.test(botId)) {
      throw new Error("ASK_BOT_INVALID");
    }
    const botTitle =
      typeof record.botTitle === "string" && record.botTitle.trim()
        ? record.botTitle.trim().slice(0, 160)
        : undefined;
    askTarget = { botId, ...(botTitle ? { botTitle } : {}) };
    quickAsk.show(botTitle ? { botTitle } : undefined);
  });
  ipcMain.handle("amble:quick-ask:submit", async (event, value: unknown) => {
    input.requireAppRequest(event);
    if (!quickAsk.owns(event.sender.id)) throw new Error("PREVIEW_IPC_DENIED");
    if (typeof value !== "string" || !value.trim() || value.length > MAX_QUICK_ASK_LENGTH) {
      throw new Error("Write a question first.");
    }
    const target = askTarget;
    askTarget = null;
    pendingQuestion = {
      text: value.trim(),
      ...(target
        ? { targetBotId: target.botId, ...(target.botTitle ? { botTitle: target.botTitle } : {}) }
        : {}),
    };
    quickAsk.hide();
    if (target) {
      // A pet's question goes to that Bot's existing chat, so the main window need not come forward.
      await tellMainWindow(QUICK_ASK_EVENT, false);
      return;
    }
    if (process.platform === "darwin") app.focus({ steal: true });
    await tellMainWindow(QUICK_ASK_EVENT);
  });
  // Pulled by the main window, so a question asked while it was still loading is not lost.
  ipcMain.handle("amble:quick-ask:take", (event) => {
    input.requireAppRequest(event);
    if (!isMainWindow(event.sender.id)) {
      return null;
    }
    const question = pendingQuestion;
    pendingQuestion = null;
    return question && !question.targetBotId ? question.text : null;
  });
  ipcMain.handle("amble:quick-ask:take-bot-ask", (event) => {
    input.requireAppRequest(event);
    if (!isMainWindow(event.sender.id)) return null;
    const question = pendingQuestion;
    pendingQuestion = null;
    if (!question?.targetBotId) return null;
    return {
      text: question.text,
      botId: question.targetBotId,
      ...(question.botTitle ? { botTitle: question.botTitle } : {}),
    };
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
        const action = closeAction({
          keepRunning: keepRunning && tray !== null,
          quitting: input.isQuitting(),
          otherMainWindows: input.mainWindows().some((other) => other !== window),
          // Only Windows: a Mac window is also invisible while its app is hidden.
          alreadyHidden:
            process.platform === "win32" && !window.isVisible() && !window.isMinimized(),
        });
        if (action === "close") return;
        event.preventDefault();
        if (action === "quit") {
          app.quit();
          return;
        }
        // A full-screen Mac window leaves its own space before it can hide.
        if (process.platform === "darwin" && window.isFullScreen()) {
          window.once("leave-full-screen", () => window.hide());
          window.setFullScreen(false);
          return;
        }
        window.hide();
      });
    },
    quitsWhenAllClosed: () => !keepRunning && !input.isQuitting(),
    showHiddenWindow() {
      const windows = input.mainWindows();
      if (windows.length === 0 || windows.some((window) => window.isVisible())) return false;
      open();
      return true;
    },
    mainWindowClosed() {
      if (input.mainWindows().length === 0) quickAsk.destroy();
    },
  };
}
