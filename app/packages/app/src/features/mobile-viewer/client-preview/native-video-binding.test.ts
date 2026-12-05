import { expect, test, vi } from "vitest";
import { attachNativeVideo } from "./native-video-binding.web";
import type { NativeSimulatorChannel } from "./simulator-channel";

vi.mock("./native-video-viewer", () => ({
  openNativeRtcVideo: vi.fn(async () => ({ stream: null, close: vi.fn() })),
}));

test("optional video preserves live policy observation and its separately owned input channel", async () => {
  let settings = {
    localMinutes: 120,
    relayMinutes: 30,
  } as import("@getpaseo/protocol/preview-idle").PreviewIdleSettings;
  const input = vi.fn();
  const close = vi.fn();
  const idleStatus = vi.fn(async () => ({ idleSettings: settings }));
  const channel = {
    video: {},
    get idleSettings() {
      return settings;
    },
    idleStatus,
    input,
    close,
  } as unknown as NativeSimulatorChannel;
  const wrapped = await attachNativeVideo(channel);
  settings = { localMinutes: 0, relayMinutes: 5 };
  expect(wrapped.idleSettings).toBe(settings);
  expect(await wrapped.idleStatus!()).toEqual({ idleSettings: settings });
  expect(idleStatus).toHaveBeenCalledOnce();
  expect(input).not.toHaveBeenCalled();
  wrapped.close();
  expect(close).toHaveBeenCalledOnce();
});
