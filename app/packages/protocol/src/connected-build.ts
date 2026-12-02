import { z } from "zod";

export const CONNECTED_BUILD_LIMITS = Object.freeze({
  files: 4096,
  fileBytes: 8 * 1024 * 1024,
  totalBytes: 64 * 1024 * 1024,
  chunkBytes: 64 * 1024,
  pathBytes: 512,
  lifetimeMs: 10 * 60 * 1000,
  transfers: 4,
});
const id = z
  .string()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9][A-Za-z0-9_.:-]*$/u);
const digest = z.string().regex(/^[a-f0-9]{64}$/u);
export const ConnectedBuildPeerSchema = z
  .object({
    serverId: id,
    projectId: id,
    workspaceId: id,
  })
  .strict();
export const ConnectedBuildFileSchema = z
  .object({
    path: z.string().min(1).max(CONNECTED_BUILD_LIMITS.pathBytes),
    sha256: digest,
    bytes: z.number().int().nonnegative().max(CONNECTED_BUILD_LIMITS.fileBytes),
    mode: z.union([z.literal(0o644), z.literal(0o755)]),
  })
  .strict();
export const ConnectedBuildManifestSchema = z
  .object({
    version: z.literal(1),
    source: ConnectedBuildPeerSchema,
    target: ConnectedBuildPeerSchema,
    files: z.array(ConnectedBuildFileSchema).max(CONNECTED_BUILD_LIMITS.files),
    totalBytes: z.number().int().nonnegative().max(CONNECTED_BUILD_LIMITS.totalBytes),
  })
  .strict();
export const ConnectedBuildDiagnosticCodeSchema = z.enum([
  "CONNECTED_BUILD_DENIED",
  "CONNECTED_BUILD_UNAVAILABLE",
  "CONNECTED_BUILD_INVALID",
  "CONNECTED_BUILD_LIMIT",
  "CONNECTED_BUILD_PRIVATE_FILE",
  "CONNECTED_BUILD_UNSAFE_PATH",
  "CONNECTED_BUILD_SOURCE_CHANGED",
  "CONNECTED_BUILD_TARGET_CHANGED",
  "CONNECTED_BUILD_CONFLICT",
  "CONNECTED_BUILD_TAMPERED",
  "CONNECTED_BUILD_EXPIRED",
  "CONNECTED_BUILD_CANCELLED",
  "CONNECTED_BUILD_INCOMPLETE",
  "CONNECTED_BUILD_STORAGE_FAILED",
  "CONNECTED_BUILD_BUSY",
]);
export const ConnectedBuildExclusionsSchema = z
  .object({
    localPaths: z
      .number()
      .int()
      .nonnegative()
      .max(CONNECTED_BUILD_LIMITS.files * 4),
    privatePaths: z
      .number()
      .int()
      .nonnegative()
      .max(CONNECTED_BUILD_LIMITS.files * 4),
    blockedSourcePaths: z
      .number()
      .int()
      .nonnegative()
      .max(CONNECTED_BUILD_LIMITS.files * 4),
  })
  .strict();
const transfer = z.object({ transferId: id });
const sequence = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
export const ConnectedBuildActionSchema = z.discriminatedUnion("kind", [
  z
    .object({ kind: z.literal("watch-start"), includeLiveSync: z.literal(true), snapshotId: id })
    .strict(),
  z.object({ kind: z.literal("watch-ack"), watchId: id, sequence }).strict(),
  z.object({ kind: z.literal("watch-stop"), watchId: id }).strict(),
  z.object({ kind: z.literal("capture"), target: ConnectedBuildPeerSchema }).strict(),
  z
    .object({
      kind: z.literal("read"),
      snapshotId: id,
      path: z.string().min(1).max(512),
      offset: z.number().int().nonnegative(),
    })
    .strict(),
  z.object({ kind: z.literal("verify"), snapshotId: id }).strict(),
  z.object({ kind: z.literal("release"), snapshotId: id }).strict(),
  z.object({ kind: z.literal("review"), manifest: ConnectedBuildManifestSchema, digest }).strict(),
  z.object({ kind: z.literal("verify-target"), source: ConnectedBuildPeerSchema, digest }).strict(),
  transfer
    .extend({
      kind: z.literal("chunk"),
      path: z.string().min(1).max(512),
      offset: z.number().int().nonnegative(),
      contentBase64: z.string().max(Math.ceil(CONNECTED_BUILD_LIMITS.chunkBytes / 3) * 4),
    })
    .strict(),
  transfer
    .extend({
      kind: z.literal("commit"),
      confirm: z.literal(true),
      includeLiveSync: z.literal(true).optional(),
    })
    .strict(),
  transfer.extend({ kind: z.literal("cancel") }).strict(),
  z.object({ kind: z.literal("status"), source: ConnectedBuildPeerSchema }).strict(),
  z
    .object({
      kind: z.literal("recover"),
      source: ConnectedBuildPeerSchema,
      confirm: z.literal(true),
    })
    .strict(),
]);
export const ConnectedBuildReceiptSchema = z
  .object({
    version: z.literal(1),
    transferId: id,
    digest,
    source: ConnectedBuildPeerSchema,
    target: ConnectedBuildPeerSchema,
    files: z.number().int().nonnegative().max(CONNECTED_BUILD_LIMITS.files),
    totalBytes: z.number().int().nonnegative().max(CONNECTED_BUILD_LIMITS.totalBytes),
    acknowledgedAt: z.string().datetime(),
  })
  .strict();
