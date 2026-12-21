import { runInNewContext } from "node:vm";
import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { BrowserWindow, desktopCapturer, ipcMain, screen } from "electron";
import { expect, test, vi } from "vitest";

vi.mock("electron", () => ({
  app: { getAppPath: () => "/test-app", getPath: () => tmpdir() },
  BrowserWindow: vi.fn(),
  desktopCapturer: { getSources: vi.fn() },
  ipcMain: { on: vi.fn(), removeListener: vi.fn(), handle: vi.fn(), removeHandler: vi.fn() },
  screen: { getAllDisplays: vi.fn(), getCursorScreenPoint: vi.fn() },
}));
vi.mock("electron-log/main", () => ({ default: { info: vi.fn() } }));

import {
  canCaptureSystemAudio,
  captureDiagnostic,
  capturePageHtml,
  capturePeerState,
  createElectronCaptureWindowFactory,
  macAudioDisplayId,
  selectCaptureMediaSource,
} from "./electron-capture-window.js";
import type { CaptureWindowHandle } from "./capture-window.js";

test.each([false, true])(
  "only native live tuning changes the saved explicit route policy (%s)",
  async (native) => {
    const sent: string[] = [];
    let parameters = {
      encodings: [{ maxBitrate: 0 }],
      degradationPreference: "maintain-resolution",
    };
    const setParameters = vi.fn(async (value: typeof parameters) => {
      parameters = structuredClone(value);
    });
    const getStats = vi.fn(
      async () =>
        new Map<string, object>([
          ["t", { type: "transport", selectedCandidatePairId: "p" }],
          ["p", { localCandidateId: "l", remoteCandidateId: "r" }],
          ["l", { candidateType: "host" }],
          ["r", { candidateType: "relay" }],
        ]),
    );
    const peer = {
      connectionState: "new",
      onconnectionstatechange: () => {},
      getStats,
      addTrack: vi.fn(),
      getSenders: () => [{ getParameters: () => structuredClone(parameters), setParameters }],
      createOffer: async () => ({ type: "offer", sdp: "offer" }),
      setLocalDescription: async () => {},
      localDescription: { sdp: "offer" },
    };
    const requested = native ? 50_000 : 200_000;
    const script = capturePageHtml(
      { maxBitrateKbps: requested },
      [],
      false,
      false,
      false,
      false,
      false,
      null,
      native,
    ).match(/<script>([\s\S]*?)<\/script>/)![1]!;
    runInNewContext(script, {
      require: () => ({
        ipcRenderer: { on: vi.fn(), send: (channel: string) => sent.push(channel) },
      }),
      navigator: {
        mediaDevices: {
          getDisplayMedia: async () => ({
            getVideoTracks: () => [{ addEventListener: vi.fn(), getSettings: () => ({}) }],
          }),
        },
      },
      RTCPeerConnection: function () {
        return peer;
      },
      window: { addEventListener: vi.fn() },
      setTimeout: vi.fn(() => 1),
      clearTimeout: vi.fn(),
    });
    await vi.waitFor(() => expect(sent).toContain("lyre:capture.ready"));
    peer.connectionState = "connected";
    peer.onconnectionstatechange();
    if (native) await vi.waitFor(() => expect(parameters.encodings[0]!.maxBitrate).toBe(8_000_000));
    else {
      await Promise.resolve();
      expect(parameters.encodings[0]!.maxBitrate).toBe(200_000_000);
      expect(getStats).not.toHaveBeenCalled();
    }
  },
);

test("live bitrate IPC accepts only its capture renderer and exact request, and source changes cancel it", async () => {
  const send = vi.fn();
  const webContents = { id: 901, session: { setDisplayMediaRequestHandler: vi.fn() }, send };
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
    handle.selectSource("screen:1:0", "1", true);
    const pending = handle.updateBitrate!(4_000);
    const request = send.mock.calls.at(-1)![1] as { requestId: string };
    const callback = vi
      .mocked(ipcMain.on)
      .mock.calls.findLast(([channel]) => channel === "lyre:capture.bitrate-result")![1];
    const result = { status: "applied", maxBitrateKbps: 4_000, effectiveMaxBitrateKbps: 4_000 };
    let settled = false;
    void pending.then(() => {
      settled = true;
      return undefined;
    });
    callback({ sender: {} } as Electron.IpcMainEvent, { requestId: request.requestId, result });
    callback({ sender: webContents } as unknown as Electron.IpcMainEvent, {
      requestId: "other",
      result,
    });
    await Promise.resolve();
    expect(settled).toBe(false);
    callback({ sender: webContents } as unknown as Electron.IpcMainEvent, {
      requestId: request.requestId,
      result,
    });
    expect(await pending).toEqual(result);
    const retired = handle.updateBitrate!(null);
    handle.selectSource("screen:2:0", "2", true);
    expect(await retired).toEqual({ status: "denied", code: "STREAM_REVOKED" });
  } finally {
    handle.close();
  }
});

test("live bitrate timeout reports unknown once; close cancels pending capture parameters", async () => {
  vi.useFakeTimers();
  const send = vi.fn();
  vi.mocked(BrowserWindow).mockImplementation(function () {
    return {
      webContents: { id: 902, session: { setDisplayMediaRequestHandler: vi.fn() }, send },
      once: vi.fn(),
      isDestroyed: () => false,
      destroy: vi.fn(),
    } as unknown as BrowserWindow;
  });
  const handle = await createElectronCaptureWindowFactory({ platform: "win32" }).create();
  try {
    handle.selectSource("screen:1:0", "1", true);
    const pending = handle.updateBitrate!(2_000);
    expect(await handle.updateBitrate!(3_000)).toMatchObject({ status: "denied", reason: "busy" });
    await vi.advanceTimersByTimeAsync(5_001);
    expect(await pending).toMatchObject({ status: "denied", reason: "unknown" });
    expect(send).toHaveBeenCalledOnce();
    const closing = handle.updateBitrate!(null);
    handle.close();
    expect(await closing).toEqual({ status: "denied", code: "STREAM_REVOKED" });
  } finally {
    handle.close();
    vi.useRealTimers();
  }
});

test("capture bitrate completion is single-use when acknowledgement and dispatch failure overlap", async () => {
  vi.useFakeTimers();
  const send = vi.fn();
  const webContents = { id: 903, session: { setDisplayMediaRequestHandler: vi.fn() }, send };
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
    handle.selectSource("screen:1:0", "1", true);
    const callback = vi
      .mocked(ipcMain.on)
      .mock.calls.findLast(([channel]) => channel === "lyre:capture.bitrate-result")![1];
    const result = { status: "applied", maxBitrateKbps: 2_000, effectiveMaxBitrateKbps: 2_000 };
    let firstId = "";
    send.mockImplementationOnce((_channel, request: { requestId: string }) => {
      firstId = request.requestId;
      callback({ sender: webContents } as unknown as Electron.IpcMainEvent, {
        requestId: firstId,
        result,
      });
      throw new Error("dispatch-error-after-acknowledgement");
    });
    expect(await handle.updateBitrate!(2_000)).toEqual(result);
    expect(vi.getTimerCount()).toBe(0);
    const next = handle.updateBitrate!(3_000);
    callback({ sender: webContents } as unknown as Electron.IpcMainEvent, {
      requestId: firstId,
      result,
    });
    expect(vi.getTimerCount()).toBe(1);
    expect(await handle.updateBitrate!(4_000)).toMatchObject({ reason: "busy" });
    handle.close();
    expect(await next).toEqual({ status: "denied", code: "STREAM_REVOKED" });
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    handle.close();
    vi.useRealTimers();
  }
});

test("headless cursor sampling belongs to the selected Windows screen and stops on close", async () => {
  vi.useFakeTimers();
  const send = vi.fn();
  const loadFile = vi.fn(async () => {});
  const listeners = new Map<string, () => void>();
  vi.mocked(BrowserWindow).mockImplementation(function () {
    return {
      id: 99,
      webContents: { id: 99, session: { setDisplayMediaRequestHandler: vi.fn() }, send },
      once: (event: string, listener: () => void) => listeners.set(event, listener),
      loadFile,
      isDestroyed: () => false,
      destroy: vi.fn(),
    } as unknown as BrowserWindow;
  });
  vi.mocked(screen.getAllDisplays).mockReturnValue([
    { id: 2, bounds: { x: -1280, y: 100, width: 1280, height: 720 } } as Electron.Display,
  ]);
  vi.mocked(screen.getCursorScreenPoint).mockReturnValue({ x: -640, y: 460 });
  const needsCursorOverlay = vi.fn(async () => true);
  const handle = await createElectronCaptureWindowFactory({
    platform: "win32",
    needsCursorOverlay,
    readCursorImage: async () => null,
  }).create();
  try {
    handle.selectSource("screen:2:0", "2", true);
    await handle.load();
    expect(needsCursorOverlay).toHaveBeenCalledOnce();
    expect(send).toHaveBeenLastCalledWith("lyre:capture.cursor", {
      visible: true,
      x: 0.5,
      y: 0.5,
      screenWidth: 1280,
    });
    vi.mocked(screen.getCursorScreenPoint).mockReturnValue({ x: 0, y: 460 });
    await vi.advanceTimersByTimeAsync(34);
    expect(send).toHaveBeenLastCalledWith("lyre:capture.cursor", { visible: false });
    const calls = send.mock.calls.length;
    handle.close();
    await vi.advanceTimersByTimeAsync(100);
    expect(send).toHaveBeenCalledTimes(calls);
  } finally {
    handle.close();
    for (const [pagePath] of loadFile.mock.calls as unknown as string[][])
      rmSync(pagePath!, { force: true });
    vi.useRealTimers();
  }
});

