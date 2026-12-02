import { expect, test } from "vitest";
import {
  GitToolsRemotePublicationSchema,
  GitToolsRemotePublicationResultSchema,
  GitToolsQuerySchema,
  GitToolsExecuteRequestSchema,
} from "./git-tools.js";
import { validateWSOutboundMessage } from "./validation/ws-outbound.js";
import { ServerInfoStatusPayloadSchema } from "./messages.js";

test("optional tag-only negotiation accepts previous-peer absence and preserves the broader gate", () => {
  const old = ServerInfoStatusPayloadSchema.parse({
    status: "server_info",
    serverId: "host",
    features: { gitTools: true },
  });
  expect(old.features?.gitToolsTagPublication).toBeUndefined();
  const candidate = ServerInfoStatusPayloadSchema.parse({
    status: "server_info",
    serverId: "host",
    features: { gitTools: true, gitToolsTagPublication: true, gitToolsRemotePublication: false },
  });
  expect(candidate.features?.gitToolsTagPublication).toBe(true);
  expect(candidate.features?.gitToolsRemotePublication).toBe(false);
});

const tagOid = "a".repeat(40);
const otherOid = "b".repeat(40);
const preview = () => ({
  workspaceId: "w",
  remote: "origin",
  action: "tagPublish",
  ref: "refs/tags/café+one",
  localOid: tagOid,
  remoteOid: null,
  reviewToken: "opaque-review",
  expiresAt: "2026-10-09T09:00:00.000Z",
  eligibility: "ready",
});
const result = () => ({
  workspaceId: "w",
  remote: "origin",
  action: "tagPublish",
  ref: "refs/tags/café+one",
  localOid: tagOid,
  selectedRemoteOid: null,
  remoteOid: tagOid,
  effect: "published",
});
const snapshot = {
  workspaceId: "w",
  head: otherOid,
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
          remotePublication: value,
        },
      }
    : {
        type: "git.tools.read.response",
        payload: { requestId: "r", workspaceId: "w", result: value },
      },
});
const request = (operation: unknown) => ({
  type: "git.tools.execute.request",
  requestId: "r",
  workspaceId: "w",
  expectedHead: otherOid,
  expectedState: "c".repeat(64),
  operation,
});
const publish = () => ({
  kind: "tagPublish",
  remote: "origin",
  ref: "refs/tags/café+one",
  localOid: tagOid,
  reviewToken: "opaque-review",
  confirm: true,
});

test("publication preview reports exact tag objects and distinct existing remote facts through outbound validation", () => {
  for (const changes of [
    {},
    { remoteOid: tagOid, eligibility: "already-published" },
    { remoteOid: otherOid, eligibility: "remote-tag-exists" },
    {
      action: "remoteBranchDelete",
      ref: "refs/heads/café+one",
      localOid: null,
      remoteOid: otherOid,
    },
    {
      action: "remoteBranchDelete",
      ref: "refs/heads/-flag",
      localOid: null,
      eligibility: "remote-branch-absent",
    },
  ]) {
    const value = Object.assign({}, preview(), changes);
    expect(GitToolsRemotePublicationSchema.parse(value)).toEqual(value);
    expect(validateWSOutboundMessage(wire(value)).success).toBe(true);
  }
});

test("preview refuses contradictory eligibility, namespace, object identity and private metadata", () => {
  for (const changes of [
    { localOid: null },
    { localOid: "a".repeat(41) },
    { remoteOid: "b".repeat(63) },
    { ref: "refs/heads/topic" },
    { ref: "refs/tags/topic@{1}" },
    { remoteOid: tagOid },
    { remoteOid: otherOid, eligibility: "already-published" },
    { eligibility: "remote-branch-absent" },
    { reviewToken: "x".repeat(161) },
    { expiresAt: "tomorrow" },
    { remote: "--all" },
    { url: "private" },
    { config: {} },
    { action: "remoteBranchDelete", ref: "refs/heads/topic", localOid: null },
  ]) {
    const value = Object.assign({}, preview(), changes);
    expect(GitToolsRemotePublicationSchema.safeParse(value).success).toBe(false);
    expect(validateWSOutboundMessage(wire(value)).success).toBe(false);
  }
});