export const ConnectedBuildResultSchema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("watching"),
      watchId: id,
      source: ConnectedBuildPeerSchema,
      target: ConnectedBuildPeerSchema,
      digest,
      sequence: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
    })
    .strict(),
  z
    .object({
      kind: z.literal("captured"),
      snapshotId: id,
      manifest: ConnectedBuildManifestSchema,
      digest,
      exclusions: ConnectedBuildExclusionsSchema,
      modePolicy: z.enum(["posix", "windows-wrappers"]),
      expiresAt: z.string().datetime(),
    })
    .strict(),
  z
    .object({
      kind: z.literal("bytes"),
      snapshotId: id,
      path: z.string(),
      offset: z.number().int().nonnegative(),
      contentBase64: z.string().max(Math.ceil(CONNECTED_BUILD_LIMITS.chunkBytes / 3) * 4),
      done: z.boolean(),
    })
    .strict(),
  z.object({ kind: z.literal("verified"), snapshotId: id, digest }).strict(),
  z
    .object({
      kind: z.literal("reviewed"),
      transferId: id,
      needed: z.array(z.string()).max(CONNECTED_BUILD_LIMITS.files),
      conflicts: z.array(z.string()).max(CONNECTED_BUILD_LIMITS.files),
      removed: z.array(z.string()).max(CONNECTED_BUILD_LIMITS.files),
      expiresAt: z.string().datetime(),
    })
    .strict(),
  z
    .object({
      kind: z.literal("accepted"),
      transferId: id,
      path: z.string(),
      offset: z.number().int().nonnegative(),
    })
    .strict(),
  z.object({ kind: z.literal("committed"), receipt: ConnectedBuildReceiptSchema }).strict(),
  z.object({ kind: z.literal("target-verified"), receipt: ConnectedBuildReceiptSchema }).strict(),
  z
    .object({
      kind: z.literal("status"),
      receipt: ConnectedBuildReceiptSchema.nullable(),
      incomplete: z.boolean(),
      pendingDigest: digest.nullable(),
      pendingTransferId: id.nullable(),
    })
    .strict(),
  z.object({ kind: z.literal("cancelled") }).strict(),
  z
    .object({
      kind: z.literal("failed"),
      code: ConnectedBuildDiagnosticCodeSchema,
      conflicts: z.array(z.string()).max(CONNECTED_BUILD_LIMITS.files).optional(),
    })
    .strict(),
]);
export const ConnectedBuildRequestSchema = z
  .object({
    type: z.literal("connected.build.request"),
    requestId: id,
    workspaceId: id,
    action: ConnectedBuildActionSchema,
  })
  .strict();
export const ConnectedBuildResponseSchema = z
  .object({
    type: z.literal("connected.build.response"),
    payload: z
      .object({ requestId: id, workspaceId: id, result: ConnectedBuildResultSchema })
      .strict(),
  })
  .strict();
export const ConnectedBuildWatchEventSchema = z
  .object({
    type: z.literal("connected.build.watch"),
    payload: z
      .object({
        subscriptionId: id,
        workspaceId: id,
        source: ConnectedBuildPeerSchema,
        target: ConnectedBuildPeerSchema,
        sequence,
        state: z.enum(["changed", "paused"]),
        code: ConnectedBuildDiagnosticCodeSchema.optional(),
      })
      .strict(),
  })
  .strict();
export type ConnectedBuildWatchEvent = z.infer<typeof ConnectedBuildWatchEventSchema>;
export type ConnectedBuildPeer = z.infer<typeof ConnectedBuildPeerSchema>;
export type ConnectedBuildFile = z.infer<typeof ConnectedBuildFileSchema>;
export type ConnectedBuildManifest = z.infer<typeof ConnectedBuildManifestSchema>;
export type ConnectedBuildAction = z.infer<typeof ConnectedBuildActionSchema>;
export type ConnectedBuildResult = z.infer<typeof ConnectedBuildResultSchema>;
export type ConnectedBuildReceipt = z.infer<typeof ConnectedBuildReceiptSchema>;
export type ConnectedBuildRequest = z.infer<typeof ConnectedBuildRequestSchema>;
export type ConnectedBuildResponse = z.infer<typeof ConnectedBuildResponseSchema>;
export type ConnectedBuildDiagnosticCode = z.infer<typeof ConnectedBuildDiagnosticCodeSchema>;
export type ConnectedBuildExclusions = z.infer<typeof ConnectedBuildExclusionsSchema>;
