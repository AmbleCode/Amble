import type { HostDirectoryOffer } from "@getpaseo/protocol/host-directory";
import type { OwnerInvitation } from "@getpaseo/protocol/remote-access";
import type { CloudWorkspacesClient, CloudReturnSummary } from "@/features/cloud/cloud-workspaces";

/**
 * Local-to-cloud failover is a client-side continuity path. It uses the
 * existing account-scoped cloud control API to start/connect one cloud
 * computer, then hands the resulting host offer to the existing account host
 * admission owner. It creates no new authority.
 */
export type CloudFailoverCode =
  | "CLOUD_FALLBACK_DISABLED"
  | "CLOUD_FALLBACK_NO_COMPUTER"
  | "CLOUD_FALLBACK_NOT_READY"
  | "CLOUD_FALLBACK_UNAVAILABLE"
  | "CLOUD_FALLBACK_AUTH_REQUIRED"
  | "CLOUD_FALLBACK_SUBSCRIPTION_REQUIRED"
  | "CLOUD_FALLBACK_DENIED"
  | "CLOUD_FALLBACK_START_FAILED"
  | "CLOUD_FALLBACK_TIMEOUT"
  | "CLOUD_FALLBACK_CANCELLED";

export type CloudFailoverProgress =
  | { phase: "listing" }
  | { phase: "creating" }
  | { phase: "starting"; computerId: string; name: string }
  | { phase: "waiting"; computerId: string; name: string }
  | { phase: "connecting"; computerId: string; name: string }
  | { phase: "paired"; computerId: string; name: string; serverId: string };

export type CloudFailoverOutcome =
  | {
      kind: "ready";
      computerId: string;
      name: string;
      serverId: string;
      offer: HostDirectoryOffer;
    }
  | {
      kind: "pairing-required";
      computerId: string;
      name: string;
      invitation: OwnerInvitation;
    }
  | { kind: "unavailable"; code: CloudFailoverCode; computerId?: string; name?: string }
  | { kind: "cancelled" };

export interface CloudFailoverDeps {
  client: CloudWorkspacesClient;
  signal: AbortSignal;
  requestId(): string;
  /** Pair an account-bound offer and return the host serverId it was admitted under. */
  pairOffer(offer: HostDirectoryOffer): Promise<string>;
  onProgress?(progress: CloudFailoverProgress): void;
  now?(): number;
  sleep?(ms: number, signal: AbortSignal): Promise<void>;
  /**
   * Create the reviewed default computer when the account has none. Only the
   * watcher sets this, and only the account's own spending limit, entitlement and
   * allowance (enforced by the control service) permit the creation.
   */
  createIfMissing?: boolean;
  /** Default 3 seconds. */
  pollIntervalMs?: number;
  /** Default 10 minutes. */
  timeoutMs?: number;
}

export type RunCloudFailover = (deps: CloudFailoverDeps) => Promise<CloudFailoverOutcome>;

export interface CloudFailoverReturnDeps {
  sourceServerId: string;
  cloudComputerId: string;
  client: CloudWorkspacesClient;
  signal: AbortSignal;
  isCurrent(): boolean;
}
export type RunCloudFailoverReturn = (deps: CloudFailoverReturnDeps) => Promise<CloudReturnSummary>;
