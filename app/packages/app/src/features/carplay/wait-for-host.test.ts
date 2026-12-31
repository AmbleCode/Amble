import { afterEach, describe, expect, it, vi } from "vitest";
import { waitForHost } from "./wait-for-host";

function hosts(status: string) {
  let current = status;
  let listener = () => {};
  return {
    getSnapshot: () => ({ connectionStatus: current }),
    subscribe: (_id: string, next: () => void) => {
      listener = next;
      return () => {
        listener = () => {};
      };
    },
    ensureConnected: vi.fn(),
    become(next: string) {
      current = next;
      listener();
    },
  };
}

describe("waiting for a computer from the car", () => {
  afterEach(() => vi.useRealTimers());

  it("starts when the computer comes online", async () => {
    const store = hosts("connecting");
    const waiting = waitForHost(store, "h");
    store.become("online");
    await expect(waiting).resolves.toBe(true);
    expect(store.ensureConnected).toHaveBeenCalledWith("h", { verify: true });
  });

  it("gives up after the wait", async () => {
    vi.useFakeTimers();
    const waiting = waitForHost(hosts("offline"), "h", 20_000);
    await vi.advanceTimersByTimeAsync(20_000);
    await expect(waiting).resolves.toBe(false);
  });
});
