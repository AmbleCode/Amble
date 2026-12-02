import type { PeerClaim, PeerRepoKey } from "@getpaseo/protocol/peer-coordination";
import { findConflictingClaims, type PeerClaimConflict } from "./claims.js";
import type { PeerRuntime } from "./runtime.js";

const UNASSIGNED_PEER = "unassigned";

export type PeerAcquireClaimResult =
  | { status: "acquired"; claim: PeerClaim }
  | { status: "conflict"; conflict: PeerClaimConflict }
  | { status: "denied"; reason: string };

/**
 * Coordination claim helpers. These hold the connection check and audit so they
 * can be tested without a Session; the session layer only correlates
 * request/response and enforces `daemon.read`.
 *
 * A connected peer holds `coordinate.claim`; pending and missing records do not
 * authorize anything. Every path is audited, including denials.
 */

function hasClaimConnection(runtime: PeerRuntime, peerServerId: string): boolean {
  const connection = runtime.connections.get(peerServerId);
  return connection?.scope === "coordinate.claim";
}

/** Acquire a lease for a connected peer, or return the conflicting live claim. */
export function acquireClaim(
  runtime: PeerRuntime,
  input: {
    peerServerId: string;
    repoKey: PeerRepoKey;
    branch: string;
    paths: string[];
    ttlMs: number;
  },
): PeerAcquireClaimResult {
  if (!hasClaimConnection(runtime, input.peerServerId)) {
    runtime.audit.record({
      event: "claim.denied",
      peerServerId: input.peerServerId,
      repoKey: input.repoKey,
      reason: "no-connection",
    });
    return { status: "denied", reason: "no-connection" };
  }

  const result = runtime.claims.acquire(input);
  if (result.status === "conflict") {
    runtime.audit.record({
      event: "claim.denied",
      peerServerId: input.peerServerId,
      repoKey: input.repoKey,
      reason: "overlap",
    });
    return result;
  }

  runtime.audit.record({
    event: "claim.acquired",
    peerServerId: input.peerServerId,
    repoKey: input.repoKey,
    reason: input.branch,
  });
  return result;
}

/** Renew a live claim owned by a still-connected peer, or null. */
export function renewClaim(
  runtime: PeerRuntime,
  input: { claimId: string; ttlMs: number },
): PeerClaim | null {
  const existing = runtime.claims.list().find((claim) => claim.claimId === input.claimId);
  if (!existing) {
    runtime.audit.record({
      event: "claim.denied",
      peerServerId: UNASSIGNED_PEER,
      reason: "not-found",
    });
    return null;
  }
  if (!hasClaimConnection(runtime, existing.ownerServerId)) {
    runtime.audit.record({
      event: "claim.denied",
      peerServerId: existing.ownerServerId,
      reason: "no-connection",
    });
    return null;
  }

  const renewed = runtime.claims.renew(input);
  if (renewed) {
    runtime.audit.record({
      event: "claim.renewed",
      peerServerId: existing.ownerServerId,
      repoKey: renewed.repoKey,
      reason: renewed.branch,
    });
  }
  return renewed;
}

/** Release a claim. Releasing is always safe, so it does not require a connection. */
export function releaseClaim(runtime: PeerRuntime, input: { claimId: string }): boolean {
  const existing = runtime.claims.list().find((claim) => claim.claimId === input.claimId);
  const released = runtime.claims.release(input);
  runtime.audit.record({
    event: "claim.released",
    peerServerId: existing?.ownerServerId ?? UNASSIGNED_PEER,
    ...(existing ? { repoKey: existing.repoKey } : {}),
    ...(released ? {} : { reason: "not-found" }),
  });
  return released;
}

/** List claims. A peer filter requires a connected `coordinate.claim` record for it. */
export function listClaims(runtime: PeerRuntime, input: { peerServerId?: string }): PeerClaim[] {
  if (!input.peerServerId) return runtime.claims.list();
  if (!hasClaimConnection(runtime, input.peerServerId)) {
    runtime.audit.record({
      event: "claim.denied",
      peerServerId: input.peerServerId,
      reason: "no-connection",
    });
    return [];
  }
  return runtime.claims.list({ peerServerId: input.peerServerId });
}

export interface PeerConflictCheckResult {
  conflicts: PeerClaimConflict[];
  /** Full claims (branch + paths) for the read-only conflict view. */
  claims: PeerClaim[];
}

/**
 * Non-throwing conflict preflight (WP1). Returns every live claim that overlaps
 * the repo/branch (and optional paths) so the caller can warn and confirm. A
 * peer filter requires that peer's connected `coordinate.claim` record. Audits one
 * `claim.conflict.checked` event per call.
 */
export function checkConflicts(
  runtime: PeerRuntime,
  input: {
    peerServerId?: string;
    repoKey: PeerRepoKey;
    branch: string;
    paths?: readonly string[];
  },
): PeerConflictCheckResult {
  if (input.peerServerId && !hasClaimConnection(runtime, input.peerServerId)) {
    runtime.audit.record({
      event: "claim.denied",
      peerServerId: input.peerServerId,
      repoKey: input.repoKey,
      reason: "no-connection",
    });
    return { conflicts: [], claims: [] };
  }
  const claims = findConflictingClaims(runtime.claims, {
    repoKey: input.repoKey,
    branch: input.branch,
    ...(input.paths ? { paths: input.paths } : {}),
  });
  runtime.audit.record({
    event: "claim.conflict.checked",
    peerServerId: input.peerServerId ?? UNASSIGNED_PEER,
    repoKey: input.repoKey,
    reason: `${input.branch}:${claims.length}`,
  });
  return {
    conflicts: claims.map((claim) => ({
      claimId: claim.claimId,
      ownerServerId: claim.ownerServerId,
      expiresAt: claim.expiresAt,
    })),
    claims,
  };
}
