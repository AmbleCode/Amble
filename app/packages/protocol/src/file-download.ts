import { z } from "zod";

export const DOWNLOAD_CHUNK_BYTES = 192 * 1024;
const id = z.string().min(1).max(128);
export const FileDownloadCommandSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("open"), token: id, media: z.literal(true).optional() }),
  z.object({
    action: z.literal("read"),
    transferId: id,
    offset: z.number().int().nonnegative().safe(),
    length: z.number().int().min(0).max(DOWNLOAD_CHUNK_BYTES).optional(),
  }),
  z.object({ action: z.literal("close"), transferId: id }),
]);
export const FileDownloadRequestSchema = z.object({
  type: z.literal("file.download.request"),
  requestId: z.string(),
  command: FileDownloadCommandSchema,
});
export const FileDownloadResultSchema = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("opened"),
    transferId: id,
    fileName: z.string(),
    size: z.number().int().nonnegative().safe(),
    mimeType: z.string().optional(),
  }),
  z.object({
    status: z.literal("chunk"),
    transferId: id,
    offset: z.number().int().nonnegative().safe(),
    data: z.string().max((DOWNLOAD_CHUNK_BYTES * 4) / 3),
    sha256: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .optional(),
  }),
  z.object({ status: z.literal("closed") }),
  z.object({
    status: z.literal("error"),
    code: z.enum(["DOWNLOAD_DENIED", "DOWNLOAD_CHANGED", "DOWNLOAD_LIMIT", "DOWNLOAD_FAILED"]),
  }),
]);
export const FileDownloadResponseSchema = z.object({
  type: z.literal("file.download.response"),
  payload: z.object({ requestId: z.string(), result: FileDownloadResultSchema }),
});
export type FileDownloadCommand = z.infer<typeof FileDownloadCommandSchema>;
export type FileDownloadResult = z.infer<typeof FileDownloadResultSchema>;
