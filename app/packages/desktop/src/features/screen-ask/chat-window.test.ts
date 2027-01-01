import { beforeEach, describe, expect, it, vi } from "vitest";

const electron = vi.hoisted(() => {
  const handlers = new Map<string, (event: unknown, value?: unknown) => unknown>();
  return { handlers, shortcut: { press: null as null | (() => void) } };
});

interface FakeWindow {
  view: "overlay" | "chat";
  destroyed: boolean;
  focused: boolean;
  webContents: { mainFrame: object; send: ReturnType<typeof vi.fn> };
  close(): void;
  destroy(): void;
}

const windows = vi.hoisted(() => ({
  list: [] as unknown[],
  failChat: false,
  duringLoad: null as null | (() => void),
}));

function fakeWindow(view: FakeWindow["view"]) {
  const closed: (() => void)[] = [];
  const window = {
    view,
    destroyed: false,
    focused: false,
    webContents: { mainFrame: {}, send: vi.fn() },
    on: (_event: string, listener: () => void) => closed.push(listener),
    isDestroyed: () => window.destroyed,
    isFocused: () => window.focused,
    show: () => undefined,
    getBounds: () => ({ x: 0, y: 0, width: 100, height: 100 }),
    destroy() {
      if (window.destroyed) return;
      window.destroyed = true;
      for (const listener of closed) listener();
    },
    close() {
      window.destroy();
    },
  };
  windows.list.push(window);
  return window;
}

const controller = vi.hoisted(() => ({
  busy: null as string | null,
  chat: false,
  open: vi.fn(),
  send: vi.fn(),
  followUp: vi.fn(),
  keepChat: vi.fn(),
  close: vi.fn(),
}));

vi.mock("electron", () => ({
  BrowserWindow: { getAllWindows: () => [] },
  clipboard: { writeText: vi.fn() },
  globalShortcut: {
    register: (_key: string, press: () => void) => {
      electron.shortcut.press = press;
      return true;
    },
    unregister: vi.fn(),
  },
  ipcMain: {
    handle: (name: string, handler: (event: unknown, value?: unknown) => unknown) =>
      electron.handlers.set(name, handler),
    removeHandler: vi.fn(),
  },
  screen: {},
  shell: {},
  systemPreferences: {},
}));
vi.mock("electron-log/main", () => ({ default: { warn: vi.fn() } }));
vi.mock("../../settings/desktop-settings-electron.js", () => ({
  getDesktopSettingsStore: () => ({
    get: async () => ({ screenAsk: { enabled: true, shortcut: "Alt+Shift+Space" } }),
  }),
}));
vi.mock("../host-presence/mac-app-store/index.js", () => ({
  desktopHostDistribution: () => ({ edition: "direct" }),
}));
vi.mock("./guard.js", () => ({ createWindowsGuard: () => ({}), createMacGuard: () => ({}) }));
vi.mock("./images.js", () => ({ electronImages: {} }));
vi.mock("./daemon.js", () => ({ localAskHost: {} }));
vi.mock("./overlay.js", () => ({
  createOverlayWindow: () => ({ window: fakeWindow("overlay"), show: async () => undefined }),
}));
vi.mock("./model-picker-window.js", () => ({
  createModelPickerWindow: () => ({
    window: fakeWindow("picker"),
    show: async () => undefined,
  }),
}));
vi.mock("./chat-window.js", () => ({
  createChatWindow: () => ({
    window: fakeWindow("chat"),
    show: async () => {
      windows.duringLoad?.();
      if (windows.failChat || windows.duringLoad) throw new Error("no page");
    },
  }),
}));
vi.mock("./controller.js", () => ({
  ScreenAskController: class {
    state = () => ({ busy: controller.busy });
    chatting = () => controller.chat;
    open = controller.open;
    send = controller.send;
    followUp = controller.followUp;
    keepChat = controller.keepChat;
    close = controller.close;
  },
}));

const platform = process.platform;
const made = () => windows.list as FakeWindow[];
const act = (window: FakeWindow, action: object) =>
  electron.handlers.get("lyre:screen-ask:act")!(
    { sender: window.webContents, senderFrame: window.webContents.mainFrame },
    action,
  ) as Promise<void>;
const send = { type: "send", question: "What?" };

async function askFromOverlay(): Promise<FakeWindow> {
  const { registerScreenAsk } = await import("./index.js");
  registerScreenAsk({
    preloadPath: () => "preload.js",
    additionalArguments: () => [],
    appUrl: "paseo://app/",
  });
  await vi.waitFor(() => expect(electron.shortcut.press).not.toBeNull());
  electron.shortcut.press!();
  return made()[0]!;
}

beforeEach(() => {
  vi.resetModules();
  Object.defineProperty(process, "platform", { value: "win32" });
  electron.shortcut.press = null;
  windows.list = [];
  windows.failChat = false;
  windows.duringLoad = null;
  controller.busy = null;
  controller.chat = false;
  controller.open
    .mockReset()
    .mockImplementation(async (show: (display: object) => Promise<void>) => {
      await show({});
    });
  controller.send.mockReset().mockImplementation(async () => {
    controller.busy = "sending";
  });
  controller.keepChat.mockReset().mockImplementation(() => {
    controller.chat = true;
  });
  controller.followUp.mockReset();
  controller.close.mockReset();
  return () => Object.defineProperty(process, "platform", { value: platform });
});

describe("moving a sent question to the chat window", () => {
  it("replaces the overlay and takes the follow-ups from the chat window only", async () => {
    const overlay = await askFromOverlay();
    await act(overlay, send);
    const chat = made()[1]!;
    expect(chat.view).toBe("chat");
    expect(overlay.destroyed).toBe(true);
    expect(controller.keepChat).toHaveBeenCalled();
    expect(controller.close).not.toHaveBeenCalled();
    await expect(act(overlay, send)).rejects.toThrow("SCREEN_ASK_IPC_DENIED");
    await act(chat, { type: "follow-up", question: "More?" });
    expect(controller.followUp).toHaveBeenCalledWith("More?");
    await act(chat, { type: "close" });
    expect(chat.destroyed).toBe(true);
    expect(controller.close).toHaveBeenCalled();
  });

  it("starts a new ask when the shortcut is pressed in the focused chat window", async () => {
    await act(await askFromOverlay(), send);
    const chat = made()[1]!;
    chat.focused = true;
    controller.busy = null;
    electron.shortcut.press!();
    expect(chat.destroyed).toBe(true);
    expect(controller.open).toHaveBeenCalledTimes(2);
  });

  it("stays in the overlay when the chat page cannot load", async () => {
    const overlay = await askFromOverlay();
    windows.failChat = true;
    controller.send.mockImplementation(async () => {
      controller.busy = "sending";
    });
    await act(overlay, send);
    expect(overlay.destroyed).toBe(false);
    expect(controller.keepChat).not.toHaveBeenCalled();
    expect(made()[1]!.destroyed).toBe(true);
    expect(controller.close).not.toHaveBeenCalled();
    await expect(act(overlay, { type: "close" })).resolves.toBeUndefined();
    expect(overlay.destroyed).toBe(true);
  });

  it("leaves no overlay behind when the chat window is replaced while loading", async () => {
    const overlay = await askFromOverlay();
    windows.duringLoad = () => made()[1]!.destroy();
    await act(overlay, send);
    expect(overlay.destroyed).toBe(true);
    expect(controller.keepChat).not.toHaveBeenCalled();
  });
});