test("closing during the cursor probe aborts it and never loads a retired capture page", async () => {
  const loadFile = vi.fn(async () => {});
  vi.mocked(BrowserWindow).mockImplementation(function () {
    return {
      id: 101,
      webContents: { id: 101, session: { setDisplayMediaRequestHandler: vi.fn() } },
      once: vi.fn(),
      loadFile,
      isDestroyed: () => false,
      destroy: vi.fn(),
    } as unknown as BrowserWindow;
  });
  let finishProbe!: (value: boolean) => void;
  let signal!: AbortSignal;
  const needsCursorOverlay = (probeSignal?: AbortSignal) => {
    signal = probeSignal!;
    return new Promise<boolean>((resolve) => {
      finishProbe = resolve;
    });
  };
  const handle = await createElectronCaptureWindowFactory({
    platform: "win32",
    needsCursorOverlay,
  }).create();
  handle.selectSource("screen:1:0", "1", true);
  const loading = handle.load();
  handle.close();
  expect(signal.aborted).toBe(true);
  finishProbe(true);
  await loading;
  expect(loadFile).not.toHaveBeenCalled();
});

test("cursor probes and images are reused across capture windows", async () => {
  const loadFile = vi.fn(async () => {});
  let nextId = 150;
  vi.mocked(BrowserWindow).mockImplementation(function () {
    const id = nextId++;
    return {
      id,
      webContents: { id, session: { setDisplayMediaRequestHandler: vi.fn() } },
      once: vi.fn(),
      loadFile,
      isDestroyed: () => false,
      destroy: vi.fn(),
    } as unknown as BrowserWindow;
  });
  const needsCursorOverlay = vi.fn(async () => true);
  const readCursorImage = vi.fn(async () => ({
    width: 32,
    height: 32,
    hotspotX: 0,
    hotspotY: 0,
    png: "iVBORw0KGgo=",
  }));
  const factory = createElectronCaptureWindowFactory({
    platform: "win32",
    needsCursorOverlay,
    readCursorImage,
  });
  const handles: CaptureWindowHandle[] = [];
  try {
    for (let index = 0; index < 2; index++) {
      const handle = await factory.create();
      handle.selectSource("screen:1:0", "1", true);
      await handle.load();
      handles.push(handle);
    }
    expect(needsCursorOverlay).toHaveBeenCalledOnce();
    expect(readCursorImage).toHaveBeenCalledOnce();
    expect(loadFile).toHaveBeenCalledTimes(2);
  } finally {
    for (const handle of handles) handle.close();
    for (const [pagePath] of loadFile.mock.calls as unknown as string[][])
      rmSync(pagePath!, { force: true });
  }
});

test.each(["close", "source change"])("native cursor image cannot outlive %s", async (action) => {
  const loadFile = vi.fn(async () => {});
  vi.mocked(BrowserWindow).mockImplementation(function () {
    return {
      id: 102,
      webContents: { id: 102, session: { setDisplayMediaRequestHandler: vi.fn() } },
      once: vi.fn(),
      loadFile,
      isDestroyed: () => false,
      destroy: vi.fn(),
    } as unknown as BrowserWindow;
  });
  let finishImage!: (value: null) => void;
  const readCursorImage = vi.fn(
    () =>
      new Promise<null>((resolve) => {
        finishImage = resolve;
      }),
  );
  const handle = await createElectronCaptureWindowFactory({
    platform: "win32",
    needsCursorOverlay: async () => true,
    readCursorImage,
  }).create();
  try {
    handle.selectSource("screen:1:0", "1", true);
    const loading = handle.load();
    await vi.waitFor(() => expect(readCursorImage).toHaveBeenCalledOnce());
    if (action === "close") handle.close();
    else handle.selectSource("window:2:0", undefined, true);
    finishImage(null);
    await loading;
    expect(loadFile).not.toHaveBeenCalled();
  } finally {
    handle.close();
  }
});

test.each([
  ["win32", "window:1:0", "1"],
  ["win32", "screen:1:0", undefined],
  ["darwin", "screen:1:0", "1"],
])(
  "cursor fallback does not probe unsupported capture scope %s / %s / %s",
  async (platform, sourceId, displayId) => {
    const loadFile = vi.fn(async () => {});
    vi.mocked(BrowserWindow).mockImplementation(function () {
      return {
        id: 100,
        webContents: { id: 100, session: { setDisplayMediaRequestHandler: vi.fn() } },
        once: vi.fn(),
        loadFile,
        isDestroyed: () => false,
        destroy: vi.fn(),
      } as unknown as BrowserWindow;
    });
    const needsCursorOverlay = vi.fn(async () => true);
    const handle = await createElectronCaptureWindowFactory({
      platform: platform as NodeJS.Platform,
      needsCursorOverlay,
    }).create();
    try {
      handle.selectSource(sourceId!, displayId, true);
      await handle.load();
      expect(needsCursorOverlay).not.toHaveBeenCalled();
    } finally {
      handle.close();
      for (const [pagePath] of loadFile.mock.calls as unknown as string[][])
        rmSync(pagePath!, { force: true });
    }
  },
);

test.each(["detail", "motion"] as const)(
  "headless cursor composition keeps %s capture, audio, static pointer updates and disposal",
  async (videoPreference) => {
    const handlers = new Map<string, (_event: unknown, value: unknown) => void>();
    let dispose!: () => void;
    let sourceEnded!: () => void;
    let frameCallback!: () => void;
    let now = 0;
    const context = {
      drawImage: vi.fn(),
      save: vi.fn(),
      translate: vi.fn(),
      scale: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      closePath: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      restore: vi.fn(),
    };
    const sourceTrack = {
      contentHint: "",
      stop: vi.fn(),
      applyConstraints: vi.fn(async () => {}),
      getSettings: () => ({ width: 800, height: 450 }),
      addEventListener: (_name: string, listener: () => void) => {
        sourceEnded = listener;
      },
    };
    const audio = { stop: vi.fn() };
    const source = {
      getVideoTracks: () => [sourceTrack],
      getAudioTracks: () => [audio],
      getTracks: () => [sourceTrack, audio],
    };
    const composedTrack = {
      contentHint: "",
      stop: vi.fn(),
      requestFrame: vi.fn(),
      addEventListener: vi.fn(),
    };
    const composed = {
      getVideoTracks: () => [composedTrack],
      getAudioTracks: () => [audio],
      getTracks: () => [composedTrack, audio],
      addTrack: vi.fn(),
    };
    const video = {
      videoWidth: 800,
      videoHeight: 450,
      play: vi.fn(async () => {}),
      requestVideoFrameCallback: vi.fn((callback: () => void) => {
        frameCallback = callback;
        return 7;
      }),
      cancelVideoFrameCallback: vi.fn(),
    };
    const canvas = {
      width: 0,
      height: 0,
      getContext: () => context,
      captureStream: vi.fn(() => composed),
    };
    const peer = {
      addTrack: vi.fn(),
      createOffer: vi.fn(async () => ({ type: "offer", sdp: "offer" })),
      setLocalDescription: vi.fn(async () => {}),
      localDescription: { sdp: "offer" },
      close: vi.fn(),
    };
    const sent: string[] = [];
    const timers = new Map<number, () => void>();
    const clearTimeout = vi.fn((id: number) => timers.delete(id));
    const script = capturePageHtml(
      { videoPreference, maxFrameRate: 30 },
      [],
      false,
      false,
      false,
      true,
    ).match(/<script>([\s\S]*?)<\/script>/)?.[1];
    if (!script) throw new Error("Capture script missing");
    runInNewContext(script, {
      require: () => ({
        ipcRenderer: {
          on: (channel: string, handler: (_event: unknown, value: unknown) => void) =>
            handlers.set(channel, handler),
          send: (channel: string) => sent.push(channel),
        },
      }),
      navigator: { mediaDevices: { getDisplayMedia: async () => source } },
      document: { createElement: (kind: string) => (kind === "video" ? video : canvas) },
      performance: { now: () => now },
      setTimeout: (callback: () => void) => {
        timers.set(1, callback);
        return 1;
      },
      clearTimeout,
      RTCPeerConnection: function () {
        return peer;
      },
      window: {
        addEventListener: (_name: string, listener: () => void) => {
          dispose = listener;
        },
      },
    });
    await vi.waitFor(() => expect(sent).toContain("lyre:capture.ready"));
    expect(peer.addTrack).toHaveBeenCalledWith(composedTrack, composed);
    expect(peer.addTrack).not.toHaveBeenCalledWith(sourceTrack, source);
    expect(composed.addTrack).toHaveBeenCalledWith(audio);
    expect(composedTrack.contentHint).toBe(videoPreference === "motion" ? "motion" : "text");
    expect(canvas.captureStream).toHaveBeenCalledWith(0);
    now = 40;
    handlers.get("lyre:capture.cursor")!({}, { visible: true, x: 0.5, y: 0.5, screenWidth: 800 });
    expect(context.translate).toHaveBeenLastCalledWith(400, 225);
    expect(composedTrack.requestFrame).toHaveBeenCalledTimes(2);
    // No new source pixels: a changed host pointer still requests a video frame.
    handlers.get("lyre:capture.cursor")!({}, { visible: true, x: 0.75, y: 0.5, screenWidth: 800 });
    expect(composedTrack.requestFrame).toHaveBeenCalledTimes(2);
    now = 80;
    timers.get(1)!();
    expect(context.translate).toHaveBeenLastCalledWith(600, 225);
    expect(composedTrack.requestFrame).toHaveBeenCalledTimes(3);
    now = 120;
    const shapes = context.translate.mock.calls.length;
    handlers.get("lyre:capture.cursor")!({}, { visible: true, x: NaN, y: 0.5, screenWidth: 800 });
    expect(context.translate).toHaveBeenCalledTimes(shapes);
    sourceEnded();
    expect(sent).toContain("lyre:capture.ended");
    dispose();
    expect(sourceTrack.stop).toHaveBeenCalledOnce();
    expect(composedTrack.stop).toHaveBeenCalledOnce();
    expect(video.cancelVideoFrameCallback).toHaveBeenCalledWith(7);
    const rendered = composedTrack.requestFrame.mock.calls.length;
    frameCallback();
    expect(composedTrack.requestFrame).toHaveBeenCalledTimes(rendered);
  },
);

