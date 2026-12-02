import { create } from "zustand";
import type { DurableWriteResult } from "./storage";

/**
 * Local storage outcomes, kept out of the persisted envelope on purpose.
 *
 * `createDurableSyncStorage` reports from inside `setItem`, which zustand calls during
 * `persist`. If that report wrote to the persisted store it would re-enter `setItem` and
 * recurse. A separate store with no `persist` cannot reach the storage path at all, so a
 * notification can never cause the write that triggered it.
 *
 * It is also device-local by definition: whether *this* device managed to save is not a
 * property of the account, and other devices must never see or inherit it.
 */
export type SyncStorageStatus =
  | { readonly state: "idle" }
  | {
      readonly state: "rejected";
      /** `invalid`, `per-map` or `aggregate`. The row maps these onto one honest warning. */
      readonly reason: "invalid" | "per-map" | "aggregate";
    }
  | { readonly state: "failed"; readonly reason: "backing" };

interface SyncStorageStatusStore {
  status: SyncStorageStatus;
  /**
   * Apply a write outcome. A later write always wins, so a stale success cannot clear a
   * newer refusal — the writes themselves are already serialized in the storage adapter.
   */
  report(result: DurableWriteResult): void;
}

export const useSyncStorageStatusStore = create<SyncStorageStatusStore>()((set) => ({
  status: { state: "idle" },
  report: (result) => set({ status: toStatus(result) }),
}));

/** Only the category travels; no account id, byte count or timestamp. */
function toStatus(result: DurableWriteResult): SyncStorageStatus {
  if (result.status === "stored") return { state: "idle" };
  if (result.status === "failed") return { state: "failed", reason: "backing" };
  return { state: "rejected", reason: result.reason };
}

/**
 * Only the category, never an account id, a byte count or a timestamp.
 *
 * A budget refusal is a full-storage message and a backing failure is a save-failure one, so
 * the two read differently to the person. An `invalid` proposal is not a budget problem at
 * all — it is a failure to save, and must not borrow the "no longer fit" wording.
 */
export function syncStorageStatusMessage(
  status: SyncStorageStatus,
  t: (key: string) => string,
): string | null {
  if (status.state === "rejected") {
    return status.reason === "invalid"
      ? t("workspaceChrome.settings.general.accountListSync.storageFailed")
      : t("workspaceChrome.settings.general.accountListSync.storageFull");
  }
  if (status.state === "failed")
    return t("workspaceChrome.settings.general.accountListSync.storageFailed");
  return null;
}
