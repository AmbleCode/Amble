import type { AccountUsage } from "@getpaseo/protocol/account-usage";
import type { DisplayTier } from "@/features/account-billing/subscriptions";
import {
  isFreeDesktopOffNetworkDenial,
  resolveRemoteViewingDenial,
  type AccountRelation,
  type RemoteViewingDenial,
  type RemoteViewingSurface,
} from "./classify";

export interface RemoteViewingDenialRequest {
  surface: RemoteViewingSurface;
  code: string;
  serverId: string | undefined;
  hostReason?: string;
}

export interface RemoteViewingSources {
  hostTier(serverId: string): DisplayTier | null;
  /** True when the client's active connection to this computer is the relay. */
  viaRelay(serverId: string): boolean;
  /** The signed-in phone account when this computer was paired through that account. */
  pairedAccount(serverId: string): Promise<{ userId: string } | null>;
  readUsage(userId: string): Promise<AccountUsage>;
}

let registered: RemoteViewingSources | null = null;

/** The shell registers the app's real sources once; returns the unregister function. */
export function registerRemoteViewingSources(sources: RemoteViewingSources): () => void {
  registered = sources;
  return () => {
    if (registered === sources) registered = null;
  };
}

/**
 * Whether a refused desktop session was Free remote desktop away from the local network.
 * False when no sources are registered. Never throws.
 */
export function detectFreeDesktopOffNetworkDenial(
  request: Pick<RemoteViewingDenialRequest, "code" | "serverId">,
  sources: RemoteViewingSources | null = registered,
): boolean {
  if (!sources || !request.serverId) return false;
  try {
    return isFreeDesktopOffNetworkDenial({
      code: request.code,
      hostTier: sources.hostTier(request.serverId),
      viaRelay: sources.viaRelay(request.serverId),
    });
  } catch {
    return false;
  }
}

/**
 * Decide whether a viewing failure was the Free remote viewing allowance running out.
 * Resolves null for every other failure (and when no sources are registered) so callers
 * keep their own message. Never throws.
 */
export async function detectRemoteViewingDenial(
  request: RemoteViewingDenialRequest,
  sources: RemoteViewingSources | null = registered,
): Promise<RemoteViewingDenial | null> {
  if (!sources) return null;
  try {
    const hostTier = request.serverId ? sources.hostTier(request.serverId) : null;
    const account = request.serverId ? await sources.pairedAccount(request.serverId) : null;
    const relation: AccountRelation = account ? "same" : "unknown";
    return await resolveRemoteViewingDenial(
      {
        surface: request.surface,
        code: request.code,
        hostTier,
        viaRelay: request.serverId ? sources.viaRelay(request.serverId) : false,
        ...(request.hostReason ? { hostReason: request.hostReason } : {}),
      },
      { relation, readUsage: () => sources.readUsage(account!.userId) },
    );
  } catch {
    return null;
  }
}
