import { randomBytes } from "node:crypto";
import type { PeerClaim, PeerRepoKey } from "@getpaseo/protocol/peer-coordination";
import { peerRepoKeysMatch } from "./repo-key.js";

export const PEER_CLAIM_MAX_PATHS = 20;
export const PEER_CLAIM_MIN_TTL_MS = 5 * 60 * 1000;
export const PEER_CLAIM_MAX_TTL_MS = 30 * 60 * 1000;

export interface PeerClaimConflict {
  claimId: string;
  ownerServerId: string;
  expiresAt: number;
}

export type PeerClaimAcquireResult =
  | { status: "acquired"; claim: PeerClaim }
  | { status: "conflict"; conflict: PeerClaimConflict };

export interface PeerClaimTable {
  acquire(input: {
    peerServerId: string;
    repoKey: PeerRepoKey;
    branch: string;
    paths: string[];
    ttlMs: number;
  }): PeerClaimAcquireResult;
  renew(input: { claimId: string; ttlMs: number }): PeerClaim | null;
  release(input: { claimId: string }): boolean;
  list(input?: { peerServerId?: string }): PeerClaim[];
  releaseAllForPeer(peerServerId: string): number;
}

/** Typed refusal: a live peer claim owns this repo/branch and blocks a new agent. */
export class PeerClaimBlockedError extends Error {
  readonly code = "peer_claim_conflict";
  readonly conflict: PeerClaimConflict;

  constructor(conflict: PeerClaimConflict) {
    super(
      `Peer claim ${conflict.claimId} owned by ${conflict.ownerServerId} blocks this worktree until ${new Date(conflict.expiresAt).toISOString()}`,
    );
    this.name = "PeerClaimBlockedError";
    this.conflict = conflict;
  }
}

export interface PeerClaimBlockQuery {
  repoKey: PeerRepoKey;
  branch: string;
  /** Repo-relative paths to test for overlap; omit to block on any claim on the branch. */
  paths?: readonly string[];
  /** Claims owned by this server are the caller's own and never block. */
  excludeOwnerServerId?: string;
}

/**
 * Every live claim that overlaps the query, with full detail (branch and paths)
 * for the read-only conflict view. Non-throwing; returns [] when nothing
 * overlaps. Expired claims are pruned by `list`, so a stale claim never matches.
 */
export function findConflictingClaims(
  table: PeerClaimTable,
  query: PeerClaimBlockQuery,
): PeerClaim[] {
  const branch = query.branch.trim();
  const paths = (query.paths ?? []).map(normalizePath);
  const claims: PeerClaim[] = [];
  for (const claim of table.list()) {
    if (query.excludeOwnerServerId && claim.ownerServerId === query.excludeOwnerServerId) continue;
    if (!peerRepoKeysMatch(claim.repoKey, query.repoKey)) continue;
    if (claim.branch !== branch) continue;
    if (paths.length > 0) {
      const overlaps = paths.some((path) =>
        claim.paths.some((claimed) => pathsOverlap(path, claimed)),
      );
      if (!overlaps) continue;
    }
    claims.push(copyClaim(claim));
  }
  return claims;
}

/** The compact conflict tuple form used by the run-level warning. */
export function findConflicts(
  table: PeerClaimTable,
  query: PeerClaimBlockQuery,
): PeerClaimConflict[] {
  return findConflictingClaims(table, query).map((claim) => ({
    claimId: claim.claimId,
    ownerServerId: claim.ownerServerId,
    expiresAt: claim.expiresAt,
  }));
}

/**
 * Same-worktree enforcement (plan §6.1/§6.3): the first live claim on the same
 * repo and branch that belongs to another server blocks a new agent. Claims are
 * advisory across hosts, but this check is local and enforceable. Callers that
 * warn instead of block should use `findConflicts` directly.
 */
export function findBlockingClaimForWorktree(
  table: PeerClaimTable,
  query: PeerClaimBlockQuery,
): PeerClaimConflict | null {
  return findConflicts(table, query)[0] ?? null;
}

function clampTtl(ttlMs: number): number {
  if (!Number.isFinite(ttlMs) || ttlMs <= 0) return PEER_CLAIM_MIN_TTL_MS;
  return Math.min(Math.max(ttlMs, PEER_CLAIM_MIN_TTL_MS), PEER_CLAIM_MAX_TTL_MS);
}

