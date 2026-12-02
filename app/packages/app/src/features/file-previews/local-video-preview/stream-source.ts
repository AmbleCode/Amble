import { Buffer } from "buffer";
import {
  DOWNLOAD_CHUNK_BYTES,
  type FileDownloadCommand,
  type FileDownloadResult,
} from "@getpaseo/protocol/file-download";

export interface VideoStreamSource {
  size: number;
  mimeType: string;
  read(offset: number, length: number): Promise<Uint8Array>;
  close(): void;
}

/** A pinned host file, read through the existing authorized connection, never a saved address. */
export async function openVideoStreamSource(input: {
  request(command: FileDownloadCommand): Promise<FileDownloadResult>;
  token: string;
  signal: AbortSignal;
  allowed(): boolean;
}): Promise<VideoStreamSource> {
  const assertActive = () => {
    if (input.signal.aborted) throw new Error("DOWNLOAD_CANCELLED");
    if (!input.allowed()) throw new Error("DOWNLOAD_DENIED");
  };
  assertActive();
  const opened = await input.request({ action: "open", token: input.token, media: true });
  if (opened.status !== "opened")
    throw new Error(opened.status === "error" ? opened.code : "DOWNLOAD_DENIED");
  let closed = false;
  let timer: ReturnType<typeof setInterval> | undefined;
  const close = () => {
    if (closed) return;
    closed = true;
    clearInterval(timer);
    input.signal.removeEventListener("abort", close);
    void input.request({ action: "close", transferId: opened.transferId }).catch(() => {});
  };
  input.signal.addEventListener("abort", close, { once: true });
  try {
    assertActive();
    if (!opened.mimeType || !/^video\/(mp4|x-m4v|quicktime|webm|ogg)$/.test(opened.mimeType))
      throw new Error("DOWNLOAD_DENIED");
  } catch (error) {
    close();
    throw error;
  }
  let queue: Promise<unknown> = Promise.resolve();
  const read = (offset: number, length: number): Promise<Uint8Array> => {
    const work = queue.then(async () => {
      assertActive();
      if (
        closed ||
        !Number.isSafeInteger(offset) ||
        !Number.isSafeInteger(length) ||
        offset < 0 ||
        length < 0 ||
        length > DOWNLOAD_CHUNK_BYTES ||
        offset + length > opened.size
      )
        throw new Error("DOWNLOAD_DENIED");
      const result = await input.request({
        action: "read",
        transferId: opened.transferId,
        offset,
        length,
      });
      assertActive();
      if (
        closed ||
        result.status !== "chunk" ||
        result.transferId !== opened.transferId ||
        result.offset !== offset
      )
        throw new Error(result.status === "error" ? result.code : "DOWNLOAD_DENIED");
      const bytes = Buffer.from(result.data, "base64");
      if (bytes.length !== length) throw new Error("DOWNLOAD_CHANGED");
      return bytes;
    });
    queue = work.catch(() => {});
    return work.catch((error) => {
      close();
      throw error;
    });
  };
  // Paused players retain their session. Revocation and route loss also stop a paused source.
  timer = setInterval(() => {
    void read(0, 0).catch(() => {});
  }, 30_000);
  return { size: opened.size, mimeType: opened.mimeType!, read, close };
}
