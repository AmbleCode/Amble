import { runInNewContext } from "node:vm";
import { expect, test, vi } from "vitest";
import type { WindowsCursorImage } from "./windows-cursor.js";

vi.mock("electron", () => ({}));
vi.mock("electron-log/main", () => ({ default: {} }));
import { capturePageHtml } from "./electron-capture-window.js";

async function staticCursorPage(cursorImage: WindowsCursorImage | null = null) {
  let now = 0;
  let dispose = () => {};
  let finishRead: (value: { done: boolean }) => void = () => {};
  let nextTimer = 0;
  const timers = new Map<number, { at: number; callback: () => void }>();
  const handlers = new Map<string, (_event: object, value: object) => void>();
  const frames: { timestamp: number; close: ReturnType<typeof vi.fn> }[] = [];
  const delivered: number[] = [];
  const sourceFrame = { displayWidth: 800, displayHeight: 450, timestamp: 10, close: vi.fn() };
  const reader = {
    read: vi
      .fn()
      .mockResolvedValueOnce({ done: false, value: sourceFrame })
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
  const writer = {
    write: vi.fn(async (frame: { timestamp: number }) => {
      if (peer.connectionState === "connected") delivered.push(frame.timestamp);
    }),
    abort: vi.fn(async () => {}),
  };
  const track = {
    contentHint: "",
    writable: { getWriter: () => writer },
    stop: vi.fn(),
    addEventListener: vi.fn(),
  };
  const original = {
    getSettings: () => ({}),
    applyConstraints: async () => {},
    stop: vi.fn(),
    addEventListener: vi.fn(),
  };
  const source = {
    getVideoTracks: () => [original],
    getAudioTracks: () => [],
    getTracks: () => [original],
  };
  const output = {
    getVideoTracks: () => [track],
    getAudioTracks: () => [],
    getTracks: () => [track],
  };
  const context = Object.fromEntries(
    [
      "drawImage",
      "save",
      "translate",
      "scale",
      "beginPath",
      "moveTo",
      "lineTo",
      "closePath",
      "fill",
      "stroke",
      "restore",
    ].map((name) => [name, vi.fn()]),
  );
  const image = { src: "", decode: vi.fn(async () => {}) };
  const peer = {
    connectionState: "new",
    onconnectionstatechange: null as null | (() => void),
    addTrack: vi.fn(),
    close: vi.fn(),
    getSenders: () => [],
    getStats: async () => new Map(),
    createOffer: async () => ({ type: "offer", sdp: "offer" }),
    setLocalDescription: async () => {},
    localDescription: { sdp: "offer" },
  };
  const sent: string[] = [];
  const script = capturePageHtml(
    { maxBitrateKbps: 20000 },
    [],
    false,
    false,
    false,
    true,
    false,
    cursorImage,
  ).match(/<script>([\s\S]*?)<\/script>/)![1]!;
  runInNewContext(script, {
    require: () => ({
      ipcRenderer: {
        on: (channel: string, fn: (_event: object, value: object) => void) =>
          handlers.set(channel, fn),
        send: (channel: string) => sent.push(channel),
      },
    }),
    navigator: { mediaDevices: { getDisplayMedia: async () => source } },
    document: { createElement: () => ({ width: 0, height: 0, getContext: () => context }) },
    Image: function () {
      return image;
    },
    performance: { now: () => now },
    MediaStreamTrackProcessor: function () {
      return { readable: { getReader: () => reader } };
    },
    MediaStreamTrackGenerator: function () {
      return track;
    },
    MediaStream: function () {
      return output;
    },
    VideoFrame: function (_canvas: object, options: { timestamp: number }) {
      const frame = { timestamp: options.timestamp, close: vi.fn() };
      frames.push(frame);
      return frame;
    },
    RTCPeerConnection: function () {
      return peer;
    },
    window: {
      addEventListener: (_event: string, listener: () => void) => {
        dispose = listener;
      },
    },
    setTimeout: (callback: () => void, delay: number) => {
      const id = ++nextTimer;
      timers.set(id, { at: now + delay, callback });
      return id;
    },
    clearTimeout: (id: number) => timers.delete(id),
  });
  await vi.waitFor(() => expect(sent).toContain("amble:capture.ready"));
  return {
    peer,
    writer,
    delivered,
    context,
    image,
    frames,
    original,
    track,
    sourceFrame,
    timers,
    dispose: () => dispose(),
    state: (state: string) => {
      peer.connectionState = state;
      peer.onconnectionstatechange?.();
    },
    cursor: (value: object) => handlers.get("amble:capture.cursor")!({}, value),
    tick: async (ms: number) => {
      now += ms;
      for (const [id, timer] of timers)
        if (timer.at <= now) {
          timers.delete(id);
          timer.callback();
        }
      await Promise.resolve();
      await Promise.resolve();
    },
  };
}

test("static cursor source starts after late sender attachment, refreshes while idle and disposes", async () => {
  const page = await staticCursorPage();
  try {
    expect(page.writer.write).not.toHaveBeenCalled();
    page.state("connected");
    await vi.waitFor(() => expect(page.delivered).toHaveLength(1));
    await page.tick(1000);
    expect(page.delivered).toHaveLength(2);
    page.state("disconnected");
    await page.tick(1000);
    expect(page.delivered).toHaveLength(2);
    page.state("connected");
    await vi.waitFor(() => expect(page.delivered).toHaveLength(3));
    await page.tick(500);
    page.cursor({ visible: true, x: 0.5, y: 0.5, screenWidth: 800 });
    await vi.waitFor(() => expect(page.delivered).toHaveLength(4));
    await page.tick(500);
    expect(page.delivered).toHaveLength(4); // no redundant idle paint during foreground work
    expect(new Set(page.delivered).size).toBe(page.delivered.length);
  } finally {
    page.dispose();
  }
  const count = page.delivered.length;
  await page.tick(5000);
  page.state("connected");
  expect(page.delivered).toHaveLength(count);
  expect(page.original.stop).toHaveBeenCalledOnce();
  expect(page.track.stop).toHaveBeenCalledOnce();
  expect(page.writer.abort).toHaveBeenCalledOnce();
  expect(page.sourceFrame.close).toHaveBeenCalledOnce();
  for (const frame of page.frames) expect(frame.close).toHaveBeenCalledOnce();
});

test("native arrow uses its real pixel image and hotspot with capture scaling", async () => {
  const cursor = { width: 48, height: 48, hotspotX: 1, hotspotY: 2, png: "native-test-resource" };
  const page = await staticCursorPage(cursor);
  try {
    page.state("connected");
    await vi.waitFor(() => expect(page.delivered).toHaveLength(1));
    page.cursor({ visible: true, x: 0.5, y: 0.5, screenWidth: 1600 });
    await vi.waitFor(() => expect(page.delivered).toHaveLength(2));
    expect(page.image.decode).toHaveBeenCalledOnce();
    expect(page.context.translate).toHaveBeenLastCalledWith(400, 225);
    expect(page.context.scale).toHaveBeenLastCalledWith(0.5, 0.5);
    expect(page.context.drawImage).toHaveBeenLastCalledWith(page.image, -1, -2);
    expect(page.context.lineTo).not.toHaveBeenCalled();
  } finally {
    page.dispose();
  }
});
