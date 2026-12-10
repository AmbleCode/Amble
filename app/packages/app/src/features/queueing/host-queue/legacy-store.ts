import { useEffect, useMemo } from "react";
import { create } from "zustand";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { SharedQueueEntry, SharedQueueSnapshot } from "@getpaseo/protocol/shared-queue";

/**
 * Apps from before the host queue keep their waiting messages in the host's shared queue. The
 * host still delivers those; this lists them so a newer app can see and act on them.
 */
interface LegacyState {
  hosts: Record<string, SharedQueueSnapshot>;
}

export const useLegacyQueueStore = create<LegacyState>(() => ({ hosts: {} }));

export function applyLegacySnapshot(serverId: string, snapshot: SharedQueueSnapshot): void {
  useLegacyQueueStore.setState((state) => {
    // A reply can arrive after a newer update.
    if ((state.hosts[serverId]?.revision ?? -1) > snapshot.revision) return state;
    return { hosts: { ...state.hosts, [serverId]: snapshot } };
  });
}

export type LegacyQueueClient = Pick<
  DaemonClient,
  "listSharedQueue" | "on" | "subscribeConnectionStatus" | "getLastServerInfoMessage"
>;

/** Lists the host's shared queue now and after every reconnect, and follows its updates. */
export function watchLegacyQueue(client: LegacyQueueClient, serverId: string): () => void {
  let stopped = false;
  const list = () => {
    if (client.getLastServerInfoMessage()?.features?.sharedPendingQueue !== true) return;
    client
      .listSharedQueue()
      .then((snapshot) => {
        if (!stopped) applyLegacySnapshot(serverId, snapshot);
        return undefined;
      })
      // Nothing to show until the next connection; the host still delivers.
      .catch(() => undefined);
  };
  const unlisten = client.on("shared_queue_update", (message) => {
    applyLegacySnapshot(serverId, message.payload);
  });
  const unstatus = client.subscribeConnectionStatus((state) => {
    if (state.status !== "connected") {
      // A restarted host counts revisions from the start again.
      useLegacyQueueStore.setState((current) => {
        const hosts = { ...current.hosts };
        delete hosts[serverId];
        return { hosts };
      });
      return;
    }
    list();
  });
  list();
  return () => {
    stopped = true;
    unlisten();
    unstatus();
  };
}

export function legacyEntriesFor(
  snapshot: SharedQueueSnapshot | undefined,
  agentId: string,
): SharedQueueEntry[] {
  return (snapshot?.entries ?? [])
    .filter((entry) => entry.agentId === agentId)
    .sort((left, right) => left.order - right.order);
}

export function useLegacyQueue(
  client: LegacyQueueClient | null,
  serverId: string,
  agentId: string,
): SharedQueueEntry[] {
  useEffect(() => {
    if (!client) return undefined;
    return watchLegacyQueue(client, serverId);
  }, [client, serverId]);
  const snapshot = useLegacyQueueStore((state) => state.hosts[serverId]);
  return useMemo(() => legacyEntriesFor(snapshot, agentId), [agentId, snapshot]);
}
