import log from "electron-log/main";
import { beforeEach, describe, expect, test, vi } from "vitest";
import {
  STREAM_RELAY_FORWARD_COMMAND,
  STREAM_RELAY_MESSAGE_EVENT,
  STREAM_RELAY_START_COMMAND,
  STREAM_RELAY_STOP_COMMAND,
  STREAM_RELAY_STATUS_COMMAND,
  STREAM_RELAY_UPDATE_COMMAND,
  registerStreamRelayIpc,
} from "./host-ipc.js";
import type { StreamRelayHostService } from "./host-service.js";
import type { RemoteDesktopStreamApp } from "@getpaseo/protocol/messages";
import type { StreamSourceRegistry } from "./source-registry.js";

interface Event {
  sender: FakeWebContents;
}

interface FakeWebContents {
  id: number;
  sent: Array<{ channel: string; payload: unknown }>;
  destroyed: boolean;
  isDestroyed(): boolean;
  send(channel: string, payload: unknown): void;
  once(event: string, listener: () => void): void;
  on(event: string, listener: (...args: unknown[]) => void): void;
  emitNavigation(isMainFrame: boolean): void;
  emitDestroyed(): void;
}

const fixture = vi.hoisted(() => ({
  handlers: new Map<string, (event: Event, input?: unknown) => unknown>(),
  screenListeners: new Map<string, Set<() => void>>(),
  getSources: vi.fn(
    async (_options: unknown): Promise<{ id: string; name: string; display_id?: string }[]> => [],
  ),
  createHost: vi.fn(({ registry }: { registry: StreamSourceRegistry }) => ({
    registry,
    engine: { getCapabilities: () => ({ encoders: ["software"] }) },
    bridge: { updateRegistration: vi.fn() },
    close: vi.fn(async () => {}),
  })),
}));

vi.mock("electron", () => ({
  ipcMain: {
    handle: (name: string, listener: (event: Event, input?: unknown) => unknown) => {
      fixture.handlers.set(name, listener);
    },
    removeHandler: (name: string) => {
      fixture.handlers.delete(name);
    },
  },
  BrowserWindow: vi.fn(),
  desktopCapturer: { getSources: fixture.getSources },
  screen: {
    getAllDisplays: () => [
      {
        id: 1,
        bounds: { x: 0, y: 0, width: 1920, height: 1080 },
        size: { width: 1920, height: 1080 },
        scaleFactor: 1,
      },
    ],
    dipToScreenPoint: (point: unknown) => point,
    on: (event: string, listener: () => void) => {
      const set = fixture.screenListeners.get(event) ?? new Set<() => void>();
      set.add(listener);
      fixture.screenListeners.set(event, set);
    },
    removeListener: (event: string, listener: () => void) => {
      fixture.screenListeners.get(event)?.delete(listener);
    },
  },
  systemPreferences: { getMediaAccessStatus: () => "granted" },
}));

// Exercise Electron discovery and the real registry/service without starting native capture/input helpers.
vi.mock("./desktop-stream-host.js", () => ({ createDesktopStreamHost: fixture.createHost }));
vi.mock("./app-icons.js", () => ({ resolveConfiguredAppIcon: async () => null }));
vi.mock("./virtual-display/index.js", () => ({
  createNativeVirtualDisplay: () => ({
    probe: async () => ({ supported: false, reason: "unsupported-platform" }),
    observeOsScreens: vi.fn(),
    excludedOsScreenIds: () => [],
    // A screen refresh reads the current lease, so the unavailable adapter
    // reports none rather than leaving the method undefined.
    current: () => null,
    close: async () => {},
  }),
}));

// Only `resolveLocalServerId` is overridden per test; mock the module so this
// suite does not load the daemon manager's Electron/auto-updater graph.
vi.mock("../../../daemon/daemon-manager.js", () => ({
  resolveDesktopDaemonStatus: vi.fn(),
}));

