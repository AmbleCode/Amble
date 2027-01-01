import path from "node:path";
import {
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
import { ActionSchema, PickerActionSchema, type Action } from "./actions.js";
import { loadScreenCapture, type ScreenCapture } from "./capture.js";
import { createChatWindow } from "./chat-window.js";
import { setScreenAskControl, type ScreenPicture } from "./commands.js";
import { ScreenAskController, type AskState, type Display, type Permission } from "./controller.js";
import { localAskHost } from "./daemon.js";
import { createMacGuard, createWindowsGuard, type Guard } from "./guard.js";
import { electronImages } from "./images.js";
import { createModelPickerWindow, type PickerHost } from "./model-picker-window.js";
import { createOverlayWindow } from "./overlay.js";
import {
  loadNativeSelectionReader,
  readSelection,
  type NativeSelectionReader,
} from "./selection.js";
import type { ScreenAskSettings } from "./settings.js";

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
function capturePoint(display: Display): { x: number; y: number } {
  const centre = {
    x: Math.round(display.x + display.width / 2),
    y: Math.round(display.y + display.height / 2),
  };
  return process.platform === "win32" ? screen.dipToScreenPoint(centre) : centre;
}

function cursorDisplay(): Display {
  const point = screen.getCursorScreenPoint();
  const { bounds } = screen.getDisplayNearestPoint(point);
  return { ...bounds, cursor: { x: point.x - bounds.x, y: point.y - bounds.y } };
}

export function registerScreenAsk(picker: PickerHost): () => void {
  if (!isScreenAskSupported()) return () => undefined;
  let askWindow: BrowserWindow | null = null;
  let registered: string | null = null;
  let pickerWindow: BrowserWindow | null = null;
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
    display: cursorDisplay,
    capturePoint,
    async hideOwnWindows() {
      const visible = BrowserWindow.getAllWindows().filter((window) => window.isVisible());
      for (const window of visible) window.hide();
      if (visible.length) await new Promise((resolve) => setTimeout(resolve, HIDE_DELAY_MS));
      return () => {
        for (const window of visible) if (!window.isDestroyed()) window.showInactive();
      };
    },
    images: electronImages,
    host: localAskHost,
    changed: (state: AskState) => {
      alive()?.webContents.send("lyre:screen-ask:state", state);
      openPicker()?.webContents.send("lyre:screen-ask:picker:state", pickerState());
    },
  });

  function openPicker(): BrowserWindow | null {
    return pickerWindow && !pickerWindow.isDestroyed() ? pickerWindow : null;
  }

  function closePicker(): void {
    const open = openPicker();
    pickerWindow = null;
    open?.destroy();
  }

  /** What the picker window is told: the choices and nothing that was captured. */
  function pickerState() {
    const { targets, provider, model, thinkingOptionId, effort } = controller.state();
    return { targets, provider, model, thinkingOptionId, effort };
  }

  async function pickModel(anchor: { x: number; y: number; width: number; height: number }) {
    const overlay = alive();
    const { targets, modelsLoading } = controller.state();
    if (!overlay || modelsLoading) return;
    if (!targets.length) return controller.reloadModels();
    closePicker();
    const { window, show } = createModelPickerWindow(picker, overlay, anchor);
    pickerWindow = window;
    window.on("closed", () => {
      if (pickerWindow !== window) return;
      pickerWindow = null;
      alive()?.focus();
    });
    try {
      await show();
    } catch {
      log.warn("[screen-ask] could not open the model picker");
      closePicker();
    }
  }

  async function showOverlay(display: Display): Promise<void> {
    closePicker();
    alive()?.destroy();
    const { window, show } = createOverlayWindow(display);
    askWindow = window;
    window.on("closed", () => {
      if (askWindow !== window) return;
      askWindow = null;
      closePicker();
      controller.close();
      settle(null);
    });
    await show();
  }

  // Set while the chat draft waits for a picture.
  let awaiting: ((picture: ScreenPicture | null) => void) | null = null;
  const settle = (picture: ScreenPicture | null) => {
    const resolve = awaiting;
    awaiting = null;
    resolve?.(picture);
  };

  /** The composer's Screenshot button. Nothing leaves the overlay without the person's click. */
  async function snapshot(): Promise<ScreenPicture | null> {
    // An open ask keeps its session, and one picture is taken at a time.
    if (awaiting || alive() || controller.state().busy) return null;
    const asker = BrowserWindow.getFocusedWindow();
    const picture = new Promise<ScreenPicture | null>((resolve) => {
      awaiting = resolve;
    });
    void controller.open(showOverlay, "attach").catch(() => {
      log.warn("[screen-ask] could not open");
      alive()?.destroy();
      settle(null);
    });
    const taken = await picture;
    if (asker && !asker.isDestroyed()) asker.focus();
    return taken;
  }

  const trigger = () => {
    // The shortcut over the overlay closes it; from the chat window it starts a new ask.
    const open = alive();
    if (open?.isFocused() && !controller.chatting()) {
      open.close();
      return;
    }
    // A request in progress keeps its session.
    const { busy } = controller.state();
    if (busy) {
      if (busy === "sending") open?.show();
      return;
    }
    // Gone before the screen is read, so it is not in the picture.
    closePicker();
    askWindow = null;
    settle(null);
    open?.destroy();
    void controller.open(showOverlay).catch(() => log.warn("[screen-ask] could not open"));
  };

  /** After Send, the overlay gives way to a small window that stays on top. */
  async function openChat(): Promise<void> {
    const overlay = alive();
    if (!overlay) return;
    const { window, show } = createChatWindow(overlay.getBounds());
    // Before loading: the page asks for its state as soon as it runs.
    askWindow = window;
    window.on("closed", () => {
      if (askWindow !== window) return;
      askWindow = null;
      controller.close();
    });
    try {
      await show();
    } catch {
      // Closed or replaced while loading: the overlay must not stay on the screen.
      if (askWindow !== window) return overlay.destroy();
      log.warn("[screen-ask] could not open the chat window");
      // The answer still arrives in the overlay. Restored first, so that destroying the
      // failed window does not close the session.
      askWindow = overlay;
      window.destroy();
      overlay.webContents.send("lyre:screen-ask:state", controller.state());
      return;
    }
    closePicker();
    overlay.destroy();
    controller.keepChat();
  }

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
        return controller.selectRegion(action.rect);
      case "window":
        return controller.pickWindow(action.id);
      case "black-out":
        return controller.blackOut(action.rect);
      case "remove":
        return controller.remove();
      case "pick-model":
        return pickModel(action.anchor);
      case "attach": {
        const picture = controller.takePicture();
        if (!picture) return;
        settle(picture);
        alive()?.close();
        return;
      }
      case "send": {
        const sent = controller.send(action);
        if (controller.state().busy === "sending") await openChat();
        return sent;
      }
      case "follow-up":
        return controller.followUp(action.question);
      case "copy": {
        const { turns, answer: latest } = controller.state();
        const answer = action.turn === undefined ? latest : turns[action.turn]?.answer;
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

  const trustedPicker = (event: IpcMainInvokeEvent) => {
    const window = openPicker();
    if (!window || event.sender !== window.webContents) throw new Error("SCREEN_ASK_IPC_DENIED");
    if (event.senderFrame !== window.webContents.mainFrame)
      throw new Error("SCREEN_ASK_IPC_DENIED");
    return window;
  };
  ipcMain.handle("lyre:screen-ask:picker:ready", (event) => {
    trustedPicker(event);
    return pickerState();
  });
  ipcMain.handle("lyre:screen-ask:picker:act", async (event, value: unknown) => {
    const window = trustedPicker(event);
    const action = PickerActionSchema.safeParse(value);
    if (!action.success) return;
    if (action.data.type === "done") return closePicker();
    const { type: _type, ...choice } = action.data;
    // A pick the host does not offer leaves the window open on the old choice.
    if (!(await controller.chooseModel(choice))) window.webContents.reload();
  });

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
    status: () => ({ supported: true, registered: registered !== null, snapshot: true }),
    snapshot,
  });
  void settings()
    .then(apply)
    .catch(() => undefined);

  return () => {
    setScreenAskControl(null);
    if (registered) globalShortcut.unregister(registered);
    registered = null;
    controller.close();
    closePicker();
    alive()?.destroy();
    ipcMain.removeHandler("lyre:screen-ask:picker:ready");
    ipcMain.removeHandler("lyre:screen-ask:picker:act");
    settle(null);
    ipcMain.removeHandler("lyre:screen-ask:ready");
    ipcMain.removeHandler("lyre:screen-ask:act");
  };
}
