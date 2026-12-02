import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useState } from "react";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { z } from "zod";
import { createValidatedPersistStorage } from "@/storage/validated-persist-storage";

const STORAGE_KEY = "account-host-join-announced";
const STORE_VERSION = 1;

const PersistedStateSchema = z.strictObject({
  announcedByAccount: z.record(z.string(), z.array(z.string())),
});
type PersistedState = z.infer<typeof PersistedStateSchema>;

interface AccountHostAnnouncementState {
  /** Announced identity keys per account user id, across restarts. */
  announcedByAccount: Record<string, string[]>;
  announce(accountUserId: string, identityKey: string): void;
  clearAccount(accountUserId: string): void;
}

/**
 * Which account computers this device has already told the user about. Persisted
 * so a join notice is shown once, not on every app start. A key is the host's
 * server id plus pinned key, so a changed key is a new notice.
 */
export const useAccountHostAnnouncementStore = create<AccountHostAnnouncementState>()(
  persist(
    (set) => ({
      announcedByAccount: {},
      announce: (accountUserId, identityKey) =>
        set((state) => {
          const current = state.announcedByAccount[accountUserId] ?? [];
          if (current.includes(identityKey)) return state;
          return {
            announcedByAccount: {
              ...state.announcedByAccount,
              [accountUserId]: [...current, identityKey],
            },
          };
        }),
      clearAccount: (accountUserId) =>
        set((state) => {
          if (!(accountUserId in state.announcedByAccount)) return state;
          const { [accountUserId]: _removed, ...rest } = state.announcedByAccount;
          return { announcedByAccount: rest };
        }),
    }),
    {
      name: STORAGE_KEY,
      version: STORE_VERSION,
      storage: createValidatedPersistStorage(AsyncStorage, PersistedStateSchema),
      partialize: (state): PersistedState => ({ announcedByAccount: state.announcedByAccount }),
    },
  ),
);

/**
 * True once the persisted announcements are loaded. A watcher must wait, or its
 * first poll would re-announce a computer that was already announced last run.
 */
export function useAccountHostAnnouncementsHydrated(): boolean {
  const [hasHydrated, setHasHydrated] = useState(() =>
    useAccountHostAnnouncementStore.persist.hasHydrated(),
  );
  useEffect(() => {
    if (useAccountHostAnnouncementStore.persist.hasHydrated()) {
      setHasHydrated(true);
      return;
    }
    return useAccountHostAnnouncementStore.persist.onFinishHydration(() => setHasHydrated(true));
  }, []);
  return hasHydrated;
}
