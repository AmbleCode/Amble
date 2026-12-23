import { describe, expect, test, vi } from "vitest";
import type {
  StreamInputEvent,
  StreamInputOutcome,
  StreamSignal,
} from "@getpaseo/protocol/remote-desktop";
import { unavailableInputSink, WindowCapturePipeline } from "./capture-window.js";
import type {
  CaptureWindowChannel,
  CaptureWindowHandle,
  CaptureWindowLimits,
  ScreenTopologySource,
} from "./capture-window.js";
import type { CaptureTarget } from "./source-registry.js";
import type { StreamCaptureStart } from "./engine.js";

function fakeWindow(options?: { peerState?: boolean }) {
  const listeners = new Map<CaptureWindowChannel, Set<() => void>>();
  const signalListeners = new Set<(signal: StreamSignal) => void>();
  const peerListeners = new Set<(state: string) => void>();
  const sentSignals: StreamSignal[] = [];
  const closed = vi.fn();
  const load = vi.fn(async () => {});
  const selectSource = vi.fn();
  const limits: CaptureWindowLimits[] = [];
  const iceServers: Array<readonly { urls: string | string[] }[]> = [];
  const window: CaptureWindowHandle = {
    load,
    selectSource,
    setLimits: (next) => {
      limits.push(next);
    },
    setIceServers: (next) => {
      iceServers.push(next);
    },
    on: (channel, listener) => {
      const set = listeners.get(channel) ?? new Set<() => void>();
      set.add(listener);
      listeners.set(channel, set);
      return () => set.delete(listener);
    },
    onSignal: (listener) => {
      signalListeners.add(listener);
      return () => signalListeners.delete(listener);
    },
    // A legacy factory simply omits the seam.
    ...(options?.peerState === false
      ? {}
      : {
          onPeerState: (listener: (state: string) => void) => {
            peerListeners.add(listener);
            return () => peerListeners.delete(listener);
          },
        }),
    sendSignal: (signal) => {
      sentSignals.push(signal);
    },
    close: closed,
  };
  return {
    window,
    closed,
    load,
    selectSource,
    sentSignals,
    limits,
    iceServers,
    emit: (channel: CaptureWindowChannel) => {
      for (const listener of Array.from(listeners.get(channel) ?? [])) listener();
    },
    emitSignal: (signal: StreamSignal) => {
      for (const listener of Array.from(signalListeners)) listener(signal);
    },
    emitPeer: (state: string) => {
      for (const listener of Array.from(peerListeners)) listener(state);
    },
    peerListeners,
  };
}

function rig(input?: {
  applyInput?: () => StreamInputOutcome;
  resolve?: (id: string) => CaptureTarget | null;
  readyTimeoutMs?: number;
  /** Omit the seam entirely to prove a legacy factory still works. */
  legacyWindow?: boolean;
  startSession?: (sessionId: string, target: Record<string, unknown>) => unknown;
  screenTopology?: ScreenTopologySource;
}) {
  const windows: ReturnType<typeof fakeWindow>[] = [];
  const ended: string[] = [];
  const signals: StreamSignal[] = [];
  const applyInput = vi.fn((_event: StreamInputEvent) =>
    (input?.applyInput ?? (() => ({ status: "accepted" as const })))(),
  );
  const startSession = vi.fn((sessionId: string, target: Record<string, unknown>) =>
    input?.startSession ? input.startSession(sessionId, target) : true,
  );
  const endSession = vi.fn();
  const createWindow = vi.fn(async (_options?: { systemAudio?: boolean }) => {
    const created = fakeWindow(input?.legacyWindow === true ? { peerState: false } : undefined);
    windows.push(created);
    return created.window;
  });
  const pipeline = new WindowCapturePipeline({
    windows: {
      create: createWindow,
    },
    input: {
      applyInput: (_sessionId, event) => applyInput(event),
      startSession,
      endSession,
    },
    resolveSource: input?.resolve ?? (() => ({ rawSourceId: "window:42:0", label: "My Game" })),
    ...(input?.readyTimeoutMs !== undefined ? { readyTimeoutMs: input.readyTimeoutMs } : {}),
    ...(input?.screenTopology ? { screenTopology: input.screenTopology } : {}),
  });
  const start: StreamCaptureStart = {
    sessionId: "session-1",
    sourceId: "win-abc123",
    encoder: "software",
    grant: "control",
    onEnded: (reason) => ended.push(reason),
    onSignal: (signal) => signals.push(signal),
  };
  return {
    pipeline,
    windows,
    createWindow,
    ended,
    signals,
    applyInput,
    startSession,
    endSession,
    start,
  };
}

