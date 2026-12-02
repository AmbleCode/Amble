import { expect, test, vi } from "vitest";
import { DaemonClient } from "./daemon-client.js";
import type { GitToolsOperation } from "@getpaseo/protocol/git-tools";

const head = "a".repeat(40);
const guard = { expectedHead: head, expectedState: "b".repeat(64) };
const entries = [
  { ref: "refs/heads/main", status: "protected" as const },
  { ref: "refs/heads/café+one", status: "unprotected" as const },
];
const operation = () => ({
  kind: "projectGitPolicySet" as const,
  projectId: "p",
  expectedRevision: "old-revision" as string | null,
  entries: structuredClone(entries),
  confirm: true as const,
});
const page = () => ({
  workspaceId: "w",
  projectId: "p",
  revision: "new-revision",
  entries: structuredClone(entries),
  source: "host-owner",
});
const snapshot = {
  workspaceId: "w",
  head,
  branch: "main",
  stateToken: "c".repeat(64),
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
const completed = (projectGitPolicy: unknown = page()) => ({
  workspaceId: "w",
  snapshot,
  outcome: "completed",
  projectGitPolicy,
});
function fixture(
  features: Record<string, boolean> = { gitTools: true, gitToolsProjectGitPolicy: true },
) {
  const client = Object.create(DaemonClient.prototype) as DaemonClient;
  const send = vi.fn();
  Object.assign(client, {
    lastServerInfoMessage: { features },
    sendNamespacedCorrelatedSessionRequest: send,
  });
  return { client, send };
}
test("project policy read and replacement require independent support before sending", async () => {
  const unsupported: Record<string, boolean>[] = [
    {},
    { gitTools: true },
    { gitToolsProjectGitPolicy: true },
  ];
  for (const features of unsupported) {
    const f = fixture(features);
    await expect(f.client.workspaceGitToolsProjectGitPolicy("w")).rejects.toThrow(
      "HOST_UPDATE_REQUIRED",
    );
    await expect(f.client.workspaceGitToolsExecute("w", operation(), guard)).rejects.toThrow(
      "HOST_UPDATE_REQUIRED",
    );
    expect(f.send).not.toHaveBeenCalled();
  }
});
test("policy read validates provenance and both workspace boundaries after exactly one correlated request", async () => {
  const f = fixture();
  f.send.mockResolvedValueOnce({ workspaceId: "w", result: page() });
  expect(await f.client.workspaceGitToolsProjectGitPolicy("w")).toEqual(page());
  expect(f.send).toHaveBeenCalledExactlyOnceWith({
    message: {
      type: "git.tools.read.request",
      workspaceId: "w",
      query: { kind: "projectGitPolicy" },
    },
  });
  for (const response of [
    { workspaceId: "other", result: page() },
    { workspaceId: "w", result: { ...page(), workspaceId: "other" } },
    { workspaceId: "w", result: { ...page(), source: "repo" } },
    { workspaceId: "w", result: { ...page(), revision: null } },
  ]) {
    f.send.mockReset().mockResolvedValue(response);
    await expect(f.client.workspaceGitToolsProjectGitPolicy("w")).rejects.toThrow(
      "INVALID_RESPONSE",
    );
    expect(f.send).toHaveBeenCalledTimes(1);
  }
});
test("invalid policy project decisions and guards never reach transport", async () => {
  const f = fixture();
  for (const delta of [
    { projectId: undefined },
    { expectedRevision: undefined },
    { confirm: false },
    { entries: [entries[0], entries[0]] },
    { entries: [{ ref: "refs/tags/release", status: "unprotected" }] },
  ])
    await expect(
      f.client.workspaceGitToolsExecute(
        "w",
        { ...operation(), ...delta } as GitToolsOperation,
        guard,
      ),
    ).rejects.toThrow("INVALID_REQUEST");
  await expect(
    f.client.workspaceGitToolsExecute("w", operation(), { ...guard, expectedState: "bad" }),
  ).rejects.toThrow("INVALID_REQUEST");
  expect(f.send).not.toHaveBeenCalled();
});
test("successful policy replacement pins project fresh revision exact submitted decisions and unchanged HEAD", async () => {
  const f = fixture();
  f.send.mockResolvedValue(completed());
  expect(
    (await f.client.workspaceGitToolsExecute("w", operation(), guard)).projectGitPolicy,
  ).toEqual(page());
  for (const value of [
    { ...page(), projectId: "another" },
    { ...page(), revision: "old-revision" },
    { ...page(), revision: null, entries: [] },
    { ...page(), entries: [entries[1], entries[0]] },
    { ...page(), entries: [{ ...entries[0], status: "unprotected" }, entries[1]] },
    undefined,
  ]) {
    f.send.mockReset().mockResolvedValue({ ...completed(), projectGitPolicy: value });
    await expect(f.client.workspaceGitToolsExecute("w", operation(), guard)).rejects.toThrow(
      "INVALID_RESPONSE",
    );
    expect(f.send).toHaveBeenCalledTimes(1);
  }
  for (const response of [
    { ...completed(), outcome: "conflicts" },
    { ...completed(), snapshot: { ...snapshot, head: "d".repeat(40) } },
    { ...completed(), workspaceId: "other" },
  ]) {
    f.send.mockReset().mockResolvedValue(response);
    await expect(f.client.workspaceGitToolsExecute("w", operation(), guard)).rejects.toThrow(
      "INVALID_RESPONSE",
    );
    expect(f.send).toHaveBeenCalledTimes(1);
  }
});
test("policy submission copies nested entries and guards before awaiting transport", async () => {
  const f = fixture();
  const op = operation();
  const submitted = structuredClone(op);
  const reviewed = { ...guard };
  let resolve!: (value: unknown) => void;
  f.send.mockImplementation(
    () =>
      new Promise((value) => {
        resolve = value;
      }),
  );
  const pending = f.client.workspaceGitToolsExecute("w", op, reviewed);
  op.projectId = "changed";
  op.entries[0]!.ref = "refs/heads/changed";
  op.expectedRevision = "changed";
  reviewed.expectedHead = "e".repeat(40);
  expect(f.send.mock.calls[0]?.[0].message.operation).toEqual(submitted);
  resolve(completed());
  expect((await pending).projectGitPolicy).toEqual(page());
});
test("policy unknown outcome never retries and unrelated operations refuse unsolicited policy projections", async () => {
  const f = fixture();
  f.send.mockRejectedValueOnce(new Error("GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED"));
  await expect(f.client.workspaceGitToolsExecute("w", operation(), guard)).rejects.toThrow(
    "RESULT_UNKNOWN_REFRESH_REQUIRED",
  );
  expect(f.send).toHaveBeenCalledTimes(1);
  f.send.mockReset().mockResolvedValue(completed());
  await expect(
    f.client.workspaceGitToolsExecute("w", { kind: "unstage", paths: ["safe.txt"] }, guard),
  ).rejects.toThrow("INVALID_RESPONSE");
  expect(f.send).toHaveBeenCalledTimes(1);
});

const remotePage = () => ({
  workspaceId: "w",
  projectId: "p",
  remote: "origin",
  ref: "refs/heads/café+one",
  destinationIdentity: "d".repeat(64),
  remoteOid: head,
  status: "unknown" as const,
  revision: null,
  source: "host-owner-remote" as const,
  reviewToken: "remote-review",
  expiresAt: "2026-10-10T01:00:00.000Z",
});
const remoteOperation = () => ({
  kind: "remoteProtectionSet" as const,
  projectId: "p",
  remote: "origin",
  ref: remotePage().ref,
  destinationIdentity: remotePage().destinationIdentity,
  remoteOid: head,
  status: "unprotected" as const,
  expectedRevision: null as string | null,
  reviewToken: "remote-review",
  confirm: true as const,
});
const remoteResult = () => ({
  workspaceId: "w",
  projectId: "p",
  remote: "origin",
  ref: remotePage().ref,
  destinationIdentity: remotePage().destinationIdentity,
  remoteOid: head,
  status: "unprotected",
  revision: "remote-revision",
  source: "host-owner-remote",
});
const remoteCompleted = () => ({
  workspaceId: "w",
  snapshot: { ...snapshot, stateToken: guard.expectedState },
  outcome: "completed",
  remoteProtection: remoteResult(),
});

test("remote protection requires its independent capability and cannot enable local policy or deletion", async () => {
  for (const features of [
    { gitTools: true },
    { gitTools: true, gitToolsProjectGitPolicy: true },
    { gitTools: true, gitToolsRemoteProtection: false },
  ]) {
    const f = fixture(features);
    await expect(
      f.client.workspaceGitToolsRemoteProtectionPreview("w", {
        remote: "origin",
        ref: remotePage().ref,
      }),
    ).rejects.toThrow("HOST_UPDATE_REQUIRED");
    await expect(f.client.workspaceGitToolsExecute("w", remoteOperation(), guard)).rejects.toThrow(
      "HOST_UPDATE_REQUIRED",
    );
    expect(f.send).not.toHaveBeenCalled();
  }
  const f = fixture({ gitTools: true, gitToolsRemoteProtection: true });
  await expect(f.client.workspaceGitToolsProjectGitPolicy("w")).rejects.toThrow(
    "HOST_UPDATE_REQUIRED",
  );
  await expect(
    f.client.workspaceGitToolsExecute(
      "w",
      {
        kind: "remoteBranchDelete",
        remote: "origin",
        ref: remotePage().ref,
        remoteOid: head,
        reviewToken: "remote-review",
        confirm: true,
      },
      guard,
    ),
  ).rejects.toThrow("HOST_UPDATE_REQUIRED");
  expect(f.send).not.toHaveBeenCalled();
});

test("remote protection preview validates exact scope identity provenance and existing remote ref", async () => {
  const f = fixture({ gitTools: true, gitToolsRemoteProtection: true });
  f.send.mockResolvedValue({ workspaceId: "w", result: remotePage() });
  expect(
    await f.client.workspaceGitToolsRemoteProtectionPreview("w", {
      remote: "origin",
      ref: remotePage().ref,
    }),
  ).toEqual(remotePage());
  for (const change of [
    { workspaceId: "other" },
    { remote: "backup" },
    { ref: "refs/heads/main" },
    { destinationIdentity: "bad" },
    { source: "host-owner" },
    { status: "unprotected" },
    { remoteOid: null },
  ]) {
    f.send
      .mockReset()
      .mockResolvedValue({ workspaceId: "w", result: { ...remotePage(), ...change } });
    await expect(
      f.client.workspaceGitToolsRemoteProtectionPreview("w", {
        remote: "origin",
        ref: remotePage().ref,
      }),
    ).rejects.toThrow("INVALID_RESPONSE");
    expect(f.send).toHaveBeenCalledTimes(1);
  }
});

test("remote protection writes copy exact review before transport and refuse forged or stale results", async () => {
  const f = fixture({ gitTools: true, gitToolsRemoteProtection: true });
  const submitted = remoteOperation();
  const original = structuredClone(submitted);
  let resolve!: (value: unknown) => void;
  f.send.mockImplementation(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  const pending = f.client.workspaceGitToolsExecute("w", submitted, { ...guard });
  submitted.destinationIdentity = "e".repeat(64);
  submitted.remote = "backup";
  expect(f.send.mock.calls[0]?.[0].message.operation).toEqual(original);
  resolve(remoteCompleted());
  expect((await pending).remoteProtection).toEqual(remoteResult());
  for (const delta of [
    { remote: "backup" },
    { destinationIdentity: "e".repeat(64) },
    { projectId: "other" },
    { ref: "refs/heads/main" },
    { remoteOid: "f".repeat(40) },
    { status: "protected" },
    { revision: null },
    { source: "host-owner" },
  ]) {
    f.send.mockReset().mockResolvedValue({
      ...remoteCompleted(),
      remoteProtection: { ...remoteResult(), ...delta },
    });
    await expect(f.client.workspaceGitToolsExecute("w", remoteOperation(), guard)).rejects.toThrow(
      "INVALID_RESPONSE",
    );
    expect(f.send).toHaveBeenCalledTimes(1);
  }
  f.send.mockReset().mockResolvedValue({ ...remoteCompleted(), snapshot });
  await expect(f.client.workspaceGitToolsExecute("w", remoteOperation(), guard)).rejects.toThrow(
    "INVALID_RESPONSE",
  );
});

test("remote protection invalid input sends nothing and UNKNOWN or unsolicited projections never retry", async () => {
  const f = fixture({ gitTools: true, gitToolsRemoteProtection: true });
  for (const delta of [
    { destinationIdentity: "bad" },
    { ref: "refs/remotes/origin/main" },
    { confirm: false },
    { expectedRevision: undefined },
    { projectId: "" },
    { status: "unknown" },
  ])
    await expect(
      f.client.workspaceGitToolsExecute(
        "w",
        { ...remoteOperation(), ...delta } as GitToolsOperation,
        guard,
      ),
    ).rejects.toThrow("INVALID_REQUEST");
  expect(f.send).not.toHaveBeenCalled();
  f.send.mockRejectedValue(new Error("GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED"));
  await expect(f.client.workspaceGitToolsExecute("w", remoteOperation(), guard)).rejects.toThrow(
    "RESULT_UNKNOWN_REFRESH_REQUIRED",
  );
  expect(f.send).toHaveBeenCalledTimes(1);
  f.send.mockReset().mockResolvedValue(remoteCompleted());
  await expect(
    f.client.workspaceGitToolsExecute("w", { kind: "unstage", paths: ["safe.txt"] }, guard),
  ).rejects.toThrow("INVALID_RESPONSE");
  expect(f.send).toHaveBeenCalledTimes(1);
});
