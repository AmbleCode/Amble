import { runInNewContext } from "node:vm";
import { tmpdir } from "node:os";
import { BrowserWindow, ipcMain } from "electron";
import type { StreamInputEvent } from "@amble/protocol/remote-desktop";
import { describe, expect, test, vi } from "vitest";

vi.mock("electron", () => ({
  app: { getAppPath: () => "/test-app", getPath: () => tmpdir() },
  BrowserWindow: vi.fn(),
  desktopCapturer: { getSources: vi.fn() },
  ipcMain: { on: vi.fn(), removeListener: vi.fn(), handle: vi.fn(), removeHandler: vi.fn() },
  screen: { getAllDisplays: vi.fn(), getCursorScreenPoint: vi.fn() },
}));
vi.mock("electron-log/main", () => ({ default: { info: vi.fn() } }));

import { WindowCapturePipeline, type CaptureWindowHandle } from "./capture-window.js";
import {
  capturePageHtml,
  createElectronCaptureWindowFactory,
  directInputEvent,
} from "./electron-capture-window.js";

const key = { kind: "key", key: "a", down: true };

interface Channel {
  readyState?: string;
  send?: ReturnType<typeof vi.fn>;
  onmessage?: (event: { data: unknown }) => void;
  onopen?: () => void;
}

async function runPage(directInput: boolean) {
  const sent: Array<[string, unknown]> = [];
  const listeners = new Map<string, (event: unknown, value: unknown) => void>();
  const channel: Channel = { readyState: "open", send: vi.fn() };
  const createDataChannel = vi.fn(() => channel);
  const peer = {
    addTrack: vi.fn(),
    createDataChannel,
    createOffer: vi.fn(async () => ({ type: "offer", sdp: "offer" })),
    setLocalDescription: vi.fn(async () => {}),
    getSenders: () => [],
    getTransceivers: () => [],
    localDescription: { sdp: "offer" },
    close: vi.fn(),
  };
  const html = capturePageHtml({}, [], false, false, false, false, false, null, false, directInput);
  runInNewContext(html.match(/<script>([\s\S]*?)<\/script>/)![1]!, {
    require: () => ({
      ipcRenderer: {
        on: (name: string, listener: (event: unknown, value: unknown) => void) =>
          void listeners.set(name, listener),
        send: (name: string, payload: unknown) => void sent.push([name, payload]),
      },
    }),
    navigator: {
      mediaDevices: {
        getDisplayMedia: async () => ({ getVideoTracks: () => [{ addEventListener: vi.fn() }] }),
      },
    },
    RTCPeerConnection: function () {
      return peer;
    },
    window: { addEventListener: vi.fn() },
    setTimeout: () => 1,
    clearTimeout: () => {},
  });
  await vi.waitFor(() => expect(sent.map(([name]) => name)).toContain("amble:capture.ready"));
  return { sent, listeners, channel, createDataChannel };
}

describe("capture page direct input channel", () => {
  test("opens one ordered channel before the offer and forwards bounded text messages", async () => {
    const page = await runPage(true);
    expect(page.createDataChannel).toHaveBeenCalledExactlyOnceWith("amble-input-v1", {
      ordered: true,
    });
    page.channel.onmessage?.({ data: JSON.stringify(key) });
    page.channel.onmessage?.({ data: "x".repeat(8_193) });
    page.channel.onmessage?.({ data: new ArrayBuffer(4) });
    expect(page.sent.filter(([name]) => name === "amble:capture.input")).toEqual([
      ["amble:capture.input", JSON.stringify(key)],
    ]);
  });

  test("tells the viewer on the same channel when Windows protects a window", async () => {
    const page = await runPage(true);
    page.listeners.get("amble:capture.input-protected")!({}, true);
    page.channel.readyState = "closed";
    page.listeners.get("amble:capture.input-protected")!({}, false);
    expect(page.channel.send!.mock.calls).toEqual([
      [JSON.stringify({ type: "input-protected", protected: true })],
    ]);
  });

  test("relays an elevated-input message to the viewer on the same channel, only while open", async () => {
    const page = await runPage(true);
    const text = JSON.stringify({ type: "elevated-end", reason: "closed" });
    page.listeners.get("amble:capture.elevated")!({}, text);
    page.listeners.get("amble:capture.elevated")!({}, 5);
    page.listeners.get("amble:capture.elevated")!({}, "x".repeat(8_193));
    page.channel.readyState = "closed";
    page.listeners.get("amble:capture.elevated")!({}, text);
    expect(page.channel.send!.mock.calls).toEqual([[text]]);
  });

  test("opens no channel for a session without direct input", async () => {
    const page = await runPage(false);
    expect(page.createDataChannel).not.toHaveBeenCalled();
  });
});

