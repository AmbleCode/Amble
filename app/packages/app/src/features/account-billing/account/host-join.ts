import type { HostDirectoryStatus } from "@getpaseo/protocol/host-directory";
import type { HostProfile } from "@/types/host-connection";
import { hostIdentityKey, reconcileDiscoveredHosts, type DiscoveredHost } from "./discovery-model";

export interface AccountHostJoinPlan {
  /** Newly seen computers to tell the user about, once each. */
  announce: DiscoveredHost[];
  /** Selected computers not yet admitted, to pair now. */
  admit: DiscoveredHost[];
}

/**
 * Decide what one account-directory snapshot means for pairing. Pure so the
 * watcher's side effects (notice, enrollment) stay testable without a network.
 *
 * Only `discovered` rows count: a saved, unverified or key-changed row is not a
 * new joiner and must never be auto-admitted. `announcedKeys` and
 * `admittedServerIds` are the caller's memory across polls; identity uses the
 * server id plus pinned key, never the lease expiry.
 */
export function planAccountHostJoins(input: {
  entries: HostDirectoryStatus["entries"];
  saved: readonly HostProfile[];
  selectedServerIds: ReadonlySet<string>;
  announcedKeys: ReadonlySet<string>;
  admittedServerIds: ReadonlySet<string>;
  /** This device's own directory entries, if its local host is known. */
  excludeServerIds?: ReadonlySet<string>;
  now?: number;
}): AccountHostJoinPlan {
  const rows = reconcileDiscoveredHosts(input.entries, input.saved, input.now);
  const announce: DiscoveredHost[] = [];
  const admit: DiscoveredHost[] = [];
  for (const row of rows) {
    if (row.relation !== "discovered") continue;
    const serverId = row.entry.offer.serverId;
    // The computer running this search is not a peer to announce or pair to.
    if (input.excludeServerIds?.has(serverId)) continue;
    if (!input.announcedKeys.has(hostIdentityKey(row.entry))) announce.push(row);
    if (input.selectedServerIds.has(serverId) && !input.admittedServerIds.has(serverId))
      admit.push(row);
  }
  return { announce, admit };
}
