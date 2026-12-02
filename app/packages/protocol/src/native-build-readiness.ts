import { z } from "zod";
import { ConnectedBuildPeerSchema, ConnectedBuildReceiptSchema } from "./connected-build.js";

const id = z
  .string()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9][A-Za-z0-9_.:-]*$/u);
const digest = z.string().regex(/^[a-f0-9]{64}$/u);
export const NativeBuildReadinessIntentSchema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("simulator-preview"),
      nativeTargetId: id,
      updateMode: z.enum(["live", "bundled"]).optional(),
    })
    .strict(),
  z
    .object({
      kind: z.literal("native-build"),
      nativeTargetId: id,
      configuration: z.enum(["Debug", "Release"]),
    })
    .strict(),
  z
    .object({
      kind: z.literal("ios-signed-export"),
      nativeTargetId: id,
      method: z.enum(["development", "ad-hoc", "app-store"]),
    })
    .strict(),
]);
export const NativeBuildReadinessBindingSchema = z
  .object({
    source: ConnectedBuildPeerSchema,
    target: ConnectedBuildPeerSchema,
    sourceDigest: digest.nullable(),
    intent: NativeBuildReadinessIntentSchema,
  })
  .strict();
export const NativeBuildReadinessStatusSchema = z.enum([
  "ready",
  "missing",
  "unknown",
  "unsupported",
  "not-required",
]);
export const NativeBuildReadinessItemIdSchema = z.enum([
  "macos",
  "source",
  "configuration",
  "native-target",
  "xcode",
  "xcode-first-launch",
  "simulator-runtime",
  "project-dependencies",
  "cocoapods",
  "storage",
  "desktop-session",
  "signing",
  "fastlane",
  "flutter-sdk",
  "flutter-engine-artifacts",
  "flutter-packages",
  "flutter-native-project",
  "flutter-native-dependencies",
]);
export const NativeBuildReadinessDiagnosticCodeSchema = z.enum([
  "NATIVE_BUILD_READINESS_CHECKED",
  "NATIVE_BUILD_READINESS_MISSING",
  "NATIVE_BUILD_READINESS_UNKNOWN",
  "NATIVE_BUILD_READINESS_UNSUPPORTED",
  "NATIVE_BUILD_READINESS_NOT_REQUIRED",
  "NATIVE_BUILD_READINESS_DENIED",
  "NATIVE_BUILD_READINESS_INVALID",
  "NATIVE_BUILD_READINESS_BUSY",
  "NATIVE_BUILD_READINESS_CANCELLED",
  "NATIVE_BUILD_READINESS_TIMEOUT",
  "NATIVE_BUILD_READINESS_PROBE_FAILED",
  "NATIVE_BUILD_READINESS_SOURCE_CHANGED",
  "NATIVE_BUILD_READINESS_TARGET_CHANGED",
  "NATIVE_BUILD_READINESS_SOURCE_EXCLUDED",
  "NATIVE_BUILD_READINESS_DEPENDENCIES_INCOMPLETE",
  "NATIVE_BUILD_READINESS_STORAGE_UNAVAILABLE",
]);
export const NativeBuildReadinessRecoverySchema = z.enum([
  "check-source-sync",
  "open-native-preview",
  "open-project-setup",
  "open-release-tools",
  "show-mac-toolchain-setup",
  "show-signing-setup",
  "check-build-storage",
  "install-flutter",
  "prepare-flutter-packages",
  "prepare-native-project",
  "select-supported-host",
  "retry-readiness",
]);
export const NativeBuildReadinessRequirementSchema = z
  .object({
    id: NativeBuildReadinessItemIdSchema,
    status: NativeBuildReadinessStatusSchema,
    required: z.boolean(),
    code: NativeBuildReadinessDiagnosticCodeSchema,
    recovery: NativeBuildReadinessRecoverySchema.nullable(),
  })
  .strict();
export const NativeBuildReadinessReportSchema = z
  .object({
    kind: z.literal("report"),
    inspectionId: z.string().uuid(),
    binding: NativeBuildReadinessBindingSchema,
    selectionRevision: id,
    checkedAt: z.string().datetime(),
    status: z.enum(["ready", "needs-setup", "unavailable", "unsupported"]),
    requirements: z.array(NativeBuildReadinessRequirementSchema).min(1).max(32),
  })
  .strict();