test("direct cursor frames keep audio, ordered timestamps and bounded frame disposal", async () => {
  const handlers = new Map<string, (_event: unknown, value: unknown) => void>();
  let dispose!: () => void;
  let finishRead!: (value: { done: boolean; value?: object }) => void;
  const frame = (timestamp: number) => ({
    displayWidth: 800,
    displayHeight: 450,
    timestamp,
    close: vi.fn(),
  });
  const first = frame(1000);
  const second = frame(2000);
  const reader = {
    read: vi
      .fn()
      .mockResolvedValueOnce({ done: false, value: first })
      .mockImplementation(
        () =>
          new Promise((resolve) => {
            finishRead = resolve;
          }),
      ),
    cancel: vi.fn(async () => {
      finishRead({ done: true });
    }),
  };
  const writer = { write: vi.fn(async () => {}), abort: vi.fn(async () => {}) };
  const generator = {
    contentHint: "",
    writable: { getWriter: () => writer },
    stop: vi.fn(),
    addEventListener: vi.fn(),
  };
  const original = {
    contentHint: "",
    getSettings: () => ({}),
    stop: vi.fn(),
    addEventListener: vi.fn(),
    applyConstraints: vi.fn(async () => {}),
  };
  const audio = { stop: vi.fn() };
  const source = {
    getVideoTracks: () => [original],
    getAudioTracks: () => [audio],
    getTracks: () => [original, audio],
  };
  const composed = {
    getVideoTracks: () => [generator],
    getAudioTracks: () => [audio],
    getTracks: () => [generator, audio],
  };
  const context = {
    drawImage: vi.fn(),
    save: vi.fn(),
    translate: vi.fn(),
    scale: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    closePath: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    restore: vi.fn(),
  };
  const outputs: { timestamp: number; close: ReturnType<typeof vi.fn> }[] = [];
  const setParameters = vi.fn(async () => {});
  const peer = {
    addTrack: vi.fn(),
    getSenders: () => [{ getParameters: () => ({ encodings: [{}] }), setParameters }],
    connectionState: "connected",
    onconnectionstatechange: null as null | (() => void),
    createOffer: vi.fn(async () => ({ type: "offer", sdp: "offer" })),
    setLocalDescription: vi.fn(async () => {}),
    localDescription: { sdp: "offer" },
    close: vi.fn(),
  };
  const sent: string[] = [];
  const script = capturePageHtml({ maxFrameRate: 30 }, [], false, false, false, true).match(
    /<script>([\s\S]*?)<\/script>/,
  )?.[1];
  if (!script) throw new Error("Capture script missing");
  runInNewContext(script, {
    require: () => ({
      ipcRenderer: {
        on: (channel: string, handler: (_event: unknown, value: unknown) => void) =>
          handlers.set(channel, handler),
        send: (channel: string) => sent.push(channel),
      },
    }),
    navigator: { mediaDevices: { getDisplayMedia: async () => source } },
    document: { createElement: () => ({ width: 0, height: 0, getContext: () => context }) },
    performance: { now: () => 100 },
    MediaStreamTrackProcessor: function () {
      return { readable: { getReader: () => reader } };
    },
    MediaStreamTrackGenerator: function () {
      return generator;
    },
    MediaStream: function () {
      return composed;
    },
    VideoFrame: function (_canvas: unknown, options: { timestamp: number }) {
      const output = { timestamp: options.timestamp, close: vi.fn() };
      outputs.push(output);
      return output;
    },
    RTCPeerConnection: function () {
      return peer;
    },
    window: {
      addEventListener: (_event: string, listener: () => void) => {
        dispose = listener;
      },
    },
    clearTimeout: vi.fn(),
    setTimeout: vi.fn(() => 1),
  });
  await vi.waitFor(() => expect(sent).toContain("lyre:capture.ready"));
  expect(writer.write).not.toHaveBeenCalled();
  peer.onconnectionstatechange?.();
  await vi.waitFor(() => expect(writer.write).toHaveBeenCalledOnce());
  expect(peer.addTrack).toHaveBeenCalledWith(generator, composed);
  expect(peer.addTrack).toHaveBeenCalledWith(audio, composed);
  expect(setParameters).toHaveBeenCalledWith({
    encodings: [{ maxBitrate: 50_000_000, maxFramerate: 30 }],
    degradationPreference: "maintain-resolution",
  });
  handlers.get("lyre:capture.cursor")!({}, { visible: true, x: 0.5, y: 0.5, screenWidth: 800 });
  await vi.waitFor(() => expect(writer.write).toHaveBeenCalledTimes(2));
  expect(context.translate).toHaveBeenLastCalledWith(400, 225);
  finishRead({ done: false, value: second });
  await vi.waitFor(() => expect(writer.write).toHaveBeenCalledTimes(3));
  expect(first.close).toHaveBeenCalledOnce();
  expect(outputs.map((output) => output.timestamp)).toEqual([1000, 1001, 2000]);
  for (const output of outputs) expect(output.close).toHaveBeenCalledOnce();
  dispose();
  expect(second.close).toHaveBeenCalledOnce();
  expect(reader.cancel).toHaveBeenCalledOnce();
  expect(writer.abort).toHaveBeenCalledOnce();
  expect(original.stop).toHaveBeenCalledOnce();
  expect(generator.stop).toHaveBeenCalledOnce();
});

test("ICE credentials cannot escape the authored capture script", () => {
  const credential = "</script><script>globalThis.compromised=true</script>";
  const html = capturePageHtml({}, [
    { urls: ["turn:relay.example:3478"], username: credential, credential },
  ]);
  expect(html.match(/<script>/g)).toHaveLength(1);
  expect(html.match(/<\/script>/g)).toHaveLength(1);
  const serialized = html.match(/const iceServers = (.*);/)?.[1];
  expect(JSON.parse(serialized!)[0].credential).toBe(credential);
});

test("peer state validation is a fixed allowlist", () => {
  expect(capturePeerState("connected")).toBe("connected");
  expect(capturePeerState("failed")).toBe("failed");
  expect(capturePeerState("new")).toBeNull();
  expect(capturePeerState("connected; DROP TABLE")).toBeNull();
  expect(capturePeerState({ state: "connected" })).toBeNull();
  expect(capturePeerState(undefined)).toBeNull();
});

test("each capture window owns a separate in-memory media handler session", async () => {
  const sessions: Array<{ setDisplayMediaRequestHandler: ReturnType<typeof vi.fn> }> = [];
  vi.mocked(BrowserWindow).mockImplementation(function () {
    const session = { setDisplayMediaRequestHandler: vi.fn() };
    sessions.push(session);
    return {
      webContents: { session },
      once: vi.fn(),
      isDestroyed: () => false,
      destroy: vi.fn(),
    } as unknown as BrowserWindow;
  });
  const factory = createElectronCaptureWindowFactory();
  const first = await factory.create();
  const second = await factory.create();
  const partitions = vi
    .mocked(BrowserWindow)
    .mock.calls.slice(-2)
    .map(([options]) => options.webPreferences?.partition);
  expect(partitions[0]).toMatch(/^amble-capture-/);
  expect(partitions[1]).toMatch(/^amble-capture-/);
  expect(partitions[0]).not.toBe(partitions[1]);
  expect(sessions[0]!.setDisplayMediaRequestHandler).toHaveBeenCalledTimes(1);
  expect(sessions[1]!.setDisplayMediaRequestHandler).toHaveBeenCalledTimes(1);
  expect(sessions[0]).not.toBe(sessions[1]);
  first.close();
  second.close();
});

test("portal ACK only advances the exact capture window and frame session", async () => {
  const sender = { session: { setDisplayMediaRequestHandler: vi.fn() } };
  vi.mocked(BrowserWindow).mockImplementation(function () {
    return {
      webContents: sender,
      once: vi.fn(),
      isDestroyed: () => false,
      destroy: vi.fn(),
    } as unknown as BrowserWindow;
  });
  const ack = vi.fn();
  const window = await createElectronCaptureWindowFactory().create({
    portalFrames: { sessionId: "owned", attach: () => () => undefined, ack },
  });
  const handler = vi
    .mocked(ipcMain.on)
    .mock.calls.findLast(([channel]) => channel === "lyre:portal.ack")?.[1];
  expect(handler).toBeDefined();
  handler?.({ sender: {} } as Electron.IpcMainEvent, { sessionId: "owned", sequence: 1 });
  handler?.({ sender } as Electron.IpcMainEvent, { sessionId: "stale", sequence: 1 });
  handler?.({ sender } as Electron.IpcMainEvent, { sessionId: "owned", sequence: 1 });
  expect(ack).toHaveBeenCalledExactlyOnceWith("owned", 1);
  window.close();
});

