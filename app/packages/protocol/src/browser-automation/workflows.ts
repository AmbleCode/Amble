import { z } from "zod";

/** Presentation targets only. No execution, source selection or approval payload. */
export const WorkflowKindSchema = z.enum([
  "publish",
  "share-app",
  "remote-desktop",
  "native-preview",
  // Retired in 0.2.9. Kept so target lists published by 0.2.8 apps still parse.
  "review-result",
  "undo",
  "file-download",
  "files",
]);
export const WorkflowTargetSchema = z
  .object({
    targetId: z.string().min(1).max(200),
    kind: WorkflowKindSchema,
    title: z.string().min(1).max(1000),
    status: z.enum(["available", "unavailable"]),
    reason: z
      .enum([
        "workflow_download_original_authority_unavailable",
        "workflow_origin_unavailable",
        "workflow_denied",
        "workflow_unavailable",
      ])
      .optional(),
  })
  .strict();
export const ListWorkflowTargetsCommandSchema = z.object({
  command: z.literal("list_workflow_targets"),
  args: z.object({}).strict().default({}),
});
export const OpenWorkflowArgsSchema = z
  .object({
    targetId: z.string().min(1).max(200),
  })
  .strict();
export const OpenWorkflowCommandSchema = z.object({
  command: z.literal("open_workflow"),
  args: OpenWorkflowArgsSchema,
});
export const ListWorkflowTargetsResultSchema = z.object({
  command: z.literal("list_workflow_targets"),
  targets: z.array(WorkflowTargetSchema).max(1000),
});
export const OpenWorkflowResultSchema = z.object({
  command: z.literal("open_workflow"),
  targetId: z.string().min(1).max(200),
  kind: WorkflowKindSchema,
});
export const WorkflowDownloadPathSchema = z
  .string()
  .min(1)
  .max(1024)
  .refine(
    (path) =>
      !/^[\\/]/.test(path) &&
      !path.includes(":") &&
      !Array.from(path).some((char) => char.charCodeAt(0) <= 31) &&
      !path.split(/[\\/]/).some((part) => part === ".." || part === "." || !part),
    "Use a project-relative file path without traversal.",
  );
export const WorkflowDownloadArgsSchema = z
  .object({
    targetId: z.string().min(1).max(200),
    requestId: z.string().min(1).max(200),
    path: WorkflowDownloadPathSchema,
  })
  .strict();
export const WorkflowDownloadOutcomeSchema = z
  .object({
    requestId: z.string().min(1).max(200),
    status: z.enum([
      "requested",
      "in-progress",
      "complete",
      "handed-off",
      "cancelled",
      "failed",
      "unknown",
    ]),
    downloadId: z.string().min(1).max(200).optional(),
    code: z
      .enum([
        "workflow_download_unavailable",
        "workflow_download_failed",
        "workflow_download_stale",
        "workflow_download_invalid_path",
        "workflow_download_unknown",
      ])
      .optional(),
  })
  .strict();
export const RequestFileDownloadCommandSchema = z.object({
  command: z.literal("request_file_download"),
  args: WorkflowDownloadArgsSchema,
});
export const RequestFileDownloadResultSchema = WorkflowDownloadOutcomeSchema.extend({
  command: z.literal("request_file_download"),
  targetId: z.string().min(1).max(200),
});
export type WorkflowKind = z.infer<typeof WorkflowKindSchema>;
export type WorkflowTarget = z.infer<typeof WorkflowTargetSchema>;
export type WorkflowDownloadOutcome = z.infer<typeof WorkflowDownloadOutcomeSchema>;
export type WorkflowDownloadRequest = Pick<
  z.infer<typeof WorkflowDownloadArgsSchema>,
  "path" | "requestId"
>;
