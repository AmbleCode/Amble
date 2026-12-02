import { afterEach, expect, test, vi } from "vitest";
import { createDiscoveryPollEnvironment } from "./discovery-poll-environment";
import { startDiscoveryPolling } from "./discovery-polling";

afterEach(() => vi.useRealTimers());

test("browser discovery refreshes on focus and network return and releases listeners", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
  const read = vi.fn();
  const stop = startDiscoveryPolling(read, createDiscoveryPollEnvironment());
  expect(read).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(5_000);
  expect(read).toHaveBeenCalledTimes(2);
  window.dispatchEvent(new Event("focus"));
  expect(read).toHaveBeenCalledTimes(3);
  await vi.advanceTimersByTimeAsync(100);
  window.dispatchEvent(new Event("online"));
  expect(read).toHaveBeenCalledTimes(4);
  stop();
  await vi.advanceTimersByTimeAsync(20_000);
  window.dispatchEvent(new Event("focus"));
  window.dispatchEvent(new Event("online"));
  expect(read).toHaveBeenCalledTimes(4);
});
