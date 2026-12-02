import type { HostLockStatePayload } from "@/desktop/electron/host-lock-state";

export interface HostLockStateOwnerClient {
  readonly isConnected: boolean;
  sendHostLockState(state: { locked: boolean; observedAt: number }): void;
}

export interface HostLockStateForwarderInput {
  client: HostLockStateOwnerClient | null;
  readCurrent: () => Promise<HostLockStatePayload | null>;
  listen: (handler: (state: HostLockStatePayload) => void) => Promise<() => void>;
}

/**
 * Forwards the host's OS lock state to the local owner session. It is a no-op
 * without a connected owner client, reports the current state once on subscribe
 * and then reports each transition exactly once. The returned function disposes
 * the desktop subscription.
 */
export async function startHostLockStateForwarding(
  input: HostLockStateForwarderInput,
): Promise<() => void> {
  const { client } = input;
  if (!client || !client.isConnected) {
    return () => {};
  }

  let disposed = false;
  let lastLocked: boolean | null = null;

  const deliver = (state: HostLockStatePayload) => {
    if (disposed || lastLocked === state.locked) {
      return;
    }
    lastLocked = state.locked;
    client.sendHostLockState({ locked: state.locked, observedAt: state.observedAt });
  };

  const unlisten = await input.listen(deliver);
  if (disposed) {
    unlisten();
    return () => {};
  }

  const current = await input.readCurrent();
  if (current) {
    deliver(current);
  }

  return () => {
    disposed = true;
    unlisten();
  };
}
