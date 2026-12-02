import { z } from "zod";

const IMPORT_TARGETS = ["agents", "claude", "codex", "github"] as const;
export const SetupImportTargetSchema = z.enum(IMPORT_TARGETS);

export const SetupImportRequestSchema = z
  .strictObject({
    projectId: z.string().min(1).max(150),
    kind: z.enum(["skill", "instructions", "mcp-reference"]),
    namespace: z.string().regex(/^[a-z][a-z0-9-]{0,63}$/u),
    target: SetupImportTargetSchema,
    // COMPAT(setupImportTargets): added in v0.1.10, remove after 2027-05-01.
    // Absent keeps the single `target` destination. A skill import writes the same
    // reviewed package to every listed native root, so each agent finds it itself.
    targets: z.array(SetupImportTargetSchema).min(1).max(4).optional(),
    source: z.string().min(1).max(240),
    files: z
      .array(
        z.strictObject({ path: z.string().min(1).max(240), content: z.string().max(128 * 1024) }),
      )
      .min(1)
      .max(32),
  })
  .superRefine((request, ctx) => {
    const encoder = new TextEncoder();
    let bytes = 0;
    for (const file of request.files) {
      const size = encoder.encode(file.content).length;
      bytes += size;
      if (size > 128 * 1024) ctx.addIssue({ code: "custom", message: "Import file is too large" });
    }
    if (bytes > 512 * 1024)
      ctx.addIssue({ code: "custom", message: "Import package is too large" });
    if (request.targets && new Set(request.targets).size !== request.targets.length)
      ctx.addIssue({ code: "custom", message: "Import targets must be unique" });
  });
export const SetupImportPreviewSchema = z.strictObject({
  revision: z.string().regex(/^[a-f0-9]{64}$/u),
  destination: z.string().max(400),
  source: z.string().max(240),
  /**
   * Skill guard result for a `skill` package (ADR-0198). Absent for other kinds and older hosts.
   * Anything but a completed clean scan needs `acknowledgeScan` on apply.
   */
  scan: z
    .strictObject({
      status: z.enum(["scanned", "unscanned"]),
      severity: z.enum(["none", "review", "block-recommended"]),
      requiresAcknowledgement: z.boolean(),
      findings: z
        .array(
          z.strictObject({
            kind: z.string().max(80),
            message: z.string().max(300),
            path: z.string().max(240).optional(),
          }),
        )
        .max(200),
    })
    .optional(),
  files: z
    .array(
      z.strictObject({
        path: z.string().max(400),
        content: z.string().max(128 * 1024),
        previousContent: z
          .string()
          .max(128 * 1024)
          .nullable(),
        status: z.enum(["new", "identical", "conflict"]),
      }),
    )
    .max(132),
});
export const SetupImportResultSchema = z.strictObject({
  status: z.enum(["imported", "partial", "conflict"]),
  files: z
    .array(
      z.strictObject({
        path: z.string().max(400),
        status: z.enum(["imported", "identical", "failed"]),
        error: z.string().max(160).optional(),
      }),
    )
    .max(132),
});
export const SetupImportPreviewRequestSchema = z.strictObject({
  type: z.literal("agent.skills.import.preview.request"),
  requestId: z.string().max(200),
  request: SetupImportRequestSchema,
});
export const SetupImportApplyRequestSchema = z.strictObject({
  type: z.literal("agent.skills.import.apply.request"),
  requestId: z.string().max(200),
  request: SetupImportRequestSchema,
  expectedRevision: z.string().regex(/^[a-f0-9]{64}$/u),
  /** The owner saw the skill guard findings (or that the scan did not run) and installs anyway. */
  acknowledgeScan: z.boolean().optional(),
});
export const SetupImportPreviewResponseSchema = z.strictObject({
  type: z.literal("agent.skills.import.preview.response"),
  payload: z.strictObject({ requestId: z.string(), preview: SetupImportPreviewSchema }),
});
export const SetupImportApplyResponseSchema = z.strictObject({
  type: z.literal("agent.skills.import.apply.response"),
  payload: z.strictObject({ requestId: z.string(), result: SetupImportResultSchema }),
});
export type SetupImportRequest = z.infer<typeof SetupImportRequestSchema>;
export type SetupImportPreview = z.infer<typeof SetupImportPreviewSchema>;
export type SetupImportResult = z.infer<typeof SetupImportResultSchema>;
