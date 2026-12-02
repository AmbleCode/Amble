import {
  BUILD_DOWNLOAD_PAGE_SIZE,
  BuildDownloadFilesResultSchema,
  BuildDownloadChunkResultSchema,
  type BuildDownloadRequest,
} from "@getpaseo/protocol/build-download";
import {
  isLocalPublishTarget,
  type LocalPublishManager,
} from "../../store-publishing/local-publish/index.js";
import type { PreviewTarget } from "./sessions.js";

export type BuildDownloadPort = Pick<
  LocalPublishManager,
  "resolvePreviewRuntime" | "listDownloadFiles" | "readDownloadChunk"
>;

/** The host supplies live grant/lease checks; this port never accepts requester paths. */
export async function readBuildDownload(input: {
  port: BuildDownloadPort;
  target: PreviewTarget;
  request: BuildDownloadRequest;
  assertAuthorized(): Promise<void>;
}) {
  const { port, target, request } = input;
  if (!isLocalPublishTarget(target)) throw new Error("PREVIEW_ACCESS_DENIED");
  await input.assertAuthorized();
  const runtime = port.resolvePreviewRuntime(target);
  if (!runtime) throw new Error("PREVIEW_ACCESS_DENIED");
  const assertCurrent = async () => {
    await input.assertAuthorized();
    const current = port.resolvePreviewRuntime(target);
    if (
      !current ||
      current.port !== runtime.port ||
      current.runtimeId !== runtime.runtimeId ||
      current.releaseId !== runtime.releaseId
    )
      throw new Error("PREVIEW_ACCESS_DENIED");
  };
  await assertCurrent();
  if (request.type === "lyre.preview.build.files") {
    const files = await port.listDownloadFiles(target, runtime.releaseId);
    await assertCurrent();
    const offset = request.pageOffset ?? 0;
    const pageSize = request.pageSize ?? BUILD_DOWNLOAD_PAGE_SIZE;
    if (files.length > 256 || offset > files.length) throw new Error("PREVIEW_ACCESS_DENIED");
    return BuildDownloadFilesResultSchema.parse({
      releaseId: runtime.releaseId,
      files: files.slice(offset, offset + pageSize),
      ...(offset + pageSize < files.length ? { nextOffset: offset + pageSize } : {}),
    });
  }
  if (request.releaseId !== runtime.releaseId) throw new Error("PREVIEW_ACCESS_DENIED");
  const chunk = BuildDownloadChunkResultSchema.parse(
    await port.readDownloadChunk(
      target,
      runtime.releaseId,
      request.fileId,
      request.offset,
      request.length,
    ),
  );
  await assertCurrent();
  const bytes = Buffer.from(chunk.dataBase64, "base64");
  if (
    chunk.releaseId !== runtime.releaseId ||
    chunk.fileId !== request.fileId ||
    chunk.offset !== request.offset ||
    request.offset > chunk.totalBytes ||
    bytes.length !== Math.min(request.length, chunk.totalBytes - request.offset) ||
    bytes.toString("base64") !== chunk.dataBase64
  )
    throw new Error("PREVIEW_ACCESS_DENIED");
  return chunk;
}