describe("capture window direct input admission", () => {
  test("parses only bounded wire events", () => {
    expect(directInputEvent(JSON.stringify(key))).toEqual(key);
    for (const bad of [
      "not json",
      JSON.stringify({ kind: "shell", command: "x" }),
      JSON.stringify({ kind: "text", text: "x".repeat(9_000) }),
      5,
      null,
    ])
      expect(directInputEvent(bad)).toBeNull();
  });

  test("accepts events only from its own page, when enabled, at a bounded rate", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(5_000);
    const webContents = {
      id: 950,
      session: { setDisplayMediaRequestHandler: vi.fn() },
      send: vi.fn(),
    };
    vi.mocked(BrowserWindow).mockImplementation(function () {
      return {
        webContents,
        once: vi.fn(),
        isDestroyed: () => false,
        destroy: vi.fn(),
      } as unknown as BrowserWindow;
    });
    const handle = await createElectronCaptureWindowFactory({ platform: "win32" }).create();
    try {
      const received: StreamInputEvent[] = [];
      handle.onInput!((event) => received.push(event));
      const deliver = vi
        .mocked(ipcMain.on)
        .mock.calls.findLast(([channel]) => channel === "amble:capture.input")![1];
      const own = { sender: webContents } as unknown as Electron.IpcMainEvent;
      deliver(own, JSON.stringify(key));
      expect(received).toEqual([]);
      handle.setDirectInput!(true);
      deliver({ sender: {} } as Electron.IpcMainEvent, JSON.stringify(key));
      expect(received).toEqual([]);
      for (let index = 0; index < 1_200; index += 1) deliver(own, JSON.stringify(key));
      expect(received).toHaveLength(1_000);
      vi.setSystemTime(6_000);
      deliver(own, JSON.stringify(key));
      expect(received).toHaveLength(1_001);
    } finally {
      handle.close();
      vi.useRealTimers();
    }
    expect(ipcMain.removeListener).toHaveBeenCalledWith(
      "amble:capture.input",
      expect.any(Function),
    );
  });
});

describe("capture window elevated input admission", () => {
  test("elevated messages share the page, the enabled gate and the rate limit, and are never input", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(5_000);
    const webContents = {
      id: 951,
      session: { setDisplayMediaRequestHandler: vi.fn() },
      send: vi.fn(),
    };
    vi.mocked(BrowserWindow).mockImplementation(function () {
      return {
        webContents,
        once: vi.fn(),
        isDestroyed: () => false,
        destroy: vi.fn(),
      } as unknown as BrowserWindow;
    });
    const handle = await createElectronCaptureWindowFactory({ platform: "win32" }).create();
    try {
      const input: StreamInputEvent[] = [];
      const elevated: unknown[] = [];
      handle.onInput!((event) => input.push(event));
      handle.onElevated!((message) => elevated.push(message));
      const deliver = vi
        .mocked(ipcMain.on)
        .mock.calls.findLast(([channel]) => channel === "amble:capture.input")![1];
      const own = { sender: webContents } as unknown as Electron.IpcMainEvent;
      const open = JSON.stringify({ type: "elevated-open" });
      deliver(own, open);
      expect(elevated).toEqual([]);
      handle.setDirectInput!(true);
      deliver({ sender: {} } as Electron.IpcMainEvent, open);
      deliver(own, open);
      deliver(own, JSON.stringify({ type: "elevated-open", extra: 1 }));
      deliver(own, JSON.stringify({ type: "elevated-nope" }));
      expect(elevated).toEqual([{ type: "elevated-open" }]);
      expect(input).toEqual([]);
      // Ordinary input is unchanged beside it.
      deliver(own, JSON.stringify(key));
      expect(input).toEqual([key]);
      for (let index = 0; index < 1_200; index += 1) deliver(own, open);
      expect(elevated.length).toBeLessThanOrEqual(1_000);
      handle.sendElevated!("hello");
      expect(webContents.send).toHaveBeenCalledWith("amble:capture.elevated", "hello");
      handle.sendElevated!("x".repeat(8_193));
      expect(webContents.send).toHaveBeenCalledTimes(1);
    } finally {
      handle.close();
      vi.useRealTimers();
    }
  });
});

