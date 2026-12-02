import { z } from "zod";
import {
  CloudCheckpointContinuousSchema,
  CloudCheckpointPrepareSchema,
  CloudCheckpointReturnSchema,
  CloudCheckpointReviewActionSchema,
  CloudCheckpointRevisionActionSchema,
} from "./cloud-workspaces.js";

const id = z
  .string()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9][A-Za-z0-9._:-]*$/);
const hash = z.string().regex(/^[a-f0-9]{64}$/);
const instant = z.string().datetime({ offset: true });
const filePath = z
  .string()
  .min(1)
  .max(1024)
  .refine(
    (value) =>
      !value.startsWith("/") &&
      !value.includes("\\") &&
      !value.includes(":") &&
      !containsControlCharacter(value) &&
      value.split("/").every((part) => part !== "" && part !== "." && part !== ".."),
  );
function containsControlCharacter(value: string): boolean {
  for (const character of value) {
    const code = character.charCodeAt(0);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

export const CloudCheckpointScopeSchema = z
  .object({
    principalId: id,
    projectId: id,
    workspaceId: id,
    cloudComputerId: id,
  })
  .strict();
const git = z
  .object({
    head: z
      .string()
      .regex(/^[a-f0-9]{40,64}$/)
      .nullable(),
    branch: z.string().min(1).max(255).nullable(),
    dirty: z.boolean(),
    statusHash: hash,
  })
  .strict();
export const CloudCheckpointManifestSchema = z
  .object({
    version: z.literal(1),
    scope: CloudCheckpointScopeSchema,
    createdAt: instant,
    parentRevision: hash.nullable(),
    git,
    continuation: z
      .object({
        agentId: id,
        historyRevision: id,
        summarySha256: hash,
        summaryBytes: z.number().int().nonnegative().max(48000),
      })
      .strict()
      .nullable(),
    files: z
      .array(
        z
          .object({
            path: filePath,
            sha256: hash.nullable(),
            bytes: z.number().int().nonnegative().max(1048576),
          })
          .strict(),
      )
      .max(1000),
    totalBytes: z.number().int().nonnegative().max(16777216),
  })
  .strict();
export const CloudCheckpointReviewSchema = z
  .object({
    reviewId: id,
    revision: hash,
    manifest: CloudCheckpointManifestSchema,
    expiresAt: instant,
  })
  .strict();
export const CloudCheckpointCommitSchema = z
  .object({ revision: hash, manifest: CloudCheckpointManifestSchema })
  .strict();
export const CloudCheckpointSyncReceiptSchema = z
  .object({ revision: hash, syncedAt: instant })
  .strict();
export const CloudCheckpointStatusReportSchema = z
  .object({
    continuous: z
      .object({
        enabled: z.boolean(),
        intervalMs: z.number().int().positive().nullable(),
        paths: z.array(filePath).max(1000),
        lastError: z
          .string()
          .regex(/^[A-Z0-9_]{1,100}$/)
          .nullable(),
      })
      .strict(),
    lastSuccessfulSync: CloudCheckpointSyncReceiptSchema.nullable(),
  })
  .strict();
export const CloudCheckpointReturnReviewSchema = z
  .object({
    reviewId: id,
    departureRevision: hash,
    returnRevision: hash,
    localGit: git,
    cloudGit: git,
    gitConflict: z.boolean(),
    files: z
      .array(
        z
          .object({
            path: filePath,
            departureHash: hash.nullable(),
            localHash: hash.nullable(),
            cloudHash: hash.nullable(),
            action: z.enum(["unchanged", "apply", "conflict"]),
          })
          .strict(),
      )
      .max(1000),
    expiresAt: instant,
  })
  .strict();
export const CloudCheckpointReturnResultSchema = z
  .object({
    status: z.enum(["applied", "partial", "conflict"]),
    applied: z.array(filePath).max(1000),
    conflicts: z.array(filePath).max(1000),
    failed: z.array(filePath).max(1000),
    code: z
      .string()
      .regex(/^[A-Z0-9_]{1,100}$/)
      .optional(),
  })
  .strict();

// COMPAT(cloudProjectSync): added 2026-11-07; retain gate through 2027-11-07.
// Source-host automatic project sync. Only the host may report "up_to_date", after it
// verified the broker acknowledged the current eligible file set.
export const CloudProjectSyncStateSchema = z.enum([
  "off",
  "starting",
  "syncing",
  "up_to_date",
  "paused",
  "over_limit",
  "unavailable",
  "conflicts",
]);
export const CloudProjectSyncNotSyncedReasonSchema = z.enum([
  "excluded",
  "secret",
  "oversized",
  "blocked",
  "symlink",
  "unsupported_name",
  "case_collision",
  "over_limit",
]);
const syncCode = z
  .string()
  .regex(/^[A-Z0-9_]{1,100}$/)
  .nullable();
export const CloudProjectSyncReportSchema = z
  .object({
    state: CloudProjectSyncStateSchema,
    code: syncCode,
    consent: z
      .object({
        consentId: id,
        projectId: id,
        workspaceId: id,
        cloudComputerId: id,
        createdAt: instant,
      })
      .strict()
      .nullable(),
    lastVerifiedSync: CloudCheckpointSyncReceiptSchema.nullable(),
    syncedFiles: z.number().int().nonnegative(),
    syncedBytes: z.number().int().nonnegative(),
    notSynced: z
      .object({
        total: z.number().int().nonnegative(),
        excluded: z.number().int().nonnegative(),
        secret: z.number().int().nonnegative(),
        oversized: z.number().int().nonnegative(),
        blocked: z.number().int().nonnegative(),
        overLimit: z.number().int().nonnegative(),
        other: z.number().int().nonnegative(),
        entries: z
          .array(
            z.object({ path: filePath, reason: CloudProjectSyncNotSyncedReasonSchema }).strict(),
          )
          .max(200),
      })
      .strict(),
    returnRevision: hash.nullable(),
    conflicts: z.array(filePath).max(1000),
  })
  .strict();
export const CloudProjectSyncControlSchema = z
  .object({ operation: z.enum(["enable", "disable", "resume"]) })
  .strict();

/** Scope comes from the authenticated host session; never accept a principal from the client. */
export const CloudCheckpointHostRequestSchema = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("bind"),
      workspaceId: id,
      cloudComputerId: id,
      input: z.object({ bindingToken: z.string().min(32).max(256) }).strict(),
    })
    .strict(),
  z.object({ action: z.literal("status"), workspaceId: id, cloudComputerId: id }).strict(),
  // COMPAT(cloudCheckpointSafeReturn): added 2026-11-07; retain gate through 2027-11-07.
  z.object({ action: z.literal("latest"), workspaceId: id, cloudComputerId: id }).strict(),
  z
    .object({
      action: z.literal("return.sync"),
      workspaceId: id,
      cloudComputerId: id,
      input: CloudCheckpointReturnSchema,
    })
    .strict(),
  // COMPAT(cloudProjectSync): added 2026-11-07; retain gate through 2027-11-07.
  z.object({ action: z.literal("sync.status"), workspaceId: id, cloudComputerId: id }).strict(),
  z
    .object({
      action: z.literal("sync.control"),
      workspaceId: id,
      cloudComputerId: id,
      input: CloudProjectSyncControlSchema,
    })
    .strict(),
  z
    .object({
      action: z.literal("prepare"),
      workspaceId: id,
      cloudComputerId: id,
      input: CloudCheckpointPrepareSchema,
    })
    .strict(),
  z
    .object({
      action: z.literal("commit"),
      workspaceId: id,
      cloudComputerId: id,
      input: CloudCheckpointReviewActionSchema,
    })
    .strict(),
  z
    .object({
      action: z.enum(["upload", "download"]),
      workspaceId: id,
      cloudComputerId: id,
      input: CloudCheckpointRevisionActionSchema,
    })
    .strict(),
  z
    .object({
      action: z.literal("return.prepare"),
      workspaceId: id,
      cloudComputerId: id,
      input: CloudCheckpointReturnSchema,
    })
    .strict(),
  z
    .object({
      action: z.literal("return.apply"),
      workspaceId: id,
      cloudComputerId: id,
      input: CloudCheckpointReviewActionSchema,
    })
    .strict(),
  z
    .object({
      action: z.literal("continuous"),
      workspaceId: id,
      cloudComputerId: id,
      input: CloudCheckpointContinuousSchema,
    })
    .strict(),
]);
export type CloudCheckpointHostRequest = z.infer<typeof CloudCheckpointHostRequestSchema>;
export type CloudCheckpointScope = z.infer<typeof CloudCheckpointScopeSchema>;
export type CloudCheckpointManifest = z.infer<typeof CloudCheckpointManifestSchema>;
export type CloudCheckpointReview = z.infer<typeof CloudCheckpointReviewSchema>;
export type CloudCheckpointStatusReport = z.infer<typeof CloudCheckpointStatusReportSchema>;
export type CloudCheckpointReturnReview = z.infer<typeof CloudCheckpointReturnReviewSchema>;
export type CloudCheckpointReturnResult = z.infer<typeof CloudCheckpointReturnResultSchema>;
export type CloudProjectSyncState = z.infer<typeof CloudProjectSyncStateSchema>;
export type CloudProjectSyncReport = z.infer<typeof CloudProjectSyncReportSchema>;
export type CloudProjectSyncNotSyncedReason = z.infer<typeof CloudProjectSyncNotSyncedReasonSchema>;