test("system audio requires this capture sender and an exact whole-screen identity", async () => {
  const sender = { id: 81, session: { setDisplayMediaRequestHandler: vi.fn() }, send: vi.fn() };
  vi.mocked(BrowserWindow).mockImplementation(function () {
    return {
      webContents: sender,
      once: vi.fn(),
      isDestroyed: () => false,
      destroy: vi.fn(),
    } as unknown as BrowserWindow;
  });
  const capture = { start: vi.fn(async () => true), ack: vi.fn(), close: vi.fn() };
  const createAudio = vi.fn(() => capture);
  const window = await createElectronCaptureWindowFactory({
    platform: "darwin",
    createAudio,
  }).create({ systemAudio: true });
  const start = vi
    .mocked(ipcMain.handle)
    .mock.calls.findLast(([channel]) => channel === "lyre:capture.audio-start:81")?.[1];
  const own = { sender } as Electron.IpcMainInvokeEvent;
  expect(await start?.(own)).toBe(false);
  window.selectSource("window:42:0", "1");
  expect(await start?.(own)).toBe(false);
  window.selectSource("screen:0:0");
  expect(await start?.(own)).toBe(false);
  window.selectSource("screen:0:0", "1");
  expect(await start?.({ sender: {} } as Electron.IpcMainInvokeEvent)).toBe(false);
  expect(createAudio).not.toHaveBeenCalled();
  expect(await start?.(own)).toBe(true);
  expect(createAudio.mock.calls[0]![0].displayId).toBe("1");
  const ack = vi
    .mocked(ipcMain.on)
    .mock.calls.findLast(([channel]) => channel === "lyre:capture.audio-ack")?.[1];
  ack?.({ sender: {} } as Electron.IpcMainEvent, 1);
  ack?.({ sender } as Electron.IpcMainEvent, "1");
  expect(capture.ack).not.toHaveBeenCalled();
  ack?.({ sender } as Electron.IpcMainEvent, 1);
  expect(capture.ack).toHaveBeenCalledWith(1);
  const ended = vi.fn();
  window.on("capture.ended", ended);
  createAudio.mock.calls[0]![0].onUnavailable();
  expect(ended).toHaveBeenCalledTimes(1);
  window.close();
  expect(capture.close).toHaveBeenCalledTimes(1);
  expect(await start?.(own)).toBe(false);
});

test.each(["win32", "linux"] as const)(
  "%s captures never start the macOS audio helper",
  async (platform) => {
    const sender = { id: 82, session: { setDisplayMediaRequestHandler: vi.fn() } };
    vi.mocked(BrowserWindow).mockImplementation(function () {
      return {
        webContents: sender,
        once: vi.fn(),
        isDestroyed: () => false,
        destroy: vi.fn(),
      } as unknown as BrowserWindow;
    });
    const createAudio = vi.fn();
    const window = await createElectronCaptureWindowFactory({ platform, createAudio }).create();
    window.selectSource("screen:0:0", "1");
    const start = vi
      .mocked(ipcMain.handle)
      .mock.calls.findLast(([channel]) => channel === "lyre:capture.audio-start:82")?.[1];
    expect(await start?.({ sender } as Electron.IpcMainInvokeEvent)).toBe(false);
    expect(createAudio).not.toHaveBeenCalled();
    window.close();
  },
);

test.each([undefined, false])("screen audio requires viewer opt-in (%s)", async (systemAudio) => {
  const sender = { id: 83, session: { setDisplayMediaRequestHandler: vi.fn() } };
  vi.mocked(BrowserWindow).mockImplementation(function () {
    return {
      webContents: sender,
      once: vi.fn(),
      isDestroyed: () => false,
      destroy: vi.fn(),
    } as unknown as BrowserWindow;
  });
  const selected = { id: "screen:0:0", display_id: "5" };
  vi.mocked(desktopCapturer.getSources).mockResolvedValue([
    selected as unknown as Electron.DesktopCapturerSource,
  ]);
  vi.mocked(screen.getAllDisplays).mockReturnValue([]);
  const createAudio = vi.fn();
  for (const platform of ["win32", "darwin"] as const) {
    const window = await createElectronCaptureWindowFactory({ platform, createAudio }).create(
      systemAudio === undefined ? undefined : { systemAudio },
    );
    window.selectSource(selected.id, selected.display_id, true);
    const handler = sender.session.setDisplayMediaRequestHandler.mock.calls.at(-1)![0];
    const callback = vi.fn();
    await handler({ audioRequested: true }, callback);
    expect(callback).toHaveBeenCalledExactlyOnceWith({ video: selected });
    const start = vi
      .mocked(ipcMain.handle)
      .mock.calls.findLast(([channel]) => channel === "lyre:capture.audio-start:83")?.[1];
    expect(await start?.({ sender } as Electron.IpcMainInvokeEvent)).toBe(false);
    expect(createAudio).not.toHaveBeenCalled();
    window.close();
  }
});

test("screen capture follows exact OS display identity after Electron source IDs reorder", () => {
  const sources = [
    { id: "screen:0:0", display_id: "1" },
    { id: "screen:1:0", display_id: "5" },
  ];
  expect(selectCaptureMediaSource(sources, "screen:0:0", "5")).toEqual(sources[1]);
  expect(selectCaptureMediaSource(sources, "screen:0:0", "6")).toBeNull();
  expect(selectCaptureMediaSource(sources, "screen:0:0", "6", "6")).toBeNull();
  expect(
    selectCaptureMediaSource(
      [...sources, { id: "screen:2:0", display_id: "5" }],
      "screen:0:0",
      "5",
    ),
  ).toBeNull();
  expect(selectCaptureMediaSource(sources, "window:42:0", "5")).toBeNull();
  expect(selectCaptureMediaSource([sources[0]!], "screen:0:0")).toEqual(sources[0]);
  expect(selectCaptureMediaSource(sources, "screen:0:0")).toBeNull();
});

test("desktop media handler enumerates only the selected source type", async () => {
  const mediaSession = { setDisplayMediaRequestHandler: vi.fn() };
  vi.mocked(BrowserWindow).mockImplementation(function () {
    return {
      id: 1,
      webContents: { session: mediaSession },
      once: vi.fn(),
      isDestroyed: () => false,
      destroy: vi.fn(),
    } as unknown as BrowserWindow;
  });
  const selected = { id: "screen:0:0", display_id: "5" };
  vi.mocked(desktopCapturer.getSources).mockResolvedValue([
    selected as unknown as Electron.DesktopCapturerSource,
  ]);
  vi.mocked(screen.getAllDisplays).mockReturnValue([]);
  const window = await createElectronCaptureWindowFactory().create({ systemAudio: true });
  window.selectSource(selected.id, selected.display_id, true);
  const handler = mediaSession.setDisplayMediaRequestHandler.mock.calls[0]?.[0] as (
    request: unknown,
    callback: (selection: { video?: unknown }) => void,
  ) => Promise<void>;
  const callback = vi.fn();
  await handler({}, callback);
  expect(desktopCapturer.getSources).toHaveBeenCalledWith({ types: ["screen"] });
  expect(callback).toHaveBeenCalledWith({ video: selected });
  if (process.platform === "win32") {
    await handler({ audioRequested: true }, callback);
    expect(callback).toHaveBeenLastCalledWith({ video: selected, audio: "loopback" });
  }
  expect(canCaptureSystemAudio("win32", selected.id)).toBe(true);
  expect(canCaptureSystemAudio("win32", "window:1:0")).toBe(false);
  expect(canCaptureSystemAudio("darwin", selected.id)).toBe(false);
  expect(canCaptureSystemAudio("linux", selected.id)).toBe(false);
  expect(macAudioDisplayId("darwin", false, selected.id, "5")).toBe("5");
  expect(macAudioDisplayId("darwin", true, selected.id, "5")).toBeNull();
  expect(macAudioDisplayId("darwin", false, "window:1:0", "5")).toBeNull();
  expect(macAudioDisplayId("win32", false, selected.id, "5")).toBeNull();
  expect(macAudioDisplayId("darwin", false, selected.id, "not-an-id")).toBeNull();
  window.close();
});

test("capture page falls back to video when system loopback fails", async () => {
  const videoTrack = { kind: "video", addEventListener: vi.fn(), getSettings: () => ({}) };
  const stream = { getVideoTracks: () => [videoTrack], getAudioTracks: () => [] };
  const getDisplayMedia = vi
    .fn()
    .mockRejectedValueOnce(new Error("loopback unavailable"))
    .mockResolvedValueOnce(stream);
  const peer = {
    addTrack: vi.fn(),
    createOffer: vi.fn(async () => ({ type: "offer", sdp: "offer" })),
    setLocalDescription: vi.fn(async () => {}),
    localDescription: { sdp: "offer" },
  };
  const script = capturePageHtml({}, [], false, false, true).match(
    /<script>([\s\S]*?)<\/script>/,
  )?.[1];
  if (!script) throw new Error("Capture page script missing");
  const sent: string[] = [];
  runInNewContext(script, {
    require: () => ({
      ipcRenderer: { on: vi.fn(), send: (channel: string) => sent.push(channel) },
    }),
    navigator: { mediaDevices: { getDisplayMedia } },
    RTCPeerConnection: function () {
      return peer;
    },
    window: { addEventListener: vi.fn() },
  });
  await vi.waitFor(() => expect(sent).toContain("lyre:capture.ready"));
  expect(getDisplayMedia).toHaveBeenNthCalledWith(1, {
    video: {
      resizeMode: "none",
      width: { ideal: 7680 },
      height: { ideal: 4320 },
      frameRate: { ideal: 30, max: 30 },
    },
    audio: true,
  });
  expect(getDisplayMedia).toHaveBeenNthCalledWith(2, {
    video: {
      resizeMode: "none",
      width: { ideal: 7680 },
      height: { ideal: 4320 },
      frameRate: { ideal: 30, max: 30 },
    },
    audio: false,
  });
  expect(peer.addTrack).toHaveBeenCalledTimes(1);
  expect(peer.addTrack).toHaveBeenCalledWith(videoTrack, stream);
});

