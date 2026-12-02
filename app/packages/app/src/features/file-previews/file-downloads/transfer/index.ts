/** Platform-independent public transfer entry for app and extension adapters. */
import { sha256 } from "@noble/hashes/sha2.js";
import {
  DOWNLOAD_CHUNK_BYTES,
  FileDownloadResultSchema,
  type FileDownloadCommand,
} from "@getpaseo/protocol/file-download";

export interface DownloadClient {
  supportsFileDownloads(): boolean;
  fileDownload(command: FileDownloadCommand): Promise<unknown>;
}
export interface DownloadSink {
  write(bytes: Uint8Array, offset: number): Promise<void>;
  finish(size: number, digest: string): Promise<void>;
  abort(): Promise<void>;
}

export async function transferDownload(input: {
  client: DownloadClient;
  token: string;
  signal: AbortSignal;
  prepare(size: number, name: string): Promise<DownloadSink>;
  progress(received: number, total: number): void;
}) {
  let transferId: string | undefined;
  let sink: DownloadSink | undefined;
  const hash = sha256.create();
  const read = async (command: FileDownloadCommand) => {
    if (input.signal.aborted) throw new Error("DOWNLOAD_CANCELLED");
    const response = await readDownload(input.client, command, input.signal);
    if (response.status === "error") throw new Error(response.code);
    return response;
  };
  const cancel = () => {
    void sink?.abort().catch(() => undefined);
    if (transferId)
      void input.client.fileDownload({ action: "close", transferId }).catch(() => undefined);
  };
  input.signal.addEventListener("abort", cancel, { once: true });
  try {
    const opened = await read({ action: "open", token: input.token });
    if (opened.status !== "opened") throw new Error("DOWNLOAD_INTEGRITY_FAILED");
    transferId = opened.transferId;
    if (input.signal.aborted) throw new Error("DOWNLOAD_CANCELLED");
    sink = await input.prepare(opened.size, opened.fileName);
    let received = 0;
    for (;;) {
      const chunk = await read({ action: "read", transferId, offset: received });
      if (input.signal.aborted) throw new Error("DOWNLOAD_CANCELLED");
      if (chunk.status !== "chunk" || chunk.transferId !== transferId || chunk.offset !== received)
        throw new Error("DOWNLOAD_INTEGRITY_FAILED");
      const bytes = Uint8Array.from(atob(chunk.data), (c) => c.charCodeAt(0));
      const expected = Math.min(DOWNLOAD_CHUNK_BYTES, opened.size - received);
      if (bytes.length !== expected) throw new Error("DOWNLOAD_INTEGRITY_FAILED");
      hash.update(bytes);
      await sink.write(bytes, received);
      received += bytes.length;
      input.progress(received, opened.size);
      if (received === opened.size) {
        const digest = Array.from(hash.digest(), (b) => b.toString(16).padStart(2, "0")).join("");
        if (digest !== chunk.sha256) throw new Error("DOWNLOAD_INTEGRITY_FAILED");
        if (input.signal.aborted) throw new Error("DOWNLOAD_CANCELLED");
        await sink.finish(received, digest);
        return;
      }
      if (chunk.sha256) throw new Error("DOWNLOAD_INTEGRITY_FAILED");
    }
  } catch (error) {
    await sink?.abort().catch(() => undefined);
    throw error;
  } finally {
    input.signal.removeEventListener("abort", cancel);
    hash.destroy();
    // Disconnect already retires the source. A failed close cannot invalidate a committed save.
    if (transferId)
      void input.client.fileDownload({ action: "close", transferId }).catch(() => undefined);
  }
}

/** Keep cancellation responsive even while a peer has stopped replying. */
function readDownload(client: DownloadClient, command: FileDownloadCommand, signal: AbortSignal) {
  return new Promise<ReturnType<typeof FileDownloadResultSchema.parse>>((resolve, reject) => {
    const abort = () => reject(new Error("DOWNLOAD_CANCELLED"));
    signal.addEventListener("abort", abort, { once: true });
    void client.fileDownload(command).then(
      (value) => {
        signal.removeEventListener("abort", abort);
        try {
          const result = FileDownloadResultSchema.parse(value);
          if (signal.aborted) {
            // An open may have succeeded after cancellation, before its ID was known.
            if (result.status === "opened")
              void client
                .fileDownload({ action: "close", transferId: result.transferId })
                .catch(() => undefined);
            abort();
          } else resolve(result);
        } catch (error) {
          reject(error);
        }
        return undefined;
      },
      (error: unknown) => {
        signal.removeEventListener("abort", abort);
        reject(error);
      },
    );
  });
}
