// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { app, Menu, BrowserWindow, ipcMain } from "electron";
import { DESKTOP_DISPLAY_NAME } from "../product-identity.js";
import { getActivePaseoBrowserWebContentsForHostWindow } from "./browser-access/browser-webviews/index.js";
import { getDesktopSettingsStore } from "../settings/desktop-settings-electron.js";
import {
  INTERFACE_ZOOM_RESET_LEVEL,
  noteInterfaceZoom,
  stepInterfaceZoom,
  type InterfaceZoomDirection,
} from "../settings/interface-zoom.js";

interface ShowContextMenuInput {
  kind?: "terminal";
  hasSelection?: boolean;
}

interface ApplicationMenuOptions {
  onNewWindow: () => void;
  isTrustedRequest: (event: Electron.IpcMainInvokeEvent) => boolean;
}

function withBrowserWindow(
  callback: (win: BrowserWindow) => void,
): (_item: Electron.MenuItem, baseWin: Electron.BaseWindow | undefined) => void {
  return (_item, baseWin) => {
    const win = baseWin instanceof BrowserWindow ? baseWin : BrowserWindow.getFocusedWindow();
    if (win) callback(win);
  };
}

interface ReloadableWebContents {
  isLoadingMainFrame(): boolean;
  stop(): void;
  reload(): void;
  reloadIgnoringCache(): void;
}

interface ReloadableWindow {
  webContents: ReloadableWebContents & { id: number };
}

interface ReloadActiveBrowserOrWindowInput {
  win: ReloadableWindow;
  getActiveBrowserContentsForHostWindow: (
    hostWebContentsId: number,
  ) => ReloadableWebContents | null;
  ignoreCache?: boolean;
}

export function reloadActiveBrowserOrWindow({
  win,
  getActiveBrowserContentsForHostWindow,
  ignoreCache = false,
}: ReloadActiveBrowserOrWindowInput): void {
  const browserContents = getActiveBrowserContentsForHostWindow(win.webContents.id);
  if (browserContents) {
    if (ignoreCache) {
      browserContents.reloadIgnoringCache();
      return;
    }
    if (browserContents.isLoadingMainFrame()) {
      browserContents.stop();
      return;
    }
    browserContents.reload();
    return;
  }

  if (ignoreCache) {
    win.webContents.reloadIgnoringCache();
    return;
  }
  win.webContents.reload();
}

function applyHostInterfaceZoomFactor(win: BrowserWindow, level: number): void {
  if (win.isDestroyed() || win.webContents.isDestroyed()) {
    return;
  }
  win.webContents.setZoomFactor(level / 100);
  noteInterfaceZoom(level);
}

async function syncHostInterfaceZoom(win: BrowserWindow): Promise<void> {
  const { interfaceZoom } = await getDesktopSettingsStore().get();
  applyHostInterfaceZoomFactor(win, interfaceZoom);
}

async function stepHostInterfaceZoom(
  win: BrowserWindow,
  direction: InterfaceZoomDirection,
): Promise<void> {
  const store = getDesktopSettingsStore();
  const { interfaceZoom } = await store.get();
  const next = stepInterfaceZoom(interfaceZoom, direction);
  if (next === interfaceZoom) {
    return;
  }
  await store.patch({ interfaceZoom: next });
  applyHostInterfaceZoomFactor(win, next);
}

async function resetHostInterfaceZoom(win: BrowserWindow): Promise<void> {
  const store = getDesktopSettingsStore();
  await store.patch({ interfaceZoom: INTERFACE_ZOOM_RESET_LEVEL });
  applyHostInterfaceZoomFactor(win, INTERFACE_ZOOM_RESET_LEVEL);
}