test("capture page adds the system audio track to its WebRTC offer", async () => {
  const audioTrack = { kind: "audio" };
  const videoTrack = { kind: "video", addEventListener: vi.fn(), getSettings: () => ({}) };
  const stream = { getVideoTracks: () => [videoTrack], getAudioTracks: () => [audioTrack] };
  const getDisplayMedia = vi.fn(async () => stream);
  const peer = {
    addTrack: vi.fn(),
    createOffer: vi.fn(async () => ({ type: "offer", sdp: "offer" })),
    setLocalDescription: vi.fn(async () => {}),
    localDescription: { sdp: "offer" },
  };
  const script = capturePageHtml({}, [], false, false, true).match(
    /<script>([\s\S]*?)<\/script>/,
  )?.[1];
  if (!script) throw new Error("Capture page script missing");
  const sent: string[] = [];
  runInNewContext(script, {
    require: () => ({
      ipcRenderer: { on: vi.fn(), send: (channel: string) => sent.push(channel) },
    }),
    navigator: { mediaDevices: { getDisplayMedia } },
    RTCPeerConnection: function () {
      return peer;
    },
    window: { addEventListener: vi.fn() },
  });
  await vi.waitFor(() => expect(sent).toContain("lyre:capture.ready"));
  expect(getDisplayMedia).toHaveBeenCalledExactlyOnceWith({
    video: {
      resizeMode: "none",
      width: { ideal: 7680 },
      height: { ideal: 4320 },
      frameRate: { ideal: 30, max: 30 },
    },
    audio: true,
  });
  expect(peer.addTrack).toHaveBeenCalledWith(videoTrack, stream);
  expect(peer.addTrack).toHaveBeenCalledWith(audioTrack, stream);
});

test("macOS capture page turns bounded helper PCM into a WebRTC audio track", async () => {
  const handlers = new Map<string, (_event: unknown, packet: unknown) => void>();
  const videoTrack = { addEventListener: vi.fn(), getSettings: () => ({}) };
  const audioTracks: Array<{ stop: ReturnType<typeof vi.fn> }> = [];
  const displayStream = {
    getVideoTracks: () => [videoTrack],
    getAudioTracks: () => audioTracks,
    addTrack: (track: { stop: ReturnType<typeof vi.fn> }) => audioTracks.push(track),
  };
  const audioTrack = { stop: vi.fn() };
  const audioStream = { getAudioTracks: () => [audioTrack], getTracks: () => [audioTrack] };
  const node = { port: { postMessage: vi.fn() }, connect: vi.fn() };
  const context = {
    sampleRate: 48000,
    state: "running",
    audioWorklet: { addModule: vi.fn(async () => {}) },
    createMediaStreamDestination: () => ({ stream: audioStream }),
    resume: vi.fn(async () => {}),
    close: vi.fn(async () => {}),
  };
  const peer = {
    addTrack: vi.fn(),
    createOffer: vi.fn(async () => ({ type: "offer", sdp: "offer" })),
    setLocalDescription: vi.fn(async () => {}),
    localDescription: { sdp: "offer" },
  };
  const script = capturePageHtml({}, [], false, true, false).match(
    /<script>([\s\S]*?)<\/script>/,
  )?.[1];
  if (!script) throw new Error("Capture page script missing");
  const sent: string[] = [];
  const send = vi.fn((channel: string) => sent.push(channel));
  let unload: (() => void) | undefined;
  runInNewContext(script, {
    require: () => ({
      ipcRenderer: {
        on: (channel: string, handler: (_event: unknown, packet: unknown) => void) =>
          handlers.set(channel, handler),
        send,
        invoke: vi.fn(async () => true),
      },
    }),
    navigator: { mediaDevices: { getDisplayMedia: vi.fn(async () => displayStream) } },
    AudioContext: function () {
      return context;
    },
    AudioWorkletNode: function () {
      return node;
    },
    RTCPeerConnection: function () {
      return peer;
    },
    window: {
      addEventListener: (_name: string, callback: () => void) => {
        unload = callback;
      },
    },
    URL,
    Blob,
    Uint8Array,
    Float32Array,
    DataView,
    setTimeout,
    clearTimeout,
  });
  await vi.waitFor(() => expect(sent).toContain("lyre:capture.ready"));
  expect(peer.addTrack).toHaveBeenCalledWith(audioTrack, displayStream);
  const bytes = new Uint8Array(8);
  const values = new DataView(bytes.buffer);
  values.setFloat32(0, 0.25, true);
  values.setFloat32(4, -0.5, true);
  handlers.get("lyre:capture.audio")?.({}, { sequence: 1, pcm: bytes });
  const pcm = node.port.postMessage.mock.calls[0]?.[0] as Float32Array;
  expect([...pcm]).toEqual([0.25, -0.5]);
  expect(send).toHaveBeenCalledWith("lyre:capture.audio-ack", 1);
  unload?.();
  expect(send).toHaveBeenCalledWith("lyre:capture.audio-stop");
  expect(audioTrack.stop).toHaveBeenCalled();
});

test("macOS capture sends the video offer before helper audio startup settles", async () => {
  const handlers = new Map<string, (_event: unknown, packet: unknown) => void>();
  const videoTrack = { addEventListener: vi.fn(), getSettings: () => ({}) };
  const audioTrack = { kind: "audio", stop: vi.fn() };
  const streamTracks = new Set([audioTrack]);
  const displayStream = {
    getVideoTracks: () => [videoTrack],
    getAudioTracks: () => [...streamTracks],
    addTrack: vi.fn((track) => streamTracks.add(track)),
  };
  const audioStream = {
    getAudioTracks: () => [audioTrack],
    getTracks: () => [audioTrack],
  };
  const context = {
    sampleRate: 48000,
    state: "running",
    audioWorklet: { addModule: vi.fn(async () => {}) },
    createMediaStreamDestination: () => ({ stream: audioStream }),
    resume: vi.fn(async () => {}),
    close: vi.fn(async () => {}),
  };
  const peer = {
    addTrack: vi.fn(),
    createOffer: vi.fn(async () => ({ type: "offer", sdp: "offer" })),
    setLocalDescription: vi.fn(async () => {}),
    localDescription: { sdp: "offer" },
  };
  let resolveAudioStart!: (value: boolean) => void;
  const invoke = vi.fn(
    () =>
      new Promise<boolean>((resolve) => {
        resolveAudioStart = resolve;
      }),
  );
  const script = capturePageHtml({}, [], false, true, false).match(
    /<script>([\s\S]*?)<\/script>/,
  )?.[1];
  if (!script) throw new Error("Capture page script missing");
  const sentEvents: Array<{ channel: string; payload?: unknown }> = [];
  const send = vi.fn((channel: string, payload?: unknown) =>
    sentEvents.push({ channel, ...(payload !== undefined ? { payload } : {}) }),
  );
  runInNewContext(script, {
    require: () => ({
      ipcRenderer: { on: (channel: string, handler: (...args: unknown[]) => void) => handlers.set(channel, handler), send, invoke },
    }),
    navigator: { mediaDevices: { getDisplayMedia: vi.fn(async () => displayStream) } },
    AudioContext: function () {
      return context;
    },
    AudioWorkletNode: function () {
      return { port: { postMessage: vi.fn() }, connect: vi.fn() };
    },
    RTCPeerConnection: function () {
      return peer;
    },
    window: { addEventListener: vi.fn() },
    URL,
    Blob,
    setTimeout,
    clearTimeout,
  });
  await vi.waitFor(() => expect(sentEvents).toContainEqual({ channel: "lyre:capture.ready" }));
  expect(invoke).toHaveBeenCalledWith("lyre:capture.audio-start");
  expect(peer.addTrack).toHaveBeenCalledWith(audioTrack, displayStream);
  expect(peer.createOffer).toHaveBeenCalled();
  expect(sentEvents.some((event) => event.payload === "audio-ready")).toBe(false);

  resolveAudioStart(true);
  await vi.waitFor(() =>
    expect(sentEvents).toContainEqual({
      channel: "lyre:capture.diagnostic",
      payload: "audio-ready",
    }),
  );
});

test("view-only capture may rebind the sole screen to the sole current display", () => {
  const single = [{ id: "screen:0:0", display_id: "0" }];
  expect(selectCaptureMediaSource(single, "screen:0:0", "5")).toBeNull();
  expect(selectCaptureMediaSource(single, "screen:0:0", "5", "5")).toEqual(single[0]);
  expect(selectCaptureMediaSource(single, "screen:0:0", "5", "6")).toBeNull();
  expect(
    selectCaptureMediaSource(
      [...single, { id: "screen:1:0", display_id: "0" }],
      "screen:0:0",
      "5",
      "5",
    ),
  ).toBeNull();
  expect(
    selectCaptureMediaSource(
      [...single, { id: "window:1:0", display_id: "" }],
      "window:1:0",
      "5",
      "5",
    ),
  ).toBeNull();
});

test("capture diagnostics accept fixed stages and reject raw provider errors", () => {
  expect(captureDiagnostic("answer-applied")).toEqual({ stage: "answer-applied" });
  expect(captureDiagnostic("Error: secret in remote description")).toBeNull();
  expect(captureDiagnostic({ stage: "outbound-sample", framesEncoded: 2, sdp: "secret" })).toEqual({
    stage: "outbound-sample",
    framesEncoded: 2,
  });
  expect(
    captureDiagnostic({ stage: "display-acquired", width: 1280, height: Infinity, muted: true }),
  ).toEqual({ stage: "display-acquired", width: 1280, muted: true });
});

