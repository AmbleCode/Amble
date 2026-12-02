import { describe, expect, it } from "vitest";
import {
  CONNECTED_BUILD_LIMITS,
  ConnectedBuildRequestSchema,
  ConnectedBuildResponseSchema,
  ConnectedBuildManifestSchema,
} from "./connected-build.js";

const source = {
  serverId: "windows",
  projectId: "source-project",
  workspaceId: "source-workspace",
};
const target = { serverId: "mac", projectId: "target-project", workspaceId: "target-workspace" };
const manifest = {
  version: 1,
  source,
  target,
  files: [{ path: "ios/App.swift", bytes: 8, sha256: "a".repeat(64), mode: 0o644 }],
  totalBytes: 8,
};
describe("connected build strict contract", () => {
  it("admits native source manifests and fixed operations without commands or roots", () => {
    expect(
      ConnectedBuildRequestSchema.safeParse({
        type: "connected.build.request",
        requestId: "request",
        workspaceId: target.workspaceId,
        action: { kind: "review", manifest, digest: "b".repeat(64) },
      }).success,
    ).toBe(true);
    for (const extra of [
      { root: "/tmp" },
      { command: "xcodebuild" },
      { env: { TOKEN: "value" } },
      { principalId: "owner" },
    ]) {
      expect(
        ConnectedBuildRequestSchema.safeParse({
          type: "connected.build.request",
          requestId: "request",
          workspaceId: target.workspaceId,
          action: { kind: "capture", target, ...extra },
        }).success,
      ).toBe(false);
    }
  });
  it("bounds manifests, chunks and executable modes", () => {
    expect(
      ConnectedBuildManifestSchema.safeParse({
        ...manifest,
        files: [{ ...manifest.files[0], mode: 0o777 }],
      }).success,
    ).toBe(false);
    expect(
      ConnectedBuildManifestSchema.safeParse({
        ...manifest,
        totalBytes: CONNECTED_BUILD_LIMITS.totalBytes + 1,
      }).success,
    ).toBe(false);
    expect(
      ConnectedBuildRequestSchema.safeParse({
        type: "connected.build.request",
        requestId: "request",
        workspaceId: "workspace",
        action: {
          kind: "chunk",
          transferId: "transfer",
          path: "file",
          offset: 0,
          contentBase64: "x".repeat(CONNECTED_BUILD_LIMITS.chunkBytes * 2),
        },
      }).success,
    ).toBe(false);
  });
  it("requires explicit confirmation and rejects extra response disclosures", () => {
    expect(
      ConnectedBuildRequestSchema.safeParse({
        type: "connected.build.request",
        requestId: "request",
        workspaceId: "workspace",
        action: { kind: "commit", transferId: "transfer" },
      }).success,
    ).toBe(false);
    expect(
      ConnectedBuildResponseSchema.safeParse({
        type: "connected.build.response",
        payload: {
          requestId: "request",
          workspaceId: "workspace",
          result: { kind: "failed", code: "CONNECTED_BUILD_DENIED", stderr: "private" },
        },
      }).success,
    ).toBe(false);
  });
});