function webContents(id = 1): FakeWebContents {
  const sent: Array<{ channel: string; payload: unknown }> = [];
  const onceListeners = new Map<string, Array<() => void>>();
  const listeners = new Map<string, Array<(...args: unknown[]) => void>>();
  return {
    id,
    sent,
    destroyed: false,
    isDestroyed: () => false,
    send: (channel, payload) => sent.push({ channel, payload }),
    once: (event, listener) => {
      const entries = onceListeners.get(event) ?? [];
      entries.push(listener);
      onceListeners.set(event, entries);
    },
    on: (event, listener) => {
      const entries = listeners.get(event) ?? [];
      entries.push(listener);
      listeners.set(event, entries);
    },
    emitNavigation: (isMainFrame) => {
      for (const listener of listeners.get("did-start-navigation") ?? []) {
        listener({}, "about:blank", false, isMainFrame);
      }
    },
    emitDestroyed: () => {
      for (const listener of onceListeners.get("destroyed") ?? []) listener();
    },
  };
}

function fakeService() {
  const starts: Array<Parameters<StreamRelayHostService["start"]>[0]> = [];
  const updates: Array<RemoteDesktopStreamApp[]> = [];
  const forwarded: unknown[] = [];
  const state = { stopped: 0 };
  const service: StreamRelayHostService = {
    start: async (input) => {
      starts.push(input);
    },
    update: async (apps) => {
      updates.push([...apps]);
    },
    forward: (message) => {
      forwarded.push(message);
    },
    stop: async () => {
      state.stopped += 1;
    },
    isActive: () => starts.length > state.stopped,
  };
  return { service, starts, updates, forwarded, state };
}

const APPS = [
  { id: "unity-game", kind: "unity-project" as const, targetRef: "C:/Projects/MyGame" },
];

beforeEach(() => {
  fixture.handlers.clear();
  fixture.screenListeners.clear();
  vi.clearAllMocks();
  fixture.getSources.mockReset().mockResolvedValue([]);
});

function emitScreenEvent(event: string): void {
  for (const listener of Array.from(fixture.screenListeners.get(event) ?? [])) listener();
}

/** The screen refresh spans several awaits; drain them all. */
async function settleScreens(): Promise<void> {
  for (let turn = 0; turn < 10; turn += 1) await new Promise((resolve) => setTimeout(resolve, 0));
}

function handler(name: string) {
  return fixture.handlers.get(name)!;
}

