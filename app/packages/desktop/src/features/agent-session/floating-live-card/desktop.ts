// Electron wiring for the floating live card window, like the pop-out pet overlay next door.
import { BrowserWindow, ipcMain, screen, webContents } from "electron";
import log from "electron-log/main";
import { interfaceScale } from "../../../settings/interface-zoom.js";
import type { IpcMainEvent, IpcMainInvokeEvent } from "electron";
import { registerFloatingLiveCard } from "./index.js";
import { FLOATING_LIVE_CARD_ARGUMENT, type FloatingCardCorner } from "./protocol.js";

export interface DesktopFloatingLiveCardOptions {
  preloadPath: () => string;
  additionalArguments: () => string[];
  appUrl: string;
  requireAppRequest: (event: IpcMainInvokeEvent | IpcMainEvent) => void;
  isQuitting: () => boolean;
}

async function createFloatingLiveCardWindow(
  options: DesktopFloatingLiveCardOptions,
  bounds: { x: number; y: number; width: number; height: number },
): Promise<BrowserWindow> {
  const window = new BrowserWindow({
    ...bounds,
    show: false,
    frame: false,
    resizable: true,
    minWidth: Math.round(280 * interfaceScale()),
    minHeight: Math.round(180 * interfaceScale()),
    maxWidth: Math.round(560 * interfaceScale()),
    maxHeight: Math.round(560 * interfaceScale()),
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    hasShadow: true,
    title: "Amble card",
    backgroundColor: "#00000000",
    transparent: process.platform !== "linux",
    webPreferences: {
      preload: options.preloadPath(),
      additionalArguments: [...options.additionalArguments(), FLOATING_LIVE_CARD_ARGUMENT],
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: false,
      backgroundThrottling: false,
    },
  });
  window.setAlwaysOnTop(true, process.platform === "darwin" ? "floating" : "normal");
  if (process.platform === "darwin") {
    window.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  }
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", (event) => event.preventDefault());
  const reveal = () => {
    if (!window.isDestroyed() && !window.isVisible()) window.showInactive();
  };
  window.once("ready-to-show", reveal);
  window.webContents.once("did-finish-load", () => setTimeout(reveal, 500));
  window.webContents.on("did-fail-load", (_event, code, description, _url, isMainFrame) => {
    if (isMainFrame) log.warn("[floating-live-card] failed to load", { code, description });
  });
  window.webContents.on("render-process-gone", (_event, details) => {
    log.warn("[floating-live-card] renderer gone", { reason: details.reason });
  });
  try {
    await window.loadURL(options.appUrl);
  } catch (error) {
    log.warn("[floating-live-card] load rejected", { error: String(error) });
    if (!window.isDestroyed()) window.destroy();
    throw error;
  }
  return window;
}

export function registerDesktopFloatingLiveCard(options: DesktopFloatingLiveCardOptions): void {
  registerFloatingLiveCard({
    handle: (channel, listener) => ipcMain.handle(channel, listener),
    on: (channel, listener) =>
      ipcMain.on(channel, (event, value) => {
        try {
          listener(event, value);
        } catch (error) {
          log.warn("[floating-live-card] refused a message", { channel, error: String(error) });
        }
      }),
    requireAppRequest: options.requireAppRequest,
    getWindow: (id) => {
      const contents = webContents.fromId(id);
      return contents ? BrowserWindow.fromWebContents(contents) : null;
    },
    createOverlayWindow: (bounds) => createFloatingLiveCardWindow(options, bounds),
    workAreaFor: (window) => {
      const matching = window && !window.isDestroyed() ? window.getBounds() : null;
      const display = matching ? screen.getDisplayMatching(matching) : screen.getPrimaryDisplay();
      return display.workArea;
    },
    isQuitting: options.isQuitting,
  });
}

export type { FloatingCardCorner };
