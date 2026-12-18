import AsyncStorage from "@/storage/legacy-key-storage";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { SidebarSyncEntries } from "@getpaseo/protocol/sidebar-sync";
import { createSidebarSyncStorage, type SavedSidebarSync } from "./storage";
export const useSidebarSyncStatus = create<{
  phase: "checking" | "syncing" | "synced" | "unavailable";
  storageFailed: boolean;
}>(() => ({ phase: "checking", storageFailed: false }));

const storage = createSidebarSyncStorage(AsyncStorage, (storageFailed) =>
  useSidebarSyncStatus.setState({ storageFailed }),
);
export const useSidebarSyncStore = create<
  SavedSidebarSync & { save(entries: SidebarSyncEntries): void }
>()(
  persist(
    (set) => ({
      sourceId: globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`,
      entries: {},
      hasSynced: false,
      save: (entries) => set({ entries }),
    }),
    {
      name: "amble-sidebar-sync-v1",
      storage,
      partialize: ({ sourceId, entries, hasSynced, listsOffered, copiedAccounts }) => ({
        sourceId,
        entries,
        hasSynced,
        listsOffered,
        copiedAccounts,
      }),
    },
  ),
);
