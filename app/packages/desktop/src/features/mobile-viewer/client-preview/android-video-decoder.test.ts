import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createAndroidVideoDecoder,
  type AndroidDecoderPlatform,
  type AndroidEncodedVideoUnit,
} from "./android-video-decoder.js";

const binding = { sourceId: "source", sessionId: "rtc", width: 640, height: 360 };
function unit(overrides: Partial<AndroidEncodedVideoUnit> = {}): AndroidEncodedVideoUnit {
  return {
    ...binding,
    codec: "avc1.42c01e",
    format: "annex-b",
    bytes: new Uint8Array([0, 0, 0, 1, 0x65]),
    keyframe: true,
    sequence: 0,
    timestampUs: 1,
    timestampOrigin: "host-arrival",
    discontinuity: true,
    configurationGeneration: 1,
    ...overrides,
  };
}
function fixture() {
  const decoders: {
    callbacks: Parameters<AndroidDecoderPlatform["createDecoder"]>[0];
    configure: ReturnType<typeof vi.fn>;
    decode: ReturnType<typeof vi.fn>;
    close: ReturnType<typeof vi.fn>;
  }[] = [];
  const paint = vi.fn<AndroidDecoderPlatform["paint"]>(async () => {});
  const failed = vi.fn();
  const createChunk = vi.fn<AndroidDecoderPlatform["createChunk"]>((input) => input);
  const runtime = createAndroidVideoDecoder(binding, {
    createDecoder(callbacks) {
      const decoder = { callbacks, configure: vi.fn(), decode: vi.fn(), close: vi.fn() };
      decoders.push(decoder);
      return decoder;
    },
    createChunk,
    paint,
    failed,
  });
  const output = (timestamp = 1, width = 640, decoderIndex = decoders.length - 1) => {
    const frame = { displayWidth: width, displayHeight: 360, timestamp, close: vi.fn() };
    decoders[decoderIndex]!.callbacks.output(frame);
    return frame;
  };
  return { runtime, decoders, paint, failed, createChunk, output };
}
afterEach(() => vi.useRealTimers());
describe("bounded Android WebCodecs source runtime", () => {
  it("accepts a tall phone decoder and rejects excessive source pixels", () => {
    const platform = {
      createDecoder: vi.fn(),
      createChunk: vi.fn(),
      paint: vi.fn(),
      failed: vi.fn(),
    } as unknown as AndroidDecoderPlatform;
    const tall = { sourceId: "source", sessionId: "rtc", width: 1080, height: 2400 };
    expect(() => createAndroidVideoDecoder(tall, platform).close()).not.toThrow();
    expect(() =>
      createAndroidVideoDecoder({ ...tall, width: 1206, height: 2622 }, platform).close(),
    ).not.toThrow();
    expect(() =>
      createAndroidVideoDecoder({ ...tall, width: 2622, height: 1206 }, platform).close(),
    ).not.toThrow();
    expect(() =>
      createAndroidVideoDecoder({ ...tall, width: 2560, height: 2560 }, platform),
    ).toThrow("NATIVE_FRAME_INVALID");
    expect(() => createAndroidVideoDecoder({ ...tall, width: 1, height: 4321 }, platform)).toThrow(
      "NATIVE_FRAME_INVALID",
    );
    expect(() => createAndroidVideoDecoder({ ...tall, width: 7681, height: 1 }, platform)).toThrow(
      "NATIVE_FRAME_INVALID",
    );
  });
  it("acknowledges only a decoded and painted exact frame, copies bytes and admits no queued frame", async () => {
    const f = fixture();
    const input = unit();
    const first = f.runtime.submit(input);
    input.bytes.fill(255);
    expect(f.createChunk.mock.calls[0]![0].data).toEqual(new Uint8Array([0, 0, 0, 1, 0x65]));
    expect(f.decoders[0]!.configure).toHaveBeenCalledWith({
      codec: "avc1.42c01e",
      codedWidth: 640,
      codedHeight: 360,
      optimizeForLatency: true,
    });
    expect(await f.runtime.submit(unit({ sequence: 1, timestampUs: 2 }))).toBe(false);
    const frame = f.output();
    expect(await first).toBe(true);
    await Promise.resolve();
    expect(f.paint).toHaveBeenCalledOnce();
    expect(frame.close).toHaveBeenCalledOnce();
    const second = f.runtime.submit(
      unit({ sequence: 1, timestampUs: 2, keyframe: false, discontinuity: false }),
    );
    f.output(2);
    expect(await second).toBe(true);
    expect(f.decoders).toHaveLength(1);
    f.runtime.close();
  });
  it("rejects a substituted source or RTC session before touching decoder state", async () => {
    const f = fixture();
    expect(await f.runtime.submit(unit({ sourceId: "other" }))).toBe(false);
    expect(await f.runtime.submit(unit({ sessionId: "other" }))).toBe(false);
    expect(f.decoders).toHaveLength(0);
    expect(f.failed).not.toHaveBeenCalled();
    f.runtime.close();
  });
  it.each([
    { width: 641 },
    { bytes: new Uint8Array(4 * 1024 * 1024 + 1) },
    { codec: "vp8" },
    { timestampUs: NaN },
    { format: "avc" as never },
  ])("fails closed for invalid dimensions, bounds or configuration: %j", async (overrides) => {
    const f = fixture();
    expect(await f.runtime.submit(unit(overrides))).toBe(false);
    expect(f.failed).toHaveBeenCalledWith("NATIVE_FRAME_INVALID");
    expect(f.decoders).toHaveLength(0);
  });
  it("consumes deltas before the fresh keyframe without output or decoder creation", async () => {
    const f = fixture();
    for (const sequence of [0, 1]) {
      expect(
        await f.runtime.submit(
          unit({
            sequence,
            timestampUs: sequence + 1,
            keyframe: false,
            discontinuity: sequence === 0,
          }),
        ),
      ).toBe(true);
    }
    expect(f.decoders).toHaveLength(0);
    expect(f.paint).not.toHaveBeenCalled();
    expect(f.failed).not.toHaveBeenCalled();
    const key = f.runtime.submit(
      unit({ sequence: 2, timestampUs: 3, keyframe: true, discontinuity: false }),
    );
    expect(f.decoders).toHaveLength(1);
    f.output(3);
    expect(await key).toBe(true);
    expect(f.paint).toHaveBeenCalledOnce();
  });
  it("requires a keyframe on a gap or changed config and retires stale decoder callbacks", async () => {
    const f = fixture();
    const first = f.runtime.submit(unit());
    f.output();
    await first;
    const next = f.runtime.submit(
      unit({ sequence: 2, timestampUs: 2, configurationGeneration: 2 }),
    );
    expect(f.decoders[0]!.close).toHaveBeenCalledOnce();
    const stale = f.output(1, 640, 0);
    expect(stale.close).toHaveBeenCalledOnce();
    f.decoders[0]!.callbacks.error();
    expect(f.failed).not.toHaveBeenCalled();
    f.output(2);
    expect(await next).toBe(true);
    f.runtime.close();
    const g = fixture();
    const start = g.runtime.submit(unit());
    g.output();
    await start;
    expect(
      await g.runtime.submit(
        unit({ sequence: 2, timestampUs: 2, keyframe: false, discontinuity: false }),
      ),
    ).toBe(true);
    expect(g.failed).not.toHaveBeenCalled();
    expect(g.decoders[0]!.close).toHaveBeenCalledOnce();
    const resumed = g.runtime.submit(
      unit({ sequence: 3, timestampUs: 3, keyframe: true, discontinuity: false }),
    );
    expect(g.decoders).toHaveLength(2);
    g.output(3, 640, 1);
    expect(await resumed).toBe(true);
  });
  it("rejects decoded dimension/timestamp mismatch without painting", async () => {
    for (const [timestamp, width] of [
      [2, 640],
      [1, 641],
    ]) {
      const f = fixture();
      const pending = f.runtime.submit(unit());
      const frame = f.output(timestamp, width);
      expect(await pending).toBe(false);
      expect(frame.close).toHaveBeenCalledOnce();
      expect(f.paint).not.toHaveBeenCalled();
      expect(f.failed).toHaveBeenCalledWith("NATIVE_FRAME_INVALID");
    }
  });
  it("source close cancels a pending paint, releases its frame and suppresses late success/error", async () => {
    const f = fixture();
    let finish!: () => void;
    f.paint.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const pending = f.runtime.submit(unit());
    const frame = f.output();
    await Promise.resolve();
    const current = f.paint.mock.calls[0]![1];
    expect(current()).toBe(true);
    f.runtime.close();
    expect(await pending).toBe(false);
    expect(current()).toBe(false);
    expect(frame.close).toHaveBeenCalledOnce();
    finish();
    await Promise.resolve();
    f.decoders[0]!.callbacks.error();
    expect(f.failed).not.toHaveBeenCalled();
  });
  it("times out a non-outputting decoder without a queue or retained timer", async () => {
    vi.useFakeTimers();
    const f = fixture();
    const pending = f.runtime.submit(unit());
    await vi.advanceTimersByTimeAsync(5000);
    expect(await pending).toBe(false);
    expect(f.failed).toHaveBeenCalledWith("NATIVE_COMMAND_FAILED");
    expect(f.decoders[0]!.close).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
    const stale = f.output();
    expect(stale.close).toHaveBeenCalledOnce();
    expect(f.paint).not.toHaveBeenCalled();
  });
  it("factory can be serialized into the peer without external runtime references", async () => {
    const factory = new Function(`return (${createAndroidVideoDecoder.toString()})`)();
    const runtime = factory(binding, {
      createDecoder() {
        throw new Error();
      },
      createChunk() {},
      paint: async () => {},
      failed: () => {},
    });
    expect(await runtime.submit(unit())).toBe(false);
  });
});
