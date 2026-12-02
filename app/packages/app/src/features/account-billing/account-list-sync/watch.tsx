import { useEffect, useState } from "react";
import {
  getAccountBridge,
  getAccountSessionGeneration,
  isAccountSessionCurrent,
} from "@/features/account-billing/account";
import {
  requestAccountStatus,
  subscribeAccountStatusTicks,
} from "@/features/account-billing/account/session/index";
import { useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import { useSidebarOrderStore } from "@/stores/sidebar-order-store";
import { useSessionStore } from "@/stores/session-store";
import { isDetachedPanelWindow } from "@/workspace-tabs/window-mode";
import { useAccountListSyncStore } from "./store";
import { startListSync } from "./engine";
import {
  readDeviceLists,
  restoreDeviceLists,
  applyDeviceLists,
  subscribeDeviceLists,
} from "./lists";
import { exchangeAccountLists } from "./transport";
import { HostChatSyncWatch } from "./host-chat-watch";
import { useHostChatSyncStore } from "./host-chat-store";
import { SidebarSyncWatch } from "./sidebar-sync";

export function AccountListSyncWatch() {
  const enabled = useAccountListSyncStore((state) => state.enabled);
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => {
    const stores = [
      useAccountListSyncStore,
      useWorkspaceLayoutStore,
      useSidebarOrderStore,
      useHostChatSyncStore,
    ];
    const check = () => setHydrated(stores.every((store) => store.persist.hasHydrated()));
    const stops = stores.map((store) => store.persist.onFinishHydration(check));
    check();
    return () => stops.forEach((stop) => stop());
  }, []);
  useEffect(() => {
    // Lists belong to the main window. A detached window would apply the shared backup and
    // pins to its own layout, opening chats that are still shown elsewhere.
    if (!hydrated || isDetachedPanelWindow()) return;
    let closed = false;
    let checking = false;
    let activeUser: string | null = null;
    let activeGeneration = -1;
    let engine: ReturnType<typeof startListSync> | null = null;
    const retire = (keepCurrent = false) => {
      engine?.close();
      engine = null;
      activeUser = null;
      const backup = useAccountListSyncStore.getState().localBackup;
      if (backup && !keepCurrent) restoreDeviceLists(backup);
      useAccountListSyncStore.setState({ localBackup: null });
    };
    // Recover an interrupted previous app session's independent device state.
    retire();
    const check = async () => {
      if (closed || checking) return;
      checking = true;
      try {
        const status = getAccountBridge() ? await requestAccountStatus() : undefined;
        if (closed) return;
        const userId = status?.phase === "connected" ? (status.userId ?? null) : null;
        const generation = getAccountSessionGeneration();
        if (!enabled || !userId) {
          retire(!enabled);
          useAccountListSyncStore.setState({ userId, phase: !enabled ? "disabled" : "signed-out" });
          return;
        }
        if (activeUser === userId && activeGeneration === generation) return;
        retire();
        activeUser = userId;
        activeGeneration = generation;
        useAccountListSyncStore.setState({
          userId,
          localBackup: readDeviceLists(),
          phase: "syncing",
        });
        engine = startListSync({
          userId,
          current: () => !closed && enabled && isAccountSessionCurrent(userId, generation),
          read: readDeviceLists,
          apply: applyDeviceLists,
          subscribe: subscribeDeviceLists,
          exchange: exchangeAccountLists,
          cached: () => useAccountListSyncStore.getState().cachedByAccount[userId],
          saveCache: (entries) =>
            useAccountListSyncStore.setState((state) => ({
              cachedByAccount: { ...state.cachedByAccount, [userId]: entries },
            })),
          pending: () => useAccountListSyncStore.getState().pendingByAccount[userId] ?? {},
          savePending: (entries) => useAccountListSyncStore.getState().savePending(userId, entries),
          status: (phase) => useAccountListSyncStore.setState({ phase }),
        });
      } catch {
        if (!closed) useAccountListSyncStore.setState({ phase: "unavailable" });
      } finally {
        checking = false;
      }
    };
    // Timeline changes don't require replaying list state. Only agent-directory changes do.
    let directories = Object.values(useSessionStore.getState().sessions).map(
      (session) => session.agents,
    );
    const unsubscribe = useSessionStore.subscribe((state) => {
      const next = Object.values(state.sessions).map((session) => session.agents);
      if (
        next.length === directories.length &&
        next.every((agents, index) => agents === directories[index])
      )
        return;
      directories = next;
      engine?.reapply();
    });
    void check();
    const stopTicks = subscribeAccountStatusTicks(() => void check());
    return () => {
      closed = true;
      stopTicks();
      unsubscribe();
      retire(!useAccountListSyncStore.getState().enabled);
    };
  }, [enabled, hydrated]);
  return (
    <>
      <HostChatSyncWatch hydrated={hydrated} />
      <SidebarSyncWatch />
    </>
  );
}
