import { useSyncExternalStore } from "react";

/** A phone-side target for an incoming watch call. */
export interface WatchRingTarget {
  targetKey: string;
  identity: string;
  title: string;
  label: string;
}

interface WatchRingSnapshot {
  ready: boolean;
  /** The phone's live-call capability is available for the current targets. */
  available: boolean;
  targets: WatchRingTarget[];
}

type RingHandler = (target: WatchRingTarget) => boolean;

let handler: RingHandler | null = null;
let snapshot: WatchRingSnapshot = { ready: false, available: false, targets: [] };
let lastTargets = "";
const listeners = new Set<() => void>();

function emit(next: WatchRingSnapshot) {
  snapshot = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * The watch companion host publishes the phone's live call targets and the handler that rings
 * the watch. The Settings control reads the same source, so it rings for a real agent instead of
 * opening a second navigation or call owner.
 */
export function setWatchRingSource(
  targets: WatchRingTarget[],
  next: RingHandler,
  available: boolean,
) {
  handler = next;
  const key = JSON.stringify([targets, available]);
  if (key === lastTargets && snapshot.ready) return;
  lastTargets = key;
  emit({ ready: true, available, targets });
}

export function clearWatchRingSource(next: RingHandler) {
  // A newer host may already have replaced this one during a remount.
  if (handler !== next) return;
  handler = null;
  lastTargets = "";
  emit({ ready: false, available: false, targets: [] });
}

export function ringWatch(target: WatchRingTarget): boolean {
  return handler?.(target) ?? false;
}

export function useWatchRing(): WatchRingSnapshot {
  return useSyncExternalStore(
    subscribe,
    () => snapshot,
    () => snapshot,
  );
}
