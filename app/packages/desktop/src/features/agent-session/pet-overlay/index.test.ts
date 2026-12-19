import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BrowserWindow, IpcMainEvent, IpcMainInvokeEvent } from "electron";
import { MAX_PET_OVERLAYS, registerPetOverlay } from "./index.js";
import { PET_OVERLAY_CHANNELS, readOverlayControl, readOverlayState } from "./protocol.js";
import { readRect } from "./geometry.js";

const CHANNEL = PET_OVERLAY_CHANNELS;
const SHEET = "https://assets.petdex.dev/pets/fox/sprite.webp";
const goodState = { spritesheetUrl: SHEET, state: "run", size: 96, line: "working…", burst: 0 };

function windowFixture(id: number) {
  const listeners = new Map<string, () => void>();
  let destroyed = false;
  let resizable = false;
  let size: [number, number] = [200, 200];
  return {
    webContents: { id, send: vi.fn() },
    on: (name: string, listener: () => void) => void listeners.set(name, listener),
    once: (name: string, listener: () => void) => void listeners.set(`once:${name}`, listener),
    emit: (name: string) => listeners.get(name)?.() ?? listeners.get(`once:${name}`)?.(),
    isDestroyed: () => destroyed,
    close: vi.fn(() => {
      destroyed = true;
      listeners.get("closed")?.();
    }),
    destroy: () => {
      destroyed = true;
    },
    getContentBounds: () => ({ x: 100, y: 50, width: 1200, height: 800 }),
    getSize: () => size,
    isResizable: () => resizable,
    setResizable: vi.fn((value: boolean) => {
      resizable = value;
    }),
    setBounds: vi.fn((bounds: { width: number; height: number }) => {
      size = [bounds.width, bounds.height];
    }),
    setIgnoreMouseEvents: vi.fn(),
    showInactive: vi.fn(),
    show: vi.fn(),
    focus: vi.fn(),
    restore: vi.fn(),
    minimize: vi.fn(),
    isMinimized: vi.fn(() => false),
    isVisible: vi.fn(() => true),
  };
}

let app: ReturnType<typeof windowFixture>;
let pet: ReturnType<typeof windowFixture>;
let intruder: ReturnType<typeof windowFixture>;
let second: ReturnType<typeof windowFixture>;
let handlers: Map<string, (event: IpcMainInvokeEvent, value: unknown) => unknown>;
let listeners: Map<string, (event: IpcMainEvent, value: unknown) => void>;
let trusted: boolean;
let quitting: boolean;
let platform: string;
let create: ReturnType<typeof vi.fn>;

const display = { workArea: { x: 0, y: 0, width: 1920, height: 1080 } };
const invoke = (channel: string, id: number, value?: unknown) =>
  handlers.get(channel)!({ sender: { id } } as IpcMainInvokeEvent, value);
const send = (channel: string, id: number, value?: unknown) =>
  listeners.get(channel)!({ sender: { id } } as IpcMainEvent, value);

beforeEach(() => {
  app = windowFixture(1);
  pet = windowFixture(2);
  intruder = windowFixture(3);
  second = windowFixture(4);
  handlers = new Map();
  listeners = new Map();
  trusted = true;
  quitting = false;
  platform = "darwin";
  create = vi.fn(async () => pet as unknown as BrowserWindow);
  registerPetOverlay({
    handle: (channel, listener) => void handlers.set(channel, listener),
    on: (channel, listener) => void listeners.set(channel, listener),
    requireAppRequest: () => {
      if (!trusted) throw new Error("PREVIEW_IPC_DENIED");
    },
    getWindow: (id) =>
      ({ 1: app, 2: pet, 3: intruder, 4: second })[id] as unknown as BrowserWindow | null,
    createOverlayWindow: create,
    displays: () => [display],
    isQuitting: () => quitting,
    get platform() {
      return platform;
    },
  });
});

async function open(screen = false) {
  return invoke(CHANNEL.open, 1, {
    bounds: { x: 10, y: 20, width: 120, height: 140 },
    screen,
  }) as Promise<{ ok: boolean; bounds: { x: number; y: number; width: number; height: number } }>;
}

