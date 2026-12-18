/** The Bot this chat is handed to, until it is sent or cleared. Kept for this app session only. */
import { create } from "zustand";
import { useSyncExternalStore } from "react";
import type { DelegateTarget } from "./delegate";
import type { TagSource } from "./targets";

const sourceKey = (source: TagSource) => `${source.serverId}:${source.agentId}`;

interface DelegateChoices {
  chosen: Record<string, DelegateTarget>;
  /** Composers that have a Bot to hand to right now. */
  available: Record<string, true>;
  /** The composer whose picker is open, or null. */
  picking: string | null;
}

const useDelegateStore = create<DelegateChoices>(() => ({
  chosen: {},
  available: {},
  picking: null,
}));

/** Opens this composer's picker for `/delegate`. False when it has no Bot to hand to. */
export function openDelegatePicker(source: TagSource): boolean {
  const key = sourceKey(source);
  if (!useDelegateStore.getState().available[key]) return false;
  useDelegateStore.setState({ picking: key });
  return true;
}

export function closeDelegatePicker(): void {
  useDelegateStore.setState({ picking: null });
}

/** Called by the mounted picker; returns the cleanup for when it goes away. */
export function offerDelegatePicker(source: TagSource): () => void {
  const key = sourceKey(source);
  useDelegateStore.setState(({ available }) => ({ available: { ...available, [key]: true } }));
  return () =>
    useDelegateStore.setState(({ available, picking }) => {
      const next = { ...available };
      delete next[key];
      return { available: next, picking: picking === key ? null : picking };
    });
}

export function useDelegatePickerOpen(source: TagSource): boolean {
  const key = sourceKey(source);
  return useDelegateStore((state) => state.picking === key);
}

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
