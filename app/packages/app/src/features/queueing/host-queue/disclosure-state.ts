import { useEffect } from "react";
import { create } from "zustand";

interface QueueDisclosureScope {
  /** Messages currently waiting; the pill row shows the toggle only while this is above zero. */
  count: number;
  closed: boolean;
  /** A pill row is mounted for this conversation and renders the toggle itself. */
  hosted: boolean;
}

const EMPTY_SCOPE: QueueDisclosureScope = { count: 0, closed: false, hosted: false };

export const useQueueDisclosureStore = create<{ scopes: Record<string, QueueDisclosureScope> }>(
  () => ({ scopes: {} }),
);

export function queueDisclosureScope(serverId: string, agentId: string): string {
  return JSON.stringify([serverId, agentId]);
}

export function patchQueueDisclosure(scope: string, patch: Partial<QueueDisclosureScope>): void {
  useQueueDisclosureStore.setState((state) => {
    const current = state.scopes[scope] ?? EMPTY_SCOPE;
    const next = { ...current, ...patch };
    if (
      next.count === current.count &&
      next.closed === current.closed &&
      next.hosted === current.hosted
    )
      return state;
    return { scopes: { ...state.scopes, [scope]: next } };
  });
}

export function useQueueDisclosure(scope: string): QueueDisclosureScope {
  return useQueueDisclosureStore((state) => state.scopes[scope] ?? EMPTY_SCOPE);
}

export function toggleQueueClosed(scope: string): void {
  const current = useQueueDisclosureStore.getState().scopes[scope] ?? EMPTY_SCOPE;
  patchQueueDisclosure(scope, { closed: !current.closed });
}

/** The queue publishes its size so the pill row can show or hide the toggle. */
export function usePublishQueueCount(scope: string, count: number): void {
  useEffect(() => {
    // An emptied queue starts open the next time it fills.
    patchQueueDisclosure(scope, count > 0 ? { count } : { count, closed: false });
  }, [scope, count]);
  useEffect(() => () => patchQueueDisclosure(scope, { count: 0, closed: false }), [scope]);
}

/** A pill row claims the toggle for its conversation while mounted. */
export function useHostQueueToggle(scope: string): void {
  useEffect(() => {
    patchQueueDisclosure(scope, { hosted: true });
    return () => patchQueueDisclosure(scope, { hosted: false });
  }, [scope]);
}
