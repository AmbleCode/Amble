import { expect, test } from "vitest";
import {
  GitToolsOperationSchema,
  GitToolsQuerySchema,
  GitToolsRemoteProtectionKeySchema,
  GitToolsRemoteProtectionDecisionSchema,
  GitToolsRemoteTagProtectionSchema,
  GitToolsRemoteTagProtectionResultSchema,
  GitToolsRemoteTagDeletionSchema,
  GitToolsRemoteTagDeletionResultSchema,
  GitToolsRemotePublicationSchema,
  GitToolsRemotePublicationResultSchema,
} from "./git-tools.js";

const key = { remote: "origin", destinationIdentity: "a".repeat(64), ref: "refs/tags/release+é" };
const fields = {
  ...key,
  workspaceId: "w",
  projectId: "p",
  remoteOid: "b".repeat(40),
  source: "host-owner-remote",
};
const preview = {
  ...fields,
  status: "unprotected",
  revision: "policy-one",
  reviewToken: "tag-review",
  expiresAt: "2099-01-01T00:00:00Z",
};

test("tag policy and deletion use strict separate purposes and cannot enter the retained branch namespace", () => {
  expect(GitToolsRemoteProtectionKeySchema.safeParse(key).success).toBe(false);
  expect(
    GitToolsRemoteProtectionDecisionSchema.safeParse({
      ...key,
      status: "unprotected",
      revision: "policy-one",
    }).success,
  ).toBe(false);
  for (const [schema, purpose] of [
    [GitToolsRemoteTagProtectionSchema, "remote-tag-protection"],
    [GitToolsRemoteTagDeletionSchema, "remote-tag-deletion"],
  ] as const) {
    const page = { ...preview, purpose };
    expect(schema.safeParse(page).success).toBe(true);
    for (const changed of [
      { purpose: "remote-branch-deletion" },
      { ref: "refs/heads/main" },
      { rawUrl: "credential" },
      { status: "unknown", revision: "policy-one" },
      { status: "protected", revision: null },
    ])
      expect(schema.safeParse({ ...page, ...changed }).success).toBe(false);
    expect(schema.safeParse({ ...page, status: "unknown", revision: null }).success).toBe(true);
  }
});

test("strict tag operations accept only full tags and exact purpose fields and reject shell-shaped or branch inputs", () => {
  const policy = {
    ...key,
    kind: "remoteTagProtectionSet",
    projectId: "p",
    remoteOid: fields.remoteOid,
    expectedRevision: null,
    status: "protected",
    reviewToken: "tag-review",
    confirm: true,
  };
  const deletion = {
    ...key,
    kind: "remoteTagDeleteReviewed",
    projectId: "p",
    remoteOid: fields.remoteOid,
    policyRevision: "policy-one",
    reviewToken: "tag-review",
    confirm: true,
  };
  for (const operation of [policy, deletion]) {
    expect(GitToolsOperationSchema.safeParse(operation).success).toBe(true);
    for (const changed of [
      { ref: "refs/heads/main" },
      { ref: "--all" },
      { ref: "refs/tags/release; rm" },
      { confirm: false },
      { rawArgs: ["push", "--mirror"] },
      { remoteOid: null },
      { destinationIdentity: "url" },
    ])
      expect(GitToolsOperationSchema.safeParse({ ...operation, ...changed }).success).toBe(false);
  }
  for (const kind of ["remoteTagProtectionPreview", "remoteTagDeletionPreview"])
    expect(GitToolsQuerySchema.safeParse({ kind, remote: key.remote, ref: key.ref }).success).toBe(
      true,
    );
});

test("tag result schemas cannot relabel branch completion or grant protected deletion", () => {
  const policy = {
    ...fields,
    purpose: "remote-tag-protection",
    status: "protected",
    revision: "policy-two",
  };
  const deletion = {
    ...fields,
    purpose: "remote-tag-deletion",
    remoteOid: null,
    selectedRemoteOid: fields.remoteOid,
    effect: "deleted",
    status: "unprotected",
    revision: "policy-one",
  };
  expect(GitToolsRemoteTagProtectionResultSchema.safeParse(policy).success).toBe(true);
  expect(GitToolsRemoteTagDeletionResultSchema.safeParse(deletion).success).toBe(true);
  for (const changed of [
    { ref: "refs/heads/main" },
    { purpose: "remote-branch-deletion" },
    { status: "protected" },
    { revision: null },
    { remoteOid: fields.remoteOid },
    { selectedRemoteOid: null },
  ])
    expect(
      GitToolsRemoteTagDeletionResultSchema.safeParse({ ...deletion, ...changed }).success,
    ).toBe(false);
});

test("internal tag deletion observations and results retain the exact unpeeled tag ref and object", () => {
  const page = {
    workspaceId: "w",
    remote: "origin",
    ref: key.ref,
    action: "remoteTagDelete",
    localOid: null,
    remoteOid: fields.remoteOid,
    reviewToken: "private-review",
    expiresAt: preview.expiresAt,
    eligibility: "ready",
  };
  expect(GitToolsRemotePublicationSchema.safeParse(page).success).toBe(true);
  expect(
    GitToolsRemotePublicationSchema.safeParse({
      ...page,
      remoteOid: null,
      eligibility: "remote-tag-absent",
    }).success,
  ).toBe(true);
  expect(
    GitToolsRemotePublicationSchema.safeParse({ ...page, ref: "refs/heads/main" }).success,
  ).toBe(false);
  expect(
    GitToolsRemotePublicationSchema.safeParse({ ...page, ref: `${key.ref}^{} ` }).success,
  ).toBe(false);
  const result = {
    workspaceId: "w",
    remote: "origin",
    ref: key.ref,
    action: "remoteTagDelete",
    localOid: null,
    remoteOid: null,
    selectedRemoteOid: fields.remoteOid,
    effect: "deleted",
  };
  expect(GitToolsRemotePublicationResultSchema.safeParse(result).success).toBe(true);
  expect(
    GitToolsRemotePublicationResultSchema.safeParse({ ...result, action: "tagPublish" }).success,
  ).toBe(false);
});
