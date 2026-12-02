import { vi, test, expect, afterEach } from "vitest";
import {
  getMicrophonePermissionsAsync,
  playPCMData,
  releaseAudioSession,
  requestMicrophonePermissionsAsync,
  toggleRecording,
} from "./core";
import ExpoTwoWayAudioModule from "./ExpoTwoWayAudioModule";

vi.mock("./ExpoTwoWayAudioModule", () => ({
  __esModule: true,
  default: {
    playPCMData: vi.fn(),
    releaseAudioSession: vi.fn(),
    toggleRecording: vi.fn(),
    getMicrophonePermissionsAsync: vi.fn(),
    requestMicrophonePermissionsAsync: vi.fn(),
  },
}));

const native = vi.mocked(ExpoTwoWayAudioModule);
const release = native.releaseAudioSession;

afterEach(() => {
  native.releaseAudioSession = release;
  vi.resetAllMocks();
});

test("PCM playback forwards the same bytes and native failures", () => {
  const pcm = new Uint8Array([0, 255, 128, 1]);
  playPCMData(pcm);
  expect(native.playPCMData).toHaveBeenCalledWith(pcm);
  expect(native.playPCMData.mock.calls[0][0]).toBe(pcm);
  const error = new Error("audio session unavailable");
  native.playPCMData.mockImplementationOnce(() => {
    throw error;
  });
  expect(() => playPCMData(pcm)).toThrow(error);
});

test("recording returns native state instead of assuming the requested state", () => {
  native.toggleRecording.mockReturnValueOnce(false);
  expect(toggleRecording(true)).toBe(false);
  expect(native.toggleRecording).toHaveBeenCalledWith(true);
});

test("release supports an older native binary without the optional method", () => {
  Reflect.deleteProperty(native, "releaseAudioSession");
  expect(() => releaseAudioSession()).not.toThrow();
  expect(release).not.toHaveBeenCalled();
});

test("release calls the supported native method and propagates its error", () => {
  releaseAudioSession();
  expect(release).toHaveBeenCalledTimes(1);
  release.mockImplementationOnce(() => {
    throw new Error("release failed");
  });
  expect(() => releaseAudioSession()).toThrow("release failed");
});

test("permission denial remains denial and request rejection is observable", async () => {
  const denied = { status: "denied", granted: false, canAskAgain: false, expires: "never" };
  native.getMicrophonePermissionsAsync.mockResolvedValueOnce(denied);
  expect(await getMicrophonePermissionsAsync()).toBe(denied);
  native.requestMicrophonePermissionsAsync.mockRejectedValueOnce(new Error("OS denied request"));
  await expect(requestMicrophonePermissionsAsync()).rejects.toThrow("OS denied request");
});
