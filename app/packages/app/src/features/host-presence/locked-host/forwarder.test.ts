import { describe, expect, it, vi, type Mock } from "vitest";
import { startHostLockStateForwarding, type HostLockStateOwnerClient } from "./forwarder";
import type { HostLockStatePayload } from "@/desktop/electron/host-lock-state";

interface FakeBridge {
  readCurrent: Mock<() => Promise<HostLockStatePayload | null>>;
  listen: Mock<(handler: (state: HostLockStatePayload) => void) => Promise<() => void>>;
  unlisten: Mock<() => void>;
  emit: (state: HostLockStatePayload) => void;
}

function createFakeBridge(current: HostLockStatePayload | null = null): FakeBridge {
  let handler: ((state: HostLockStatePayload) => void) | null = null;
  const unlisten = vi.fn<() => void>();
  const readCurrent = vi.fn<() => Promise<HostLockStatePayload | null>>(async () => current);
  const listen = vi.fn<(next: (state: HostLockStatePayload) => void) => Promise<() => void>>(
    async (next) => {
      handler = next;
      return unlisten;
    },
  );
  return {
    readCurrent,
    listen,
    unlisten,
    emit: (state) => handler?.(state),
  };
}

function createFakeClient(isConnected: boolean) {
  const sendHostLockState = vi.fn();
  const client: HostLockStateOwnerClient = { isConnected, sendHostLockState };
  return { client, sendHostLockState };
}

describe("startHostLockStateForwarding", () => {
  it("does not subscribe or send without an owner connection", async () => {
    const bridge = createFakeBridge();
    const stop = await startHostLockStateForwarding({
      client: null,
      readCurrent: bridge.readCurrent,
      listen: bridge.listen,
    });

    expect(bridge.listen).not.toHaveBeenCalled();
    expect(bridge.readCurrent).not.toHaveBeenCalled();
    stop();
  });

  it("does not subscribe or send while the owner client is disconnected", async () => {
    const bridge = createFakeBridge();
    const { client, sendHostLockState } = createFakeClient(false);
    const stop = await startHostLockStateForwarding({
      client,
      readCurrent: bridge.readCurrent,
      listen: bridge.listen,
    });

    expect(bridge.listen).not.toHaveBeenCalled();
    expect(sendHostLockState).not.toHaveBeenCalled();
    stop();
  });

  it("reports the current state once and then one message per transition", async () => {
    const bridge = createFakeBridge({ locked: false, observedAt: 1000 });
    const { client, sendHostLockState } = createFakeClient(true);
    const stop = await startHostLockStateForwarding({
      client,
      readCurrent: bridge.readCurrent,
      listen: bridge.listen,
    });

    expect(bridge.listen).toHaveBeenCalledTimes(1);
    expect(sendHostLockState).toHaveBeenNthCalledWith(1, { locked: false, observedAt: 1000 });

    bridge.emit({ locked: true, observedAt: 2000 });
    bridge.emit({ locked: true, observedAt: 2500 });
    bridge.emit({ locked: false, observedAt: 3000 });

    expect(sendHostLockState.mock.calls).toEqual([
      [{ locked: false, observedAt: 1000 }],
      [{ locked: true, observedAt: 2000 }],
      [{ locked: false, observedAt: 3000 }],
    ]);

    stop();
  });

  it("disposes the desktop subscription and stops reporting", async () => {
    const bridge = createFakeBridge({ locked: false, observedAt: 1000 });
    const { client, sendHostLockState } = createFakeClient(true);
    const stop = await startHostLockStateForwarding({
      client,
      readCurrent: bridge.readCurrent,
      listen: bridge.listen,
    });

    stop();
    expect(bridge.unlisten).toHaveBeenCalledTimes(1);

    bridge.emit({ locked: true, observedAt: 2000 });
    expect(sendHostLockState).toHaveBeenCalledTimes(1);
  });

  it("still forwards transitions when the current state is unavailable", async () => {
    const bridge = createFakeBridge(null);
    const { client, sendHostLockState } = createFakeClient(true);
    const stop = await startHostLockStateForwarding({
      client,
      readCurrent: bridge.readCurrent,
      listen: bridge.listen,
    });

    expect(sendHostLockState).not.toHaveBeenCalled();
    bridge.emit({ locked: true, observedAt: 2000 });
    expect(sendHostLockState).toHaveBeenCalledWith({ locked: true, observedAt: 2000 });
    stop();
  });
});
