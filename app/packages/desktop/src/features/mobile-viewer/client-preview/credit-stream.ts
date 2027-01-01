import { fromAmbleWire } from "@getpaseo/protocol/amble-wire-names";
import { Duplex } from "node:stream";
import {
  PREVIEW_CREDIT_WINDOW,
  PREVIEW_FRAME_BYTES,
  PreviewCreditSchema,
} from "@getpaseo/protocol/client-preview";

interface PreviewChannel {
  send(data: string | ArrayBuffer): Promise<void>;
  close(): void;
  message(listener: (data: string | ArrayBuffer) => void): () => void;
  closed(listener: (code: number) => void): () => void;
}

/** The HTTP consumer returns receive credit only as it consumes the raw app bytes. */
export function createPreviewStream(
  channel: PreviewChannel,
  onClose: (code: number) => void,
  credit: boolean,
): Duplex {
  let outgoing = 0;
  let incoming = 0;
  let wake: (() => void) | undefined;
  let sourceChanged = false;
  const dispose: (() => void)[] = [];
  const stream = new Duplex({
    highWaterMark: PREVIEW_FRAME_BYTES,
    read() {},
    write(chunk: Buffer, _encoding, callback) {
      void (async () => {
        for (let offset = 0; offset < chunk.length; offset += PREVIEW_FRAME_BYTES) {
          const frame = chunk.subarray(offset, offset + PREVIEW_FRAME_BYTES);
          if (credit)
            while (!stream.destroyed && outgoing + frame.length > PREVIEW_CREDIT_WINDOW)
              await new Promise<void>((resolve) => {
                wake = resolve;
              });
          if (stream.destroyed) throw new Error("PREVIEW_DISCONNECTED");
          if (credit) outgoing += frame.length;
          await channel.send(Uint8Array.from(frame).buffer);
        }
        // Complete the Node write only after its bounded frames reach the channel.
        // oxlint-disable-next-line promise/no-callback-in-promise
      })().then(() => callback(), callback);
    },
    destroy(error, callback) {
      wake?.();
      wake = undefined;
      for (const off of dispose) off();
      channel.close();
      callback(error);
    },
  });
  if (credit) {
    // Node emits data for explicit reads and for direct delivery in flowing mode.
    // Intercept consumption without adding a listener that would drain a paused reader.
    const emit = stream.emit.bind(stream);
    stream.emit = (event: string | symbol, ...args: unknown[]) => {
      const emitted = emit(event, ...args);
      const data = args[0];
      if (event === "data" && Buffer.isBuffer(data) && data.length && !stream.destroyed) {
        incoming -= data.length;
        void channel
          .send(JSON.stringify({ type: "lyre.preview.credit", bytes: data.length }))
          .catch(() => stream.destroy(new Error("PREVIEW_DISCONNECTED")));
      }
      return emitted;
    };
  }
  dispose.push(
    channel.message((data) => {
      if (stream.destroyed) return;
      if (typeof data === "string") {
        if (data === JSON.stringify({ type: "lyre.preview.revoked" })) {
          onClose(4003);
          stream.destroy();
          return;
        }
        if (data === JSON.stringify({ type: "lyre.preview.source-changed" })) {
          sourceChanged = true;
          onClose(4001);
          stream.destroy();
          return;
        }
        if (credit && data.length <= 256) {
          try {
            const value = PreviewCreditSchema.parse(fromAmbleWire(JSON.parse(data)));
            if (value.bytes > outgoing) throw new Error();
            outgoing -= value.bytes;
            const resume = wake;
            wake = undefined;
            resume?.();
            return;
          } catch {
            stream.destroy(new Error("PREVIEW_CREDIT_DENIED"));
            return;
          }
        }
        stream.destroy(new Error(credit ? "PREVIEW_CREDIT_DENIED" : "PREVIEW_FRAME_DENIED"));
        return;
      }
      if (
        !(data instanceof ArrayBuffer) ||
        data.byteLength > PREVIEW_FRAME_BYTES ||
        (credit
          ? data.byteLength === 0 || incoming + data.byteLength > PREVIEW_CREDIT_WINDOW
          : stream.readableLength + data.byteLength > 1048576)
      ) {
        stream.destroy(new Error(credit ? "PREVIEW_CREDIT_DENIED" : "PREVIEW_FRAME_DENIED"));
        return;
      }
      if (credit) incoming += data.byteLength;
      stream.push(Buffer.from(data));
    }),
  );
  dispose.push(
    channel.closed((code) => {
      onClose(sourceChanged ? 4001 : code);
      stream.destroy();
    }),
  );
  // Node's HTTP client accepts a connected custom Duplex transport.
  Object.assign(stream, {
    setTimeout: () => stream,
    setNoDelay: () => stream,
    setKeepAlive: () => stream,
    ref: () => stream,
    unref: () => stream,
  });
  return stream;
}
