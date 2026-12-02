import AsyncStorage from "@/storage/legacy-key-storage";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { AccountListEntries } from "@getpaseo/protocol/account-list-sync";
import { createDurableSyncStorage, durableBytes, type DurableSyncState } from "./storage";
import { useSyncStorageStatusStore } from "./storage-status";

export type SyncPhase =
  | "checking"
  | "signed-out"
  | "disabled"
  | "syncing"
  | "synced"
  | "unavailable"
  /**
   * The account's exchanged presentation state no longer fits the service's budget.
   * This is permanent for that account: reconnecting cannot shrink accumulated history,
   * so the engine stops retrying and keeps every local edit.
   */
  | "capacity";

type SyncState = DurableSyncState & {
  userId: string | null;
  phase: SyncPhase;
  setEnabled(enabled: boolean): void;
  savePending(userId: string, entries: AccountListEntries): void;
  saveCache(userId: string, entries: AccountListEntries): void;
  clearPending(userId: string): void;
};

export const useAccountListSyncStore = create<SyncState>()(
  persist(
    (set) => ({
      enabled: true,
      pendingByAccount: {},
      cachedByAccount: {},
      localBackup: null,
      userId: null,
      phase: "checking",
      setEnabled: (enabled) => set({ enabled }),
      savePending: (userId, entries) =>
        set((state) => ({
          pendingByAccount: { ...state.pendingByAccount, [userId]: entries },
        })),
      saveCache: (userId, entries) =>
        set((state) => ({ cachedByAccount: { ...state.cachedByAccount, [userId]: entries } })),
      clearPending: (userId) =>
        set((state) => {
          const pendingByAccount = { ...state.pendingByAccount };
          delete pendingByAccount[userId];
          return { pendingByAccount };
        }),
    }),
    {
      name: "amble-account-list-sync-v1",
      // Durable rather than wire-bounded: pending edits and the cached account snapshot
      // are the only restart-surviving copy of this device's presentation state, so they
      // are never limited by the network budget and a bad write never deletes them.
      // The outcome of each write goes to a separate non-persisted store, so reporting a
      // refusal cannot re-enter this one.
      storage: createDurableSyncStorage({
        backing: AsyncStorage,
        onWriteResult: (result) => useSyncStorageStatusStore.getState().report(result),
      }),
      partialize: ({ enabled, pendingByAccount, localBackup, cachedByAccount }) => ({
        enabled,
        pendingByAccount,
        localBackup,
        cachedByAccount,
      }),
    },
  ),
);

export {
  ACCOUNT_LIST_SYNC_LOCAL_MAX_BYTES,
  ACCOUNT_LIST_SYNC_LOCAL_MAX_TOTAL_BYTES,
  durableBytes,
} from "./storage";
export type { DurableSyncState, DurableWriteResult } from "./storage";
