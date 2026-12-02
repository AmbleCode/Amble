import { expect, test, vi } from "vitest";
import { DaemonClient } from "./daemon-client.js";
import type {
  GitToolsSnapshot,
  GitToolsStashDetails,
  GitToolsStashFileDiff,
  GitToolsStashRecoveryCandidates,
} from "@getpaseo/protocol/git-tools";

const oid = "a".repeat(40),
  baseOid = "b".repeat(40),
  indexOid = "c".repeat(40);
const snapshot: GitToolsSnapshot = {
  workspaceId: "w",
  head: baseOid,
  branch: "main",
  stateToken: "d".repeat(64),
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
const guard = { expectedHead: snapshot.head, expectedState: snapshot.stateToken };
const operation = {
  kind: "stashRecover" as const,
  candidateId: "candidate",
  scanToken: "opaque",
  confirm: true as const,
};
const details: GitToolsStashDetails = {
  workspaceId: "w",
  oid,
  membership: { kind: "absent" },
  subject: null,
  createdAt: null,
  classification: "stash-shaped-candidate",
  parents: { baseOid, indexOid, workingOid: oid, untrackedOid: null },
  components: [
    {
      side: "index",
      presence: "present",
      basis: { fromOid: baseOid, toOid: indexOid, comparison: "parent" },
      files: [],
    },
    {
      side: "working",
      presence: "present",
      basis: { fromOid: indexOid, toOid: oid, comparison: "parent" },
      files: [],
    },
    {
      side: "untracked",
      presence: "absent",
      basis: { fromOid: null, toOid: null, comparison: "root" },
      files: [],
    },
  ],
};
const diff: GitToolsStashFileDiff = {
  workspaceId: "w",
  oid,
  side: "working",
  path: "safe.ts",
  basis: { fromOid: indexOid, toOid: oid, comparison: "parent" },
  text: "",
  file: null,
  binary: null,
};
const page: GitToolsStashRecoveryCandidates = {
  workspaceId: "w",
  entries: [],
  scanToken: "opaque",
  expiresAtMs: 1791507000000,
  coverage: "partial",
  stoppedBy: "time-limit",
  scannedCount: 7,
};
function fixture(features: Record<string, boolean>) {
  const client = Object.create(DaemonClient.prototype) as DaemonClient;
  const send = vi.fn();
  Object.assign(client, {
    lastServerInfoMessage: { features },
    sendNamespacedCorrelatedSessionRequest: send,
  });
  return { client, send };
}
const enabled = {
  gitTools: true,
  gitToolsStashDetails: true,
  gitToolsStashRecoveryCandidates: true,
  gitToolsStashRecovery: true,
};
const recovered = () => ({
  workspaceId: "w",
  snapshot: { ...snapshot, stashes: [{ index: 3, oid, subject: "Real" }] },
  outcome: "completed",
  stashRecovery: { oid, membership: { kind: "listed", index: 3 }, effect: "stored" },
});

test("absent or false family flags deny before transport even when generic Git is supported", async () => {
  const peers: Record<string, boolean>[] = [
    {},
    { gitTools: true },
    { ...enabled, gitTools: false },
    {
      gitTools: true,
      gitToolsStashDetails: false,
      gitToolsStashRecoveryCandidates: false,
      gitToolsStashRecovery: false,
    },
  ];
  for (const features of peers) {
    const f = fixture(features);
    await expect(f.client.workspaceGitToolsStashDetails("w", { oid })).rejects.toThrow(
      "HOST_UPDATE_REQUIRED",
    );
    await expect(
      f.client.workspaceGitToolsStashFileDiff("w", { oid, side: "working", path: "safe.ts" }),
    ).rejects.toThrow("HOST_UPDATE_REQUIRED");
    await expect(f.client.workspaceGitToolsStashRecoveryCandidates("w")).rejects.toThrow(
      "HOST_UPDATE_REQUIRED",
    );
    await expect(f.client.workspaceGitToolsExecute("w", operation, guard)).rejects.toThrow(
      "HOST_UPDATE_REQUIRED",
    );
    expect(f.send).not.toHaveBeenCalled();
  }
});

test("independent read gates forward exact immutable identity and do not grant scan or effects", async () => {
  const f = fixture({ gitTools: true, gitToolsStashDetails: true });
  f.send.mockResolvedValueOnce({ workspaceId: "w", result: details });
  expect(await f.client.workspaceGitToolsStashDetails("w", { oid })).toEqual(details);
  expect(f.send).toHaveBeenLastCalledWith({
    message: {
      type: "git.tools.read.request",
      workspaceId: "w",
      query: { oid, kind: "stashDetails" },
    },
  });
  f.send.mockResolvedValueOnce({ workspaceId: "w", result: diff });
  expect(
    await f.client.workspaceGitToolsStashFileDiff("w", { oid, side: "working", path: "safe.ts" }),
  ).toEqual(diff);
  await expect(f.client.workspaceGitToolsStashRecoveryCandidates("w")).rejects.toThrow(
    "HOST_UPDATE_REQUIRED",
  );
  await expect(f.client.workspaceGitToolsExecute("w", operation, guard)).rejects.toThrow(
    "HOST_UPDATE_REQUIRED",
  );
  expect(f.send).toHaveBeenCalledTimes(2);
});

test("scan-only peers preserve opaque cursor and truthful partial coverage", async () => {
  const f = fixture({ gitTools: true, gitToolsStashRecoveryCandidates: true });
  f.send.mockResolvedValueOnce({ workspaceId: "w", result: page });
  expect(
    await f.client.workspaceGitToolsStashRecoveryCandidates("w", {
      limit: 2,
      cursor: "source-cursor",
    }),
  ).toEqual(page);
  expect(f.send).toHaveBeenLastCalledWith({
    message: {
      type: "git.tools.read.request",
      workspaceId: "w",
      query: { limit: 2, cursor: "source-cursor", kind: "stashRecoveryCandidates" },
    },
  });
  await expect(f.client.workspaceGitToolsStashDetails("w", { oid })).rejects.toThrow(
    "HOST_UPDATE_REQUIRED",
  );
  await expect(f.client.workspaceGitToolsExecute("w", operation, guard)).rejects.toThrow(
    "HOST_UPDATE_REQUIRED",
  );
  expect(f.send).toHaveBeenCalledOnce();
});

test("invalid stash queries refuse extra effect fields and traversal before transport", async () => {
  const f = fixture(enabled);
  await expect(
    f.client.workspaceGitToolsStashFileDiff("w", { oid, side: "working", path: "../secret" }),
  ).rejects.toThrow("INVALID_REQUEST");
  await expect(
    f.client.workspaceGitToolsStashRecoveryCandidates("w", { limit: 101 }),
  ).rejects.toThrow("INVALID_REQUEST");
  await expect(
    f.client.workspaceGitToolsStashDetails("w", { oid, restoreIndex: true } as never),
  ).rejects.toThrow("INVALID_REQUEST");
  await expect(
    f.client.workspaceGitToolsExecute("w", { ...operation, confirm: false } as never, guard),
  ).rejects.toThrow("INVALID_REQUEST");
  expect(f.send).not.toHaveBeenCalled();
});

test("responses are fenced by envelope and result workspace plus selected object and component", async () => {
  for (const response of [
    { workspaceId: "other", result: details },
    { workspaceId: "w", result: { ...details, workspaceId: "other" } },
    {
      workspaceId: "w",
      result: { ...details, oid: baseOid, parents: { ...details.parents, workingOid: baseOid } },
    },
  ]) {
    const f = fixture(enabled);
    f.send.mockResolvedValueOnce(response);
    await expect(f.client.workspaceGitToolsStashDetails("w", { oid })).rejects.toThrow(
      "INVALID_RESPONSE",
    );
  }
  for (const result of [
    { ...diff, basis: { ...diff.basis, toOid: baseOid } },
    { ...diff, oid: baseOid },
    { ...diff, side: "index" },
    { ...diff, path: "wrong.ts" },
    {
      ...diff,
      file: {
        path: "wrong.ts",
        isNew: false,
        isDeleted: false,
        additions: 0,
        deletions: 0,
        hunks: [],
      },
    },
  ]) {
    const f = fixture(enabled);
    f.send.mockResolvedValueOnce({ workspaceId: "w", result });
    await expect(
      f.client.workspaceGitToolsStashFileDiff("w", { oid, side: "working", path: "safe.ts" }),
    ).rejects.toThrow("INVALID_RESPONSE");
  }
});

test("malformed scan completion and component bases never become valid read results", async () => {
  const f = fixture(enabled);
  f.send.mockResolvedValueOnce({ workspaceId: "w", result: { ...page, coverage: "complete" } });
  await expect(f.client.workspaceGitToolsStashRecoveryCandidates("w")).rejects.toThrow(
    "INVALID_RESPONSE",
  );
  f.send.mockResolvedValueOnce({
    workspaceId: "w",
    result: { ...details, components: details.components.slice(0, 2) },
  });
  await expect(f.client.workspaceGitToolsStashDetails("w", { oid })).rejects.toThrow(
    "INVALID_RESPONSE",
  );
  expect(f.send).toHaveBeenCalledTimes(2);
});

test("recovery-only peers return explicit ref effect and identity without an implicit apply", async () => {
  const f = fixture({ gitTools: true, gitToolsStashRecovery: true });
  const response = recovered();
  f.send.mockResolvedValueOnce(response);
  expect(await f.client.workspaceGitToolsExecute("w", operation, guard)).toEqual({
    snapshot: response.snapshot,
    outcome: "completed",
    stashRecovery: response.stashRecovery,
  });
  expect(f.send).toHaveBeenLastCalledWith({
    message: { type: "git.tools.execute.request", workspaceId: "w", operation, ...guard },
  });
  expect(f.send).toHaveBeenCalledOnce();
});

test("missing or inconsistent recovery projection rejects instead of assuming stash index zero", async () => {
  const actual = recovered();
  for (const response of [
    { ...actual, stashRecovery: undefined },
    { ...actual, outcome: "conflicts" },
    { ...actual, snapshot: { ...actual.snapshot, head: oid } },
    {
      ...actual,
      stashRecovery: { ...actual.stashRecovery, membership: { kind: "listed", index: 0 } },
    },
    { ...actual, stashRecovery: { ...actual.stashRecovery, membership: { kind: "absent" } } },
    { ...actual, workspaceId: "other" },
  ]) {
    const f = fixture(enabled);
    f.send.mockResolvedValueOnce(response);
    await expect(f.client.workspaceGitToolsExecute("w", operation, guard)).rejects.toThrow(
      "INVALID_RESPONSE",
    );
    expect(f.send).toHaveBeenCalledOnce();
  }
});

test("ambiguous recovery membership retains exact observed indices and an unknown response is never retried", async () => {
  const actual = recovered(),
    f = fixture(enabled);
  const response = {
    ...actual,
    snapshot: {
      ...actual.snapshot,
      stashes: [
        { index: 3, oid, subject: "Real" },
        { index: 8, oid, subject: "Real" },
      ],
    },
    stashRecovery: {
      oid,
      membership: { kind: "ambiguous", indices: [3, 8] },
      effect: "already-listed",
    },
  };
  f.send.mockResolvedValueOnce(response);
  expect((await f.client.workspaceGitToolsExecute("w", operation, guard)).stashRecovery).toEqual(
    response.stashRecovery,
  );
  const lost = fixture(enabled);
  lost.send.mockRejectedValueOnce(new Error("RPC_TIMEOUT_UNKNOWN_OUTCOME"));
  await expect(lost.client.workspaceGitToolsExecute("w", operation, guard)).rejects.toThrow(
    "RPC_TIMEOUT_UNKNOWN_OUTCOME",
  );
  expect(lost.send).toHaveBeenCalledOnce();
});

test("existing stash actions still work without any new capability", async () => {
  const f = fixture({ gitTools: true });
  f.send.mockResolvedValueOnce({ workspaceId: "w", snapshot, outcome: "completed" });
  expect(
    await f.client.workspaceGitToolsExecute("w", { kind: "stashApply", index: 4, oid }, guard),
  ).toEqual({ snapshot, outcome: "completed" });
  expect(f.send).toHaveBeenCalledOnce();
});

test("the legacy working diff refuses a different stash-result family with matching path and side", async () => {
  const f = fixture(enabled);
  f.send.mockResolvedValueOnce({ workspaceId: "w", result: diff });
  await expect(
    f.client.workspaceGitToolsDiff("w", { path: "safe.ts", side: "working" }),
  ).rejects.toThrow("INVALID_RESPONSE");
  expect(f.send).toHaveBeenCalledOnce();
});
