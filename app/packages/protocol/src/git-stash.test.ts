import { expect, test } from "vitest";
import { ServerInfoStatusPayloadSchema } from "./messages.js";
import {
  GitToolsQuerySchema,
  GitToolsOperationSchema,
  GitToolsExecuteRequestSchema,
  GitToolsExecuteResponseSchema,
  GitToolsReadResponseSchema,
  GitToolsStashDetailsSchema,
  GitToolsStashFileDiffSchema,
  GitToolsStashMembershipSchema,
  GitToolsStashRecoveryCandidatesSchema,
  type GitToolsStashDetails,
} from "./git-tools.js";

const oid = "a".repeat(40),
  baseOid = "b".repeat(40),
  indexOid = "c".repeat(40);
const details = (): GitToolsStashDetails => ({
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
});
const snapshot = {
  workspaceId: "w",
  head: oid,
  branch: "main",
  stateToken: "b".repeat(64),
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
const candidate = {
  candidateId: "candidate",
  oid,
  subject: null,
  createdAt: null,
  classification: "stash-shaped-candidate",
};
const page = () => ({
  workspaceId: "w",
  entries: [candidate],
  scanToken: "opaque",
  expiresAtMs: 1791507000000,
  coverage: "partial",
  stoppedBy: "candidate-limit",
  scannedCount: 3,
  nextCursor: "cursor",
});

test("stash identity queries and confirmed recovery are bounded, strict and independently typed", () => {
  for (const length of [40, 64])
    expect(
      GitToolsQuerySchema.safeParse({ kind: "stashDetails", oid: "a".repeat(length) }).success,
    ).toBe(true);
  for (const length of [0, 39, 41, 63, 65])
    expect(
      GitToolsQuerySchema.safeParse({ kind: "stashDetails", oid: "a".repeat(length) }).success,
    ).toBe(false);
  expect(
    GitToolsQuerySchema.parse({
      kind: "stashRecoveryCandidates",
      limit: 100,
      cursor: "x".repeat(2048),
    }),
  ).toMatchObject({ limit: 100 });
  for (const query of [
    { kind: "stashRecoveryCandidates", limit: 101 },
    { kind: "stashRecoveryCandidates", cursor: "" },
    { kind: "stashRecoveryCandidates", cursor: "x".repeat(2049) },
    { kind: "stashRecoveryCandidates", scanKind: "all" },
    { kind: "stashFileDiff", oid, side: "working", path: "../outside" },
    { kind: "stashDetails", oid, index: 0 },
  ])
    expect(GitToolsQuerySchema.safeParse(query).success).toBe(false);
  const operation = {
    kind: "stashRecover",
    candidateId: "c".repeat(160),
    scanToken: "s".repeat(2048),
    confirm: true,
  };
  expect(
    GitToolsExecuteRequestSchema.parse({
      type: "git.tools.execute.request",
      requestId: "r",
      workspaceId: "w",
      operation,
      expectedHead: oid,
      expectedState: snapshot.stateToken,
    }),
  ).toMatchObject({ operation });
  for (const invalid of [
    { ...operation, confirm: false },
    { ...operation, candidateId: "" },
    { ...operation, candidateId: "c".repeat(161) },
    { ...operation, scanToken: "s".repeat(2049) },
    { ...operation, restoreIndex: true },
    { ...operation, apply: true },
  ])
    expect(GitToolsOperationSchema.safeParse(invalid).success).toBe(false);
});

test("membership never invents an index for absent or ambiguous objects", () => {
  expect(GitToolsStashMembershipSchema.parse({ kind: "absent" })).toEqual({ kind: "absent" });
  expect(GitToolsStashMembershipSchema.parse({ kind: "ambiguous", indices: [2, 7] })).toMatchObject(
    { indices: [2, 7] },
  );
  for (const invalid of [
    { kind: "absent", index: 0 },
    { kind: "ambiguous", indices: [2] },
    { kind: "ambiguous", indices: [2, 2] },
    { kind: "listed", index: -1 },
    { kind: "listed", index: 0.5 },
  ])
    expect(GitToolsStashMembershipSchema.safeParse(invalid).success).toBe(false);
});

test("legacy control rejection and safe Unicode paths remain unchanged by the guard refactor", () => {
  for (let code = 0; code < 32; code++) {
    const control = String.fromCharCode(code);
    expect(
      GitToolsQuerySchema.safeParse({
        kind: "stashFileDiff",
        oid,
        side: "working",
        path: `safe${control}.ts`,
      }).success,
    ).toBe(false);
    expect(
      GitToolsOperationSchema.safeParse({ kind: "stashCreate", message: `safe${control}` }).success,
    ).toBe(false);
  }
  expect(
    GitToolsQuerySchema.safeParse({
      kind: "stashFileDiff",
      oid,
      side: "working",
      path: "Unicode/Δ-😀.ts",
    }).success,
  ).toBe(true);
  expect(
    GitToolsOperationSchema.safeParse({ kind: "commit", summary: "Preserved\tspacing" }).success,
  ).toBe(true);
  for (const summary of ["bad\0summary", "bad\rsummary", "bad\nsummary"])
    expect(GitToolsOperationSchema.safeParse({ kind: "commit", summary }).success).toBe(false);
});

test("exact parent bases distinguish absent untracked content from present unchanged content", () => {
  expect(GitToolsStashDetailsSchema.parse(details()).components[2].presence).toBe("absent");
  const present = details();
  present.parents.untrackedOid = "d".repeat(40);
  present.components[2] = {
    side: "untracked",
    presence: "present",
    basis: { fromOid: null, toOid: present.parents.untrackedOid, comparison: "root" },
    files: [],
  };
  expect(GitToolsStashDetailsSchema.parse(present).components[2].presence).toBe("present");
  const duplicate = details();
  duplicate.components[2] = duplicate.components[0];
  const wrongBasis = details();
  wrongBasis.components[1].basis.fromOid = baseOid;
  const wrongIdentity = details();
  wrongIdentity.parents.workingOid = baseOid;
  const missing = details();
  missing.components.pop();
  for (const invalid of [duplicate, wrongBasis, wrongIdentity, missing])
    expect(GitToolsStashDetailsSchema.safeParse(invalid).success).toBe(false);
});

test("metadata retains nullable facts and refuses control text or raw URL credentials", () => {
  expect(
    GitToolsStashDetailsSchema.parse({
      ...details(),
      createdAt: "2026-10-08T22:00:00.000Z",
      subject: "Real subject",
    }).createdAt,
  ).not.toBeNull();
  for (const subject of [
    "x".repeat(4097),
    "secret\nsubject",
    "https://user:password@example.invalid/repo",
    "https://example.invalid/repo?token=synthetic",
    "https://example.invalid/repo#credential=synthetic",
    "ssh://example.invalid/repo?password=synthetic",
  ])
    expect(GitToolsStashDetailsSchema.safeParse({ ...details(), subject }).success).toBe(false);
  expect(GitToolsStashDetailsSchema.safeParse({ ...details(), createdAt: "unknown" }).success).toBe(
    false,
  );
});

test("immutable diff keeps canonical parsed paths and truthful absent/binary facts", () => {
  const diff = {
    workspaceId: "w",
    oid,
    side: "working",
    path: "safe.ts",
    originalPath: "old.ts",
    basis: { fromOid: indexOid, toOid: oid, comparison: "parent" },
    text: "",
    binary: null,
    file: null,
  };
  expect(GitToolsStashFileDiffSchema.parse(diff).binary).toBeNull();
  const file = {
    path: "safe.ts",
    oldPath: "old.ts",
    isNew: false,
    isDeleted: false,
    additions: 0,
    deletions: 0,
    hunks: [],
  };
  expect(GitToolsStashFileDiffSchema.parse({ ...diff, file }).file?.oldPath).toBe("old.ts");
  for (const invalid of [
    { ...diff, basis: { ...diff.basis, toOid: baseOid } },
    { ...diff, file: { ...file, path: "other.ts" } },
    { ...diff, file: { ...file, oldPath: "wrong.ts" } },
    { ...diff, basis: { fromOid: null, toOid: oid, comparison: "root" } },
    { ...diff, side: "untracked", basis: { fromOid: null, toOid: null, comparison: "root" } },
  ])
    expect(GitToolsStashFileDiffSchema.safeParse(invalid).success).toBe(false);
});

test("bounded scanning cannot masquerade as complete or fabricate work counts", () => {
  expect(GitToolsStashRecoveryCandidatesSchema.parse(page()).coverage).toBe("partial");
  expect(
    GitToolsStashRecoveryCandidatesSchema.parse({
      ...page(),
      coverage: "complete",
      stoppedBy: "end",
      nextCursor: undefined,
    }).coverage,
  ).toBe("complete");
  for (const invalid of [
    { ...page(), coverage: "complete" },
    { ...page(), stoppedBy: "end" },
    { ...page(), scannedCount: 0 },
    { ...page(), entries: [candidate, candidate] },
    { ...page(), expiresAtMs: -1 },
    { ...page(), scanToken: "" },
  ])
    expect(GitToolsStashRecoveryCandidatesSchema.safeParse(invalid).success).toBe(false);
});

test("capability additions preserve old host omissions and independently supported families", () => {
  const old = { status: "server_info", serverId: "host", features: { gitTools: true } };
  expect(ServerInfoStatusPayloadSchema.parse(old).features?.gitToolsStashDetails).toBeUndefined();
  expect(
    ServerInfoStatusPayloadSchema.parse({
      ...old,
      features: { gitTools: true, gitToolsStashRecovery: true },
    }).features,
  ).toMatchObject({ gitToolsStashRecovery: true });
});

test("old execute shapes remain valid while guarded recovery carries explicit identity", () => {
  const payload = { requestId: "r", workspaceId: "w", snapshot, outcome: "completed" };
  expect(
    GitToolsExecuteResponseSchema.parse({ type: "git.tools.execute.response", payload }).payload,
  ).toEqual(payload);
  const stashRecovery = { oid, membership: { kind: "listed", index: 0 }, effect: "stored" };
  const current = { ...payload, stashRecovery };
  expect(
    GitToolsExecuteResponseSchema.parse({ type: "git.tools.execute.response", payload: current })
      .payload.stashRecovery,
  ).toEqual(stashRecovery);
  expect(
    GitToolsExecuteResponseSchema.shape.payload.omit({ stashRecovery: true }).parse(current),
  ).toEqual(payload);
  expect(
    GitToolsExecuteResponseSchema.safeParse({
      type: "git.tools.execute.response",
      payload: { ...current, stashRecovery: { ...stashRecovery, membership: { kind: "absent" } } },
    }).success,
  ).toBe(false);
  expect(
    GitToolsReadResponseSchema.parse({
      type: "git.tools.read.response",
      payload: { requestId: "r", workspaceId: "w", result: details() },
    }).payload.result,
  ).toMatchObject({ oid });
});
