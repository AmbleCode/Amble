import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCallback, useMemo } from "react";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { z } from "zod";
import { createValidatedPersistStorage } from "@/storage/validated-persist-storage";

const ACCOUNT_HOST_PAIRING_STORAGE_KEY = "account-host-pairing-selection";
const ACCOUNT_HOST_PAIRING_STORE_VERSION = 1;

const PersistedStateSchema = z.strictObject({
  selectedByAccount: z.record(z.string(), z.array(z.string())),
});
type PersistedState = z.infer<typeof PersistedStateSchema>;

interface AccountHostPairingState {
  /** Selected `serverId`s per account user id. The only pairing preference. */
  selectedByAccount: Record<string, string[]>;
  toggle(accountUserId: string, serverId: string): void;
  clearAccount(accountUserId: string): void;
}

/**
 * The set of account computers this device will pair to automatically. It is a
 * user preference, not authority: the host still decides what the account may do.
 * A discovered computer starts unselected, so nothing is admitted without an
 * explicit choice.
 */
export const useAccountHostPairingStore = create<AccountHostPairingState>()(
  persist(
    (set) => ({
      selectedByAccount: {},
      toggle: (accountUserId, serverId) =>
        set((state) => {
          const current = state.selectedByAccount[accountUserId] ?? [];
          const next = current.includes(serverId)
            ? current.filter((id) => id !== serverId)
            : [...current, serverId];
          return { selectedByAccount: { ...state.selectedByAccount, [accountUserId]: next } };
        }),
      clearAccount: (accountUserId) =>
        set((state) => {
          if (!(accountUserId in state.selectedByAccount)) return state;
          const { [accountUserId]: _removed, ...rest } = state.selectedByAccount;
          return { selectedByAccount: rest };
        }),
    }),
    {
      name: ACCOUNT_HOST_PAIRING_STORAGE_KEY,
      version: ACCOUNT_HOST_PAIRING_STORE_VERSION,
      storage: createValidatedPersistStorage(AsyncStorage, PersistedStateSchema),
      partialize: (state): PersistedState => ({ selectedByAccount: state.selectedByAccount }),
    },
  ),
);

export interface AccountHostPairingSelection {
  selected: ReadonlySet<string>;
  toggle(serverId: string): void;
}

/** Selection for one account, or an empty, inert selection when signed out. */
export function useAccountHostPairingSelection(
  accountUserId: string | null,
): AccountHostPairingSelection {
  const selectedByAccount = useAccountHostPairingStore((state) => state.selectedByAccount);
  const toggleSelection = useAccountHostPairingStore((state) => state.toggle);
  const selected = useMemo(
    () => new Set(accountUserId ? (selectedByAccount[accountUserId] ?? []) : []),
    [accountUserId, selectedByAccount],
  );
  const toggle = useCallback(
    (serverId: string) => {
      if (accountUserId) toggleSelection(accountUserId, serverId);
    },
    [accountUserId, toggleSelection],
  );
  return { selected, toggle };
}
