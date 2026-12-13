/** The Bot this chat is handed to, until it is sent or cleared. Kept for this app session only. */
import { create } from "zustand";
import { useSyncExternalStore } from "react";
import type { DelegateTarget } from "./delegate";
import type { TagSource } from "./targets";

const sourceKey = (source: TagSource) => `${source.serverId}:${source.agentId}`;

interface DelegateChoices {
  chosen: Record<string, DelegateTarget>;
}

const useDelegateStore = create<DelegateChoices>(() => ({ chosen: {} }));

/** The target chosen for this composer, or null. */
export function readDelegateTarget(source: TagSource): DelegateTarget | null {
  return useDelegateStore.getState().chosen[sourceKey(source)] ?? null;
}

export function chooseDelegateTarget(source: TagSource, target: DelegateTarget): void {
  useDelegateStore.setState(({ chosen }) => ({
    chosen: { ...chosen, [sourceKey(source)]: target },
  }));
}

export function clearDelegateTarget(source: TagSource): void {
  useDelegateStore.setState(({ chosen }) => {
    if (!(sourceKey(source) in chosen)) return { chosen };
    const next = { ...chosen };
    delete next[sourceKey(source)];
    return { chosen: next };
  });
}

export function useDelegateTarget(source: TagSource): DelegateTarget | null {
  const key = sourceKey(source);
  return useSyncExternalStore(
    useDelegateStore.subscribe,
    () => useDelegateStore.getState().chosen[key] ?? null,
    () => useDelegateStore.getState().chosen[key] ?? null,
  );
}
