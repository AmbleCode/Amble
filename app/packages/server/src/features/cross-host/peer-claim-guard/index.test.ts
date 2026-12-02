import { describe, expect, it } from "vitest";
import { PeerClaimBlockedError, createPeerClaimTable } from "../../../server/peer/claims.js";
import { assertNoPeerClaimOnFileMutation, type PeerClaimGuardDeps } from "./index.js";

const REMOTE = "https://github.com/o/r.git";
const MINUTE = 60_000;

function fixture(overrides: Partial<PeerClaimGuardDeps> = {}) {
  const claims = createPeerClaimTable({ now: () => 1_000 });
  claims.acquire({
    peerServerId: "peer-1",
    repoKey: { host: "github.com", owner: "o", name: "r" },
    branch: "main",
    paths: ["src"],
    ttlMs: MINUTE,
  });
  const deps: PeerClaimGuardDeps = {
    claims,
    configEnabled: () => true,
    resolveRepoIdentity: async () => ({ remoteUrl: REMOTE, branch: "main" }),
    serverId: "this-host",
    ...overrides,
  };
  return deps;
}

describe("assertNoPeerClaimOnFileMutation", () => {
  it("refuses a mutation under another peer's claim", async () => {
    await expect(
      assertNoPeerClaimOnFileMutation(fixture(), { cwd: "/w", path: "src/a.ts" }),
    ).rejects.toBeInstanceOf(PeerClaimBlockedError);
  });

  it("allows paths the claim does not cover", async () => {
    await expect(
      assertNoPeerClaimOnFileMutation(fixture(), { cwd: "/w", path: "docs/a.md" }),
    ).resolves.toBeUndefined();
  });

  it("does not block this host's own claims", async () => {
    await expect(
      assertNoPeerClaimOnFileMutation(fixture({ serverId: "peer-1" }), {
        cwd: "/w",
        path: "src/a.ts",
      }),
    ).resolves.toBeUndefined();
  });

  it("is off with the feature gate", async () => {
    await expect(
      assertNoPeerClaimOnFileMutation(fixture({ configEnabled: () => false }), {
        cwd: "/w",
        path: "src/a.ts",
      }),
    ).resolves.toBeUndefined();
  });

  it("does not block when the repository identity cannot be determined", async () => {
    for (const resolveRepoIdentity of [
      async () => {
        throw new Error("not a git checkout");
      },
      async () => null,
      async () => ({ remoteUrl: null, branch: "main" }),
      async () => ({ remoteUrl: REMOTE, branch: null }),
    ] satisfies PeerClaimGuardDeps["resolveRepoIdentity"][]) {
      await expect(
        assertNoPeerClaimOnFileMutation(fixture({ resolveRepoIdentity }), {
          cwd: "/w",
          path: "src/a.ts",
        }),
      ).resolves.toBeUndefined();
    }
  });

  it("does not block a different branch", async () => {
    await expect(
      assertNoPeerClaimOnFileMutation(
        fixture({ resolveRepoIdentity: async () => ({ remoteUrl: REMOTE, branch: "other" }) }),
        { cwd: "/w", path: "src/a.ts" },
      ),
    ).resolves.toBeUndefined();
  });
});
