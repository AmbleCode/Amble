import { callbackify } from "node:util";
import { Duplex } from "node:stream";

export interface PreviewSocket {
  readonly readyState?: number;
  readonly bufferedAmount?: number;
  send(data: string | Uint8Array | ArrayBuffer): void | Promise<void>;
  close(code?: number, reason?: string): void;
  on(event: "message" | "close" | "error", listener: (...args: unknown[]) => void): void;
  off?(event: "message" | "close" | "error", listener: (...args: unknown[]) => void): void;
  once?(event: "close" | "error", listener: (...args: unknown[]) => void): void;
}

/** Bounded binary frame adapter. A peer that outruns the stream is disconnected. */
export function previewDuplex(socket: PreviewSocket): Duplex {
  let pending = 0;
  const sendChunk = callbackify(async (chunk: Buffer) => {
    for (let offset = 0; offset < chunk.length; offset += 65536) {
      await socket.send(chunk.subarray(offset, offset + 65536));
    }
  });
  const stream = new Duplex({
    highWaterMark: 65536,
    read() {},
    write(chunk: Buffer, _encoding, callback) {
      sendChunk(chunk, callback);
    },
    destroy(error, callback) {
      socket.close();
      callback(error);
    },
  });
  socket.on("message", (data) => {
    if (stream.destroyed) return;
    if (!(data instanceof ArrayBuffer) && !ArrayBuffer.isView(data)) {
      stream.destroy(new Error("PREVIEW_FRAME_DENIED"));
      return;
    }
    const chunk =
      data instanceof ArrayBuffer
        ? Buffer.from(data)
        : Buffer.from(data.buffer, data.byteOffset, data.byteLength);
    pending = stream.readableLength + chunk.length;
    if (chunk.length > 65536 || pending > 1048576) {
      stream.destroy(new Error("PREVIEW_BUFFER_LIMIT"));
      return;
    }
    stream.push(chunk);
  });
  socket.on("close", () => stream.destroy());
  socket.on("error", () => stream.destroy(new Error("PREVIEW_CONNECTION_FAILED")));
  return stream;
}
