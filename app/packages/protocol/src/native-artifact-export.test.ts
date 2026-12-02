import { expect, test } from "vitest";
import {
  NativeArtifactExportRequestSchema,
  NativeArtifactExportReceiptSchema,
  NativeArtifactExportResponseSchema,
  NativeArtifactExportSelectionSchema,
  NATIVE_ARTIFACT_EXPORT_LIMITS,
} from "./native-artifact-export.js";
const peer = { serverId: "mac", projectId: "project", workspaceId: "workspace" };
const sourceReceipt = {
  version: 1,
  source: peer,
  target: peer,
  transferId: "transfer",
  digest: "a".repeat(64),
  files: 1,
  totalBytes: 1,
  acknowledgedAt: new Date().toISOString(),
};
const request = {
  type: "native.artifact.export.request",
  requestId: "request",
  workspaceId: "workspace",
  action: { kind: "inspect", targetId: "target", method: "development", sourceReceipt },
};
test("selection text retains Unicode while rejecting path separators and embedded controls", () => {
  const selection = {
    selectionId: "selection",
    revision: "v1",
    nativeTargetId: "ios",
    scheme: "App",
    configuration: "Release",
    profileRevision: null,
  };
  for (const scheme of ["App", "Lyré", "应用", "🚀"])
    expect(NativeArtifactExportSelectionSchema.safeParse({ ...selection, scheme }).success).toBe(
      true,
    );
  for (const code of [...Array.from({ length: 32 }, (_, index) => index), 127, 47, 92])
    expect(
      NativeArtifactExportSelectionSchema.safeParse({
        ...selection,
        scheme: `App${String.fromCharCode(code)}Name`,
      }).success,
    ).toBe(false);
});
test("strict new envelope is bounded and never accepts commands, paths or credentials", () => {
  expect(NativeArtifactExportRequestSchema.safeParse(request).success).toBe(true);
  for (const action of [
    { ...request.action, command: "deliver" },
    { ...request.action, method: "enterprise" },
    { ...request.action, sourceReceipt: { ...sourceReceipt, digest: "invalid" } },
  ])
    expect(NativeArtifactExportRequestSchema.safeParse({ ...request, action }).success).toBe(false);
  expect(
    NativeArtifactExportResponseSchema.safeParse({
      type: "native.artifact.export.response",
      payload: {
        requestId: "request",
        workspaceId: "workspace",
        result: { kind: "failed", code: "NATIVE_EXPORT_DENIED" },
      },
    }).success,
  ).toBe(true);
});
test("receipts distinguish reviewed source from actual signed artifact and reject unsafe/oversized names", () => {
  const receipt = {
    version: 1,
    operationId: "export",
    artifactId: "artifact",
    scope: { source: peer, target: peer, nativeTargetId: "ios" },
    source: {
      receipt: sourceReceipt,
      evidenceKind: "reviewed-source-association",
      compiledSourceAttestation: false,
    },
    selection: {
      selectionId: "selection",
      revision: "v1",
      nativeTargetId: "ios",
      scheme: "App",
      configuration: "Release",
      profileRevision: null,
    },
    exportMethod: "app-store",
    toolchain: { xcodeVersion: "27.0", buildVersion: "18A1", fastlaneVersion: "2.228" },
    signing: { verified: true },
    artifact: { fileName: "app.ipa", size: 8, sha256: "b".repeat(64) },
    createdAt: new Date().toISOString(),
  };
  expect(NativeArtifactExportReceiptSchema.safeParse(receipt).success).toBe(true);
  for (const artifact of [
    { ...receipt.artifact, fileName: "../app.ipa" },
    { ...receipt.artifact, size: NATIVE_ARTIFACT_EXPORT_LIMITS.artifactBytes + 1 },
    { ...receipt.artifact, sha256: "invalid" },
  ])
    expect(NativeArtifactExportReceiptSchema.safeParse({ ...receipt, artifact }).success).toBe(
      false,
    );
  expect(
    NativeArtifactExportReceiptSchema.safeParse({
      ...receipt,
      source: { ...receipt.source, compiledSourceAttestation: true },
    }).success,
  ).toBe(false);
});
