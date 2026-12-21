import path from "node:path";
import {
  app,
  BrowserWindow,
  clipboard,
  globalShortcut,
  ipcMain,
  screen,
  shell,
  systemPreferences,
  type IpcMainInvokeEvent,
} from "electron";
import log from "electron-log/main";
import { getDesktopSettingsStore } from "../../settings/desktop-settings-electron.js";
import { desktopHostDistribution } from "../host-presence/mac-app-store/index.js";
import { ActionSchema, type Action } from "./actions.js";
import { loadScreenCapture, type ScreenCapture } from "./capture.js";
import { setScreenAskControl } from "./commands.js";
import { ScreenAskController, type AskState, type Permission } from "./controller.js";
import { localAskHost } from "./daemon.js";
import { createMacGuard, createWindowsGuard, type Guard } from "./guard.js";
import { electronImages } from "./images.js";
import { pickRegion, type RegionDisplay } from "./overlay.js";
import {
  loadNativeSelectionReader,
  readSelection,
  type NativeSelectionReader,
} from "./selection.js";
import type { ScreenAskSettings } from "./settings.js";
import { unpackedPath } from "./unpacked.js";

const PANES: Record<Permission, string> = {
  screen: "x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture",
  accessibility: "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility",
};
/** Time for a hidden window to leave the screen before it is captured. */
const HIDE_DELAY_MS = 250;

export function isScreenAskSupported(): boolean {
  if (process.platform !== "win32" && process.platform !== "darwin") return false;
  return desktopHostDistribution().edition !== "mac-app-store-host" && process.mas !== true;
}

function createGuard(): Guard {
  if (process.platform === "win32") return createWindowsGuard();
  const helper = path.join(process.resourcesPath, "native-screen-guard", "amble-screen-guard");
  return createMacGuard(helper);
}

function missingPermissions(): Permission[] {
  if (process.platform !== "darwin") return [];
  const missing: Permission[] = [];
  if (systemPreferences.getMediaAccessStatus("screen") !== "granted") missing.push("screen");
  if (!systemPreferences.isTrustedAccessibilityClient(false)) missing.push("accessibility");
  return missing;
}

/** The capture library uses physical pixels on Windows and points on macOS. */
function capturePoint(display: RegionDisplay): { x: number; y: number } {
  const centre = {
    x: Math.round(display.x + display.width / 2),
    y: Math.round(display.y + display.height / 2),
  };
  return process.platform === "win32" ? screen.dipToScreenPoint(centre) : centre;
}

