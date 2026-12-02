import { router } from "expo-router";
import { getAccountBridge } from "@/features/account-billing/account";
import { readAccountUsage } from "@/features/account-billing/account-usage";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { buildSettingsSectionRoute } from "@/utils/host-routes";
import { normalizeTierId } from "@/features/account-billing/subscriptions";
import type { RemoteViewingSources } from "./facts";

/**
 * The app's real facts about a computer and the signed-in account. Kept out of the
 * surfaces' import graph: only the shell registers it (see notice-host.tsx), so a view
 * that reports a viewing failure never pulls in the account or host runtime.
 */
export const liveRemoteViewingSources: RemoteViewingSources = {
  hostTier: (serverId) =>
    // COMPAT(tierIds): a newer host may spell Pro as `pro`.
    normalizeTierId(useSessionStore.getState().sessions[serverId]?.serverInfo?.hostTier),
  viaRelay: (serverId) =>
    getHostRuntimeStore().getSnapshot(serverId)?.activeConnection?.type === "relay",
  async pairedAccount(serverId) {
    const host = getHostRuntimeStore()
      .getHosts()
      .find((entry) => entry.serverId === serverId);
    // Account pairing is the only client-side evidence that this computer belongs to
    // the signed-in account. A QR/invitation pairing says nothing about it.
    if (host?.accountPaired !== true) return null;
    const status = await getAccountBridge()?.request({ action: "status" });
    return status?.phase === "connected" && status.userId ? { userId: status.userId } : null;
  },
  readUsage: (userId) => readAccountUsage(userId),
};

export function openAccountPlans(): void {
  router.push(buildSettingsSectionRoute("account"));
}
