import { sharedOwnerDiscovery } from "@getpaseo/client/internal/owner-routing";
import { discoverNearbyHosts } from "./lan-discovery.js";

/** One shared nearby-computer scan for connections and one-off requests. */
export const discoverRoutes = sharedOwnerDiscovery(discoverNearbyHosts);