export function registerScreenAsk(): () => void {
  if (!isScreenAskSupported()) return () => undefined;
  let askWindow: BrowserWindow | null = null;
  let registered: string | null = null;
  let reader: NativeSelectionReader | null = null;
  let capture: ScreenCapture | null = null;
  const settings = async () => (await getDesktopSettingsStore().get()).screenAsk;
  const alive = () => (askWindow && !askWindow.isDestroyed() ? askWindow : null);

  const controller = new ScreenAskController({
    ownPid: process.pid,
    platform: process.platform,
    settings,
    remember: async (choice) => {
      await getDesktopSettingsStore().patch({ screenAsk: choice });
    },
    missingPermissions,
    guard: createGuard(),
    selection: () => {
      try {
        reader ??= loadNativeSelectionReader();
        return readSelection(reader);
      } catch (error) {
        log.warn("[screen-ask] highlighted text is unavailable", {
          name: error instanceof Error ? error.name : "unknown",
        });
        return null;
      }
    },
    capture: () => (capture ??= loadScreenCapture()),
    pickRegion,
    capturePoint,
    async hideOwnWindows() {
      const visible = BrowserWindow.getAllWindows().filter((window) => window.isVisible());
      for (const window of visible) window.hide();
      if (visible.length) await new Promise((resolve) => setTimeout(resolve, HIDE_DELAY_MS));
      return () => {
        for (const window of visible) if (!window.isDestroyed()) window.showInactive();
        alive()?.show();
      };
    },
    images: electronImages,
    host: localAskHost,
    changed: (state: AskState) => alive()?.webContents.send("lyre:screen-ask:state", state),
  });

  async function showWindow(): Promise<void> {
    const existing = alive();
    if (existing) {
      existing.show();
      existing.focus();
      return;
    }
    const cursor = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
    const window = new BrowserWindow({
      ...askWindowBounds(cursor),
      title: "Ask Amble",
      show: false,
      alwaysOnTop: true,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      autoHideMenuBar: true,
      webPreferences: {
        preload: path.join(__dirname, "preload.js"),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        devTools: !app.isPackaged,
      },
    });
    askWindow = window;
    window.on("closed", () => {
      if (askWindow !== window) return;
      askWindow = null;
      controller.close();
    });
    try {
      await window.loadFile(unpackedPath(path.join(__dirname, "ui", "ask.html")));
    } catch (error) {
      // A hidden window that never loaded would be shown blank by the next shortcut press.
      window.destroy();
      throw error;
    }
    // Set after load so these replace the app-wide handlers: this window goes nowhere.
    window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    window.webContents.on("will-navigate", (event) => event.preventDefault());
    window.show();
    window.focus();
  }

  const trigger = () => {
    // Pressing the shortcut over the ask window starts again from the app behind it.
    const open = alive();
    if (open?.isFocused()) {
      open.close();
      return;
    }
    // A capture or a request in progress keeps its session.
    const { busy } = controller.state();
    if (busy) {
      if (busy === "sending") open?.show();
      return;
    }
    open?.hide();
    void controller.open(showWindow).catch(() => log.warn("[screen-ask] could not open"));
  };

  function apply(next: ScreenAskSettings): void {
    const wanted = next.enabled ? next.shortcut : null;
    if (wanted === registered) return;
    if (registered) globalShortcut.unregister(registered);
    registered = null;
    if (wanted && globalShortcut.register(wanted, trigger)) registered = wanted;
    if (!next.enabled) alive()?.close();
  }

  const trusted = (event: IpcMainInvokeEvent) => {
    const window = alive();
    if (!window || event.sender !== window.webContents) throw new Error("SCREEN_ASK_IPC_DENIED");
    if (event.senderFrame !== window.webContents.mainFrame)
      throw new Error("SCREEN_ASK_IPC_DENIED");
  };

  const act = async (action: Action): Promise<void> => {
    switch (action.type) {
      case "use-text":
        return controller.useText();
      case "region":
        return controller.pickRegion();
      case "windows":
        return controller.listWindows();
      case "window":
        return controller.pickWindow(action.id);
      case "black-out":
        return controller.blackOut(action.rect);
      case "remove":
        return controller.remove();
      case "send":
        return controller.send(action);
      case "copy": {
        const { answer } = controller.state();
        if (answer) clipboard.writeText(answer);
        return;
      }
      case "open-permission":
        await shell.openExternal(PANES[action.permission]);
        return;
      case "close":
        alive()?.close();
        return;
    }
  };

  ipcMain.handle("lyre:screen-ask:ready", (event) => {
    trusted(event);
    return controller.state();
  });
  ipcMain.handle("lyre:screen-ask:act", async (event, value: unknown) => {
    trusted(event);
    const action = ActionSchema.safeParse(value);
    if (action.success) await act(action.data);
  });

  setScreenAskControl({
    apply,
    status: () => ({ supported: true, registered: registered !== null }),
  });
  void settings()
    .then(apply)
    .catch(() => undefined);

  return () => {
    setScreenAskControl(null);
    if (registered) globalShortcut.unregister(registered);
    registered = null;
    controller.close();
    alive()?.destroy();
    ipcMain.removeHandler("lyre:screen-ask:ready");
    ipcMain.removeHandler("lyre:screen-ask:act");
  };
}

export function askWindowBounds(area: { x: number; y: number; width: number; height: number }) {
  const width = Math.min(560, area.width);
  const height = Math.min(680, area.height);
  return {
    x: Math.round(area.x + (area.width - width) / 2),
    y: Math.round(area.y + (area.height - height) / 2),
    width,
    height,
  };
}
