import { requireOptionalNativeModule } from "expo";
import { discoverNearbyOwnerHosts } from "@/features/remote-routes/remote-access/client";
import { nearbyHosts, type NearbyDiscoveryOptions, type NearbyHost } from "./host-discovery-base";

interface NativeDiscoverySubscription {
  remove(): void;
}

interface AmbleClientPreviewDiscovery {
  discoverHosts?: () => Promise<unknown>;
  stopDiscovery?: () => Promise<void>;
  addListener?: (
    event: string,
    listener: (payload: unknown) => void,
  ) => NativeDiscoverySubscription;
}

const nativeDiscovery =
  requireOptionalNativeModule<AmbleClientPreviewDiscovery>("AmbleClientPreview");

export { nearbyHosts, type NearbyHost } from "./host-discovery-base";

/**
 * Reads through the cache shared with saved-route reconnection, so a scan that
 * finished within the last second serves this screen. Older results start a new
 * scan so newly available computers are not hidden by the reconnect cache.
 * `force` starts a fresh scan for an explicit refresh.
 */
export async function discoverNearbyHosts(options?: NearbyDiscoveryOptions): Promise<NearbyHost[]> {
  try {
    return nearbyHosts(await discoverNearbyOwnerHosts({ ...options, maxAgeMs: 1_000 }));
  } catch {
    throw new Error("NET_DISCOVERY_BLOCKED");
  }
}

/** Stream each host the platform browser resolves instead of waiting for the deadline. */
export function subscribeNearbyHosts(listener: (hosts: NearbyHost[]) => void): () => void {
  const module = nativeDiscovery;
  if (!module?.addListener) return () => {};
  try {
    const subscription = module.addListener("onDiscoveryUpdate", (payload) => {
      const hosts =
        payload && typeof payload === "object" && "hosts" in payload
          ? (payload as { hosts: unknown }).hosts
          : payload;
      listener(nearbyHosts(hosts));
    });
    return () => subscription.remove();
  } catch {
    // A native build without the streaming event still resolves the final list.
    return () => {};
  }
}

export async function stopNearbyDiscovery(): Promise<void> {
  await nativeDiscovery?.stopDiscovery?.();
}
