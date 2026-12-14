import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { getHostRuntimeStore, isHostRuntimeConnected } from "@/runtime/host-runtime";

/**
 * A close asked for before this device has its host connection. Tabs can be on screen from saved
 * state by then, so the archive waits for the connection instead of being dropped, which would
 * leave the chats open on every other device.
 */
export function closeClientWhenConnected(serverId: string): Pick<DaemonClient, "closeItems"> {
  return {
    closeItems: async (input) => (await connectedClient(serverId)).closeItems(input),
  };
}

function connectedClient(serverId: string): Promise<DaemonClient> {
  const store = getHostRuntimeStore();
  return new Promise((resolve) => {
    let unsubscribe: (() => void) | undefined;
    const check = () => {
      const client = store.getClient(serverId);
      if (!client || !isHostRuntimeConnected(store.getSnapshot(serverId))) return false;
      unsubscribe?.();
      resolve(client);
      return true;
    };
    if (!check()) unsubscribe = store.subscribe(serverId, check);
  });
}