describe("capture window gamepad admission", () => {
  test("gamepad messages share the page, the enabled gate and the rate limit, and are never input", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(5_000);
    const webContents = {
      id: 952,
      session: { setDisplayMediaRequestHandler: vi.fn() },
      send: vi.fn(),
    };
    vi.mocked(BrowserWindow).mockImplementation(function () {
      return {
        webContents,
        once: vi.fn(),
        isDestroyed: () => false,
        destroy: vi.fn(),
      } as unknown as BrowserWindow;
    });
    const handle = await createElectronCaptureWindowFactory({ platform: "win32" }).create();
    try {
      const input: StreamInputEvent[] = [];
      const gamepad: unknown[] = [];
      handle.onInput!((event) => input.push(event));
      handle.onGamepad!((message) => gamepad.push(message));
      const deliver = vi
        .mocked(ipcMain.on)
        .mock.calls.findLast(([channel]) => channel === "amble:capture.input")![1];
      const own = { sender: webContents } as unknown as Electron.IpcMainEvent;
      const probe = JSON.stringify({ type: "gamepad-probe" });
      deliver(own, probe);
      expect(gamepad).toEqual([]);
      handle.setDirectInput!(true);
      deliver({ sender: {} } as Electron.IpcMainEvent, probe);
      deliver(own, probe);
      deliver(own, JSON.stringify({ type: "gamepad-probe", extra: 1 }));
      deliver(own, JSON.stringify({ type: "gamepad-connect", slot: 99 }));
      expect(gamepad).toEqual([{ type: "gamepad-probe" }]);
      expect(input).toEqual([]);
      deliver(own, JSON.stringify(key));
      expect(input).toEqual([key]);
      for (let index = 0; index < 1_200; index += 1) deliver(own, probe);
      expect(gamepad.length).toBeLessThanOrEqual(1_000);
      handle.sendGamepad!("hello");
      expect(webContents.send).toHaveBeenCalledWith("amble:capture.elevated", "hello");
      handle.sendGamepad!("x".repeat(8_193));
      expect(webContents.send).toHaveBeenCalledTimes(1);
    } finally {
      handle.close();
      vi.useRealTimers();
    }
  });
});

