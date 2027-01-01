import path from "node:path";
import { app, BrowserWindow, screen } from "electron";
import type { Rect } from "./redact.js";
import { unpackedPath } from "./unpacked.js";
import { interfaceScale } from "../../settings/interface-zoom.js";

export const CHAT_WIDTH = 420;
export const CHAT_HEIGHT = 520;
const CHAT_MARGIN = 24;

/** The bottom right of the work area of the display the question was asked on. */
export function chatBounds(workArea: Rect, scale = 1): Rect {
  const width = Math.min(Math.round(CHAT_WIDTH * scale), workArea.width);
  const height = Math.min(Math.round(CHAT_HEIGHT * scale), workArea.height);
  return {
    x: workArea.x + Math.max(0, workArea.width - width - CHAT_MARGIN),
    y: workArea.y + Math.max(0, workArea.height - height - CHAT_MARGIN),
    width,
    height,
  };
}

/**
 * The small window a sent question moves to. It stays on top while the person works in other
 * apps, and unlike Quick Ask it does not hide on blur. It captures nothing.
 */
export function createChatWindow(askedOn: Rect) {
  const scale = interfaceScale();
  const bounds = chatBounds(screen.getDisplayMatching(askedOn).workArea, scale);
  const window = new BrowserWindow({
    ...bounds,
    minWidth: Math.min(Math.round(320 * scale), bounds.width),
    minHeight: Math.min(Math.round(280 * scale), bounds.height),
    title: "Ask Amble",
    show: false,
    frame: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      devTools: !app.isPackaged,
    },
  });
  window.setAlwaysOnTop(true, "floating");
  // Follows the person across spaces and over full-screen apps, where the system allows it.
  if (process.platform !== "win32") {
    window.setVisibleOnAllWorkspaces(true, {
      visibleOnFullScreen: true,
      skipTransformProcessType: true,
    });
  }

  async function show(): Promise<void> {
    // The caller destroys a window that failed, after it has put the overlay back.
    await window.loadFile(unpackedPath(path.join(__dirname, "ui", "chat.html")));
    window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    window.webContents.on("will-navigate", (event) => event.preventDefault());
    window.show();
    window.focus();
  }

  return { window, show };
}
