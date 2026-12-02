import { expect, test, vi } from "vitest";
import { DaemonClient } from "./daemon-client.js";

const oid = "a".repeat(40),
  destinationIdentity = "b".repeat(64);
const guard = { expectedHead: oid, expectedState: "c".repeat(64) };
const page = () => ({
  workspaceId: "w",
  projectId: "p",
  remote: "origin",
  ref: "refs/heads/topic",
  destinationIdentity,
  remoteOid: oid,
  source: "host-owner-remote",
  purpose: "remote-branch-deletion",
  status: "unprotected",
  revision: "policy-one",
  reviewToken: "deletion-review",
  expiresAt: "2099-01-01T00:00:00Z",
});
const operation = () => ({
  kind: "remoteBranchDeleteReviewed" as const,
  projectId: "p",
  remote: "origin",
  ref: page().ref,
  destinationIdentity,
  remoteOid: oid,
  policyRevision: "policy-one",
  reviewToken: "deletion-review",
  confirm: true as const,
});
const snapshot = {
  workspaceId: "w",
  head: oid,
  branch: "main",
  stateToken: guard.expectedState,
  stagedCount: 0,
  files: [],
  branches: [],
  stashes: [],
  tags: [],
  remotes: [],
  inProgress: null,
  history: [],
  reflog: [],
};
const result = () => ({
  workspaceId: "w",
  projectId: "p",
  remote: "origin",
  ref: page().ref,
  destinationIdentity,
  remoteOid: null,
  selectedRemoteOid: oid,
  source: "host-owner-remote",
  purpose: "remote-branch-deletion",
  status: "unprotected",
  revision: "policy-one",
  effect: "deleted",
});
const completion = (value: unknown = result()) => ({
  workspaceId: "w",
  snapshot,
  outcome: "completed",
  remoteBranchDeletion: value,
});
function fixture(
  features: Record<string, boolean> = { gitTools: true, gitToolsRemoteBranchDeletion: true },
) {
  const client = Object.create(DaemonClient.prototype) as DaemonClient,
    send = vi.fn();
  Object.assign(client, {
    lastServerInfoMessage: { features },
    sendNamespacedCorrelatedSessionRequest: send,
  });
  return { client, send };
}
test("reviewed deletion never sends without its independent negotiation, including broad legacy or policy-only flags", async () => {
  const unsupported: Record<string, boolean>[] = [
    {},
    { gitTools: true },
    { gitTools: true, gitToolsRemotePublication: true, gitToolsRemoteProtection: true },
    { gitToolsRemoteBranchDeletion: true },
  ];
  for (const features of unsupported) {
    const f = fixture(features);
    await expect(
      f.client.workspaceGitToolsRemoteBranchDeletionPreview("w", {
        remote: "origin",
        ref: page().ref,
      }),
    ).rejects.toThrow("HOST_UPDATE_REQUIRED");
    await expect(f.client.workspaceGitToolsExecute("w", operation(), guard)).rejects.toThrow(
      "HOST_UPDATE_REQUIRED",
    );
    expect(f.send).not.toHaveBeenCalled();
  }
});
test("reviewed deletion inspection validates exact purpose/ref/remote and both workspace boundaries", async () => {
  const f = fixture();
  f.send.mockResolvedValueOnce({ workspaceId: "w", result: page() });
  expect(
    await f.client.workspaceGitToolsRemoteBranchDeletionPreview("w", {
      remote: "origin",
      ref: page().ref,
    }),
  ).toEqual(page());
  for (const value of [
    { ...page(), purpose: undefined },
    { ...page(), ref: "refs/heads/other" },
    { ...page(), remote: "other" },
    { ...page(), workspaceId: "foreign" },
    { ...page(), destinationIdentity: "secret" },
  ]) {
    f.send.mockResolvedValueOnce({ workspaceId: "w", result: value });
    await expect(
      f.client.workspaceGitToolsRemoteBranchDeletionPreview("w", {
        remote: "origin",
        ref: page().ref,
      }),
    ).rejects.toThrow("INVALID_RESPONSE");
  }
  f.send.mockResolvedValueOnce({ workspaceId: "foreign", result: page() });
  await expect(
    f.client.workspaceGitToolsRemoteBranchDeletionPreview("w", {
      remote: "origin",
      ref: page().ref,
    }),
  ).rejects.toThrow("INVALID_RESPONSE");
});
test("reviewed deletion completion checks selected policy/key/OID and rejects unsolicited or changed local state", async () => {
  const f = fixture();
  f.send.mockResolvedValueOnce(completion());
  expect(
    (await f.client.workspaceGitToolsExecute("w", operation(), guard)).remoteBranchDeletion,
  ).toEqual(result());
  for (const patch of [
    { projectId: "foreign" },
    { remote: "alias" },
    { ref: "refs/heads/other" },
    { destinationIdentity: "d".repeat(64) },
    { selectedRemoteOid: "d".repeat(40) },
    { revision: "different" },
    { status: "protected" },
  ]) {
    f.send.mockResolvedValueOnce(completion({ ...result(), ...patch }));
    await expect(f.client.workspaceGitToolsExecute("w", operation(), guard)).rejects.toThrow(
      "INVALID_RESPONSE",
    );
  }
  f.send.mockResolvedValueOnce({
    ...completion(),
    snapshot: { ...snapshot, stateToken: "d".repeat(64) },
  });
  await expect(f.client.workspaceGitToolsExecute("w", operation(), guard)).rejects.toThrow(
    "INVALID_RESPONSE",
  );
  f.send.mockResolvedValueOnce(completion());
  await expect(
    f.client.workspaceGitToolsExecute("w", { kind: "stage", paths: ["safe.txt"] }, guard),
  ).rejects.toThrow("INVALID_RESPONSE");
});
test("reviewed deletion copies exact operation/guard before awaiting and dispatches uncertain effects once", async () => {
  const f = fixture(),
    selected = operation(),
    selectedGuard = { ...guard };
  let resolve!: (value: ReturnType<typeof completion>) => void;
  f.send.mockImplementationOnce(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  const pending = f.client.workspaceGitToolsExecute("w", selected, selectedGuard);
  selected.remote = "edited";
  selected.policyRevision = "edited";
  selectedGuard.expectedState = "d".repeat(64);
  resolve(completion());
  await expect(pending).resolves.toMatchObject({ remoteBranchDeletion: result() });
  expect(f.send.mock.calls[0][0].message.operation).toEqual(operation());
  f.send.mockReset().mockRejectedValue(new Error("GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED"));
  await expect(f.client.workspaceGitToolsExecute("w", operation(), guard)).rejects.toThrow(
    "UNKNOWN",
  );
  expect(f.send).toHaveBeenCalledTimes(1);
});