export function buildApplicationMenuTemplate(
  options: ApplicationMenuOptions,
  capturing: boolean,
  platform = process.platform,
  reserveCtrlR = false,
): Electron.MenuItemConstructorOptions[] {
  const isMac = platform === "darwin";
  const zoomEnabled = !capturing;
  const closeWindowItem: Electron.MenuItemConstructorOptions = { role: "close" };
  if (!isMac) {
    // Electron's Close role defaults to Ctrl+W, which Paseo uses to close tabs.
    closeWindowItem.accelerator = "";
    closeWindowItem.registerAccelerator = false;
  }

  return [
    ...(isMac
      ? [
          {
            label: DESKTOP_DISPLAY_NAME,
            submenu: [
              { role: "about" as const, label: `About ${DESKTOP_DISPLAY_NAME}` },
              { type: "separator" as const },
              { role: "services" as const },
              { type: "separator" as const },
              { role: "hide" as const, label: `Hide ${DESKTOP_DISPLAY_NAME}` },
              { role: "hideOthers" as const },
              { role: "unhide" as const },
              { type: "separator" as const },
              { role: "quit" as const, label: `Quit ${DESKTOP_DISPLAY_NAME}` },
            ],
          },
        ]
      : []),
    {
      label: "File",
      submenu: [
        {
          label: "New Window",
          accelerator: "CmdOrCtrl+Shift+N",
          click: () => {
            options.onNewWindow();
          },
        },
        ...(!isMac
          ? [{ type: "separator" as const }, { label: "Quit Amble", role: "quit" as const }]
          : []),
      ],
    },
    {
      label: "Edit",
      submenu: [
        { role: "undo" },
        { role: "redo" },
        { type: "separator" },
        { role: "cut" },
        { role: "copy" },
        { role: "paste" },
        { role: "selectAll" },
      ],
    },
    {
      label: "View",
      submenu: [
        {
          label: "Zoom In",
          accelerator: "CmdOrCtrl+=",
          enabled: zoomEnabled,
          click: withBrowserWindow((win) => {
            void stepHostInterfaceZoom(win, 1);
          }),
        },
        {
          label: "Zoom Out",
          accelerator: "CmdOrCtrl+-",
          enabled: zoomEnabled,
          click: withBrowserWindow((win) => {
            void stepHostInterfaceZoom(win, -1);
          }),
        },
        {
          label: "Actual Size",
          accelerator: "CmdOrCtrl+0",
          enabled: zoomEnabled,
          click: withBrowserWindow((win) => {
            void resetHostInterfaceZoom(win);
          }),
        },
        { type: "separator" },
        {
          label: "Reload",
          ...(!isMac && reserveCtrlR ? {} : { accelerator: "CmdOrCtrl+R" }),
          click: withBrowserWindow((win) => {
            reloadActiveBrowserOrWindow({
              win,
              getActiveBrowserContentsForHostWindow: getActivePaseoBrowserWebContentsForHostWindow,
            });
          }),
        },
        {
          label: "Force Reload",
          accelerator: "CmdOrCtrl+Shift+R",
          click: withBrowserWindow((win) => {
            reloadActiveBrowserOrWindow({
              win,
              getActiveBrowserContentsForHostWindow: getActivePaseoBrowserWebContentsForHostWindow,
              ignoreCache: true,
            });
          }),
        },
        {
          id: "amble-main-devtools",
          label: "Amble Developer Tools",
          accelerator: isMac ? "Alt+Command+I" : "Control+Shift+I",
          click: withBrowserWindow((win) => {
            const contents = win.webContents;
            if (contents.isDevToolsOpened()) contents.closeDevTools();
            else contents.openDevTools({ mode: "detach" });
          }),
        },
        { type: "separator" },
        { role: "togglefullscreen" },
      ],
    },
    {
      label: "Window",
      submenu: [
        { role: "minimize" },
        { role: "zoom" },
        ...(isMac
          ? [{ type: "separator" as const }, { role: "front" as const }]
          : [closeWindowItem]),
      ],
    },
  ];
}

let applicationMenuOptions: ApplicationMenuOptions | null = null;
let capturingShortcut = false;
let reserveCtrlR = false;

function rebuildApplicationMenu(): void {
  if (!applicationMenuOptions) return;
  const menu = Menu.buildFromTemplate(
    buildApplicationMenuTemplate(
      applicationMenuOptions,
      capturingShortcut,
      process.platform,
      reserveCtrlR,
    ),
  );
  Menu.setApplicationMenu(menu);
}

export function setupApplicationMenu(options: ApplicationMenuOptions): void {
  applicationMenuOptions = options;
  rebuildApplicationMenu();

  ipcMain.handle("paseo:menu:showContextMenu", (event, input?: ShowContextMenuInput) => {
    if (!options.isTrustedRequest(event)) throw new Error("PREVIEW_IPC_DENIED");
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win) {
      return;
    }

    if (input?.kind !== "terminal") {
      return;
    }

    const contextMenu = Menu.buildFromTemplate([
      {
        label: "Copy",
        role: "copy",
        enabled: input.hasSelection === true,
      },
      {
        label: "Paste",
        role: "paste",
      },
      {
        type: "separator",
      },
      {
        label: "Select All",
        role: "selectAll",
      },
    ]);

    contextMenu.popup({ window: win });
  });

  // Disable the zoom accelerators while capturing a shortcut so combos like
  // Cmd+- / Cmd+= reach the renderer instead of zooming the window.
  ipcMain.handle("paseo:menu:set-capturing-shortcut", (event, capturing?: boolean) => {
    if (!options.isTrustedRequest(event)) throw new Error("PREVIEW_IPC_DENIED");
    capturingShortcut = capturing === true;
    rebuildApplicationMenu();
  });

  ipcMain.handle("paseo:menu:set-reserve-ctrl-r", (event, reserved?: boolean) => {
    if (!options.isTrustedRequest(event)) throw new Error("PREVIEW_IPC_DENIED");
    const next = reserved === true;
    if (reserveCtrlR === next) return;
    reserveCtrlR = next;
    rebuildApplicationMenu();
  });

  // If the renderer reloads mid-capture (e.g. Cmd+R) the renderer-side effect
  // never gets to send `false`, so reset the flag from the main process when a
  // main window finishes loading. Workspace browser webviews are not
  // BrowserWindows, so they don't trigger this.
  app.on("browser-window-created", (_event, win) => {
    // App preview capture uses its own pixel viewport and CDP input coordinates.
    // Host interface preferences must not resize that offscreen guest's CSS view.
    if (win.webContents.isOffscreen()) return;
    win.webContents.on("did-finish-load", () => {
      void syncHostInterfaceZoom(win);
      if (!capturingShortcut && !reserveCtrlR) return;
      capturingShortcut = false;
      reserveCtrlR = false;
      rebuildApplicationMenu();
    });
  });
}
