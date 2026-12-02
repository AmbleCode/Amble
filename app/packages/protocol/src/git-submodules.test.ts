import { expect, test } from "vitest";
import {
  GitToolsExecuteRequestSchema,
  GitToolsOperationSchema,
  GitToolsQuerySchema,
  GitToolsSubmodulesDetailsSchema,
} from "./git-tools.js";
import { validateWSOutboundMessage } from "./validation/ws-outbound.js";

const oid = "a".repeat(40);
const stagedOid = "b".repeat(64);
const token = "opaque-selection";
const row = () => ({
  moduleId: "selected-module",
  path: "vendor/dep",
  name: "caf\u00e9+dep",
  recordedOid: oid,
  index: [{ stage: 0, mode: "160000", oid: stagedOid }],
  indexConflicted: false,
  checkout: "present",
  currentOid: oid,
  dirty: false,
  configuredBranch: ".",
  updateMode: "checkout",
});
const page = () => ({
  workspaceId: "w",
  modulesToken: token,
  rows: [row()],
  totalCount: 1,
  coverage: "parent-recorded",
});

test("submodule observations preserve distinct recorded, staged and current commits and unmerged modes", () => {
  expect(GitToolsSubmodulesDetailsSchema.parse(page())).toEqual(page());
  const mixed = {
    ...row(),
    indexConflicted: true,
    index: [
      { stage: 1, mode: "100644", oid },
      { stage: 2, mode: "160000", oid: stagedOid },
      { stage: 3, mode: "120000", oid },
    ],
  };
  expect(GitToolsSubmodulesDetailsSchema.parse({ ...page(), rows: [mixed] }).rows[0]).toEqual(
    mixed,
  );
  for (const index of [
    [
      { stage: 0, mode: "160000", oid },
      { stage: 2, mode: "160000", oid },
    ],
    [
      { stage: 1, mode: "160000", oid },
      { stage: 1, mode: "100644", oid },
    ],
    [{ stage: 4, mode: "160000", oid }],
    [{ stage: 0, mode: "040000", oid }],
    [{ stage: 0, mode: "160000", oid: "a".repeat(41) }],
  ])
    expect(
      GitToolsSubmodulesDetailsSchema.safeParse({ ...page(), rows: [{ ...row(), index }] }).success,
    ).toBe(false);
  expect(
    GitToolsSubmodulesDetailsSchema.safeParse({
      ...page(),
      rows: [{ ...mixed, indexConflicted: false }],
    }).success,
  ).toBe(false);
});

test("absent, unsupported and unborn children never fabricate clean current facts", () => {
  for (const checkout of ["absent", "unavailable"]) {
    const missing = {
      ...row(),
      checkout,
      currentOid: null,
      dirty: null,
      name: null,
      configuredBranch: null,
      updateMode: null,
    };
    expect(GitToolsSubmodulesDetailsSchema.parse({ ...page(), rows: [missing] }).rows[0]).toEqual(
      missing,
    );
    for (const changed of [
      { ...missing, dirty: false },
      { ...missing, currentOid: oid },
    ])
      expect(
        GitToolsSubmodulesDetailsSchema.safeParse({ ...page(), rows: [changed] }).success,
      ).toBe(false);
  }
  expect(
    GitToolsSubmodulesDetailsSchema.parse({
      ...page(),
      rows: [{ ...row(), currentOid: null, dirty: true }],
    }).rows[0].currentOid,
  ).toBeNull();
  expect(
    GitToolsSubmodulesDetailsSchema.safeParse({ ...page(), rows: [{ ...row(), dirty: null }] })
      .success,
  ).toBe(false);
});

test("missing definitions cannot retain branch or update configuration in canonical outbound pages", () => {
  const absent = { ...row(), name: null, configuredBranch: null, updateMode: null };
  const wire = (result: unknown) => ({
    type: "session",
    message: {
      type: "git.tools.read.response",
      payload: { requestId: "r", workspaceId: "w", result },
    },
  });
  for (const valid of [absent, { ...row(), configuredBranch: null, updateMode: null }]) {
    const value = { ...page(), rows: [valid] };
    expect(GitToolsSubmodulesDetailsSchema.parse(value)).toEqual(value);
    expect(validateWSOutboundMessage(wire(value)).success).toBe(true);
  }
  for (const changed of [
    { ...absent, configuredBranch: "." },
    { ...absent, updateMode: "checkout" },
  ]) {
    const value = { ...page(), rows: [changed] };
    expect(GitToolsSubmodulesDetailsSchema.safeParse(value).success).toBe(false);
    expect(validateWSOutboundMessage(wire(value)).success).toBe(false);
  }
});

