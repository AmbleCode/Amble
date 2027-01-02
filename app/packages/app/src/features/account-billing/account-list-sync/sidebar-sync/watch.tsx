import { useEffect, useState } from "react";
import { isSidebarListKey } from "@getpaseo/protocol/sidebar-sync";
import { observeLocalDaemonServerId } from "@/hooks/use-is-local-daemon";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { useSidebarViewStore } from "@/stores/sidebar-view-store";
import { useSidebarCollapsedSectionsStore } from "@/stores/sidebar-collapsed-sections-store";
import { useProjectGroups } from "@/stores/project-groups-store";
import { useWorkspaceGroups } from "@/stores/workspace-groups-store";
import { useSidebarOrderStore } from "@/stores/sidebar-order-store";
import { useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import { isDetachedPanelWindow } from "@/workspace-tabs/window-mode";
import { useAccountListSyncStore } from "../store";
import { startAccountListCopy } from "./account-copy";
import { startSidebarSync } from "./engine";
import { isLocalListGrowth, readListPreferences } from "./lists";
import { isOwnComputer } from "./own-computers";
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
      useWorkspaceGroups,
      useSidebarOrderStore,
      useWorkspaceLayoutStore,
      useSidebarSyncStore,
    ];
    const check = () => setHydrated(stores.every((store) => store.persist.hasHydrated()));
    const stops = stores.map((store) => store.persist.onFinishHydration(check));
    check();
    return () => stops.forEach((stop) => stop());
  }, []);
  useEffect(() => {
    if (!enabled) useAccountListSyncStore.setState({ phase: "disabled" });
    if (!enabled || !hydrated) return;
    const localDaemon = observeLocalDaemonServerId();
    const engine = startSidebarSync({
      sourceId: useSidebarSyncStore.getState().sourceId,
      read: readSidebarPreferences,
      apply: applySidebarPreferences,
      entries: () => useSidebarSyncStore.getState().entries,
      save: (entries) => useSidebarSyncStore.getState().save(entries),
      keepLocal: (key, before, after) =>
        isSidebarListKey(key) && isLocalListGrowth(key, before, after),
      onSynchronized: () => {
        if (!useSidebarSyncStore.getState().hasSynced)
          useSidebarSyncStore.setState({ hasSynced: true });
      },
      hosts: () => {
        const local = localDaemon.get();
        const localServerId = local.status === "resolved" ? local.serverId : null;
        const saved = getHostRuntimeStore().getHosts();
        return Object.fromEntries(
          Object.entries(useSessionStore.getState().sessions).map(([id, session]) => [
            id,
            {
              client: session.client,
              clientGeneration: session.clientGeneration,
              supported: session.serverInfo?.features?.sidebarSync === true,
              lists:
                session.serverInfo?.features?.sidebarSyncLists === true &&
                isOwnComputer(id, localServerId, saved),
            },
          ]),
        );
      },
      subscribe: subscribeSidebarPreferences,
      subscribeHosts: (listener) => {
        const stopLocal = localDaemon.subscribe(listener);
        const stopSaved = getHostRuntimeStore().subscribeHostList(listener);
        const stopSessions = useSessionStore.subscribe((state, previous) => {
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
                  before.serverInfo?.features?.sidebarSync ||
                session.serverInfo?.features?.sidebarSyncLists !==
                  before.serverInfo?.features?.sidebarSyncLists
              );
            })
          )
            listener();
        });
        return () => {
          stopLocal();
          stopSaved();
          stopSessions();
        };
      },
      status: (phase) => {
        useSidebarSyncStatus.setState({ phase });
        useAccountListSyncStore.setState({ phase });
      },
    });
    let stopCopy = () => {};
    let stopChats = () => {};
    if (!isDetachedPanelWindow()) {
      if (!useSidebarSyncStore.getState().listsOffered) {
        engine.offer(readListPreferences());
        useSidebarSyncStore.setState({ listsOffered: true });
      }
      stopCopy = startAccountListCopy((values) => engine.offer(values));
      // A synced pin waits until its chat appears in a host's list. Only directory changes matter.
      stopChats = useSessionStore.subscribe((state, previous) => {
        const next = Object.entries(state.sessions);
        if (
          next.length !== Object.keys(previous.sessions).length ||
          next.some(([id, session]) => previous.sessions[id]?.agents !== session.agents)
        )
          engine.reapply();
      });
    }
    return () => {
      stopCopy();
      stopChats();
      engine.close();
    };
  }, [enabled, hydrated]);
  return null;
}
