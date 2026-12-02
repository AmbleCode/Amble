import { expect, test, vi } from "vitest";
import { DaemonClient } from "./daemon-client.js";
import type { GitToolsOperation } from "@getpaseo/protocol/git-tools";

const oid = "a".repeat(40);
const head = "b".repeat(40);
const guard = { expectedHead: head, expectedState: "c".repeat(64) };
const query = { remote: "origin", action: "tagPublish" as const, ref: "refs/tags/café+one" };
const operation = {
  kind: "tagPublish" as const,
  remote: query.remote,
  ref: query.ref,
  localOid: oid,
  reviewToken: "reviewed-token",
  confirm: true as const,
};
const deletion = {
  kind: "remoteBranchDelete" as const,
  remote: "origin",
  ref: "refs/heads/topic+one",
  remoteOid: oid,
  reviewToken: "reviewed-delete-token",
  confirm: true as const,
};
const preview = () => ({
  workspaceId: "w",
  ...query,
  localOid: oid,
  remoteOid: null,
  reviewToken: "reviewed-token",
  expiresAt: "2026-10-09T09:00:00.000Z",
  eligibility: "ready",
});
const result = () => ({
  workspaceId: "w",
  ...query,
  localOid: oid,
  selectedRemoteOid: null,
  remoteOid: oid,
  effect: "published",
});
const deleted = () => ({
  workspaceId: "w",
  remote: deletion.remote,
  action: deletion.kind,
  ref: deletion.ref,
  localOid: null,
  selectedRemoteOid: oid,
  remoteOid: null,
  effect: "deleted",
});
const snapshot = {
  workspaceId: "w",
  head,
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
const completed = (remotePublication: unknown = result()) => ({
  workspaceId: "w",
  snapshot,
  outcome: "completed",
  remotePublication,
});
function fixture(
  features: Record<string, boolean> = { gitTools: true, gitToolsRemotePublication: true },
) {
  const client = Object.create(DaemonClient.prototype) as DaemonClient;
  const send = vi.fn();
  Object.assign(client, {
    lastServerInfoMessage: { features },
    sendNamespacedCorrelatedSessionRequest: send,
  });
  return { client, send };
}

test("remote publication read and both effects require generic and independent support before dispatch", async () => {
  const capabilities: Record<string, boolean>[] = [
    {},
    { gitTools: true },
    { gitToolsRemotePublication: true },
  ];
  for (const features of capabilities) {
    const f = fixture(features);
    await expect(f.client.workspaceGitToolsRemotePublicationPreview("w", query)).rejects.toThrow(
      "HOST_UPDATE_REQUIRED",
    );
    for (const op of [operation, deletion])
      await expect(f.client.workspaceGitToolsExecute("w", op, guard)).rejects.toThrow(
        "HOST_UPDATE_REQUIRED",
      );
    expect(f.send).not.toHaveBeenCalled();
  }
});

test("tag-only negotiation supports tag preview and publication but denies deletion before dispatch", async () => {
  const f = fixture({
    gitTools: true,
    gitToolsTagPublication: true,
    gitToolsRemotePublication: false,
  });
  f.send.mockResolvedValueOnce({ workspaceId: "w", result: preview() });
  await expect(
    f.client.workspaceGitToolsRemotePublicationPreview("w", query),
  ).resolves.toMatchObject({ action: "tagPublish" });
  f.send.mockResolvedValueOnce(completed());
  await expect(f.client.workspaceGitToolsExecute("w", operation, guard)).resolves.toMatchObject({
    remotePublication: result(),
  });
  f.send.mockClear();
  await expect(f.client.workspaceGitToolsExecute("w", deletion, guard)).rejects.toThrow(
    "HOST_UPDATE_REQUIRED",
  );
  await expect(
    f.client.workspaceGitToolsRemotePublicationPreview("w", {
      action: "remoteBranchDelete",
      remote: "origin",
      ref: deletion.ref,
    }),
  ).rejects.toThrow("HOST_UPDATE_REQUIRED");
  expect(f.send).not.toHaveBeenCalled();
});

test("remote preview sends an exact canonical selection and refuses another source, destination, ref or action", async () => {
  const f = fixture();
  f.send.mockResolvedValueOnce({ workspaceId: "w", result: preview() });
  expect(await f.client.workspaceGitToolsRemotePublicationPreview("w", query)).toEqual(preview());
  expect(f.send).toHaveBeenCalledExactlyOnceWith({
    message: {
      type: "git.tools.read.request",
      workspaceId: "w",
      query: { ...query, kind: "remotePublicationPreview" },
    },
  });
  for (const response of [
    { workspaceId: "other", result: preview() },
    ...[
      { workspaceId: "other" },
      { remote: "other" },
      { ref: "refs/tags/other" },
      { remoteOid: oid },
      { reviewToken: "x".repeat(161) },
      { action: "remoteBranchDelete", ref: "refs/heads/topic", localOid: null, remoteOid: oid },
    ].map((change) => ({ workspaceId: "w", result: Object.assign({}, preview(), change) })),
  ]) {
    const invalid = fixture();
    invalid.send.mockResolvedValue(response);
    await expect(
      invalid.client.workspaceGitToolsRemotePublicationPreview("w", query),
    ).rejects.toThrow("INVALID_RESPONSE");
    expect(invalid.send).toHaveBeenCalledTimes(1);
  }
});

test("remote commands reject invalid namespaces, unreviewed input and missing outer guards without a send", async () => {
  const f = fixture();
  for (const change of [{ ref: "HEAD" }, { remote: "https://host/repo" }, { url: "private" }])
    await expect(
      f.client.workspaceGitToolsRemotePublicationPreview("w", Object.assign({}, query, change)),
    ).rejects.toThrow("INVALID_REQUEST");
  for (const change of [
    { ref: "refs/heads/topic" },
    { localOid: "a".repeat(41) },
    { confirm: false },
    { reviewToken: "" },
    { force: true },
  ])
    await expect(
      f.client.workspaceGitToolsExecute(
        "w",
        Object.assign({}, operation, change) as GitToolsOperation,
        guard,
      ),
    ).rejects.toThrow("INVALID_REQUEST");
  await expect(
    f.client.workspaceGitToolsExecute("w", operation, { ...guard, expectedState: "" }),
  ).rejects.toThrow("INVALID_REQUEST");
  expect(f.send).not.toHaveBeenCalled();
});

test("publish, already-published and delete retain the reviewed object and observed post-effect facts", async () => {
  for (const [op, projection] of [
    [operation, result()],
    [
      operation,
      Object.assign({}, result(), { effect: "already-published", selectedRemoteOid: oid }),
    ],
    [deletion, deleted()],
  ] as const) {
    const f = fixture();
    f.send.mockResolvedValueOnce(completed(projection));
    expect((await f.client.workspaceGitToolsExecute("w", op, guard)).remotePublication).toEqual(
      projection,
    );
    expect(f.send).toHaveBeenCalledExactlyOnceWith({
      message: { type: "git.tools.execute.request", workspaceId: "w", operation: op, ...guard },
    });
  }
});

test("remote effect projection must match selected object, destination, source, same HEAD and completed outcome", async () => {
  const invalidResults = [
    ...[
      { workspaceId: "other" },
      { remote: "other" },
      { ref: "refs/tags/other" },
      { localOid: head, remoteOid: head },
      { selectedRemoteOid: head },
      { reviewToken: "private" },
    ].map((change) => completed(Object.assign({}, result(), change))),
    completed(deleted()),
    completed(null),
    Object.assign({}, completed(), { remotePublication: undefined }),
    Object.assign({}, completed(), { outcome: "conflicts" }),
    Object.assign({}, completed(), { workspaceId: "other" }),
    Object.assign({}, completed(), { snapshot: Object.assign({}, snapshot, { head: oid }) }),
    Object.assign({}, completed(), {
      snapshot: Object.assign({}, snapshot, { workspaceId: "other" }),
    }),
  ];
  for (const response of invalidResults) {
    const f = fixture();
    f.send.mockResolvedValueOnce(response);
    await expect(f.client.workspaceGitToolsExecute("w", operation, guard)).rejects.toThrow(
      "INVALID_RESPONSE",
    );
    expect(f.send).toHaveBeenCalledTimes(1);
  }
  const f = fixture();
  f.send.mockResolvedValueOnce(
    completed(Object.assign({}, deleted(), { selectedRemoteOid: head })),
  );
  await expect(f.client.workspaceGitToolsExecute("w", deletion, guard)).rejects.toThrow(
    "INVALID_RESPONSE",
  );
  expect(f.send).toHaveBeenCalledTimes(1);
});

test("remote result cannot be injected into an unrelated operation", async () => {
  const f = fixture();
  f.send.mockResolvedValue(completed());
  await expect(
    f.client.workspaceGitToolsExecute("w", { kind: "stage", paths: ["safe.txt"] }, guard),
  ).rejects.toThrow("INVALID_RESPONSE");
  expect(f.send).toHaveBeenCalledTimes(1);
});

test("in-flight review and query drafts cannot replace the submitted selection or result comparison", async () => {
  const f = fixture();
  let reply: ((value: unknown) => void) | undefined;
  f.send.mockImplementation(
    () =>
      new Promise((resolve) => {
        reply = resolve;
      }),
  );
  const selected = Object.assign({}, operation);
  const review = Object.assign({}, guard);
  const pending = f.client.workspaceGitToolsExecute("w", selected, review);
  selected.localOid = head;
  selected.ref = "refs/tags/changed";
  review.expectedHead = oid;
  expect(f.send.mock.calls[0][0].message.operation).toEqual(operation);
  reply?.(completed());
  expect((await pending).remotePublication).toEqual(result());
  const selectedQuery = Object.assign({}, query);
  const reading = f.client.workspaceGitToolsRemotePublicationPreview("w", selectedQuery);
  selectedQuery.ref = "refs/tags/changed";
  expect(f.send.mock.calls[1][0].message.query.ref).toBe(query.ref);
  reply?.({ workspaceId: "w", result: preview() });
  expect(await reading).toEqual(preview());
});

test("an unknown publication or deletion result makes exactly one dispatch", async () => {
  for (const op of [operation, deletion]) {
    const f = fixture();
    f.send.mockRejectedValue(new Error("GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED"));
    await expect(f.client.workspaceGitToolsExecute("w", op, guard)).rejects.toThrow(
      "RESULT_UNKNOWN",
    );
    expect(f.send).toHaveBeenCalledTimes(1);
  }
});
