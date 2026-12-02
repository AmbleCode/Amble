import { describe, expect, it } from "vitest";
import {
  PEER_CLAIM_MAX_PATHS,
  PEER_CLAIM_MAX_TTL_MS,
  PEER_CLAIM_MIN_TTL_MS,
  PeerClaimBlockedError,
  createPeerClaimTable,
  findBlockingClaimForWorktree,
  findConflicts,
} from "./claims.js";

const repoKey = { host: "github.com", owner: "o", name: "r" };
const otherRepoKey = { host: "github.com", owner: "o", name: "other" };
const MINUTE = 60 * 1000;
const USER_TTL = 10 * MINUTE;

function acquire(
  table: ReturnType<typeof createPeerClaimTable>,
  peerServerId: string,
  paths: string[],
) {
  return table.acquire({ peerServerId, repoKey, branch: "main", paths, ttlMs: MINUTE });
}

describe("createPeerClaimTable", () => {
  it("acquires a claim with an expiry from the injected clock", () => {
    const table = createPeerClaimTable({ now: () => 1_000 });
    const result = acquire(table, "peer-1", ["src/a.ts"]);
    expect(result.status).toBe("acquired");
    if (result.status !== "acquired") return;
    expect(result.claim.ownerServerId).toBe("peer-1");
    expect(result.claim.ttlMs).toBe(PEER_CLAIM_MIN_TTL_MS);
    expect(result.claim.expiresAt).toBe(1_000 + PEER_CLAIM_MIN_TTL_MS);
    expect(table.list()).toHaveLength(1);
  });

  it("denies an exact path overlap and names the owner", () => {
    const table = createPeerClaimTable({ now: () => 1_000 });
    const first = acquire(table, "peer-1", ["src/a.ts"]);
    expect(first.status).toBe("acquired");
    const second = acquire(table, "peer-2", ["src/a.ts"]);
    expect(second.status).toBe("conflict");
    if (second.status !== "conflict" || first.status !== "acquired") return;
    expect(second.conflict).toEqual({
      claimId: first.claim.claimId,
      ownerServerId: "peer-1",
      expiresAt: first.claim.expiresAt,
    });
  });

  it("denies prefix overlap in both directions", () => {
    const broadFirst = createPeerClaimTable({ now: () => 1_000 });
    expect(acquire(broadFirst, "peer-1", ["src"]).status).toBe("acquired");
    expect(acquire(broadFirst, "peer-2", ["src/a.ts"]).status).toBe("conflict");

    const narrowFirst = createPeerClaimTable({ now: () => 1_000 });
    expect(acquire(narrowFirst, "peer-1", ["src/a.ts"]).status).toBe("acquired");
    expect(acquire(narrowFirst, "peer-2", ["src"]).status).toBe("conflict");
  });

  it("allows non-overlapping paths and does not match partial segments", () => {
    const table = createPeerClaimTable({ now: () => 1_000 });
    expect(acquire(table, "peer-1", ["src/a.ts"]).status).toBe("acquired");
    expect(acquire(table, "peer-2", ["src/b.ts"]).status).toBe("acquired");
    expect(acquire(table, "peer-3", ["src2/a.ts"]).status).toBe("acquired");
  });

  it("ignores the same paths on a different branch or repo", () => {
    const table = createPeerClaimTable({ now: () => 1_000 });
    expect(acquire(table, "peer-1", ["src/a.ts"]).status).toBe("acquired");
    expect(
      table.acquire({
        peerServerId: "peer-2",
        repoKey,
        branch: "feature",
        paths: ["src/a.ts"],
        ttlMs: MINUTE,
      }).status,
    ).toBe("acquired");
    expect(
      table.acquire({
        peerServerId: "peer-3",
        repoKey: otherRepoKey,
        branch: "main",
        paths: ["src/a.ts"],
        ttlMs: MINUTE,
      }).status,
    ).toBe("acquired");
  });

  it("rejects more than 20 paths", () => {
    const table = createPeerClaimTable({ now: () => 1_000 });
    const paths = Array.from({ length: PEER_CLAIM_MAX_PATHS + 1 }, (_, index) => `src/${index}.ts`);
    expect(() => acquire(table, "peer-1", paths)).toThrow();
  });

  it("clamps the TTL into the 5-30 minute window", () => {
    const table = createPeerClaimTable({ now: () => 1_000 });
    const short = table.acquire({
      peerServerId: "peer-1",
      repoKey,
      branch: "main",
      paths: ["a.ts"],
      ttlMs: 1,
    });
    const long = table.acquire({
      peerServerId: "peer-1",
      repoKey,
      branch: "main",
      paths: ["b.ts"],
      ttlMs: 24 * 60 * MINUTE,
    });
    expect(short.status === "acquired" && short.claim.ttlMs).toBe(PEER_CLAIM_MIN_TTL_MS);
    expect(long.status === "acquired" && long.claim.ttlMs).toBe(PEER_CLAIM_MAX_TTL_MS);
  });

  it("auto-releases expired claims on read", () => {
    let now = 1_000;
    const table = createPeerClaimTable({ now: () => now });
    acquire(table, "peer-1", ["src/a.ts"]);
    now = 1_000 + PEER_CLAIM_MIN_TTL_MS;
    expect(table.list()).toEqual([]);
    expect(acquire(table, "peer-2", ["src/a.ts"]).status).toBe("acquired");
  });

  it("renews a live claim and reports a missing one", () => {
    let now = 1_000;
    const table = createPeerClaimTable({ now: () => now });
    const acquired = acquire(table, "peer-1", ["src/a.ts"]);
    if (acquired.status !== "acquired") throw new Error("expected acquire");
    now = 2_000;
    const renewed = table.renew({ claimId: acquired.claim.claimId, ttlMs: USER_TTL });
    expect(renewed?.expiresAt).toBe(2_000 + USER_TTL);
    expect(renewed?.ttlMs).toBe(USER_TTL);
    expect(table.renew({ claimId: "missing", ttlMs: USER_TTL })).toBeNull();
  });

  it("releases a claim once", () => {
    const table = createPeerClaimTable({ now: () => 1_000 });
    const acquired = acquire(table, "peer-1", ["src/a.ts"]);
    if (acquired.status !== "acquired") throw new Error("expected acquire");
    expect(table.release({ claimId: acquired.claim.claimId })).toBe(true);
    expect(table.release({ claimId: acquired.claim.claimId })).toBe(false);
    expect(table.list()).toEqual([]);
  });

  it("releases every claim for a peer and filters the list", () => {
    const table = createPeerClaimTable({ now: () => 1_000 });
    acquire(table, "peer-1", ["a.ts"]);
    acquire(table, "peer-1", ["b.ts"]);
    acquire(table, "peer-2", ["c.ts"]);
    expect(table.list({ peerServerId: "peer-1" })).toHaveLength(2);
    expect(table.releaseAllForPeer("peer-1")).toBe(2);
    expect(table.list({ peerServerId: "peer-1" })).toEqual([]);
    expect(table.list()).toHaveLength(1);
  });
});

