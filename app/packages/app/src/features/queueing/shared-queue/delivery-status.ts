import { create } from "zustand";

/** Why a queued message is sitting unsent even though its conversation is idle. */
export type QueueDeliveryReason =
  | "waiting_sync"
  | "needs_permission"
  | "failed"
  | "unconfirmed";

export interface QueueDeliveryStatus {
  reason: QueueDeliveryReason;
  /** Error text for failed/unconfirmed deliveries. */
  detail?: string;
  /** Automatic sends made so far; bounded by the dispatcher's backoff. */
  attempts: number;
}

export const queueDeliveryKey = (serverId: string, agentId: string, itemId: string) =>
  [serverId, agentId, itemId].join("\u0000");
const keyOf = queueDeliveryKey;

export const useQueueDeliveryStore = create<{ items: Record<string, QueueDeliveryStatus> }>(() => ({
  items: {},
}));

export function setQueueDeliveryStatus(
  serverId: string,
  agentId: string,
  itemId: string,
  status: QueueDeliveryStatus,
): void {
  const key = keyOf(serverId, agentId, itemId);
  const previous = useQueueDeliveryStore.getState().items[key];
  if (
    previous &&
    previous.reason === status.reason &&
    previous.detail === status.detail &&
    previous.attempts === status.attempts
  )
    return;
  useQueueDeliveryStore.setState((state) => ({ items: { ...state.items, [key]: status } }));
}

export function clearQueueDeliveryStatus(serverId: string, agentId: string, itemId: string): void {
  const key = keyOf(serverId, agentId, itemId);
  if (!(key in useQueueDeliveryStore.getState().items)) return;
  useQueueDeliveryStore.setState((state) => {
    const items = { ...state.items };
    delete items[key];
    return { items };
  });
}

export function clearQueueDeliveryStatusForHost(serverId: string): void {
  const prefix = `${serverId}\u0000`;
  useQueueDeliveryStore.setState((state) => ({
    items: Object.fromEntries(
      Object.entries(state.items).filter(([key]) => !key.startsWith(prefix)),
    ),
  }));
}

export function readQueueDeliveryStatus(
  serverId: string,
  agentId: string,
  itemId: string,
): QueueDeliveryStatus | undefined {
  return useQueueDeliveryStore.getState().items[keyOf(serverId, agentId, itemId)];
}

export function useQueueDeliveryStatus(
  serverId: string,
  agentId: string,
  itemId: string,
): QueueDeliveryStatus | undefined {
  return useQueueDeliveryStore((state) => state.items[keyOf(serverId, agentId, itemId)]);
}
