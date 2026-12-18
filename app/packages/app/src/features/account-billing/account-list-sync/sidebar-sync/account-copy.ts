import type { AccountListEntries } from "@getpaseo/protocol/account-list-sync";
import {
  getAccountBridge,
  getAccountSessionGeneration,
  isAccountSessionCurrent,
} from "@/features/account-billing/account";
import {
  requestAccountStatus,
  subscribeAccountStatusTicks,
} from "@/features/account-billing/account/session/index";
import { useAccountListSyncStore } from "../store";
import { exchangeAccountLists } from "../transport";
import { preferencesFromAccountLists } from "./lists";
import type { SidebarPreferences } from "./model";
import { useSidebarSyncStore } from "./store";

const without = <T>(record: Record<string, T>, key: string) =>
  Object.fromEntries(Object.entries(record).filter(([item]) => item !== key));

/**
 * Pins and list order used to be saved with the signed-in account. Each device reads that
 * saved copy once per account and offers it to the host-owned sidebar document. This is the
 * only use left of the account list service, and it sends nothing.
 */
export function startAccountListCopy(offer: (values: SidebarPreferences) => void): () => void {
  let closed = false;
  let running = false;
  let nextAttempt = 0;
  let retryDelay = 5000;
  const check = async () => {
    if (closed || running || !getAccountBridge() || Date.now() < nextAttempt) return;
    running = true;
    try {
      const status = await requestAccountStatus();
      const userId = status?.phase === "connected" ? (status.userId ?? null) : null;
      if (closed || !userId) return;
      if (useSidebarSyncStore.getState().copiedAccounts?.includes(userId)) return;
      const generation = getAccountSessionGeneration();
      const saved = await exchangeAccountLists({ userId, changes: {} });
      if (closed || saved.userId !== userId || !isAccountSessionCurrent(userId, generation)) return;
      // Edits an older version had queued but not sent are newer than what was saved.
      const unsent: AccountListEntries =
        useAccountListSyncStore.getState().pendingByAccount[userId] ?? {};
      offer(preferencesFromAccountLists({ ...saved.entries, ...unsent }));
      useSidebarSyncStore.setState((state) => ({
        copiedAccounts: [...(state.copiedAccounts ?? []), userId],
      }));
      useAccountListSyncStore.setState((state) => ({
        pendingByAccount: without(state.pendingByAccount, userId),
        cachedByAccount: without(state.cachedByAccount, userId),
      }));
    } catch {
      // Offline, or the service is unreachable. Local pins and order keep working.
      nextAttempt = Date.now() + retryDelay;
      retryDelay = Math.min(300000, retryDelay * 2);
    } finally {
      running = false;
    }
  };
  void check();
  const stop = subscribeAccountStatusTicks(() => void check());
  return () => {
    closed = true;
    stop();
  };
}
