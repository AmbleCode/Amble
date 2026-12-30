// The small window the Quick Ask shortcut opens. Window behaviour ported from Hermes Conduit
// Desktop, Copyright (c) 2026 Eric (MIT; see legal/third-party-notices.txt).
import type { BrowserWindow, BrowserWindowConstructorOptions, Rectangle } from "electron";
import { interfaceScale } from "../../../settings/interface-zoom.js";

export const QUICK_ASK_WIDTH = 680;
export const QUICK_ASK_HEIGHT = 128;
export const QUICK_ASK_SHOWN_EVENT = "amble:quick-ask:shown";

/** Centred on the display the pointer is on, a third of the way down. */
export function quickAskBounds(workArea: Rectangle, scale = 1): Rectangle {
  const width = Math.min(Math.round(QUICK_ASK_WIDTH * scale), workArea.width);
  return {
    x: Math.round(workArea.x + (workArea.width - width) / 2),
    y: Math.round(workArea.y + workArea.height / 3),
    width,
    height: Math.min(Math.round(QUICK_ASK_HEIGHT * scale), workArea.height),
  };
}

export interface QuickAskWindowDependencies {
  create(options: BrowserWindowConstructorOptions): BrowserWindow;
  load(window: BrowserWindow): Promise<unknown>;
  pointerWorkArea(): Rectangle;
  onLoadError(error: unknown): void;
  preloadPath: string;
  additionalArguments: string[];
  platform?: NodeJS.Platform;
}

export function createQuickAskWindow(input: QuickAskWindowDependencies) {
  let window: BrowserWindow | null = null;
  const alive = () => (window && !window.isDestroyed() ? window : null);

  function ensure(): BrowserWindow {
    const existing = alive();
    if (existing) return existing;
    const created = input.create({
      width: Math.round(QUICK_ASK_WIDTH * interfaceScale()),
      height: Math.round(QUICK_ASK_HEIGHT * interfaceScale()),
      show: false,
      frame: false,
      resizable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      title: "Quick Ask",
      backgroundColor: "#00000000",
      transparent: (input.platform ?? process.platform) !== "linux",
      webPreferences: {
        preload: input.preloadPath,
        additionalArguments: input.additionalArguments,
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
      },
    });
    created.setAlwaysOnTop(true, "floating");
    created.on("blur", () => {
      if (!created.webContents.isDevToolsOpened()) created.hide();
    });
    created.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    created.webContents.on("will-navigate", (event) => event.preventDefault());
    window = created;
    void input.load(created).catch((error) => {
      input.onLoadError(error);
      if (!created.isDestroyed()) created.destroy();
    });
    return created;
  }

  const present = (payload?: { botTitle?: string }): void => {
    const target = ensure();
    target.setBounds(quickAskBounds(input.pointerWorkArea(), interfaceScale()));
    target.show();
    target.focus();
    target.webContents.send(QUICK_ASK_SHOWN_EVENT, payload ?? {});
  };

  return {
    /** Shows it, or hides it when it is already in front. */
    toggle(): void {
      const target = ensure();
      if (target.isVisible() && target.isFocused()) {
        target.hide();
        return;
      }
      present();
    },
    /** Opens it for a targeted pet question, carrying the Bot name for the window. */
    show(payload?: { botTitle?: string }): void {
      present(payload);
    },
    hide: () => alive()?.hide(),
    owns: (webContentsId: number) => alive()?.webContents.id === webContentsId,
    destroy(): void {
      alive()?.destroy();
      window = null;
    },
  };
}