/** Repo-relative, forward-slash, no leading `./` or `/`, no trailing `/`. */
function normalizePath(path: string): string {
  let normalized = path.trim().replace(/\\/g, "/").replace(/\/+/g, "/");
  while (normalized.startsWith("./")) normalized = normalized.slice(2);
  normalized = normalized.replace(/^\/+/, "").replace(/\/+$/, "");
  return normalized;
}

/** True when one path is the other or sits under it at a segment boundary. */
function pathsOverlap(left: string, right: string): boolean {
  return left === right || left.startsWith(`${right}/`) || right.startsWith(`${left}/`);
}

function copyClaim(claim: PeerClaim): PeerClaim {
  return { ...claim, repoKey: { ...claim.repoKey }, paths: [...claim.paths] };
}

/**
 * In-memory lease table for peer coordination claims. Claims are advisory: a
 * stale claim never blocks forever because every read prunes expired leases.
 * Overlap is checked on the same repo key and branch across segment-prefix
 * paths, so `src` conflicts with `src/x.ts` but not with `src2/x.ts`.
 *
 * `now` is injectable for tests. `initial` seeds the table from a persisted
 * snapshot and `onChange` receives the live snapshot after every mutation, which
 * is how the daemon persists claims without this module knowing about the disk.
 */
export function createPeerClaimTable(options?: {
  now?: () => number;
  initial?: readonly PeerClaim[];
  onChange?: (claims: PeerClaim[]) => void;
}): PeerClaimTable {
  const now = options?.now ?? (() => Date.now());
  const onChange = options?.onChange;
  const claims = new Map<string, PeerClaim>();
  for (const claim of options?.initial ?? []) {
    claims.set(claim.claimId, copyClaim(claim));
  }

  const prune = (): void => {
    const current = now();
    for (const [claimId, claim] of claims) {
      if (claim.expiresAt <= current) claims.delete(claimId);
    }
  };

  const persist = (): void => {
    if (!onChange) return;
    prune();
    onChange(Array.from(claims.values(), copyClaim));
  };

  return {
    acquire(input) {
      if (input.paths.length > PEER_CLAIM_MAX_PATHS) {
        throw new Error(`Peer claim exceeds ${PEER_CLAIM_MAX_PATHS} paths`);
      }
      prune();
      const branch = input.branch.trim();
      const paths = input.paths.map(normalizePath);

      for (const existing of claims.values()) {
        if (!peerRepoKeysMatch(existing.repoKey, input.repoKey)) continue;
        if (existing.branch !== branch) continue;
        const overlaps = paths.some((path) =>
          existing.paths.some((claimed) => pathsOverlap(path, claimed)),
        );
        if (overlaps) {
          return {
            status: "conflict",
            conflict: {
              claimId: existing.claimId,
              ownerServerId: existing.ownerServerId,
              expiresAt: existing.expiresAt,
            },
          };
        }
      }

      const ttlMs = clampTtl(input.ttlMs);
      const claim: PeerClaim = {
        claimId: randomBytes(16).toString("hex"),
        repoKey: { ...input.repoKey },
        branch,
        paths,
        ownerServerId: input.peerServerId,
        ttlMs,
        expiresAt: now() + ttlMs,
      };
      claims.set(claim.claimId, claim);
      persist();
      return { status: "acquired", claim: copyClaim(claim) };
    },
    renew(input) {
      prune();
      const claim = claims.get(input.claimId);
      if (!claim) return null;
      claim.ttlMs = clampTtl(input.ttlMs);
      claim.expiresAt = now() + claim.ttlMs;
      persist();
      return copyClaim(claim);
    },
    release(input) {
      const released = claims.delete(input.claimId);
      if (released) persist();
      return released;
    },
    list(input) {
      prune();
      const all = Array.from(claims.values(), copyClaim);
      if (input?.peerServerId) {
        return all.filter((claim) => claim.ownerServerId === input.peerServerId);
      }
      return all;
    },
    releaseAllForPeer(peerServerId) {
      let released = 0;
      for (const [claimId, claim] of claims) {
        if (claim.ownerServerId === peerServerId) {
          claims.delete(claimId);
          released += 1;
        }
      }
      if (released > 0) persist();
      return released;
    },
  };
}
