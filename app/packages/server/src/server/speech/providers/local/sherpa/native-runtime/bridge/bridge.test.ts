import { createRequire } from "node:module";
import { describe, expect, it, vi } from "vitest";
const require = createRequire(import.meta.url);
interface OfflineStream {
  acceptWaveform(wave: unknown): void;
  setOption(key: string, value: string): void;
  getOption(key: string): string;
  hasOption(key: string): boolean;
}
interface OfflineRecognizer {
  createStream(hotwords?: string): OfflineStream;
  decode(stream: OfflineStream): void;
  decodeAsync(stream: OfflineStream): Promise<unknown>;
  getResult(stream: OfflineStream): unknown;
}
const { createSherpaBridge } = require("./index.cjs") as {
  createSherpaBridge(addon: Record<string, unknown>): {
    OfflineRecognizer: {
      new (config: unknown): OfflineRecognizer;
      createAsync(config: unknown): Promise<OfflineRecognizer>;
    };
    Vad: new (
      config: unknown,
      seconds: number,
    ) => { acceptWaveform(samples: Float32Array): void; isDetected(): boolean };
    CircularBuffer: new (capacity: number) => { size(): number };
  };
};
describe("qualified raw addon bridge", () => {
  it("constructs real classes and forwards recognizer, VAD and circular-buffer handles", () => {
    const accept = vi.fn();
    const addon = {
      createOfflineRecognizer: vi.fn(() => "recognizer"),
      createOfflineStream: vi.fn(() => "stream"),
      acceptWaveformOffline: accept,
      decodeOfflineStream: vi.fn(),
      getOfflineStreamResultAsJson: vi.fn(() => '{"text":"hello"}'),
      createVoiceActivityDetector: vi.fn(() => "vad"),
      voiceActivityDetectorAcceptWaveform: vi.fn(),
      voiceActivityDetectorIsDetected: vi.fn(() => true),
      createCircularBuffer: vi.fn(() => "buffer"),
      circularBufferSize: vi.fn(() => 10),
    };
    const bridge = createSherpaBridge(addon);
    const recognizer = new bridge.OfflineRecognizer({ model: "fixture" });
    const stream = recognizer.createStream();
    const wave = { samples: Float32Array.of(0), sampleRate: 16000 };
    stream.acceptWaveform(wave);
    expect(accept).toHaveBeenCalledWith("stream", wave);
    recognizer.decode(stream);
    expect(addon.decodeOfflineStream).toHaveBeenCalledWith("recognizer", "stream");
    expect(recognizer.getResult(stream)).toEqual({ text: "hello" });
    const vad = new bridge.Vad({}, 60);
    vad.acceptWaveform(wave.samples);
    expect(addon.voiceActivityDetectorAcceptWaveform).toHaveBeenCalledWith("vad", wave.samples);
    expect(vad.isDetected()).toBe(true);
    expect(new bridge.CircularBuffer(16000).size()).toBe(10);
  });
  it("rejects a native export set that cannot supply the required classes", () => {
    expect(() => createSherpaBridge({})).toThrow("NATIVE_SPEECH_ADDON_INTERFACE_INVALID");
  });
  it("forwards v2 stream options and optional hotwords without changing the default stream call", () => {
    const addon = {
      createOfflineRecognizer: vi.fn(() => "recognizer"),
      createVoiceActivityDetector: vi.fn(),
      createCircularBuffer: vi.fn(),
      createOfflineStream: vi.fn(() => "stream"),
      offlineStreamSetOption: vi.fn(),
      offlineStreamGetOption: vi.fn(() => "en"),
      offlineStreamHasOption: vi.fn(() => true),
    };
    const { OfflineRecognizer } = createSherpaBridge(addon);
    const recognizer = new OfflineRecognizer({});
    recognizer.createStream();
    expect(addon.createOfflineStream).toHaveBeenLastCalledWith("recognizer");
    const stream = recognizer.createStream("AMBLE :2.0");
    expect(addon.createOfflineStream).toHaveBeenLastCalledWith("recognizer", "AMBLE :2.0");
    stream.setOption("language", "en");
    expect(addon.offlineStreamSetOption).toHaveBeenCalledWith("stream", "language", "en");
    expect(stream.getOption("language")).toBe("en");
    expect(stream.hasOption("language")).toBe(true);
    expect(addon.offlineStreamGetOption).toHaveBeenCalledWith("stream", "language");
    expect(addon.offlineStreamHasOption).toHaveBeenCalledWith("stream", "language");
  });
  it("retains async recognizer creation and JSON results with v2 addon handles", async () => {
    const config = { modelConfig: { provider: "cpu" } };
    const addon = {
      createOfflineRecognizer: vi.fn(),
      createOfflineRecognizerAsync: vi.fn(async () => "async-recognizer"),
      createVoiceActivityDetector: vi.fn(),
      createCircularBuffer: vi.fn(),
      createOfflineStream: vi.fn(() => "stream"),
      decodeOfflineStreamAsync: vi.fn(async () => '{"text":"hello","tokens":["hello"]}'),
    };
    const { OfflineRecognizer } = createSherpaBridge(addon);
    const recognizer = await OfflineRecognizer.createAsync(config);
    expect(addon.createOfflineRecognizerAsync).toHaveBeenCalledWith(config);
    expect(addon.createOfflineRecognizer).not.toHaveBeenCalled();
    expect(await recognizer.decodeAsync(recognizer.createStream())).toEqual({
      text: "hello",
      tokens: ["hello"],
    });
    expect(addon.decodeOfflineStreamAsync).toHaveBeenCalledWith("async-recognizer", "stream");
  });
});
