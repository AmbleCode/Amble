import { expect, test, vi } from "vitest";
import { Session } from "./session.js";
import { PeerClaimBlockedError } from "./peer/claims.js";

// A reviewed restore must consult the peer-claim guard before it writes a file, exactly as a
// direct file mutation does.
test("a reviewed restore is refused under a peer's claim and allowed otherwise", async () => {
  const session: Session = Object.create(Session.prototype);
  const assertNoClaimOnFileMutation = vi.fn(async () => {});
  Object.assign(session, {
    isCleanedUp: false,
    peerSession: { assertNoClaimOnFileMutation },
    authorization: { allowsPermission: () => true, allowsInbound: () => true },
    agentManager: {
      getAgent: () => ({ workspaceId: "ws", config: { cwd: "/repo" } }),
    },
    workspaceRegistry: {
      get: async () => ({ workspaceId: "ws", projectId: "p", cwd: "/repo" }),
    },
    projectRegistry: { get: async () => ({ projectId: "p" }) },
  });
  const authorize = (file: string) =>
    (
      session as unknown as { authorizeRewindFile(agentId: string, file: string): Promise<boolean> }
    ).authorizeRewindFile("agent", file);

  await expect(authorize("src/a.ts")).resolves.toBe(true);
  expect(assertNoClaimOnFileMutation).toHaveBeenCalledWith(
    expect.objectContaining({ cwd: "/repo", path: "src/a.ts" }),
  );

  assertNoClaimOnFileMutation.mockRejectedValueOnce(
    new PeerClaimBlockedError({ claimId: "c", ownerServerId: "peer", expiresAt: 2 }),
  );
  await expect(authorize("src/a.ts")).rejects.toBeInstanceOf(PeerClaimBlockedError);
});
