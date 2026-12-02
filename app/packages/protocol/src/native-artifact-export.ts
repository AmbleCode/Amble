import { z } from "zod";
import { ConnectedBuildPeerSchema, ConnectedBuildReceiptSchema } from "./connected-build.js";
import { FileDownloadCommandSchema, FileDownloadResultSchema } from "./file-download.js";
import { NativeBuildTimelineSchema } from "./native-preview-control.js";

export const NATIVE_ARTIFACT_EXPORT_LIMITS = Object.freeze({
  artifactBytes: 4 * 1024 ** 3,
  reviews: 8,
  jobs: 32,
  reviewMs: 10 * 60_000,
});
const id = z
  .string()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9][A-Za-z0-9_.:-]*$/u);
const digest = z.string().regex(/^[a-f0-9]{64}$/u);
const text = z
  .string()
  .min(1)
  .max(160)
  .refine((value) =>
    Array.from(value).every((character) => {
      const code = character.codePointAt(0)!;
      return code >= 32 && code !== 127 && character !== "/" && character !== "\\";
    }),
  );
export const NativeArtifactExportMethodSchema = z.enum(["development", "ad-hoc", "app-store"]);
export const NativeArtifactExportDiagnosticCodeSchema = z.enum([
  "NATIVE_EXPORT_DENIED",
  "NATIVE_EXPORT_UNAVAILABLE",
  "NATIVE_EXPORT_INVALID",
  "NATIVE_EXPORT_BUSY",
  "NATIVE_EXPORT_REVIEW_EXPIRED",
  "NATIVE_EXPORT_SOURCE_CHANGED",
  "NATIVE_EXPORT_TARGET_CHANGED",
  "NATIVE_EXPORT_SIGNING_REQUIRED",
  "NATIVE_EXPORT_STORAGE_UNAVAILABLE",
  "NATIVE_EXPORT_FAILED",
  "NATIVE_EXPORT_CANCELLED",
  "NATIVE_EXPORT_INCOMPLETE",
  "NATIVE_EXPORT_ARTIFACT_CHANGED",
  "NATIVE_EXPORT_LIMIT",
  "NATIVE_EXPORT_UNKNOWN",
]);
export const NativeArtifactExportScopeSchema = z
  .object({
    source: ConnectedBuildPeerSchema,
    target: ConnectedBuildPeerSchema,
    nativeTargetId: id,
  })
  .strict();
export const NativeArtifactExportSelectionSchema = z
  .object({
    selectionId: id,
    revision: id,
    nativeTargetId: id,
    scheme: text,
    configuration: z.literal("Release"),
    profileRevision: id.nullable(),
  })
  .strict();
export const NativeArtifactExportRequirementSchema = z
  .object({
    id: z.enum(["source", "macos", "xcode", "fastlane", "native-target", "signing", "storage"]),
    status: z.enum(["ready", "missing", "unknown", "unsupported", "not-required"]),
    code: NativeArtifactExportDiagnosticCodeSchema.nullable(),
    recoveryId: z
      .enum([
        "check-source-sync",
        "open-native-preview",
        "open-release-tools",
        "show-mac-toolchain-setup",
        "show-signing-setup",
        "check-build-storage",
      ])
      .nullable(),
  })
  .strict();
export const NativeArtifactExportInspectionSchema = z
  .object({
    scope: NativeArtifactExportScopeSchema,
    intent: z.literal("ios-signed-export"),
    sourceDigest: digest,
    selection: NativeArtifactExportSelectionSchema,
    method: NativeArtifactExportMethodSchema,
    requirements: z.array(NativeArtifactExportRequirementSchema).max(7),
    reviewId: id,
    planDigest: digest,
    expiresAt: z.string().datetime(),
    canExport: z.boolean(),
  })
  .strict();
