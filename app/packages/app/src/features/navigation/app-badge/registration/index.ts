import type { PushAppBadge } from "@getpaseo/protocol/app-badge";
import { otherComputersCount } from "../model";
import { useAppBadgeStore, type AppBadgeState } from "../store";

function registrationFor(state: AppBadgeState, serverId: string): PushAppBadge | null {
  // Before the first count this run, the remembered chats are the best the phone has.
  if (!useAppBadgeStore.persist.hasHydrated()) return null;
  return {
    mode: state.mode,
    otherComputers: otherComputersCount(state.chats ?? state.ledger, serverId, state.mode),
  };
}

/** What to send one computer with this device's push registration; empty until settings load. */
export function appBadgeDelivery(
  serverId: string,
  hostSupportsAppBadge: boolean,
): { appBadge?: PushAppBadge } {
  if (!hostSupportsAppBadge) return {};
  const appBadge = registrationFor(useAppBadgeStore.getState(), serverId);
  return appBadge ? { appBadge } : {};
}

/** Calls back when what this computer should be told has changed. */
export function subscribeAppBadgeDelivery(serverId: string, changed: () => void): () => void {
  let previous = JSON.stringify(registrationFor(useAppBadgeStore.getState(), serverId));
  const notify = () => {
    const next = JSON.stringify(registrationFor(useAppBadgeStore.getState(), serverId));
    if (next === previous) return;
    previous = next;
    changed();
  };
  const unsubscribe = useAppBadgeStore.subscribe(notify);
  const hydrated = useAppBadgeStore.persist.onFinishHydration(notify);
  return () => {
    unsubscribe();
    hydrated();
  };
}
