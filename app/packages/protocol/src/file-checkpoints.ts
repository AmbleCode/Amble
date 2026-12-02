import { z } from "zod";

export const FileCheckpointSchema = z.object({
  id: z.string().uuid(),
  createdAt: z.string().max(40),
  action: z.enum(["milestone", "before-save", "before-restore"]),
  size: z
    .number()
    .int()
    .min(0)
    .max(128 * 1024),
  validation: z.literal("not-run"),
});
export const FileCheckpointRequestSchema = z.object({
  type: z.literal("fs.file.checkpoint.request"),
  requestId: z.string().max(200),
  cwd: z.string().min(1).max(8192),
  path: z.string().min(1).max(8192),
  operation: z.discriminatedUnion("action", [
    z.object({ action: z.literal("list") }),
    z.object({ action: z.literal("create"), expectedRevision: z.string().min(1).max(256) }),
    z.object({ action: z.literal("read"), checkpointId: z.string().uuid() }),
    z.object({
      action: z.literal("restore"),
      checkpointId: z.string().uuid(),
      expectedRevision: z.string().min(1).max(256),
    }),
  ]),
});
export const FileCheckpointResultSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("listed"), checkpoints: z.array(FileCheckpointSchema).max(20) }),
  z.object({ status: z.literal("created"), checkpoint: FileCheckpointSchema }),
  z.object({
    status: z.literal("read"),
    checkpoint: FileCheckpointSchema,
    content: z.string().max(128 * 1024),
  }),
  z.object({
    status: z.literal("restored"),
    revision: z.string(),
    modifiedAt: z.string(),
    size: z.number(),
  }),
  z.object({ status: z.literal("conflict") }),
  z.object({
    status: z.literal("error"),
    code: z.enum([
      "FILE_CHECKPOINT_DENIED",
      "FILE_CHECKPOINT_UNAVAILABLE",
      "FILE_CHECKPOINT_STORAGE_FAILED",
    ]),
  }),
]);
export const FileCheckpointResponseSchema = z.object({
  type: z.literal("fs.file.checkpoint.response"),
  payload: z.object({ requestId: z.string(), result: FileCheckpointResultSchema }),
});
export type FileCheckpoint = z.infer<typeof FileCheckpointSchema>;
export type FileCheckpointRequest = z.infer<typeof FileCheckpointRequestSchema>;
export type FileCheckpointResult = z.infer<typeof FileCheckpointResultSchema>;