export const NativeArtifactExportReceiptSchema = z
  .object({
    version: z.literal(1),
    operationId: id,
    artifactId: id,
    scope: NativeArtifactExportScopeSchema,
    source: z
      .object({
        receipt: ConnectedBuildReceiptSchema,
        evidenceKind: z.literal("reviewed-source-association"),
        compiledSourceAttestation: z.literal(false),
      })
      .strict(),
    selection: NativeArtifactExportSelectionSchema,
    exportMethod: NativeArtifactExportMethodSchema,
    toolchain: z.object({ xcodeVersion: text, buildVersion: text, fastlaneVersion: text }).strict(),
    signing: z
      .object({
        verified: z.literal(true),
        teamId: z
          .string()
          .regex(/^[A-Z0-9]{1,20}$/u)
          .optional(),
      })
      .strict(),
    artifact: z
      .object({
        fileName: z
          .string()
          .min(5)
          .max(160)
          .regex(/^[A-Za-z0-9][A-Za-z0-9_.-]*\.ipa$/u),
        size: z.number().int().positive().max(NATIVE_ARTIFACT_EXPORT_LIMITS.artifactBytes),
        sha256: digest,
      })
      .strict(),
    createdAt: z.string().datetime(),
  })
  .strict();
const operation = { operationId: id };
export const NativeArtifactExportActionSchema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("inspect"),
      targetId: id,
      method: NativeArtifactExportMethodSchema,
      sourceReceipt: ConnectedBuildReceiptSchema,
    })
    .strict(),
  z
    .object({ kind: z.literal("start"), ...operation, reviewId: id, confirm: z.literal(true) })
    .strict(),
  z.object({ kind: z.literal("status"), ...operation }).strict(),
  z.object({ kind: z.literal("cancel"), ...operation }).strict(),
  z.object({ kind: z.literal("prepare-download"), ...operation, artifactId: id }).strict(),
  z
    .object({
      kind: z.literal("download"),
      ...operation,
      artifactId: id,
      command: FileDownloadCommandSchema,
    })
    .strict(),
]);
export const NativeArtifactExportJobSchema = z
  .object({
    operationId: id,
    state: z.enum(["running", "completed", "cancelled", "failed", "unknown"]),
    code: NativeArtifactExportDiagnosticCodeSchema.nullable(),
    receipt: NativeArtifactExportReceiptSchema.nullable(),
    timeline: NativeBuildTimelineSchema.optional(),
  })
  .strict();
export const NativeArtifactExportResultSchema = z.discriminatedUnion("kind", [
  z
    .object({ kind: z.literal("reviewed"), inspection: NativeArtifactExportInspectionSchema })
    .strict(),
  z.object({ kind: z.literal("status"), job: NativeArtifactExportJobSchema }).strict(),
  z.object({ kind: z.literal("download-ready"), ...operation, artifactId: id, token: id }).strict(),
  z
    .object({
      kind: z.literal("download"),
      ...operation,
      artifactId: id,
      result: FileDownloadResultSchema,
    })
    .strict(),
  z.object({ kind: z.literal("failed"), code: NativeArtifactExportDiagnosticCodeSchema }).strict(),
]);
export const NativeArtifactExportRequestSchema = z
  .object({
    type: z.literal("native.artifact.export.request"),
    requestId: id,
    workspaceId: id,
    action: NativeArtifactExportActionSchema,
  })
  .strict();
export const NativeArtifactExportResponseSchema = z
  .object({
    type: z.literal("native.artifact.export.response"),
    payload: z
      .object({ requestId: id, workspaceId: id, result: NativeArtifactExportResultSchema })
      .strict(),
  })
  .strict();
export type NativeArtifactExportMethod = z.infer<typeof NativeArtifactExportMethodSchema>;
export type NativeArtifactExportDiagnosticCode = z.infer<
  typeof NativeArtifactExportDiagnosticCodeSchema
>;
export type NativeArtifactExportScope = z.infer<typeof NativeArtifactExportScopeSchema>;
export type NativeArtifactExportSelection = z.infer<typeof NativeArtifactExportSelectionSchema>;
export type NativeArtifactExportRequirement = z.infer<typeof NativeArtifactExportRequirementSchema>;
export type NativeArtifactExportInspection = z.infer<typeof NativeArtifactExportInspectionSchema>;
export type NativeArtifactExportReceipt = z.infer<typeof NativeArtifactExportReceiptSchema>;
export type NativeArtifactExportAction = z.infer<typeof NativeArtifactExportActionSchema>;
export type NativeArtifactExportJob = z.infer<typeof NativeArtifactExportJobSchema>;
export type NativeArtifactExportResult = z.infer<typeof NativeArtifactExportResultSchema>;
export type NativeArtifactExportRequest = z.infer<typeof NativeArtifactExportRequestSchema>;
export type NativeArtifactExportResponse = z.infer<typeof NativeArtifactExportResponseSchema>;
