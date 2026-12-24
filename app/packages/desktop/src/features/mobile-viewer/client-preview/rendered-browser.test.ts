import { beforeEach, describe, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => {
  const commands: Array<{ method: string; params: unknown }> = [];
  const listeners = new Map<string, (...args: unknown[]) => void>();
  const debuggerApi = {
    attach: vi.fn(),
    detach: vi.fn(),
    isAttached: vi.fn(() => true),
    sendCommand: vi.fn(async (method: string, params: unknown) => {
      commands.push({ method, params });
    }),
  };
  const contents = {
    getURL: vi.fn(() => "http://127.0.0.1:4300"),
    getUserAgent: vi.fn(() => "Electron"),
    setUserAgent: vi.fn(),
    executeJavaScript: vi.fn(async () => "d".repeat(32)),
    debugger: debuggerApi,
    setFrameRate: vi.fn(),
    setZoomFactor: vi.fn(),
    invalidate: vi.fn(),
    removeListener: vi.fn(),
    loadURL: vi.fn(async () => undefined),
    capturePage: vi.fn(async () => ({ toJPEG: () => Buffer.from([1, 2, 3]) })),
    setWindowOpenHandler: vi.fn(),
    on: vi.fn((name: string, fn: (...args: unknown[]) => void) => {
      listeners.set(name, fn);
    }),
    once: vi.fn((name: string, fn: (...args: unknown[]) => void) => {
      listeners.set(name, fn);
    }),
  };
  const window = { webContents: contents, isDestroyed: vi.fn(() => false), destroy: vi.fn() };
  const webRequest = { onBeforeRequest: vi.fn() };
  return {
    commands,
    listeners,
    debuggerApi,
    contents,
    window,
    clearStorageData: vi.fn(async () => undefined),
    setPermissionRequestHandler: vi.fn(),
    setPermissionCheckHandler: vi.fn(),
    webRequest,
    BrowserWindow: vi.fn(),
  };
});
vi.mock("electron", () => ({
  ipcMain: { on: vi.fn(), removeListener: vi.fn() },
  BrowserWindow: function (options: unknown) {
    fixture.BrowserWindow(options);
    return fixture.window;
  },
  session: {
    fromPartition: () => ({
      clearStorageData: fixture.clearStorageData,
      setPermissionRequestHandler: fixture.setPermissionRequestHandler,
      setPermissionCheckHandler: fixture.setPermissionCheckHandler,
      webRequest: fixture.webRequest,
    }),
  },
}));

import { openRenderedBrowser } from "./rendered-browser.js";

beforeEach(() => {
  fixture.commands.length = 0;
  fixture.listeners.clear();
  vi.clearAllMocks();
});