test("peer state reaches subscribers only from this window and only as an allowlisted value", async () => {
  const sender = { id: 77, session: { setDisplayMediaRequestHandler: vi.fn() }, send: vi.fn() };
  vi.mocked(BrowserWindow).mockImplementation(function () {
    return {
      webContents: sender,
      once: vi.fn(),
      isDestroyed: () => false,
      destroy: vi.fn(),
    } as unknown as BrowserWindow;
  });
  const handle = (await createElectronCaptureWindowFactory().create()) as CaptureWindowHandle & {
    onPeerState?(listener: (state: string) => void): () => void;
  };
  expect(typeof handle.onPeerState).toBe("function");
  const seen: string[] = [];
  const off = handle.onPeerState!((state) => seen.push(state));
  const deliver = vi
    .mocked(ipcMain.on)
    .mock.calls.findLast(([channel]) => channel === "lyre:capture.peer-state")?.[1];
  expect(deliver).toBeDefined();
  // Another renderer, an unsupported state and a non-string are all refused.
  deliver?.({ sender: { id: 78 } } as Electron.IpcMainEvent, "connected");
  deliver?.({ sender } as Electron.IpcMainEvent, "connected-with-secret");
  deliver?.({ sender } as Electron.IpcMainEvent, { state: "connected" });
  deliver?.({ sender } as Electron.IpcMainEvent, "connected");
  deliver?.({ sender } as Electron.IpcMainEvent, "disconnected");
  expect(seen).toEqual(["connected", "disconnected"]);
  off();
  deliver?.({ sender } as Electron.IpcMainEvent, "failed");
  expect(seen).toEqual(["connected", "disconnected"]);
  handle.close();
});

test("closing the capture window removes the peer-state listener and its IPC handler", async () => {
  const sender = { id: 79, session: { setDisplayMediaRequestHandler: vi.fn() }, send: vi.fn() };
  vi.mocked(BrowserWindow).mockImplementation(function () {
    return {
      webContents: sender,
      once: vi.fn(),
      isDestroyed: () => false,
      destroy: vi.fn(),
    } as unknown as BrowserWindow;
  });
  const handle = (await createElectronCaptureWindowFactory().create()) as CaptureWindowHandle & {
    onPeerState?(listener: (state: string) => void): () => void;
  };
  const seen: string[] = [];
  handle.onPeerState!((state) => seen.push(state));
  handle.close();
  const deliver = vi
    .mocked(ipcMain.on)
    .mock.calls.findLast(([channel]) => channel === "lyre:capture.peer-state")?.[1];
  deliver?.({ sender } as Electron.IpcMainEvent, "disconnected");
  expect(seen).toEqual([]);
  expect(
    vi
      .mocked(ipcMain.removeListener)
      .mock.calls.some(([channel]) => channel === "lyre:capture.peer-state"),
  ).toBe(true);
});

test("the capture page reports only its own peer connection states", async () => {
  const sent: Array<{ channel: string; payload: unknown }> = [];
  const peer = {
    connectionState: "connected",
    addTrack: vi.fn(),
    createOffer: vi.fn(async () => ({ type: "offer", sdp: "offer" })),
    setLocalDescription: vi.fn(async () => {}),
    localDescription: { sdp: "offer" },
    getStats: vi.fn(async () => new Map()),
    onconnectionstatechange: null as null | (() => void),
  };
  const script = capturePageHtml({}, []).match(/<script>([\s\S]*?)<\/script>/)?.[1];
  if (!script) throw new Error("Capture page script missing");
  runInNewContext(script, {
    require: () => ({
      ipcRenderer: {
        on: vi.fn(),
        send: (channel: string, payload: unknown) => sent.push({ channel, payload }),
      },
    }),
    navigator: {
      mediaDevices: {
        getDisplayMedia: async () => ({
          getVideoTracks: () => [
            {
              readyState: "live",
              muted: false,
              getSettings: () => ({ width: 1280, height: 720 }),
              addEventListener: vi.fn(),
            },
          ],
        }),
      },
    },
    RTCPeerConnection: function () {
      return peer;
    },
    setTimeout: (_callback: () => void) => {
      // The real timer runs after this peer-state assertion.
      return 1;
    },
    window: { addEventListener: vi.fn() },
  });
  await vi.waitFor(() =>
    expect(sent.some((item) => item.channel === "lyre:capture.ready")).toBe(true),
  );
  peer.onconnectionstatechange?.();
  expect(sent).toContainEqual({
    channel: "lyre:capture.peer-state",
    payload: "connected",
  });
  expect(sent).toContainEqual({
    channel: "lyre:capture.diagnostic",
    payload: { stage: "peer-state", peerState: "connected" },
  });
  // A pre-connection state carries no transport meaning and is not reported.
  peer.connectionState = "new";
  const before = sent.length;
  peer.onconnectionstatechange?.();
  expect(sent.slice(before)).toEqual([]);
});

test("capture failure reports only the fixed stage", async () => {
  const sent: Array<{ channel: string; payload: unknown }> = [];
  const script = capturePageHtml({}, []).match(/<script>([\s\S]*?)<\/script>/)?.[1];
  if (!script) throw new Error("Capture page script missing");
  runInNewContext(script, {
    require: () => ({
      ipcRenderer: {
        on: vi.fn(),
        send: (channel: string, payload: unknown) => sent.push({ channel, payload }),
      },
    }),
    navigator: {
      mediaDevices: {
        getDisplayMedia: async () => {
          throw new Error("secret-bearing capture error");
        },
      },
    },
    window: { addEventListener: vi.fn() },
  });
  await vi.waitFor(() =>
    expect(sent).toContainEqual({ channel: "lyre:capture.failed", payload: "display-request" }),
  );
  expect(JSON.stringify(sent)).not.toContain("secret-bearing");
});

test.each([
  { videoPreference: undefined, maxFrameRate: undefined, expected: 30 },
  { videoPreference: "motion" as const, maxFrameRate: undefined, expected: 60 },
  { videoPreference: "motion" as const, maxFrameRate: 30, expected: 30 },
])(
  "portal frames retain their source and honor cadence ($videoPreference/$maxFrameRate)",
  async ({ videoPreference, maxFrameRate, expected }) => {
    const sent: Array<{ channel: string; payload: unknown }> = [];
    const handlers = new Map<string, (_event: unknown, payload: unknown) => void>();
    const track = {
      readyState: "live",
      muted: false,
      getSettings: () => ({ width: 320, height: 200 }),
      addEventListener: vi.fn(),
      applyConstraints: vi.fn(async () => undefined),
    };
    const peer = {
      addTrack: vi.fn(),
      createOffer: vi.fn(async () => ({ type: "offer", sdp: "offer" })),
      setLocalDescription: vi.fn(async () => undefined),
      localDescription: { sdp: "offer" },
      onicecandidate: null,
      onconnectionstatechange: null,
    };
    const captureStream = vi.fn(() => ({ getVideoTracks: () => [track] }));
    const script = capturePageHtml({ videoPreference, maxFrameRate }, [], true).match(
      /<script>([\s\S]*?)<\/script>/,
    )?.[1];
    if (!script) throw new Error("Portal capture script missing");
    runInNewContext(script, {
      require: () => ({
        ipcRenderer: {
          on: (channel: string, handler: (_event: unknown, payload: unknown) => void) => {
            handlers.set(channel, handler);
          },
          send: (channel: string, payload: unknown) => sent.push({ channel, payload }),
        },
      }),
      document: {
        createElement: () => ({
          width: 0,
          height: 0,
          getContext: () => ({ putImageData: vi.fn() }),
          captureStream,
        }),
      },
      ImageData: function ImageDataStub(data: Uint8ClampedArray, width: number, height: number) {
        return { data, width, height, colorSpace: "srgb" };
      },
      Uint8ClampedArray,
      navigator: {
        mediaDevices: {
          getDisplayMedia: vi.fn(() => {
            throw new Error("wrong source");
          }),
        },
      },
      RTCPeerConnection: function () {
        return peer;
      },
      setTimeout,
      clearTimeout,
      window: { addEventListener: vi.fn() },
    });
    handlers.get("lyre:portal.frame")?.(null, {
      sessionId: "owned",
      sequence: 1,
      width: 320,
      height: 200,
      rgba: Buffer.alloc(320 * 200 * 4),
    });
    await vi.waitFor(() =>
      expect(sent.some((item) => item.channel === "lyre:capture.ready")).toBe(true),
    );
    expect(peer.addTrack).toHaveBeenCalledTimes(1);
    expect(captureStream).toHaveBeenCalledExactlyOnceWith(expected);
    expect(sent).toContainEqual({
      channel: "lyre:portal.ack",
      payload: { sessionId: "owned", sequence: 1 },
    });
  },
);

test("connected capture samples actual codec and encode cost, and disposes its timer", async () => {
  const sent: Array<{ channel: string; payload: unknown }> = [];
  const timers: Array<() => Promise<void>> = [];
  const clearTimeout = vi.fn();
  let unload: () => void = () => {};
  const outbound = {
    id: "video",
    type: "outbound-rtp",
    kind: "video",
    framesEncoded: 12,
    frameWidth: 1280,
    frameHeight: 720,
    framesPerSecond: 30,
    codecId: "codec",
    encoderImplementation: "ExternalEncoder",
    powerEfficientEncoder: true,
    qualityLimitationReason: "cpu",
    totalEncodeTime: 0.12,
  };
  const peer = {
    connectionState: "connected",
    addTrack: vi.fn(),
    createOffer: vi.fn(async () => ({ type: "offer", sdp: "offer" })),
    setLocalDescription: vi.fn(async () => {}),
    localDescription: { sdp: "offer" },
    getStats: vi.fn(
      async () =>
        new Map([
          [
            "video",
            {
              ...outbound,
            },
          ],
          ["codec", { mimeType: "video/H264" }],
        ]),
    ),
    onconnectionstatechange: null as null | (() => void),
  };
  const script = capturePageHtml({}, []).match(/<script>([\s\S]*?)<\/script>/)?.[1];
  if (!script) throw new Error("Capture page script missing");
  runInNewContext(script, {
    require: () => ({
      ipcRenderer: {
        on: vi.fn(),
        send: (channel: string, payload: unknown) => sent.push({ channel, payload }),
      },
    }),
    navigator: {
      mediaDevices: {
        getDisplayMedia: async () => ({
          getVideoTracks: () => [
            {
              readyState: "live",
              muted: false,
              getSettings: () => ({ width: 1280, height: 720 }),
              addEventListener: vi.fn(),
            },
          ],
        }),
      },
    },
    RTCPeerConnection: function () {
      return peer;
    },
    setTimeout: (callback: () => Promise<void>) => {
      timers.push(callback);
      return timers.length;
    },
    clearTimeout,
    window: {
      addEventListener: (_name: string, callback: () => void) => {
        unload = callback;
      },
    },
  });
  await vi.waitFor(() =>
    expect(sent.some((item) => item.channel === "lyre:capture.ready")).toBe(true),
  );
  peer.onconnectionstatechange?.();
  peer.onconnectionstatechange?.();
  expect(timers).toHaveLength(1);
  await timers[0]!();
  await vi.waitFor(() =>
    expect(sent).toContainEqual({
      channel: "lyre:capture.diagnostic",
      payload: {
        stage: "outbound-sample",
        framesEncoded: 12,
        width: 1280,
        height: 720,
        framesPerSecond: 30,
        codec: "H264",
        encoderImplementation: "external",
        powerEfficientEncoder: true,
        qualityLimitationReason: "cpu",
      },
    }),
  );
  expect(peer.getStats).toHaveBeenCalledTimes(1);
  outbound.framesEncoded = 24;
  outbound.totalEncodeTime = 0.24;
  await timers[1]!();
  expect(sent.at(-1)?.payload).toMatchObject({ framesEncoded: 24, encodeMs: 10 });
  unload();
  expect(clearTimeout).toHaveBeenCalledWith(3);
  await timers[2]!();
  expect(peer.getStats).toHaveBeenCalledTimes(2);
});