describe("opening", () => {
  it("places a fresh pop-out where the pet stood in the app window", async () => {
    const result = await open();
    expect(result.bounds).toEqual({ x: 110, y: 70, width: 120, height: 140 });
    expect(create).toHaveBeenCalledWith(result.bounds);
  });
  it("uses a remembered screen position as is, kept on a display", async () => {
    const result = (await invoke(CHANNEL.open, 1, {
      bounds: { x: 9000, y: 9000, width: 120, height: 140 },
      screen: true,
    })) as { bounds: { x: number; y: number } };
    expect(result.bounds.x).toBeLessThan(1920);
    expect(result.bounds.y).toBeLessThan(1080);
  });
  it("rejects missing or invalid bounds and untrusted callers", async () => {
    await expect(invoke(CHANNEL.open, 1, {})).rejects.toThrow("PET_OVERLAY_INVALID_BOUNDS");
    await expect(
      invoke(CHANNEL.open, 1, { bounds: { x: 1, y: 2, width: "a", height: 4 } }),
    ).rejects.toThrow("PET_OVERLAY_INVALID_BOUNDS");
    trusted = false;
    await expect(open()).rejects.toThrow("PREVIEW_IPC_DENIED");
    expect(create).not.toHaveBeenCalled();
  });
  it("reuses the window for the same app window and refuses another window", async () => {
    await open();
    await open();
    expect(create).toHaveBeenCalledOnce();
    expect(pet.showInactive).toHaveBeenCalled();
    await expect(
      invoke(CHANNEL.open, 3, { bounds: { x: 0, y: 0, width: 100, height: 100 } }),
    ).rejects.toThrow();
  });
});

describe("who may talk to the pet window", () => {
  beforeEach(async () => {
    await open();
  });
  it("forwards only valid state, and only from the app window that owns it", () => {
    send(CHANNEL.state, 1, goodState);
    expect(pet.webContents.send).toHaveBeenCalledWith(CHANNEL.state, goodState);
    pet.webContents.send.mockClear();
    send(CHANNEL.state, 3, goodState);
    send(CHANNEL.state, 2, goodState);
    send(CHANNEL.state, 1, { ...goodState, spritesheetUrl: "https://evil.example/x.webp" });
    send(CHANNEL.state, 1, { ...goodState, state: "explode" });
    send(CHANNEL.state, 1, "nope");
    expect(pet.webContents.send).not.toHaveBeenCalled();
  });
  it("lets only the pet window move itself, and keeps it on screen", () => {
    send(CHANNEL.setBounds, 3, { x: 0, y: 0, width: 200, height: 200 });
    send(CHANNEL.setBounds, 1, { x: 0, y: 0, width: 200, height: 200 });
    expect(pet.setBounds).not.toHaveBeenCalled();
    send(CHANNEL.setBounds, 2, { x: 99999, y: 99999, width: 200, height: 200 });
    const applied = pet.setBounds.mock.calls.at(-1)![0] as { x: number; y: number };
    expect(applied.x).toBeLessThanOrEqual(1920);
    expect(applied.y).toBeLessThanOrEqual(1080);
  });
  // A transparent window made resizable can stop being transparent on Windows (it paints a black
  // box), and Windows resizes a fixed-size window from setBounds without it.
  it.each(["win32", "darwin"])("never makes the pet window resizable on %s", (name) => {
    platform = name;
    send(CHANNEL.setBounds, 2, { x: 0, y: 0, width: 300, height: 300 });
    expect(pet.setBounds).toHaveBeenCalledWith(expect.objectContaining({ width: 300 }));
    expect(pet.setResizable).not.toHaveBeenCalled();
  });
  it("briefly allows resizing on Linux when the size changes", () => {
    platform = "linux";
    send(CHANNEL.setBounds, 2, { x: 0, y: 0, width: 300, height: 300 });
    expect(pet.setResizable).toHaveBeenNthCalledWith(1, true);
    expect(pet.setResizable).toHaveBeenNthCalledWith(2, false);
  });
  it("toggles click-through only from the pet window, never on Linux, only with a boolean", () => {
    send(CHANNEL.ignoreMouse, 3, true);
    send(CHANNEL.ignoreMouse, 2, "yes");
    expect(pet.setIgnoreMouseEvents).not.toHaveBeenCalled();
    send(CHANNEL.ignoreMouse, 2, true);
    expect(pet.setIgnoreMouseEvents).toHaveBeenCalledWith(true, { forward: true });
    platform = "linux";
    pet.setIgnoreMouseEvents.mockClear();
    send(CHANNEL.ignoreMouse, 2, true);
    expect(pet.setIgnoreMouseEvents).not.toHaveBeenCalled();
    send(CHANNEL.ignoreMouse, 2, false);
    expect(pet.setIgnoreMouseEvents).toHaveBeenCalledWith(false, { forward: true });
  });
  it("refuses everything from an untrusted page", () => {
    trusted = false;
    expect(() => send(CHANNEL.state, 1, goodState)).toThrow("PREVIEW_IPC_DENIED");
    expect(() => send(CHANNEL.control, 2, { type: "toggle-app" })).toThrow("PREVIEW_IPC_DENIED");
  });
});

