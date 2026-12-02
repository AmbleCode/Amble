import { useSyncExternalStore } from "react";
import { useAccountListSyncStore } from "../store";
import { useSidebarSyncStore } from "./store";

function subscribeHydration(listener: () => void) {
  const stores = [useAccountListSyncStore, useSidebarSyncStore];
  const stops = stores.flatMap((store) => [
    store.persist.onHydrate(listener),
    store.persist.onFinishHydration(listener),
  ]);
  return () => stops.forEach((stop) => stop());
}
const hydrated = () =>
  useAccountListSyncStore.persist.hasHydrated() && useSidebarSyncStore.persist.hasHydrated();

/** Keep shared selections while offline; entirely local/older Hosts retain cleanup. */
export function usePreserveSyncedSidebarFilters(): boolean {
  const enabled = useAccountListSyncStore((state) => state.enabled);
  const hasSynced = useSidebarSyncStore((state) => state.hasSynced === true);
  const ready = useSyncExternalStore(subscribeHydration, hydrated, () => false);
  return !ready || (enabled && hasSynced);
}
