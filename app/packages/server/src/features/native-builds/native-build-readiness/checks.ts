import {
  type NativeBuildReadinessBinding,
  type NativeBuildReadinessRequirement,
  type NativeBuildReadinessItemId,
  type NativeBuildReadinessStatus,
  type NativeBuildReadinessRecovery,
} from "@getpaseo/protocol/native-build-readiness";
import type { ResolvedNativeBuildReadinessContext } from "./types.js";

export function readinessRequirement(
  id: NativeBuildReadinessItemId,
  status: NativeBuildReadinessStatus,
  recovery: NativeBuildReadinessRecovery | null = null,
  required = true,
): NativeBuildReadinessRequirement {
  const codes = {
    ready: "NATIVE_BUILD_READINESS_CHECKED",
    missing: "NATIVE_BUILD_READINESS_MISSING",
    unknown: "NATIVE_BUILD_READINESS_UNKNOWN",
    unsupported: "NATIVE_BUILD_READINESS_UNSUPPORTED",
    "not-required": "NATIVE_BUILD_READINESS_NOT_REQUIRED",
  } as const;
  return { id, status, required, code: codes[status], recovery };
}
export function sameReadinessPeer(
  a: NativeBuildReadinessBinding["source"],
  b: NativeBuildReadinessBinding["source"],
): boolean {
  return (
    a.serverId === b.serverId && a.projectId === b.projectId && a.workspaceId === b.workspaceId
  );
}
export function expectedReadinessItems(
  context: ResolvedNativeBuildReadinessContext,
): NativeBuildReadinessItemId[] {
  const items: NativeBuildReadinessItemId[] = [
    "source",
    "configuration",
    "native-target",
    "project-dependencies",
    "storage",
  ];
  if (context.selection.platform === "ios") items.push("macos", "xcode", "xcode-first-launch");
  if (context.selection.requiresSimulator) items.push("simulator-runtime");
  if (context.selection.requiresDesktopSession) items.push("desktop-session");
  if (context.selection.requiresSigning) items.push("signing");
  if (context.binding.intent.kind === "ios-signed-export") items.push("fastlane");
  if (context.selection.framework === "flutter")
    items.push(
      "flutter-sdk",
      "flutter-engine-artifacts",
      "flutter-packages",
      "flutter-native-project",
      "flutter-native-dependencies",
    );
  return items;
}
export function reconcileReadinessItems(
  context: ResolvedNativeBuildReadinessContext,
  rows: NativeBuildReadinessRequirement[],
): NativeBuildReadinessRequirement[] {
  const merged = new Map<NativeBuildReadinessItemId, NativeBuildReadinessRequirement>();
  for (const row of rows) {
    const previous = merged.get(row.id);
    if (previous && previous.status !== row.status)
      merged.set(
        row.id,
        readinessRequirement(
          row.id,
          "unknown",
          "retry-readiness",
          previous.required || row.required,
        ),
      );
    else merged.set(row.id, { ...row, required: row.required || previous?.required === true });
  }
  for (const id of expectedReadinessItems(context)) {
    const existing = merged.get(id);
    merged.set(
      id,
      existing
        ? {
            ...existing,
            required: !(existing.status === "not-required" && id === "project-dependencies"),
          }
        : readinessRequirement(id, "unknown", "retry-readiness"),
    );
  }
  if (!context.selection.requiresSigning && context.binding.intent.kind !== "ios-signed-export")
    merged.set("signing", readinessRequirement("signing", "not-required", null, false));
  if (!context.selection.requiresSimulator)
    merged.set(
      "simulator-runtime",
      readinessRequirement("simulator-runtime", "not-required", null, false),
    );
  if (!context.selection.requiresDesktopSession)
    merged.set(
      "desktop-session",
      readinessRequirement("desktop-session", "not-required", null, false),
    );
  return [...merged.values()];
}
