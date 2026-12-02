import { openOwnerChannel } from "./owner-channel";
import {
  readOwnerRecord,
  saveOwnerLanOffer,
  saveOwnerOverlayOffer,
  saveOwnerRelayOffer,
} from "./store.native";
import { createOwnerTransport } from "./admitted-transport";
import { discoverNearbyOwnerHosts } from "./native-discovery";
import { markDiscoveryState } from "@/performance/connect-budget";

export function ownerTransport(serverId: string, expectedEndpoint?: string) {
  return createOwnerTransport(serverId, {
    read: readOwnerRecord,
    open: openOwnerChannel,
    saveRelayOffer: saveOwnerRelayOffer,
    saveLanOffer: saveOwnerLanOffer,
    saveOverlayOffer: saveOwnerOverlayOffer,
    expectedEndpoint,
    monitorDirectRoutes: true,
    discover: (attempt, onUpdate, signal) =>
      discoverNearbyOwnerHosts({
        onState: (state) => markDiscoveryState(attempt, state),
        onUpdate,
        signal,
      }),
  });
}