test.each([undefined, "detail", "motion"] as const)(
  "applies source limits and video preference before sending the offer (%s)",
  async (videoPreference) => {
    const sent: string[] = [];
    const applyConstraints = vi.fn(async () => {});
    const getDisplayMedia = vi.fn(async () => ({ getVideoTracks: () => [displayTrack] }));
    const displayTrack = { contentHint: "", applyConstraints, addEventListener: vi.fn() };
    const setParameters = vi.fn(async () => {});
    const sender = { getParameters: () => ({ encodings: [{}] }), setParameters };
    const codecs = [
      { mimeType: "video/VP8" },
      { mimeType: "video/rtx" },
      { mimeType: "video/H264" },
      { mimeType: "video/red" },
    ];
    const setCodecPreferences = vi.fn();
    const peer = {
      addTrack: vi.fn(),
      getSenders: () => [sender],
      getTransceivers: () => [{ sender: { track: { kind: "video" } }, setCodecPreferences }],
      createOffer: vi.fn(async () => ({ type: "offer", sdp: "offer" })),
      setLocalDescription: vi.fn(async () => {}),
      localDescription: { sdp: "offer" },
    };
    const script = capturePageHtml(
      {
        maxWidth: 2560,
        maxHeight: 1440,
        maxBitrateKbps: 20_000,
        maxFrameRate: 60,
        videoPreference,
      },
      [],
    ).match(/<script>([\s\S]*?)<\/script>/)?.[1];
    if (!script) throw new Error("Capture page script missing");
    runInNewContext(script, {
      require: () => ({
        ipcRenderer: { on: vi.fn(), send: (channel: string) => sent.push(channel) },
      }),
      navigator: { mediaDevices: { getDisplayMedia } },
      RTCPeerConnection: function () {
        return peer;
      },
      RTCRtpReceiver: { getCapabilities: () => ({ codecs }) },
      window: { addEventListener: vi.fn() },
    });
    await vi.waitFor(() => expect(sent).toContain("lyre:capture.ready"));
    expect(displayTrack.contentHint).toBe(videoPreference === "motion" ? "motion" : "text");
    const expectedConstraints = {
      resizeMode: "crop-and-scale",
      width: { ideal: 2560, max: 2560 },
      height: { ideal: 1440, max: 1440 },
      frameRate: { ideal: 60, max: 60 },
    };
    expect(getDisplayMedia).toHaveBeenCalledWith({ video: expectedConstraints, audio: false });
    expect(applyConstraints).toHaveBeenCalledWith(expectedConstraints);
    expect(setParameters).toHaveBeenCalledWith({
      encodings: [{ maxBitrate: 20_000_000 }],
      degradationPreference:
        videoPreference === "motion" ? "maintain-framerate" : "maintain-resolution",
    });
    expect(applyConstraints.mock.invocationCallOrder[0]).toBeLessThan(
      setParameters.mock.invocationCallOrder[0]!,
    );
    if (videoPreference === "motion") {
      expect(setCodecPreferences).toHaveBeenCalledExactlyOnceWith([
        codecs[2],
        codecs[0],
        codecs[1],
        codecs[3],
      ]);
      expect(setCodecPreferences.mock.invocationCallOrder[0]).toBeLessThan(
        peer.createOffer.mock.invocationCallOrder[0]!,
      );
    } else expect(setCodecPreferences).not.toHaveBeenCalled();
  },
);

test("encoder diagnostics discard arbitrary implementation strings and invalid numbers", () => {
  expect(
    captureDiagnostic({
      stage: "outbound-sample",
      codec: "secret SDP",
      encoderImplementation: "C:/private/key",
      qualityLimitationReason: "credentials",
      encodeMs: NaN,
      powerEfficientEncoder: "true",
    }),
  ).toEqual({ stage: "outbound-sample" });
  expect(
    captureDiagnostic({
      stage: "outbound-sample",
      codec: "H264",
      encoderImplementation: "unknown",
      qualityLimitationReason: "bandwidth",
      encodeMs: 4.5,
      powerEfficientEncoder: false,
    }),
  ).toEqual({
    stage: "outbound-sample",
    codec: "H264",
    encoderImplementation: "unknown",
    qualityLimitationReason: "bandwidth",
    encodeMs: 4.5,
    powerEfficientEncoder: false,
  });
});

test.each([undefined, "motion"] as const)(
  "Automatic follows the preference while adapting to the route (%s)",
  async (videoPreference) => {
    const timers: Array<() => void> = [];
    const sent: string[] = [];
    let stats = new Map<string, object>([
      ["transport", { type: "transport", selectedCandidatePairId: "pair" }],
      ["pair", { type: "candidate-pair", localCandidateId: "local", remoteCandidateId: "remote" }],
      ["local", { candidateType: "relay" }],
      ["remote", { candidateType: "host" }],
    ]);
    let senderParameters: {
      encodings: Array<{ maxBitrate?: number }>;
      degradationPreference?: string;
    } = { encodings: [{}] };
    const setParameters = vi.fn(async (parameters: typeof senderParameters) => {
      senderParameters = structuredClone(parameters);
    });
    const sender = { getParameters: () => structuredClone(senderParameters), setParameters };
    const displayTrack = { contentHint: "", addEventListener: vi.fn(), getSettings: () => ({}) };
    const getDisplayMedia = vi.fn(async () => ({ getVideoTracks: () => [displayTrack] }));
    const peer = {
      connectionState: "connected",
      addTrack: vi.fn(),
      getSenders: () => [sender],
      getStats: vi.fn(async () => stats),
      createOffer: async () => ({ type: "offer", sdp: "offer" }),
      setLocalDescription: async () => {},
      localDescription: { sdp: "offer" },
      onconnectionstatechange: null as null | (() => void),
    };
    const script = capturePageHtml({ videoPreference }, []).match(
      /<script>([\s\S]*?)<\/script>/,
    )?.[1];
    if (!script) throw new Error("Capture page script missing");
    runInNewContext(script, {
      require: () => ({
        ipcRenderer: { on: vi.fn(), send: (channel: string) => sent.push(channel) },
      }),
      navigator: { mediaDevices: { getDisplayMedia } },
      RTCPeerConnection: function () {
        return peer;
      },
      setTimeout: (callback: () => void) => {
        timers.push(callback);
        return timers.length;
      },
      window: { addEventListener: vi.fn() },
    });
    await vi.waitFor(() => expect(sent).toContain("lyre:capture.ready"));
    expect(displayTrack.contentHint).toBe(videoPreference === "motion" ? "motion" : "text");
    expect(getDisplayMedia).toHaveBeenCalledWith({
      video: {
        resizeMode: "none",
        width: { ideal: 7680 },
        height: { ideal: 4320 },
        frameRate: {
          ideal: videoPreference === "motion" ? 60 : 30,
          max: videoPreference === "motion" ? 60 : 30,
        },
      },
      audio: false,
    });
    expect(setParameters).toHaveBeenCalledExactlyOnceWith({
      encodings: [{ maxBitrate: 50_000_000 }],
      degradationPreference:
        videoPreference === "motion" ? "maintain-framerate" : "maintain-resolution",
    });
    peer.onconnectionstatechange?.();
    peer.onconnectionstatechange?.();
    await vi.waitFor(() => expect(peer.getStats).toHaveBeenCalledOnce());
    await vi.waitFor(() =>
      expect(setParameters).toHaveBeenLastCalledWith({
        encodings: [{ maxBitrate: 8_000_000 }],
        degradationPreference:
          videoPreference === "motion" ? "maintain-framerate" : "maintain-resolution",
      }),
    );
    await vi.waitFor(() => expect(timers).toHaveLength(2)); // route check and diagnostic sample
    stats = new Map<string, object>([
      ["transport", { type: "transport", selectedCandidatePairId: "pair" }],
      ["pair", { type: "candidate-pair", localCandidateId: "local", remoteCandidateId: "remote" }],
      ["local", { candidateType: "host" }],
      ["remote", { candidateType: "host" }],
    ]);
    timers[1]!();
    await vi.waitFor(() =>
      expect(setParameters).toHaveBeenLastCalledWith({
        encodings: [{ maxBitrate: 50_000_000 }],
        degradationPreference:
          videoPreference === "motion" ? "maintain-framerate" : "maintain-resolution",
      }),
    );
  },
);

