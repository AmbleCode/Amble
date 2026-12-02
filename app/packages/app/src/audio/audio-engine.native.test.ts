import { expect, test, vi } from "vitest";
import type { AudioEngineCallbacks } from "./audio-engine-types";
import { createNativeAudioEngine, type NativeAudioEngineDeps } from "./native-audio-engine";

// Amble's contract tests for the native audio engine. The engine moved into
// native-audio-engine.ts and shares one native lease between engines; these four behaviors are
// the ones Amble depends on, so they run against that engine directly.
// The fixture models the native singleton and its boolean ABI from the Swift and Kotlin code.
function nativeFixture() {
  let initialized = false;
  let recording = false;
  const listeners = new Map<string, (event: { data: unknown }) => void>();
  const native = {
    initialize: vi.fn(async () => {
      initialized = true;
      return true;
    }),
    toggleRecording: vi.fn((value: boolean) => {
      recording = initialized && value;
      return recording;
    }),
    startDictation: vi.fn(() => {
      recording = initialized;
      return recording;
    }),
    tearDown: vi.fn(() => {
      initialized = false;
      recording = false;
    }),
    getMicrophonePermissionsAsync: vi.fn(async () => ({ granted: true })),
    requestMicrophonePermissionsAsync: vi.fn(async () => ({ granted: false })),
    releaseAudioSession: vi.fn(),
    stopPlayback: vi.fn(),
    playPCMData: vi.fn(),
    resumePlayback: vi.fn(),
    addExpoTwoWayAudioEventListener: vi.fn(
      (name: string, listener: (event: { data: unknown }) => void) => {
        listeners.set(name, listener);
        return { remove: vi.fn() };
      },
    ),
  };
  const callbacks: AudioEngineCallbacks = {
    onCaptureData: vi.fn(),
    onVolumeLevel: vi.fn(),
  };
  const deps: NativeAudioEngineDeps = {
    native: native as unknown as NativeAudioEngineDeps["native"],
    playEncodedAudio: async () => 0,
  };
  return {
    native,
    callbacks,
    listeners,
    create: () => createNativeAudioEngine(deps, callbacks),
  };
}

test("capture recovers when another chat cleaned up the shared native recorder", async () => {
  const { native, create } = nativeFixture();
  const retainedChat = create();
  const closedChat = create();
  await retainedChat.initialize();
  await closedChat.initialize();
  await closedChat.destroy();
  await expect(retainedChat.startCapture()).resolves.toBeUndefined();
  expect(native.toggleRecording).toHaveBeenLastCalledWith(true);
  await retainedChat.destroy();
});

test("an unsuccessful native start reports the failure without inventing an Android cause", async () => {
  const { native, callbacks, create, listeners } = nativeFixture();
  const engine = create();
  native.toggleRecording.mockReturnValueOnce(false);
  await expect(engine.startCapture()).rejects.toThrow("Microphone capture could not start.");
  listeners.get("onMicrophoneData")?.({ data: new Uint8Array([1, 2]) });
  expect(callbacks.onCaptureData).not.toHaveBeenCalled();
  await expect(engine.startCapture()).resolves.toBeUndefined();
  listeners.get("onMicrophoneData")?.({ data: new Uint8Array([1, 2]) });
  expect(callbacks.onCaptureData).toHaveBeenCalledTimes(1);
  await engine.destroy();
});

test("permission denial prevents native initialization and capture", async () => {
  const { native, create } = nativeFixture();
  const engine = create();
  native.getMicrophonePermissionsAsync.mockResolvedValueOnce({ granted: false });
  await expect(engine.startCapture()).rejects.toThrow(
    "Allow microphone access in system settings and try again.",
  );
  expect(native.initialize).not.toHaveBeenCalled();
  expect(native.toggleRecording).not.toHaveBeenCalled();
  await engine.destroy();
});

test("native initialization failure remains observable and a later attempt can recover", async () => {
  const { native, create } = nativeFixture();
  const engine = create();
  native.initialize.mockResolvedValueOnce(false);
  await expect(engine.startCapture()).rejects.toThrow("native initialize() returned false");
  expect(native.toggleRecording).not.toHaveBeenCalled();
  await expect(engine.startCapture()).resolves.toBeUndefined();
  await engine.destroy();
});
