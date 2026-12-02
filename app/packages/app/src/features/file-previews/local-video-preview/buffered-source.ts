import { transferDownload, type DownloadClient } from "@/features/file-previews/file-downloads";
import type { VideoStreamSource } from "./stream-source";

/** Older LAN hosts have sequential downloads, but no video range transport or HTTP listener. */
export async function loadConnectionVideoSource(input: {
  client: DownloadClient;
  token: string;
  mimeType: string;
  signal: AbortSignal;
  allowed(): boolean;
}): Promise<VideoStreamSource> {
  let bytes = new Uint8Array(0);
  let closed = false;
  const assertActive = () => {
    if (input.signal.aborted) throw new Error("DOWNLOAD_CANCELLED");
    if (closed || !input.allowed()) throw new Error("DOWNLOAD_DENIED");
  };
  assertActive();
  if (!/^video\/(mp4|x-m4v|quicktime|webm|ogg)$/.test(input.mimeType))
    throw new Error("DOWNLOAD_DENIED");
  await transferDownload({
    client: {
      supportsFileDownloads: () => input.client.supportsFileDownloads(),
      fileDownload: async (command) => {
        if (command.action !== "close") assertActive();
        return input.client.fileDownload(command);
      },
    },
    token: input.token,
    signal: input.signal,
    prepare: async (size) => {
      assertActive();
      bytes = new Uint8Array(size);
      return {
        write: async (chunk, offset) => {
          assertActive();
          bytes.set(chunk, offset);
        },
        finish: async () => assertActive(),
        abort: async () => {
          bytes = new Uint8Array(0);
        },
      };
    },
    progress() {},
  });
  assertActive();
  return {
    size: bytes.length,
    mimeType: input.mimeType,
    read: async (offset, length) => {
      assertActive();
      return bytes.slice(offset, offset + length);
    },
    close: () => {
      closed = true;
      bytes = new Uint8Array(0);
    },
  };
}
