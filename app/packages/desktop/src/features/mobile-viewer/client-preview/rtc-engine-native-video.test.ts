import { describe, expect, it, vi } from "vitest";
vi.mock("electron", () => ({
  app: {},
  BrowserWindow: vi.fn(),
  ipcMain: {},
  nativeImage: { createFromBuffer: vi.fn() },
}));
vi.mock("electron-log/main", () => ({ default: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock("./rtc-local-channel.js", () => ({ openRtcLocalPreviewChannel: vi.fn() }));
import { nativeImage } from "electron";
import { DesktopPreviewRtcEngine } from "./rtc-engine.js";
function png(width: number, height: number): string {
  const bytes = Buffer.alloc(33);
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(bytes);
  bytes.writeUInt32BE(13, 8);
  bytes.write("IHDR", 12);
  bytes.writeUInt32BE(width, 16);
  bytes.writeUInt32BE(height, 20);
  return bytes.toString("base64");
}
function fixture(native = true) {
  const engine = new DesktopPreviewRtcEngine();
  const send = vi.fn();
  const peer = {
    window: { isDestroyed: () => false, webContents: { send } },
    controller: new AbortController(),
    channels: new Map(),
    cleanup: vi.fn(),
    ...(native
      ? {
          nativeBinding: {
            projectId: "p",
            workspaceId: "w",
            targetId: "t",
            deviceId: "d",
            sessionId: "n",
            grantId: "g",
            generation: 1,
            grant: "view",
          },
        }
      : {}),
  };
  const peers = (engine as unknown as { peers: Map<string, unknown> }).peers;
  peers.set("rtc", peer);
  return { engine, send, peer };
}
describe("native PNG to RTC admission", () => {
  it("denies native pixels on web sessions and enforces source identity", () => {
    const { engine } = fixture(false);
    expect(
      engine.bindNativeVideo({ sourceId: "s", sessionId: "rtc", width: 1080, height: 1920 }),
    ).toBe(false);
    const native = fixture();
    expect(
      native.engine.bindNativeVideo({ sourceId: "s", sessionId: "rtc", width: 1080, height: 1920 }),
    ).toBe(true);
    expect(
      native.engine.bindNativeVideo({ sourceId: "s", sessionId: "rtc", width: 1080, height: 1920 }),
    ).toBe(true);
    expect(
      native.engine.bindNativeVideo({
        sourceId: "other",
        sessionId: "rtc",
        width: 1080,
        height: 1920,
      }),
    ).toBe(false);
  });
  it("admits common tall Android viewports within the bounded pixel budget", () => {
    expect(
      fixture().engine.bindNativeVideo({
        sourceId: "android",
        sessionId: "rtc",
        width: 1080,
        height: 2400,
      }),
    ).toBe(true);
    expect(
      fixture().engine.bindNativeVideo({
        sourceId: "oversized",
        sessionId: "rtc",
        width: 2560,
        height: 2560,
      }),
    ).toBe(false);
  });
  it("admits the recorded iPhone Simulator viewport in either orientation within the source budget", () => {
    expect(
      fixture().engine.bindNativeVideo({
        sourceId: "ios",
        sessionId: "rtc",
        width: 1206,
        height: 2622,
      }),
    ).toBe(true);
    expect(
      fixture().engine.bindNativeVideo({
        sourceId: "ios-landscape",
        sessionId: "rtc",
        width: 2622,
        height: 1206,
      }),
    ).toBe(true);
    expect(
      fixture().engine.bindNativeVideo({
        sourceId: "height",
        sessionId: "rtc",
        width: 1,
        height: 4321,
      }),
    ).toBe(false);
    expect(
      fixture().engine.bindNativeVideo({
        sourceId: "width",
        sessionId: "rtc",
        width: 7681,
        height: 1,
      }),
    ).toBe(false);
  });
  it("rejects wrong PNG dimensions and repeated sequences before decoding", async () => {
    const { engine } = fixture();
    engine.bindNativeVideo({ sourceId: "s", sessionId: "rtc", width: 2, height: 2 });
    vi.mocked(nativeImage.createFromBuffer).mockClear();
    expect(
      await engine.nativeVideoFrame({
        sourceId: "s",
        sequence: 1,
        width: 2,
        height: 2,
        pngBase64: png(3, 2),
      }),
    ).toBe(false);
    expect(
      await engine.nativeVideoFrame({
        sourceId: "s",
        sequence: -1,
        width: 2,
        height: 2,
        pngBase64: png(2, 2),
      }),
    ).toBe(false);
    expect(nativeImage.createFromBuffer).not.toHaveBeenCalled();
  });
  it("bounds one pending frame, preserves portrait pixels, and cancels on source closure", async () => {
    const { engine, send } = fixture();
    const scaled = {
      getSize: () => ({ width: 607, height: 1080 }),
      toBitmap: () => Buffer.alloc(607 * 1080 * 4),
    };
    const image = {
      isEmpty: () => false,
      getSize: () => ({ width: 1080, height: 1920 }),
      toBitmap: () => Buffer.alloc(1080 * 1920 * 4),
      resize: vi.fn(() => scaled),
    };
    vi.mocked(nativeImage.createFromBuffer).mockReturnValue(image as never);
    engine.bindNativeVideo({ sourceId: "s", sessionId: "rtc", width: 1080, height: 1920 });
    const first = engine.nativeVideoFrame({
      sourceId: "s",
      sequence: 1,
      width: 1080,
      height: 1920,
      pngBase64: png(1080, 1920),
    });
    expect(send).toHaveBeenCalledWith(
      "amble:preview-rtc:command",
      expect.objectContaining({
        kind: "video-frame",
        sourceId: "s",
        sequence: 1,
        width: 1080,
        height: 1920,
      }),
    );
    expect(
      await engine.nativeVideoFrame({
        sourceId: "s",
        sequence: 2,
        width: 1080,
        height: 1920,
        pngBase64: png(1080, 1920),
      }),
    ).toBe(false);
    engine.closeNativeVideo("s");
    expect(await first).toBe(false);
    expect(
      await engine.nativeVideoFrame({
        sourceId: "s",
        sequence: 3,
        width: 1080,
        height: 1920,
        pngBase64: png(1080, 1920),
      }),
    ).toBe(false);
    expect(send).toHaveBeenLastCalledWith("amble:preview-rtc:command", {
      sessionId: "rtc",
      kind: "video-stop",
    });
  });
  it("scales a tall native PNG below both the canvas side and area bounds", async () => {
    const { engine, send } = fixture();
    const scaled = {
      getSize: () => ({ width: 864, height: 1920 }),
      toBitmap: () => Buffer.alloc(864 * 1920 * 4),
    };
    const image = {
      isEmpty: () => false,
      getSize: () => ({ width: 1080, height: 2400 }),
      resize: vi.fn(() => scaled),
    };
    vi.mocked(nativeImage.createFromBuffer).mockReturnValue(image as never);
    expect(
      engine.bindNativeVideo({ sourceId: "tall", sessionId: "rtc", width: 1080, height: 2400 }),
    ).toBe(true);
    const pending = engine.nativeVideoFrame({
      sourceId: "tall",
      sequence: 1,
      width: 1080,
      height: 2400,
      pngBase64: png(1080, 2400),
    });
    expect(image.resize).toHaveBeenCalledWith({ width: 864, height: 1920 });
    expect(send).toHaveBeenCalledWith(
      "amble:preview-rtc:command",
      expect.objectContaining({
        kind: "video-frame",
        sourceId: "tall",
        width: 864,
        height: 1920,
      }),
    );
    engine.closeNativeVideo("tall");
    expect(await pending).toBe(false);
  });
  it("scales exact iPhone Simulator pixels before forwarding them to the bounded canvas", async () => {
    const { engine, send } = fixture();
    const scaled = {
      getSize: () => ({ width: 883, height: 1920 }),
      toBitmap: () => Buffer.alloc(883 * 1920 * 4),
    };
    const image = {
      isEmpty: () => false,
      getSize: () => ({ width: 1206, height: 2622 }),
      resize: vi.fn(() => scaled),
    };
    vi.mocked(nativeImage.createFromBuffer).mockReturnValue(image as never);
    expect(
      engine.bindNativeVideo({ sourceId: "ios", sessionId: "rtc", width: 1206, height: 2622 }),
    ).toBe(true);
    const pending = engine.nativeVideoFrame({
      sourceId: "ios",
      sequence: 1,
      width: 1206,
      height: 2622,
      pngBase64: png(1206, 2622),
    });
    expect(image.resize).toHaveBeenCalledWith({ width: 883, height: 1920 });
    expect(send).toHaveBeenCalledWith(
      "amble:preview-rtc:command",
      expect.objectContaining({
        kind: "video-frame",
        sourceId: "ios",
        width: 883,
        height: 1920,
      }),
    );
    engine.closeNativeVideo("ios");
    expect(await pending).toBe(false);
  });
  it("forwards only exact Android units and never mixes encoded and PNG sources", async () => {
    const { engine, send } = fixture();
    engine.bindNativeVideo({ sourceId: "s", sessionId: "rtc", width: 30, height: 60 });
    const unit = {
      sourceId: "s",
      sessionId: "rtc",
      sequence: 0,
      width: 30,
      height: 60,
      codec: "avc1.42e01e",
      format: "annex-b" as const,
      bytesBase64: Buffer.from([0, 0, 0, 1, 0x65, 1]).toString("base64"),
      keyframe: true,
      timestampUs: 1000,
      timestampOrigin: "host-arrival" as const,
      discontinuity: false,
      configurationGeneration: 1,
    };
    expect(await engine.nativeVideoUnit({ ...unit, sessionId: "wrong" })).toBe(false);
    const first = engine.nativeVideoUnit(unit);
    expect(send).toHaveBeenCalledWith(
      "amble:preview-rtc:command",
      expect.objectContaining({
        kind: "android-unit",
        sourceId: "s",
        sessionId: "rtc",
        sequence: 0,
        bytes: new Uint8Array([0, 0, 0, 1, 0x65, 1]),
      }),
    );
    expect(await engine.nativeVideoUnit({ ...unit, sequence: 1 })).toBe(false);
    expect(
      await engine.nativeVideoFrame({
        sourceId: "s",
        sequence: 1,
        width: 30,
        height: 60,
        pngBase64: png(30, 60),
      }),
    ).toBe(false);
    engine.closeNativeVideo("s");
    expect(await first).toBe(false);
  });
});
