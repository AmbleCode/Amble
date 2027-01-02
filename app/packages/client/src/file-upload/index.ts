import {
  encodeFileTransferFrame,
  FileTransferOpcode,
} from "@getpaseo/protocol/binary-frames/file-transfer-wire";
import { FILE_UPLOAD_CHUNK_BYTES, MAX_FILE_UPLOAD_BYTES } from "@getpaseo/protocol/file-upload";
import type { FileUploadResponse } from "@getpaseo/protocol/messages";

export interface FileUploadSource {
  size: number;
  read(offset: number, length: number): Promise<Uint8Array>;
  dispose?(): Promise<void>;
}

export interface FileUploadInput {
  fileName: string;
  mimeType: string;
  /** Only send after the target advertises `fileTransfer`; the host rechecks. */
  purpose?: "file-transfer";
  bytes?: Uint8Array | ArrayBuffer;
  source?: FileUploadSource;
  modifiedAt?: string;
  requestId?: string;
  chunkSize?: number;
}

const UNPACED_FLUSH_WINDOW_BYTES = 1024 * 1024;

/** A caller's own chunk size; the default applies when there is none. */
export function validateUploadChunkSize(chunkSize: number | undefined): void {
  if (chunkSize !== undefined && (!Number.isInteger(chunkSize) || chunkSize < 1))
    throw new Error("Invalid chunkSize: expected a positive integer.");
}

export function validateUploadSize(size: number): void {
  if (!Number.isSafeInteger(size) || size < 0 || size > MAX_FILE_UPLOAD_BYTES)
    throw new Error("FILE_UPLOAD_TOO_LARGE: Files must be 1 GiB or smaller.");
}

export async function sendFileUpload(input: {
  source: FileUploadSource;
  fileName: string;
  mimeType: string;
  modifiedAt: string;
  requestId: string;
  chunkSize?: number;
  response: Promise<FileUploadResponse["payload"]>;
  assertCurrent(): void;
  send(frame: Uint8Array): Promise<void>;
  /** For transports without backpressure: resolves once the frames sent so far have drained. */
  flush?(): Promise<void>;
  /** Called after the last frame, when the host's answer can be awaited with a deadline. */
  onSent?(): void;
}): Promise<FileUploadResponse["payload"]> {
  let settled = false;
  void input.response.then(
    () => {
      settled = true;
      return undefined;
    },
    () => {
      settled = true;
      return undefined;
    },
  );
  const chunkSize = Math.min(input.chunkSize ?? FILE_UPLOAD_CHUNK_BYTES, FILE_UPLOAD_CHUNK_BYTES);
  if (!Number.isSafeInteger(chunkSize) || chunkSize < 1)
    throw new Error("FILE_UPLOAD_INVALID: Invalid upload chunk size.");
  input.assertCurrent();
  await input.send(
    encodeFileTransferFrame({
      opcode: FileTransferOpcode.FileBegin,
      requestId: input.requestId,
      metadata: {
        mime: input.mimeType,
        size: input.source.size,
        encoding: "binary",
        modifiedAt: input.modifiedAt,
        fileName: input.fileName,
      },
    }),
  );
  let unflushed = 0;
  for (let offset = 0; offset < input.source.size; offset += chunkSize) {
    // Yield before reading the next bounded piece, including on native WebSocket.
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    if (settled) return input.response;
    input.assertCurrent();
    const length = Math.min(chunkSize, input.source.size - offset);
    const bytes = await input.source.read(offset, length);
    input.assertCurrent();
    if (settled) return input.response;
    if (bytes.byteLength !== length)
      throw new Error(
        "FILE_UPLOAD_CHANGED: The selected file changed during upload. Select it again.",
      );
    await input.send(
      encodeFileTransferFrame({
        opcode: FileTransferOpcode.FileChunk,
        requestId: input.requestId,
        payload: bytes,
      }),
    );
    unflushed += length;
    if (!input.flush || unflushed < UNPACED_FLUSH_WINDOW_BYTES) continue;
    if (offset + length >= input.source.size) continue;
    unflushed = 0;
    if (settled) return input.response;
    input.assertCurrent();
    const flushed = input.flush();
    void flushed.catch(() => undefined);
    await Promise.race([flushed, input.response]);
    if (settled) return input.response;
  }
  input.assertCurrent();
  if (!settled) {
    await input.send(
      encodeFileTransferFrame({ opcode: FileTransferOpcode.FileEnd, requestId: input.requestId }),
    );
    if (!settled) input.onSent?.();
  }
  return input.response;
}
