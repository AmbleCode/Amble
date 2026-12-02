import { expect, test, vi } from "vitest";
import { DaemonClient } from "./daemon-client.js";

const oid = "a".repeat(40),
  target = "b".repeat(40),
  token = "opaque-selection";
const guard = { expectedHead: oid, expectedState: "c".repeat(64) };
const operation = {
  kind: "submoduleCheckout" as const,
  moduleId: "selected",
  modulesToken: token,
  target: "recorded" as const,
  targetOid: target,
  confirm: true as const,
};
const row = {
  moduleId: "selected",
  path: "dep",
  name: "dep",
  recordedOid: target,
  index: [{ stage: 0, mode: "160000", oid: target }],
  indexConflicted: false,
  checkout: "present",
  currentOid: target,
  dirty: false,
  configuredBranch: ".",
  updateMode: "checkout",
};
const page = {
  workspaceId: "w",
  rows: [row],
  totalCount: 2,
  modulesToken: "fresh-after-effect",
  coverage: "parent-recorded",
  nextCursor: "another-page",
};
const snapshot = {
  workspaceId: "w",
  head: oid,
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
const completed = () => ({ workspaceId: "w", snapshot, outcome: "completed", submodules: page });
function fixture(
  features: Record<string, boolean> = {
    gitTools: true,
    gitToolsSubmodulesDetails: true,
    gitToolsSubmoduleCheckout: true,
  },
) {
  const client = Object.create(DaemonClient.prototype) as DaemonClient;
  const send = vi.fn();
  Object.assign(client, {
    lastServerInfoMessage: { features },
    sendNamespacedCorrelatedSessionRequest: send,
  });
  return { client, send };
}

test("submodule reads and local checkout retain independent optional gates before any dispatch", async () => {
  const capabilities: Record<string, boolean>[] = [
    {},
    { gitTools: true },
    { gitTools: true, gitToolsSubmoduleCheckout: true },
  ];
  for (const features of capabilities) {
    const f = fixture(features);
    await expect(f.client.workspaceGitToolsSubmodulesDetails("w")).rejects.toThrow(
      "HOST_UPDATE_REQUIRED",
    );
    expect(f.send).not.toHaveBeenCalled();
  }
  const readOnly = fixture({ gitTools: true, gitToolsSubmodulesDetails: true });
  await expect(readOnly.client.workspaceGitToolsExecute("w", operation, guard)).rejects.toThrow(
    "HOST_UPDATE_REQUIRED",
  );
  expect(readOnly.send).not.toHaveBeenCalled();
});

test("read forwards exact cursor and rejects invalid input before send", async () => {
  const f = fixture();
  f.send.mockResolvedValueOnce({ workspaceId: "w", result: page });
  expect(
    await f.client.workspaceGitToolsSubmodulesDetails("w", { limit: 2, cursor: "selected-page" }),
  ).toEqual(page);
  expect(f.send).toHaveBeenLastCalledWith({
    message: {
      type: "git.tools.read.request",
      workspaceId: "w",
      query: { limit: 2, cursor: "selected-page", kind: "submodulesDetails" },
    },
  });
  await expect(f.client.workspaceGitToolsSubmodulesDetails("w", { limit: 101 })).rejects.toThrow(
    "INVALID_REQUEST",
  );
  await expect(f.client.workspaceGitToolsSubmodulesDetails("w", { cursor: "" })).rejects.toThrow(
    "INVALID_REQUEST",
  );
  expect(f.send).toHaveBeenCalledOnce();
});

test("read refuses wrong outer or inner workspace and malformed child observations", async () => {
  const f = fixture();
  for (const response of [
    { workspaceId: "other", result: page },
    { workspaceId: "w", result: { ...page, workspaceId: "other" } },
    { workspaceId: "w", result: { ...page, rows: [{ ...row, url: "private" }] } },
    { workspaceId: "w", result: { ...page, rows: [{ ...row, checkout: "absent" }] } },
    { workspaceId: "w", result: { ...page, rows: [{ ...row, indexConflicted: true }] } },
  ]) {
    f.send.mockResolvedValueOnce(response);
    await expect(f.client.workspaceGitToolsSubmodulesDetails("w")).rejects.toThrow(
      "INVALID_RESPONSE",
    );
  }
  expect(f.send).toHaveBeenCalledTimes(5);
});

test("read rejects definitionless branch and update settings while retaining valid null configuration", async () => {
  const absent = { ...row, name: null, configuredBranch: null, updateMode: null };
  for (const changed of [
    { ...absent, configuredBranch: "." },
    { ...absent, updateMode: "checkout" },
  ]) {
    const f = fixture();
    f.send.mockResolvedValueOnce({ workspaceId: "w", result: { ...page, rows: [changed] } });
    await expect(f.client.workspaceGitToolsSubmodulesDetails("w")).rejects.toThrow(
      "INVALID_RESPONSE",
    );
    expect(f.send).toHaveBeenCalledOnce();
  }
  for (const valid of [absent, { ...row, configuredBranch: null, updateMode: null }]) {
    const f = fixture();
    const result = { ...page, rows: [valid] };
    f.send.mockResolvedValueOnce({ workspaceId: "w", result });
    expect(await f.client.workspaceGitToolsSubmodulesDetails("w")).toEqual(result);
    expect(f.send).toHaveBeenCalledOnce();
  }
});

test("checkout forwards exact retained selection and returns the authoritative selected post-effect page", async () => {
  const f = fixture();
  for (const selected of [operation, { ...operation, target: "index" as const }]) {
    f.send.mockResolvedValueOnce(completed());
    expect(await f.client.workspaceGitToolsExecute("w", selected, guard)).toEqual({
      snapshot,
      outcome: "completed",
      submodules: page,
    });
    expect(f.send).toHaveBeenLastCalledWith({
      message: {
        type: "git.tools.execute.request",
        workspaceId: "w",
        operation: selected,
        ...guard,
      },
    });
  }
  await expect(
    f.client.workspaceGitToolsExecute("w", { ...operation, modulesToken: "" }, guard),
  ).rejects.toThrow("INVALID_REQUEST");
  await expect(
    f.client.workspaceGitToolsExecute("w", operation, { ...guard, expectedState: "" }),
  ).rejects.toThrow("INVALID_REQUEST");
  expect(f.send).toHaveBeenCalledTimes(2);
});

test("checkout refuses missing, wrong-target or contradictory projection without a second mutation", async () => {
  for (const response of [
    { ...completed(), submodules: undefined },
    { ...completed(), outcome: "conflicts" },
    { ...completed(), snapshot: { ...snapshot, head: target } },
    { ...completed(), submodules: { ...page, workspaceId: "other" } },
    { ...completed(), submodules: { ...page, rows: [] } },
    ...[
      { ...row, moduleId: "another" },
      { ...row, currentOid: oid },
      { ...row, dirty: true },
      { ...row, recordedOid: oid },
      { ...row, checkout: "unavailable", currentOid: null, dirty: null },
    ].map((changed) =>
      Object.assign(completed(), { submodules: Object.assign({}, page, { rows: [changed] }) }),
    ),
  ]) {
    const f = fixture();
    f.send.mockResolvedValueOnce(response);
    await expect(f.client.workspaceGitToolsExecute("w", operation, guard)).rejects.toThrow(
      "INVALID_RESPONSE",
    );
    expect(f.send).toHaveBeenCalledOnce();
  }
  const index = fixture();
  index.send.mockResolvedValueOnce({
    ...completed(),
    submodules: { ...page, rows: [{ ...row, index: [{ stage: 0, mode: "100644", oid: target }] }] },
  });
  await expect(
    index.client.workspaceGitToolsExecute("w", { ...operation, target: "index" }, guard),
  ).rejects.toThrow("INVALID_RESPONSE");
  expect(index.send).toHaveBeenCalledOnce();
});

test("legacy effects cannot adopt injected submodule projections and unknown checkout outcomes never retry", async () => {
  const legacy = fixture();
  legacy.send.mockResolvedValueOnce(completed());
  await expect(
    legacy.client.workspaceGitToolsExecute("w", { kind: "stage", paths: ["file"] }, guard),
  ).rejects.toThrow("INVALID_RESPONSE");
  expect(legacy.send).toHaveBeenCalledOnce();
  const unknown = fixture();
  unknown.send.mockRejectedValueOnce(new Error("RPC_TIMEOUT_UNKNOWN_OUTCOME"));
  await expect(unknown.client.workspaceGitToolsExecute("w", operation, guard)).rejects.toThrow(
    "UNKNOWN_OUTCOME",
  );
  expect(unknown.send).toHaveBeenCalledOnce();
});
