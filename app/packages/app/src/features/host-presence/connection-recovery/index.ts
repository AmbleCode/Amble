import { AppState } from "react-native";
import { forgetNearbyOwnerHosts } from "@/features/remote-routes/remote-access";
import { refreshAccountRoute } from "./account-route";
import { watchNetwork } from "./network-source";
import { bindConnectionRecovery, type ConnectionRecoveryStore } from "./recovery";

/** Start automatic recovery for the app's saved computers; returns its disposal. */
export function startConnectionRecovery(store: ConnectionRecoveryStore): () => void {
  return bindConnectionRecovery(store, {
    appState: AppState,
    watchNetwork,
    forgetDiscovery: forgetNearbyOwnerHosts,
    refreshAccountRoute,
  });
}
