import { describe, expect, it, vi } from "vitest";
import type { PeerClaimConflict } from "@getpaseo/protocol/peer-coordination";
import {
  buildPeerRepoKey,
  preflightCrossHostConflicts,
  type CrossHostConflictWorkspace,
} from "./conflicts";

const repoKey = { host: "github.com", owner: "o", name: "r" };
const conflict: PeerClaimConflict = {
  claimId: "claim-1",
  ownerServerId: "peer-1",
  expiresAt: 1_700_000_000_000,
};

function workspace(
  overrides: Partial<CrossHostConflictWorkspace> = {},
): CrossHostConflictWorkspace {
  return {
    cwd: "/repo",
    remoteUrl: "git@github.com:o/r.git",
    branch: "main",
    ...overrides,
  };
}

describe("buildPeerRepoKey", () => {
  it("canonicalizes scp-like and https remotes to the same lowercase key", () => {
    expect(buildPeerRepoKey("git@github.com:O/R.git")).toEqual(repoKey);
    expect(buildPeerRepoKey("https://github.com/o/r")).toEqual(repoKey);
  });

  it("returns null for missing or unmatchable remotes", () => {
    expect(buildPeerRepoKey(null)).toBeNull();
    expect(buildPeerRepoKey("o/r")).toBeNull();
    expect(buildPeerRepoKey("https://github.com/o/r/extra")).toBeNull();
  });
});

describe("preflightCrossHostConflicts", () => {
  it("reports per-host conflicts with full claim detail", async () => {
    const claim = {
      claimId: "claim-1",
      repoKey,
      branch: "main",
      paths: ["src/a.ts"],
      ownerServerId: "peer-1",
      ttlMs: 600_000,
      expiresAt: 1_700_000_000_000,
    };
    const checkPeerClaimConflicts = vi.fn(async () => ({
      requestId: "r",
      conflicts: [conflict],
      claims: [claim],
    }));
    const result = await preflightCrossHostConflicts({
      serverIds: ["host-1"],
      workspaceByServer: new Map([["host-1", workspace()]]),
      resolveClient: () => ({ checkPeerClaimConflicts }),
    });
    expect(result).toEqual([{ serverId: "host-1", conflicts: [conflict], claims: [claim] }]);
    expect(checkPeerClaimConflicts).toHaveBeenCalledWith({ repoKey, branch: "main" });
  });

  it("returns an empty list when there are no overlaps", async () => {
    const result = await preflightCrossHostConflicts({
      serverIds: ["host-1"],
      workspaceByServer: new Map([["host-1", workspace()]]),
      resolveClient: () => ({ checkPeerClaimConflicts: async () => ({ conflicts: [] }) }),
    });
    expect(result).toEqual([]);
  });

  it("skips offline hosts and hosts without a remote or branch", async () => {
    const result = await preflightCrossHostConflicts({
      serverIds: ["offline", "no-remote", "no-branch"],
      workspaceByServer: new Map([
        ["offline", workspace()],
        ["no-remote", workspace({ remoteUrl: null })],
        ["no-branch", workspace({ branch: null })],
      ]),
      resolveClient: () => null,
    });
    expect(result).toEqual([]);
  });

  it("degrades to no conflict when the host check rejects", async () => {
    const result = await preflightCrossHostConflicts({
      serverIds: ["host-1"],
      workspaceByServer: new Map([["host-1", workspace()]]),
      resolveClient: () => ({
        checkPeerClaimConflicts: async () => {
          throw new Error("offline");
        },
      }),
    });
    expect(result).toEqual([]);
  });
});
