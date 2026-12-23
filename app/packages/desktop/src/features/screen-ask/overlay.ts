import path from "node:path";
import { app, BrowserWindow } from "electron";
import type { Rect } from "./redact.js";
import { unpackedPath } from "./unpacked.js";

/**
 * Amble's own capture layer: one borderless window over the display the pointer is on. It
 * draws the frozen screen, takes the selection and holds the question box.
 */
export function createOverlayWindow({ x, y, width, height }: Rect) {
  const window = new BrowserWindow({
    x,
    y,
    width,
    height,
    title: "Ask Amble",
    show: false,
    frame: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: false,
    roundedCorners: false,
    enableLargerThanScreen: true,
    backgroundColor: "#000000",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      devTools: !app.isPackaged,
    },
  });
  // Above the taskbar and the menu bar, so the whole screen is covered.
  window.setAlwaysOnTop(true, "screen-saver");
  if (process.platform === "darwin") {
    window.setVisibleOnAllWorkspaces(true, {
      visibleOnFullScreen: true,
      skipTransformProcessType: true,
    });
  }

  async function show(): Promise<void> {
    try {
      await window.loadFile(unpackedPath(path.join(__dirname, "ui", "ask.html")));
    } catch (error) {
      // A hidden window that never loaded must not be left to be shown blank.
      window.destroy();
      throw error;
    }
    // Set after load so these replace the app-wide handlers: this window goes nowhere.
    window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    window.webContents.on("will-navigate", (event) => event.preventDefault());
    // A second time, because Windows can resize a window made for a differently scaled display.
    window.setBounds({ x, y, width, height });
    window.show();
    window.focus();
  }

  return { window, show };
}
