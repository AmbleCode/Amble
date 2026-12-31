import { getIsElectron, isNative } from "@/constants/platform";
import {
  getAccountAccessToken,
  isAccountSessionCurrent,
  resolveAccountHostRepairOffer,
  type AccountHostRepairOffer,
} from "@/features/account-billing/account";
import { discoverNearbyHosts } from "@/features/pairing/pair-device";
import { isHostAccessEnded } from "@/runtime/host-access-ended";
import {
  getHostRuntimeStore,
  type HostRuntimeSnapshot,
  type HostRuntimeStore,
} from "@/runtime/host-runtime";
import type { HostProfile } from "@/types/host-connection";
import { describeConnectionFailure } from "@/utils/connection-failure";

/** A manual repair probes the network, so a repeated tap must not restart it. */
export const HOST_REPAIR_COOLDOWN_MS = 30_000;

export type HostRepairRouteKind = "local" | "relay" | "remoteSsh" | "tcp";

export interface HostRepairOutcome {
  connected: boolean;
  routeKind: HostRepairRouteKind | null;
  routeDisplay: string | null;
  latencyMs: number | null;
  failureCode: string | null;
  failureMessage: string | null;
  authFailureReason: "password_required" | "incorrect_password" | null;
}

export function remainingHostRepairCooldownMs(
  lastAttemptAt: number | null,
  now: number = Date.now(),
): number {
  if (lastAttemptAt === null) return 0;
  return Math.max(0, lastAttemptAt + HOST_REPAIR_COOLDOWN_MS - now);
}

function routeKindFor(
  connection: NonNullable<HostRuntimeSnapshot["activeConnection"]>,
): HostRepairRouteKind {
  if (connection.type === "relay") return "relay";
  if (connection.type === "remoteSsh") return "remoteSsh";
  if (connection.type === "directSocket" || connection.type === "directPipe") return "local";
  return /^(localhost|127\.0\.0\.1)(:|$)/.test(connection.display) ? "local" : "tcp";
}

/** Read the post-repair snapshot without inventing a status the runtime did not report. */
export function readHostRepairOutcome(snapshot: HostRuntimeSnapshot | null): HostRepairOutcome {
  const failure = describeConnectionFailure(snapshot?.lastError);
  const connection = snapshot?.activeConnection ?? null;
  const probe =
    snapshot?.activeConnectionId !== null && snapshot?.activeConnectionId !== undefined
      ? snapshot.probeByConnectionId.get(snapshot.activeConnectionId)
      : null;
  return {
    connected: snapshot?.connectionStatus === "online",
    routeKind: connection ? routeKindFor(connection) : null,
    routeDisplay: connection?.display ?? null,
    latencyMs: probe?.status === "available" ? probe.latencyMs : null,
    failureCode: failure?.code ?? null,
    failureMessage: failure?.message ?? null,
    authFailureReason: snapshot?.authFailureReason ?? null,
  };
}

/**
 * Re-admit an account-paired host through the host itself. The directory row
 * only supplies the current route; the host verifies this device's account
 * bearer and the pinned key, so a stale relay endpoint or credential is
 * replaced without trusting an unauthenticated hint.
 */
async function repairThroughAccount(
  runtime: HostRuntimeStore,
  resolution: AccountHostRepairOffer | null,
): Promise<boolean> {
  if (!resolution) return false;
  const accessToken = (await getAccountAccessToken().catch(() => null)) ?? "";
  try {
    await runtime.repairAccountConnection({
      offer: resolution.offer,
      accessToken,
      isCurrent: () => isAccountSessionCurrent(resolution.userId, resolution.generation),
    });
    return true;
  } catch {
    // The host may be offline or still refuse this account. The saved profile
    // survives, and the probe outcome reports the real state below.
    return false;
  }
}

export interface RepairHostConnectionOptions {
  /** Automatic repair stays on previously connected paths and never discovers new routes. */
  onlyPreviousPaths?: boolean;
  /** Route IDs previously known to connect when `onlyPreviousPaths` is set. */
  allowedConnectionIds?: readonly string[];
  /** Disable account re-enrollment so a host-side disconnect is never overridden automatically. */
  allowAccountReenroll?: boolean;
}

function canRepairOnlyPreviousPaths(
  snapshot: HostRuntimeSnapshot | null,
  host: HostProfile | null,
  allowedConnectionIds: readonly string[] | undefined,
): boolean {
  if (snapshot && isHostAccessEnded(snapshot)) return false;
  if (!allowedConnectionIds) return true;
  if (allowedConnectionIds.length === 0) return false;
  if (!host) return true;
  const allowed = new Set(allowedConnectionIds);
  return host.connections.some(
    (connection) => connection.type !== "routed" && allowed.has(connection.id),
  );
}

/**
 * Refresh nearby route hints, then let the runtime verify and re-probe every
 * saved connection. Discovery stays an untrusted address hint; the saved host
 * pin still governs the handshake.
 *
 * An account-paired host is also re-admitted through its account when a probe
 * fails, or first when the authenticated directory shows a moved relay route.
 * Automatic repair passes `onlyPreviousPaths: true` and
 * `allowAccountReenroll: false` so it never reconnects a host that disconnected
 * this device on purpose or tries never-connected routes.
 */
export async function repairHostConnection(
  serverId: string,
  options: RepairHostConnectionOptions = {},
): Promise<HostRepairOutcome> {
  const onlyPreviousPaths = options.onlyPreviousPaths === true;
  const allowAccountReenroll = options.allowAccountReenroll ?? !onlyPreviousPaths;
  const runtime = getHostRuntimeStore();
  const initialSnapshot = runtime.getSnapshot(serverId);
  const host: HostProfile | null =
    runtime.getHosts().find((candidate) => candidate.serverId === serverId) ?? null;

  if (
    onlyPreviousPaths &&
    !canRepairOnlyPreviousPaths(initialSnapshot, host, options.allowedConnectionIds)
  ) {
    return readHostRepairOutcome(initialSnapshot);
  }

  if (!onlyPreviousPaths && (isNative || getIsElectron())) {
    try {
      await discoverNearbyHosts({ force: true });
    } catch {
      // A blocked scan must not stop a saved route from being retried.
    }
  }

  const accountRepair =
    allowAccountReenroll && host?.accountPaired
      ? await resolveAccountHostRepairOffer(host).catch(() => null)
      : null;

  // A moved relay endpoint cannot answer the saved route, so repair it before
  // spending the probe deadline on an address the directory already replaced.
  let accountRepairAttempted = false;
  if (accountRepair?.routeChanged) {
    accountRepairAttempted = true;
    await repairThroughAccount(runtime, accountRepair);
  }

  await runtime.repairConnection(serverId);
  if (
    allowAccountReenroll &&
    runtime.getSnapshot(serverId)?.connectionStatus !== "online" &&
    !accountRepairAttempted
  ) {
    accountRepairAttempted = true;
    if (await repairThroughAccount(runtime, accountRepair)) {
      await runtime.repairConnection(serverId);
    }
  }
  return readHostRepairOutcome(runtime.getSnapshot(serverId));
}
