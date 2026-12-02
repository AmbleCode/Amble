import { getDesktopHost } from "@/desktop/host";
import { nearbyHosts, type NearbyDiscoveryOptions, type NearbyHost } from "./host-discovery-base";

export { nearbyHosts, type NearbyHost } from "./host-discovery-base";

export async function discoverNearbyHosts(
  _options?: NearbyDiscoveryOptions,
): Promise<NearbyHost[]> {
  const discover = getDesktopHost()?.network?.discoverHosts;
  if (!discover) throw new Error("NET_DISCOVERY_BLOCKED");
  try {
    return nearbyHosts(await discover());
  } catch {
    throw new Error("NET_DISCOVERY_BLOCKED");
  }
}

/**
 * Stream search results from the Electron bridge while the search runs. Each
 * payload is validated independently; a stale or hostile renderer payload cannot
 * widen the accepted endpoint shape.
 */
export function subscribeNearbyHosts(listener: (hosts: NearbyHost[]) => void): () => void {
  const network = getDesktopHost()?.network;
  if (!network?.startDiscovery || !network.onDiscoveryUpdate) return () => {};
  const unsubscribe = network.onDiscoveryUpdate((value) => {
    listener(nearbyHosts(value));
  });
  void network.startDiscovery().catch(() => undefined);
  return () => {
    unsubscribe();
    void network.stopDiscovery?.().catch(() => undefined);
  };
}

export async function stopNearbyDiscovery(): Promise<void> {
  await getDesktopHost()?.network?.stopDiscovery?.();
}
