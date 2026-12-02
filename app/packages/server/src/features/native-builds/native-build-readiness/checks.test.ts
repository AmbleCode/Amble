import { expect, test } from "vitest";
import { adaptFlutterReadiness, adaptNativeArtifactExportInspection } from "./adapters.js";
import { NativeArtifactExportInspectionSchema } from "@getpaseo/protocol/native-artifact-export";
import { binding, context } from "./test-fixtures.js";

test("passive Flutter requirements preserve unknown and exclude another selected platform", () => {
  const ctx = context();
  ctx.selection.framework = "flutter";
  const rows = adaptFlutterReadiness(ctx, {
    ready: false,
    requirements: [
      { id: "sdk", status: "ready", code: "FLUTTER_READY", recovery: "none" },
      {
        id: "packages",
        status: "unknown",
        code: "FLUTTER_UNVERIFIED",
        recovery: "prepare-flutter-packages",
      },
      {
        id: "native-project",
        status: "missing",
        code: "FLUTTER_MISSING",
        recovery: "prepare-native-project",
        platform: "android",
      },
    ],
  });
  expect(rows).toContainEqual(
    expect.objectContaining({ id: "flutter-packages", status: "unknown" }),
  );
  expect(rows.some((row) => row.id === "flutter-native-project")).toBe(false);
});
test("export adapter binds method/source/selection and accepts proven automatic signing without a fixed profile", () => {
  const selected = {
    ...binding,
    sourceDigest: "a".repeat(64),
    intent: {
      kind: "ios-signed-export" as const,
      nativeTargetId: "ios_target",
      method: "development" as const,
    },
  };
  const ctx = context(undefined, selected);
  ctx.selection.configuration = "Release";
  ctx.selection.requiresSigning = true;
  const inspection = NativeArtifactExportInspectionSchema.parse({
    scope: { source: selected.source, target: selected.target, nativeTargetId: "ios_target" },
    intent: "ios-signed-export",
    sourceDigest: selected.sourceDigest,
    selection: {
      selectionId: "selection",
      revision: ctx.selection.revision,
      nativeTargetId: "ios_target",
      scheme: "Example",
      configuration: "Release",
      profileRevision: null,
    },
    method: "development",
    requirements: [{ id: "signing", status: "ready", code: null, recoveryId: null }],
    reviewId: "review",
    planDigest: "b".repeat(64),
    expiresAt: "2026-10-24T13:00:00.000Z",
    canExport: true,
  });
  expect(adaptNativeArtifactExportInspection(ctx, inspection)).toContainEqual(
    expect.objectContaining({ id: "signing", status: "ready" }),
  );
  expect(() =>
    adaptNativeArtifactExportInspection(ctx, { ...inspection, method: "app-store" }),
  ).toThrow("NATIVE_BUILD_READINESS_TARGET_CHANGED");
  expect(() =>
    adaptNativeArtifactExportInspection(ctx, { ...inspection, sourceDigest: "c".repeat(64) }),
  ).toThrow("NATIVE_BUILD_READINESS_TARGET_CHANGED");
  expect(() =>
    adaptNativeArtifactExportInspection(ctx, {
      ...inspection,
      selection: { ...inspection.selection, revision: "other" },
    }),
  ).toThrow("NATIVE_BUILD_READINESS_TARGET_CHANGED");
});
