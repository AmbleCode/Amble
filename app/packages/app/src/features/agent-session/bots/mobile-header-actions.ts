import { useSyncExternalStore, type ReactNode } from "react";

// On a compact screen the open conversation's controls live in the screen header instead of a row
// below it. The conversation panel publishes them here and the header shows them; there is one
// open conversation at a time, so one slot is enough. Presentation only: the controls keep their
// own state, permissions and handlers.
let current: ReactNode = null;
const listeners = new Set<() => void>();

export function setMobileHeaderActions(node: ReactNode): void {
  if (current === node) return;
  current = node;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useMobileHeaderActions(): ReactNode {
  return useSyncExternalStore(
    subscribe,
    () => current,
    () => null,
  );
}
