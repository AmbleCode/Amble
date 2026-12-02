import { BrowserWindow, ipcMain, screen, webContents } from "electron";
import log from "electron-log/main";
import type { IpcMainEvent, IpcMainInvokeEvent } from "electron";
import { registerPetOverlay } from "./index.js";

export interface DesktopPetOverlayOptions {
  preloadPath: () => string;
  additionalArguments: () => string[];
  appUrl: string;
  requireAppRequest: (event: IpcMainInvokeEvent | IpcMainEvent) => void;
  isQuitting: () => boolean;
}

// The pop-out pet: a transparent, always-on-top window that never takes focus, so it cannot steal
// the app's window switching. It loads the same renderer, which draws only the pet when it sees
// the overlay argument. Its position and every message to it are validated in features/pet-overlay.
async function createPetOverlayWindow(
  options: DesktopPetOverlayOptions,
  bounds: { x: number; y: number; width: number; height: number },
): Promise<BrowserWindow> {
  const overlayWindow = new BrowserWindow({
    ...bounds,
    show: false,
    transparent: true,
    backgroundColor: "#00000000",
    frame: false,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: false,
    focusable: false,
    alwaysOnTop: true,
    webPreferences: {
      preload: options.preloadPath(),
      additionalArguments: [...options.additionalArguments(), "--amble-pet-overlay"],
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: false,
      backgroundThrottling: false,
    },
  });
  // "floating" is the macOS panel level; elsewhere it sits under many full-screen and topmost
  // windows, so use the highest level.
  overlayWindow.setAlwaysOnTop(true, process.platform === "darwin" ? "floating" : "screen-saver");
  if (process.platform === "darwin") {
    overlayWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  }
  // Start click-through so a blank or dead overlay can never swallow desktop clicks; the page
  // re-arms it over the pet's own pixels. Linux cannot forward moves, so it stays solid there.
  if (process.platform !== "linux") overlayWindow.setIgnoreMouseEvents(true, { forward: true });
  overlayWindow.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  overlayWindow.webContents.on("will-navigate", (event) => event.preventDefault());
  // `ready-to-show` waits for a first paint, and this page paints nothing (transparent, no pet
  // until the app window sends one), so it may never fire. Reveal on load as a fallback.
  const reveal = () => {
    if (!overlayWindow.isDestroyed() && !overlayWindow.isVisible()) overlayWindow.showInactive();
  };
  overlayWindow.once("ready-to-show", reveal);
  overlayWindow.webContents.once("did-finish-load", () => setTimeout(reveal, 500));
  overlayWindow.webContents.on("did-fail-load", (_event, code, description, _url, isMainFrame) => {
    if (isMainFrame) log.warn("[pet-overlay] failed to load", { code, description });
  });
  overlayWindow.webContents.on("render-process-gone", (_event, details) => {
    log.warn("[pet-overlay] renderer gone", { reason: details.reason });
  });
  try {
    await overlayWindow.loadURL(options.appUrl);
  } catch (error) {
    log.warn("[pet-overlay] load rejected", { error: String(error) });
    if (!overlayWindow.isDestroyed()) overlayWindow.destroy();
    throw error;
  }
  return overlayWindow;
}

export function registerDesktopPetOverlay(options: DesktopPetOverlayOptions): void {
  registerPetOverlay({
    handle: (channel, listener) => ipcMain.handle(channel, listener),
    on: (channel, listener) =>
      ipcMain.on(channel, (event, value) => {
        // A refused sender is dropped quietly; an exception here would raise a main-process error.
        try {
          listener(event, value);
        } catch (error) {
          log.warn("[pet-overlay] refused a message", { channel, error: String(error) });
        }
      }),
    requireAppRequest: options.requireAppRequest,
    getWindow: (id) => {
      const contents = webContents.fromId(id);
      return contents ? BrowserWindow.fromWebContents(contents) : null;
    },
    createOverlayWindow: (bounds) => createPetOverlayWindow(options, bounds),
    displays: () => screen.getAllDisplays(),
    isQuitting: options.isQuitting,
  });
}
