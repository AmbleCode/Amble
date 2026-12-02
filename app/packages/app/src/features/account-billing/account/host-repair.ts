import {
  HostDirectoryStatusSchema,
  type HostDirectoryOffer,
  type HostDirectoryStatus,
} from "@getpaseo/protocol/host-directory";
import type { HostConnection, HostProfile } from "@/types/host-connection";
import { getAccountBridge, getAccountSessionGeneration, isAccountSessionCurrent } from "./runtime";

export interface AccountHostRepairMatch {
  offer: HostDirectoryOffer;
  expiresAt: string;
  /** The directory route differs from the relay route saved on this device. */
  routeChanged: boolean;
}

export interface AccountHostRepairOffer extends AccountHostRepairMatch {
  /** Account session the directory read was authenticated under. */
  userId: string;
  generation: number;
}

/** Relay keys this device already trusts for the host. Never discovery or the directory. */
export function pinnedHostDaemonKeys(host: HostProfile): Set<string> {
  return new Set(
    host.connections.flatMap((connection) =>
      connection.type === "relay" ? [connection.daemonPublicKeyB64] : [],
    ),
  );
}

/**
 * Pick the account directory entry that may repair this host. Only a host paired
 * through account access is eligible: a manual pairing keeps its own authority.
 *
 * A directory row is authenticated by the signed-in account, but it is still only
 * a route hint. It can never replace the identity this device pinned, so a row
 * whose server id or daemon key changed is ignored until the user pairs again.
 */
export function matchAccountHostRepairOffer(
  host: HostProfile,
  status: HostDirectoryStatus,
  now = Date.now(),
): AccountHostRepairMatch | null {
  if (!host.accountPaired || status.phase !== "available") return null;
  const pinned = pinnedHostDaemonKeys(host);
  if (pinned.size === 0) return null;
  for (const entry of status.entries) {
    const { serverId, daemonPublicKeyB64, relayEndpoint, relayUseTls } = entry.offer;
    if (serverId !== host.serverId || !pinned.has(daemonPublicKeyB64)) continue;
    // An expired lease cannot certify that the host is currently registered.
    if (Date.parse(entry.expiresAt) <= now) continue;
    const saved = host.connections.find(
      (connection): connection is Extract<HostConnection, { type: "relay" }> =>
        connection.type === "relay" && connection.daemonPublicKeyB64 === daemonPublicKeyB64,
    );
    return {
      // Display metadata is omitted: the host admission path accepts exactly the
      // four protocol fields, the same offer shape the pairing flow sends.
      offer: { serverId, daemonPublicKeyB64, relayEndpoint, relayUseTls },
      expiresAt: entry.expiresAt,
      routeChanged:
        !saved ||
        saved.relayEndpoint !== relayEndpoint ||
        (saved.useTls !== undefined && saved.useTls !== relayUseTls),
    };
  }
  return null;
}

/**
 * Read the authenticated account directory and return a repair offer for the
 * host, or null when the directory is unavailable, signed out, or lists a
 * different identity. The caller still re-admits through the host, which checks
 * the live account bearer itself.
 */
export async function resolveAccountHostRepairOffer(
  host: HostProfile,
): Promise<AccountHostRepairOffer | null> {
  if (!host.accountPaired) return null;
  const bridge = getAccountBridge();
  if (!bridge?.directory) return null;
  // Read the live account first: on desktop this also caches the session the
  // directory request must belong to.
  let liveUserId: string | null;
  try {
    liveUserId = (await bridge.request({ action: "status" })).userId;
  } catch {
    return null;
  }
  if (!liveUserId) return null;
  const generation = getAccountSessionGeneration();
  if (!isAccountSessionCurrent(liveUserId, generation)) return null;
  let status: HostDirectoryStatus;
  try {
    status = HostDirectoryStatusSchema.parse(await bridge.directory({ action: "refresh" }));
  } catch {
    return null;
  }
  // The account may have changed while the directory read was in flight.
  if (status.userId !== liveUserId || !isAccountSessionCurrent(liveUserId, generation)) return null;
  const match = matchAccountHostRepairOffer(host, status);
  return match ? { ...match, userId: liveUserId, generation } : null;
}
