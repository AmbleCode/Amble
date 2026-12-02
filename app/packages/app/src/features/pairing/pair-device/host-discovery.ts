import type { NearbyDiscoveryOptions, NearbyHost } from "./host-discovery-base";

export { nearbyHosts, type NearbyHost } from "./host-discovery-base";

export async function discoverNearbyHosts(
  _options?: NearbyDiscoveryOptions,
): Promise<NearbyHost[]> {
  throw new Error("NET_DISCOVERY_BLOCKED");
}

export function subscribeNearbyHosts(_listener: (hosts: NearbyHost[]) => void): () => void {
  return () => {};
}

export async function stopNearbyDiscovery(): Promise<void> {}
