import type { NativeArtifactExportInspection } from "@getpaseo/protocol/native-artifact-export";
import type { FlutterReadinessResult } from "../../app-development/native-app-preview/index.js";
import type {
  NativeBuildReadinessItemId,
  NativeBuildReadinessRequirement,
  NativeBuildReadinessRecovery,
} from "@getpaseo/protocol/native-build-readiness";
import type { ResolvedNativeBuildReadinessContext } from "./types.js";
import { readinessRequirement, sameReadinessPeer } from "./checks.js";

export function adaptNativeArtifactExportInspection(
  context: ResolvedNativeBuildReadinessContext,
  inspection: NativeArtifactExportInspection,
): NativeBuildReadinessRequirement[] {
  if (
    context.binding.intent.kind !== "ios-signed-export" ||
    inspection.intent !== "ios-signed-export" ||
    !sameReadinessPeer(context.binding.source, inspection.scope.source) ||
    !sameReadinessPeer(context.binding.target, inspection.scope.target) ||
    inspection.scope.nativeTargetId !== context.selection.nativeTargetId ||
    inspection.sourceDigest !== context.binding.sourceDigest ||
    inspection.method !== context.binding.intent.method ||
    inspection.selection.nativeTargetId !== context.selection.nativeTargetId ||
    inspection.selection.revision !== context.selection.revision
  )
    throw new Error("NATIVE_BUILD_READINESS_TARGET_CHANGED");
  // The export owner proves fixed-profile or automatic signing. A null fixed
  // profile is neither proof nor a denial of its separately established evidence.
  return inspection.requirements.map((item) =>
    readinessRequirement(item.id, item.status, item.recoveryId, item.status !== "not-required"),
  );
}
export function adaptFlutterReadiness(
  context: ResolvedNativeBuildReadinessContext,
  result: FlutterReadinessResult,
): NativeBuildReadinessRequirement[] {
  if (context.selection.framework !== "flutter" || result.requirements.length > 8)
    throw new Error("NATIVE_BUILD_READINESS_INVALID");
  const ids = {
    sdk: "flutter-sdk",
    "engine-artifacts": "flutter-engine-artifacts",
    packages: "flutter-packages",
    "native-project": "flutter-native-project",
    "native-dependencies": "flutter-native-dependencies",
  } satisfies Record<string, NativeBuildReadinessItemId>;
  const rows: NativeBuildReadinessRequirement[] = [];
  for (const item of result.requirements) {
    if (item.platform && item.platform !== context.selection.platform) continue;
    const id = ids[item.id];
    if (!id) throw new Error("NATIVE_BUILD_READINESS_INVALID");
    rows.push(
      readinessRequirement(
        id,
        item.status,
        item.recovery === "none" ? null : (item.recovery as NativeBuildReadinessRecovery),
      ),
    );
  }
  const packages = rows.find((item) => item.id === "flutter-packages");
  const project = rows.find((item) => item.id === "flutter-native-project");
  rows.push(
    readinessRequirement(
      "project-dependencies",
      packages?.status ?? "unknown",
      packages?.recovery ?? "prepare-flutter-packages",
    ),
  );
  rows.push(
    readinessRequirement(
      "configuration",
      project?.status ?? "unknown",
      project?.recovery ?? "prepare-native-project",
    ),
  );
  return rows;
}