describe("controls from the pet window", () => {
  beforeEach(async () => {
    await open();
  });
  it("minimizes a visible app on double-click and restores a hidden one", () => {
    send(CHANNEL.control, 2, { type: "toggle-app" });
    expect(app.minimize).toHaveBeenCalledOnce();
    app.isVisible.mockReturnValue(false);
    send(CHANNEL.control, 2, { type: "toggle-app" });
    expect(app.show).toHaveBeenCalled();
    expect(app.focus).toHaveBeenCalled();
  });
  it("raises the app and restores it from minimized", () => {
    app.isMinimized.mockReturnValue(true);
    send(CHANNEL.control, 2, { type: "open-app" });
    expect(app.restore).toHaveBeenCalledOnce();
    expect(app.focus).toHaveBeenCalledOnce();
  });
  it("reports the clamped position of a move, not the one asked for", () => {
    send(CHANNEL.control, 2, {
      type: "bounds",
      bounds: { x: 99999, y: 0, width: 100, height: 100 },
    });
    const [channel, payload] = app.webContents.send.mock.calls.at(-1)!;
    expect(channel).toBe(CHANNEL.control);
    expect((payload as { bounds: { x: number } }).bounds.x).toBeLessThanOrEqual(1920 - 100);
  });
  it("tells the app when the pet window is ready for its first state", () => {
    send(CHANNEL.control, 2, { type: "ready" });
    expect(app.webContents.send).toHaveBeenCalledWith(CHANNEL.control, {
      type: "ready",
      petId: "default",
    });
  });
  it("forwards an ask click from the pet to the app window", () => {
    send(CHANNEL.control, 2, { type: "ask" });
    expect(app.webContents.send).toHaveBeenCalledWith(CHANNEL.control, {
      type: "ask",
      petId: "default",
    });
  });
  it("forwards a size change and drops unknown or malformed controls", () => {
    send(CHANNEL.control, 2, { type: "scale", direction: 1 });
    expect(app.webContents.send).toHaveBeenCalledWith(CHANNEL.control, {
      type: "scale",
      direction: 1,
      petId: "default",
    });
    app.webContents.send.mockClear();
    send(CHANNEL.control, 2, { type: "scale", direction: 5 });
    send(CHANNEL.control, 2, { type: "quit-app" });
    send(CHANNEL.control, 2, { type: "bounds", bounds: { x: "a" } });
    send(CHANNEL.control, 3, { type: "scale", direction: 1 });
    send(CHANNEL.control, 1, { type: "scale", direction: 1 });
    expect(app.webContents.send).not.toHaveBeenCalled();
  });
});

describe("closing", () => {
  it("closes only for the owning app window", async () => {
    await open();
    await invoke(CHANNEL.close, 3);
    expect(pet.close).not.toHaveBeenCalled();
    await invoke(CHANNEL.close, 1);
    expect(pet.close).toHaveBeenCalledOnce();
  });
  it("tells the app to pop the pet back in when the window goes away on its own", async () => {
    await open();
    pet.emit("closed");
    expect(app.webContents.send).toHaveBeenCalledWith(CHANNEL.control, {
      type: "closed",
      petId: "default",
    });
  });
  it("does not report a close the app asked for, so a reopened pet stays pinned", async () => {
    await open();
    await invoke(CHANNEL.close, 1);
    expect(pet.close).toHaveBeenCalledOnce();
    // The app reopens the same pet right away (a view remounted, or the pin came back).
    create.mockResolvedValueOnce(second as unknown as BrowserWindow);
    await open();
    pet.emit("closed");
    expect(app.webContents.send).not.toHaveBeenCalledWith(
      CHANNEL.control,
      expect.objectContaining({ type: "closed" }),
    );
  });
  it("does not clear the popped-out flag while the app is quitting", async () => {
    await open();
    quitting = true;
    pet.emit("closed");
    expect(app.webContents.send).not.toHaveBeenCalled();
  });
  it("takes the pop-out with it when the owning app window closes", async () => {
    await open();
    app.emit("closed");
    expect(pet.close).toHaveBeenCalledOnce();
  });
});