describe("host-rendered project preview", () => {
  it("retains a cancelled marker but retires intents on ordinary main-frame navigation", async () => {
    const viewer = await openRenderedBrowser({
      port: 4300,
      signal: new AbortController().signal,
      width: 800,
      height: 600,
    });
    const marker = `http://127.0.0.1:4300/__amble/preview-auth/start?provider=google&request=${"a".repeat(32)}`;
    const prevented = vi.fn();
    fixture.listeners.get("will-navigate")!({ preventDefault: prevented }, marker);
    fixture.listeners.get("did-start-navigation")!({}, marker, false, true);
    expect(prevented).toHaveBeenCalledOnce();
    expect(await viewer.authenticationIntent!()).toMatchObject({ appAttemptId: "a".repeat(32) });
    fixture.listeners.get("did-start-navigation")!({}, "http://127.0.0.1:4300/next", false, true);
    expect(await viewer.authenticationIntent!()).toBeNull();
    expect(fixture.contents.setUserAgent).toHaveBeenCalledWith("Electron AmblePreviewAuth/1");
    await viewer.close();
  });
  it("loads a linked page on the daemon-pinned origin and rejects origin-changing paths", async () => {
    const input = { port: 4300, signal: new AbortController().signal, width: 800, height: 600 };
    await expect(
      openRenderedBrowser({ ...input, initialPath: "//localhost:9999/admin" }),
    ).rejects.toThrow("PREVIEW_ACCESS_DENIED");
    expect(fixture.BrowserWindow).not.toHaveBeenCalled();
    const viewer = await openRenderedBrowser({ ...input, initialPath: "/docs/guide?q=one#setup" });
    expect(fixture.contents.loadURL).toHaveBeenCalledWith(
      "http://127.0.0.1:4300/docs/guide?q=one#setup",
    );
    await viewer.close();
  });
  it("uses one hidden isolated guest and sends input only to its Chromium target", async () => {
    const controller = new AbortController();
    const viewer = await openRenderedBrowser({
      port: 4300,
      signal: controller.signal,
      width: 800,
      height: 600,
    });
    expect(fixture.BrowserWindow).toHaveBeenCalledWith(
      expect.objectContaining({
        show: false,
        webPreferences: expect.objectContaining({
          sandbox: true,
          nodeIntegration: false,
          webSecurity: true,
        }),
      }),
    );
    expect(fixture.contents.loadURL).toHaveBeenCalledWith("http://127.0.0.1:4300");
    expect(fixture.contents.setZoomFactor).toHaveBeenCalledWith(1);
    const requestGate = fixture.webRequest.onBeforeRequest.mock.calls[0]?.[0];
    const decision = vi.fn();
    requestGate({ url: "http://127.0.0.1:4300/app.js" }, decision);
    expect(decision).toHaveBeenLastCalledWith({ cancel: false });
    requestGate({ url: "http://127.0.0.1:9999/admin" }, decision);
    expect(decision).toHaveBeenLastCalledWith({ cancel: true });
    requestGate({ url: "file:///C:/private.txt" }, decision);
    expect(decision).toHaveBeenLastCalledWith({ cancel: true });
    expect(await viewer.capture()).toEqual(new Uint8Array([1, 2, 3]));
    await viewer.input({ kind: "pointer", action: "down", x: 100, y: 120 });
    await viewer.input({ kind: "pointer", action: "move", x: 110, y: 130 });
    await viewer.input({ kind: "pointer", action: "up", x: 110, y: 130 });
    await viewer.input({ kind: "text", text: "hello" });
    expect(fixture.commands).toEqual([
      {
        method: "Input.dispatchMouseEvent",
        params: { type: "mousePressed", x: 100, y: 120, button: "left", buttons: 1, clickCount: 1 },
      },
      {
        method: "Input.dispatchMouseEvent",
        params: { type: "mouseMoved", x: 110, y: 130, button: "none", buttons: 1, clickCount: 0 },
      },
      {
        method: "Input.dispatchMouseEvent",
        params: {
          type: "mouseReleased",
          x: 110,
          y: 130,
          button: "left",
          buttons: 0,
          clickCount: 1,
        },
      },
      { method: "Input.insertText", params: { text: "hello" } },
    ]);
    controller.abort();
    await expect(viewer.capture()).rejects.toThrow("PREVIEW_ACCESS_REVOKED");
    expect(fixture.window.destroy).toHaveBeenCalledOnce();
    expect(fixture.clearStorageData).toHaveBeenCalledOnce();
  });

  it("retains right-button drag state until release and clears it for subsequent moves", async () => {
    const viewer = await openRenderedBrowser({
      port: 4300,
      signal: new AbortController().signal,
      width: 800,
      height: 600,
    });
    try {
      await viewer.input({ kind: "pointer", action: "move", x: 10, y: 20 });
      await viewer.input({ kind: "pointer", action: "down", x: 10, y: 20, button: "right" });
      await viewer.input({ kind: "pointer", action: "move", x: 15, y: 25 });
      await viewer.input({ kind: "pointer", action: "up", x: 15, y: 25 });
      await viewer.input({ kind: "pointer", action: "move", x: 20, y: 30 });
      expect(fixture.commands.map(({ params }) => params)).toEqual([
        { type: "mouseMoved", x: 10, y: 20, button: "none", buttons: 0, clickCount: 0 },
        { type: "mousePressed", x: 10, y: 20, button: "right", buttons: 2, clickCount: 1 },
        { type: "mouseMoved", x: 15, y: 25, button: "none", buttons: 2, clickCount: 0 },
        { type: "mouseReleased", x: 15, y: 25, button: "right", buttons: 0, clickCount: 1 },
        { type: "mouseMoved", x: 20, y: 30, button: "none", buttons: 0, clickCount: 0 },
      ]);
    } finally {
      await viewer.close();
    }
  });

  it("denies client-selected destinations, off-viewport input, and external navigation", async () => {
    await expect(
      openRenderedBrowser({
        port: 0,
        signal: new AbortController().signal,
        width: 800,
        height: 600,
      }),
    ).rejects.toThrow("PREVIEW_ACCESS_DENIED");
    const viewer = await openRenderedBrowser({
      port: 4300,
      signal: new AbortController().signal,
      width: 800,
      height: 600,
    });
    await expect(viewer.input({ kind: "pointer", action: "down", x: 801, y: 10 })).rejects.toThrow(
      "PREVIEW_ACCESS_DENIED",
    );
    const preventDefault = vi.fn();
    fixture.listeners.get("will-navigate")?.({ preventDefault }, "https://app.lyrestudio.net");
    expect(preventDefault).toHaveBeenCalledOnce();
    await viewer.close();
  });

  it("supplies Chromium editing codes, Enter text and scoped modifier state", async () => {
    const viewer = await openRenderedBrowser({
      port: 4300,
      signal: new AbortController().signal,
      width: 800,
      height: 600,
    });
    try {
      await viewer.input({ kind: "key", action: "down", key: "Shift", code: "ShiftLeft" });
      await viewer.input({ kind: "key", action: "down", key: "ArrowLeft", code: "ArrowLeft" });
      await viewer.input({ kind: "key", action: "up", key: "ArrowLeft", code: "ArrowLeft" });
      await viewer.input({ kind: "key", action: "up", key: "Shift", code: "ShiftLeft" });
      await viewer.input({ kind: "key", action: "down", key: "Backspace", code: "Backspace" });
      await viewer.input({ kind: "key", action: "down", key: "Enter", code: "Enter" });
      expect(fixture.commands[1]).toMatchObject({
        method: "Input.dispatchKeyEvent",
        params: { key: "ArrowLeft", windowsVirtualKeyCode: 37, modifiers: 8 },
      });
      expect(fixture.commands[3]).toMatchObject({ params: { key: "Shift", modifiers: 0 } });
      expect(fixture.commands[4]).toMatchObject({
        params: { key: "Backspace", windowsVirtualKeyCode: 8 },
      });
      expect(fixture.commands[5]).toMatchObject({
        params: { key: "Enter", windowsVirtualKeyCode: 13, text: "\r" },
      });
    } finally {
      await viewer.close();
    }
  });
});

