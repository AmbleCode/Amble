import { z } from "zod";

// COMPAT(libraryBackup): added in 0.2.11, remove the feature gate after 2027-07-01.
// The host advertises server_info.features.libraryBackup; older hosts never receive these messages.

/** The largest backup file a host writes or reads. */
export const LIBRARY_BACKUP_MAX_BYTES = 4 * 1024 * 1024;

export const LibraryBackupKindSchema = z.enum(["memory", "preset", "skill"]);
export type LibraryBackupKind = z.infer<typeof LibraryBackupKindSchema>;

export const LibraryBackupItemSchema = z.object({
  /** Names one item of the file that was sent; only meaningful for that file. */
  id: z.string(),
  kind: LibraryBackupKindSchema,
  name: z.string(),
  detail: z.string().optional(),
  status: z.enum(["new", "exists", "blocked", "added", "failed"]),
  /** Why it is not restored, or why to look at it first. */
  note: z.string().optional(),
  /** The skill scan found something. Clients leave it unselected. */
  flagged: z.boolean().optional(),
});
export type LibraryBackupItem = z.infer<typeof LibraryBackupItemSchema>;

export const LibraryBackupSkippedSchema = z.object({
  kind: LibraryBackupKindSchema,
  name: z.string(),
  reason: z.string(),
});
export type LibraryBackupSkipped = z.infer<typeof LibraryBackupSkippedSchema>;

export const LibraryBackupExportRequestSchema = z.object({
  type: z.literal("library_backup.export.request"),
  requestId: z.string(),
});
export const LibraryBackupExportResponseSchema = z.object({
  type: z.literal("library_backup.export.response"),
  payload: z.object({
    requestId: z.string(),
    content: z.string().nullable(),
    skipped: z.array(LibraryBackupSkippedSchema),
    error: z.string().nullable(),
  }),
});
export const LibraryBackupRestoreRequestSchema = z.object({
  type: z.literal("library_backup.restore.request"),
  requestId: z.string(),
  content: z.string().max(LIBRARY_BACKUP_MAX_BYTES),
  /** Item ids to add. Absent asks for a preview and changes nothing. */
  apply: z.array(z.string().max(40)).max(2000).optional(),
});
export const LibraryBackupRestoreResponseSchema = z.object({
  type: z.literal("library_backup.restore.response"),
  payload: z.object({
    requestId: z.string(),
    items: z.array(LibraryBackupItemSchema),
    error: z.string().nullable(),
  }),
});