export const NativeBuildReadinessResultSchema = z.discriminatedUnion("kind", [
  NativeBuildReadinessReportSchema,
  z.object({ kind: z.literal("cancelled"), inspectionId: z.string().uuid() }).strict(),
  z
    .object({
      kind: z.literal("failed"),
      inspectionId: z.string().uuid(),
      code: NativeBuildReadinessDiagnosticCodeSchema,
    })
    .strict(),
]);
const common = {
  requestId: id,
  inspectionId: z.string().uuid(),
  workspaceId: id,
  binding: NativeBuildReadinessBindingSchema,
};
export const NativeBuildReadinessInspectRequestSchema = z
  .object({
    type: z.literal("native.build.readiness.inspect.request"),
    ...common,
    sourceReceipt: ConnectedBuildReceiptSchema.nullable(),
  })
  .strict();
export const NativeBuildReadinessCancelRequestSchema = z
  .object({
    type: z.literal("native.build.readiness.cancel.request"),
    ...common,
  })
  .strict();
export const NativeBuildReadinessRequestSchema = z.discriminatedUnion("type", [
  NativeBuildReadinessInspectRequestSchema,
  NativeBuildReadinessCancelRequestSchema,
]);
const payload = z
  .object({
    requestId: id,
    workspaceId: id,
    result: NativeBuildReadinessResultSchema,
  })
  .strict();
export const NativeBuildReadinessInspectResponseSchema = z
  .object({
    type: z.literal("native.build.readiness.inspect.response"),
    payload,
  })
  .strict();
export const NativeBuildReadinessCancelResponseSchema = z
  .object({
    type: z.literal("native.build.readiness.cancel.response"),
    payload,
  })
  .strict();
export const NativeBuildReadinessResponseSchema = z.discriminatedUnion("type", [
  NativeBuildReadinessInspectResponseSchema,
  NativeBuildReadinessCancelResponseSchema,
]);
export type NativeBuildReadinessIntent = z.infer<typeof NativeBuildReadinessIntentSchema>;
export type NativeBuildReadinessBinding = z.infer<typeof NativeBuildReadinessBindingSchema>;
export type NativeBuildReadinessStatus = z.infer<typeof NativeBuildReadinessStatusSchema>;
export type NativeBuildReadinessItemId = z.infer<typeof NativeBuildReadinessItemIdSchema>;
export type NativeBuildReadinessDiagnosticCode = z.infer<
  typeof NativeBuildReadinessDiagnosticCodeSchema
>;
export type NativeBuildReadinessRecovery = z.infer<typeof NativeBuildReadinessRecoverySchema>;
export type NativeBuildReadinessRequirement = z.infer<typeof NativeBuildReadinessRequirementSchema>;
export type NativeBuildReadinessReport = z.infer<typeof NativeBuildReadinessReportSchema>;
export type NativeBuildReadinessResult = z.infer<typeof NativeBuildReadinessResultSchema>;
export type NativeBuildReadinessRequest = z.infer<typeof NativeBuildReadinessRequestSchema>;
export type NativeBuildReadinessResponse = z.infer<typeof NativeBuildReadinessResponseSchema>;

export function sameNativeBuildReadinessBinding(
  a: NativeBuildReadinessBinding,
  b: NativeBuildReadinessBinding,
): boolean {
  const peer = (x: typeof a.source, y: typeof b.source) =>
    x.serverId === y.serverId && x.projectId === y.projectId && x.workspaceId === y.workspaceId;
  if (
    !peer(a.source, b.source) ||
    !peer(a.target, b.target) ||
    a.sourceDigest !== b.sourceDigest ||
    a.intent.kind !== b.intent.kind ||
    a.intent.nativeTargetId !== b.intent.nativeTargetId
  )
    return false;
  if (a.intent.kind === "simulator-preview" && b.intent.kind === "simulator-preview")
    return a.intent.updateMode === b.intent.updateMode;
  if (a.intent.kind === "native-build" && b.intent.kind === "native-build")
    return a.intent.configuration === b.intent.configuration;
  return (
    a.intent.kind === "ios-signed-export" &&
    b.intent.kind === "ios-signed-export" &&
    a.intent.method === b.intent.method
  );
}
export function nativeBuildReadinessAggregate(
  items: readonly NativeBuildReadinessRequirement[],
): NativeBuildReadinessReport["status"] {
  const required = items.filter((item) => item.required);
  if (required.some((item) => item.status === "unsupported")) return "unsupported";
  if (
    !required.length ||
    required.some((item) => item.status === "unknown" || item.status === "not-required")
  )
    return "unavailable";
  if (required.some((item) => item.status === "missing")) return "needs-setup";
  return "ready";
}
