import { z } from "zod";

/**
 * Agent-published documents that open beside a conversation.
 *
 * An artifact is presentation data: a report, plan, diagram or dashboard the agent
 * wrote and asked the host to publish. It is not agent execution state, not a file
 * observation, and not a share link. Publishing a version never starts, completes or
 * approves work.
 */
export const ARTIFACTS_PROTOCOL_VERSION = 1 as const;
export const ARTIFACT_MAX_ARTIFACTS = 500;
export const ARTIFACT_MAX_VERSIONS = 50;
export const ARTIFACT_MAX_CONTENT_BYTES = 2 * 1024 * 1024;
export const ARTIFACT_TITLE_MAX = 200;
export const ARTIFACT_NOTE_MAX = 500;
export const ARTIFACT_HASH_PATTERN = /^[a-f0-9]{64}$/;

/**
 * A published HTML page keeps a little data of its own on the host, reached from the page as
 * `window.amble.storage`. Values are JSON text. These bounds are enforced by the host.
 */
export const ARTIFACT_PAGE_VALUE_MAX_BYTES = 256 * 1024;
export const ARTIFACT_PAGE_DATA_MAX_BYTES = 1024 * 1024;
export const ARTIFACT_PAGE_DATA_MAX_KEYS = 256;
/** Not "." or "..". */
export const ARTIFACT_PAGE_KEY_PATTERN = /^(?!\.{1,2}$)[A-Za-z0-9._-]{1,128}$/;

// COMPAT(artifactDashboards): "dashboard" added in 0.2.8. Sent only to clients that declare
// `artifactDashboards`; others reject an unknown kind in the list.
export const ARTIFACT_KINDS = ["markdown", "html", "image", "diagram", "dashboard"] as const;
export type ArtifactKind = (typeof ARTIFACT_KINDS)[number];

const ArtifactId = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .regex(/^[A-Za-z0-9_:@.-]+$/, "Use letters, digits, and : _ @ . - only.");
const ArtifactTitle = z.string().trim().min(1).max(ARTIFACT_TITLE_MAX);
const ArtifactContent = z.string().max(ARTIFACT_MAX_CONTENT_BYTES);
const ArtifactNote = z.string().max(ARTIFACT_NOTE_MAX);
const ArtifactHash = z.string().regex(ARTIFACT_HASH_PATTERN, "Expected a SHA-256 hex digest.");
const Timestamp = z.string().min(1).max(64);

export const ArtifactKindSchema = z.enum(ARTIFACT_KINDS);
const PageKey = z.string().regex(ARTIFACT_PAGE_KEY_PATTERN, "Use letters, digits, and . _ - only.");
const PageValue = z.string().max(ARTIFACT_PAGE_VALUE_MAX_BYTES);

export const ArtifactSchema = z
  .object({
    id: ArtifactId,
    kind: ArtifactKindSchema,
    title: ArtifactTitle,
    createdAt: Timestamp,
    updatedAt: Timestamp,
    archivedAt: Timestamp.nullable(),
    versionCount: z.number().int().min(1).max(ARTIFACT_MAX_VERSIONS),
    currentVersionId: ArtifactId,
    currentVersion: z.number().int().min(1).max(ARTIFACT_MAX_VERSIONS),
    currentContentHash: ArtifactHash,
    contentBytes: z.number().int().min(0).max(ARTIFACT_MAX_CONTENT_BYTES),
  })
  .strict();
export type Artifact = z.infer<typeof ArtifactSchema>;

export const ArtifactVersionSchema = z
  .object({
    id: ArtifactId,
    artifactId: ArtifactId,
    version: z.number().int().min(1).max(ARTIFACT_MAX_VERSIONS),
    title: ArtifactTitle,
    content: ArtifactContent,
    contentHash: ArtifactHash,
    createdAt: Timestamp,
    note: ArtifactNote.optional(),
  })
  .strict();
export type ArtifactVersion = z.infer<typeof ArtifactVersionSchema>;

export const ARTIFACTS_ERROR_CODES = [
  "ARTIFACTS_DENIED",
  "ARTIFACTS_INVALID",
  "ARTIFACTS_NOT_FOUND",
  "ARTIFACTS_CONFLICT",
  "ARTIFACTS_LIMIT",
  "ARTIFACTS_UNAVAILABLE",
] as const;
export type ArtifactsErrorCode = (typeof ARTIFACTS_ERROR_CODES)[number];
export const ArtifactsErrorCodeSchema = z.enum(ARTIFACTS_ERROR_CODES);

/**
 * A kept file is the person's own copy of an attachment with a note. It lives apart from the
 * published items above, so any file type fits and their store limits do not apply.
 */