describe("rendered browser video pixels", () => {
  it("emits bounded full frames only to subscribed host consumers and disposes them", async () => {
    const controller = new AbortController();
    const browser = await openRenderedBrowser({
      port: 4300,
      signal: controller.signal,
      width: 800,
      height: 600,
    });
    const listener = vi.fn();
    const paint = fixture.listeners.get("paint")!;
    const image = {
      getSize: () => ({ width: 2, height: 1 }),
      toBitmap: () => Buffer.from([1, 2, 3, 255, 4, 5, 6, 255]),
    };
    paint({}, {}, image);
    expect(listener).not.toHaveBeenCalled();
    const off = browser.frames(listener);
    expect(fixture.contents.invalidate).toHaveBeenCalled();
    paint({}, {}, image);
    expect(listener).toHaveBeenCalledWith({
      width: 2,
      height: 1,
      pixels: new Uint8Array([1, 2, 3, 255, 4, 5, 6, 255]),
    });
    paint({}, {}, { getSize: () => ({ width: 1921, height: 1 }), toBitmap: vi.fn() });
    paint({}, {}, { getSize: () => ({ width: 2, height: 1 }), toBitmap: () => Buffer.from([1]) });
    expect(listener).toHaveBeenCalledTimes(1);
    off();
    paint({}, {}, image);
    expect(listener).toHaveBeenCalledTimes(1);
    browser.frames(listener);
    controller.abort();
    paint({}, {}, image);
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
