import { expect, test } from "vitest";
import {
  GitToolsExecuteRequestSchema,
  GitToolsOperationSchema,
  GitToolsQuerySchema,
  GitToolsWorktreesDetailsSchema,
} from "./git-tools.js";
import { validateWSOutboundMessage } from "./validation/ws-outbound.js";

const oid = "a".repeat(40);
const token = "b".repeat(64);
const row = () => ({
  workspaceId: "registered-target",
  worktreeId: "host-issued-target",
  name: "Work in progress",
  kind: "linked",
  branch: "refs/heads/caf\u00e9+one",
  head: oid,
  managed: true,
  locked: false,
  prunable: false,
  missing: false,
  dirty: true,
});
const page = () => ({
  workspaceId: "source-workspace",
  coverage: "registered-and-admitted",
  omittedExternal: true,
  totalCount: 1,
  rows: [row()],
  worktreesToken: token,
});

test("registered identities remain distinct even when they share one physical worktree", () => {
  const shared = {
    ...page(),
    totalCount: 2,
    rows: [row(), { ...row(), workspaceId: "second-registration" }],
  };
  expect(GitToolsWorktreesDetailsSchema.parse(shared)).toEqual(shared);
  expect(
    GitToolsWorktreesDetailsSchema.safeParse({ ...shared, rows: [row(), row()] }).success,
  ).toBe(false);
  expect(GitToolsWorktreesDetailsSchema.safeParse({ ...shared, totalCount: 1 }).success).toBe(
    false,
  );
});

test("missing and detached observations retain explicit unavailable status without private paths", () => {
  const missing = { ...row(), missing: true, dirty: null, branch: null, head: null };
  expect(GitToolsWorktreesDetailsSchema.parse({ ...page(), rows: [missing] }).rows[0]).toEqual(
    missing,
  );
  const unknown = { ...row(), dirty: null, branch: null };
  expect(
    GitToolsWorktreesDetailsSchema.parse({ ...page(), rows: [unknown] }).rows[0].dirty,
  ).toBeNull();
  for (const invalid of [
    { ...missing, dirty: false },
    { ...row(), path: "/unapproved/target" },
    { ...row(), lockReason: "/private/reason" },
    { ...row(), branch: "refs/remotes/origin/main" },
    { ...row(), head: "a".repeat(41) },
  ]) {
    expect(GitToolsWorktreesDetailsSchema.safeParse({ ...page(), rows: [invalid] }).success).toBe(
      false,
    );
  }
});

test("worktree pages and cursors are bounded and do not imply complete Git discovery", () => {
  expect(
    GitToolsQuerySchema.parse({ kind: "worktreesDetails", limit: 100, cursor: token }),
  ).toEqual({
    kind: "worktreesDetails",
    limit: 100,
    cursor: token,
  });
  for (const query of [
    { kind: "worktreesDetails", limit: 0 },
    { kind: "worktreesDetails", limit: 101 },
    { kind: "worktreesDetails", cursor: "" },
    { kind: "worktreesDetails", cursor: "a".repeat(2049) },
    { kind: "worktreesDetails", path: "/arbitrary" },
  ])
    expect(GitToolsQuerySchema.safeParse(query).success).toBe(false);
  for (const changed of [
    { ...page(), totalCount: 1001 },
    { ...page(), coverage: "all-worktrees" },
    { ...page(), worktreesToken: "" },
    {
      ...page(),
      rows: Array.from({ length: 101 }, (_, index) => ({ ...row(), workspaceId: `w${index}` })),
      totalCount: 101,
    },
  ])
    expect(GitToolsWorktreesDetailsSchema.safeParse(changed).success).toBe(false);
});

test("lock effects require host selection and existing outer guards, never caller paths or reasons", () => {
  const lock = { kind: "worktreeLock", worktreeId: "host-issued-target", worktreesToken: token };
  const request = {
    type: "git.tools.execute.request",
    requestId: "request",
    workspaceId: "source-workspace",
    operation: lock,
    expectedHead: oid,
    expectedState: token,
  };
  expect(GitToolsExecuteRequestSchema.parse(request)).toEqual(request);
  expect(
    GitToolsOperationSchema.parse({ ...lock, kind: "worktreeUnlock", confirm: true }),
  ).toMatchObject({ confirm: true });
  for (const operation of [
    { ...lock, worktreesToken: undefined },
    { ...lock, worktreeId: "" },
    { ...lock, path: "/arbitrary" },
    { ...lock, reason: "caller-selected" },
    { ...lock, kind: "worktreeUnlock" },
    { ...lock, kind: "worktreeUnlock", confirm: false },
  ])
    expect(GitToolsOperationSchema.safeParse(operation).success).toBe(false);
  expect(
    GitToolsExecuteRequestSchema.safeParse({ ...request, expectedState: undefined }).success,
  ).toBe(false);
  expect(
    GitToolsExecuteRequestSchema.safeParse({ ...request, expectedHead: undefined }).success,
  ).toBe(false);
});

test("actual outbound Git boundary validates registered-worktree pages and refuses injected facts", () => {
  const wire = (result: unknown) => ({
    type: "session",
    message: {
      type: "git.tools.read.response",
      payload: { requestId: "read", workspaceId: "source-workspace", result },
    },
  });
  expect(validateWSOutboundMessage(wire(page())).success).toBe(true);
  for (const changed of [
    { ...page(), externalPaths: ["/unapproved"] },
    { ...page(), rows: [{ ...row(), missing: true }] },
    { ...page(), rows: [{ ...row(), branch: "refs/heads/main~1" }] },
  ])
    expect(validateWSOutboundMessage(wire(changed)).success).toBe(false);
  expect(validateWSOutboundMessage({ ...wire(page()), type: "other" }).success).toBe(false);
});
