import { useEffect } from "react";
import { isNative } from "@/constants/platform";
import { getAccountBridge, getAccountSessionGeneration } from "@/features/account-billing/account";
import {
  requestAccountStatus,
  subscribeAccountStatusTicks,
} from "@/features/account-billing/account/session/index";
import { getClientPreviewBridge } from "./platform";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { createAccountPreviewWatch } from "./account-preview-watch-controller";

interface OnlineHost {
  serverId: string;
  connectionEpoch: number;
}

/** App-wide owner: account sign-in and authenticated host reconnect restore ephemeral grants. */
export function AccountPreviewRestoreWatch() {
  useEffect(() => {
    if (!isNative) return;
    const accountBridge = getAccountBridge();
    const preview = getClientPreviewBridge();
    if (!accountBridge || !preview?.syncAccountGrants) return;
    const runtime = getHostRuntimeStore();
    const hosts = (): OnlineHost[] =>
      runtime.getHosts().flatMap(({ serverId }) => {
        const snapshot = runtime.getSnapshot(serverId);
        return snapshot?.connectionStatus === "online"
          ? [{ serverId, connectionEpoch: snapshot.connectionEpoch }]
          : [];
      });
    const watch = createAccountPreviewWatch((serverId) =>
      preview.syncAccountGrants!(serverId ? { serverId } : undefined),
    );
    const unsubscribe = runtime.subscribeAll(() => watch.hostsChanged(hosts()));
    let active = true;
    let reading = false;
    const readAccount = async () => {
      if (reading || !active) return;
      reading = true;
      try {
        const status = await requestAccountStatus();
        if (!active) return;
        const key =
          status?.phase === "connected" && status.userId
            ? `${status.userId}:${getAccountSessionGeneration()}`
            : null;
        watch.accountChanged(key, hosts());
      } catch {
        console.warn("ACCOUNT_ACCESS_UNAVAILABLE");
      } finally {
        reading = false;
      }
    };
    void readAccount();
    const stopTicks = subscribeAccountStatusTicks(() => void readAccount());
    return () => {
      active = false;
      stopTicks();
      unsubscribe();
      watch.close();
    };
  }, []);
  return null;
}
