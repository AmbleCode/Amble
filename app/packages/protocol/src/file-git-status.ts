import { z } from "zod";

/** Optional read-only Files metadata. Paths are relative to the admitted cwd. */
export const MAX_FILE_GIT_STATUS_ENTRIES = 5000;
export const MAX_FILE_GIT_STATUS_BYTES = 512 * 1024;

const relativePath = z
  .string()
  .min(1)
  .max(4096)
  .refine(
    (value) =>
      !value.includes("\0") &&
      !value.startsWith("/") &&
      !/^[a-z]:/i.test(value) &&
      !value.split("/").some((part) => part === "." || part === ".."),
  );
export const FileGitStatusCodeSchema = z.enum([" ", "M", "A", "D", "R", "C", "U", "T", "?", "!"]);
export const FileGitStatusEntrySchema = z.object({
  path: relativePath,
  originalPath: relativePath.optional(),
  indexStatus: FileGitStatusCodeSchema,
  workingStatus: FileGitStatusCodeSchema,
  conflicted: z.boolean(),
});
export const FileGitStatusSnapshotSchema = z.object({
  cwd: z.string().min(1).max(4096),
  pathStyle: z.enum(["posix", "windows"]),
  state: z.enum(["ready", "not-git", "limited", "unavailable"]),
  files: z.array(FileGitStatusEntrySchema).max(MAX_FILE_GIT_STATUS_ENTRIES),
  revision: z.string().max(128).nullable(),
  generatedAt: z.string().datetime(),
  omitted: z.number().int().nonnegative(),
  code: z.enum(["FILE_GIT_STATUS_UNAVAILABLE", "FILE_GIT_STATUS_LIMITED"]).optional(),
});

export const SubscribeFileGitStatusRequestSchema = z.object({
  type: z.literal("checkout.file_status.subscribe.request"),
  subscriptionId: z.never().optional(),
  cwd: z.string().min(1).max(4096),
  requestId: z.string().min(1).max(256),
});
export const UnsubscribeFileGitStatusRequestSchema = z.object({
  type: z.literal("checkout.file_status.unsubscribe.request"),
  subscriptionId: z.string().min(1).max(256),
});
export const FileGitStatusSubscriptionPayloadSchema = FileGitStatusSnapshotSchema.extend({
  subscriptionId: z.string(),
});
export const SubscribeFileGitStatusResponseSchema = z.object({
  type: z.literal("checkout.file_status.subscribe.response"),
  payload: FileGitStatusSubscriptionPayloadSchema.extend({ requestId: z.string() }),
});
export const FileGitStatusUpdateSchema = z.object({
  type: z.literal("checkout.file_status.update"),
  payload: FileGitStatusSubscriptionPayloadSchema,
});

export type FileGitStatusEntry = z.infer<typeof FileGitStatusEntrySchema>;
export type FileGitStatusSnapshot = z.infer<typeof FileGitStatusSnapshotSchema>;
export type FileGitStatusSubscriptionPayload = z.infer<
  typeof FileGitStatusSubscriptionPayloadSchema
>;

/** A live source is no longer authorized. Contains no repository metadata. */
export const FileGitStatusEndedSchema = z.object({
  type: z.literal("checkout.file_status.ended"),
  payload: z.object({ subscriptionId: z.string(), code: z.literal("PERMISSION_DENIED") }),
});