describe("findBlockingClaimForWorktree", () => {
  it("blocks a new agent on a branch another server claims", () => {
    const table = createPeerClaimTable({ now: () => 1_000 });
    const acquired = acquire(table, "peer-1", ["src/a.ts"]);
    if (acquired.status !== "acquired") throw new Error("expected acquire");
    expect(findBlockingClaimForWorktree(table, { repoKey, branch: "main" })).toEqual({
      claimId: acquired.claim.claimId,
      ownerServerId: "peer-1",
      expiresAt: acquired.claim.expiresAt,
    });
  });

  it("ignores the caller's own claims", () => {
    const table = createPeerClaimTable({ now: () => 1_000 });
    acquire(table, "peer-1", ["src/a.ts"]);
    expect(
      findBlockingClaimForWorktree(table, {
        repoKey,
        branch: "main",
        excludeOwnerServerId: "peer-1",
      }),
    ).toBeNull();
  });

  it("ignores other branches and other repos", () => {
    const table = createPeerClaimTable({ now: () => 1_000 });
    acquire(table, "peer-1", ["src/a.ts"]);
    expect(findBlockingClaimForWorktree(table, { repoKey, branch: "feature" })).toBeNull();
    expect(
      findBlockingClaimForWorktree(table, { repoKey: otherRepoKey, branch: "main" }),
    ).toBeNull();
  });

  it("uses path overlap when paths are provided", () => {
    const table = createPeerClaimTable({ now: () => 1_000 });
    acquire(table, "peer-1", ["src/a.ts"]);
    expect(
      findBlockingClaimForWorktree(table, { repoKey, branch: "main", paths: ["src/a.ts"] }),
    ).not.toBeNull();
    expect(
      findBlockingClaimForWorktree(table, { repoKey, branch: "main", paths: ["src/b.ts"] }),
    ).toBeNull();
  });

  it("returns null with no live claims", () => {
    const table = createPeerClaimTable({ now: () => 1_000 });
    expect(findBlockingClaimForWorktree(table, { repoKey, branch: "main" })).toBeNull();
  });

  it("names the claim, owner and expiry in the typed refusal", () => {
    const conflict = { claimId: "claim-1", ownerServerId: "peer-1", expiresAt: 1_700_000_000_000 };
    const error = new PeerClaimBlockedError(conflict);
    expect(error.name).toBe("PeerClaimBlockedError");
    expect(error.code).toBe("peer_claim_conflict");
    expect(error.conflict).toEqual(conflict);
    expect(error.message).toContain("claim-1");
    expect(error.message).toContain("peer-1");
    expect(error.message).toContain(new Date(1_700_000_000_000).toISOString());
  });
});

describe("findConflicts", () => {
  it("returns every overlapping claim instead of only the first", () => {
    const table = createPeerClaimTable({ now: () => 1_000 });
    const first = acquire(table, "peer-1", ["src/a.ts"]);
    const second = acquire(table, "peer-2", ["src/b.ts"]);
    if (first.status !== "acquired" || second.status !== "acquired") {
      throw new Error("expected acquire");
    }
    const conflicts = findConflicts(table, { repoKey, branch: "main" });
    expect(conflicts.map((conflict) => conflict.claimId).sort()).toEqual(
      [first.claim.claimId, second.claim.claimId].sort(),
    );
  });

  it("returns an empty list when nothing overlaps", () => {
    const table = createPeerClaimTable({ now: () => 1_000 });
    acquire(table, "peer-1", ["src/a.ts"]);
    expect(findConflicts(table, { repoKey, branch: "main", paths: ["src/b.ts"] })).toEqual([]);
  });

  it("covers a file path under a claimed prefix for the write guard", () => {
    const table = createPeerClaimTable({ now: () => 1_000 });
    acquire(table, "peer-1", ["src"]);
    expect(findConflicts(table, { repoKey, branch: "main", paths: ["src/a.ts"] })).toHaveLength(1);
    expect(findConflicts(table, { repoKey, branch: "main", paths: ["other.ts"] })).toHaveLength(0);
  });
});
