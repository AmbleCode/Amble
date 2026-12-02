import { create } from "zustand";
import type { SharedQueueSnapshot } from "@getpaseo/protocol/shared-queue";

export interface SharedQueueState extends SharedQueueSnapshot {
  sourceId?: string;
  sourceLabel?: string;
  status: "offline" | "syncing" | "synced" | "error" | "unsupported";
}
export const useSharedQueueStore = create<{ hosts: Record<string, SharedQueueState> }>(() => ({
  hosts: {},
}));
export function updateSharedQueue(serverId: string, patch: Partial<SharedQueueState>): void {
  useSharedQueueStore.setState((state) => {
    const previous = state.hosts[serverId] ?? {
      entries: [],
      revision: -1,
      status: "offline" as const,
    };
    if (patch.revision !== undefined && patch.revision < previous.revision) {
      return {
        hosts: {
          ...state.hosts,
          [serverId]: { ...previous, ...(patch.sourceId ? { sourceId: patch.sourceId } : {}) },
        },
      };
    }
    return { hosts: { ...state.hosts, [serverId]: { ...previous, ...patch } } };
  });
}
const stagingFailureKey = (serverId: string, agentId: string, itemId: string) =>
  [serverId, agentId, itemId].join("\u0000");

/**
 * Items whose attachments could not be staged on the host. Delivery stops waiting for the
 * host to hold their bytes and sends from this device instead of staying queued silently.
 */
export const useStagingFailureStore = create<{ items: Record<string, true> }>(() => ({
  items: {},
}));
export function markStagingFailed(serverId: string, agentId: string, itemId: string): void {
  const key = stagingFailureKey(serverId, agentId, itemId);
  if (useStagingFailureStore.getState().items[key]) return;
  useStagingFailureStore.setState((state) => ({ items: { ...state.items, [key]: true } }));
}
export function clearStagingFailed(serverId: string, agentId: string, itemId: string): void {
  const key = stagingFailureKey(serverId, agentId, itemId);
  if (!useStagingFailureStore.getState().items[key]) return;
  useStagingFailureStore.setState((state) => {
    const items = { ...state.items };
    delete items[key];
    return { items };
  });
}
export function isStagingFailed(serverId: string, agentId: string, itemId: string): boolean {
  return (
    useStagingFailureStore.getState().items[stagingFailureKey(serverId, agentId, itemId)] === true
  );
}
export function clearStagingFailuresForHost(serverId: string): void {
  const prefix = `${serverId}\u0000`;
  useStagingFailureStore.setState((state) => ({
    items: Object.fromEntries(
      Object.entries(state.items).filter(([key]) => !key.startsWith(prefix)),
    ),
  }));
}
export function clearSharedQueue(serverId: string): void {
  useSharedQueueStore.setState((state) => {
    const hosts = { ...state.hosts };
    delete hosts[serverId];
    return { hosts };
  });
}
