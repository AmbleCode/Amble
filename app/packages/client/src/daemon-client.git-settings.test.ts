import { expect, test, vi } from "vitest";
import { DaemonClient } from "./daemon-client.js";
import type { GitToolsOperation } from "@getpaseo/protocol/git-tools";

const oid = "a".repeat(40);
const guard = { expectedHead: oid, expectedState: "b".repeat(64) };
const operation = {
  kind: "repositorySettingSet" as const,
  settingsToken: "reviewed-token",
  key: "user.name" as const,
  value: "Reviewed Author",
};
const page = () => ({
  workspaceId: "w",
  scope: "repository-local",
  settingsToken: "new-token",
  expiresAt: "2026-10-09T08:00:00.000Z",
  worktreeStatus: "disabled",
  localIncludes: false,
  worktreeIncludes: null,
  rows: ["user.name", "user.email", "core.autocrlf", "core.safecrlf", "init.defaultBranch"].map(
    (key) => ({
      key,
      local:
        key === "user.name" ? { status: "value", value: "Reviewed Author" } : { status: "unset" },
      worktree: null,
    }),
  ),
});
const snapshot = {
  workspaceId: "w",
  head: oid,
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
const completed = () => ({
  workspaceId: "w",
  snapshot,
  outcome: "completed",
  repositorySettings: page(),
});
function fixture(
  features: Record<string, boolean> = {
    gitTools: true,
    gitToolsRepositorySettings: true,
    gitToolsRepositorySettingsWrite: true,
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

test("repository settings require independent read/write gates before dispatch", async () => {
  const capabilities: Record<string, boolean>[] = [
    {},
    { gitTools: true },
    { gitTools: true, gitToolsRepositorySettingsWrite: true },
  ];
  for (const features of capabilities) {
    const f = fixture(features);
    await expect(f.client.workspaceGitToolsRepositorySettings("w")).rejects.toThrow(
      "HOST_UPDATE_REQUIRED",
    );
    expect(f.send).not.toHaveBeenCalled();
  }
  const f = fixture({ gitTools: true, gitToolsRepositorySettings: true });
  await expect(f.client.workspaceGitToolsExecute("w", operation, guard)).rejects.toThrow(
    "HOST_UPDATE_REQUIRED",
  );
  expect(f.send).not.toHaveBeenCalled();
});

test("repository settings read preserves explicit scopes and rejects malformed or cross-source pages", async () => {
  const f = fixture();
  f.send.mockResolvedValueOnce({ workspaceId: "w", result: page() });
  expect(await f.client.workspaceGitToolsRepositorySettings("w")).toEqual(page());
  expect(f.send).toHaveBeenCalledExactlyOnceWith({
    message: {
      type: "git.tools.read.request",
      workspaceId: "w",
      query: { kind: "repositorySettings" },
    },
  });
  for (const response of [
    { workspaceId: "other", result: page() },
    { workspaceId: "w", result: Object.assign({}, page(), { workspaceId: "other" }) },
    { workspaceId: "w", result: Object.assign({}, page(), { worktreeStatus: "enabled" }) },
    { workspaceId: "w", result: Object.assign({}, page(), { rows: page().rows.slice(1) }) },
  ]) {
    const invalid = fixture();
    invalid.send.mockResolvedValue(response);
    await expect(invalid.client.workspaceGitToolsRepositorySettings("w")).rejects.toThrow(
      "INVALID_RESPONSE",
    );
    expect(invalid.send).toHaveBeenCalledTimes(1);
  }
});

test("typed local setting input and outer guards fail before send", async () => {
  const f = fixture();
  for (const value of [
    Object.assign({}, operation, { key: "credential.helper" }),
    Object.assign({}, operation, { key: "core.autocrlf", value: true }),
    Object.assign({}, operation, { scope: "global" }),
    Object.assign({}, operation, { settingsToken: "" }),
  ])
    await expect(
      f.client.workspaceGitToolsExecute("w", value as GitToolsOperation, guard),
    ).rejects.toThrow("INVALID_REQUEST");
  await expect(
    f.client.workspaceGitToolsExecute(
      "w",
      operation,
      Object.assign({}, guard, { expectedState: "" }),
    ),
  ).rejects.toThrow("INVALID_REQUEST");
  expect(f.send).not.toHaveBeenCalled();
});

test("completed local change preserves a separately reported worktree override and supports explicit removal", async () => {
  const f = fixture();
  const result = Object.assign({}, page(), {
    worktreeStatus: "enabled",
    worktreeIncludes: true,
    rows: page().rows.map((row) =>
      Object.assign({}, row, {
        worktree:
          row.key === "user.name"
            ? { status: "value", value: "Worktree Author" }
            : { status: "unset" },
      }),
    ),
  });
  f.send.mockResolvedValueOnce(Object.assign({}, completed(), { repositorySettings: result }));
  expect(
    (await f.client.workspaceGitToolsExecute("w", operation, guard)).repositorySettings,
  ).toEqual(result);
  const removed = Object.assign({}, page(), {
    rows: page().rows.map((row) => Object.assign({}, row, { local: { status: "unset" } })),
  });
  f.send.mockResolvedValueOnce(Object.assign({}, completed(), { repositorySettings: removed }));
  expect(
    (
      await f.client.workspaceGitToolsExecute(
        "w",
        Object.assign({}, operation, { value: null }),
        guard,
      )
    ).repositorySettings,
  ).toEqual(removed);
});

test("completed settings require selected local value, source, same HEAD and usable scope facts", async () => {
  for (const response of [
    Object.assign({}, completed(), { repositorySettings: undefined }),
    Object.assign({}, completed(), { outcome: "conflicts" }),
    Object.assign({}, completed(), {
      snapshot: Object.assign({}, snapshot, { head: "d".repeat(40) }),
    }),
    Object.assign({}, completed(), {
      repositorySettings: Object.assign({}, page(), { workspaceId: "other" }),
    }),
    Object.assign({}, completed(), {
      repositorySettings: Object.assign({}, page(), { worktreeStatus: "unavailable" }),
    }),
    ...[
      { status: "unset" },
      { status: "value", value: "Different" },
      { status: "unavailable", reason: "invalid" },
    ].map((local) =>
      Object.assign({}, completed(), {
        repositorySettings: Object.assign({}, page(), {
          rows: page().rows.map((row) =>
            row.key === "user.name" ? Object.assign({}, row, { local }) : row,
          ),
        }),
      }),
    ),
  ]) {
    const f = fixture();
    f.send.mockResolvedValue(response);
    await expect(f.client.workspaceGitToolsExecute("w", operation, guard)).rejects.toThrow(
      "INVALID_RESPONSE",
    );
    expect(f.send).toHaveBeenCalledTimes(1);
  }
  const unrelated = fixture();
  unrelated.send.mockResolvedValue(completed());
  await expect(
    unrelated.client.workspaceGitToolsExecute("w", { kind: "stage", paths: ["safe.txt"] }, guard),
  ).rejects.toThrow("INVALID_RESPONSE");
});

test("in-flight draft edits cannot change the submitted local setting or its result validation", async () => {
  const f = fixture();
  let reply: ((value: unknown) => void) | undefined;
  f.send.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        reply = resolve;
      }),
  );
  const selected = Object.assign({}, operation);
  const review = Object.assign({}, guard);
  const pending = f.client.workspaceGitToolsExecute("w", selected, review);
  selected.value = "Changed draft";
  review.expectedHead = "e".repeat(40);
  expect(f.send.mock.calls[0][0].message.operation.value).toBe("Reviewed Author");
  expect(reply).toBeDefined();
  reply?.(completed());
  expect((await pending).repositorySettings).toEqual(page());
});

test("unknown setting result never resends", async () => {
  const f = fixture();
  f.send.mockRejectedValue(new Error("GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED"));
  await expect(f.client.workspaceGitToolsExecute("w", operation, guard)).rejects.toThrow(
    "RESULT_UNKNOWN",
  );
  expect(f.send).toHaveBeenCalledTimes(1);
});
