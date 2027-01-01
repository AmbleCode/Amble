import { BrowserWindow, app } from "electron";
import type { Rect } from "./redact.js";

/** Tells the app renderer to draw only the model picker. */
export const SCREEN_ASK_PICKER_ARGUMENT = "--amble-screen-ask-picker";
/** Wide enough for the two-pane model picker. */
export const PICKER_WIDTH = 820;
export const PICKER_HEIGHT = 560;

export interface PickerHost {
  preloadPath(): string;
  additionalArguments(): string[];
  appUrl: string;
}

/** Centred on the button that asked, above it when there is no room below, inside the overlay. */
export function pickerBounds(overlay: Rect, anchor: Rect): Rect {
  const width = Math.min(PICKER_WIDTH, overlay.width);
  const height = Math.min(PICKER_HEIGHT, overlay.height);
  const within = (value: number, start: number, size: number, length: number) =>
    Math.round(Math.max(start, Math.min(value, start + length - size)));
  const below = overlay.y + anchor.y + anchor.height + 8;
  const fits = below + height <= overlay.y + overlay.height;
  return {
    x: within(overlay.x + anchor.x + anchor.width / 2 - width / 2, overlay.x, width, overlay.width),
    y: within(fits ? below : overlay.y + anchor.y - height - 8, overlay.y, height, overlay.height),
    width,
    height,
  };
}

/**
 * Amble's own model picker, drawn by the app in a window of its own over the capture overlay.
 * It is never given the capture: it is told which models may answer and sends back a choice.
 */
export function createModelPickerWindow(host: PickerHost, overlay: BrowserWindow, anchor: Rect) {
  const bounds = pickerBounds(overlay.getBounds(), anchor);
  const window = new BrowserWindow({
    ...bounds,
    parent: overlay,
    title: "Choose a model",
    show: false,
    frame: false,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    backgroundColor: "#18181b",
    webPreferences: {
      preload: host.preloadPath(),
      additionalArguments: [...host.additionalArguments(), SCREEN_ASK_PICKER_ARGUMENT],
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      devTools: !app.isPackaged,
    },
  });
  window.setAlwaysOnTop(true, "screen-saver");

  async function show(): Promise<void> {
    await window.loadURL(host.appUrl);
    if (window.isDestroyed()) return;
    window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    window.webContents.on("will-navigate", (event) => event.preventDefault());
    // Clicking the overlay, or anything else, puts the picker away.
    window.on("blur", () => {
      if (!window.webContents.isDevToolsOpened()) window.close();
    });
    window.show();
    window.focus();
    // A second time, because Windows can resize a window made for a differently scaled display.
    window.setBounds(bounds);
  }

  return { window, show };
}