describe("stream relay IPC", () => {
  test("production discovery shares one app enumeration and skips unused screen thumbnails", async () => {
    fixture.getSources.mockImplementation(async (options) => {
      const types = (options as { types: string[] }).types;
      return types.includes("window")
        ? [
            { id: "window:1:0", name: "Editor" },
            { id: "window:2:0", name: "Game" },
          ]
        : [{ id: "screen:1:0", name: "Screen 1", display_id: "1" }];
    });
    const cleanup = registerStreamRelayIpc({
      isTrustedRequest: () => true,
      resolveLocalServerId: async () => "srv-local",
    });
    const apps = [
      { id: "editor", kind: "command", targetRef: "Editor" },
      { id: "game", kind: "command", targetRef: "Game" },
    ];
    try {
      await handler(STREAM_RELAY_START_COMMAND)(
        { sender: webContents() },
        { serverId: "srv-local", apps },
      );
      expect(
        fixture.getSources.mock.calls.filter(([options]) =>
          (options as { types: string[] }).types.includes("window"),
        ),
      ).toHaveLength(1);
      const registry = fixture.createHost.mock.calls[0][0].registry;
      expect(registry.resolveSource("editor")).toBe("window:1:0");
      expect(registry.resolveSource("game")).toBe("window:2:0");
      if (process.platform === "win32" || process.platform === "darwin") {
        expect(registry.listDesktopScreens()).toHaveLength(1);
        expect(fixture.getSources).toHaveBeenCalledWith({
          types: ["screen"],
          thumbnailSize: { width: 0, height: 0 },
        });
      }
      for (const [options] of fixture.getSources.mock.calls)
        expect(options).toMatchObject({ thumbnailSize: { width: 0, height: 0 } });
    } finally {
      await cleanup();
    }
  });
  test("every command rejects an untrusted sender before dispatch", async () => {
    const { service, starts, forwarded, state } = fakeService();
    registerStreamRelayIpc({
      isTrustedRequest: () => false,
      service,
      resolveLocalServerId: async () => "srv-local",
    });
    const event = { sender: webContents() };
    for (const command of [
      STREAM_RELAY_START_COMMAND,
      STREAM_RELAY_UPDATE_COMMAND,
      STREAM_RELAY_FORWARD_COMMAND,
      STREAM_RELAY_STOP_COMMAND,
      STREAM_RELAY_STATUS_COMMAND,
    ]) {
      await expect(async () => handler(command)(event, {})).rejects.toThrow(
        "STREAM_RELAY_UNTRUSTED_SENDER",
      );
    }
    expect(starts).toHaveLength(0);
    expect(forwarded).toHaveLength(0);
    expect(state.stopped).toBe(0);
  });

  test("start requires the desktop's own daemon and posts engine messages to the window", async () => {
    const { service, starts } = fakeService();
    registerStreamRelayIpc({
      isTrustedRequest: () => true,
      service,
      resolveLocalServerId: async () => "srv-local",
    });
    const start = handler(STREAM_RELAY_START_COMMAND);
    await expect(
      start({ sender: webContents() }, { serverId: "srv-other", apps: APPS }),
    ).rejects.toThrow("STREAM_RELAY_LOCAL_OWNER_REQUIRED");
    expect(starts).toHaveLength(0);

    const sender = webContents();
    expect(await start({ sender }, { serverId: "srv-local", apps: APPS })).toEqual({ ok: true });
    expect(starts).toHaveLength(1);
    starts[0]!.session.send({
      type: "stream.engine.register.request",
      requestId: "register-1",
      sources: [],
      capabilities: { encoders: ["software"] },
    });
    expect(sender.sent).toEqual([
      {
        channel: `paseo:event:${STREAM_RELAY_MESSAGE_EVENT}`,
        payload: expect.objectContaining({ type: "stream.engine.register.request" }),
      },
    ]);
  });

  test("input reaches the engine without a log line per event", async () => {
    const { service, forwarded } = fakeService();
    registerStreamRelayIpc({
      isTrustedRequest: () => true,
      service,
      resolveLocalServerId: async () => "srv-local",
    });
    const owner = webContents(1);
    await handler(STREAM_RELAY_START_COMMAND)(
      { sender: owner },
      { serverId: "srv-local", apps: APPS },
    );
    const info = vi.spyOn(log, "info").mockImplementation(() => {});
    try {
      const input = { type: "stream.engine.input.request", sessionId: "engine-1" };
      handler(STREAM_RELAY_FORWARD_COMMAND)({ sender: owner }, input);
      expect(forwarded).toEqual([input]);
      expect(info).not.toHaveBeenCalled();
      handler(STREAM_RELAY_FORWARD_COMMAND)(
        { sender: owner },
        { type: "stream.engine.stop", payload: { sessionId: "engine-1" } },
      );
      expect(info).toHaveBeenCalledOnce();
    } finally {
      info.mockRestore();
    }
  });

  test("only the owning window forwards commands, and its teardown stops the host", async () => {
    const { service, forwarded, updates, state } = fakeService();
    registerStreamRelayIpc({
      isTrustedRequest: () => true,
      service,
      resolveLocalServerId: async () => "srv-local",
    });
    const owner = webContents(1);
    const other = webContents(2);
    await handler(STREAM_RELAY_START_COMMAND)(
      { sender: owner },
      { serverId: "srv-local", apps: APPS },
    );

    const command = { type: "stream.engine.stop", payload: { sessionId: "engine-1" } };
    expect(handler(STREAM_RELAY_FORWARD_COMMAND)({ sender: other }, command)).toEqual({
      ok: false,
    });
    expect(forwarded).toHaveLength(0);
    expect(handler(STREAM_RELAY_FORWARD_COMMAND)({ sender: owner }, command)).toEqual({ ok: true });
    expect(forwarded).toEqual([command]);

    expect(await handler(STREAM_RELAY_UPDATE_COMMAND)({ sender: other }, { apps: [] })).toEqual({
      ok: false,
    });
    expect(updates).toHaveLength(0);
    expect(await handler(STREAM_RELAY_UPDATE_COMMAND)({ sender: owner }, { apps: [] })).toEqual({
      ok: true,
    });
    expect(updates).toEqual([[]]);

    owner.emitDestroyed();
    await vi.waitFor(() => expect(state.stopped).toBe(1));
  });

  test("a second window cannot replace the capture owner, and can take over after it closes", async () => {
    const { service, starts, state, forwarded } = fakeService();
    const cleanup = registerStreamRelayIpc({
      isTrustedRequest: () => true,
      service,
      resolveLocalServerId: async () => "srv-local",
    });
    try {
      const owner = webContents(1);
      const other = webContents(2);
      const start = handler(STREAM_RELAY_START_COMMAND);
      const input = { serverId: "srv-local", apps: APPS };
      expect(await start({ sender: owner }, input)).toEqual({ ok: true });
      for (let poll = 0; poll < 3; poll++) {
        expect(await start({ sender: other }, input)).toEqual({ ok: false });
        expect(await start({ sender: owner }, input)).toEqual({ ok: true });
      }
      expect(starts).toHaveLength(1);
      expect(state.stopped).toBe(0);
      expect(handler(STREAM_RELAY_STATUS_COMMAND)({ sender: owner })).toEqual({ active: true });
      expect(handler(STREAM_RELAY_FORWARD_COMMAND)({ sender: other }, {})).toEqual({ ok: false });
      expect(forwarded).toHaveLength(0);
      owner.emitDestroyed();
      expect(await start({ sender: other }, input)).toEqual({ ok: true });
      expect(starts).toHaveLength(2);
      expect(state.stopped).toBe(1);
      expect(handler(STREAM_RELAY_STATUS_COMMAND)({ sender: other })).toEqual({ active: true });
    } finally {
      await cleanup();
    }
  });

  test("the current window can restore an inactive engine without another window taking over", async () => {
    const { service, starts } = fakeService();
    let active = true;
    service.isActive = () => active;
    const cleanup = registerStreamRelayIpc({
      isTrustedRequest: () => true,
      service,
      resolveLocalServerId: async () => "srv-local",
    });
    try {
      const owner = webContents(1);
      const start = handler(STREAM_RELAY_START_COMMAND);
      const input = { serverId: "srv-local", apps: APPS };
      expect(await start({ sender: owner }, input)).toEqual({ ok: true });
      active = false;
      expect(await start({ sender: webContents(2) }, input)).toEqual({ ok: false });
      expect(await start({ sender: owner }, input)).toEqual({ ok: true });
      expect(starts).toHaveLength(2);
    } finally {
      await cleanup();
    }
  });

  test("startup reserves ownership and accepts its registration before enumeration finishes", async () => {
    const { service, forwarded } = fakeService();
    let finish!: () => void;
    service.start = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const cleanup = registerStreamRelayIpc({
      isTrustedRequest: () => true,
      service,
      resolveLocalServerId: async () => "srv-local",
    });
    const owner = webContents(1);
    const other = webContents(2);
    const start = handler(STREAM_RELAY_START_COMMAND);
    const input = { serverId: "srv-local", apps: APPS };
    const starting = start({ sender: owner }, input);
    await vi.waitFor(() => expect(service.start).toHaveBeenCalledTimes(1));
    try {
      expect(await start({ sender: other }, input)).toEqual({ ok: false });
      const response = { type: "stream.engine.register.response", requestId: "register-1" };
      expect(handler(STREAM_RELAY_FORWARD_COMMAND)({ sender: owner }, response)).toEqual({
        ok: true,
      });
      expect(forwarded).toEqual([response]);
    } finally {
      finish();
      await starting;
      await cleanup();
    }
  });

  test("closing during startup serializes the old stop before the replacement start", async () => {
    const { service } = fakeService();
    const operations: string[] = [];
    let finish!: () => void;
    service.start = vi
      .fn()
      .mockImplementationOnce(() => {
        operations.push("old start");
        return new Promise<void>((resolve) => {
          finish = resolve;
        });
      })
      .mockImplementationOnce(async () => {
        operations.push("new start");
      });
    service.stop = async () => {
      operations.push("stop");
    };
    const cleanup = registerStreamRelayIpc({
      isTrustedRequest: () => true,
      service,
      resolveLocalServerId: async () => "srv-local",
    });
    const owner = webContents(1);
    const start = handler(STREAM_RELAY_START_COMMAND);
    const input = { serverId: "srv-local", apps: APPS };
    const starting = start({ sender: owner }, input);
    await vi.waitFor(() => expect(service.start).toHaveBeenCalledTimes(1));
    try {
      owner.emitDestroyed();
      const replacement = start({ sender: webContents(2) }, input);
      expect(operations).toEqual(["old start"]);
      finish();
      expect(await starting).toEqual({ ok: false });
      expect(await replacement).toEqual({ ok: true });
      expect(operations).toEqual(["old start", "stop", "new start"]);
    } finally {
      finish();
      await starting;
      await cleanup();
    }
  });

  test("failed startup releases its reservation for another trusted window", async () => {
    const { service, starts } = fakeService();
    const originalStart = service.start;
    service.start = vi
      .fn()
      .mockRejectedValueOnce(new Error("capture unavailable"))
      .mockImplementation(originalStart);
    const cleanup = registerStreamRelayIpc({
      isTrustedRequest: () => true,
      service,
      resolveLocalServerId: async () => "srv-local",
    });
    try {
      const start = handler(STREAM_RELAY_START_COMMAND);
      const input = { serverId: "srv-local", apps: APPS };
      await expect(start({ sender: webContents(1) }, input)).rejects.toThrow("capture unavailable");
      expect(await start({ sender: webContents(2) }, input)).toEqual({ ok: true });
      expect(starts).toHaveLength(1);
    } finally {
      await cleanup();
    }
  });

  test("Electron display events invalidate bound screen geometry and re-enumerate", async () => {
    if (process.platform !== "win32" && process.platform !== "darwin") return;
    fixture.getSources.mockResolvedValue([{ id: "screen:1:0", name: "Screen 1", display_id: "1" }]);
    const cleanup = registerStreamRelayIpc({
      isTrustedRequest: () => true,
      resolveLocalServerId: async () => "srv-local",
    });
    try {
      await handler(STREAM_RELAY_START_COMMAND)(
        { sender: webContents() },
        { serverId: "srv-local", apps: [] },
      );
      const registry = fixture.createHost.mock.calls[0][0].registry;
      const screenId = `desktop-screen-${1}`;
      expect(registry.resolveTarget(screenId)).toMatchObject({ displayId: "1" });

      // A metrics change is the synchronous deny, before any enumeration runs.
      emitScreenEvent("display-metrics-changed");
      expect(registry.desktopScreensUncertain()).toBe(true);
      expect(registry.resolveTarget(screenId)).toBeNull();
      expect(registry.listDesktopScreens()).toHaveLength(1);

      await settleScreens();
      expect(registry.desktopScreensUncertain()).toBe(false);
      expect(registry.resolveTarget(screenId)).toMatchObject({ displayId: "1" });

      // Removal follows the same deny-then-revalidate path.
      emitScreenEvent("display-removed");
      expect(registry.resolveTarget(screenId)).toBeNull();
      await settleScreens();
      expect(registry.resolveTarget(screenId)).toMatchObject({ displayId: "1" });
    } finally {
      await cleanup();
    }
  });

  test("a display event after the host stops cannot refresh a dead host", async () => {
    const cleanup = registerStreamRelayIpc({
      isTrustedRequest: () => true,
      resolveLocalServerId: async () => "srv-local",
    });
    await handler(STREAM_RELAY_START_COMMAND)(
      { sender: webContents() },
      { serverId: "srv-local", apps: [] },
    );
    await cleanup();
    const enumerations = fixture.getSources.mock.calls.length;
    emitScreenEvent("display-added");
    await settleScreens();
    expect(fixture.getSources).toHaveBeenCalledTimes(enumerations);
    // Every display listener was removed, so a later event reaches nobody.
    expect([...fixture.screenListeners.values()].map((set) => set.size)).toEqual([0, 0, 0]);
  });

  test("a reload releases ownership, and cleanup removes handlers", async () => {
    const { service, state } = fakeService();
    const cleanup = registerStreamRelayIpc({
      isTrustedRequest: () => true,
      service,
      resolveLocalServerId: async () => "srv-local",
    });
    const sender = webContents();
    await handler(STREAM_RELAY_START_COMMAND)({ sender }, { serverId: "srv-local", apps: APPS });
    expect(handler(STREAM_RELAY_STATUS_COMMAND)({ sender })).toEqual({ active: true });
    sender.emitNavigation(true);
    await vi.waitFor(() => expect(state.stopped).toBe(1));
    expect(handler(STREAM_RELAY_STATUS_COMMAND)({ sender })).toEqual({ active: false });
    sender.emitNavigation(false);
    expect(state.stopped).toBe(1);

    await cleanup();
    expect(state.stopped).toBe(2);
    expect(fixture.handlers.size).toBe(0);
  });
});
