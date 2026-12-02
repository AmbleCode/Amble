import { vi, test, expect } from "vitest";
import { addExpoTwoWayAudioEventListener } from "./events";
import ExpoTwoWayAudioModule from "./ExpoTwoWayAudioModule";

vi.mock("./ExpoTwoWayAudioModule", () => ({
  __esModule: true,
  default: { addListener: vi.fn() },
}));

test("event registration preserves the handler and removable subscription", () => {
  const remove = vi.fn();
  const subscription = { remove };
  const addListener = vi.mocked(ExpoTwoWayAudioModule.addListener);
  addListener.mockReturnValueOnce(subscription);
  const handler = vi.fn();
  expect(addExpoTwoWayAudioEventListener("onMicrophoneData", handler)).toBe(subscription);
  expect(addListener).toHaveBeenCalledWith("onMicrophoneData", handler);
  const bytes = new Uint8Array([1, 2]);
  const callback = addListener.mock.calls[0][1];
  callback({ data: bytes });
  expect(handler).toHaveBeenCalledWith({ data: bytes });
  subscription.remove();
  expect(remove).toHaveBeenCalledTimes(1);
});
