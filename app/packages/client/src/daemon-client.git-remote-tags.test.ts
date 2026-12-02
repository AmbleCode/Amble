import { expect, test, vi } from "vitest";
import { DaemonClient } from "./daemon-client.js";
const oid = "a".repeat(40),
  destinationIdentity = "b".repeat(64);
const guard = { expectedHead: oid, expectedState: "c".repeat(64) };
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
const fields = {
  workspaceId: "w",
  projectId: "p",
  remote: "origin",
  ref: "refs/tags/release+é",
  destinationIdentity,
  remoteOid: oid,
  source: "host-owner-remote" as const,
  status: "unprotected" as const,
  revision: "policy-one",
};
const page = (policy = false) => ({
  ...fields,
  purpose: policy ? "remote-tag-protection" : "remote-tag-deletion",
  reviewToken: "tag-review",
  expiresAt: "2099-01-01T00:00:00Z",
});
const operation = (policy = false) => ({
  kind: policy ? ("remoteTagProtectionSet" as const) : ("remoteTagDeleteReviewed" as const),
  projectId: fields.projectId,
  remote: fields.remote,
  ref: fields.ref,
  destinationIdentity,
  remoteOid: oid,
  reviewToken: "tag-review",
  confirm: true as const,
  ...(policy
    ? { expectedRevision: fields.revision, status: "unprotected" as const }
    : { policyRevision: fields.revision }),
});
function fixture(
  features: Record<string, boolean> = {
    gitTools: true,
    gitToolsRemoteTagProtection: true,
    gitToolsRemoteTagDeletion: true,
  },
) {
  const client = Object.create(DaemonClient.prototype) as DaemonClient,
    send = vi.fn();
  Object.assign(client, {
    lastServerInfoMessage: { features },
    sendNamespacedCorrelatedSessionRequest: send,
  });
  return { client, send };
}
const inspect = (client: DaemonClient, policy = false) =>
  policy
    ? client.workspaceGitToolsRemoteTagProtectionPreview("w", {
        remote: fields.remote,
        ref: fields.ref,
      })
    : client.workspaceGitToolsRemoteTagDeletionPreview("w", {
        remote: fields.remote,
        ref: fields.ref,
      });

test.each([false, true])(
  "remote tag family requires its own negotiation; broad branch/local/policy grants do not send: policy %s",
  async (policy) => {
    for (const features of [
      {},
      { gitTools: true },
      {
        gitTools: true,
        gitToolsRemotePublication: true,
        gitToolsRemoteProtection: true,
        gitToolsRemoteBranchDeletion: true,
        gitToolsProjectGitPolicy: true,
      },
      {
        gitTools: true,
        [policy ? "gitToolsRemoteTagDeletion" : "gitToolsRemoteTagProtection"]: true,
      },
    ]) {
      const f = fixture(features);
      await expect(inspect(f.client, policy)).rejects.toThrow("HOST_UPDATE_REQUIRED");
      await expect(
        f.client.workspaceGitToolsExecute("w", operation(policy) as never, guard),
      ).rejects.toThrow("HOST_UPDATE_REQUIRED");
      expect(f.send).not.toHaveBeenCalled();
    }
  },
);

test.each([false, true])(
  "tag inspection validates purpose namespace destination and both workspace boundaries: policy %s",
  async (policy) => {
    const f = fixture();
    f.send.mockResolvedValueOnce({ workspaceId: "w", result: page(policy) });
    expect(await inspect(f.client, policy)).toEqual(page(policy));
    for (const changed of [
      { purpose: policy ? "remote-tag-deletion" : "remote-tag-protection" },
      { purpose: "remote-branch-deletion" },
      { ref: "refs/heads/release" },
      { ref: "refs/tags/other" },
      { remote: "other" },
      { workspaceId: "other" },
      { destinationIdentity: "secret" },
      { status: "unknown", revision: fields.revision },
    ]) {
      f.send.mockResolvedValueOnce({ workspaceId: "w", result: { ...page(policy), ...changed } });
      await expect(inspect(f.client, policy)).rejects.toThrow("INVALID_RESPONSE");
    }
    f.send.mockResolvedValueOnce({ workspaceId: "other", result: page(policy) });
    await expect(inspect(f.client, policy)).rejects.toThrow("INVALID_RESPONSE");
  },
);

test.each([false, true])(
  "tag effect completion validates exact reviewed fields and the preserved snapshot: policy %s",
  async (policy) => {
    const f = fixture(),
      key = policy ? "remoteTagProtection" : "remoteTagDeletion";
    const result = policy
      ? { ...fields, purpose: "remote-tag-protection", revision: "policy-two" }
      : {
          ...fields,
          purpose: "remote-tag-deletion",
          remoteOid: null,
          selectedRemoteOid: oid,
          effect: "deleted",
        };
    const complete = (value: unknown = result) => ({
      workspaceId: "w",
      snapshot,
      outcome: "completed",
      [key]: value,
    });
    f.send.mockResolvedValueOnce(complete());
    expect(
      (await f.client.workspaceGitToolsExecute("w", operation(policy) as never, guard))[key],
    ).toEqual(result);
    for (const changed of [
      { workspaceId: "other" },
      { projectId: "other" },
      { remote: "other" },
      { destinationIdentity: "d".repeat(64) },
      { ref: "refs/heads/release" },
      { revision: policy ? fields.revision : "other" },
      { status: "protected" },
      policy ? { remoteOid: "d".repeat(40) } : { selectedRemoteOid: "d".repeat(40) },
    ]) {
      f.send.mockResolvedValueOnce(complete({ ...result, ...changed }));
      await expect(
        f.client.workspaceGitToolsExecute("w", operation(policy) as never, guard),
      ).rejects.toThrow("INVALID_RESPONSE");
    }
    for (const changed of [
      { outcome: "conflicts" },
      { snapshot: { ...snapshot, head: "d".repeat(40) } },
      { snapshot: { ...snapshot, stateToken: "d".repeat(64) } },
      { [key]: undefined },
    ]) {
      f.send.mockResolvedValueOnce({ ...complete(), ...changed });
      await expect(
        f.client.workspaceGitToolsExecute("w", operation(policy) as never, guard),
      ).rejects.toThrow("INVALID_RESPONSE");
    }
  },
);

test("raw tag deletion never sends even with every related negotiated capability", async () => {
  const f = fixture({
    gitTools: true,
    gitToolsRemotePublication: true,
    gitToolsRemoteTagDeletion: true,
    gitToolsRemoteTagProtection: true,
  });
  await expect(
    f.client.workspaceGitToolsExecute(
      "w",
      {
        kind: "remoteTagDelete",
        remote: fields.remote,
        ref: fields.ref,
        remoteOid: oid,
        reviewToken: "tag-review",
        confirm: true,
      },
      guard,
    ),
  ).rejects.toThrow("UNSUPPORTED");
  expect(f.send).not.toHaveBeenCalled();
  await expect(
    f.client.workspaceGitToolsRemotePublicationPreview("w", {
      action: "remoteTagDelete",
      remote: fields.remote,
      ref: fields.ref,
    }),
  ).rejects.toThrow("UNSUPPORTED");
  expect(f.send).not.toHaveBeenCalled();
});
