import { expect, test } from "vitest";
import {
  GitToolsQuerySchema,
  GitToolsExecuteRequestSchema,
  GitToolsRemoteBranchCleanupSchema,
  GitToolsRemoteBranchCleanupResultSchema,
} from "./git-tools.js";
import { validateWSOutboundMessage } from "./validation/ws-outbound.js";

const oid = "a".repeat(40),
  destinationIdentity = "b".repeat(64);
const page = () => ({
  workspaceId: "w",
  projectId: "p",
  remote: "origin",
  ref: "refs/heads/café+one",
  baseRef: "refs/heads/main",
  baseOid: "d".repeat(40),
  destinationIdentity,
  remoteOid: oid,
  source: "host-owner-remote",
  purpose: "remote-branch-cleanup",
  status: "unprotected",
  revision: "policy-one",
  reviewToken: "cleanup-review",
  expiresAt: "2099-01-01T00:00:00Z",
  eligibility: "ready",
});
const operation = () => ({
  kind: "remoteBranchCleanupDelete",
  projectId: "p",
  remote: "origin",
  ref: page().ref,
  baseRef: "refs/heads/main",
  baseOid: "d".repeat(40),
  destinationIdentity,
  remoteOid: oid,
  policyRevision: "policy-one",
  reviewToken: "cleanup-review",
  confirm: true,
});
const result = () => ({
  workspaceId: "w",
  projectId: "p",
  remote: "origin",
  ref: page().ref,
  baseRef: "refs/heads/main",
  baseOid: "d".repeat(40),
  destinationIdentity,
  remoteOid: null,
  selectedRemoteOid: oid,
  source: "host-owner-remote",
  purpose: "remote-branch-cleanup",
  status: "unprotected",
  revision: "policy-one",
  effect: "deleted-merged-branch",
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
test("reviewed cleanup requires a full branch ref, exact destination and non-null policy revision", () => {
  expect(
    GitToolsQuerySchema.safeParse({
      kind: "remoteBranchCleanupPreview",
      remote: "origin",
      ref: page().ref,
      baseRef: "refs/heads/main",
    }).success,
  ).toBe(true);
  for (const ref of [
    "refs/heads/",
    "refs/tags/topic",
    "refs/remotes/origin/topic",
    "topic",
    "refs/heads/../topic",
  ])
    expect(
      GitToolsQuerySchema.safeParse({
        kind: "remoteBranchCleanupPreview",
        remote: "origin",
        ref,
        baseRef: "refs/heads/main",
      }).success,
    ).toBe(false);
  const request = (value: unknown) => ({
    type: "git.tools.execute.request",
    requestId: "r",
    workspaceId: "w",
    operation: value,
    expectedHead: oid,
    expectedState: "c".repeat(64),
  });
  expect(GitToolsExecuteRequestSchema.safeParse(request(operation())).success).toBe(true);
  for (const patch of [
    { policyRevision: null },
    { confirm: false },
    { destinationIdentity: "x" },
    { remoteOid: "a".repeat(41) },
    { url: "https://example.invalid" },
    { force: true },
  ])
    expect(
      GitToolsExecuteRequestSchema.safeParse(request({ ...operation(), ...patch })).success,
    ).toBe(false);
});
test("cleanup inspection distinguishes absent/unknown/protected without borrowing policy-edit purpose", () => {
  expect(GitToolsRemoteBranchCleanupSchema.safeParse(page()).success).toBe(true);
  expect(
    GitToolsRemoteBranchCleanupSchema.safeParse({
      ...page(),
      remoteOid: null,
      eligibility: "branch-absent",
      status: "unknown",
      revision: null,
    }).success,
  ).toBe(true);
  expect(
    GitToolsRemoteBranchCleanupSchema.safeParse({
      ...page(),
      status: "protected",
      eligibility: "protected",
    }).success,
  ).toBe(true);
  for (const patch of [
    { purpose: "remote-protection" },
    { baseRef: page().ref },
    { baseOid: null },
    { purpose: undefined },
    { status: "unknown" },
    { revision: null },
    { source: "repo-config" },
    { destinationIdentity: "raw-url" },
  ])
    expect(GitToolsRemoteBranchCleanupSchema.safeParse({ ...page(), ...patch }).success).toBe(
      false,
    );
});
test("cleanup completion is exact unprotected policy provenance and a removed selected OID", () => {
  expect(GitToolsRemoteBranchCleanupResultSchema.safeParse(result()).success).toBe(true);
  for (const patch of [
    { remoteOid: oid },
    { selectedRemoteOid: null },
    { status: "protected" },
    { revision: null },
    { effect: "published" },
    { purpose: "remote-protection" },
    { baseRef: page().ref },
    { baseOid: null },
    { url: "secret" },
  ])
    expect(
      GitToolsRemoteBranchCleanupResultSchema.safeParse({ ...result(), ...patch }).success,
    ).toBe(false);
});
test("owned outbound wire validator accepts exact cleanup pages/results and rejects forged completion", () => {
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
            remoteBranchCleanup: value,
          },
        }
      : {
          type: "git.tools.read.response",
          payload: { requestId: "r", workspaceId: "w", result: value },
        },
  });
  expect(validateWSOutboundMessage(wire(page())).success).toBe(true);
  expect(validateWSOutboundMessage(wire(result(), true)).success).toBe(true);
  expect(validateWSOutboundMessage(wire({ ...result(), status: "protected" }, true)).success).toBe(
    false,
  );
});
