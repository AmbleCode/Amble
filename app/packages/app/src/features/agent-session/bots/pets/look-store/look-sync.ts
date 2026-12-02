import { isSelectableBotLook, useBotLookStore } from "./look-store";

export type LookSyncResult = "synced" | "unavailable" | "stale";

export interface LookSyncPorts {
  read(): Promise<string | null>;
  write(look: string): Promise<string>;
  /** False once the connection this run began under is gone. Nothing is applied after that. */
  current(): boolean;
}

const MAX_ROUNDS = 3;

/**
 * Brings this device and one computer to one value.
 *
 * - A choice made on this device and not yet accepted is sent. Last write wins at the computer;
 *   two devices do not merge this single value.
 * - With nothing pending this is a read. It stores what the computer holds and writes nothing, so
 *   a build that meets an id it cannot draw keeps that id as saved.
 * - A computer that holds nothing is seeded once from the device choice (ADR-0175 migration),
 *   never from another computer and never over a value the computer already has.
 * - Any failure, including an older host without the action, leaves the device cache and the
 *   pending choice untouched.
 */
export async function syncHostBotLook(
  hostId: string,
  ports: LookSyncPorts,
): Promise<LookSyncResult> {
  const store = useBotLookStore;
  try {
    for (let round = 0; round < MAX_ROUNDS; round += 1) {
      const pending = store.getState().pendingByHost[hostId];
      if (pending !== undefined) {
        const accepted = await ports.write(pending);
        if (!ports.current()) return "stale";
        store.getState().clearPending(hostId, pending);
        store.getState().acceptHostValue(hostId, accepted);
        store.getState().markSeeded(hostId);
        if (store.getState().pendingByHost[hostId] === undefined) return "synced";
        continue;
      }
      const held = await ports.read();
      if (!ports.current()) return "stale";
      // A choice made while the read was in flight is sent on the next round.
      if (store.getState().pendingByHost[hostId] !== undefined) continue;
      if (held === null) {
        const seed = store.getState().deviceLook;
        if (isSelectableBotLook(seed) && store.getState().seededByHost[hostId] !== true) {
          // The pending choice guarantees the value is written or retried later, so the
          // one-time seed is recorded now rather than after a later read.
          store.getState().markSeeded(hostId);
          store.setState((state) => ({
            byHost: { ...state.byHost, [hostId]: seed },
            pendingByHost: { ...state.pendingByHost, [hostId]: seed },
          }));
          continue;
        }
        store.getState().acceptHostValue(hostId, null);
        return "synced";
      }
      store.getState().acceptHostValue(hostId, held);
      store.getState().markSeeded(hostId);
      return "synced";
    }
    return store.getState().pendingByHost[hostId] === undefined ? "synced" : "unavailable";
  } catch {
    return "unavailable";
  }
}