test("completed effects distinguish reviewed pre-effect OID from observed post-effect OID", () => {
  for (const changes of [
    {},
    { effect: "already-published", selectedRemoteOid: tagOid },
    {
      action: "remoteBranchDelete",
      ref: "refs/heads/topic+one",
      localOid: null,
      selectedRemoteOid: otherOid,
      remoteOid: null,
      effect: "deleted",
    },
    { localOid: "d".repeat(64), remoteOid: "d".repeat(64) },
  ]) {
    const value = Object.assign({}, result(), changes);
    expect(GitToolsRemotePublicationResultSchema.parse(value)).toEqual(value);
    expect(validateWSOutboundMessage(wire(value, true)).success).toBe(true);
  }
});

test("completed publication cannot imply overwrite, hide a deletion lease or retain private preview fields", () => {
  const deletion = Object.assign({}, result(), {
    action: "remoteBranchDelete",
    ref: "refs/heads/topic",
    localOid: null,
    selectedRemoteOid: otherOid,
    remoteOid: null,
    effect: "deleted",
  });
  const invalid = [
    ...[
      { selectedRemoteOid: otherOid },
      { remoteOid: otherOid },
      { localOid: null },
      { effect: "already-published" },
      { ref: "refs/heads/topic" },
      { reviewToken: "private" },
      { expiresAt: preview().expiresAt },
      { eligibility: "ready" },
    ].map((changes) => Object.assign({}, result(), changes)),
    ...[
      { selectedRemoteOid: null },
      { remoteOid: otherOid },
      { localOid: tagOid },
      { ref: "refs/tags/topic" },
      { action: "tagPublish" },
    ].map((changes) => Object.assign({}, deletion, changes)),
  ];
  for (const value of invalid) {
    expect(GitToolsRemotePublicationResultSchema.safeParse(value).success).toBe(false);
    expect(validateWSOutboundMessage(wire(value, true)).success).toBe(false);
  }
});

test("remote preview and effects use fixed namespaces, exact OIDs, confirmation and mandatory outer guards", () => {
  for (const [action, ref] of [
    ["tagPublish", "refs/tags/café+one"],
    ["remoteBranchDelete", "refs/heads/-flag"],
  ])
    expect(
      GitToolsQuerySchema.safeParse({
        kind: "remotePublicationPreview",
        remote: "origin",
        action,
        ref,
      }).success,
    ).toBe(true);
  for (const change of [
    { action: "fetch" },
    { ref: "HEAD" },
    { ref: "refs/heads/topic" },
    { url: "private" },
  ])
    expect(
      GitToolsQuerySchema.safeParse(
        Object.assign(
          {
            kind: "remotePublicationPreview",
            remote: "origin",
            action: "tagPublish",
            ref: "refs/tags/topic",
          },
          change,
        ),
      ).success,
    ).toBe(false);
  expect(GitToolsExecuteRequestSchema.safeParse(request(publish())).success).toBe(true);
  expect(
    GitToolsExecuteRequestSchema.safeParse(
      request({
        kind: "remoteBranchDelete",
        remote: "origin",
        ref: "refs/heads/topic",
        remoteOid: otherOid,
        reviewToken: "opaque",
        confirm: true,
      }),
    ).success,
  ).toBe(true);
  for (const changes of [
    { confirm: false },
    { localOid: "HEAD" },
    { reviewToken: "" },
    { ref: "refs/heads/topic" },
    { force: true },
    { remote: "https://host/repo" },
  ])
    expect(
      GitToolsExecuteRequestSchema.safeParse(request(Object.assign({}, publish(), changes)))
        .success,
    ).toBe(false);
  for (const key of ["expectedHead", "expectedState"])
    expect(
      GitToolsExecuteRequestSchema.safeParse(
        Object.assign({}, request(publish()), { [key]: undefined }),
      ).success,
    ).toBe(false);
});
