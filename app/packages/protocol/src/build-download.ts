import { z } from "zod";
import {
  LocalPublishDownloadChunkSchema,
  LocalPublishDownloadFileSchema,
  LOCAL_PUBLISH_DOWNLOAD_CHUNK_BYTES,
} from "./local-publish.js";

export const BUILD_DOWNLOAD_PAGE_SIZE = 32;
const Access = { credential: z.string().min(1).max(128), token: z.string().min(1).max(128) };
export const BuildDownloadRequestSchema = z.discriminatedUnion("type", [
  z
    .object({
      type: z.literal("amble.preview.build.files"),
      ...Access,
      pageOffset: z.number().int().min(0).max(256).optional(),
      pageSize: z.number().int().min(1).max(BUILD_DOWNLOAD_PAGE_SIZE).optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("amble.preview.build.chunk"),
      ...Access,
      releaseId: LocalPublishDownloadChunkSchema.shape.releaseId,
      fileId: LocalPublishDownloadChunkSchema.shape.fileId,
      offset: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
      length: z.number().int().min(1).max(LOCAL_PUBLISH_DOWNLOAD_CHUNK_BYTES),
    })
    .strict(),
]);
export type BuildDownloadRequest = z.infer<typeof BuildDownloadRequestSchema>;
export const BuildDownloadFilesResultSchema = z
  .object({
    releaseId: LocalPublishDownloadChunkSchema.shape.releaseId,
    files: z.array(LocalPublishDownloadFileSchema).max(BUILD_DOWNLOAD_PAGE_SIZE),
    nextOffset: z.number().int().min(1).max(256).optional(),
  })
  .strict();
export type BuildDownloadFilesResult = z.infer<typeof BuildDownloadFilesResultSchema>;
export const BuildDownloadChunkResultSchema = LocalPublishDownloadChunkSchema;
