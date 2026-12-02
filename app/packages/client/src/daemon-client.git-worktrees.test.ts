import { expect, test, vi } from "vitest";
import { DaemonClient } from "./daemon-client.js";

const oid = "a".repeat(40);
const token = "b".repeat(64);
const guard = { expectedHead: oid, expectedState: token };
const lock = { kind: "worktreeLock" as const, worktreeId: "opaque-target", worktreesToken: token };
const page = {
  workspaceId: "w",
  coverage: "registered-and-admitted",
  omittedExternal: true,
  totalCount: 0,
  rows: [],
  worktreesToken: token,
};
const snapshot = {
  workspaceId: "w",
  head: oid,
  branch: "main",
  stateToken: token,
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
function fixture(features: Record<string, boolean>) {
  const client = Object.create(DaemonClient.prototype) as DaemonClient;
  const send = vi.fn();
  Object.assign(client, {
    lastServerInfoMessage: { features },
    sendNamespacedCorrelatedSessionRequest: send,
  });
  return { client, send };
}

test("worktree reads and locks each require independent host support without speculative dispatch", async () => {
  const old = fixture({ gitTools: true });
  await expect(old.client.workspaceGitToolsWorktreesDetails("w")).rejects.toThrow(
    "HOST_UPDATE_REQUIRED",
  );
  await expect(old.client.workspaceGitToolsExecute("w", lock, guard)).rejects.toThrow(
    "HOST_UPDATE_REQUIRED",
  );
  expect(old.send).not.toHaveBeenCalled();
  const reads = fixture({ gitTools: true, gitToolsWorktreesDetails: true });
  await expect(reads.client.workspaceGitToolsExecute("w", lock, guard)).rejects.toThrow(
    "HOST_UPDATE_REQUIRED",
  );
  expect(reads.send).not.toHaveBeenCalled();
  const locks = fixture({ gitTools: true, gitToolsWorktreeLocks: true });
  await expect(locks.client.workspaceGitToolsWorktreesDetails("w")).rejects.toThrow(
    "HOST_UPDATE_REQUIRED",
  );
  expect(locks.send).not.toHaveBeenCalled();
});

test("worktree read forwards exact paging and rejects invalid input before dispatch", async () => {
  const f = fixture({ gitTools: true, gitToolsWorktreesDetails: true });
  f.send.mockResolvedValueOnce({ workspaceId: "w", result: page });
  expect(
    await f.client.workspaceGitToolsWorktreesDetails("w", { limit: 2, cursor: "cursor" }),
  ).toEqual(page);
  expect(f.send).toHaveBeenLastCalledWith({
    message: {
      type: "git.tools.read.request",
      workspaceId: "w",
      query: { limit: 2, cursor: "cursor", kind: "worktreesDetails" },
    },
  });
  await expect(f.client.workspaceGitToolsWorktreesDetails("w", { limit: 101 })).rejects.toThrow(
    "INVALID_REQUEST",
  );
  await expect(f.client.workspaceGitToolsWorktreesDetails("w", { cursor: "" })).rejects.toThrow(
    "INVALID_REQUEST",
  );
  expect(f.send).toHaveBeenCalledOnce();
});

test("read refuses wrong envelope/inner scope and private or contradictory page facts", async () => {
  const f = fixture({ gitTools: true, gitToolsWorktreesDetails: true });
  for (const response of [
    { workspaceId: "other", result: page },
    { workspaceId: "w", result: { ...page, workspaceId: "other" } },
    { workspaceId: "w", result: { ...page, coverage: "all-worktrees" } },
    { workspaceId: "w", result: { ...page, externalPaths: ["/unapproved"] } },
  ]) {
    f.send.mockResolvedValueOnce(response);
    await expect(f.client.workspaceGitToolsWorktreesDetails("w")).rejects.toThrow(
      "INVALID_RESPONSE",
    );
  }
  expect(f.send).toHaveBeenCalledTimes(4);
});

test("lock and confirmed unlock preserve exact target token and outer guards without implicit discovery", async () => {
  const f = fixture({ gitTools: true, gitToolsWorktreeLocks: true });
  for (const operation of [
    lock,
    { ...lock, kind: "worktreeUnlock" as const, confirm: true as const },
  ]) {
    f.send.mockResolvedValueOnce({ workspaceId: "w", snapshot, outcome: "completed" });
    expect(await f.client.workspaceGitToolsExecute("w", operation, guard)).toEqual({
      snapshot,
      outcome: "completed",
    });
    expect(f.send).toHaveBeenLastCalledWith({
      message: { type: "git.tools.execute.request", workspaceId: "w", operation, ...guard },
    });
  }
  await expect(
    f.client.workspaceGitToolsExecute("w", { ...lock, worktreesToken: "" }, guard),
  ).rejects.toThrow("INVALID_REQUEST");
  await expect(
    f.client.workspaceGitToolsExecute("w", lock, { ...guard, expectedState: "" }),
  ).rejects.toThrow("INVALID_REQUEST");
  expect(f.send).toHaveBeenCalledTimes(2);
});

test("lock rejects changed HEAD, cross-workspace or conflicting effects and never retries unknown outcomes", async () => {
  for (const response of [
    { workspaceId: "other", snapshot, outcome: "completed" },
    { workspaceId: "w", snapshot: { ...snapshot, workspaceId: "other" }, outcome: "completed" },
    { workspaceId: "w", snapshot: { ...snapshot, head: "b".repeat(40) }, outcome: "completed" },
    { workspaceId: "w", snapshot, outcome: "conflicts" },
  ]) {
    const f = fixture({ gitTools: true, gitToolsWorktreeLocks: true });
    f.send.mockResolvedValueOnce(response);
    await expect(f.client.workspaceGitToolsExecute("w", lock, guard)).rejects.toThrow(
      "INVALID_RESPONSE",
    );
    expect(f.send).toHaveBeenCalledOnce();
  }
  const lost = fixture({ gitTools: true, gitToolsWorktreeLocks: true });
  lost.send.mockRejectedValueOnce(new Error("RPC_TIMEOUT_UNKNOWN_OUTCOME"));
  await expect(lost.client.workspaceGitToolsExecute("w", lock, guard)).rejects.toThrow(
    "UNKNOWN_OUTCOME",
  );
  expect(lost.send).toHaveBeenCalledOnce();
});
