import { z } from "zod";
import { REVIEW_PRESETS_OWNERS } from "./amble-wire-names.js";

export const PROJECT_REVIEW_PATH = ".amble/review-presets.json";
export const PROJECT_REVIEW_MAX_BYTES = 128 * 1024;
export const ReviewCheckKindSchema = z.enum(["lint", "type", "build", "test", "browser"]);
export type ReviewCheckKind = z.infer<typeof ReviewCheckKindSchema>;
const id = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,99}$/);
const revision = z.string().min(1).max(200);
export const ReviewSourcePathSchema = z
  .string()
  .max(240)
  .refine(
    (value) =>
      !!value &&
      !/[\\:]/.test(value) &&
      !Array.from(value).some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127) &&
      value
        .split("/")
        .every(
          (part) =>
            !!part &&
            part !== "." &&
            part !== ".." &&
            !part.startsWith(".") &&
            !/^(?:node_modules|dist|build|coverage|output|vendor)$/i.test(part) &&
            !/(?:secret|credential|password|private[-_.]?key)/i.test(part),
        ) &&
      /\.(?:md|mdx|txt|json|ya?ml|toml)$/i.test(value),
  );
export const ReviewCheckRefSchema = z.strictObject({
  kind: ReviewCheckKindSchema,
  scriptName: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,79}$/),
});
export const ReviewPresetSchema = z
  .strictObject({
    id,
    version: z.number().int().positive().max(1000000),
    title: z.string().trim().min(1).max(120),
    instructions: z.string().trim().min(1).max(8000),
    instructionFiles: z.array(ReviewSourcePathSchema).max(8),
    documents: z.array(ReviewSourcePathSchema).max(12),
    decisions: z.array(id).max(20),
    checks: z.array(ReviewCheckRefSchema).max(10),
  })
  .superRefine((preset, ctx) => {
    const unique = (values: readonly string[]) => new Set(values).size === values.length;
    if (
      !unique(preset.instructionFiles) ||
      !unique(preset.documents) ||
      !unique(preset.decisions) ||
      !unique(preset.checks.map((check) => check.kind))
    )
      ctx.addIssue({ code: "custom", message: "Duplicate references" });
  });
export type ReviewPreset = z.infer<typeof ReviewPresetSchema>;
export const ReviewPresetsDocumentSchema = z
  .strictObject({
    owner: z.enum(REVIEW_PRESETS_OWNERS),
    version: z.literal(1),
    presets: z.array(ReviewPresetSchema).max(24),
  })
  .superRefine((doc, ctx) => {
    if (new Set(doc.presets.map((preset) => preset.id)).size !== doc.presets.length)
      ctx.addIssue({ code: "custom", message: "Duplicate preset IDs" });
  });
export type ReviewPresetsDocument = z.infer<typeof ReviewPresetsDocumentSchema>;
export const ReviewPolicySourceSchema = z.strictObject({
  kind: z.enum(["worktree", "base"]),
  revision: revision.nullable(),
  commit: z
    .string()
    .regex(/^[a-f0-9]{40,64}$/)
    .nullable(),
  ref: z.string().max(200).nullable(),
});
export type ReviewPolicySource = z.infer<typeof ReviewPolicySourceSchema>;
export const ReviewContentIdentitySchema = z.strictObject({
  revision: z.string().regex(/^[a-f0-9]{40,64}$/),
  content: z.string().regex(/^[a-f0-9]{64}$/),
});
export type ReviewContentIdentity = z.infer<typeof ReviewContentIdentitySchema>;
export const ReviewPreviewSchema = z.strictObject({
  presetId: id,
  presetVersion: z.number().int().positive(),
  policy: ReviewPolicySourceSchema,
  digest: z.string().regex(/^[a-f0-9]{64}$/),
  text: z.string().max(32000),
  files: z.array(z.strictObject({ path: ReviewSourcePathSchema, revision })).max(20),
  checks: z
    .array(
      z.strictObject({
        kind: ReviewCheckKindSchema,
        scriptName: z.string().max(80),
        availability: z.enum(["ready", "missing", "unsupported"]),
        definitionRevision: revision.nullable(),
      }),
    )
    .max(10),
});
export type ReviewPreview = z.infer<typeof ReviewPreviewSchema>;
export const ReviewCheckReceiptSchema = z.strictObject({
  runId: z.string().uuid(),
  presetId: id,
  presetVersion: z.number().int().positive(),
  policy: ReviewPolicySourceSchema,
  kind: ReviewCheckKindSchema,
  scriptName: z.string().max(80),
  executionId: z.string().uuid(),
  terminalId: z.string().max(200).nullable(),
  status: z.enum(["running", "passed", "failed", "completed", "unknown"]),
  startedAt: z.number().int().nonnegative(),
  finishedAt: z.number().int().nonnegative().nullable(),
  exitCode: z.number().int().nullable(),
  before: ReviewContentIdentitySchema.nullable(),
  after: ReviewContentIdentitySchema.nullable(),
  freshness: z.enum(["current", "stale", "unknown"]),
  checkedAt: z.string().datetime(),
});
export type ReviewCheckReceipt = z.infer<typeof ReviewCheckReceiptSchema>;
const source = z.enum(["worktree", "base"]);
export const ProjectReviewInputSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("load"), source }),
  z.strictObject({
    action: z.literal("save"),
    expectedRevision: revision.nullable(),
    document: ReviewPresetsDocumentSchema,
  }),
  z.strictObject({
    action: z.literal("preview"),
    source,
    presetId: id,
    expectedRevision: revision,
  }),
  z.strictObject({
    action: z.literal("checkStart"),
    source,
    presetId: id,
    expectedRevision: revision,
    previewDigest: z.string().regex(/^[a-f0-9]{64}$/),
    kind: ReviewCheckKindSchema,
  }),
  z.strictObject({ action: z.literal("checkRead"), runId: z.string().uuid() }),
]);
export type ProjectReviewInput = z.infer<typeof ProjectReviewInputSchema>;
export const ProjectReviewResultSchema = z.strictObject({
  policy: ReviewPolicySourceSchema.optional(),
  document: ReviewPresetsDocumentSchema.optional(),
  preview: ReviewPreviewSchema.optional(),
  receipt: ReviewCheckReceiptSchema.optional(),
});
export type ProjectReviewResult = z.infer<typeof ProjectReviewResultSchema>;

const scope = { workspaceId: z.string().min(1).max(160), cwd: z.string().min(1).max(4096) };
export const ProjectReviewRequestSchema = z.strictObject({
  type: z.literal("workspace.project_review.request"),
  requestId: z.string().min(1).max(160),
  ...scope,
  input: ProjectReviewInputSchema,
});
export type ProjectReviewRequest = z.infer<typeof ProjectReviewRequestSchema>;
export const ProjectReviewResponseSchema = z.strictObject({
  type: z.literal("workspace.project_review.response"),
  payload: z.strictObject({
    requestId: z.string().min(1).max(160),
    ...scope,
    result: ProjectReviewResultSchema,
  }),
});
export type ProjectReviewResponse = z.infer<typeof ProjectReviewResponseSchema>;
