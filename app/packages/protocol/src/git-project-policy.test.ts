import { expect, test } from "vitest";
import {
  GitToolsProjectGitPolicySchema,
  GitToolsQuerySchema,
  GitToolsExecuteRequestSchema,
  GitToolsRemoteProtectionSchema,
  GitToolsRemoteProtectionResultSchema,
} from "./git-tools.js";
import { validateWSOutboundMessage } from "./validation/ws-outbound.js";

const head = "a".repeat(40);
const entries = [
  { ref: "refs/heads/main", status: "protected" },
  { ref: "refs/heads/café+one", status: "unprotected" },
];
const page = () => ({
  workspaceId: "w",
  projectId: "p",
  revision: "revision-one",
  entries: structuredClone(entries),
  source: "host-owner",
});
const snapshot = {
  workspaceId: "w",
  head,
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
const wire = (value: unknown, execute = false) => ({
  type: "session",
  message: execute
    ? {
        type: "git.tools.execute.response",
        payload: {
          requestId: "r",
          workspaceId: "w",
          snapshot,
          outcome: "completed",
          projectGitPolicy: value,
        },
      }
    : {
        type: "git.tools.read.response",
        payload: { requestId: "r", workspaceId: "w", result: value },
      },
});
const operation = () => ({
  kind: "projectGitPolicySet",
  projectId: "p",
  expectedRevision: null,
  entries: structuredClone(entries),
  confirm: true,
});
const request = (op: unknown) => ({
  type: "git.tools.execute.request",
  requestId: "r",
  workspaceId: "w",
  expectedHead: head,
  expectedState: "b".repeat(64),
  operation: op,
});

test("project policy reads distinguish absent decisions from explicitly stored empty or selected policies", () => {
  expect(GitToolsQuerySchema.parse({ kind: "projectGitPolicy" })).toEqual({
    kind: "projectGitPolicy",
  });
  for (const value of [
    page(),
    { ...page(), revision: null, entries: [] },
    { ...page(), entries: [] },
  ]) {
    expect(GitToolsProjectGitPolicySchema.parse(value)).toEqual(value);
    expect(validateWSOutboundMessage(wire(value)).success).toBe(true);
  }
});
test("policy schema and actual outbound validator refuse invented defaults, provenance and nonlocal decisions", () => {
  const invalid = [
    { revision: null },
    { source: "repository-config" },
    { projectId: "" },
    { revision: "x".repeat(161) },
    { entries: [{ ref: "refs/tags/release", status: "protected" }] },
    { entries: [{ ref: "refs/heads/main", status: "unknown" }] },
    { entries: [{ ref: "refs/heads/main", status: "unprotected", pattern: "*" }] },
    { entries: [entries[0], entries[0]] },
    {
      entries: Array.from({ length: 1001 }, (_, i) => ({
        ref: `refs/heads/topic-${i}`,
        status: "protected",
      })),
    },
    { defaultStatus: "unprotected" },
    { path: "private" },
  ];
  for (const delta of invalid) {
    const value = { ...page(), ...delta };
    expect(GitToolsProjectGitPolicySchema.safeParse(value).success).toBe(false);
    expect(validateWSOutboundMessage(wire(value)).success).toBe(false);
  }
});
test("policy replacement requires exact project revision decisions confirmation and outer guards", () => {
  expect(GitToolsExecuteRequestSchema.parse(request(operation())).operation).toEqual(operation());
  expect(
    GitToolsExecuteRequestSchema.safeParse(
      request({ ...operation(), expectedRevision: "r", entries: [] }),
    ).success,
  ).toBe(true);
  for (const delta of [
    { projectId: undefined },
    { projectId: "" },
    { expectedRevision: undefined },
    { expectedRevision: "" },
    { confirm: false },
    { confirm: undefined },
    { entries: [entries[0], entries[0]] },
    { entries: [{ ref: "refs/remotes/origin/main", status: "unprotected" }] },
  ])
    expect(
      GitToolsExecuteRequestSchema.safeParse(request({ ...operation(), ...delta })).success,
    ).toBe(false);
  for (const delta of [
    { expectedHead: undefined },
    { expectedState: undefined },
    { expectedState: "bad" },
  ])
    expect(
      GitToolsExecuteRequestSchema.safeParse({ ...request(operation()), ...delta }).success,
    ).toBe(false);
  expect(
    GitToolsQuerySchema.safeParse({ kind: "projectGitPolicy", projectId: "other" }).success,
  ).toBe(false);
});
test("completed policy projection must carry an actual stored revision through the full wire validator", () => {
  expect(validateWSOutboundMessage(wire(page(), true)).success).toBe(true);
  expect(validateWSOutboundMessage(wire({ ...page(), entries: [] }, true)).success).toBe(true);
  expect(
    validateWSOutboundMessage(wire({ ...page(), revision: null, entries: [] }, true)).success,
  ).toBe(false);
});

const remote = () => ({
  workspaceId: "w",
  projectId: "p",
  remote: "origin",
  ref: "refs/heads/café+one",
  destinationIdentity: "d".repeat(64),
  remoteOid: head,
  status: "unknown",
  revision: null,
  source: "host-owner-remote",
  reviewToken: "review",
  expiresAt: "2026-10-10T01:00:00.000Z",
});
test("remote protection has independent strict scope and cannot project local or unspecified authority", () => {
  expect(GitToolsRemoteProtectionSchema.parse(remote())).toEqual(remote());
  expect(validateWSOutboundMessage(wire(remote())).success).toBe(true);
  expect(
    GitToolsQuerySchema.parse({
      kind: "remoteProtectionPreview",
      remote: "origin",
      ref: remote().ref,
    }).kind,
  ).toBe("remoteProtectionPreview");
  for (const delta of [
    { source: "host-owner" },
    { remote: "" },
    { ref: "refs/remotes/origin/main" },
    { destinationIdentity: "bad" },
    { destinationIdentity: "a".repeat(65) },
    { remoteOid: null },
    { status: "unprotected" },
    { status: "unknown", revision: "r" },
    { url: "https://private.example/repo" },
  ]) {
    expect(GitToolsRemoteProtectionSchema.safeParse({ ...remote(), ...delta }).success).toBe(false);
    expect(validateWSOutboundMessage(wire({ ...remote(), ...delta })).success).toBe(false);
  }
  expect(GitToolsProjectGitPolicySchema.safeParse(remote()).success).toBe(false);
});

test("remote protection operation and completed projection bind destination ref OID revision and explicit review", () => {
  const op = {
    kind: "remoteProtectionSet",
    projectId: "p",
    remote: "origin",
    ref: remote().ref,
    destinationIdentity: remote().destinationIdentity,
    remoteOid: head,
    expectedRevision: null,
    status: "protected",
    reviewToken: "review",
    confirm: true,
  };
  expect(GitToolsExecuteRequestSchema.parse(request(op)).operation).toEqual(op);
  for (const delta of [
    { destinationIdentity: undefined },
    { projectId: undefined },
    { remoteOid: null },
    { reviewToken: undefined },
    { expectedRevision: undefined },
    { status: "unknown" },
    { confirm: false },
  ])
    expect(GitToolsExecuteRequestSchema.safeParse(request({ ...op, ...delta })).success).toBe(
      false,
    );
  const result = {
    workspaceId: "w",
    projectId: "p",
    remote: op.remote,
    ref: op.ref,
    destinationIdentity: op.destinationIdentity,
    remoteOid: head,
    status: "protected",
    revision: "new",
    source: "host-owner-remote",
  };
  expect(GitToolsRemoteProtectionResultSchema.parse(result)).toEqual(result);
  const message = {
    type: "session",
    message: {
      type: "git.tools.execute.response",
      payload: {
        requestId: "r",
        workspaceId: "w",
        snapshot,
        outcome: "completed",
        remoteProtection: result,
      },
    },
  };
  expect(validateWSOutboundMessage(message).success).toBe(true);
  expect(
    validateWSOutboundMessage({
      ...message,
      message: {
        ...message.message,
        payload: {
          ...message.message.payload,
          remoteProtection: { ...result, revision: null },
        },
      },
    }).success,
  ).toBe(false);
});
