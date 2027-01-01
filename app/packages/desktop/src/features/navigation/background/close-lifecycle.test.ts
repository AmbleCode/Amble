import { afterEach, describe, expect, it, vi } from "vitest";

const app = vi.hoisted(() => ({ quit: vi.fn(), on: vi.fn(), focus: vi.fn() }));
vi.mock("electron", () => ({
  app,
  BrowserWindow: vi.fn(),
  globalShortcut: { register: () => true, unregister: () => {} },
  ipcMain: { handle: () => {} },
  Menu: { buildFromTemplate: (template: unknown) => template },
  nativeImage: { createFromPath: () => ({ resize: () => ({}) }) },
  screen: {},
  Tray: class {
    setToolTip() {}
    setContextMenu() {}
    on() {}
    destroy() {}
  },
}));

const { createDesktopBackground } = await import("./index.js");
const realPlatform = process.platform;

function fakeWindow(state: { visible: boolean; minimized?: boolean }) {
  let onClose = (_event: { preventDefault(): void }) => {};
  const window = {
    isVisible: () => state.visible,
    isMinimized: () => state.minimized === true,
    isFullScreen: () => false,
    hide: vi.fn(() => {
      state.visible = false;
    }),
    on: (_name: string, listener: typeof onClose) => {
      onClose = listener;
    },
    /** True when the window was allowed to close. */
    requestClose() {
      const event = { preventDefault: vi.fn() };
      onClose(event);
      return event.preventDefault.mock.calls.length === 0;
    },
  };
  return window;
}

async function start(keepRunningWhenClosed: boolean, platform: NodeJS.Platform = "win32") {
  Object.defineProperty(process, "platform", { value: platform });
  const windows: ReturnType<typeof fakeWindow>[] = [];
  const focusMainWindow = vi.fn(async () => {});
  let quitting = false;
  const background = createDesktopBackground({
    settingsStore: {
      get: async () => ({ background: { keepRunningWhenClosed, quickAskShortcut: null } }),
      patch: vi.fn(),
      subscribe: () => () => {},
    } as never,
    requireAppRequest: () => {},
    isQuitting: () => quitting,
    mainWindows: () => windows as never,
    focusMainWindow,
    iconPath: async () => "icon.png",
    preloadPath: "preload.js",
    additionalArguments: [],
    appUrl: "paseo://app/",
    warn: () => {},
  });
  await background.start();
  const open = (state: { visible: boolean; minimized?: boolean }) => {
    const window = fakeWindow(state);
    windows.push(window);
    background.attachMainWindow(window as never);
    return window;
  };
  return {
    background,
    open,
    focusMainWindow,
    quit: () => {
      quitting = true;
    },
  };
}

afterEach(() => {
  Object.defineProperty(process, "platform", { value: realPlatform });
  app.quit.mockClear();
});

describe("closing the last window", () => {
  it("hides it while set to keep running, and lets Quit close it", async () => {
    const desktop = await start(true);
    const window = desktop.open({ visible: true });
    expect(window.requestClose()).toBe(false);
    expect(window.hide).toHaveBeenCalledOnce();
    expect(app.quit).not.toHaveBeenCalled();
    desktop.quit();
    expect(window.requestClose()).toBe(true);
    expect(desktop.background.quitsWhenAllClosed()).toBe(false);
  });

  it("closes it when set not to keep running, which also quits on a Mac", async () => {
    const desktop = await start(false, "darwin");
    expect(desktop.open({ visible: true }).requestClose()).toBe(true);
    expect(desktop.background.quitsWhenAllClosed()).toBe(true);
  });

  it("quits when the installer asks a window already in the tray to close", async () => {
    const desktop = await start(true);
    const window = desktop.open({ visible: true });
    window.requestClose();
    expect(window.requestClose()).toBe(false);
    expect(app.quit).toHaveBeenCalledOnce();
  });

  it("does not take a minimized window for one in the tray", async () => {
    const desktop = await start(true);
    expect(desktop.open({ visible: false, minimized: true }).requestClose()).toBe(false);
    expect(app.quit).not.toHaveBeenCalled();
  });
});

describe("opening Amble again", () => {
  it("shows the window kept in the tray", async () => {
    const desktop = await start(true);
    desktop.open({ visible: true }).requestClose();
    expect(desktop.background.showHiddenWindow()).toBe(true);
    expect(desktop.focusMainWindow).toHaveBeenCalledOnce();
  });

  it("leaves a showing window to the usual new-window launch", async () => {
    const desktop = await start(true);
    desktop.open({ visible: true });
    expect(desktop.background.showHiddenWindow()).toBe(false);
  });
});
