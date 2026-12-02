import type {
  NativeArtifactExportInspection,
  NativeArtifactExportReceipt,
} from "@getpaseo/protocol/native-artifact-export";
export const source = { serverId: "windows", projectId: "source-project", workspaceId: "source" };
export const target = { serverId: "mac", projectId: "mac-project", workspaceId: "target" };
export const sourceReceipt = {
  version: 1 as const,
  source,
  target,
  transferId: "sync",
  digest: "a".repeat(64),
  files: 1,
  totalBytes: 1,
  acknowledgedAt: "2026-10-24T12:00:00.000Z",
};
export const scope = { source, target, nativeTargetId: "ios-app" };
export const selection = {
  selectionId: "selection",
  revision: "v1",
  nativeTargetId: "ios-app",
  scheme: "App",
  configuration: "Release" as const,
  profileRevision: null,
};
export const inspection: NativeArtifactExportInspection = {
  scope,
  intent: "ios-signed-export",
  sourceDigest: sourceReceipt.digest,
  selection,
  method: "development",
  requirements: [
    { id: "source", status: "ready", code: null, recoveryId: null },
    {
      id: "signing",
      status: "unknown",
      code: "NATIVE_EXPORT_SIGNING_REQUIRED",
      recoveryId: "show-signing-setup",
    },
  ],
  reviewId: "review",
  planDigest: "b".repeat(64),
  expiresAt: "2099-10-24T12:00:00.000Z",
  canExport: true,
};
export const receipt: NativeArtifactExportReceipt = {
  version: 1,
  operationId: "export",
  artifactId: "artifact",
  scope,
  source: {
    receipt: sourceReceipt,
    evidenceKind: "reviewed-source-association",
    compiledSourceAttestation: false,
  },
  selection,
  exportMethod: "development",
  toolchain: { xcodeVersion: "27.0", buildVersion: "18A1", fastlaneVersion: "2.228.0" },
  signing: { verified: true, teamId: "TEAM1" },
  artifact: { fileName: "app.ipa", size: 3, sha256: "c".repeat(64) },
  createdAt: "2026-10-24T12:00:00.000Z",
};
export const input = {
  scope,
  sourceReceipt,
  labels: {
    project: "A long project with a readable exported application name",
    mac: "My connected development Mac with a long name",
    target: "iOS app / Release",
  },
};
