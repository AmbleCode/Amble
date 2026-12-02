import { z } from "zod";

/** Receiving computers write a completed transfer into their Downloads folder. */
export const FILE_TRANSFER_MAX_BYTES = 1024 * 1024 * 1024;

const UploadIdSchema = z.string().regex(/^upload_[a-f0-9-]{36}$/);
const Sha256Schema = z.string().regex(/^[a-f0-9]{64}$/);
const FileNameSchema = z
  .string()
  .min(1)
  .max(255)
  .refine(
    (value) =>
      value === value.split(/[\\/]/).pop() &&
      !Array.from(value).some((char) => char.charCodeAt(0) < 32),
    "Use a plain file name.",
  );

/**
 * A transfer upload asks the target host to apply its receiving permission
 * before any bytes are accepted. Older hosts never advertise `fileTransfer`,
 * so clients must not send this purpose without that capability.
 */
export const FileTransferUploadPurposeSchema = z.literal("file-transfer");

export const FileTransferCommitRequestSchema = z
  .object({
    type: z.literal("file.transfer.commit.request"),
    uploadId: UploadIdSchema,
    fileName: FileNameSchema,
    size: z.number().int().nonnegative().max(FILE_TRANSFER_MAX_BYTES),
    sha256: Sha256Schema,
    requestId: z.string().min(1).max(128),
  })
  .strict();

export const FileTransferCommitCodeSchema = z.enum([
  "FILE_TRANSFER_DENIED",
  "FILE_TRANSFER_NOT_FOUND",
  "FILE_TRANSFER_INTEGRITY_FAILED",
  "FILE_TRANSFER_DOWNLOADS_UNAVAILABLE",
  "FILE_TRANSFER_FAILED",
]);

export const FileTransferCommitResponseSchema = z.object({
  type: z.literal("file.transfer.commit.response"),
  payload: z
    .object({
      requestId: z.string().min(1).max(128),
      status: z.enum(["saved", "denied", "failed", "unknown"]),
      fileName: FileNameSchema.optional(),
      size: z.number().int().nonnegative().max(FILE_TRANSFER_MAX_BYTES).optional(),
      path: z.string().min(1).max(4096).optional(),
      code: FileTransferCommitCodeSchema.optional(),
    })
    .strict(),
});

export type FileTransferCommitRequest = z.infer<typeof FileTransferCommitRequestSchema>;
export type FileTransferCommitResponse = z.infer<typeof FileTransferCommitResponseSchema>;
export type FileTransferCommitCode = z.infer<typeof FileTransferCommitCodeSchema>;
