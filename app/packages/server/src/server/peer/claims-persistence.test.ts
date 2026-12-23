import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { PeerClaim } from "@getpaseo/protocol/peer-coordination";
import { loadPeerClaims, savePeerClaims } from "./claims-persistence.js";
import { createPeerRuntime } from "./runtime.js";
import { createTempDirSync, removeTempDirSync } from "../../test-utils/temp-dir.js";

const tempDirs: string[] = [];
function claimsFile(): string {
  const dir = createTempDirSync("paseo-peer-claims-", { cleanup: "manual" });
  tempDirs.push(dir);
  return path.join(dir, "peer-claims.json");
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) removeTempDirSync(dir);
});

const repoKey = { host: "github.com", owner: "o", name: "r" };

function claim(overrides: Partial<PeerClaim> = {}): PeerClaim {
  return {
    claimId: "claim-1",
    repoKey,
    branch: "main",
    paths: ["src/a.ts"],
    ownerServerId: "peer-1",
    ttlMs: 600_000,
    expiresAt: 9_000,
    ...overrides,
  };
}

describe("claims persistence", () => {
  it("round-trips claims through the file", () => {
    const file = claimsFile();
    const claims = [claim(), claim({ claimId: "claim-2", ownerServerId: "peer-2" })];
    savePeerClaims(file, claims);
    expect(loadPeerClaims(file, () => 1_000)).toEqual(claims);
  });

  it("prunes expired claims on load", () => {
    const file = claimsFile();
    savePeerClaims(file, [
      claim({ claimId: "stale", expiresAt: 500 }),
      claim({ claimId: "live", expiresAt: 2_000 }),
    ]);
    expect(loadPeerClaims(file, () => 1_000)).toEqual([
      claim({ claimId: "live", expiresAt: 2_000 }),
    ]);
  });

  it("returns an empty list for a missing or malformed file", () => {
    const file = claimsFile();
    expect(loadPeerClaims(file, () => 1_000)).toEqual([]);
    writeFileSync(file, "{ not json", "utf8");
    expect(loadPeerClaims(file, () => 1_000)).toEqual([]);
    writeFileSync(file, JSON.stringify({ version: 2, claims: [claim()] }), "utf8");
    expect(loadPeerClaims(file, () => 1_000)).toEqual([]);
  });

  it("persists acquire, renew and release through createPeerRuntime", () => {
    const file = claimsFile();
    let now = 1_000;
    const runtime = createPeerRuntime({ now: () => now, claimsPath: file });
    const acquired = runtime.claims.acquire({
      peerServerId: "peer-1",
      repoKey,
      branch: "main",
      paths: ["src/a.ts"],
      ttlMs: 600_000,
    });
    if (acquired.status !== "acquired") throw new Error("expected acquire");
    const claimId = acquired.claim.claimId;
    expect(loadPeerClaims(file, () => now)).toHaveLength(1);

    now = 2_000;
    runtime.claims.renew({ claimId, ttlMs: 600_000 });
    expect(loadPeerClaims(file, () => now)[0]?.expiresAt).toBe(2_000 + 600_000);

    runtime.claims.release({ claimId });
    expect(loadPeerClaims(file, () => now)).toEqual([]);
  });

  it("loads live claims and drops expired ones on runtime construction", () => {
    const file = claimsFile();
    savePeerClaims(file, [
      claim({ claimId: "stale", expiresAt: 500 }),
      claim({ claimId: "live", expiresAt: 5_000 }),
    ]);
    const runtime = createPeerRuntime({ now: () => 1_000, claimsPath: file });
    expect(runtime.claims.list().map((entry) => entry.claimId)).toEqual(["live"]);
    expect(JSON.parse(readFileSync(file, "utf8"))).toMatchObject({ version: 1 });
  });
});