test.each([undefined, 8_000])(
  "unsupported sender settings preserve explicit cap enforcement (%s)",
  async (maxBitrateKbps) => {
    const sent: string[] = [];
    const peer = {
      addTrack: vi.fn(),
      getSenders: () => [
        {
          getParameters: () => ({ encodings: [{}] }),
          setParameters: vi.fn(async () => {
            throw new Error("unsupported");
          }),
        },
      ],
      createOffer: vi.fn(async () => ({ type: "offer", sdp: "offer" })),
      setLocalDescription: vi.fn(async () => {}),
      localDescription: { sdp: "offer" },
    };
    const script = capturePageHtml({ maxBitrateKbps }, []).match(
      /<script>([\s\S]*?)<\/script>/,
    )?.[1];
    if (!script) throw new Error("Capture page script missing");
    runInNewContext(script, {
      require: () => ({
        ipcRenderer: { on: vi.fn(), send: (channel: string) => sent.push(channel) },
      }),
      navigator: {
        mediaDevices: {
          getDisplayMedia: async () => ({
            getVideoTracks: () => [{ addEventListener: vi.fn(), getSettings: () => ({}) }],
          }),
        },
      },
      RTCPeerConnection: function () {
        return peer;
      },
      window: { addEventListener: vi.fn() },
    });
    if (maxBitrateKbps === undefined) {
      await vi.waitFor(() => expect(sent).toContain("lyre:capture.ready"));
      expect(peer.createOffer).toHaveBeenCalledOnce();
    } else {
      await vi.waitFor(() => expect(sent).toContain("lyre:capture.failed"));
      expect(peer.createOffer).not.toHaveBeenCalled();
      expect(sent).not.toContain("lyre:capture.ready");
    }
  },
);

test("retains an explicit bitrate cap when the resolution preference is unsupported", async () => {
  const sent: string[] = [];
  const setParameters = vi.fn(async (parameters: { degradationPreference?: string }) => {
    if (parameters.degradationPreference) throw new Error("unsupported-preference");
  });
  const peer = {
    addTrack: vi.fn(),
    getSenders: () => [{ getParameters: () => ({ encodings: [{}] }), setParameters }],
    createOffer: vi.fn(async () => ({ type: "offer", sdp: "offer" })),
    setLocalDescription: vi.fn(async () => {}),
    localDescription: { sdp: "offer" },
  };
  const script = capturePageHtml({ maxBitrateKbps: 8_000 }, []).match(
    /<script>([\s\S]*?)<\/script>/,
  )?.[1];
  if (!script) throw new Error("Capture page script missing");
  runInNewContext(script, {
    require: () => ({
      ipcRenderer: { on: vi.fn(), send: (channel: string) => sent.push(channel) },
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
  });
  await vi.waitFor(() => expect(sent).toContain("lyre:capture.ready"));
  expect(setParameters).toHaveBeenNthCalledWith(1, {
    encodings: [{ maxBitrate: 8_000_000 }],
    degradationPreference: "maintain-resolution",
  });
  expect(setParameters).toHaveBeenNthCalledWith(2, { encodings: [{ maxBitrate: 8_000_000 }] });
  expect(peer.createOffer).toHaveBeenCalledOnce();
});

test("capture page buffers viewer ICE until its answer and passes a candidate object", async () => {
  const handlers = new Map<string, (event: unknown, signal: unknown) => Promise<void>>();
  const sent: string[] = [];
  const sentSignals: unknown[] = [];
  const addIceCandidate = vi.fn(async () => {});
  const peer = {
    addTrack: vi.fn(),
    addIceCandidate,
    createOffer: vi.fn(async () => ({ type: "offer", sdp: "offer" })),
    setLocalDescription: vi.fn(async () => {}),
    setRemoteDescription: vi.fn(async () => {}),
    localDescription: { sdp: "offer" },
    onicecandidate: null as
      | ((event: { candidate: { candidate: string; toJSON(): object } }) => void)
      | null,
    close: vi.fn(),
  };
  const html = capturePageHtml({}, []);
  const script = html.match(/<script>([\s\S]*?)<\/script>/)?.[1];
  if (!script) throw new Error("Capture page script missing");
  runInNewContext(script, {
    require: () => ({
      ipcRenderer: {
        on: (channel: string, handler: (event: unknown, signal: unknown) => Promise<void>) =>
          handlers.set(channel, handler),
        send: (channel: string, payload: unknown) => {
          sent.push(channel);
          if (channel === "lyre:capture.signal") sentSignals.push(payload);
        },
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
  });
  await vi.waitFor(() => expect(sent).toContain("lyre:capture.ready"));
  peer.onicecandidate?.({ candidate: { candidate: "", toJSON: () => ({ candidate: "" }) } });
  peer.onicecandidate?.({
    candidate: { candidate: "candidate:host", toJSON: () => ({ candidate: "candidate:host" }) },
  });
  expect(sentSignals).toContainEqual({ kind: "candidate", candidate: "candidate:host" });
  expect(sentSignals).not.toContainEqual({ kind: "candidate", candidate: "" });
  const signal = handlers.get("lyre:capture.signal");
  if (!signal) throw new Error("Capture signal handler missing");
  await signal({}, { kind: "candidate", candidate: "candidate:1", sdpMid: "0", sdpMLineIndex: 0 });
  expect(addIceCandidate).not.toHaveBeenCalled();
  await signal({}, { kind: "answer", sdp: "answer" });
  expect(peer.setRemoteDescription).toHaveBeenCalledWith({ type: "answer", sdp: "answer" });
  expect(addIceCandidate).toHaveBeenCalledWith({
    candidate: "candidate:1",
    sdpMid: "0",
    sdpMLineIndex: 0,
  });
  await signal({}, { kind: "candidate", candidate: "candidate:2", sdpMid: "0" });
  expect(addIceCandidate).toHaveBeenCalledWith({ candidate: "candidate:2", sdpMid: "0" });
});

test("sole-display control fallback requires explicit host consent and never guesses among displays", async () => {
  const sender = { id: 95, session: { setDisplayMediaRequestHandler: vi.fn() }, send: vi.fn() };
  vi.mocked(BrowserWindow).mockImplementation(function () {
    return {
      webContents: sender,
      once: vi.fn(),
      isDestroyed: () => false,
      destroy: vi.fn(),
    } as unknown as BrowserWindow;
  });
  vi.mocked(desktopCapturer.getSources).mockResolvedValue([
    { id: "screen:0:0", display_id: "0" },
  ] as Electron.DesktopCapturerSource[]);
  vi.mocked(screen.getAllDisplays).mockReturnValue([{ id: 5 }] as Electron.Display[]);
  const window = await createElectronCaptureWindowFactory({ platform: "darwin" }).create();
  try {
    const handler = sender.session.setDisplayMediaRequestHandler.mock.calls[0]![0];
    const callback = vi.fn();
    window.selectSource("screen:0:0", "5", false);
    await handler({}, callback);
    expect(callback).toHaveBeenLastCalledWith({});
    window.selectSource("screen:0:0", "5", false, true);
    await handler({}, callback);
    expect(callback).toHaveBeenLastCalledWith(
      expect.objectContaining({ video: expect.objectContaining({ id: "screen:0:0" }) }),
    );
    vi.mocked(screen.getAllDisplays).mockReturnValue([{ id: 5 }, { id: 6 }] as Electron.Display[]);
    await handler({}, callback);
    expect(callback).toHaveBeenLastCalledWith({});
    vi.mocked(screen.getAllDisplays).mockReturnValue([{ id: 6 }] as Electron.Display[]);
    await handler({}, callback);
    expect(callback).toHaveBeenLastCalledWith({});
  } finally {
    window.close();
  }
});

const PLAYOUT_LINE = "a=extmap:5 http://www.webrtc.org/experiments/rtp-hdrext/playout-delay\r\n";
const BASE_ANSWER = "v=0\r\nm=video 9 UDP/TLS/RTP/SAVPF 96\r\na=extmap:1 urn:other\r\n";

test.each([
  ["an earlier viewer sharing audio", true, "", false],
  ["a viewer with separate audio", true, "a=x-amble-separate-audio\r\n", true],
  ["a session without audio", false, "", true],
])("capture page playout delay for %s", async (_name, audio, declaration, kept) => {
  const handlers = new Map<string, (event: unknown, signal: unknown) => Promise<void>>();
  const sent: string[] = [];
  const sender = {
    track: { kind: "video" },
    getParameters: () => ({ encodings: [{}] }),
    setParameters: vi.fn(async () => {}),
  };
  const peer = {
    addTrack: vi.fn(),
    addIceCandidate: vi.fn(async () => {}),
    createOffer: vi.fn(async () => ({ type: "offer", sdp: "offer" })),
    setLocalDescription: vi.fn(async () => {}),
    setRemoteDescription: vi.fn(async (_description: { type: string; sdp: string }) => {}),
    getSenders: () => (audio ? [sender, { track: { kind: "audio" } }] : [sender]),
    getTransceivers: () => [],
    localDescription: { sdp: "offer" },
    close: vi.fn(),
  };
  const script = capturePageHtml({}, []).match(/<script>([\s\S]*?)<\/script>/)?.[1];
  if (!script) throw new Error("Capture page script missing");
  runInNewContext(script, {
    require: () => ({
      ipcRenderer: {
        on: (channel: string, handler: (event: unknown, signal: unknown) => Promise<void>) =>
          handlers.set(channel, handler),
        send: (channel: string) => void sent.push(channel),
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
  await vi.waitFor(() => expect(sent).toContain("lyre:capture.ready"));
  const answer = BASE_ANSWER + PLAYOUT_LINE + declaration;
  await handlers.get("lyre:capture.signal")!({}, { kind: "answer", sdp: answer });
  expect(peer.setRemoteDescription).toHaveBeenCalledExactlyOnceWith({
    type: "answer",
    sdp: kept ? answer : BASE_ANSWER + declaration,
  });
});