export const KeptFileSchema = z.object({
  id: ArtifactId,
  fileName: z.string().min(1).max(255),
  mimeType: z.string().min(1).max(200),
  size: z.number().int().min(0),
  note: ArtifactNote.optional(),
  keptAt: Timestamp,
  /** Inside the computer's upload store, so the upload download route opens it. */
  path: z.string().min(1),
});
export type KeptFile = z.infer<typeof KeptFileSchema>;

export const ArtifactsActionSchema = z.discriminatedUnion("op", [
  z
    .object({
      op: z.literal("list"),
      kind: ArtifactKindSchema.optional(),
      includeArchived: z.boolean().optional(),
    })
    .strict(),
  z
    .object({
      op: z.literal("get"),
      artifactId: ArtifactId,
      versionId: ArtifactId.optional(),
    })
    .strict(),
  z
    .object({
      op: z.literal("publish"),
      /** Omit to create an artifact; supply to add a version. */
      artifactId: ArtifactId.optional(),
      kind: ArtifactKindSchema,
      title: ArtifactTitle,
      content: ArtifactContent,
      note: ArtifactNote.optional(),
      /** The version the caller last saw, for a lost-update guard. */
      expectedVersionId: ArtifactId.optional(),
    })
    .strict(),
  z
    .object({
      op: z.literal("archive"),
      artifactId: ArtifactId,
      archived: z.boolean(),
    })
    .strict(),
  z.object({ op: z.literal("delete"), artifactId: ArtifactId }).strict(),
  // Page data. Sent only to hosts that advertise `features.artifactPageData`.
  z.object({ op: z.literal("data.get"), artifactId: ArtifactId }),
  z.object({ op: z.literal("data.set"), artifactId: ArtifactId, key: PageKey, value: PageValue }),
  z.object({ op: z.literal("data.remove"), artifactId: ArtifactId, key: PageKey }),
  // COMPAT(artifactKeptFiles): added in 0.2.10. Sent only to hosts that advertise it.
  z.object({ op: z.literal("kept.list") }),
  z.object({
    op: z.literal("kept.add"),
    /** A finished upload on that computer. */
    uploadPath: z.string().min(1),
    fileName: z.string().min(1).max(255),
    mimeType: z.string().min(1).max(200),
    note: ArtifactNote.optional(),
  }),
  z.object({ op: z.literal("kept.note"), fileId: ArtifactId, note: ArtifactNote }),
  z.object({ op: z.literal("kept.remove"), fileId: ArtifactId }),
]);
export type ArtifactsAction = z.infer<typeof ArtifactsActionSchema>;

export const ArtifactsRequestSchema = z
  .object({
    requestId: ArtifactId,
    action: ArtifactsActionSchema,
  })
  .strict();
export type ArtifactsRequest = z.infer<typeof ArtifactsRequestSchema>;

export const ArtifactsResultSchema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("list"),
      artifacts: z.array(ArtifactSchema).max(ARTIFACT_MAX_ARTIFACTS),
    })
    .strict(),
  z
    .object({
      kind: z.literal("artifact"),
      artifact: ArtifactSchema,
      version: ArtifactVersionSchema,
      /**
       * Every stored version, oldest first. Optional so an older host that sent only
       * `version` still parses; clients then show that single version.
       */
      versions: z.array(ArtifactVersionSchema).max(ARTIFACT_MAX_VERSIONS).optional(),
    })
    .strict(),
  z
    .object({
      kind: z.literal("published"),
      artifact: ArtifactSchema,
      version: ArtifactVersionSchema,
      /** True when identical content already was the current version. */
      deduped: z.boolean(),
    })
    .strict(),
  z.object({ kind: z.literal("archived"), artifact: ArtifactSchema }).strict(),
  z.object({ kind: z.literal("deleted"), artifactId: ArtifactId }).strict(),
  z.object({
    kind: z.literal("data"),
    artifactId: ArtifactId,
    entries: z.array(z.object({ key: PageKey, value: PageValue })).max(ARTIFACT_PAGE_DATA_MAX_KEYS),
  }),
  z.object({ kind: z.literal("data_changed"), artifactId: ArtifactId }),
  /** Every kept file, newest first. Answers the four kept.* actions only. */
  z.object({ kind: z.literal("kept"), files: z.array(KeptFileSchema) }),
  z
    .object({
      kind: z.literal("error"),
      code: ArtifactsErrorCodeSchema,
      message: z.string().max(1_024),
    })
    .strict(),
]);
export type ArtifactsResult = z.infer<typeof ArtifactsResultSchema>;
