// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, it, vi } from "vitest";
import { buildApplicationMenuTemplate, reloadActiveBrowserOrWindow } from "./menu.js";

const windows = vi.hoisted(() => {
  class Window {
    static focused: Window | null = null;
    constructor(
      public webContents: {
        isDevToolsOpened(): boolean;
        openDevTools(options: { mode: "detach" }): void;
        closeDevTools(): void;
      },
    ) {}
    static getFocusedWindow() {
      return Window.focused;
    }
  }
  return { Window };
});
vi.mock("electron", () => ({
  app: { name: "Amble" },
  BrowserWindow: windows.Window,
  ipcMain: { handle: vi.fn() },
  Menu: { buildFromTemplate: vi.fn(), setApplicationMenu: vi.fn() },
}));

it.runIf(process.platform !== "darwin")("keeps the Window > Close action without Ctrl+W", () => {
  const template = buildApplicationMenuTemplate({ onNewWindow: () => {} }, false);
  const windowMenu = template.find((item) => item.label === "Window");
  const closeItem = windowMenu?.submenu?.find((item) => item.role === "close");

  expect(closeItem).toMatchObject({ role: "close", accelerator: "", registerAccelerator: false });
});

class FakeWebContents {
  public readonly reloads: string[] = [];

  public constructor(public readonly id: number) {}

  public isLoadingMainFrame(): boolean {
    return false;
  }

  public stop(): void {
    this.reloads.push("stop");
  }

  public reload(): void {
    this.reloads.push("reload");
  }

  public reloadIgnoringCache(): void {
    this.reloads.push("force-reload");
  }
}

class BrowserReloads {
  public readonly firstWindow = { webContents: new FakeWebContents(101) };
  public readonly secondWindow = { webContents: new FakeWebContents(202) };
  public readonly firstBrowser = new FakeWebContents(11);
  public readonly secondBrowser = new FakeWebContents(22);
  public readonly resolvedHostWindowIds: number[] = [];

  public activeBrowserForHostWindow(hostWebContentsId: number): FakeWebContents | null {
    this.resolvedHostWindowIds.push(hostWebContentsId);
    return hostWebContentsId === 101 ? this.firstBrowser : this.secondBrowser;
  }
}

describe("reloadActiveBrowserOrWindow", () => {
  it("reloads only the active browser belonging to the supplied window", () => {
    const browserReloads = new BrowserReloads();

    reloadActiveBrowserOrWindow({
      win: browserReloads.firstWindow,
      getActiveBrowserContentsForHostWindow:
        browserReloads.activeBrowserForHostWindow.bind(browserReloads),
    });

    expect(browserReloads.resolvedHostWindowIds).toEqual([101]);
    expect(browserReloads.firstBrowser.reloads).toEqual(["reload"]);
    expect(browserReloads.secondBrowser.reloads).toEqual([]);
    expect(browserReloads.firstWindow.webContents.reloads).toEqual([]);
  });

  it("force reloads only the active browser belonging to the supplied window", () => {
    const browserReloads = new BrowserReloads();

    reloadActiveBrowserOrWindow({
      win: browserReloads.secondWindow,
      getActiveBrowserContentsForHostWindow:
        browserReloads.activeBrowserForHostWindow.bind(browserReloads),
      ignoreCache: true,
    });

    expect(browserReloads.resolvedHostWindowIds).toEqual([202]);
    expect(browserReloads.firstBrowser.reloads).toEqual([]);
    expect(browserReloads.secondBrowser.reloads).toEqual(["force-reload"]);
    expect(browserReloads.secondWindow.webContents.reloads).toEqual([]);
  });
});

describe("main app Developer Tools", () => {
  it.each([
    { platform: "win32", accelerator: "Control+Shift+I" },
    { platform: "linux", accelerator: "Control+Shift+I" },
    { platform: "darwin", accelerator: "Alt+Command+I" },
  ] as const)("targets the supplied host window on $platform", ({ platform, accelerator }) => {
    const currentMain = {
      isDevToolsOpened: vi.fn(() => false),
      openDevTools: vi.fn(),
      closeDevTools: vi.fn(),
    };
    const otherMain = {
      isDevToolsOpened: vi.fn(() => false),
      openDevTools: vi.fn(),
      closeDevTools: vi.fn(),
    };
    const host = new windows.Window(currentMain);
    windows.Window.focused = new windows.Window(otherMain);
    const template = buildApplicationMenuTemplate(
      { onNewWindow: vi.fn(), isTrustedRequest: () => true },
      false,
      platform,
    );
    const view = template.find((item) => item.label === "View");
    const items = view?.submenu as Electron.MenuItemConstructorOptions[];
    const inspector = items.find((item) => item.id === "amble-main-devtools");
    expect(inspector?.accelerator).toBe(accelerator);
    expect(inspector?.click).toBeTypeOf("function");
    inspector?.click?.(
      {} as Electron.MenuItem,
      host as unknown as Electron.BaseWindow,
      {} as Electron.KeyboardEvent,
    );
    expect(currentMain.openDevTools).toHaveBeenCalledExactlyOnceWith({ mode: "detach" });
    expect(otherMain.openDevTools).not.toHaveBeenCalled();
    currentMain.isDevToolsOpened.mockReturnValue(true);
    inspector?.click?.(
      {} as Electron.MenuItem,
      host as unknown as Electron.BaseWindow,
      {} as Electron.KeyboardEvent,
    );
    expect(currentMain.closeDevTools).toHaveBeenCalledTimes(1);
    expect(otherMain.closeDevTools).not.toHaveBeenCalled();
    windows.Window.focused = null;
  });
});

describe("Ctrl+R reservation in Reload menu item", () => {
  it("omits CmdOrCtrl+R accelerator on non-Mac only while reserveCtrlR is true", () => {
    for (const platform of ["win32", "linux"] as const) {
      const unreserved = buildApplicationMenuTemplate(
        { onNewWindow: vi.fn(), isTrustedRequest: () => true },
        false,
        platform,
        false,
      );
      const reserved = buildApplicationMenuTemplate(
        { onNewWindow: vi.fn(), isTrustedRequest: () => true },
        false,
        platform,
        true,
      );
      const unreservedReload = (
        unreserved.find((item) => item.label === "View")?.submenu as
          | Electron.MenuItemConstructorOptions[]
          | undefined
      )?.find((item) => item.label === "Reload");
      const reservedReload = (
        reserved.find((item) => item.label === "View")?.submenu as
          | Electron.MenuItemConstructorOptions[]
          | undefined
      )?.find((item) => item.label === "Reload");
      expect(unreservedReload?.accelerator).toBe("CmdOrCtrl+R");
      expect(reservedReload?.accelerator).toBeUndefined();
    }

    const macReserved = buildApplicationMenuTemplate(
      { onNewWindow: vi.fn(), isTrustedRequest: () => true },
      false,
      "darwin",
      true,
    );
    const macReload = (
      macReserved.find((item) => item.label === "View")?.submenu as
        | Electron.MenuItemConstructorOptions[]
        | undefined
    )?.find((item) => item.label === "Reload");
    expect(macReload?.accelerator).toBe("CmdOrCtrl+R");
  });
});
