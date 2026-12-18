import { useEffect, useState } from "react";
import { useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import { isDetachedPanelWindow } from "@/workspace-tabs/window-mode";
import { useAccountListSyncStore } from "./store";
import { HostChatSyncWatch } from "./host-chat-watch";
import { useHostChatSyncStore } from "./host-chat-store";
import { SidebarSyncWatch } from "./sidebar-sync";

/** Composes list sync. Everything here travels through the person's own connected hosts. */
export function AccountListSyncWatch() {
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => {
    const stores = [useAccountListSyncStore, useWorkspaceLayoutStore, useHostChatSyncStore];
    const check = () => setHydrated(stores.every((store) => store.persist.hasHydrated()));
    const stops = stores.map((store) => store.persist.onFinishHydration(check));
    check();
    return () => stops.forEach((stop) => stop());
  }, []);
  useEffect(() => {
    if (!hydrated || isDetachedPanelWindow()) return;
    // Older versions overlaid account pins and order and kept the device's previous copy to put
    // back on sign-out. What is on screen now is this device's own copy, so nothing is restored.
    if (useAccountListSyncStore.getState().localBackup)
      useAccountListSyncStore.setState({ localBackup: null });
  }, [hydrated]);
  return (
    <>
      <HostChatSyncWatch hydrated={hydrated} />
      <SidebarSyncWatch />
    </>
  );
}
