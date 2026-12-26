import { deflateSync } from "node:zlib";
import { describe, expect, test, vi } from "vitest";
import {
  decodeNativeClipboardBase64,
  encodeNativeClipboardBase64,
  inspectNativeClipboardPng,
} from "@getpaseo/protocol/native-clipboard-image";
import {
  CLIPBOARD_SYNC_MAX_PER_MINUTE,
  createClipboardAutoSync,
  textSignature,
  type ClipboardSyncAdapter,
  type ClipboardSyncContext,
  type ClipboardSyncStatus,
  type ClipboardSyncTimers,
} from "./auto-sync";

function crc(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const byte of bytes) {
    c ^= byte;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc(out.subarray(4, 8 + data.length)));
  return out;
}
/** A valid PNG; `seed` changes the pixel data so each seed is different content. */
function png(seed: number, width = 1): Uint8Array {
  const header = new Uint8Array(13);
  new DataView(header.buffer).setUint32(0, width);
  new DataView(header.buffer).setUint32(4, 1);
  header[8] = 8;
  header[9] = 6;
  const parts = [
    Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", new Uint8Array(deflateSync(Buffer.alloc(1 + width * 4, seed)))),
    chunk("IEND", new Uint8Array()),
  ];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

interface Content {
  text?: string;
  png?: Uint8Array;
  hidden?: boolean;
}

/** A host that follows the real contract: sync reads report concealed items without content. */
function fakeHost(initial: Content = {}) {
  const state = {
    content: initial,
    reads: 0,
    writes: [] as Array<{ text?: string; png?: string; auto?: boolean }>,
  };
  let deny: string | null = null;
  let throws: Error | null = null;
  const client = {
    readDesktopClipboard: vi.fn(
      async (_id: string, options?: { sync?: boolean; images?: boolean }) => {
        state.reads++;
        if (throws) throw throws;
        if (deny)
          return { requestId: "r", result: { status: "denied" as const, code: deny as never } };
        const c = state.content;
        if (c.hidden) return { requestId: "r", result: { status: "concealed" as const } };
        if (c.text) return { requestId: "r", result: { status: "read" as const, text: c.text } };
        if (c.png && options?.images)
          return {
            requestId: "r",
            result: {
              status: "image" as const,
              format: "png" as const,
              base64: encodeNativeClipboardBase64(c.png),
            },
          };
        return { requestId: "r", result: { status: "empty" as const } };
      },
    ),
    writeDesktopClipboardContent: vi.fn(
      async (
        _id: string,
        content: { text?: string; png?: string },
        options?: { auto?: boolean },
      ) => {
        state.writes.push({ ...content, ...(options?.auto ? { auto: true } : {}) });
        // The host re-encodes images, so what it holds afterwards has different bytes.
        state.content = content.text
          ? { text: content.text }
          : { png: reencode(decodeNativeClipboardBase64(content.png!)!) };
        return { requestId: "w", result: { status: "written" as const } };
      },
    ),
  };
  return {
    client,
    state,
    set: (content: Content) => (state.content = content),
    denyWith: (code: string | null) => (deny = code),
    failWith: (error: Error | null) => (throws = error),
  };
}
function reencode(bytes: Uint8Array): Uint8Array {
  const info = inspectNativeClipboardPng(bytes)!;
  return png((bytes[bytes.length - 20] ?? 0) + 1, info.width);
}

function fakeDevice(initial: Content = {}, options: { canDetect?: boolean } = {}) {
  const state = { content: initial, textWrites: [] as string[], pngWrites: [] as Uint8Array[] };
  const adapter: ClipboardSyncAdapter = {
    readText: async () => state.content.text ?? "",
    writeText: async (text) => {
      state.textWrites.push(text);
      state.content = { text };
    },
    readPng: async () => state.content.png ?? null,
    // A device clipboard also re-encodes what it is given.
    writePng: async (bytes) => {
      state.pngWrites.push(bytes);
      state.content = { png: reencode(bytes) };
    },
    ...(options.canDetect === false
      ? {}
      : { isConcealed: async () => state.content.hidden === true }),
  };
  return { adapter, state, set: (content: Content) => (state.content = content) };
}

function setup(
  host: ReturnType<typeof fakeHost>,
  device: ReturnType<typeof fakeDevice>,
  overrides: Partial<ClipboardSyncContext> = {},
  images = false,
) {
  let now = 1_000_000;
  const scope = {};
  let context: ClipboardSyncContext | null = {
    client: host.client as never,
    sessionId: "s",
    scope,
    allowed: true,
    control: true,
    focused: true,
    ...overrides,
  };
  const statuses: ClipboardSyncStatus[] = [];
  const timers: ClipboardSyncTimers & { pending: Array<() => void> } = {
    pending: [],
    now: () => now,
    setTimer: (run) => {
      timers.pending.push(run);
      return run;
    },
    clearTimer: () => {
      timers.pending.length = 0;
    },
  };
  let manual = false;
  let includeImages = images;
  const sync = createClipboardAutoSync({
    context: () => context,
    adapter: device.adapter,
    includeImages: () => includeImages,
    manualPending: () => manual,
    status: (status) => statuses.push(status),
    timers,
  });
  const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
  return {
    sync,
    statuses,
    timers,
    flush,
    last: () => statuses[statuses.length - 1],
    setContext: (patch: Partial<ClipboardSyncContext> | null) => {
      context = patch === null ? null : { ...context!, ...patch };
    },
    advance: (ms: number) => (now += ms),
    setManual: (value: boolean) => (manual = value),
    setImages: (value: boolean) => (includeImages = value),
    /** One poll: what the timer would do, without waiting. */
    async step() {
      await sync.tick();
      await flush();
    },
    async begin() {
      sync.start();
      await flush();
    },
  };
}

describe("starting", () => {
  test("moves nothing when it starts, even if both clipboards hold text", async () => {
    const host = fakeHost({ text: "from host" });
    const device = fakeDevice({ text: "from device" });
    const f = setup(host, device);
    await f.begin();
    await f.step();
    expect(device.state.textWrites).toEqual([]);
    expect(host.state.writes).toEqual([]);
    expect(f.last()?.state).toBe("on");
  });

  test("is refused while view-only and never touches the host", async () => {
    const host = fakeHost({ text: "x" });
    const f = setup(host, fakeDevice(), { control: false });
    f.sync.start();
    await f.flush();
    expect(f.sync.isRunning()).toBe(false);
    expect(f.last()).toMatchObject({ state: "stopped", note: "view-only" });
    expect(host.client.readDesktopClipboard).not.toHaveBeenCalled();
  });
});

describe("text in both directions", () => {
  test("a host change reaches the device once and is not echoed back", async () => {
    const host = fakeHost({ text: "one" });
    const device = fakeDevice({ text: "one" });
    const f = setup(host, device);
    await f.begin();
    host.set({ text: "two" });
    await f.step();
    expect(device.state.textWrites).toEqual(["two"]);
    await f.step();
    await f.step();
    expect(device.state.textWrites).toEqual(["two"]);
    expect(host.state.writes).toEqual([]);
  });

  test("a device change reaches the host once, marked automatic, and is not echoed back", async () => {
    const host = fakeHost({ text: "one" });
    const device = fakeDevice({ text: "one" });
    const f = setup(host, device);
    await f.begin();
    device.set({ text: "typed here" });
    await f.step();
    expect(host.state.writes).toEqual([{ text: "typed here", auto: true }]);
    await f.step();
    await f.step();
    expect(host.state.writes).toHaveLength(1);
    expect(device.state.textWrites).toEqual([]);
  });

  test("copying the same text again after something else still syncs", async () => {
    const host = fakeHost({});
    const device = fakeDevice({});
    const f = setup(host, device);
    await f.begin();
    for (const text of ["a", "b", "a"]) {
      device.set({ text });
      await f.step();
    }
    expect(host.state.writes.map((w) => w.text)).toEqual(["a", "b", "a"]);
  });

  test("line-ending changes by the other side are not treated as edits", () => {
    expect(textSignature("a\r\nb")).toBe(textSignature("a\nb"));
  });

  test("text over 64 KiB is never sent or applied", async () => {
    const host = fakeHost({});
    const device = fakeDevice({});
    const f = setup(host, device);
    await f.begin();
    device.set({ text: "x".repeat(70_000) });
    await f.step();
    expect(host.state.writes).toEqual([]);
  });
});

describe("hidden items", () => {
  test("a device item marked hidden is never read or sent, and later items still sync", async () => {
    const host = fakeHost({});
    const device = fakeDevice({});
    const readText = vi.spyOn(device.adapter, "readText");
    const f = setup(host, device);
    await f.begin();
    readText.mockClear();
    device.set({ text: "hunter2", hidden: true });
    await f.step();
    expect(readText).not.toHaveBeenCalled();
    expect(host.state.writes).toEqual([]);
    expect(f.last()).toMatchObject({ note: "hidden" });
    device.set({ text: "ordinary" });
    await f.step();
    expect(host.state.writes).toEqual([{ text: "ordinary", auto: true }]);
  });

  test("a host item reported concealed is never copied to the device", async () => {
    const host = fakeHost({});
    const device = fakeDevice({});
    const f = setup(host, device);
    await f.begin();
    host.set({ text: "hunter2", hidden: true });
    await f.step();
    expect(device.state.textWrites).toEqual([]);
    host.set({ text: "fine" });
    await f.step();
    expect(device.state.textWrites).toEqual(["fine"]);
  });

  test("a device that cannot see hidden marks only receives", async () => {
    const host = fakeHost({ text: "a" });
    const device = fakeDevice({ text: "a" }, { canDetect: false });
    const f = setup(host, device);
    await f.begin();
    expect(f.last()).toMatchObject({ state: "on", send: false });
    device.set({ text: "maybe a password" });
    await f.step();
    expect(host.state.writes).toEqual([]);
    host.set({ text: "b" });
    await f.step();
    expect(device.state.textWrites).toEqual(["b"]);
  });
});

describe("when it must stop or wait", () => {
  test("pauses while the window is not focused, then resumes", async () => {
    const host = fakeHost({ text: "a" });
    const device = fakeDevice({ text: "a" });
    const f = setup(host, device);
    await f.begin();
    f.setContext({ focused: false });
    host.client.readDesktopClipboard.mockClear();
    host.set({ text: "b" });
    await f.step();
    expect(host.client.readDesktopClipboard).not.toHaveBeenCalled();
    expect(f.last()?.state).toBe("paused");
    f.setContext({ focused: true });
    await f.step();
    expect(device.state.textWrites).toEqual(["b"]);
  });

  test("stays out of the way of a manual action", async () => {
    const host = fakeHost({ text: "a" });
    const device = fakeDevice({ text: "a" });
    const f = setup(host, device);
    await f.begin();
    f.setManual(true);
    host.client.readDesktopClipboard.mockClear();
    await f.step();
    expect(host.client.readDesktopClipboard).not.toHaveBeenCalled();
  });

  test("loss of the lease, permission or session stops it with no further traffic", async () => {
    for (const patch of [
      { allowed: false },
      { control: false },
      { sessionId: "other" },
      { scope: {} },
    ]) {
      const host = fakeHost({ text: "a" });
      const f = setup(host, fakeDevice({ text: "a" }));
      await f.begin();
      f.setContext(patch);
      host.client.readDesktopClipboard.mockClear();
      await f.step();
      expect(f.sync.isRunning()).toBe(false);
      expect(host.client.readDesktopClipboard).not.toHaveBeenCalled();
      expect(host.client.writeDesktopClipboardContent).not.toHaveBeenCalled();
    }
    const gone = setup(fakeHost(), fakeDevice());
    await gone.begin();
    gone.setContext(null);
    await gone.step();
    expect(gone.sync.isRunning()).toBe(false);
  });

  test("a host that denies the session stops it; a busy host only slows it", async () => {
    const host = fakeHost({ text: "a" });
    const f = setup(host, fakeDevice({ text: "a" }));
    await f.begin();
    host.denyWith("STREAM_UNAVAILABLE");
    await f.step();
    expect(f.sync.isRunning()).toBe(true);
    host.denyWith("STREAM_REVOKED");
    await f.step();
    expect(f.sync.isRunning()).toBe(false);
    expect(f.last()).toMatchObject({ state: "stopped", note: "denied" });
  });

  test("an old host that refuses sync reads never causes a write and backs off", async () => {
    const host = fakeHost({ text: "a" });
    host.denyWith("STREAM_UNAVAILABLE");
    const device = fakeDevice({ text: "a" });
    const f = setup(host, device);
    await f.begin();
    for (let i = 0; i < 8; i++) await f.step();
    expect(device.state.textWrites).toEqual([]);
    expect(host.state.writes).toEqual([]);
  });

  test("repeated browser permission errors stop it", async () => {
    const host = fakeHost({ text: "a" });
    const device = fakeDevice({ text: "a" });
    const f = setup(host, device);
    await f.begin();
    device.adapter.readText = async () => {
      throw new DOMException("Read permission denied.", "NotAllowedError");
    };
    await f.step();
    await f.step();
    expect(f.sync.isRunning()).toBe(false);
    expect(f.last()).toMatchObject({ note: "permission" });
  });
});

describe("flood and size limits", () => {
  test("a clipboard that changes every poll is bounded to 12 sends a minute", async () => {
    const host = fakeHost({});
    const device = fakeDevice({});
    const f = setup(host, device);
    await f.begin();
    for (let i = 0; i < 100; i++) {
      device.set({ text: `item ${i}` });
      await f.step();
    }
    expect(host.state.writes.length).toBe(CLIPBOARD_SYNC_MAX_PER_MINUTE);
    expect(f.last()).toMatchObject({ note: "slow" });
    f.advance(61_000);
    device.set({ text: "later" });
    await f.step();
    expect(host.state.writes.length).toBe(CLIPBOARD_SYNC_MAX_PER_MINUTE + 1);
  });

  test("a host that changes every poll is bounded to 12 copies a minute", async () => {
    const host = fakeHost({});
    const device = fakeDevice({});
    const f = setup(host, device);
    await f.begin();
    for (let i = 0; i < 100; i++) {
      host.set({ text: `item ${i}` });
      await f.step();
    }
    expect(device.state.textWrites.length).toBe(CLIPBOARD_SYNC_MAX_PER_MINUTE);
  });
});

describe("images", () => {
  test("are ignored unless the images option is on", async () => {
    const host = fakeHost({});
    const device = fakeDevice({});
    const f = setup(host, device);
    await f.begin();
    device.set({ png: png(1) });
    await f.step();
    host.set({ png: png(2) });
    await f.step();
    expect(host.state.writes).toEqual([]);
    expect(device.state.pngWrites).toEqual([]);
  });

  test("a device image reaches the host and the re-encoded copy is not echoed back", async () => {
    const host = fakeHost({});
    const device = fakeDevice({});
    const f = setup(host, device, {}, true);
    await f.begin();
    device.set({ png: png(1) });
    await f.step();
    expect(host.state.writes).toHaveLength(1);
    expect(host.state.writes[0]).toMatchObject({ auto: true });
    for (let i = 0; i < 6; i++) await f.step();
    expect(host.state.writes).toHaveLength(1);
    expect(device.state.pngWrites).toEqual([]);
  });

  test("a host image reaches the device and the re-encoded copy is not echoed back", async () => {
    const host = fakeHost({});
    const device = fakeDevice({});
    const f = setup(host, device, {}, true);
    await f.begin();
    host.set({ png: png(3) });
    await f.step();
    expect(device.state.pngWrites).toHaveLength(1);
    for (let i = 0; i < 6; i++) await f.step();
    expect(device.state.pngWrites).toHaveLength(1);
    expect(host.state.writes).toEqual([]);
  });

  test("an image that is not a valid PNG, or is a decode bomb, is never sent", async () => {
    const host = fakeHost({});
    const device = fakeDevice({});
    const f = setup(host, device, {}, true);
    await f.begin();
    device.set({ png: new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) });
    await f.step();
    device.set({ png: png(1, 16_385) });
    await f.step();
    expect(host.state.writes).toEqual([]);
  });

  test("a hidden device item blocks its image as well", async () => {
    const host = fakeHost({});
    const device = fakeDevice({});
    const f = setup(host, device, {}, true);
    await f.begin();
    device.set({ png: png(1), hidden: true });
    await f.step();
    expect(host.state.writes).toEqual([]);
  });
});