test.each([undefined, false, true])(
  "capture preserves system audio opt-in (%s)",
  async (systemAudio) => {
    const harness = rig({ resolve: () => SCREEN_TARGET });
    const started = harness.pipeline.start({ ...harness.start, systemAudio });
    await flush();
    harness.windows[0]!.emit("capture.ready");
    const handle = await started;
    expect(harness.createWindow).toHaveBeenCalledExactlyOnceWith({
      systemAudio: systemAudio === true,
    });
    await handle.stop();
  },
);

/** A topology owner whose exact target the test changes directly. */
function fakeTopology(initial: CaptureTarget | null) {
  const listeners = new Set<() => void>();
  const topology = {
    target: initial,
    notify() {
      for (const listener of Array.from(listeners)) listener();
    },
    onDesktopTopologyChange(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    resolveTarget: () => topology.target,
    listeners,
  };
  return topology;
}

const SCREEN_TARGET: CaptureTarget = {
  rawSourceId: "screen:0:0",
  displayId: "42",
  screenBounds: { x: 100, y: 50, width: 1440, height: 900 },
};

test.each([true, false, undefined])(
  "secure capture requires an explicit owner flag (%s)",
  async (authority) => {
    const harness = rig({ resolve: () => SCREEN_TARGET });
    const started = harness.pipeline.start({
      ...harness.start,
      allowSecureDesktop: authority,
      grant: "view",
    });
    await flush();
    harness.windows[0]!.emit("capture.ready");
    const handle = await started;
    const options = harness.createWindow.mock.calls[0]?.[0] as {
      secureDesktop?: { control: boolean };
    };
    if (authority === true) expect(options.secureDesktop).toMatchObject({ control: false });
    else expect(options).not.toHaveProperty("secureDesktop");
    await handle.stop();
  },
);

test("saved app windows never acquire secure capture even with an extra owner field", async () => {
  const harness = rig();
  const started = harness.pipeline.start({ ...harness.start, allowSecureDesktop: true });
  await flush();
  harness.windows[0]!.emit("capture.ready");
  const handle = await started;
  expect(harness.createWindow.mock.calls[0]?.[0]).not.toHaveProperty("secureDesktop");
  await handle.stop();
});

/** Starts a control screen session and waits for readiness. */
async function startScreenSession(rigInput: {
  topology: ReturnType<typeof fakeTopology>;
  /** Defaults to the topology's own current target as the selected source. */
  resolve?: () => CaptureTarget | null;
  startSession?: (sessionId: string, target: Record<string, unknown>) => unknown;
}) {
  const harness = rig({
    resolve: rigInput.resolve ?? (() => rigInput.topology.target ?? SCREEN_TARGET),
    screenTopology: rigInput.topology,
    startSession: rigInput.startSession,
  });
  const started = harness.pipeline.start(harness.start);
  await flush();
  harness.windows[0]!.emit("capture.ready");
  const handle = await started;
  return { ...harness, handle };
}

function flush(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

describe("WindowCapturePipeline", () => {
  test("boots the window, waits for readiness, and forwards input", async () => {
    const { pipeline, windows, applyInput, start } = rig();
    const started = pipeline.start(start);
    const created = windows[0]!;
    await flush();
    created.emit("capture.ready");
    const handle = await started;
    expect(created.selectSource).toHaveBeenCalledWith("window:42:0", undefined, false, false);
    expect(created.load).toHaveBeenCalledTimes(1);
    expect(handle.applyInput({ kind: "key", key: "a" })).toEqual({ status: "accepted" });
    expect(applyInput).toHaveBeenCalledTimes(1);
    await handle.stop();
    expect(created.closed).toHaveBeenCalledTimes(1);
  });

  test("sole-display capture forwards view grants and explicit host consent independently", async () => {
    for (const [grant, allowLockedDesktop] of [
      ["view", false],
      ["control", false],
      ["control", true],
    ] as const) {
      const { pipeline, windows, start } = rig({
        resolve: () => ({ rawSourceId: "screen:0:0", displayId: "5" }),
      });
      const started = pipeline.start({ ...start, grant, allowLockedDesktop });
      const created = windows[0]!;
      await flush();
      created.emit("capture.ready");
      const handle = await started;
      expect(created.selectSource).toHaveBeenCalledWith(
        "screen:0:0",
        "5",
        grant === "view",
        allowLockedDesktop,
      );
      await handle.stop();
    }
  });

  test("applies the host-clamped per-session limits before the page loads", async () => {
    const { pipeline, windows, start } = rig();
    const started = pipeline.start({
      ...start,
      maxWidth: 1280,
      maxHeight: 720,
      maxBitrateKbps: 8000,
      maxFrameRate: 60,
      videoPreference: "motion",
    });
    const created = windows[0]!;
    await flush();
    created.emit("capture.ready");
    await started;
    expect(created.limits).toEqual([
      {
        maxWidth: 1280,
        maxHeight: 720,
        maxBitrateKbps: 8000,
        maxFrameRate: 60,
        videoPreference: "motion",
      },
    ]);
    expect(created.load).toHaveBeenCalledTimes(1);
  });

  test("applies host ICE servers and binds the capture target for input", async () => {
    const { pipeline, windows, start, startSession, endSession } = rig();
    const started = pipeline.start({
      ...start,
      iceServers: [{ urls: "turn:relay.example", username: "user", credential: "secret" }],
    });
    const created = windows[0]!;
    await flush();
    created.emit("capture.ready");
    const handle = await started;
    expect(created.iceServers).toEqual([
      [{ urls: "turn:relay.example", username: "user", credential: "secret" }],
    ]);
    expect(startSession).toHaveBeenCalledWith(
      "session-1",
      expect.objectContaining({ label: "My Game", onUnavailable: expect.any(Function) }),
    );
    await handle.stop();
    expect(endSession).toHaveBeenCalledWith("session-1");
  });

  test("an unknown opaque source fails closed before any window exists", async () => {
    const { pipeline, windows, start } = rig({ resolve: () => null });
    await expect(pipeline.start(start)).rejects.toThrow("STREAM_SIBLING_DENIED");
    expect(windows).toHaveLength(0);
  });

  test("a renderer failure tears the window down and rejects", async () => {
    const { pipeline, windows, start } = rig();
    const started = pipeline.start(start);
    const created = windows[0]!;
    await flush();
    created.emit("capture.failed");
    await expect(started).rejects.toThrow("STREAM_UNAVAILABLE");
    expect(created.closed).toHaveBeenCalledTimes(1);
  });

  test("a window that never reports readiness times out and closes", async () => {
    const { pipeline, windows, start } = rig({ readyTimeoutMs: 5 });
    await expect(pipeline.start(start)).rejects.toThrow("STREAM_UNAVAILABLE");
    expect(windows[0]!.closed).toHaveBeenCalledTimes(1);
  });

  test("capture ending on its own reports once and refuses later input", async () => {
    const { pipeline, windows, ended, start } = rig();
    const started = pipeline.start(start);
    const created = windows[0]!;
    await flush();
    created.emit("capture.ready");
    const handle = await started;
    created.emit("capture.ended");
    created.emit("capture.ended");
    expect(ended).toEqual(["source-ended"]);
    expect(handle.applyInput({ kind: "key", key: "a" })).toEqual({
      status: "denied",
      code: "STREAM_REVOKED",
    });
  });

  test("stop closes the window without reporting an end", async () => {
    const { pipeline, windows, ended, start } = rig();
    const started = pipeline.start(start);
    const created = windows[0]!;
    await flush();
    created.emit("capture.ready");
    const handle = await started;
    await handle.stop();
    expect(created.closed).toHaveBeenCalledTimes(1);
    expect(ended).toEqual([]);
  });

  test("stop releases held keyboard and mouse input before unbinding", async () => {
    const { pipeline, windows, start, applyInput, endSession } = rig();
    const started = pipeline.start(start);
    await flush();
    windows[0]!.emit("capture.ready");
    const handle = await started;
    handle.applyInput({ kind: "key", key: "Shift", down: true });
    handle.applyInput({ kind: "pointer", x: 8192, y: 8192, space: "normalized", down: true });
    await handle.stop();
    expect(applyInput.mock.calls.map(([event]) => event)).toEqual([
      { kind: "key", key: "Shift", down: true },
      { kind: "pointer", x: 8192, y: 8192, space: "normalized", down: true },
      { kind: "key", key: "Shift", down: false },
      { kind: "pointer", x: 8192, y: 8192, space: "normalized", down: false },
    ]);
    expect(endSession).toHaveBeenCalledOnce();
  });

  test("stop cancels a pen stroke, touch contacts and a relative button the session still holds", async () => {
    const { pipeline, windows, start, applyInput } = rig();
    const started = pipeline.start(start);
    await flush();
    windows[0]!.emit("capture.ready");
    const handle = await started;
    handle.applyInput({ kind: "pointer-relative", dx: 0, dy: 0, button: "right", down: true });
    handle.applyInput({ kind: "pen", phase: "down", x: 1, y: 2, space: "normalized" });
    handle.applyInput({ kind: "pen", phase: "move", x: 3, y: 4, space: "normalized" });
    handle.applyInput({ kind: "touch", phase: "down", id: 0, x: 1, y: 1, space: "normalized" });
    handle.applyInput({ kind: "touch", phase: "down", id: 4, x: 2, y: 2, space: "normalized" });
    handle.applyInput({ kind: "touch", phase: "up", id: 0, x: 1, y: 1, space: "normalized" });
    await handle.stop();
    expect(applyInput.mock.calls.map(([event]) => event).slice(6)).toEqual([
      { kind: "pointer-relative", dx: 0, dy: 0, button: "right", down: false },
      { kind: "pen", phase: "cancel", x: 3, y: 4, space: "normalized" },
      { kind: "touch", phase: "cancel", id: 4, x: 2, y: 2, space: "normalized" },
    ]);
  });

  test("a finished stroke and a lifted contact leave nothing to cancel", async () => {
    const { pipeline, windows, start, applyInput } = rig();
    const started = pipeline.start(start);
    await flush();
    windows[0]!.emit("capture.ready");
    const handle = await started;
    handle.applyInput({ kind: "pen", phase: "down", x: 1, y: 2, space: "normalized" });
    handle.applyInput({ kind: "pen", phase: "up", x: 1, y: 2, space: "normalized" });
    handle.applyInput({ kind: "pen", phase: "hover", x: 5, y: 5, space: "normalized" });
    await handle.stop();
    expect(applyInput).toHaveBeenCalledTimes(3);
  });

  test("signals flow both ways and stop after capture ends", async () => {
    const { pipeline, windows, signals, start } = rig();
    const started = pipeline.start(start);
    const created = windows[0]!;
    await flush();
    created.emit("capture.ready");
    const handle = await started;

    created.emitSignal({ kind: "offer", sdp: "v=0" });
    expect(signals).toEqual([{ kind: "offer", sdp: "v=0" }]);

    expect(handle.signal({ kind: "answer", sdp: "v=0" })).toBe(true);
    expect(created.sentSignals).toEqual([{ kind: "answer", sdp: "v=0" }]);

    created.emit("capture.ended");
    expect(handle.signal({ kind: "answer", sdp: "v=0" })).toBe(false);
    expect(created.sentSignals).toHaveLength(1);
  });

  test("the unavailable input sink denies control input explicitly", () => {
    expect(unavailableInputSink().applyInput("session-1", { kind: "key", key: "a" })).toEqual({
      status: "denied",
      code: "STREAM_UNAVAILABLE",
    });
  });

  test("releases the exact held key event including its physical code", async () => {
    const { pipeline, windows, start, applyInput } = rig();
    const started = pipeline.start(start);
    await flush();
    windows[0]!.emit("capture.ready");
    const handle = await started;
    handle.applyInput({ kind: "key", key: "a", code: "KeyA", down: true });
    // A keyup can report a different key for the same physical press.
    handle.applyInput({ kind: "key", key: "A", down: false });
    await handle.stop();
    expect(applyInput.mock.calls.map(([event]) => event)).toEqual([
      { kind: "key", key: "a", code: "KeyA", down: true },
      { kind: "key", key: "A", down: false },
      { kind: "key", key: "a", code: "KeyA", down: false },
    ]);
  });
});

describe("capture peer state", () => {
  test("a factory without the seam keeps accepting input and disposing cleanly", async () => {
    const harness = rig({ legacyWindow: true });
    const started = harness.pipeline.start(harness.start);
    await flush();
    harness.windows[0]!.emit("capture.ready");
    const handle = await started;
    expect(handle.applyInput({ kind: "key", key: "a" })).toEqual({ status: "accepted" });
    await expect(handle.stop()).resolves.toBeUndefined();
    expect(harness.windows[0]!.closed).toHaveBeenCalledTimes(1);
  });

  test("disconnected releases held input at once and denies until connected", async () => {
    const { pipeline, windows, start, applyInput } = rig();
    const started = pipeline.start(start);
    await flush();
    const created = windows[0]!;
    created.emit("capture.ready");
    const handle = await started;
    handle.applyInput({ kind: "key", key: "Shift", down: true });

    created.emitPeer("disconnected");
    expect(applyInput.mock.calls.map(([event]) => event)).toEqual([
      { kind: "key", key: "Shift", down: true },
      { kind: "key", key: "Shift", down: false },
    ]);
    expect(handle.applyInput({ kind: "key", key: "a" })).toEqual({
      status: "denied",
      code: "STREAM_UNAVAILABLE",
    });

    created.emitPeer("connected");
    expect(handle.applyInput({ kind: "key", key: "a" })).toEqual({ status: "accepted" });
  });

  test("new, connecting and unknown states never widen authorization", async () => {
    const { pipeline, windows, start } = rig();
    const started = pipeline.start(start);
    await flush();
    const created = windows[0]!;
    created.emit("capture.ready");
    const handle = await started;

    for (const state of ["new", "connecting", "something-else"]) {
      created.emitPeer(state);
      expect(handle.applyInput({ kind: "key", key: "a" })).toEqual({ status: "accepted" });
    }
    // A permissive-looking state must not re-enable a denied session.
    created.emitPeer("disconnected");
    created.emitPeer("new");
    created.emitPeer("connecting");
    expect(handle.applyInput({ kind: "key", key: "a" })).toEqual({
      status: "denied",
      code: "STREAM_UNAVAILABLE",
    });
  });

  test("failed ends the capture once and disposes the window", async () => {
    const { pipeline, windows, ended, start } = rig();
    const started = pipeline.start(start);
    await flush();
    const created = windows[0]!;
    created.emit("capture.ready");
    const handle = await started;

    created.emitPeer("failed");
    created.emitPeer("failed");
    expect(ended).toEqual(["capture-error"]);
    expect(created.closed).toHaveBeenCalledTimes(1);
    expect(created.peerListeners.size).toBe(0);
    // A later stop must not close the window a second time.
    await handle.stop();
    expect(created.closed).toHaveBeenCalledTimes(1);
  });

  test("a natural end unsubscribes the peer listener and closes the window", async () => {
    const { pipeline, windows, ended, start } = rig();
    const started = pipeline.start(start);
    await flush();
    const created = windows[0]!;
    created.emit("capture.ready");
    const handle = await started;

    created.emit("capture.ended");
    expect(ended).toEqual(["source-ended"]);
    expect(created.peerListeners.size).toBe(0);
    expect(created.closed).toHaveBeenCalledTimes(1);
    await handle.stop();
    expect(created.closed).toHaveBeenCalledTimes(1);
  });
});

describe("screen topology revalidation", () => {
  test("an uncertain target denies input and releases held keys before unbinding", async () => {
    const topology = fakeTopology(SCREEN_TARGET);
    const { handle, applyInput, endSession, startSession } = await startScreenSession({ topology });
    expect(handle.applyInput({ kind: "pointer", x: 1, y: 1, space: "normalized" })).toEqual({
      status: "accepted",
    });
    handle.applyInput({ kind: "key", key: "w", down: true });
    applyInput.mockClear();
    startSession.mockClear();

    // The event that precedes enumeration: the target is no longer confirmed.
    topology.target = null;
    topology.notify();

    expect(handle.applyInput({ kind: "pointer", x: 2, y: 2, space: "normalized" })).toEqual({
      status: "denied",
      code: "STREAM_UNAVAILABLE",
    });
    expect(applyInput.mock.calls.map(([event]) => event)).toEqual([
      { kind: "key", key: "w", down: false },
    ]);
    expect(endSession).toHaveBeenCalledWith("session-1");
    // Nothing is rebound while the mapping is unknown.
    expect(startSession).not.toHaveBeenCalled();
  });

  test("a fresh exact target rebinds the same session and resumes input", async () => {
    const topology = fakeTopology(SCREEN_TARGET);
    const { handle, endSession, startSession } = await startScreenSession({ topology });
    const binds = startSession.mock.calls.length;

    topology.target = null;
    topology.notify();
    expect(handle.applyInput({ kind: "key", key: "a" })).toEqual({
      status: "denied",
      code: "STREAM_UNAVAILABLE",
    });

    topology.target = {
      rawSourceId: "screen:0:0",
      displayId: "42",
      screenBounds: { x: 100, y: 50, width: 1440, height: 900 },
    };
    topology.notify();
    await flush();

    expect(startSession).toHaveBeenCalledTimes(binds + 1);
    expect(startSession.mock.calls.at(-1)?.[0]).toBe("session-1");
    expect(startSession.mock.calls.at(-1)?.[1]).toMatchObject({
      rawSourceId: "screen:0:0",
      screenBounds: { x: 100, y: 50, width: 1440, height: 900 },
    });
    expect(endSession).toHaveBeenCalledWith("session-1");
    expect(handle.applyInput({ kind: "key", key: "a" })).toEqual({ status: "accepted" });
  });

  test("changed geometry rebinds with the fresh bounds", async () => {
    const topology = fakeTopology(SCREEN_TARGET);
    const { handle, startSession } = await startScreenSession({ topology });

    topology.target = {
      rawSourceId: "screen:0:0",
      displayId: "42",
      // Scale or resolution change: same display, different geometry.
      screenBounds: { x: 200, y: 100, width: 2880, height: 1800 },
    };
    topology.notify();
    await flush();

    // A real rebind happened, not just a permission check.
    expect(startSession).toHaveBeenCalledTimes(2);
    expect(startSession.mock.calls.at(-1)?.[1]).toMatchObject({
      screenBounds: { x: 200, y: 100, width: 2880, height: 1800 },
    });
    expect(handle.applyInput({ kind: "key", key: "a" })).toEqual({ status: "accepted" });
  });

  test("a neighboring display moving keeps the session and its held input", async () => {
    const topology = fakeTopology(SCREEN_TARGET);
    const { handle, applyInput, endSession, startSession } = await startScreenSession({ topology });
    const binds = startSession.mock.calls.length;
    handle.applyInput({ kind: "key", key: "w", down: true });
    applyInput.mockClear();

    // The selected display is unchanged; a different one moved to a new origin.
    topology.target = {
      rawSourceId: "screen:0:0",
      displayId: "42",
      screenBounds: { x: 100, y: 50, width: 1440, height: 900 },
    };
    topology.notify();
    await flush();

    expect(applyInput).not.toHaveBeenCalled();
    expect(endSession).not.toHaveBeenCalled();
    expect(startSession).toHaveBeenCalledTimes(binds);
    expect(handle.applyInput({ kind: "key", key: "a" })).toEqual({ status: "accepted" });
  });

  test("a changed raw capture source stays denied instead of diverging", async () => {
    const topology = fakeTopology(SCREEN_TARGET);
    const { handle, startSession } = await startScreenSession({ topology });
    const binds = startSession.mock.calls.length;

    // Same display id, different Electron source: the still-captured stream
    // and a new input mapping would no longer describe the same surface.
    topology.target = {
      rawSourceId: "screen:1:0",
      displayId: "42",
      screenBounds: { x: 100, y: 50, width: 1440, height: 900 },
    };
    topology.notify();
    await flush();

    expect(startSession).toHaveBeenCalledTimes(binds);
    expect(handle.applyInput({ kind: "key", key: "a" })).toEqual({
      status: "denied",
      code: "STREAM_UNAVAILABLE",
    });
  });

  test("a saved app window keeps its bound path and is never suspended", async () => {
    const topology = fakeTopology(SCREEN_TARGET);
    const harness = rig({
      resolve: () => ({ rawSourceId: "window:42:0", label: "My Game" }),
      screenTopology: topology,
    });
    const started = harness.pipeline.start(harness.start);
    await flush();
    harness.windows[0]!.emit("capture.ready");
    const handle = await started;
    const appBinds = harness.startSession.mock.calls.length;

    // Screen topology changed while this app session is bound.
    topology.target = null;
    topology.notify();
    await flush();

    // No subscription, no release, no rebind, and control still works.
    expect(topology.listeners.size).toBe(0);
    expect(harness.applyInput).not.toHaveBeenCalled();
    expect(harness.startSession).toHaveBeenCalledTimes(appBinds);
    expect(handle.applyInput({ kind: "key", key: "a" })).toEqual({ status: "accepted" });
  });

  test("a different display identity never substitutes for the selected screen", async () => {
    const topology = fakeTopology(SCREEN_TARGET);
    const { handle, startSession } = await startScreenSession({ topology });
    const binds = startSession.mock.calls.length;

    topology.target = {
      rawSourceId: "screen:1:0",
      displayId: "99",
      screenBounds: { x: 0, y: 0, width: 1920, height: 1080 },
    };
    topology.notify();
    await flush();

    expect(startSession).toHaveBeenCalledTimes(binds);
    expect(handle.applyInput({ kind: "key", key: "a" })).toEqual({
      status: "denied",
      code: "STREAM_UNAVAILABLE",
    });
  });

  test("non-finite or zero-area geometry is treated as uncertain", async () => {
    for (const screenBounds of [
      { x: 100, y: 50, width: Number.NaN, height: 900 },
      { x: Number.POSITIVE_INFINITY, y: 50, width: 1440, height: 900 },
      { x: 100, y: 50, width: 0, height: 900 },
      { x: 100, y: 50, width: 1440, height: -1 },
    ]) {
      const topology = fakeTopology(SCREEN_TARGET);
      const { handle, startSession } = await startScreenSession({ topology });
      const binds = startSession.mock.calls.length;
      topology.target = { rawSourceId: "screen:0:0", displayId: "42", screenBounds };
      topology.notify();
      await flush();
      expect(startSession).toHaveBeenCalledTimes(binds);
      expect(handle.applyInput({ kind: "key", key: "a" })).toEqual({
        status: "denied",
        code: "STREAM_UNAVAILABLE",
      });
      await handle.stop();
    }
  });

  test("a negative origin with positive area is a valid mapping", async () => {
    const topology = fakeTopology({
      rawSourceId: "screen:1:0",
      displayId: "77",
      screenBounds: { x: -1280, y: -300, width: 1280, height: 1024 },
    });
    const { handle, startSession } = await startScreenSession({ topology });
    expect(startSession).toHaveBeenCalledTimes(1);
    expect(handle.applyInput({ kind: "key", key: "a" })).toEqual({ status: "accepted" });
  });

  test("a rebind the host refuses stays denied", async () => {
    const topology = fakeTopology(SCREEN_TARGET);
    let allow = true;
    const { handle } = await startScreenSession({
      topology,
      startSession: () => allow,
    });
    allow = false;
    topology.target = {
      rawSourceId: "screen:0:0",
      displayId: "42",
      screenBounds: { x: 200, y: 100, width: 2880, height: 1800 },
    };
    topology.notify();
    await flush();
    expect(handle.applyInput({ kind: "key", key: "a" })).toEqual({
      status: "denied",
      code: "STREAM_UNAVAILABLE",
    });
  });

  test("a rejecting rebind stays denied instead of throwing", async () => {
    const topology = fakeTopology(SCREEN_TARGET);
    // The initial bind succeeds; the replacement bind rejects.
    const { handle } = await startScreenSession({
      topology,
      startSession: (_sessionId, target) =>
        target.screenBounds?.width === 2880 ? Promise.reject(new Error("helper-exited")) : true,
    });
    topology.target = {
      rawSourceId: "screen:0:0",
      displayId: "42",
      screenBounds: { x: 200, y: 100, width: 2880, height: 1800 },
    };
    topology.notify();
    await flush();
    expect(handle.applyInput({ kind: "key", key: "a" })).toEqual({
      status: "denied",
      code: "STREAM_UNAVAILABLE",
    });
  });

  test("a stale async rebind cannot resume after a newer topology event", async () => {
    const topology = fakeTopology(SCREEN_TARGET);
    const resolvers: Array<(value: boolean) => void> = [];
    const { handle, startSession } = await startScreenSession({
      topology,
      startSession: (_sessionId, target) =>
        target.screenBounds?.width === 2880
          ? new Promise<boolean>((resolve) => resolvers.push(resolve))
          : true,
    });
    const binds = startSession.mock.calls.length;

    topology.target = {
      rawSourceId: "screen:0:0",
      displayId: "42",
      screenBounds: { x: 200, y: 100, width: 2880, height: 1800 },
    };
    topology.notify();
    // The rebind is serialized behind the binding chain, so let it start.
    await flush();
    expect(startSession).toHaveBeenCalledTimes(binds + 1);

    // A second event lands while the first rebind is still pending.
    topology.target = null;
    topology.notify();
    resolvers.forEach((resolve) => resolve(true));
    await flush();

    expect(handle.applyInput({ kind: "key", key: "a" })).toEqual({
      status: "denied",
      code: "STREAM_UNAVAILABLE",
    });
  });

  test("an event during capture start-up denies input until revalidation", async () => {
    const topology = fakeTopology(SCREEN_TARGET);
    const harness = rig({
      resolve: () => SCREEN_TARGET,
      screenTopology: topology,
    });
    const started = harness.pipeline.start(harness.start);
    await flush();
    // The topology changes while readiness is still pending.
    topology.target = null;
    topology.notify();
    harness.windows[0]!.emit("capture.ready");
    const handle = await started;
    expect(handle.applyInput({ kind: "key", key: "a" })).toEqual({
      status: "denied",
      code: "STREAM_UNAVAILABLE",
    });

    topology.target = SCREEN_TARGET;
    topology.notify();
    await flush();
    expect(handle.applyInput({ kind: "key", key: "a" })).toEqual({ status: "accepted" });
    await handle.stop();
  });

  test("a view grant never subscribes to topology and never rebinds", async () => {
    const topology = fakeTopology(SCREEN_TARGET);
    const harness = rig({
      resolve: () => SCREEN_TARGET,
      screenTopology: topology,
    });
    const started = harness.pipeline.start({ ...harness.start, grant: "view" });
    await flush();
    harness.windows[0]!.emit("capture.ready");
    const handle = await started;
    expect(topology.listeners.size).toBe(0);
    await handle.stop();
  });

  test("stopping unsubscribes from topology so a later event is inert", async () => {
    const topology = fakeTopology(SCREEN_TARGET);
    const { handle, startSession } = await startScreenSession({ topology });
    const binds = startSession.mock.calls.length;
    await handle.stop();
    expect(topology.listeners.size).toBe(0);
    topology.target = {
      rawSourceId: "screen:0:0",
      displayId: "42",
      screenBounds: { x: 200, y: 100, width: 2880, height: 1800 },
    };
    topology.notify();
    await flush();
    expect(startSession).toHaveBeenCalledTimes(binds);
  });
});

describe("portal screen live bitrate", () => {
  const PORTAL_TARGET: CaptureTarget = { rawSourceId: "portal:lease-1", portalLeaseId: "lease-1" };

  async function portalRig(options: { liveBitrateUpdate: boolean }) {
    let authorized = true;
    let target: CaptureTarget | null = PORTAL_TARGET;
    const created = fakeWindow();
    const updateBitrate = vi.fn(async (maxBitrateKbps: number | null) => ({
      status: "applied" as const,
      maxBitrateKbps,
      effectiveMaxBitrateKbps: maxBitrateKbps ?? 50_000,
    }));
    const pipeline = new WindowCapturePipeline({
      windows: {
        ...(options.liveBitrateUpdate ? { liveBitrateUpdate: true as const } : {}),
        create: async () => ({ ...created.window, updateBitrate }),
      },
      input: { applyInput: () => ({ status: "accepted" as const }) },
      resolveSource: () => target,
      authorizePortalLease: () => authorized,
    });
    const started = pipeline.start({
      sessionId: "session-1",
      sourceId: "portal-screen",
      encoder: "software",
      grant: "view",
      onEnded: () => undefined,
      onSignal: () => undefined,
    });
    await flush();
    created.emit("capture.ready");
    const handle = await started;
    return {
      pipeline,
      handle,
      updateBitrate,
      revoke: () => {
        authorized = false;
      },
      retarget: (next: CaptureTarget | null) => {
        target = next;
      },
    };
  }

  test("a live, authorized portal lease changes the sender ceiling", async () => {
    const harness = await portalRig({ liveBitrateUpdate: true });
    expect(harness.pipeline.supportsLiveBitrate("portal-screen")).toBe(true);
    expect(await harness.handle.updateBitrate?.(8000)).toMatchObject({ status: "applied" });
    expect(harness.updateBitrate).toHaveBeenCalledExactlyOnceWith(8000);
    await harness.handle.stop();
  });

  test("a factory without the live-bitrate seam stays unsupported", async () => {
    const harness = await portalRig({ liveBitrateUpdate: false });
    expect(harness.pipeline.supportsLiveBitrate("portal-screen")).toBe(false);
    expect(await harness.handle.updateBitrate?.(8000)).toMatchObject({
      status: "denied",
      reason: "unsupported",
    });
    expect(harness.updateBitrate).not.toHaveBeenCalled();
    await harness.handle.stop();
  });

  test("a revoked or replaced lease is rechecked on every change and never reaches the sender", async () => {
    const harness = await portalRig({ liveBitrateUpdate: true });
    harness.revoke();
    expect(harness.pipeline.supportsLiveBitrate("portal-screen")).toBe(false);
    expect(await harness.handle.updateBitrate?.(8000)).toEqual({
      status: "denied",
      code: "STREAM_REVOKED",
    });
    expect(harness.updateBitrate).not.toHaveBeenCalled();
    await harness.handle.stop();
    const other = await portalRig({ liveBitrateUpdate: true });
    other.retarget({ rawSourceId: "portal:lease-2", portalLeaseId: "lease-2" });
    expect(await other.handle.updateBitrate?.(8000)).toEqual({
      status: "denied",
      code: "STREAM_REVOKED",
    });
    expect(other.updateBitrate).not.toHaveBeenCalled();
    await other.handle.stop();
  });
});
