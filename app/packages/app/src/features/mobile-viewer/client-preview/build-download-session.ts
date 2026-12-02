import { z } from "zod";
import { PreviewDenialSchema } from "@getpaseo/protocol/client-preview";
import {
  BuildDownloadFilesResultSchema,
  BuildDownloadChunkResultSchema,
} from "@getpaseo/protocol/build-download";
import {
  LocalPublishReleaseSchema,
  LOCAL_PUBLISH_DOWNLOAD_MAX_FILES,
  type LocalPublishDownloadFile,
} from "@getpaseo/protocol/local-publish";
import type { BuildByteSource } from "./build-download-transfer";

const Lease = z.object({ token: z.string().min(1).max(128), expiresAt: z.number().finite() });
export interface BuildDownloadSession extends BuildByteSource {
  files: LocalPublishDownloadFile[];
}
export async function openBuildDownloadSession(
  request: (input: unknown) => Promise<unknown>,
  credential: string,
  signal?: AbortSignal,
): Promise<BuildDownloadSession> {
  let closed = false;
  const parse = <T>(value: unknown, schema: z.ZodType<T>): T => {
    const denied = PreviewDenialSchema.safeParse(value);
    if (denied.success) throw new Error(denied.data.code);
    return schema.parse(value);
  };
  const lease = parse(await request({ type: "lyre.preview.open", credential }), Lease);
  const active = () => {
    signal?.throwIfAborted();
    if (closed) throw new Error("PREVIEW_ACCESS_REVOKED");
    if (lease.expiresAt <= Date.now()) throw new Error("PREVIEW_SESSION_EXPIRED");
  };
  const close = async () => {
    if (closed) return;
    closed = true;
    await request({ type: "lyre.preview.close", credential, token: lease.token }).catch(
      () => undefined,
    );
  };
  try {
    const files: LocalPublishDownloadFile[] = [];
    let offset = 0;
    let releaseId: string | undefined;
    let total = 0;
    const ids = new Set<string>();
    for (;;) {
      active();
      const page = parse(
        await request({
          type: "lyre.preview.build.files",
          credential,
          token: lease.token,
          pageOffset: offset,
          pageSize: 32,
        }),
        BuildDownloadFilesResultSchema,
      );
      active();
      if (releaseId && releaseId !== page.releaseId) throw new Error("PREVIEW_ACCESS_DENIED");
      releaseId = page.releaseId;
      for (const file of page.files) {
        total += file.size;
        if (
          ids.has(file.fileId) ||
          !LocalPublishReleaseSchema.shape.totalBytes.safeParse(total).success ||
          files.length >= LOCAL_PUBLISH_DOWNLOAD_MAX_FILES
        )
          throw new Error("PREVIEW_BUFFER_LIMIT");
        ids.add(file.fileId);
        files.push(file);
      }
      if (page.nextOffset === undefined) break;
      if (page.files.length === 0 || page.nextOffset !== offset + page.files.length)
        throw new Error("PREVIEW_ACCESS_DENIED");
      offset = page.nextOffset;
    }
    return {
      files,
      releaseId: releaseId!,
      close,
      async read(fileId, byteOffset, length) {
        active();
        if (!ids.has(fileId)) throw new Error("PREVIEW_ACCESS_DENIED");
        const chunk = parse(
          await request({
            type: "lyre.preview.build.chunk",
            credential,
            token: lease.token,
            releaseId,
            fileId,
            offset: byteOffset,
            length,
          }),
          BuildDownloadChunkResultSchema,
        );
        active();
        return chunk;
      },
    };
  } catch (error) {
    await close();
    throw error;
  }
}
