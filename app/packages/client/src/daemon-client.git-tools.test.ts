import { expect, test, vi } from "vitest";
import { DaemonClient } from "./daemon-client.js";
import type { GitToolsSnapshot } from "@getpaseo/protocol/git-tools";

const snapshot: GitToolsSnapshot = {
  workspaceId: "w",
  head: "a".repeat(40),
  branch: "main",
  stateToken: "b".repeat(64),
  stagedCount: 0,
  files: [],
  branches: [],
  stashes: [],
  tags: [],
  remotes: [],
  history: [],
  reflog: [],
  inProgress: null,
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

test("replay plans and execution are independent gates, no old-host or unqualified runtime send", async () => {
  const f = fixture({ gitTools: true, gitToolsReplayPlans: true });
  const state = {
    workspaceId: "w",
    managed: false,
    phase: "none",
    operation: null,
    head: null,
    allowedActions: [],
    blockedActions: [],
    runtime: { available: false, kind: "unavailable" },
    savedPlans: [],
    retention: { maxPlans: 32, maxJournalBytes: 1048576, clearRequired: true },
  };
  f.send.mockResolvedValueOnce({ workspaceId: "w", result: state });
  expect(await f.client.workspaceGitToolsReplayInspect("w")).toEqual(state);
  await expect(
    f.client.workspaceGitToolsExecute(
      "w",
      { kind: "replayStart", planId: "p", revision: "a".repeat(64), confirm: true },
      { expectedHead: null, expectedState: "b".repeat(64) },
    ),
  ).rejects.toThrow("HOST_UPDATE_REQUIRED");
  await expect(f.client.workspaceGitToolsConflictVersions("w", { path: "a.txt" })).rejects.toThrow(
    "HOST_UPDATE_REQUIRED",
  );
  expect(f.send).toHaveBeenCalledTimes(1);
});
test("older peer lacks feature: new methods deny without sending; existing API remains", async () => {
  const { client, send } = fixture({});
  await expect(client.workspaceGitToolsSnapshot("w")).rejects.toThrow(
    "GIT_TOOLS_HOST_UPDATE_REQUIRED",
  );
  await expect(client.workspaceGitToolsDiff("w", { path: "a", side: "staged" })).rejects.toThrow(
    "GIT_TOOLS_HOST_UPDATE_REQUIRED",
  );
  await expect(
    client.workspaceGitToolsExecute(
      "w",
      { kind: "commit", summary: "hi" },
      { expectedHead: snapshot.head, expectedState: snapshot.stateToken },
    ),
  ).rejects.toThrow("GIT_TOOLS_HOST_UPDATE_REQUIRED");
  expect(send).not.toHaveBeenCalled();
  expect(typeof client.getCheckoutStatus).toBe("function");
});

test("guarded replay Abort uses Plans recovery when editor runtime is unavailable; absent Plans never grants it", async () => {
  const operation = {
    kind: "replayAbort" as const,
    planId: "p",
    revision: "a".repeat(64),
    operationId: "operation",
    operationRevision: "c".repeat(64),
    confirm: true as const,
  };
  const guard = { expectedHead: snapshot.head, expectedState: snapshot.stateToken };
  const replay = {
    workspaceId: "w",
    managed: true,
    phase: "aborted",
    operation: null,
    head: snapshot.head,
    allowedActions: ["discard"],
    blockedActions: [],
    runtime: { available: false, kind: "unavailable" },
    savedPlans: [],
    retention: { maxPlans: 32, maxJournalBytes: 1048576, clearRequired: true },
  };
  const f = fixture({ gitTools: true, gitToolsReplayPlans: true, gitToolsReplayRuntime: false });
  f.send.mockResolvedValueOnce({ workspaceId: "w", snapshot, outcome: "completed", replay });
  expect(await f.client.workspaceGitToolsExecute("w", operation, guard)).toEqual({
    snapshot,
    outcome: "completed",
    replay,
  });
  expect(f.send).toHaveBeenCalledOnce();
  const deniedFeatures: Record<string, boolean>[] = [
    { gitTools: true, gitToolsReplayRuntime: true },
    { gitTools: true, gitToolsReplayPlans: false, gitToolsReplayRuntime: true },
  ];
  for (const features of deniedFeatures) {
    const denied = fixture(features);
    await expect(denied.client.workspaceGitToolsExecute("w", operation, guard)).rejects.toThrow(
      "HOST_UPDATE_REQUIRED",
    );
    expect(denied.send).not.toHaveBeenCalled();
  }
});
test("scoped SDK forwards exact diff and source pins and checks reply scope", async () => {
  const { client, send } = fixture({ gitTools: true });
  send.mockResolvedValueOnce({ workspaceId: "w", result: snapshot });
  expect(await client.workspaceGitToolsSnapshot("w")).toEqual(snapshot);
  expect(send).toHaveBeenLastCalledWith({
    message: { type: "git.tools.read.request", workspaceId: "w", query: { kind: "snapshot" } },
  });
  const query = { path: "a.txt", side: "working" as const };
  const diff = { workspaceId: "w", ...query, text: "diff", diffToken: "c".repeat(64), hunks: [] };
  send.mockResolvedValueOnce({ workspaceId: "w", result: diff });
  expect(await client.workspaceGitToolsDiff("w", query)).toEqual(diff);
  const operation = { kind: "commit" as const, summary: "Summary", body: "Body", amend: true };
  const guard = { expectedHead: snapshot.head, expectedState: snapshot.stateToken };
  send.mockResolvedValueOnce({ workspaceId: "w", snapshot, outcome: "completed" });
  expect(await client.workspaceGitToolsExecute("w", operation, guard)).toEqual({
    snapshot,
    outcome: "completed",
  });
  expect(send).toHaveBeenLastCalledWith({
    message: { type: "git.tools.execute.request", workspaceId: "w", operation, ...guard },
  });
  send.mockResolvedValueOnce({ workspaceId: "other", result: snapshot });
  await expect(client.workspaceGitToolsSnapshot("w")).rejects.toThrow("GIT_TOOLS_INVALID_RESPONSE");
  send.mockResolvedValueOnce({ workspaceId: "w", result: { ...diff, path: "other" } });
  await expect(client.workspaceGitToolsDiff("w", query)).rejects.toThrow(
    "GIT_TOOLS_INVALID_RESPONSE",
  );
});

test("line and discard support are independent explicit capabilities", async () => {
  const guard = { expectedHead: snapshot.head, expectedState: snapshot.stateToken };
  const selection = { path: "a.txt", lineIds: ["a".repeat(64)], diffToken: "b".repeat(64) };
  const old = fixture({ gitTools: true });
  await expect(
    old.client.workspaceGitToolsExecute("w", { kind: "stageLines", ...selection }, guard),
  ).rejects.toThrow("HOST_UPDATE_REQUIRED");
  await expect(
    old.client.workspaceGitToolsExecute(
      "w",
      { kind: "discardLines", ...selection, confirm: true },
      guard,
    ),
  ).rejects.toThrow("HOST_UPDATE_REQUIRED");
  expect(old.send).not.toHaveBeenCalled();
  const lines = fixture({ gitTools: true, gitToolsLineSelection: true });
  lines.send.mockResolvedValue({ workspaceId: "w", snapshot, outcome: "completed" });
  await lines.client.workspaceGitToolsExecute("w", { kind: "stageLines", ...selection }, guard);
  await expect(
    lines.client.workspaceGitToolsExecute(
      "w",
      { kind: "discardFile", path: selection.path, diffToken: selection.diffToken, confirm: true },
      guard,
    ),
  ).rejects.toThrow("HOST_UPDATE_REQUIRED");
  expect(lines.send).toHaveBeenCalledTimes(1);
});

test("extended repository reads require independent capabilities and validate response kind/path", async () => {
  const old = fixture({ gitTools: true });
  await expect(old.client.workspaceGitToolsHistory("w")).rejects.toThrow("HOST_UPDATE_REQUIRED");
  await expect(old.client.workspaceGitToolsBlame("w", { path: "a.txt" })).rejects.toThrow(
    "HOST_UPDATE_REQUIRED",
  );
  await expect(
    old.client.workspaceGitToolsCompare("w", { base: "main", head: "feature" }),
  ).rejects.toThrow("HOST_UPDATE_REQUIRED");
  expect(old.send).not.toHaveBeenCalled();
  const f = fixture({
    gitTools: true,
    gitToolsHistory: true,
    gitToolsBlame: true,
    gitToolsCompare: true,
  });
  const history = {
    workspaceId: "w",
    resolvedRef: "a".repeat(40),
    entries: [],
    renameFollowing: "followed",
  };
  f.send.mockResolvedValueOnce({ workspaceId: "w", result: history });
  expect(
    await f.client.workspaceGitToolsHistory("w", { path: "a.txt", followRenames: true }),
  ).toEqual(history);
  f.send.mockResolvedValueOnce({ workspaceId: "w", result: snapshot });
  await expect(f.client.workspaceGitToolsHistory("w")).rejects.toThrow("INVALID_RESPONSE");
  f.send.mockResolvedValueOnce({
    workspaceId: "w",
    result: { workspaceId: "w", resolvedRef: "a".repeat(40), path: "foreign.txt", lines: [] },
  });
  await expect(f.client.workspaceGitToolsBlame("w", { path: "a.txt" })).rejects.toThrow(
    "INVALID_RESPONSE",
  );
  const comparison = {
    workspaceId: "w",
    baseOid: "a".repeat(40),
    headOid: "b".repeat(40),
    mergeBaseOid: "a".repeat(40),
    files: [],
  };
  f.send.mockResolvedValueOnce({ workspaceId: "w", result: comparison });
  expect(await f.client.workspaceGitToolsCompare("w", { base: "main", head: "feature" })).toEqual(
    comparison,
  );
  f.send.mockResolvedValueOnce({ workspaceId: "other", result: comparison });
  await expect(
    f.client.workspaceGitToolsCompare("w", { base: "main", head: "feature" }),
  ).rejects.toThrow("INVALID_RESPONSE");
  const wrongFile = {
    path: "foreign.txt",
    isNew: true,
    isDeleted: false,
    additions: 0,
    deletions: 0,
    hunks: [],
  };
  f.send.mockResolvedValueOnce({
    workspaceId: "w",
    result: { ...comparison, path: "a.txt", text: "diff", file: wrongFile },
  });
  await expect(
    f.client.workspaceGitToolsCompareDiff("w", { base: "main", head: "feature", path: "a.txt" }),
  ).rejects.toThrow("INVALID_RESPONSE");
});

test("immutable commit detail capability and selected OID/parent/path are validated", async () => {
  const oid = "a".repeat(40);
  const old = fixture({ gitTools: true, gitToolsHistory: true });
  await expect(old.client.workspaceGitToolsCommitFiles("w", { oid })).rejects.toThrow(
    "HOST_UPDATE_REQUIRED",
  );
  expect(old.send).not.toHaveBeenCalled();
  const f = fixture({ gitTools: true, gitToolsCommitDetails: true });
  const basis = {
    workspaceId: "w",
    oid,
    parents: [],
    parentOid: null,
    parentIndex: null,
    comparison: "root",
  };
  f.send.mockResolvedValueOnce({ workspaceId: "w", result: { ...basis, files: [] } });
  expect(await f.client.workspaceGitToolsCommitFiles("w", { oid })).toEqual({
    ...basis,
    files: [],
  });
  f.send.mockResolvedValueOnce({
    workspaceId: "w",
    result: { ...basis, oid: "b".repeat(40), files: [] },
  });
  await expect(f.client.workspaceGitToolsCommitFiles("w", { oid })).rejects.toThrow(
    "INVALID_RESPONSE",
  );
  f.send.mockResolvedValueOnce({
    workspaceId: "w",
    result: { ...basis, path: "wrong.txt", text: "diff" },
  });
  await expect(
    f.client.workspaceGitToolsCommitFileDiff("w", { oid, path: "a.txt" }),
  ).rejects.toThrow("INVALID_RESPONSE");
});
