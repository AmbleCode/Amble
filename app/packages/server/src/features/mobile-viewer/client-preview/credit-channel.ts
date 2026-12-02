import { Duplex } from "node:stream";
import { callbackify } from "node:util";
import {
  PREVIEW_CREDIT_WINDOW,
  PREVIEW_FRAME_BYTES,
  PreviewCreditSchema,
} from "@getpaseo/protocol/client-preview";
import type { PreviewSocket } from "./channel.js";

/** Credit is returned only by the destination writer, never by reading from this Duplex. */
export function creditPreviewDuplex(socket: PreviewSocket): {
  channel: Duplex;
  acknowledgeWritten(bytes: number): void;
} {
  let outgoing = 0;
  let incoming = 0;
  let wake: (() => void) | undefined;
  const channel = new Duplex({
    highWaterMark: PREVIEW_FRAME_BYTES,
    read() {},
    write(chunk: Buffer, _encoding, callback) {
      callbackify(async () => {
        if (chunk.length > 1048576) throw new Error("PREVIEW_BUFFER_LIMIT");
        for (let offset = 0; offset < chunk.length; offset += PREVIEW_FRAME_BYTES) {
          const frame = chunk.subarray(offset, offset + PREVIEW_FRAME_BYTES);
          while (!channel.destroyed && outgoing + frame.length > PREVIEW_CREDIT_WINDOW) {
            await new Promise<void>((resolve) => {
              wake = resolve;
            });
          }
          if (channel.destroyed) throw new Error("PREVIEW_DISCONNECTED");
          outgoing += frame.length;
          await socket.send(frame);
        }
      })(callback);
    },
    final(callback) {
      callbackify(async () => {
        // EOF may close the transport only after the peer consumed the final app bytes.
        let pendingBytes = outgoing;
        while (!channel.destroyed && pendingBytes > 0) {
          await new Promise<void>((resolve) => {
            wake = resolve;
          });
          pendingBytes = outgoing;
        }
        if (channel.destroyed) throw new Error("PREVIEW_DISCONNECTED");
      })(callback);
    },
    destroy(error, callback) {
      wake?.();
      wake = undefined;
      socket.close();
      callback(error);
    },
  });
  const fail = () => channel.destroy(new Error("PREVIEW_CREDIT_DENIED"));
  socket.on("message", (data) => {
    if (channel.destroyed) return;
    if (typeof data === "string") {
      try {
        if (data.length > 256) throw new Error("Credit frame too large");
        const credit = PreviewCreditSchema.parse(JSON.parse(data));
        if (credit.bytes > outgoing) {
          fail();
          return;
        }
        outgoing -= credit.bytes;
        const resume = wake;
        wake = undefined;
        resume?.();
      } catch {
        fail();
      }
      return;
    }
    if (!(data instanceof ArrayBuffer) && !ArrayBuffer.isView(data)) {
      fail();
      return;
    }
    const frame =
      data instanceof ArrayBuffer
        ? Buffer.from(data)
        : Buffer.from(data.buffer, data.byteOffset, data.byteLength);
    if (
      frame.length === 0 ||
      frame.length > PREVIEW_FRAME_BYTES ||
      incoming + frame.length > PREVIEW_CREDIT_WINDOW
    ) {
      fail();
      return;
    }
    incoming += frame.length;
    channel.push(frame);
  });
  socket.on("close", () => channel.destroy());
  socket.on("error", () => channel.destroy(new Error("PREVIEW_CONNECTION_FAILED")));
  return {
    channel,
    acknowledgeWritten(bytes) {
      if (channel.destroyed) return;
      if (!Number.isSafeInteger(bytes) || bytes <= 0 || bytes > incoming) {
        fail();
        return;
      }
      incoming -= bytes;
      void Promise.resolve()
        .then(() => socket.send(JSON.stringify({ type: "lyre.preview.credit", bytes })))
        .catch(() => channel.destroy(new Error("PREVIEW_CONNECTION_FAILED")));
    },
  };
}
