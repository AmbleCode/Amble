import { expect, test } from "vitest";
import {
  GitToolsOperationSchema,
  GitToolsPathSchema,
  GitToolsRefSchema,
  GitToolsExecuteRequestSchema,
  GitToolsSnapshotSchema,
  GitToolsQuerySchema,
  GitToolsCommitFileDiffSchema,
  GitReplayStateSchema,
  GitConflictVersionsSchema,
} from "./git-tools.js";

test("managed replay actions require exact typed source/operation guards and explicit discard", () => {
  const guard = {
    planId: "plan",
    revision: "a".repeat(64),
    operationId: "operation",
    operationRevision: "b".repeat(64),
  };
  expect(
    GitToolsOperationSchema.safeParse({ kind: "replayAbort", ...guard, confirm: true }).success,
  ).toBe(true);
  expect(
    GitToolsOperationSchema.safeParse({
      kind: "replayAbort",
      planId: "plan",
      revision: guard.revision,
      confirm: true,
    }).success,
  ).toBe(false);
  expect(
    GitToolsOperationSchema.safeParse({
      kind: "replayDiscard",
      planId: "plan",
      revision: guard.revision,
    }).success,
  ).toBe(false);
  expect(
    GitToolsOperationSchema.safeParse({
      kind: "replayStart",
      planId: "plan",
      revision: guard.revision,
      confirm: true,
      editor: "evil",
    }).success,
  ).toBe(false);
  expect(
    GitToolsOperationSchema.safeParse({
      kind: "replayPlanSave",
      previewId: "preview",
      previewToken: "a".repeat(64),
      steps: [{ kind: "exec", commitId: "a".repeat(64), script: "evil" }],
    }).success,
  ).toBe(false);
});
test("replay phase/runtime/retention and conflict absence are explicit contract values", () => {
  const state = {
    workspaceId: "w",
    managed: false,
    phase: "none",
    operation: null,
    head: null,
    allowedActions: [],
    blockedActions: [],
    runtime: { available: false, kind: "unavailable", reasonCode: "EDITOR_UNAVAILABLE" },
    savedPlans: [],
    retention: { maxPlans: 32, maxJournalBytes: 1048576, clearRequired: true },
  };
  expect(GitReplayStateSchema.parse(state).runtime.available).toBe(false);
  const versions = {
    workspaceId: "w",
    path: "a.txt",
    conflictToken: "a".repeat(64),
    fileRevision: null,
    operation: "merge",
    labels: { base: "base", ours: "ours", theirs: "theirs" },
    versions: ["base", "ours", "theirs"].map((side, index) => ({
      versionId: "b".repeat(64),
      side,
      stage: String(index + 1),
      kind: "absent",
    })),
  };
  expect(
    GitConflictVersionsSchema.parse(versions).versions.every(
      (version) => version.text === undefined,
    ),
  ).toBe(true);
});

