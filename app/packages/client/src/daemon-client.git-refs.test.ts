import { expect, test, vi } from "vitest";
import { DaemonClient } from "./daemon-client.js";
const oid = "a".repeat(40),
  token = "c".repeat(64);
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
const page = {
  workspaceId: "w",
  base: { ref: "HEAD", oid },
  coverage: "heads-remotes-tags",
  totalCount: 0,
  rows: [],
  refsToken: token,
};
const log = {
  workspaceId: "w",
  ref: "HEAD",
  resolvedOid: oid,
  entries: [],
  coverage: "complete",
  totalObserved: 0,
  reflogToken: token,
};
const set = {
  kind: "branchTrackingSet" as const,
  branch: "refs/heads/main",
  branchOid: oid,
  upstream: "refs/remotes/origin/main",
  upstreamOid: oid,
  refsToken: token,
};
const guard = { expectedHead: oid, expectedState: token };
function fixture(features: Record<string, boolean>) {
  const client = Object.create(DaemonClient.prototype) as DaemonClient;
  const send = vi.fn();
  Object.assign(client, {
    lastServerInfoMessage: { features },
    sendNamespacedCorrelatedSessionRequest: send,
  });
  return { client, send };
}
test("local refs families require independent support and never send unsupported requests", async () => {
  const f = fixture({ gitTools: true });
  await expect(f.client.workspaceGitToolsRefsDetails("w")).rejects.toThrow("HOST_UPDATE_REQUIRED");
  await expect(f.client.workspaceGitToolsReflogDetails("w")).rejects.toThrow(
    "HOST_UPDATE_REQUIRED",
  );
  await expect(f.client.workspaceGitToolsExecute("w", set, guard)).rejects.toThrow(
    "HOST_UPDATE_REQUIRED",
  );
  expect(f.send).not.toHaveBeenCalled();
});
test("refs-only support forwards exact base and refuses another result basis/scope", async () => {
  const f = fixture({ gitTools: true, gitToolsRefsDetails: true });
  f.send.mockResolvedValueOnce({ workspaceId: "w", result: page });
  expect(
    await f.client.workspaceGitToolsRefsDetails("w", { base: "HEAD", limit: 2, cursor: "opaque" }),
  ).toEqual(page);
  expect(f.send).toHaveBeenLastCalledWith({
    message: {
      type: "git.tools.read.request",
      workspaceId: "w",
      query: { base: "HEAD", limit: 2, cursor: "opaque", kind: "refsDetails" },
    },
  });
  for (const result of [
    { ...page, workspaceId: "other" },
    { ...page, base: { ref: "other", oid } },
    { ...page, base: { ref: "HEAD", oid: null } },
  ]) {
    f.send.mockResolvedValueOnce({ workspaceId: "w", result });
    await expect(f.client.workspaceGitToolsRefsDetails("w", { base: "HEAD" })).rejects.toThrow(
      "INVALID_RESPONSE",
    );
  }
  await expect(f.client.workspaceGitToolsReflogDetails("w")).rejects.toThrow(
    "HOST_UPDATE_REQUIRED",
  );
});
test("reflog resolves default HEAD and rejects mismatched refs without inventing offsets", async () => {
  const f = fixture({ gitTools: true, gitToolsReflogDetails: true });
  f.send.mockResolvedValueOnce({ workspaceId: "w", result: log });
  expect(await f.client.workspaceGitToolsReflogDetails("w")).toEqual(log);
  f.send.mockResolvedValueOnce({ workspaceId: "w", result: { ...log, ref: "refs/heads/other" } });
  await expect(f.client.workspaceGitToolsReflogDetails("w")).rejects.toThrow("INVALID_RESPONSE");
  await expect(f.client.workspaceGitToolsReflogDetails("w", { ref: "HEAD@{0}" })).rejects.toThrow(
    "INVALID_REQUEST",
  );
  expect(f.send).toHaveBeenCalledTimes(2);
});
test("tracking-only support forwards object/config/outer guards with no implicit read or network action", async () => {
  const f = fixture({ gitTools: true, gitToolsBranchTracking: true });
  f.send.mockResolvedValueOnce({ workspaceId: "w", snapshot, outcome: "completed" });
  expect(await f.client.workspaceGitToolsExecute("w", set, guard)).toEqual({
    snapshot,
    outcome: "completed",
  });
  expect(f.send).toHaveBeenLastCalledWith({
    message: { type: "git.tools.execute.request", workspaceId: "w", operation: set, ...guard },
  });
  expect(f.send).toHaveBeenCalledOnce();
  await expect(
    f.client.workspaceGitToolsExecute("w", { ...set, refsToken: "" }, guard),
  ).rejects.toThrow("INVALID_REQUEST");
});
test("tracking changed HEAD/conflicts or unknown delivery rejects without automatic retry", async () => {
  for (const response of [
    { workspaceId: "w", snapshot: { ...snapshot, head: "b".repeat(40) }, outcome: "completed" },
    { workspaceId: "w", snapshot, outcome: "conflicts" },
  ]) {
    const f = fixture({ gitTools: true, gitToolsBranchTracking: true });
    f.send.mockResolvedValueOnce(response);
    await expect(f.client.workspaceGitToolsExecute("w", set, guard)).rejects.toThrow(
      "INVALID_RESPONSE",
    );
    expect(f.send).toHaveBeenCalledOnce();
  }
  const lost = fixture({ gitTools: true, gitToolsBranchTracking: true });
  lost.send.mockRejectedValueOnce(new Error("RPC_TIMEOUT_UNKNOWN_OUTCOME"));
  await expect(lost.client.workspaceGitToolsExecute("w", set, guard)).rejects.toThrow(
    "UNKNOWN_OUTCOME",
  );
  expect(lost.send).toHaveBeenCalledOnce();
});
