import { describe, expect, it } from "vitest";
import { removeConnection } from "./consent-handshake.js";
import {
  acquireClaim,
  checkConflicts,
  listClaims,
  releaseClaim,
  renewClaim,
} from "./claims-handshake.js";
import { createPeerRuntime, type PeerRuntime } from "./runtime.js";

const repoKey = { host: "github.com", owner: "o", name: "r" };
const MINUTE = 60 * 1000;

function runtimeAt(now: number): PeerRuntime {
  return createPeerRuntime({ now: () => now });
}

/** A connected record, which is the only thing that authorizes claims. */
function connect(runtime: PeerRuntime, peerServerId: string): void {
  runtime.connections.open({ peerServerId });
  runtime.connections.accept(peerServerId);
}

function input(peerServerId: string, paths: string[] = ["src/a.ts"]) {
  return { peerServerId, repoKey, branch: "main", paths, ttlMs: MINUTE };
}

describe("acquireClaim", () => {
  it("denies without a connection and audits the denial", () => {
    const runtime = runtimeAt(1_000);
    const result = acquireClaim(runtime, input("peer-1"));
    expect(result.status).toBe("denied");
    expect(runtime.claims.list()).toEqual([]);
    expect(runtime.audit.list().map((event) => event.event)).toEqual(["claim.denied"]);
  });

  it("denies a pending connection because claims need a connected record", () => {
    const runtime = runtimeAt(1_000);
    runtime.connections.open({ peerServerId: "peer-1" });
    expect(acquireClaim(runtime, input("peer-1")).status).toBe("denied");
    expect(runtime.claims.list()).toEqual([]);
  });

  it("acquires under a connected coordinate.claim record and audits the grant", () => {
    const runtime = runtimeAt(1_000);
    connect(runtime, "peer-1");
    const result = acquireClaim(runtime, input("peer-1"));
    expect(result.status).toBe("acquired");
    expect(runtime.claims.list()).toHaveLength(1);
    expect(runtime.audit.list().at(-1)).toMatchObject({
      event: "claim.acquired",
      peerServerId: "peer-1",
    });
  });

  it("returns the conflicting claim and audits overlap", () => {
    const runtime = runtimeAt(1_000);
    connect(runtime, "peer-1");
    connect(runtime, "peer-2");
    const first = acquireClaim(runtime, input("peer-1"));
    const second = acquireClaim(runtime, input("peer-2"));
    expect(first.status).toBe("acquired");
    expect(second.status).toBe("conflict");
    if (first.status !== "acquired" || second.status !== "conflict") return;
    expect(second.conflict.claimId).toBe(first.claim.claimId);
    expect(runtime.audit.list().at(-1)).toMatchObject({
      event: "claim.denied",
      reason: "overlap",
    });
  });
});

describe("renewClaim", () => {
  it("renews a live claim and audits it", () => {
    const runtime = runtimeAt(1_000);
    connect(runtime, "peer-1");
    const acquired = acquireClaim(runtime, input("peer-1"));
    if (acquired.status !== "acquired") throw new Error("expected acquire");

    const renewed = renewClaim(runtime, { claimId: acquired.claim.claimId, ttlMs: 10 * MINUTE });
    expect(renewed?.expiresAt).toBe(1_000 + 10 * MINUTE);
    expect(runtime.audit.list().at(-1)).toMatchObject({ event: "claim.renewed" });
  });

  it("returns null for an unknown claim", () => {
    const runtime = runtimeAt(1_000);
    expect(renewClaim(runtime, { claimId: "missing", ttlMs: MINUTE })).toBeNull();
    expect(runtime.audit.list().at(-1)).toMatchObject({ event: "claim.denied" });
  });

  it("refuses to renew after the connection is removed and drops the claim", () => {
    const runtime = runtimeAt(1_000);
    connect(runtime, "peer-1");
    const acquired = acquireClaim(runtime, input("peer-1"));
    if (acquired.status !== "acquired") throw new Error("expected acquire");

    removeConnection(runtime, { peerServerId: "peer-1" });
    expect(runtime.claims.list()).toEqual([]);
    expect(runtime.connections.get("peer-1")).toBeNull();
    expect(renewClaim(runtime, { claimId: acquired.claim.claimId, ttlMs: MINUTE })).toBeNull();
  });
});

describe("releaseClaim", () => {
  it("releases a live claim and audits it", () => {
    const runtime = runtimeAt(1_000);
    connect(runtime, "peer-1");
    const acquired = acquireClaim(runtime, input("peer-1"));
    if (acquired.status !== "acquired") throw new Error("expected acquire");

    expect(releaseClaim(runtime, { claimId: acquired.claim.claimId })).toBe(true);
    expect(runtime.claims.list()).toEqual([]);
    expect(runtime.audit.list().at(-1)).toMatchObject({
      event: "claim.released",
      peerServerId: "peer-1",
    });
  });

  it("reports an unknown claim as not released", () => {
    const runtime = runtimeAt(1_000);
    expect(releaseClaim(runtime, { claimId: "missing" })).toBe(false);
    expect(runtime.audit.list().at(-1)).toMatchObject({
      event: "claim.released",
      reason: "not-found",
    });
  });
});

describe("listClaims", () => {
  it("lists all claims without a filter and filters per connected peer", () => {
    const runtime = runtimeAt(1_000);
    connect(runtime, "peer-1");
    connect(runtime, "peer-2");
    acquireClaim(runtime, input("peer-1", ["a.ts"]));
    acquireClaim(runtime, input("peer-2", ["b.ts"]));

    expect(listClaims(runtime, {})).toHaveLength(2);
    expect(listClaims(runtime, { peerServerId: "peer-1" })).toHaveLength(1);
  });

  it("denies a filtered list for a peer without a connection", () => {
    const runtime = runtimeAt(1_000);
    expect(listClaims(runtime, { peerServerId: "peer-3" })).toEqual([]);
    expect(runtime.audit.list().at(-1)).toMatchObject({
      event: "claim.denied",
      peerServerId: "peer-3",
      reason: "no-connection",
    });
  });
});

describe("checkConflicts", () => {
  it("returns overlaps and audits a checked event", () => {
    const runtime = runtimeAt(1_000);
    connect(runtime, "peer-1");
    const acquired = acquireClaim(runtime, input("peer-1", ["src/a.ts"]));
    if (acquired.status !== "acquired") throw new Error("expected acquire");

    const result = checkConflicts(runtime, { repoKey, branch: "main" });
    expect(result.conflicts).toEqual([
      {
        claimId: acquired.claim.claimId,
        ownerServerId: "peer-1",
        expiresAt: acquired.claim.expiresAt,
      },
    ]);
    expect(result.claims.map((claim) => claim.claimId)).toEqual([acquired.claim.claimId]);
    expect(result.claims[0]?.paths).toEqual(["src/a.ts"]);
    expect(runtime.audit.list().at(-1)).toMatchObject({
      event: "claim.conflict.checked",
      reason: "main:1",
    });
  });

  it("returns an empty list when the peer filter lacks a connection", () => {
    const runtime = runtimeAt(1_000);
    connect(runtime, "peer-1");
    acquireClaim(runtime, input("peer-1", ["src/a.ts"]));

    expect(checkConflicts(runtime, { peerServerId: "peer-2", repoKey, branch: "main" })).toEqual({
      conflicts: [],
      claims: [],
    });
    expect(runtime.audit.list().at(-1)).toMatchObject({
      event: "claim.denied",
      peerServerId: "peer-2",
      reason: "no-connection",
    });
  });
});
