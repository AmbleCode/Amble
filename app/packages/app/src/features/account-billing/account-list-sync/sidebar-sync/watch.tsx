import { useEffect, useState } from "react";
import { useSessionStore } from "@/stores/session-store";
import { useSidebarViewStore } from "@/stores/sidebar-view-store";
import { useSidebarCollapsedSectionsStore } from "@/stores/sidebar-collapsed-sections-store";
import { useProjectGroups } from "@/stores/project-groups-store";
import { useAccountListSyncStore } from "../store";
import { startSidebarSync } from "./engine";
import {
  applySidebarPreferences,
  readSidebarPreferences,
  subscribeSidebarPreferences,
} from "./model";
import { useSidebarSyncStatus, useSidebarSyncStore } from "./store";

export function SidebarSyncWatch() {
  const enabled = useAccountListSyncStore((state) => state.enabled);
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => {
    const stores = [
      useAccountListSyncStore,
      useSidebarViewStore,
      useSidebarCollapsedSectionsStore,
      useProjectGroups,
      useSidebarSyncStore,
    ];
    const check = () => setHydrated(stores.every((store) => store.persist.hasHydrated()));
    const stops = stores.map((store) => store.persist.onFinishHydration(check));
    check();
    return () => stops.forEach((stop) => stop());
  }, []);
  useEffect(() => {
    if (!enabled || !hydrated) return;
    const engine = startSidebarSync({
      sourceId: useSidebarSyncStore.getState().sourceId,
      read: readSidebarPreferences,
      apply: applySidebarPreferences,
      entries: () => useSidebarSyncStore.getState().entries,
      save: (entries) => useSidebarSyncStore.getState().save(entries),
      onSynchronized: () => {
        if (!useSidebarSyncStore.getState().hasSynced)
          useSidebarSyncStore.setState({ hasSynced: true });
      },
      hosts: () =>
        Object.fromEntries(
          Object.entries(useSessionStore.getState().sessions).map(([id, session]) => [
            id,
            {
              client: session.client,
              clientGeneration: session.clientGeneration,
              supported: session.serverInfo?.features?.sidebarSync === true,
            },
          ]),
        ),
      subscribe: subscribeSidebarPreferences,
      subscribeHosts: (listener) =>
        useSessionStore.subscribe((state, previous) => {
          const next = Object.entries(state.sessions);
          if (
            next.length !== Object.keys(previous.sessions).length ||
            next.some(([id, session]) => {
              const before = previous.sessions[id];
              return (
                !before ||
                session.client !== before.client ||
                session.clientGeneration !== before.clientGeneration ||
                session.serverInfo?.features?.sidebarSync !==
                  before.serverInfo?.features?.sidebarSync
              );
            })
          )
            listener();
        }),
      status: (phase) => useSidebarSyncStatus.setState({ phase }),
    });
    return () => engine.close();
  }, [enabled, hydrated]);
  return null;
}