describe("capture pipeline direct input", () => {
  async function start(grant: "view" | "control", directInput: boolean) {
    const listeners = new Set<(event: StreamInputEvent) => void>();
    const setDirectInput = vi.fn();
    const applied: StreamInputEvent[] = [];
    const window: CaptureWindowHandle = {
      load: async () => {},
      selectSource: () => {},
      setLimits: () => {},
      setIceServers: () => {},
      setDirectInput,
      onInput: (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      on: (channel, listener) => {
        if (channel === "capture.ready") queueMicrotask(listener);
        return () => {};
      },
      onSignal: () => () => {},
      sendSignal: () => {},
      close: () => {},
    };
    const pipeline = new WindowCapturePipeline({
      windows: { create: async () => window },
      input: {
        applyInput: (_session, event) => {
          applied.push(event);
          return { status: "accepted" };
        },
        startSession: () => true,
      },
      resolveSource: () => ({
        rawSourceId: "screen:0:0",
        displayId: "1",
        screenBounds: { x: 0, y: 0, width: 100, height: 100 },
      }),
    });
    const onInput = vi.fn();
    const handle = await pipeline.start({
      sessionId: "s",
      sourceId: "display",
      encoder: "software",
      grant,
      ...(directInput ? { directInput, onInput } : {}),
      onEnded: () => {},
      onSignal: () => {},
    });
    return { handle, listeners, setDirectInput, applied, onInput };
  }

  test("subscribes for a control session, releases on demand and unsubscribes on stop", async () => {
    const f = await start("control", true);
    expect(f.setDirectInput).toHaveBeenCalledWith(true);
    for (const listener of f.listeners) listener({ kind: "key", key: "a", down: true });
    expect(f.onInput).toHaveBeenCalledOnce();
    f.handle.applyInput({ kind: "key", key: "Shift", down: true });
    f.handle.releaseInput!();
    expect(f.applied.at(-1)).toEqual({ kind: "key", key: "Shift", down: false });
    await f.handle.stop();
    expect(f.listeners.size).toBe(0);
  });

  test.each([
    ["view" as const, true],
    ["control" as const, false],
  ])("never opens it for %s with direct input %s", async (grant, directInput) => {
    const f = await start(grant, directInput);
    expect(f.setDirectInput).toHaveBeenCalledWith(false);
    expect(f.listeners.size).toBe(0);
    await f.handle.stop();
  });
});

describe("capture pipeline elevated input", () => {
  async function start(grant: "view" | "control", directInput: boolean) {
    const listeners = new Set<(message: unknown) => void>();
    let peer: ((state: string) => void) | undefined;
    const sent: string[] = [];
    const window: CaptureWindowHandle = {
      load: async () => {},
      selectSource: () => {},
      setLimits: () => {},
      setIceServers: () => {},
      setDirectInput: () => {},
      onInput: () => () => {},
      onElevated: (listener) => {
        listeners.add(listener as (message: unknown) => void);
        return () => listeners.delete(listener as (message: unknown) => void);
      },
      sendElevated: (text) => void sent.push(text),
      onPeerState: (listener) => {
        peer = listener;
        return () => {};
      },
      on: (channel, listener) => {
        if (channel === "capture.ready") queueMicrotask(listener);
        return () => {};
      },
      onSignal: () => () => {},
      sendSignal: () => {},
      close: () => {},
    };
    const pipeline = new WindowCapturePipeline({
      windows: { create: async () => window },
      input: { applyInput: () => ({ status: "accepted" }), startSession: () => true },
      resolveSource: () => ({
        rawSourceId: "screen:0:0",
        displayId: "1",
        screenBounds: { x: 0, y: 0, width: 100, height: 100 },
      }),
    });
    const onElevated = vi.fn();
    const onElevatedEnd = vi.fn();
    const handle = await pipeline.start({
      sessionId: "s",
      sourceId: "display",
      encoder: "software",
      grant,
      ...(directInput ? { directInput, onInput: () => {}, onElevated, onElevatedEnd } : {}),
      onEnded: () => {},
      onSignal: () => {},
    });
    return { handle, listeners, onElevated, onElevatedEnd, sent, peer: () => peer! };
  }

  test("a control session with direct input receives messages, sends them, and ends them with its peer", async () => {
    const f = await start("control", true);
    for (const listener of f.listeners) listener({ type: "elevated-open" });
    expect(f.onElevated).toHaveBeenCalledOnce();
    f.handle.sendElevated!("out");
    expect(f.sent).toEqual(["out"]);
    f.peer()("connected");
    expect(f.onElevatedEnd).not.toHaveBeenCalled();
    f.peer()("disconnected");
    expect(f.onElevatedEnd).toHaveBeenCalledOnce();
    await f.handle.stop();
    expect(f.listeners.size).toBe(0);
    f.handle.sendElevated!("late");
    expect(f.sent).toEqual(["out"]);
  });

  test.each([
    ["view" as const, true],
    ["control" as const, false],
  ])("a %s session with direct input %s never subscribes", async (grant, directInput) => {
    const f = await start(grant, directInput);
    expect(f.listeners.size).toBe(0);
    await f.handle.stop();
  });
});

describe("capture pipeline protected window notice", () => {
  test("passes the input sink's notice to that session's capture window", async () => {
    const setInputProtected = vi.fn();
    let notify: ((value: boolean) => void) | undefined;
    const window: CaptureWindowHandle = {
      load: async () => {},
      selectSource: () => {},
      setLimits: () => {},
      setIceServers: () => {},
      setInputProtected,
      on: (channel, listener) => {
        if (channel === "capture.ready") queueMicrotask(listener);
        return () => {};
      },
      onSignal: () => () => {},
      sendSignal: () => {},
      close: () => {},
    };
    const pipeline = new WindowCapturePipeline({
      windows: { create: async () => window },
      input: {
        applyInput: () => ({ status: "accepted" }),
        startSession: (_session, target) => {
          notify = target.onProtected;
          return true;
        },
      },
      resolveSource: () => ({
        rawSourceId: "screen:1:0",
        screenBounds: { x: 0, y: 0, width: 100, height: 100 },
      }),
    });
    const handle = await pipeline.start({
      sessionId: "session-1",
      sourceId: "screen-1",
      grant: "control",
      onSignal: () => {},
      onEnded: () => {},
    } as Parameters<typeof pipeline.start>[0]);
    notify!(true);
    expect(setInputProtected).toHaveBeenCalledExactlyOnceWith(true);
    await handle.stop();
    notify!(false);
    expect(setInputProtected).toHaveBeenCalledTimes(1);
  });
});