test.each([
  "../x",
  "/x",
  "C:/x",
  "a/../x",
  ".git/config",
  "a/.git/config",
  "a\\b",
  "a\0b",
  "a//b",
  "./a",
])("rejects unsafe path %s", (value) => {
  expect(GitToolsPathSchema.safeParse(value).success).toBe(false);
});
test.each([
  "--upload-pack=evil",
  "a..b",
  "a.lock",
  ".hidden",
  "a/.hidden",
  "a//b",
  "a@{1}",
  "a\nb",
  "a:",
  "a/",
])("rejects unsafe ref %s", (value) => {
  expect(GitToolsRefSchema.safeParse(value).success).toBe(false);
});
test("allowlists typed operations, requires destructive confirmation and source pins", () => {
  expect(GitToolsOperationSchema.safeParse({ kind: "shell", argv: ["status"] }).success).toBe(
    false,
  );
  expect(
    GitToolsOperationSchema.safeParse({ kind: "reset", ref: "HEAD", mode: "hard" }).success,
  ).toBe(false);
  expect(
    GitToolsOperationSchema.safeParse({ kind: "stage", paths: ["ok"], argv: ["--all"] }).success,
  ).toBe(false);
  expect(
    GitToolsOperationSchema.safeParse({ kind: "commit", summary: "bad\nsummary" }).success,
  ).toBe(false);
  expect(
    GitToolsExecuteRequestSchema.safeParse({
      type: "git.tools.execute.request",
      requestId: "r",
      workspaceId: "w",
      operation: { kind: "commit", summary: "hello" },
    }).success,
  ).toBe(false);
});
test.each([
  "https://user:secret@example.com/a.git",
  "https://user@example.com/a.git",
  "file:///tmp/repo",
  "ext::evil",
  "https://example.com/a?token=secret",
])("rejects privileged remote %s", (url) => {
  expect(
    GitToolsOperationSchema.safeParse({ kind: "remoteAdd", name: "origin", url }).success,
  ).toBe(false);
});
test("accepts normal file selection and credential-free remotes", () => {
  expect(
    GitToolsOperationSchema.parse({ kind: "stage", paths: ["src/a.ts", "a space.txt", "--file"] })
      .kind,
  ).toBe("stage");
  expect(
    GitToolsOperationSchema.safeParse({
      kind: "remoteAdd",
      name: "origin",
      url: "git@example.com:owner/repo.git",
    }).success,
  ).toBe(true);
});
test("merge replay requires bounded explicit positive mainline", () => {
  for (const mainline of [0, -1, 65, 1.5, "1"])
    expect(
      GitToolsOperationSchema.safeParse({ kind: "cherryPick", ref: "main", mainline }).success,
    ).toBe(false);
  expect(GitToolsOperationSchema.parse({ kind: "revert", ref: "main", mainline: 2 })).toEqual({
    kind: "revert",
    ref: "main",
    mainline: 2,
  });
});
test("network authority projection is optional and never inferred from a missing field", () => {
  const snapshot = {
    workspaceId: "w",
    head: null,
    branch: null,
    stateToken: "a".repeat(64),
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
  expect(GitToolsSnapshotSchema.parse(snapshot).canManageNetwork).toBeUndefined();
  expect(
    GitToolsSnapshotSchema.parse({ ...snapshot, canManageNetwork: true }).canManageNetwork,
  ).toBe(true);
  expect(GitToolsSnapshotSchema.safeParse({ ...snapshot, canManageNetwork: "true" }).success).toBe(
    false,
  );
});

test("line selections accept only host IDs and exact tokens; discard requires confirmation", () => {
  const selection = { path: "a.txt", lineIds: ["a".repeat(64)], diffToken: "b".repeat(64) };
  for (const kind of ["stageLines", "unstageLines"])
    expect(GitToolsOperationSchema.safeParse({ kind, ...selection }).success).toBe(true);
  for (const kind of ["discardLines", "discardFile"])
    expect(
      GitToolsOperationSchema.safeParse({
        kind,
        path: selection.path,
        diffToken: selection.diffToken,
      }).success,
    ).toBe(false);
  expect(
    GitToolsOperationSchema.safeParse({ kind: "discardLines", ...selection, confirm: true })
      .success,
  ).toBe(true);
  expect(
    GitToolsOperationSchema.safeParse({ kind: "stageLines", ...selection, patch: "arbitrary" })
      .success,
  ).toBe(false);
  expect(
    GitToolsOperationSchema.safeParse({ kind: "stageLines", ...selection, lineIds: [] }).success,
  ).toBe(false);
});

test("bounded repository reads never accept command/editor payloads or oversized pages", () => {
  expect(
    GitToolsQuerySchema.safeParse({
      kind: "history",
      path: "a.txt",
      followRenames: true,
      limit: 100,
    }).success,
  ).toBe(true);
  expect(GitToolsQuerySchema.safeParse({ kind: "blame", path: "a.txt", count: 201 }).success).toBe(
    false,
  );
  expect(GitToolsQuerySchema.safeParse({ kind: "history", limit: 101 }).success).toBe(false);
  expect(
    GitToolsQuerySchema.safeParse({
      kind: "compare",
      base: "main",
      head: "feature",
      argv: ["--all"],
    }).success,
  ).toBe(false);
  expect(GitToolsQuerySchema.safeParse({ kind: "history", cursor: "x".repeat(2049) }).success).toBe(
    false,
  );
  expect(GitToolsQuerySchema.safeParse({ kind: "commitFiles", oid: "main" }).success).toBe(false);
  expect(
    GitToolsQuerySchema.safeParse({
      kind: "commitFileDiff",
      oid: "a".repeat(40),
      parent: 0,
      path: "a.txt",
    }).success,
  ).toBe(false);
  expect(
    GitToolsQuerySchema.safeParse({ kind: "commitFiles", oid: "a".repeat(40), parent: 2 }).success,
  ).toBe(true);
});

test("commit file detail reuses canonical structured diff validation", () => {
  const basis = {
    workspaceId: "w",
    oid: "a".repeat(40),
    parents: [],
    parentOid: null,
    parentIndex: null,
    comparison: "root",
    path: "a.txt",
    text: "diff",
  };
  expect(GitToolsCommitFileDiffSchema.safeParse(basis).success).toBe(true);
  expect(GitToolsCommitFileDiffSchema.safeParse({ ...basis, file: null }).success).toBe(true);
  const file = {
    path: "a.txt",
    isNew: true,
    isDeleted: false,
    additions: 1,
    deletions: 0,
    hunks: [
      {
        oldStart: 0,
        oldCount: 0,
        newStart: 1,
        newCount: 1,
        lines: [{ type: "add", content: "root", tokens: [{ text: "root", style: null }] }],
      },
    ],
  };
  expect(GitToolsCommitFileDiffSchema.parse({ ...basis, file }).file).toEqual(file);
  expect(
    GitToolsCommitFileDiffSchema.safeParse({ ...basis, file: { ...file, hunks: [{}] } }).success,
  ).toBe(false);
});