test("submodule pages refuse private fields, unsafe display text and ambiguous or excessive selections", () => {
  for (const changed of [
    { ...row(), path: "../outside" },
    { ...row(), url: "https://private.example/repo" },
    { ...row(), gitDir: "/private" },
    { ...row(), name: "https://user:secret@example/repo" },
    { ...row(), configuredBranch: "https://example/repo?secret=value" },
    { ...row(), name: "line\ncontrol" },
    { ...row(), configuredBranch: "del\u007fcontrol" },
    { ...row(), updateMode: "!command" },
  ])
    expect(GitToolsSubmodulesDetailsSchema.safeParse({ ...page(), rows: [changed] }).success).toBe(
      false,
    );
  for (const changed of [
    { ...page(), rows: [row(), row()], totalCount: 2 },
    { ...page(), rows: [row(), { ...row(), moduleId: "different" }], totalCount: 2 },
    { ...page(), totalCount: 0 },
    { ...page(), totalCount: 1001 },
    { ...page(), modulesToken: "x".repeat(161) },
    { ...page(), coverage: "recursive" },
  ])
    expect(GitToolsSubmodulesDetailsSchema.safeParse(changed).success).toBe(false);
});

test("submodule reads bound cursor and page size without accepting child paths", () => {
  expect(
    GitToolsQuerySchema.parse({ kind: "submodulesDetails", limit: 100, cursor: "x".repeat(2048) }),
  ).toMatchObject({ limit: 100 });
  for (const extra of [
    { limit: 0 },
    { limit: 101 },
    { cursor: "" },
    { cursor: "x".repeat(2049) },
    { path: "child" },
  ])
    expect(GitToolsQuerySchema.safeParse({ kind: "submodulesDetails", ...extra }).success).toBe(
      false,
    );
});

test("local checkout requires selected exact object, confirmation and existing outer guards", () => {
  const operation = {
    kind: "submoduleCheckout",
    moduleId: "selected-module",
    modulesToken: token,
    target: "recorded",
    targetOid: oid,
    confirm: true,
  };
  const request = {
    type: "git.tools.execute.request",
    requestId: "r",
    workspaceId: "w",
    operation,
    expectedHead: oid,
    expectedState: "c".repeat(64),
  };
  expect(GitToolsExecuteRequestSchema.parse(request)).toEqual(request);
  expect(
    GitToolsOperationSchema.parse({ ...operation, target: "index", targetOid: stagedOid }),
  ).toMatchObject({ targetOid: stagedOid });
  for (const extra of [
    { moduleId: "" },
    { modulesToken: "" },
    { modulesToken: "x".repeat(161) },
    { target: "remote" },
    { targetOid: "HEAD" },
    { confirm: false },
    { confirm: undefined },
    { path: "child" },
    { fetch: true },
    { recursive: true },
  ])
    expect(GitToolsOperationSchema.safeParse({ ...operation, ...extra }).success).toBe(false);
  expect(
    GitToolsExecuteRequestSchema.safeParse({ ...request, expectedState: undefined }).success,
  ).toBe(false);
  expect(
    GitToolsExecuteRequestSchema.safeParse({ ...request, expectedHead: undefined }).success,
  ).toBe(false);
});

test("actual canonical outbound boundary validates submodule pages and refuses contradictory/private data", () => {
  const wire = (result: unknown) => ({
    type: "session",
    message: {
      type: "git.tools.read.response",
      payload: { requestId: "r", workspaceId: "w", result },
    },
  });
  expect(validateWSOutboundMessage(wire(page())).success).toBe(true);
  for (const changed of [
    { ...page(), url: "private" },
    { ...page(), rows: [{ ...row(), checkout: "absent" }] },
    { ...page(), rows: [{ ...row(), indexConflicted: true }] },
  ])
    expect(validateWSOutboundMessage(wire(changed)).success).toBe(false);
  expect(validateWSOutboundMessage({ ...wire(page()), type: "other" }).success).toBe(false);
});