describe("message readers", () => {
  it("accepts a well-formed state and rejects out-of-range values", () => {
    expect(readOverlayState(goodState)).toEqual(goodState);
    const imported = "data:image/png;base64,iVBORw0KGgo=";
    expect(readOverlayState({ ...goodState, spritesheetUrl: imported })).toEqual({
      ...goodState,
      spritesheetUrl: imported,
    });
    for (const bad of [
      "data:text/html;base64,PGI+",
      "data:image/svg+xml;base64,PHN2Zz4=",
      "data:image/png,not-base64",
      "http://assets.petdex.dev/x.webp",
      "blob:https://example.com/x",
      `data:image/png;base64,${"A".repeat(6 * 1024 * 1024)}`,
    ]) {
      expect(readOverlayState({ ...goodState, spritesheetUrl: bad })).toBeNull();
    }
    expect(readOverlayState({ ...goodState, size: 5 })).toBeNull();
    expect(readOverlayState({ ...goodState, size: 9999 })).toBeNull();
    expect(readOverlayState({ ...goodState, line: "x".repeat(201) })).toBeNull();
    expect(readOverlayState({ ...goodState, burst: -1 })).toBeNull();
    expect(readOverlayState({ ...goodState, line: null })).toMatchObject({ line: null });
  });
  it("reads only listed controls", () => {
    expect(readOverlayControl({ type: "closed" }, readRect)).toEqual({ type: "closed" });
    expect(readOverlayControl({ type: "other" }, readRect)).toBeNull();
    expect(readOverlayControl(null, readRect)).toBeNull();
  });
});

describe("one window per pinned bot", () => {
  const openFor = (petId: unknown) =>
    invoke(CHANNEL.open, 1, { bounds: { x: 10, y: 20, width: 120, height: 140 }, petId });

  it("opens a window for each bot and routes state and reports by bot", async () => {
    await openFor("one");
    create.mockResolvedValueOnce(second as unknown as BrowserWindow);
    await openFor("two");
    expect(create).toHaveBeenCalledTimes(2);
    send(CHANNEL.state, 1, { ...goodState, petId: "two" });
    expect(second.webContents.send).toHaveBeenCalledWith(CHANNEL.state, expect.any(Object));
    expect(pet.webContents.send).not.toHaveBeenCalled();
    // A report from the second window names its own bot.
    send(CHANNEL.control, 4, { type: "scale", direction: 1 });
    expect(app.webContents.send).toHaveBeenCalledWith(CHANNEL.control, {
      type: "scale",
      direction: 1,
      petId: "two",
    });
  });
  it("closes only the named bot's window", async () => {
    await openFor("one");
    create.mockResolvedValueOnce(second as unknown as BrowserWindow);
    await openFor("two");
    await invoke(CHANNEL.close, 1, "one");
    expect(pet.close).toHaveBeenCalledOnce();
    expect(second.close).not.toHaveBeenCalled();
    // A window closing on its own tells the app which bot it was.
    second.emit("closed");
    expect(app.webContents.send).toHaveBeenCalledWith(CHANNEL.control, {
      type: "closed",
      petId: "two",
    });
  });
  it("refuses a bad pet id and caps how many windows can be open", async () => {
    await expect(openFor("has space")).rejects.toThrow("PET_OVERLAY_INVALID_PET");
    await expect(openFor(42)).rejects.toThrow("PET_OVERLAY_INVALID_PET");
    for (let index = 0; index < MAX_PET_OVERLAYS; index += 1) {
      create.mockResolvedValueOnce(windowFixture(10 + index) as unknown as BrowserWindow);
      await openFor(`bot-${index}`);
    }
    await expect(openFor("one-too-many")).rejects.toThrow("PET_OVERLAY_LIMIT");
  });
  it("lets another app window not take over a pet that is already shown", async () => {
    await openFor("one");
    await expect(
      invoke(CHANNEL.open, 3, { bounds: { x: 0, y: 0, width: 100, height: 100 }, petId: "one" }),
    ).rejects.toThrow("PET_OVERLAY_IN_USE");
  });
});
